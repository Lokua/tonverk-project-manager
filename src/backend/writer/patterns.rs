//! Apply pattern edits to the records of a ProjectV19 project.
//!
//! `writer` checks each edit as it is planned, applies them to the staged copy,
//! then verifies what every track plays. `writer::history` describes them.
//!
//! Pattern P owns kit P and sequences P × 16 to P × 16 + 15. Nothing else is
//! private to a pattern. Sample mappings are shared, so copies share them too.
//!
//! Kit nodes and parameter locks name their track as track × 100 + node, with
//! tracks counting from one. Modulation destinations store parameter × 4096
//! plus a node, so they name a track too.

use std::collections::{BTreeMap, BTreeSet};

use crate::project::patterns::{
    AUDIO_TRACKS, BPM_SCALE, PATTERNS, Part, Place, TRACKS, label,
};
use crate::project::pools::Kind;
use crate::project::usage::{self, Usage};

use super::{PatternEdit, Records, Result};

type Rows = Vec<(String, Vec<u8>)>;

/// Everything that belongs to one pattern, without its number.
#[derive(Clone)]
struct Contents {
    pattern: Rows,
    kit: Rows,
    sequences: Vec<Rows>,
}

/// What a track plays. It isn't known after clearing part of a track.
#[derive(Clone, Default, PartialEq)]
struct Playback {
    hits: BTreeSet<String>,
    is_unknown: bool,
}

type Playbacks = BTreeMap<Place, Playback>;

/// Cautious limits, since Tonverk's own aren't documented.
const NAME_LENGTH: usize = 16;
const BPM_RANGE: std::ops::RangeInclusive<f64> = 30.0..=300.0;

const PITCH_BEND_NODE: u16 = 10;
const BREATH_NODE: u16 = 13;
const LAST_MODULATION_PARAMETER: u16 = 9;
const NODE_LIMIT: u32 = 4096;
const NO_DESTINATION: f32 = -1.0;

/// Bus nodes whose first parameter is the sidechain source of an insert
/// effect. Values 1 to 8 are audio tracks and 9 to 12 are buses.
const SIDECHAIN_NODES: [u16; 2] = [11, 12];
const BUSES: std::ops::RangeInclusive<u16> = 9..=12;

/// Mix input levels, which Tonverk keeps in every kit, even for empty slots.
const MIX_INPUT_NODES: [u16; 2] = [1613, 1614];

pub(super) fn check(edit: &PatternEdit) -> Result<()> {
    let is_pattern = |pattern: u16| pattern < PATTERNS;
    let is_audio =
        |place: Place| is_pattern(place.pattern) && place.track < AUDIO_TRACKS;
    let is_valid = match *edit {
        PatternEdit::Move { from, to } | PatternEdit::Copy { from, to } => {
            is_pattern(from) && is_pattern(to) && from != to
        }
        PatternEdit::Clear { pattern, track, .. } => {
            is_pattern(pattern) && track.is_none_or(|track| track < TRACKS)
        }
        PatternEdit::MoveTrack { from, to } => {
            is_audio(from) && is_audio(to) && from != to
        }
        PatternEdit::Rename { pattern, ref name } => {
            let is_plain = name.bytes().all(|byte| matches!(byte, b' '..=b'~'));
            is_pattern(pattern) && is_plain && name.len() <= NAME_LENGTH
        }
        PatternEdit::SetBpm { pattern, bpm } => {
            is_pattern(pattern) && BPM_RANGE.contains(&bpm)
        }
    };

    if !is_valid {
        return Err("Invalid pattern edit.".into());
    }
    Ok(())
}

/// Describe an edit for the project's change history.
pub(super) fn describe(edit: &PatternEdit) -> String {
    let place =
        |place: Place| format!("{} T{}", label(place.pattern), place.track + 1);

    match *edit {
        PatternEdit::Move { from, to } => {
            format!("Moved {} to {}", label(from), label(to))
        }
        PatternEdit::Copy { from, to } => {
            format!("Copied {} to {}", label(from), label(to))
        }
        PatternEdit::Clear {
            pattern,
            track,
            what,
        } => {
            let track =
                track.map_or(String::new(), |track| format!(" T{}", track + 1));
            let part = match what {
                Part::All => "",
                Part::Sequence => " sequence",
                Part::Sound => " sound",
            };
            format!("Cleared {}{track}{part}", label(pattern))
        }
        PatternEdit::MoveTrack { from, to } => {
            format!("Moved {} to {}", place(from), place(to))
        }
        PatternEdit::Rename { pattern, ref name } => {
            format!("Renamed {} to \"{name}\"", label(pattern))
        }
        PatternEdit::SetBpm { pattern, bpm } => {
            format!("Set {} to {bpm} BPM", label(pattern))
        }
    }
}

pub(super) fn apply(
    edits: &[PatternEdit],
    records: &mut Records,
) -> Result<()> {
    for edit in edits {
        match *edit {
            PatternEdit::Move { from, to } => swap_patterns(records, from, to)?,
            PatternEdit::Copy { from, to } => {
                let contents = take(records, from)?;
                put(records, from, contents.clone());
                take(records, to)?;
                put(records, to, contents);
            }
            PatternEdit::Clear {
                pattern,
                track: None,
                what: Part::All,
            } => clear_pattern(records, pattern)?,
            PatternEdit::Clear {
                pattern,
                track,
                what,
            } => {
                require_pattern(records, pattern)?;
                let tracks = track.map_or(0..TRACKS, |track| track..track + 1);

                for track in tracks {
                    clear_track(records, Place { pattern, track }, what)?;
                }
            }
            PatternEdit::MoveTrack { from, to } => {
                move_track(records, from, to)?;
            }
            PatternEdit::Rename { pattern, ref name } => {
                set_metadata(records, pattern, "name", name.as_bytes())?;
            }
            PatternEdit::SetBpm { pattern, bpm } => {
                let saved = (bpm * BPM_SCALE).round() as u32;
                set_metadata(records, pattern, "bpm", &saved.to_le_bytes())?;
            }
        }
    }
    Ok(())
}

fn set_metadata(
    records: &mut Records,
    pattern: u16,
    field: &str,
    value: &[u8],
) -> Result<()> {
    require_pattern(records, pattern)?;
    let root = pattern_root(pattern);
    let saved = records
        .get_mut(format!("{root}/data/metadata/data/{field}").as_bytes())
        .ok_or_else(|| format!("{} has no {field}.", label(pattern)))?;
    *saved = value.into();
    Ok(())
}

fn swap_patterns(records: &mut Records, a: u16, b: u16) -> Result<()> {
    require_pattern(records, a)?;
    let first = take(records, a)?;
    let second = take(records, b)?;
    put(records, b, first);
    put(records, a, second);

    // Songs, the open pattern and loaded kits all follow the contents.
    for (key, value) in records.iter_mut() {
        if !names_pattern(std::str::from_utf8(key)?) {
            continue;
        }
        let id =
            u16::from_le_bytes(value.as_slice().try_into().map_err(
                |_| "A reference to a pattern has an unknown format.",
            )?);
        if let Some(moved) = trade(id, a, b) {
            *value = moved.to_le_bytes().into();
        }
    }
    Ok(())
}

fn names_pattern(key: &str) -> bool {
    let Some(key) = key.strip_prefix("/project/data/") else {
        return false;
    };
    key == "master_track/data/pattern_id"
        || key.starts_with("node_to_kit/")
        || (key.starts_with("songs/") && key.ends_with("/data/pattern_slot"))
}

fn trade(id: u16, a: u16, b: u16) -> Option<u16> {
    if id == a {
        Some(b)
    } else {
        (id == b).then_some(a)
    }
}

/// Leave what Tonverk saves for a slot that was never used.
fn clear_pattern(records: &mut Records, pattern: u16) -> Result<()> {
    require_pattern(records, pattern)?;
    let mut cleared = take(records, pattern)?;
    cleared.pattern.clear();
    cleared.sequences.clear();
    cleared.kit.retain(|(key, _)| !is_sound(key, None));
    put(records, pattern, cleared);

    // Open the project on a pattern that still exists.
    let open = b"/project/data/master_track/data/pattern_id".as_slice();
    if records
        .get(open)
        .is_some_and(|id| **id == pattern.to_le_bytes())
        && let Some(other) = (0..PATTERNS).find(|&id| exists(records, id))
    {
        records.insert(open.into(), other.to_le_bytes().into());
    }
    Ok(())
}

fn clear_track(records: &mut Records, place: Place, what: Part) -> Result<()> {
    if what != Part::Sequence {
        let root = kit_root(place.pattern);
        let mut kit = take_tree(records, &root)?;
        kit.retain(|(key, _)| !is_sound(key, Some(place.track)));
        put_tree(records, &root, kit);
    }

    if what != Part::Sound {
        // Keep the length and default note, as for a track with no trigs.
        let root = sequence_root(place);
        let mut sequence = take_tree(records, &root)?;
        sequence.retain(|(key, _)| !is_trig(key));
        put_tree(records, &root, sequence);
    }
    Ok(())
}

fn move_track(records: &mut Records, from: Place, to: Place) -> Result<()> {
    require_pattern(records, from.pattern)?;
    require_pattern(records, to.pattern)?;
    let moving = take_track(records, from)?;
    let replaced = take_track(records, to)?;
    let emptied = Track {
        record: moving.record.clone(),
        ..Track::default()
    };
    put_track(records, to, moving.renumber(from.track, to.track)?);

    if from.pattern == to.pattern {
        put_track(records, from, replaced.renumber(to.track, from.track)?);
        swap_sidechains(records, from.pattern, from.track, to.track)?;
        swap_song_mutes(records, from, to.track)?;
    } else {
        put_track(records, from, emptied);
    }
    Ok(())
}

#[derive(Default)]
struct Track {
    /// The pattern's record of the track, without its sequence number.
    record: Vec<u8>,
    /// Kit rows by node, without the track number.
    sound: Vec<(u16, String, Vec<u8>)>,
    sequence: Rows,
}

impl Track {
    /// Make everything that names track `from` name `to` instead.
    fn renumber(mut self, from: u16, to: u16) -> Result<Self> {
        for (node, field, value) in &mut self.sound {
            let parameter = field
                .strip_prefix("/data/parameters/")
                .and_then(|parameter| parameter.parse().ok());

            if let Some(parameter) = parameter
                && is_modulation(*node, parameter)
            {
                let destination =
                    f32::from_le_bytes(value.as_slice().try_into().map_err(
                        |_| "A modulation destination has an unknown format.",
                    )?);
                *value = redirect(destination, from, to).to_le_bytes().into();
            }
        }

        for (key, value) in &mut self.sequence {
            if is_modifier(key) && !value.is_empty() {
                *value = renumber_locks(value, from, to)?;
            }
        }
        Ok(self)
    }
}

fn renumber_locks(value: &[u8], from: u16, to: u16) -> Result<Vec<u8>> {
    usage::rewrite_locks(value, |node, parameter, value| {
        if node / 100 != from + 1 {
            return None;
        }
        let sub = node % 100;
        let value = if is_modulation(sub, parameter) {
            redirect(value, from, to)
        } else {
            value
        };
        Some(((to + 1) * 100 + sub, value))
    })
    .ok_or_else(|| {
        format!("Some parameter locks on T{} could not be moved.", from + 1)
            .into()
    })
}

/// LFO destinations, then the destination of each depth in the controller
/// setups: pitch bend, aftertouch, mod wheel and breath.
fn is_modulation(node: u16, parameter: u16) -> bool {
    let is_lfo = matches!(node, 1 | 2) && parameter == 2;
    let is_controller = (PITCH_BEND_NODE..=BREATH_NODE).contains(&node)
        && parameter % 2 == 1
        && parameter <= LAST_MODULATION_PARAMETER;
    is_lfo || is_controller
}

/// Follow a track to its new number. Tonverk ignores a destination on another
/// track, so drop one that the move would otherwise bring to life.
fn redirect(destination: f32, from: u16, to: u16) -> f32 {
    let saved = destination as u32;

    if destination < NODE_LIMIT as f32 || saved as f32 != destination {
        return destination;
    }

    let node = saved % NODE_LIMIT;
    let track = node / 100;

    if track == u32::from(from) + 1 {
        let moved = (u32::from(to) + 1) * 100 + node % 100;
        (saved - node + moved) as f32
    } else if track == u32::from(to) + 1 {
        NO_DESTINATION
    } else {
        destination
    }
}

fn swap_sidechains(
    records: &mut Records,
    pattern: u16,
    a: u16,
    b: u16,
) -> Result<()> {
    for bus in BUSES {
        for node in SIDECHAIN_NODES {
            let key = format!(
                "{}/data/presets/{:05}/data/parameters/00000",
                kit_root(pattern),
                bus * 100 + node
            );
            let Some(value) = records.get_mut(key.as_bytes()) else {
                continue;
            };
            let source =
                f32::from_le_bytes(value.as_slice().try_into().map_err(
                    |_| "A sidechain source has an unknown format.",
                )?);
            let (first, second) = (f32::from(a + 1), f32::from(b + 1));

            if source == first {
                *value = second.to_le_bytes().into();
            } else if source == second {
                *value = first.to_le_bytes().into();
            }
        }
    }
    Ok(())
}

/// Every song row has its own mute for each track of its pattern.
fn swap_song_mutes(records: &mut Records, from: Place, to: u16) -> Result<()> {
    let mut rows = Vec::new();

    for (key, value) in &*records {
        if let Some(row) =
            std::str::from_utf8(key)?.strip_suffix("/pattern_slot")
            && row.starts_with("/project/data/songs/")
            && **value == from.pattern.to_le_bytes()
        {
            rows.push(row.to_owned());
        }
    }

    for row in rows {
        let mute = |track: u16| format!("{row}/mute/{track:05}");
        let first = take_tree(records, &mute(from.track))?;
        let second = take_tree(records, &mute(to))?;
        put_tree(records, &mute(to), first);
        put_tree(records, &mute(from.track), second);
    }
    Ok(())
}

fn take_track(records: &mut Records, place: Place) -> Result<Track> {
    let kit = kit_root(place.pattern);
    let nodes = (place.track + 1) * 100..(place.track + 2) * 100;
    let mut sound = Vec::new();

    for (key, value) in take_tree(records, &kit)? {
        match split_node(&key) {
            Some((node, field)) if nodes.contains(&node) => {
                sound.push((node % 100, field.to_owned(), value));
            }
            _ => {
                records.insert(format!("{kit}{key}").into(), value);
            }
        }
    }

    let record = records
        .remove(track_key(place).as_bytes())
        .ok_or("A track is missing from its pattern.")?;
    Ok(Track {
        record: without_sequence(&record, place)?,
        sound,
        sequence: take_tree(records, &sequence_root(place))?,
    })
}

fn put_track(records: &mut Records, place: Place, track: Track) {
    let kit = kit_root(place.pattern);

    for (node, field, value) in track.sound {
        let node = (place.track + 1) * 100 + node;
        let key = format!("{kit}/data/presets/{node:05}{field}");
        records.insert(key.into(), value);
    }
    records.insert(track_key(place).into(), with_sequence(track.record, place));
    put_tree(records, &sequence_root(place), track.sequence);
}

fn take(records: &mut Records, pattern: u16) -> Result<Contents> {
    let mut rows = take_tree(records, &pattern_root(pattern))?;

    for (key, value) in &mut rows {
        if let Some(track) = track_of(key) {
            *value = without_sequence(value, Place { pattern, track })?;
        }
    }

    Ok(Contents {
        pattern: rows,
        kit: take_tree(records, &kit_root(pattern))?,
        sequences: (0..TRACKS)
            .map(|track| {
                take_tree(records, &sequence_root(Place { pattern, track }))
            })
            .collect::<Result<_>>()?,
    })
}

fn put(records: &mut Records, pattern: u16, mut contents: Contents) {
    for (key, value) in &mut contents.pattern {
        if let Some(track) = track_of(key) {
            let record = std::mem::take(value);
            *value = with_sequence(record, Place { pattern, track });
        }
    }

    put_tree(records, &pattern_root(pattern), contents.pattern);
    put_tree(records, &kit_root(pattern), contents.kit);

    for (track, rows) in (0..).zip(contents.sequences) {
        put_tree(records, &sequence_root(Place { pattern, track }), rows);
    }
}

/// Remove `root` and everything under it. Keys keep what follows `root`.
fn take_tree(records: &mut Records, root: &str) -> Result<Rows> {
    let keys: Vec<_> = records
        .range(root.as_bytes().to_vec()..)
        .map(|(key, _)| key)
        .take_while(|key| key.starts_with(root.as_bytes()))
        .filter(|key| matches!(key.get(root.len()), None | Some(b'/')))
        .cloned()
        .collect();

    keys.into_iter()
        .map(|key| {
            let value = records.remove(&key).unwrap_or_default();
            let field = std::str::from_utf8(&key[root.len()..])?;
            Ok((field.to_owned(), value))
        })
        .collect()
}

fn put_tree(records: &mut Records, root: &str, rows: Rows) {
    for (field, value) in rows {
        records.insert(format!("{root}{field}").into(), value);
    }
}

/// Check that a track plays its own sequence, then drop the number.
fn without_sequence(record: &[u8], place: Place) -> Result<Vec<u8>> {
    let (rest, sequence) = usage::split_sequence(record).ok_or_else(|| {
        format!("{} has an unknown track format.", label(place.pattern))
    })?;

    if sequence != sequence_number(place) {
        return Err(format!(
            "{} shares a sequence, which is not supported.",
            label(place.pattern)
        )
        .into());
    }
    Ok(rest.to_vec())
}

fn with_sequence(mut record: Vec<u8>, place: Place) -> Vec<u8> {
    usage::push_number(&mut record, sequence_number(place).into());
    record
}

fn sequence_number(place: Place) -> u16 {
    place.pattern * TRACKS + place.track
}

fn pattern_root(pattern: u16) -> String {
    format!("/project/data/patterns/{pattern:05}")
}

fn kit_root(pattern: u16) -> String {
    format!("/project/data/kits/{pattern:05}")
}

fn sequence_root(place: Place) -> String {
    format!("/project/data/sequences/{:05}", sequence_number(place))
}

fn track_key(place: Place) -> String {
    let root = pattern_root(place.pattern);
    format!("{root}/data/tracks/{:05}", place.track)
}

fn track_of(field: &str) -> Option<u16> {
    field.strip_prefix("/data/tracks/")?.parse().ok()
}

/// Split a kit row into its node and the rest of the key.
fn split_node(field: &str) -> Option<(u16, &str)> {
    let field = field.strip_prefix("/data/presets/")?;
    let end = field.find('/').unwrap_or(field.len());
    Some((field[..end].parse().ok()?, &field[end..]))
}

/// Whether a kit row belongs to a track's sound, or to any without one.
fn is_sound(field: &str, track: Option<u16>) -> bool {
    let Some((node, rest)) = split_node(field) else {
        return false;
    };
    let is_mix_level = MIX_INPUT_NODES.contains(&node)
        && matches!(
            rest,
            "/tag" | "/data/parameters" | "/data/parameters/00000"
        );
    !is_mix_level && track.is_none_or(|track| node / 100 == track + 1)
}

fn is_trig(field: &str) -> bool {
    is_modifier(field)
        || field.starts_with("/data/events/")
        || field.starts_with("/data/ticks/")
}

fn is_modifier(field: &str) -> bool {
    ["group", "event", "pitch", "tick"].iter().any(|kind| {
        field
            .strip_prefix("/data/")
            .and_then(|field| field.strip_prefix(kind))
            .is_some_and(|field| field.starts_with("_modifiers/"))
    })
}

fn exists(records: &Records, pattern: u16) -> bool {
    let tag = format!("{}/tag", pattern_root(pattern));
    records.contains_key(tag.as_bytes())
}

fn require_pattern(records: &Records, pattern: u16) -> Result<()> {
    if !exists(records, pattern) {
        return Err(format!("{} is empty.", label(pattern)).into());
    }
    Ok(())
}

/// Replay the edits on what each track plays, then compare that with the
/// samples and wavetables traced from the saved result.
pub(super) fn verify_usage(
    edits: &[PatternEdit],
    before: &Usage,
    after: &Usage,
) -> Result<()> {
    let mut expected = playbacks(before);

    for edit in edits {
        replay(edit, &mut expected);
    }

    let actual = playbacks(after);
    let places: BTreeSet<_> = expected.keys().chain(actual.keys()).collect();
    let is_expected = places.into_iter().all(|place| {
        let planned = expected.get(place).cloned().unwrap_or_default();
        let saved = actual.get(place).cloned().unwrap_or_default();
        planned.is_unknown || planned == saved
    });
    let has_new_limitation = after
        .limitations
        .iter()
        .any(|reason| !before.limitations.contains(reason));

    if !is_expected || has_new_limitation {
        return Err("Pattern usage changed unexpectedly.".into());
    }
    Ok(())
}

fn replay(edit: &PatternEdit, playbacks: &mut Playbacks) {
    match *edit {
        PatternEdit::Move { from, to } => {
            for track in 0..AUDIO_TRACKS {
                let from = Place {
                    pattern: from,
                    track,
                };
                swap_playback(playbacks, from, Place { pattern: to, track });
            }
        }
        PatternEdit::Copy { from, to } => {
            for track in 0..AUDIO_TRACKS {
                let from = Place {
                    pattern: from,
                    track,
                };
                let copied = playbacks.get(&from).cloned().unwrap_or_default();
                playbacks.insert(Place { pattern: to, track }, copied);
            }
        }
        PatternEdit::Clear {
            pattern,
            track,
            what,
        } => {
            // The machine decides which locks count as playback, so clearing
            // only one of the two parts can't be predicted from the hits.
            let cleared = Playback {
                hits: BTreeSet::new(),
                is_unknown: what != Part::All,
            };
            let tracks = track.map_or(0..AUDIO_TRACKS, |t| t..t + 1);

            for track in tracks {
                playbacks.insert(Place { pattern, track }, cleared.clone());
            }
        }
        PatternEdit::MoveTrack { from, to } => {
            if from.pattern != to.pattern {
                playbacks.remove(&to);
            }
            swap_playback(playbacks, from, to);
        }
        PatternEdit::Rename { .. } | PatternEdit::SetBpm { .. } => {}
    }
}

fn swap_playback(playbacks: &mut Playbacks, a: Place, b: Place) {
    let first = playbacks.remove(&a).unwrap_or_default();
    let second = playbacks.remove(&b).unwrap_or_default();
    playbacks.insert(a, second);
    playbacks.insert(b, first);
}

fn playbacks(usage: &Usage) -> Playbacks {
    let mut playbacks = Playbacks::new();

    for kind in [Kind::Sample, Kind::Wavetable] {
        for (slot, hits) in usage.slots(kind) {
            for hit in hits {
                let Some(place) = hit.place() else { continue };
                let played = format!(
                    "{kind:?} {slot} {} {:?} {:?}",
                    hit.machine, hit.subtrack, hit.oscillator
                );
                playbacks.entry(place).or_default().hits.insert(played);
            }
        }
    }
    playbacks
}

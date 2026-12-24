//! Summarize a ProjectV19 project's patterns and songs for Patterns mode, and
//! define the edits that can be made to them.
//!
//! `app::session` calls [`read`] when a project opens. `writer::patterns`
//! applies each [`PatternEdit`].

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::project::{database, usage};

/// Eight banks of 16 patterns.
pub(crate) const PATTERNS: u16 = 128;
/// Audio tracks come first, then four buses, three send effects and the mix.
pub(crate) const TRACKS: u16 = 16;
pub(crate) const AUDIO_TRACKS: u16 = 8;

/// Tonverk saves BPM as a whole number of 1/240 steps.
pub(crate) const BPM_SCALE: f64 = 240.0;

const COMPRESSOR: f32 = 3.0;
/// The default machine. It is silent while its sample parameter is Off.
const SINGLE_PLAYER: f32 = 0.0;
const SAMPLE: u16 = 7;
const MIX_NODE: u16 = 1600;

/// One edit to saved patterns. Edits apply in order, so a later one sees the
/// result of those before it. Patterns and tracks count from zero.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum PatternEdit {
    /// Trade places. Moving to an empty slot is a swap with nothing.
    Move {
        from: u16,
        to: u16,
    },
    /// Replace whatever is in `to`.
    Copy {
        from: u16,
        to: u16,
    },
    /// Clear one track, or the whole pattern without a `track`.
    Clear {
        pattern: u16,
        track: Option<u16>,
        what: Part,
    },
    /// Trade places within a pattern. In another pattern, replace the track
    /// there and leave the old place empty.
    MoveTrack {
        from: Place,
        to: Place,
    },
    Rename {
        pattern: u16,
        name: String,
    },
    SetBpm {
        pattern: u16,
        bpm: f64,
    },
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Part {
    All,
    Sequence,
    Sound,
}

#[derive(
    Clone, Copy, Debug, Deserialize, Eq, Ord, PartialEq, PartialOrd, Serialize,
)]
pub struct Place {
    pub pattern: u16,
    pub track: u16,
}

#[derive(Default, Serialize)]
pub(crate) struct Overview {
    patterns: BTreeMap<u16, Pattern>,
    songs: Vec<SongRow>,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct Pattern {
    name: String,
    bpm: f64,
    steps: u32,
    tracks: [Track; TRACKS as usize],
    /// Tracks that a bus compressor listens to, counting from zero.
    sidechains: Vec<u16>,
    /// The Mix track has a compressor or a routed input, which may name a
    /// track in a way this app can't read yet.
    mix_may_name_tracks: bool,
}

#[derive(Default, Serialize)]
struct Track {
    trigs: u32,
    /// Missing while the track has no sound.
    machine: Option<&'static str>,
}

#[derive(Serialize)]
struct SongRow {
    song: u16,
    row: u16,
    pattern: u16,
}

/// Name a pattern slot as Tonverk does, such as B04.
pub(crate) fn label(pattern: u16) -> String {
    let bank = char::from(b'A' + (pattern / 16) as u8);
    format!("{bank}{:02}", pattern % 16 + 1)
}

/// Return `None` for a format whose patterns can't be read.
pub(crate) fn read(bytes: &[u8]) -> Option<Overview> {
    let mut supported = false;
    database::visit(bytes, b"/project/tag", |key, value| {
        supported |= key.is_empty() && value == b"ProjectV19";
        Ok(())
    })
    .ok()?;

    if !supported {
        return None;
    }

    let mut kits = BTreeMap::<u16, BTreeMap<(u16, u16), f32>>::new();
    let mut trigs = BTreeMap::<u16, u32>::new();
    let mut overview = Overview::default();
    database::visit(bytes, b"/project/data/", |key, value| {
        let parts: Vec<_> = key.split('/').collect();
        let number = |index: usize| {
            parts.get(index).and_then(|part| part.parse::<u16>().ok())
        };
        let Some(id) = number(1) else { return Ok(()) };

        match parts.as_slice() {
            ["patterns", _, "data", "metadata", "data", field]
                if id < PATTERNS =>
            {
                overview
                    .patterns
                    .entry(id)
                    .or_default()
                    .read_metadata(field, value);
            }
            ["sequences", _, "data", "events", _] => {
                *trigs.entry(id).or_default() += 1;
            }
            ["kits", _, "data", "presets", _, "data", "parameters", _] => {
                if let (Some(node), Some(param), Ok(value)) =
                    (number(4), number(7), value.try_into())
                {
                    kits.entry(id)
                        .or_default()
                        .insert((node, param), f32::from_le_bytes(value));
                }
            }
            ["songs", _, "data", "rows", _, "data", "pattern_slot"] => {
                if let (Some(row), Ok(pattern)) = (number(4), value.try_into())
                {
                    overview.songs.push(SongRow {
                        song: id,
                        row,
                        pattern: u16::from_le_bytes(pattern),
                    });
                }
            }
            _ => {}
        }
        Ok(())
    })
    .ok()?;

    for (&id, pattern) in &mut overview.patterns {
        for (track, summary) in (0..).zip(&mut pattern.tracks) {
            let sequence = id * TRACKS + track;
            summary.trigs = trigs.get(&sequence).copied().unwrap_or(0);
        }

        if let Some(kit) = kits.get(&id) {
            pattern.read_kit(kit);
        }
    }
    Some(overview)
}

impl Pattern {
    fn read_metadata(&mut self, field: &str, value: &[u8]) {
        let number = || value.try_into().map_or(0, u32::from_le_bytes);

        match field {
            "name" => self.name = String::from_utf8_lossy(value).into_owned(),
            "bpm" => self.bpm = f64::from(number()) / BPM_SCALE,
            "pattern_length" => self.steps = number() / 120,
            _ => {}
        }
    }

    fn read_kit(&mut self, kit: &BTreeMap<(u16, u16), f32>) {
        for (track, summary) in (1..=AUDIO_TRACKS).zip(self.tracks.iter_mut()) {
            let source = track * 100 + 4;

            let machine = kit.get(&(source, 0)).copied().unwrap_or(0.0);
            let sample = kit.get(&(source, SAMPLE)).copied().unwrap_or(0.0);
            let has_sound = machine != SINGLE_PLAYER || sample != 0.0;

            if has_sound {
                summary.machine = Some(usage::machine_name(machine as u32));
            }
        }

        for bus in 9..=12 {
            for (effect, source) in [(4, 11), (5, 12)] {
                let node = |sub: u16| kit.get(&(bus * 100 + sub, 0)).copied();

                if node(effect) == Some(COMPRESSOR)
                    && let Some(track) = node(source)
                    && (1.0..=f32::from(AUDIO_TRACKS)).contains(&track)
                {
                    self.sidechains.push(track as u16 - 1);
                }
            }
        }

        let has_compressor =
            kit.get(&(MIX_NODE + 4, 0)).copied() == Some(COMPRESSOR);
        let has_routed_input = [13, 14]
            .iter()
            .any(|sub| kit.contains_key(&(MIX_NODE + sub, 1)));
        self.mix_may_name_tracks = has_compressor || has_routed_input;
    }
}

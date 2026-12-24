//! Find which patterns and tracks play each slot, by tracing kit presets and
//! sequencer locks.
//!
//! `project::pools` calls [`trace`] when a project opens, `card::project_usage`
//! for every project on the card, and `writer` to check that edits kept their
//! references.

mod compact;
mod remap;

pub(crate) use compact::{push_number, rewrite_locks, split_sequence};
pub(crate) use remap::remap;

use std::collections::{BTreeMap, BTreeSet};

use serde::Serialize;

use crate::project::database;
use crate::project::patterns::{self, Place};
use crate::project::pools::Kind;

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Usage {
    pub(crate) by_slot: BTreeMap<u32, Vec<Hit>>,
    pub(crate) wavetables: BTreeMap<u32, Vec<Hit>>,
    pub(crate) limitations: Vec<String>,
}

impl Usage {
    /// Slots that patterns point to directly.
    pub(crate) fn slots(&self, kind: Kind) -> &BTreeMap<u32, Vec<Hit>> {
        match kind {
            Kind::Sample => &self.by_slot,
            Kind::Wavetable => &self.wavetables,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub(crate) struct Hit {
    pub(crate) pattern: String,
    pub(crate) track: String,
    pub(crate) machine: &'static str,
    pub(crate) subtrack: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) oscillator: Option<u8>,
}

impl Hit {
    /// Find the pattern and track again from their labels.
    pub(crate) fn place(&self) -> Option<Place> {
        let label = self.pattern.get(..3)?;
        let pattern =
            (0..patterns::PATTERNS).find(|&id| patterns::label(id) == label)?;
        let track = self.track.strip_prefix('T')?.parse::<u16>().ok()?;
        Some(Place {
            pattern,
            track: track.checked_sub(1)?,
        })
    }
}

type Location = (u16, u16, Option<u32>);
type Presets = BTreeMap<(u16, u16), BTreeMap<u16, f32>>;
type Mappings = BTreeMap<u32, BTreeSet<(u32, u32)>>;

#[derive(Default)]
struct Records {
    presets: Presets,
    mappings: Mappings,
    sequence_owners: BTreeMap<u16, BTreeSet<(u16, u16)>>,
    locks: Vec<(u16, u16, u16, f32)>,
    pattern_names: BTreeMap<u16, String>,
    limitations: BTreeSet<String>,
}

/// Trace ProjectV19 records that aren't in a table yet.
pub(crate) fn trace_records(rows: &BTreeMap<Vec<u8>, Vec<u8>>) -> Usage {
    let mut records = Records::default();

    for (key, value) in rows {
        if let Some(key) = std::str::from_utf8(key)
            .ok()
            .and_then(|key| key.strip_prefix("/project/data/"))
        {
            records.read(key, value, true);
        }
    }
    records.resolve(true)
}

/// Resolve sample IDs to their saved pattern, track and optional subtrack.
pub(crate) fn trace(bytes: &[u8]) -> Usage {
    let mut compact = false;
    let mut supported = false;
    let tag = database::visit(bytes, b"/project/tag", |key, value| {
        if key.is_empty() {
            compact = value == b"ProjectV19";
            supported = compact || value == b"ProjectV12";
        }

        Ok(())
    });
    let mut records = Records::default();

    if let Err(error) = tag {
        records.limitations.insert(error.to_owned());
    } else if supported {
        let read = database::visit(bytes, b"/project/data/", |key, value| {
            records.read(key, value, compact);
            Ok(())
        });
        if let Err(error) = read {
            records.limitations.insert(error.to_owned());
        }
    } else {
        records.limitations.insert(
            "Sample usage is unavailable for this project format.".into(),
        );
    }

    records.resolve(compact)
}

impl Records {
    fn read(&mut self, key: &str, value: &[u8], compact: bool) {
        let mut parts = key.split('/');
        let category = parts.next().unwrap_or("");
        let Some(id) = parts.next().and_then(|part| part.parse::<u16>().ok())
        else {
            return;
        };
        if !matches!(
            category,
            "kits" | "sample_mappings" | "patterns" | "sequences"
        ) {
            return;
        }

        let parts: Vec<_> = parts.collect();

        match (category, parts.as_slice()) {
            (
                "kits",
                [
                    "data",
                    "presets",
                    node,
                    "data",
                    "parameters",
                    param,
                    tail @ ..,
                ],
            ) if (compact && tail.is_empty())
                || (!compact && tail == ["data", "data"]) =>
            {
                if let (Some(track), Ok(param), Some(value)) =
                    (audio_track(node), param.parse(), float(value))
                    && (param == 0 || is_source_parameter(param, compact))
                {
                    self.presets
                        .entry((id, track))
                        .or_default()
                        .insert(param, value);
                }
            }
            ("sample_mappings", []) if compact => {
                if let Some(slots) = compact::mapping(value) {
                    self.mappings
                        .entry(u32::from(id))
                        .or_default()
                        .extend(slots);
                } else {
                    self.limitations.insert(format!(
                        "Sample mapping {id} could not be decoded."
                    ));
                }
            }
            (
                "sample_mappings",
                [
                    "data",
                    "key_zones",
                    zone,
                    "data",
                    "velocity_layers",
                    _,
                    "data",
                    "sample_slots",
                    _,
                    "data",
                    "sample_slot",
                ],
            ) if !compact => {
                if let (Ok(zone), Ok(slot)) = (zone.parse(), value.try_into()) {
                    self.mappings
                        .entry(u32::from(id))
                        .or_default()
                        .insert((zone, u32::from_le_bytes(slot)));
                }
            }
            ("patterns", ["data", "metadata", "data", "name"]) => {
                if let Ok(name) = std::str::from_utf8(value)
                    && !name.is_empty()
                {
                    self.pattern_names.insert(id, name.to_owned());
                }
            }
            ("patterns", ["data", "tracks", track]) if compact => {
                if let (Ok(track), Some(sequence)) =
                    (track.parse(), compact::sequence_id(value))
                {
                    self.record_sequence(id, track, sequence);
                }
            }
            ("patterns", ["data", "tracks", track, "data", "sequence_id"])
                if !compact =>
            {
                if let (Ok(track), Ok(sequence)) =
                    (track.parse(), value.try_into())
                {
                    self.record_sequence(
                        id,
                        track,
                        u16::from_le_bytes(sequence),
                    );
                }
            }
            (
                "sequences",
                [
                    "data",
                    "group_modifiers" | "event_modifiers",
                    _,
                    "data",
                    "plocks_by_destination",
                    node,
                    "data",
                    "node_plocks",
                    param,
                    "data",
                    "value",
                    "data",
                    "data",
                ],
            ) if !compact => {
                if let (Some(track), Ok(param), Some(value)) =
                    (audio_track(node), param.parse::<u16>(), float(value))
                    && is_source_parameter(param, compact)
                {
                    self.locks.push((id, track, param, value));
                }
            }
            (
                "sequences",
                ["data", "group_modifiers" | "event_modifiers", _],
            ) if compact && !value.is_empty() => {
                if let Some(locks) = compact::locks(value) {
                    self.locks.extend(locks.into_iter().filter_map(|lock| {
                        let track = track_for_node(lock.node)?;
                        is_source_parameter(lock.param, compact)
                            .then_some((id, track, lock.param, lock.value))
                    }));
                } else {
                    self.limitations.insert(
                        "Some parameter locks could not be decoded.".into(),
                    );
                }
            }
            _ => {}
        }
    }

    fn record_sequence(&mut self, pattern: u16, track: u16, sequence: u16) {
        if pattern < 128 && track < 16 {
            self.sequence_owners
                .entry(sequence)
                .or_default()
                .insert((pattern, track + 1));
        }
    }

    fn resolve(mut self, compact: bool) -> Usage {
        let mut waves = BTreeMap::new();
        let mut hits = BTreeMap::<u32, BTreeSet<Location>>::new();
        for (&(pattern, track), params) in &self.presets {
            let machine = machine(params);
            if let Some(parameters) = wavetable_parameters(machine, compact) {
                for &param in parameters {
                    if let Some(&value) = params.get(&param) {
                        add_wave(&mut waves, pattern, track, param, value);
                    }
                }
            } else if let Some(param) = sample_parameter(machine, compact) {
                if let Some(&value) = params.get(&param) {
                    add_hits(
                        &mut hits,
                        &self.mappings,
                        pattern,
                        track,
                        machine,
                        value,
                    );
                }
            } else if machine != 3 {
                self.limitations.insert(format!(
                    "Unknown sample assignment format for machine {machine}."
                ));
            }
        }

        for (sequence, track, param, value) in self.locks {
            let Some(owners) = self.sequence_owners.get(&sequence) else {
                continue;
            };
            for &(pattern, _) in owners {
                let machine =
                    self.presets.get(&(pattern, track)).map_or(0, machine);
                if wavetable_parameters(machine, compact)
                    .is_some_and(|ids| ids.contains(&param))
                {
                    add_wave(&mut waves, pattern, track, param, value);
                } else if sample_parameter(machine, compact) == Some(param) {
                    add_hits(
                        &mut hits,
                        &self.mappings,
                        pattern,
                        track,
                        machine,
                        value,
                    );
                }
            }
        }

        Usage {
            wavetables: waves
                .into_iter()
                .map(|(id, locations)| {
                    let hits = locations
                        .into_iter()
                        .map(|(pattern, track, param)| {
                            let (machine, oscillator) = match param {
                                792 | 940 => (5, Some(1)),
                                793 | 941 => (5, Some(2)),
                                _ => (6, None),
                            };
                            Hit {
                                pattern: pattern_label(
                                    pattern,
                                    self.pattern_names.get(&pattern),
                                ),
                                track: format!("T{track}"),
                                machine: machine_name(machine),
                                oscillator,
                                subtrack: None,
                            }
                        })
                        .collect();
                    (id, hits)
                })
                .collect(),
            by_slot: hits
                .into_iter()
                .map(|(id, locations)| {
                    let hits = locations
                        .into_iter()
                        .map(|(pattern, track, subtrack)| Hit {
                            pattern: pattern_label(
                                pattern,
                                self.pattern_names.get(&pattern),
                            ),
                            track: format!("T{track}"),
                            machine: machine_name(
                                self.presets
                                    .get(&(pattern, track))
                                    .map_or(0, machine),
                            ),
                            oscillator: None,
                            subtrack: subtrack.map(|value| value.to_string()),
                        })
                        .collect();
                    (id, hits)
                })
                .collect(),
            limitations: self.limitations.into_iter().collect(),
        }
    }
}

fn machine(params: &BTreeMap<u16, f32>) -> u32 {
    params
        .get(&0)
        .and_then(|&value| whole_number(value))
        .unwrap_or(0)
}

pub(crate) fn machine_name(machine: u32) -> &'static str {
    match machine {
        0 => "Single Player",
        1 => "Multi Player",
        2 => "Subtracks",
        3 => "MIDI",
        4 => "Grainer",
        5 => "Wavefinder",
        6 => "Waveswarmer",
        7 => "Stretcher",
        _ => "Unknown",
    }
}

fn sample_parameter(machine: u32, compact: bool) -> Option<u16> {
    match (machine, compact) {
        (0, _) => Some(7),
        (1, false) => Some(70),
        (1, true) => Some(86),
        (2, false) => Some(136),
        (2, true) => Some(168),
        (4, false) => Some(587),
        (4, true) => Some(715),
        (7, true) => Some(1136),
        _ => None,
    }
}

// Wavefinder has two independently assignable oscillator slots.
fn wavetable_parameters(machine: u32, compact: bool) -> Option<&'static [u16]> {
    match (machine, compact) {
        (5, false) => Some(&[792, 793]),
        (5, true) => Some(&[940, 941]),
        (6, true) => Some(&[1045]),
        _ => None,
    }
}

type WaveLocations = BTreeMap<u32, BTreeSet<(u16, u16, u16)>>;

fn add_wave(
    waves: &mut WaveLocations,
    pattern: u16,
    track: u16,
    param: u16,
    value: f32,
) {
    if pattern < 128
        && let Some(id @ 1..=127) = whole_number(value)
    {
        waves.entry(id).or_default().insert((pattern, track, param));
    }
}

fn is_source_parameter(param: u16, compact: bool) -> bool {
    [5, 6].into_iter().any(|machine| {
        wavetable_parameters(machine, compact)
            .is_some_and(|ids| ids.contains(&param))
    }) || [0, 1, 2, 4, 7]
        .into_iter()
        .any(|machine| sample_parameter(machine, compact) == Some(param))
}

fn add_hits(
    hits: &mut BTreeMap<u32, BTreeSet<Location>>,
    mappings: &Mappings,
    pattern: u16,
    track: u16,
    machine: u32,
    value: f32,
) {
    let Some(id) = whole_number(value) else {
        return;
    };

    if pattern >= 128 || track > 8 {
        return;
    }

    if !matches!(machine, 1 | 2) {
        if id != 0 {
            hits.entry(id).or_default().insert((pattern, track, None));
        }
    } else if let Some(slots) = mappings.get(&id) {
        for &(zone, slot) in slots {
            if slot != 0 && (machine != 2 || zone < 8) {
                let subtrack = (machine == 2).then(|| zone + 1);
                hits.entry(slot)
                    .or_default()
                    .insert((pattern, track, subtrack));
            }
        }
    }
}

fn float(value: &[u8]) -> Option<f32> {
    Some(f32::from_le_bytes(value.try_into().ok()?))
}

fn whole_number(value: f32) -> Option<u32> {
    (value >= 0.0 && value < u32::MAX as f32 && value.fract() == 0.0)
        .then_some(value as u32)
}

fn audio_track(node: &str) -> Option<u16> {
    track_for_node(node.parse().ok()?)
}

fn track_for_node(node: u16) -> Option<u16> {
    let track = node / 100;
    (node % 100 == 4 && (1..=8).contains(&track)).then_some(track)
}

fn pattern_label(pattern: u16, name: Option<&String>) -> String {
    let label = patterns::label(pattern);
    match name {
        Some(name) => format!("{label} {name}"),
        None => label,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn traces_saved_assignments_and_owned_locks_without_crossing_patterns() {
        let mut records = Records::default();
        records.pattern_names.insert(16, "Dawn".into());
        records
            .presets
            .insert((16, 2), BTreeMap::from([(7, 128.0)]));
        records
            .presets
            .insert((16, 3), BTreeMap::from([(0, 2.0), (168, 24.0)]));
        records
            .mappings
            .insert(24, BTreeSet::from([(0, 7913), (0, 7914)]));
        records.record_sequence(16, 1, 257);
        records.locks.push((257, 2, 7, 141.0));
        records.locks.push((258, 2, 7, 142.0));

        let usage = records.resolve(true);

        assert_eq!(usage.by_slot[&128][0].pattern, "B01 Dawn");
        assert_eq!(usage.by_slot[&141][0].machine, "Single Player");
        assert_eq!(usage.by_slot[&7913][0].machine, "Subtracks");
        assert!(usage.limitations.is_empty());
        assert_eq!(usage.by_slot[&141][0].track, "T2");
        assert!(!usage.by_slot.contains_key(&142));
        assert_eq!(usage.by_slot[&7913][0].track, "T3");
        assert_eq!(usage.by_slot[&7914][0].subtrack.as_deref(), Some("1"));
    }
}

#[cfg(test)]
mod wavetable_tests {
    use super::*;

    #[test]
    fn separates_oscillators_locks_and_overlapping_sample_ids() {
        let mut records = Records::default();
        records.presets.insert(
            (0, 1),
            BTreeMap::from([(0, 5.), (940, 7.), (941, 8.), (7, 42.)]),
        );
        records
            .presets
            .insert((0, 2), BTreeMap::from([(0, 6.), (1045, 7.), (940, 99.)]));
        records
            .presets
            .insert((0, 3), BTreeMap::from([(7, 7.), (941, 99.)]));
        records.record_sequence(0, 0, 5);
        records.locks.push((5, 1, 941, 10.));
        let usage = records.resolve(true);
        assert_eq!(usage.wavetables[&7].len(), 2);
        assert_eq!(usage.wavetables[&7][0].oscillator, Some(1));
        assert_eq!(usage.wavetables[&7][1].machine, "Waveswarmer");
        assert_eq!(usage.wavetables[&8][0].oscillator, Some(2));
        assert_eq!(usage.wavetables[&10][0].oscillator, Some(2));
        assert!(!usage.wavetables.contains_key(&99));
        assert_eq!(usage.by_slot[&7].len(), 1);
        assert_eq!(usage.by_slot.len(), 1);
    }

    #[test]
    fn reads_legacy_wavefinder() {
        let mut records = Records::default();
        records
            .presets
            .insert((0, 1), BTreeMap::from([(0, 5.), (792, 12.), (793, 0.)]));
        let usage = records.resolve(false);
        assert_eq!(usage.wavetables.len(), 1);
        assert_eq!(usage.wavetables[&12][0].machine, "Wavefinder");
    }
}

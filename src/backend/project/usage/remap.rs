//! Point saved ProjectV19 references at files that moved to another slot.
//!
//! `writer` calls [`remap`] on each record when slots trade places.

use std::collections::BTreeMap;

use crate::project::pools::Kind;

use super::{
    audio_track, compact, float, sample_parameter, wavetable_parameters,
    whole_number,
};

/// Machines whose sample parameter holds a slot number: Single Player,
/// Grainer and Stretcher. Multi Player and Subtracks hold a mapping number
/// instead, and their mappings name internal IDs.
const SLOT_MACHINES: [u32; 3] = [0, 4, 7];

/// Wavefinder and Waveswarmer.
const WAVETABLE_MACHINES: [u32; 2] = [5, 6];

/// Rewrite one record so references to a moved slot follow its file.
/// Return `None` when the record needs no change.
///
/// A track keeps the slot parameters of machines it isn't using, so those
/// are rewritten too. Switching the machine back then finds the same file.
pub(crate) fn remap(
    key: &str,
    value: &[u8],
    kind: Kind,
    moves: &BTreeMap<u32, u32>,
) -> Result<Option<Vec<u8>>, String> {
    let Some(key) = key.strip_prefix("/project/data/") else {
        return Ok(None);
    };
    let parts: Vec<_> = key.split('/').collect();

    match parts.as_slice() {
        [
            "kits",
            _,
            "data",
            "presets",
            node,
            "data",
            "parameters",
            param,
        ] => {
            let is_slot = audio_track(node).is_some()
                && param
                    .parse()
                    .is_ok_and(|param| is_slot_parameter(kind, param));
            Ok(is_slot
                .then(|| float(value))
                .flatten()
                .and_then(|slot| moved(slot, moves))
                .map(|slot| slot.to_vec()))
        }
        [
            "sequences",
            _,
            "data",
            "group_modifiers" | "event_modifiers",
            _,
        ] if !value.is_empty() => remap_locks(value, kind, moves),
        ["sample_mappings", id] if kind == Kind::Sample => {
            let slots = compact::mapping(value).ok_or_else(|| {
                format!("Sample mapping {id} could not be decoded.")
            })?;

            if slots.iter().any(|(_, slot)| moves.contains_key(slot)) {
                return Err(format!(
                    "Sample mapping {id} points directly to a moved slot, \
                     which is not supported."
                ));
            }
            Ok(None)
        }
        _ => Ok(None),
    }
}

fn remap_locks(
    value: &[u8],
    kind: Kind,
    moves: &BTreeMap<u32, u32>,
) -> Result<Option<Vec<u8>>, String> {
    let locks = compact::locks(value)
        .ok_or("Some parameter locks could not be decoded.")?;
    let mut updated = value.to_vec();

    for lock in locks {
        if super::track_for_node(lock.node).is_some()
            && is_slot_parameter(kind, lock.param)
            && let Some(slot) = moved(lock.value, moves)
        {
            updated[lock.offset..lock.offset + 4].copy_from_slice(&slot);
        }
    }
    Ok((updated != value).then_some(updated))
}

fn is_slot_parameter(kind: Kind, param: u16) -> bool {
    match kind {
        Kind::Sample => SLOT_MACHINES
            .iter()
            .any(|&machine| sample_parameter(machine, true) == Some(param)),
        Kind::Wavetable => WAVETABLE_MACHINES.iter().any(|&machine| {
            wavetable_parameters(machine, true)
                .is_some_and(|params| params.contains(&param))
        }),
    }
}

fn moved(value: f32, moves: &BTreeMap<u32, u32>) -> Option<[u8; 4]> {
    let slot = moves.get(&whole_number(value)?)?;
    Some((*slot as f32).to_le_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    const LOCK: [u8; 30] = [
        2, 0, 1, 0, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0x94, 3, 1,
        7, 0, 0, 0, 0, 0x96, 0x42,
    ];

    fn moves() -> BTreeMap<u32, u32> {
        BTreeMap::from([(75, 200), (200, 75)])
    }

    fn parameter(kind: Kind, node: u16, param: u16, slot: f32) -> Option<f32> {
        let key = format!(
            "/project/data/kits/0000000001/data/presets/{node:010}\
             /data/parameters/{param:010}"
        );
        remap(&key, &slot.to_le_bytes(), kind, &moves())
            .unwrap()
            .map(|value| float(&value).unwrap())
    }

    #[test]
    fn follows_moved_slots_on_every_slot_machine() {
        for param in [7, 715, 1136] {
            let moved = |slot| parameter(Kind::Sample, 404, param, slot);
            assert_eq!(moved(75.0), Some(200.0));
            assert_eq!(moved(200.0), Some(75.0));
            assert_eq!(moved(76.0), None);
        }
    }

    #[test]
    fn keeps_sample_and_wavetable_moves_apart() {
        // Both Wavefinder oscillators, then Waveswarmer.
        for param in [940, 941, 1045] {
            let moved = |kind| parameter(kind, 404, param, 75.0);
            assert_eq!(moved(Kind::Wavetable), Some(200.0));
            assert_eq!(moved(Kind::Sample), None);
        }
        assert_eq!(parameter(Kind::Wavetable, 404, 7, 75.0), None);
    }

    #[test]
    fn leaves_mapping_numbers_and_other_nodes_alone() {
        // Multi Player and Subtracks parameters, then an effect and a track
        // that can't play samples.
        for (node, param) in [(404, 86), (404, 168), (405, 7), (904, 7)] {
            assert_eq!(parameter(Kind::Sample, node, param, 75.0), None);
        }
    }

    #[test]
    fn rewrites_only_the_value_of_a_sample_lock() {
        let key = "/project/data/sequences/0000000001/data\
                   /group_modifiers/0000000000";
        let updated =
            remap(key, &LOCK, Kind::Sample, &moves()).unwrap().unwrap();
        assert_eq!(updated[..26], LOCK[..26]);
        assert_eq!(updated[26..], 200_f32.to_le_bytes());

        let unrelated = BTreeMap::from([(1, 2), (2, 1)]);
        assert_eq!(remap(key, &LOCK, Kind::Sample, &unrelated), Ok(None));
        assert!(remap(key, &LOCK[..20], Kind::Sample, &moves()).is_err());
    }

    #[test]
    fn refuses_a_mapping_that_names_a_moved_slot() {
        let mapping = [
            2, 1, 60, 0, 0, 0x70, 0x42, 1, 255, 1, 0, 0, 0, 0, 0, 75, 0, 0, 0,
            1, 0, 0, 3, b'N', b'e', b'w',
        ];
        let key = "/project/data/sample_mappings/0000000003";
        assert!(remap(key, &mapping, Kind::Sample, &moves()).is_err());
        assert_eq!(
            remap(
                key,
                &mapping,
                Kind::Sample,
                &BTreeMap::from([(1, 2), (2, 1)])
            ),
            Ok(None)
        );
        assert_eq!(remap(key, &mapping, Kind::Wavetable, &moves()), Ok(None));
    }
}

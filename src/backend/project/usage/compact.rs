//! Decode and rewrite the compact postcard values in ProjectV19 records, such
//! as parameter locks and sample mappings.
//!
//! Used by `project::usage` to trace slots, `project::usage::remap` to move
//! them, and `writer::patterns` to move tracks.

use std::ops::Range;

use crate::project::database;

pub(super) fn sequence_id(input: &[u8]) -> Option<u16> {
    Some(split_sequence(input)?.1)
}

/// Split a pattern's track record into everything before its sequence ID,
/// and the ID.
pub(crate) fn split_sequence(input: &[u8]) -> Option<(&[u8], u16)> {
    if input.first() != Some(&2) {
        return None;
    }

    // The final field is the sequence ID. Find its first varint byte by
    // stepping backwards over continuation bytes immediately before the end.
    let mut start = input.len().checked_sub(1)?;
    while start > 0 && input[start - 1] & 0x80 != 0 {
        start -= 1;
    }

    let mut last = &input[start..];
    let sequence = number(&mut last)?.try_into().ok()?;
    (start > 0 && last.is_empty()).then_some((&input[..start], sequence))
}

/// Append a number in the variable-length form these values use.
pub(crate) fn push_number(output: &mut Vec<u8>, mut number: u32) {
    while number >= 128 {
        output.push((number as u8 & 0x7f) | 0x80);
        number >>= 7;
    }
    output.push(number as u8);
}

pub(super) fn mapping(mut input: &[u8]) -> Option<Vec<(u32, u32)>> {
    if number(&mut input)? != 2 {
        return None;
    }

    let mut slots = Vec::new();
    let zones = number(&mut input)?;

    for zone in 0..zones {
        // Nominal pitch and pitch keycenter.
        take(&mut input, 5)?;

        for _ in 0..number(&mut input)? {
            // Nominal velocity.
            take(&mut input, 1)?;

            for _ in 0..number(&mut input)? {
                // Keep-looping flag and loop crossfade, end, mode and start.
                for _ in 0..5 {
                    optional_number(&mut input)?;
                }

                slots.push((zone, number(&mut input)?));

                // Trim end and start.
                optional_number(&mut input)?;
                optional_number(&mut input)?;
            }

            // Selection strategy.
            number(&mut input)?;
        }
    }

    // Mapping kind, optional source path and display name follow the zones.
    optional_number(&mut input)?;

    match number(&mut input)? {
        0 => {}
        1 => string(&mut input)?,
        _ => return None,
    }

    string(&mut input)?;
    input.is_empty().then_some(slots)
}

pub(super) struct Lock {
    pub(super) node: u16,
    pub(super) param: u16,
    pub(super) value: f32,
    /// Position of the four value bytes in the record.
    pub(super) offset: usize,
}

/// Parameter locks that share a node.
struct Group {
    node: u16,
    /// Bytes of the node number in the record.
    bytes: Range<usize>,
    locks: Vec<Lock>,
}

pub(super) fn locks(record: &[u8]) -> Option<Vec<Lock>> {
    let groups = lock_groups(record)?;
    Some(groups.into_iter().flat_map(|group| group.locks).collect())
}

/// Give every lock a new node and value. Locks on one node must stay
/// together. Return `None` if the record can't be read or `change` refuses.
pub(crate) fn rewrite_locks(
    record: &[u8],
    change: impl Fn(u16, u16, f32) -> Option<(u16, f32)>,
) -> Option<Vec<u8>> {
    let mut output = Vec::with_capacity(record.len());
    let mut copied = 0;

    for group in lock_groups(record)? {
        let changes = group
            .locks
            .iter()
            .map(|lock| change(group.node, lock.param, lock.value))
            .collect::<Option<Vec<_>>>()?;
        let node = changes.first().map_or(group.node, |(node, _)| *node);
        output.extend_from_slice(&record[copied..group.bytes.start]);
        push_number(&mut output, node.into());
        copied = group.bytes.end;

        for (lock, (_, value)) in group.locks.iter().zip(changes) {
            output.extend_from_slice(&record[copied..lock.offset]);
            output.extend_from_slice(&value.to_le_bytes());
            copied = lock.offset + 4;
        }
    }
    output.extend_from_slice(&record[copied..]);
    Some(output)
}

fn lock_groups(record: &[u8]) -> Option<Vec<Group>> {
    let mut input = record;

    if number(&mut input)? != 2 {
        return None;
    }

    // Chance and condition are distinct from the parameter locks below.
    optional_number(&mut input)?;
    condition(&mut input)?;

    // Optional built-in sequencer locks precede the destination map.
    for _ in 0..12 {
        match number(&mut input)? {
            0 => {}
            1 => {
                constant_lock(&mut input)?;
            }
            _ => return None,
        }
    }

    let mut result = Vec::new();
    for _ in 0..number(&mut input)? {
        let start = record.len() - input.len();
        let node = number(&mut input)?.try_into().ok()?;
        let bytes = start..record.len() - input.len();
        let mut locks = Vec::new();

        for _ in 0..number(&mut input)? {
            let param = number(&mut input)?.try_into().ok()?;
            let value = constant_lock(&mut input)?;
            locks.push(Lock {
                node,
                param,
                value,
                offset: record.len() - input.len() - 4,
            });
        }
        result.push(Group { node, bytes, locks });
    }

    input.is_empty().then_some(result)
}

fn condition(input: &mut &[u8]) -> Option<()> {
    match number(input)? {
        0 => return Some(()),
        1 => {}
        _ => return None,
    }

    match number(input)? {
        0 => {
            for _ in 0..3 {
                number(input)?;
            }
        }
        2 => {
            // A bit vector stores its bit order, width, head, bit count
            // and backing words.
            string(input)?;
            for _ in 0..3 {
                number(input)?;
            }
            for _ in 0..number(input)? {
                number(input)?;
            }
        }
        4 => {
            number(input)?;
        }
        _ => return None,
    }

    Some(())
}

fn constant_lock(input: &mut &[u8]) -> Option<f32> {
    match number(input)? {
        0 => {}
        1 => {
            take(input, 1)?;
        }
        _ => return None,
    }

    if number(input)? != 0 {
        return None;
    }

    super::float(take(input, 4)?)
}

fn string(input: &mut &[u8]) -> Option<()> {
    let length = number(input)?.try_into().ok()?;
    std::str::from_utf8(take(input, length)?).ok()?;
    Some(())
}

fn optional_number(input: &mut &[u8]) -> Option<()> {
    match number(input)? {
        0 => Some(()),
        1 => number(input).map(|_| ()),
        _ => None,
    }
}

fn number(input: &mut &[u8]) -> Option<u32> {
    database::varint(input).ok()?.try_into().ok()
}

fn take<'a>(input: &mut &'a [u8], length: usize) -> Option<&'a [u8]> {
    input.split_off(..length)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_multiple_samples_in_one_subtrack() {
        let value = [
            2, 1, 60, 0, 0, 0x70, 0x42, 1, 255, 2, 0, 0, 0, 0, 0, 0xe1, 0x3d,
            0, 0, 0, 0, 0, 0, 0, 0xce, 0x3d, 0, 0, 0, 1, 0, 0, 3, b'N', b'e',
            b'w',
        ];

        assert_eq!(mapping(&value), Some(vec![(0, 7905), (0, 7886)]));
        assert!(mapping(&value[..value.len() - 1]).is_none());
    }

    #[test]
    fn decodes_sample_lock_on_conditional_trig() {
        let value = [
            2, 0, 1, 0, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0x94,
            3, 1, 7, 0, 0, 0, 0, 0x96, 0x42,
        ];

        let locks = locks(&value).unwrap();
        assert_eq!(locks.len(), 1);
        assert_eq!((locks[0].node, locks[0].param), (404, 7));
        assert_eq!(locks[0].value, 75.0);
        assert_eq!(value[locks[0].offset..], 75_f32.to_le_bytes());
    }
}

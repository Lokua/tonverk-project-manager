//! Keep a readable record of saved changes inside the project folder.
//!
//! Each save adds one JSON line. The file name must not end in `.log` or
//! `.sst`, which the project reader treats as database files.

use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;

use crate::usage::{self, Hit};

use super::{ChangeSet, Result};

pub(super) const FILE_NAME: &str = "project-manager-changes.jsonl";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Entry<'a> {
    saved_at: String,
    project: &'a str,
    /// Folder beside the project that holds the version before this save.
    backup: String,
    changes: Vec<Change<'a>>,
    /// Reasons the pattern lists may be incomplete.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    limitations: Vec<String>,
}

#[derive(Serialize)]
struct Change<'a> {
    slot: String,
    id: u32,
    before: &'a str,
    after: &'a str,
    patterns: Vec<Pattern>,
}

#[derive(Serialize)]
struct Pattern {
    pattern: String,
    tracks: Vec<Track>,
}

#[derive(Serialize)]
struct Track {
    track: String,
    machine: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    subtrack: Option<String>,
}

/// Copy the project's history into its stage and add an entry for this save.
/// `baseline` is the project table from before the changes.
pub(super) fn append(
    source: &Path,
    stage: &Path,
    project: &str,
    baseline: &[u8],
    changes: &ChangeSet,
) -> Result<()> {
    let previous = source.join(FILE_NAME);
    let history = match previous.symlink_metadata() {
        Ok(meta) if meta.is_file() => fs::read(previous)?,
        Ok(_) => {
            return Err(format!("Expected {FILE_NAME} to be a file.").into());
        }
        Err(error) if error.kind() == ErrorKind::NotFound => Vec::new(),
        Err(error) => return Err(error.into()),
    };
    let backup = stage.file_name().unwrap_or_default().to_string_lossy();
    let mut line = entry(project, &backup, baseline, changes)?;
    line.push('\n');

    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(stage.join(FILE_NAME))?;
    file.write_all(&history)?;
    if history.last().is_some_and(|&byte| byte != b'\n') {
        file.write_all(b"\n")?;
    }
    file.write_all(line.as_bytes())?;
    Ok(())
}

pub(super) fn entry(
    project: &str,
    backup: &str,
    baseline: &[u8],
    changes: &ChangeSet,
) -> Result<String> {
    let mut usage = usage::trace(baseline);
    let entry = Entry {
        saved_at: timestamp(SystemTime::now().duration_since(UNIX_EPOCH)?),
        project,
        backup: backup.to_owned(),
        changes: changes
            .replacements
            .iter()
            .map(|(&id, (before, after))| Change {
                slot: slot_label(id),
                id,
                before,
                after,
                patterns: group(usage.by_slot.remove(&id).unwrap_or_default()),
            })
            .collect(),
        limitations: usage.limitations,
    };
    Ok(serde_json::to_string(&entry)?)
}

/// Hits arrive sorted by pattern and then track.
fn group(hits: Vec<Hit>) -> Vec<Pattern> {
    let mut patterns = Vec::<Pattern>::new();
    for hit in hits {
        let track = Track {
            track: hit.track,
            machine: hit.machine,
            subtrack: hit.subtrack,
        };
        match patterns.last_mut() {
            Some(last) if last.pattern == hit.pattern => {
                last.tracks.push(track);
            }
            _ => patterns.push(Pattern {
                pattern: hit.pattern,
                tracks: vec![track],
            }),
        }
    }
    patterns
}

/// Match the slot names in the UI. Banks A to H hold 128 IDs each.
fn slot_label(id: u32) -> String {
    let bank = char::from(b'A' + (id / 128) as u8);
    format!("{bank}{}", id % 128)
}

/// Format time since the Unix epoch as UTC, such as 2026-12-22T05:33:18Z.
fn timestamp(since_epoch: Duration) -> String {
    let seconds = since_epoch.as_secs();
    let mut days = seconds / 86_400;
    let mut year = 1970;
    while days >= days_in_year(year) {
        days -= days_in_year(year);
        year += 1;
    }

    let february = days_in_year(year) - 337;
    let mut month = 1;
    for length in [31, february, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] {
        if days < length {
            break;
        }
        days -= length;
        month += 1;
    }

    format!(
        "{year}-{month:02}-{:02}T{:02}:{:02}:{:02}Z",
        days + 1,
        seconds / 3600 % 24,
        seconds / 60 % 60,
        seconds % 60,
    )
}

fn days_in_year(year: u64) -> u64 {
    let leap = year.is_multiple_of(4)
        && (!year.is_multiple_of(100) || year.is_multiple_of(400));
    if leap { 366 } else { 365 }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_utc_timestamps() {
        let format = |seconds| timestamp(Duration::from_secs(seconds));
        assert_eq!(format(0), "1970-01-01T00:00:00Z");
        assert_eq!(format(1_709_210_096), "2024-02-29T12:34:56Z");
        assert_eq!(format(1_735_689_599), "2024-12-31T23:59:59Z");
        assert_eq!(format(1_797_917_598), "2026-12-22T05:33:18Z");
    }

    #[test]
    fn groups_every_track_under_its_pattern() {
        let hit = |pattern: &str, track: &str, subtrack: Option<&str>| Hit {
            pattern: pattern.into(),
            track: track.into(),
            machine: "Subtracks",
            subtrack: subtrack.map(Into::into),
            oscillator: None,
        };
        let patterns = group(vec![
            hit("A01", "T1", None),
            hit("A01", "T4", Some("2")),
            hit("B01 Dawn", "T1", None),
        ]);
        assert_eq!(
            serde_json::to_value(patterns).unwrap(),
            serde_json::json!([
                {
                    "pattern": "A01",
                    "tracks": [
                        { "track": "T1", "machine": "Subtracks" },
                        {
                            "track": "T4",
                            "machine": "Subtracks",
                            "subtrack": "2",
                        },
                    ],
                },
                {
                    "pattern": "B01 Dawn",
                    "tracks": [{ "track": "T1", "machine": "Subtracks" }],
                },
            ])
        );
    }

    #[test]
    fn names_slots_like_the_editor() {
        assert_eq!(slot_label(11), "A11");
        assert_eq!(slot_label(550), "E38");
        assert_eq!(slot_label(1023), "H127");
    }
}

//! Keep a readable record of saved changes inside the project folder.
//!
//! Each save adds one JSON line. The file name must not end in `.log` or
//! `.sst`, which the project reader treats as database files.
//!
//! `writer::publish` calls [`append`] during each save.

use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;

use crate::project::pools::Kind;
use crate::project::usage::{self, Hit};

use super::{ChangeSet, Result, label, patterns};

pub(super) const FILE_NAME: &str = "project-manager-changes.jsonl";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Entry<'a> {
    saved_at: String,
    project: &'a str,
    /// Folder in the app's backups that holds the version before this save.
    backup: String,
    changes: Vec<Change<'a>>,
    /// Slots that traded places, with the patterns that followed them.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    moves: Vec<Move>,
    /// Pattern and track edits, in the order they were applied.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    patterns: Vec<String>,
    /// Reasons the pattern lists may be incomplete.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    limitations: Vec<String>,
}

#[derive(Serialize)]
struct Change<'a> {
    kind: Kind,
    slot: String,
    id: u32,
    before: Option<&'a str>,
    after: Option<&'a str>,
    /// Patterns that pointed to this slot before the save.
    patterns: Vec<Pattern>,
}

#[derive(Serialize)]
struct Move {
    kind: Kind,
    from: String,
    to: String,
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
    #[serde(skip_serializing_if = "Option::is_none")]
    oscillator: Option<u8>,
}

/// Copy the project's history into its stage and add an entry for this save.
/// `baseline` is the project table from before the changes.
pub(super) fn append(
    source: &Path,
    stage: &Path,
    backup: &str,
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
    let mut line = entry(project, backup, baseline, changes)?;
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
    let usage = usage::trace(baseline);
    let players = |kind, id| {
        group(usage.slots(kind).get(&id).cloned().unwrap_or_default())
    };
    let mut entries = Vec::new();
    let mut moves = Vec::new();

    for (kind, slots) in changes.pools() {
        entries.extend(slots.assignments.iter().map(|(&id, assignment)| {
            Change {
                kind,
                slot: label(kind, id),
                id,
                before: assignment.before.as_deref(),
                after: assignment.after.as_deref(),
                patterns: players(kind, id),
            }
        }));
        moves.extend(slots.moves.iter().map(|(&from, &to)| Move {
            kind,
            from: label(kind, from),
            to: label(kind, to),
            patterns: players(kind, from),
        }));
    }

    let entry = Entry {
        saved_at: timestamp(SystemTime::now().duration_since(UNIX_EPOCH)?),
        project,
        backup: backup.to_owned(),
        changes: entries,
        moves,
        patterns: changes.patterns.iter().map(patterns::describe).collect(),
        limitations: usage.limitations.clone(),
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
            oscillator: hit.oscillator,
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

/// Format time since the Unix epoch as UTC, such as 2026-12-22T05:33:18Z.
pub(super) fn timestamp(since_epoch: Duration) -> String {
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
        assert_eq!(label(Kind::Sample, 11), "A11");
        assert_eq!(label(Kind::Sample, 550), "E38");
        assert_eq!(label(Kind::Sample, 1023), "H127");
        assert_eq!(label(Kind::Wavetable, 12), "WT 12");
    }
}

//! Stage and verify Tonverk OS 1.5.2 edits. No writable database handle
//! ever points into the supplied card. Publishing is a separate Save step.

mod history;
mod publish;
mod staging;

pub use publish::save;

use std::collections::BTreeMap;
use std::error::Error;
use std::path::Path;

use rocksdb::{
    BottommostLevelCompaction, Cache, CompactOptions, DB, Env, IteratorMode,
    Options, WriteBatch, WriteOptions,
};

use crate::{audio, pool, table};
use staging::Scratch;

type Result<T> = std::result::Result<T, Box<dyn Error + Send + Sync>>;
type Records = BTreeMap<Vec<u8>, Vec<u8>>;

/// Expected old and new assignments for a single saved project.
/// The writer currently supports replacing existing bank assignments only.
#[derive(Default)]
pub struct ChangeSet {
    replacements: BTreeMap<u32, (String, String)>,
}

impl ChangeSet {
    /// Plan a replacement without changing the slot ID or any other mapping.
    /// Use the stored card paths, including any original mount prefix.
    pub fn replace_sample(
        &mut self,
        id: u32,
        expected: &str,
        replacement: &str,
    ) -> Result<()> {
        if !(1..1024).contains(&id) {
            return Err("Expected a populated bank slot from 1 to 1023.".into());
        }

        if self.replacements.contains_key(&id) {
            return Err(format!("Duplicate edit for slot {id}.").into());
        }

        self.replacements
            .insert(id, (expected.into(), replacement.into()));
        Ok(())
    }

    fn validate(&self, root: &Path, records: &mut Records) -> Result<()> {
        for (&id, (before, after)) in &self.replacements {
            let key = format!("/project/data/samples/{id:010}");
            let value = records
                .get_mut(key.as_bytes())
                .ok_or_else(|| format!("Missing sample slot {id}."))?;

            if *value != packed_path(before) {
                return Err(
                    format!("Slot {id} changed since it was loaded.").into()
                );
            }

            validate_sample(root, after)?;
            *value = packed_path(after);
        }
        Ok(())
    }
}

/// A verified temporary database. Dropping this handle discards the stage.
/// The original project is never replaced by this API.
pub struct VerifiedProject {
    scratch: Scratch,
    records: usize,
}

impl VerifiedProject {
    /// Directory containing the verified RocksDB files.
    pub fn path(&self) -> &Path {
        &self.scratch.0
    }

    /// Number of key/value pairs checked after closing and reopening.
    pub fn records(&self) -> usize {
        self.records
    }
}

/// Rebuild a saved project in isolation, then compare every record with
/// the planned state. An empty change set exercises the same write path.
///
/// `project` is the name of a directory directly under `User/Projects`.
/// Reject pending writes, unknown formats, and stale slot assignments.
/// On failure, the temporary database is discarded.
pub fn stage(
    root: &Path,
    project: &str,
    changes: &ChangeSet,
) -> Result<VerifiedProject> {
    let root = root.canonicalize()?;
    let scratch = Scratch::snapshot(&root, project, &std::env::temp_dir())?;
    verify_stage(&root, scratch, changes, None)
}

fn verify_stage(
    root: &Path,
    scratch: Scratch,
    changes: &ChangeSet,
    baseline: Option<&[u8]>,
) -> Result<VerifiedProject> {
    let path = &scratch.0;
    let (_, bytes) = pool::read_assignments(path)?;
    if baseline.is_some_and(|baseline| baseline != bytes) {
        return Err(
            "The saved project changed. Reopen it before editing.".into()
        );
    }

    let mut expected = records(&bytes)?;

    if expected.get(b"/project/tag".as_slice()).map(Vec::as_slice)
        != Some(b"ProjectV19")
    {
        return Err("Only ProjectV19 is supported for editing.".into());
    }

    // Make sure the table reader and the manifest agree before any edits.
    verify(path, &expected)?;
    changes.validate(root, &mut expected)?;
    rewrite(path, &expected)?;
    staging::check_version(path)?;
    verify(path, &expected)?;

    let (pool, bytes) = pool::read_assignments(path)?;
    if records(&bytes)? != expected {
        return Err(
            "The saved table differs from the verified database.".into()
        );
    }

    for (&id, (_, after)) in &changes.replacements {
        if !pool
            .samples()
            .any(|(slot, name)| slot == id && name == after)
        {
            return Err(format!("Failed to verify sample slot {id}.").into());
        }
        validate_sample(root, after)?;
    }

    Ok(VerifiedProject {
        scratch,
        records: expected.len(),
    })
}

pub(crate) fn validate_sample(root: &Path, path: &str) -> Result<()> {
    let file = audio::resolve(root, path)?;

    if !file
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("wav"))
    {
        return Err("Expected a WAV file on the selected card.".into());
    }

    let header = audio::wave_header(&mut std::fs::File::open(file)?)?;
    if &header[..4] != b"RIFF" {
        return Err("Expected a RIFF/WAVE sample.".into());
    }
    Ok(())
}

pub(crate) fn can_edit(root: &Path, relative: &Path, table: &[u8]) -> bool {
    let Ok(root) = root.canonicalize() else {
        return false;
    };
    if root.starts_with("/Volumes") {
        return false;
    }
    let Some(project) = relative
        .strip_prefix("User/Projects")
        .ok()
        .and_then(Path::to_str)
    else {
        return false;
    };
    let Ok(source) = staging::project_path(&root, project) else {
        return false;
    };
    if staging::check_version(&source).is_err() {
        return false;
    }
    let mut supported = false;
    table::visit(table, b"/project/tag", |key, value| {
        supported |= key.is_empty() && value == b"ProjectV19";
        Ok(())
    })
    .is_ok()
        && supported
}

fn packed_path(path: &str) -> Vec<u8> {
    // ProjectV19 stores variant 2 followed by a varint byte length.
    let mut bytes = vec![2];
    let mut length = path.len();
    while length >= 128 {
        bytes.push((length as u8 & 0x7f) | 0x80);
        length >>= 7;
    }
    bytes.push(length as u8);
    bytes.extend_from_slice(path.as_bytes());
    bytes
}

fn records(bytes: &[u8]) -> Result<Records> {
    let mut rows = Records::new();
    table::visit(bytes, b"", |key, value| {
        if rows
            .insert(key.as_bytes().to_vec(), value.to_vec())
            .is_some()
        {
            return Err("Multiple versions of a project key.");
        }
        Ok(())
    })?;
    Ok(rows)
}

fn rewrite(path: &Path, expected: &Records) -> Result<()> {
    let (options, families) = Options::load_latest(
        path,
        Env::new()?,
        false,
        Cache::new_lru_cache(8 * 1024 * 1024),
    )?;

    if families.len() != 1 || families[0].name() != "default" {
        return Err("Expected a single default column family.".into());
    }

    let db = DB::open_cf_descriptors(&options, path, families)?;
    let mut batch = WriteBatch::default();
    for (key, value) in expected {
        batch.put(key, value);
    }

    let mut write = WriteOptions::default();
    write.set_sync(true);
    db.write_opt(batch, &write)?;
    db.flush()?;

    // The app's independent reader requires one fully compacted SST.
    let mut compact = CompactOptions::default();
    compact.set_bottommost_level_compaction(BottommostLevelCompaction::Force);
    db.compact_range_opt::<&[u8], &[u8]>(None, None, &compact);
    Ok(())
}

fn verify(path: &Path, expected: &Records) -> Result<()> {
    let db = DB::open_for_read_only(&Options::default(), path, false)?;
    let mut rows = db.iterator(IteratorMode::Start);
    for (key, value) in expected {
        let Some(row) = rows.next() else {
            return Err("Database ended before all keys were verified.".into());
        };
        let (actual_key, actual_value) = row?;

        if actual_key.as_ref() != key || actual_value.as_ref() != value {
            return Err(format!(
                "Database mismatch at {:?}.",
                String::from_utf8_lossy(key)
            )
            .into());
        }
    }

    if rows.next().transpose()?.is_some() {
        return Err("Unexpected additional project keys.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests;

//! Change a saved project. This is the only code that does.
//!
//! A [`ChangeSet`] holds the planned edits. They are applied to a temporary
//! copy and verified there for Tonverk OS 1.5.2. No writable database handle
//! ever points into the supplied card. Publishing is a separate Save step.
//!
//! `app::session` calls [`can_edit`] when a project opens and [`save`] when the
//! user saves. `card::audio_files` calls [`validate_sample`], so the file
//! browser only plays files that could be assigned.

mod history;
mod patterns;
mod publish;
mod staging;

pub use publish::save;

use std::collections::{BTreeMap, BTreeSet};
use std::error::Error;
use std::path::Path;

use rocksdb::{
    BottommostLevelCompaction, Cache, CompactOptions, DB, Env, IteratorMode,
    Options, WriteBatch, WriteOptions,
};

use crate::card::audio_files;
use crate::project::patterns::PatternEdit;
use crate::project::pools::{Kind, Pools};
use crate::project::usage::{self, Usage};
use crate::project::{database, pools};
use staging::Scratch;

type Result<T> = std::result::Result<T, Box<dyn Error + Send + Sync>>;
type Records = BTreeMap<Vec<u8>, Vec<u8>>;

/// Expected edits to the slots and patterns of a single saved project.
/// Internal samples and mappings stay as they are.
#[derive(Default)]
pub struct ChangeSet {
    samples: SlotChanges,
    wavetables: SlotChanges,
    /// Applied in order, after the slots.
    patterns: Vec<PatternEdit>,
}

/// Edits to one pool of slots.
#[derive(Default)]
struct SlotChanges {
    assignments: BTreeMap<u32, Assignment>,
    moves: BTreeMap<u32, u32>,
}

/// The stored card path of a slot, or `None` while it is empty.
/// Paths include any original mount prefix.
struct Assignment {
    before: Option<String>,
    after: Option<String>,
}

impl ChangeSet {
    /// Plan a slot's new contents without changing any reference to it.
    pub fn assign(
        &mut self,
        kind: Kind,
        id: u32,
        before: Option<&str>,
        after: Option<&str>,
    ) -> Result<()> {
        check_slot(kind, id)?;

        if before == after {
            return Err(
                format!("Nothing changes in {}.", label(kind, id)).into()
            );
        }

        let assignment = Assignment {
            before: before.map(Into::into),
            after: after.map(Into::into),
        };
        let assignments = &mut self.slots_mut(kind).assignments;
        if assignments.insert(id, assignment).is_some() {
            return Err(
                format!("Duplicate edit for {}.", label(kind, id)).into()
            );
        }
        Ok(())
    }

    /// Point every reference to `from` at `to`. The slots' new contents are
    /// planned separately with [`ChangeSet::assign`].
    pub fn move_references(
        &mut self,
        kind: Kind,
        from: u32,
        to: u32,
    ) -> Result<()> {
        check_slot(kind, from)?;
        check_slot(kind, to)?;

        let moves = &mut self.slots_mut(kind).moves;
        if from == to || moves.insert(from, to).is_some() {
            return Err(
                format!("Invalid move for {}.", label(kind, from)).into()
            );
        }
        Ok(())
    }

    /// Plan an edit that sees the result of the pattern edits before it.
    pub fn edit_pattern(&mut self, edit: PatternEdit) -> Result<()> {
        patterns::check(&edit)?;
        self.patterns.push(edit);
        Ok(())
    }

    fn is_empty(&self) -> bool {
        self.patterns.is_empty()
            && self.pools().iter().all(|(_, slots)| {
                slots.assignments.is_empty() && slots.moves.is_empty()
            })
    }

    fn pools(&self) -> [(Kind, &SlotChanges); 2] {
        [
            (Kind::Sample, &self.samples),
            (Kind::Wavetable, &self.wavetables),
        ]
    }

    fn slots_mut(&mut self, kind: Kind) -> &mut SlotChanges {
        match kind {
            Kind::Sample => &mut self.samples,
            Kind::Wavetable => &mut self.wavetables,
        }
    }

    /// Apply the slot changes to `records`, which still hold the saved
    /// project.
    fn apply(
        &self,
        root: &Path,
        records: &mut Records,
        usage: &Usage,
    ) -> Result<()> {
        for (kind, slots) in self.pools() {
            slots.apply(kind, root, records, usage)?;
        }
        Ok(())
    }

    /// Check that every reference still finds its file and that nothing
    /// else about pattern usage changed.
    fn verify_usage(&self, before: &Usage, after: &Usage) -> Result<()> {
        let is_expected = self.pools().iter().all(|(kind, slots)| {
            let expected: BTreeMap<_, _> = before
                .slots(*kind)
                .iter()
                .map(|(id, hits)| (*slots.moves.get(id).unwrap_or(id), hits))
                .collect();
            expected
                .into_iter()
                .eq(after.slots(*kind).iter().map(|(&id, hits)| (id, hits)))
        });

        if !is_expected || before.limitations != after.limitations {
            return Err("Pattern usage changed unexpectedly.".into());
        }
        Ok(())
    }

    fn verify_paths(&self, pools: &Pools) -> Result<()> {
        for (kind, slots) in self.pools() {
            for (&id, Assignment { after, .. }) in &slots.assignments {
                if pools.path(kind, id) != after.as_deref() {
                    return Err(format!(
                        "Failed to verify {}.",
                        label(kind, id)
                    )
                    .into());
                }
            }
        }
        Ok(())
    }
}

impl SlotChanges {
    fn apply(
        &self,
        kind: Kind,
        root: &Path,
        records: &mut Records,
        usage: &Usage,
    ) -> Result<()> {
        // Two slots merging into one would lose track of who uses what.
        let targets: BTreeSet<_> = self.moves.values().collect();
        if !targets.iter().copied().eq(self.moves.keys()) {
            return Err("Moves must trade places between slots.".into());
        }

        let moving: BTreeMap<_, _> = self
            .moves
            .iter()
            .filter_map(|(from, &to)| {
                Some((to, records.get(&slot_key(kind, *from))?.clone()))
            })
            .collect();
        let unreadable = usage.limitations.first();

        for (&id, Assignment { before, after }) in &self.assignments {
            let key = slot_key(kind, id);
            let saved = before.as_deref().map(|path| encode_path(kind, path));
            if records.get(&key) != saved.as_ref() {
                return Err(format!(
                    "{} changed since it was loaded.",
                    label(kind, id)
                )
                .into());
            }

            if let Some(after) = after {
                let value = encode_path(kind, after);
                // A missing file can still move with its slot.
                if moving.get(&id) != Some(&value) {
                    validate_sample(root, after)?;
                }
                records.insert(key, value);
            } else {
                records.remove(&key);
            }
        }

        // A slot can only lose its file if no pattern plays it directly.
        for (&id, Assignment { before, .. }) in &self.assignments {
            let to = self.moves.get(&id).unwrap_or(&id);
            let kept = records.contains_key(&slot_key(kind, *to));
            if before.is_none() || kept {
                continue;
            }
            if usage.slots(kind).contains_key(&id) {
                return Err(format!(
                    "{} is used by patterns and can't be cleared.",
                    label(kind, id)
                )
                .into());
            }
            if let Some(reason) = unreadable {
                return Err(reason.as_str().into());
            }
        }

        if self.moves.is_empty() {
            return Ok(());
        }
        if let Some(reason) = unreadable {
            return Err(reason.as_str().into());
        }
        for (key, value) in records {
            let key = std::str::from_utf8(key)?;
            if let Some(updated) = usage::remap(key, value, kind, &self.moves)?
            {
                *value = updated;
            }
        }
        Ok(())
    }
}

/// Slot 0 always means Off.
fn check_slot(kind: Kind, id: u32) -> Result<()> {
    let last = match kind {
        Kind::Sample => 1023,
        Kind::Wavetable => 127,
    };
    if !(1..=last).contains(&id) {
        return Err(format!("Expected a slot from 1 to {last}.").into());
    }
    Ok(())
}

fn slot_key(kind: Kind, id: u32) -> Vec<u8> {
    let pool = match kind {
        Kind::Sample => "samples",
        Kind::Wavetable => "wavetables",
    };
    format!("/project/data/{pool}/{id:010}").into_bytes()
}

/// Wavetable records hold the bare path. Sample records pack it.
fn encode_path(kind: Kind, path: &str) -> Vec<u8> {
    match kind {
        Kind::Sample => packed_path(path),
        Kind::Wavetable => path.into(),
    }
}

/// Match the slot names in the UI. Banks A to H hold 128 IDs each.
fn label(kind: Kind, id: u32) -> String {
    match kind {
        Kind::Sample => {
            let bank = char::from(b'A' + (id / 128) as u8);
            format!("{bank}{}", id % 128)
        }
        Kind::Wavetable => format!("WT {id}"),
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
    let (_, bytes) = pools::read_assignments(path)?;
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
    let usage = usage::trace(&bytes);
    changes.apply(root, &mut expected, &usage)?;
    // Slots and patterns are traced one after the other, so neither check
    // has to account for the other's edits.
    let arranged = usage::trace_records(&expected);
    changes.verify_usage(&usage, &arranged)?;
    patterns::apply(&changes.patterns, &mut expected)?;
    rewrite(path, &expected)?;
    staging::check_version(path)?;
    verify(path, &expected)?;

    let (pools, bytes) = pools::read_assignments(path)?;
    if records(&bytes)? != expected {
        return Err(
            "The saved table differs from the verified database.".into()
        );
    }

    patterns::verify_usage(
        &changes.patterns,
        &arranged,
        &usage::trace(&bytes),
    )?;
    changes.verify_paths(&pools)?;

    Ok(VerifiedProject {
        scratch,
        records: expected.len(),
    })
}

pub(crate) fn validate_sample(root: &Path, path: &str) -> Result<()> {
    let file = audio_files::resolve(root, path)?;

    if !file
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("wav"))
    {
        return Err("Expected a WAV file on the selected card.".into());
    }

    let header = audio_files::wave_header(&mut std::fs::File::open(file)?)?;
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
    database::visit(table, b"/project/tag", |key, value| {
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
    database::visit(bytes, b"", |key, value| {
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
    for row in db.iterator(IteratorMode::Start) {
        let (key, _) = row?;
        if !expected.contains_key(key.as_ref()) {
            batch.delete(key);
        }
    }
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

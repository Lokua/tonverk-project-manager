//! Make the temporary copy of a project that edits are applied to, and check
//! that its database is one the app can edit.
//!
//! Used by `writer` and `writer::publish`. The copy is deleted when its
//! [`Scratch`] is dropped.

use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use super::Result;

/// Tells apart stages made within the same tick of the clock.
static STAGES: AtomicU64 = AtomicU64::new(0);

pub(super) struct Scratch(pub(super) PathBuf);

impl Scratch {
    pub(super) fn new_in(parent: &Path) -> Result<Self> {
        let stamp = SystemTime::now().duration_since(UNIX_EPOCH)?.as_nanos();
        let count = STAGES.fetch_add(1, Ordering::Relaxed);
        let process = std::process::id();
        let name = format!("tonverk-stage-{process}-{stamp}-{count}");
        let path = parent.join(name);
        fs::create_dir(&path)?;
        Ok(Self(path))
    }

    pub(super) fn snapshot(
        root: &Path,
        project: &str,
        parent: &Path,
    ) -> Result<Self> {
        let source = project_path(root, project)?;
        Self::copy_database(&source, parent)
    }

    pub(super) fn copy_database(source: &Path, parent: &Path) -> Result<Self> {
        let scratch = Self::new_in(parent)?;

        for name in database_files(source)? {
            fs::copy(source.join(&name), scratch.0.join(name))?;
        }

        check_version(&scratch.0)?;
        Ok(scratch)
    }
}

pub(super) fn project_path(root: &Path, project: &str) -> Result<PathBuf> {
    if Path::new(project).file_name() != Some(project.as_ref())
        || project.starts_with('.')
    {
        return Err("Expected a saved project name.".into());
    }

    let source = root.join("User/Projects").join(project);
    if source.canonicalize()? != source {
        return Err("Cannot edit a linked project.".into());
    }

    Ok(source)
}

impl Drop for Scratch {
    fn drop(&mut self) {
        if !self.0.as_os_str().is_empty()
            && let Err(error) = fs::remove_dir_all(&self.0)
        {
            eprintln!("Could not discard stage {}: {error}", self.0.display());
        }
    }
}

pub(super) fn check_version(path: &Path) -> Result<()> {
    let mut latest = None;
    for entry in fs::read_dir(path)? {
        let entry = entry?;
        let name = entry.file_name();
        if let Some(number) = name.to_string_lossy().strip_prefix("OPTIONS-") {
            let number = number.parse::<u64>()?;
            latest = latest.max(Some((number, entry.path())));
        }
    }
    let (_, options) = latest.ok_or("Missing project options.")?;
    let contents = fs::read_to_string(options)?;
    let mut versions = contents
        .lines()
        .filter_map(|line| line.trim().strip_prefix("rocksdb_version="));

    if versions.next() != Some("10.4.2") || versions.next().is_some() {
        return Err("Expected RocksDB 10.4.2.".into());
    }
    Ok(())
}

/// Names of the files that make up a saved database, without its logs, locks or
/// anything else in the folder.
pub(super) fn database_files(folder: &Path) -> Result<Vec<OsString>> {
    let mut names = Vec::new();

    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        let name = entry.file_name();

        if !name.to_str().is_some_and(is_database_file) {
            continue;
        }

        if !entry.file_type()?.is_file() {
            return Err("Expected a regular database file.".into());
        }

        names.push(name);
    }

    Ok(names)
}

fn is_database_file(name: &str) -> bool {
    let number = name
        .strip_prefix("MANIFEST-")
        .or_else(|| name.strip_prefix("OPTIONS-"))
        .or_else(|| name.strip_suffix(".log"))
        .or_else(|| name.strip_suffix(".sst"));
    matches!(name, "CURRENT" | "IDENTITY")
        || number.is_some_and(|digits| {
            !digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit())
        })
}

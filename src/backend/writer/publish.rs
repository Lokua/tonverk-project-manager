//! Save verified edits: back up the project, then replace its database without
//! a moment where neither version is complete.
//!
//! `app::session` calls [`save`], through `writer`.

use std::ffi::OsStr;
use std::fs::{self, File};
use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::card;
use crate::project::pools;

use super::{ChangeSet, Result, Scratch, history, staging, verify_stage};

/// Verify edits against the table originally loaded by the editor, back up the
/// saved project, then replace its database with the verified one.
///
/// `data` is the app's own data folder. Staging and backups stay there, so
/// nothing is ever created beside the project.
/// The project's change history includes these edits.
/// Returns the location of the previous project for recovery, which is a new
/// folder under `Backups` in the data folder.
pub fn save(
    root: &Path,
    project: &str,
    baseline: &[u8],
    changes: &ChangeSet,
    data: &Path,
) -> Result<PathBuf> {
    let root = root.canonicalize()?;

    if root.starts_with("/Volumes") {
        return Err(
            "Choose a working copy on your computer to edit projects.".into()
        );
    }

    if changes.is_empty() {
        return Err("No changes to save.".into());
    }

    let source = staging::project_path(&root, project)?;
    fs::create_dir_all(data)?;
    let lock = File::create(data.join("save.lock"))?;
    lock.try_lock()
        .map_err(|error| format!("Another save is running: {error}"))?;

    let staging = create_staging_folder(data)?;
    let scratch = Scratch::snapshot(&root, project, &staging)?;
    let verified = verify_stage(&root, scratch, changes, Some(baseline))?;

    // Discarded again unless the save succeeds.
    let backups = data.join("Backups");
    let mut backup = back_up(&root, &source, project, baseline, &backups)?;
    let name = card::portable_path(backup.0.strip_prefix(&backups)?);
    history::append(
        &source,
        verified.path(),
        &name,
        project,
        baseline,
        changes,
    )?;

    if staging::project_path(&root, project)? != source
        || pools::read_assignments(&source)?.1 != baseline
    {
        return Err("The saved project changed during verification.".into());
    }

    replace_database(verified.path(), &source)?;
    let saved = std::mem::take(&mut backup.0);

    // The edits are saved, so a problem from here on isn't a failed save.
    let history = history::FILE_NAME;
    if let Err(error) =
        copy_file(&verified.path().join(history), &source.join(history))
    {
        eprintln!("Saved project, but not its change history: {error}");
    }

    if let Err(error) = remove_replaced_files(verified.path(), &source) {
        eprintln!("Saved project, but could not remove old files: {error}");
    }

    Ok(saved)
}

/// Switch a project to the staged database without a moment where neither
/// version is complete.
///
/// RocksDB finds a database through its `CURRENT` file, and never reuses the
/// name of a live file. The new files can sit next to the old ones until
/// `CURRENT` is replaced. If anything fails before that, they are removed.
pub(super) fn replace_database(stage: &Path, project: &Path) -> Result<()> {
    let mut added = AddedFiles::default();
    add_files(stage, project, &mut added)?;
    switch_current(stage, project, &mut added)
}

/// Copy the staged files that `CURRENT` will refer to, and check each copy.
pub(super) fn add_files(
    stage: &Path,
    project: &Path,
    added: &mut AddedFiles,
) -> Result<()> {
    let live_manifest = fs::read_to_string(project.join("CURRENT"))?;

    for name in staging::database_files(stage)? {
        if name == "CURRENT" {
            continue;
        }

        let from = stage.join(&name);
        let to = project.join(&name);

        if to.try_exists()? {
            if has_same_contents(&from, &to)? {
                continue;
            }

            let is_live = name == live_manifest.trim()
                || to.extension() == Some(OsStr::new("sst"));

            if is_live {
                return Err(format!(
                    "Save would overwrite {} in the project.",
                    name.display()
                )
                .into());
            }
        } else {
            added.0.push(to.clone());
        }

        copy_file(&from, &to)?;

        if !has_same_contents(&from, &to)? {
            return Err("A saved file doesn't match the verified one.".into());
        }
    }

    sync_folder(project)?;
    Ok(())
}

pub(super) fn switch_current(
    stage: &Path,
    project: &Path,
    added: &mut AddedFiles,
) -> Result<()> {
    let from = stage.join("CURRENT");
    let manifest = fs::read_to_string(&from)?;
    let number = manifest
        .trim()
        .strip_prefix("MANIFEST-")
        .ok_or("Expected a database manifest.")?;

    // RocksDB uses this name for the same step, and removes one left by a
    // crash the next time it opens the project.
    let temporary = project.join(format!("{number}.dbtmp"));
    added.0.push(temporary.clone());
    copy_file(&from, &temporary)?;
    fs::rename(&temporary, project.join("CURRENT"))?;
    added.0.clear();

    if let Err(error) = sync_folder(project) {
        eprintln!("Saved project, but could not sync its folder: {error}");
    }
    Ok(())
}

/// Remove database files that only the previous version used. Everything else
/// in the project folder stays.
pub(super) fn remove_replaced_files(
    stage: &Path,
    project: &Path,
) -> Result<()> {
    let kept = staging::database_files(stage)?;

    for name in staging::database_files(project)? {
        if !kept.contains(&name) {
            fs::remove_file(project.join(name))?;
        }
    }

    sync_folder(project)?;
    Ok(())
}

/// Files added to a project so far. Dropping this removes them, unless the
/// list was cleared because the project now uses them.
#[derive(Default)]
pub(super) struct AddedFiles(pub(super) Vec<PathBuf>);

impl Drop for AddedFiles {
    fn drop(&mut self) {
        for path in &self.0 {
            if let Err(error) = fs::remove_file(path)
                && error.kind() != ErrorKind::NotFound
            {
                eprintln!("Could not remove {}: {error}", path.display());
            }
        }
    }
}

/// Start with an empty folder. Only one save runs at a time, so anything in it
/// was left by a crash.
fn create_staging_folder(data: &Path) -> io::Result<PathBuf> {
    let staging = data.join("Staging");

    if let Err(error) = fs::remove_dir_all(&staging)
        && error.kind() != ErrorKind::NotFound
    {
        return Err(error);
    }

    fs::create_dir(&staging)?;
    Ok(staging)
}

/// Copy the whole project folder to `backups/<card>/<project>/<UTC time>`.
fn back_up(
    root: &Path,
    source: &Path,
    project: &str,
    baseline: &[u8],
    backups: &Path,
) -> Result<Scratch> {
    let card = root.file_name().unwrap_or("card".as_ref());
    let parent = backups.join(card).join(project);
    fs::create_dir_all(&parent)?;

    let now = SystemTime::now().duration_since(UNIX_EPOCH)?;
    // Colons aren't allowed in file names everywhere.
    let time = history::timestamp(now).replace(':', "-");
    let mut path = parent.join(&time);
    let mut count = 1;
    while let Err(error) = fs::create_dir(&path) {
        if error.kind() != ErrorKind::AlreadyExists {
            return Err(error.into());
        }
        count += 1;
        path = parent.join(format!("{time}-{count}"));
    }

    let backup = Scratch(path);
    copy_folder(source, &backup.0)?;
    if pools::read_assignments(&backup.0)?.1 != baseline {
        return Err("The backup doesn't match the saved project.".into());
    }
    sync_folder(&parent)?;
    Ok(backup)
}

/// Copy the contents of a folder into an existing one, and sync them.
fn copy_folder(from: &Path, to: &Path) -> Result<()> {
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        let kind = entry.file_type()?;
        if kind.is_dir() {
            fs::create_dir(&target)?;
            copy_folder(&entry.path(), &target)?;
        } else if kind.is_file() {
            copy_file(&entry.path(), &target)?;
        } else {
            return Err("Cannot back up a linked file in the project.".into());
        }
    }
    sync_folder(to)?;
    Ok(())
}

/// Copy a file and sync it through the handle that wrote it. Windows can't sync
/// a file that was opened for reading.
fn copy_file(from: &Path, to: &Path) -> io::Result<()> {
    let mut target = File::create(to)?;
    io::copy(&mut File::open(from)?, &mut target)?;
    target.sync_all()
}

/// Make added, renamed and removed files in a folder survive a power cut.
/// Windows has no equivalent.
fn sync_folder(path: &Path) -> io::Result<()> {
    if cfg!(unix) {
        File::open(path)?.sync_all()?;
    }
    Ok(())
}

fn has_same_contents(left: &Path, right: &Path) -> io::Result<bool> {
    Ok(fs::metadata(left)?.len() == fs::metadata(right)?.len()
        && fs::read(left)? == fs::read(right)?)
}

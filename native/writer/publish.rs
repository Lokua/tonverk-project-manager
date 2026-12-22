use std::ffi::{CString, c_char, c_int};
use std::fs::{self, File};
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};

use crate::pool;

use super::{ChangeSet, Result, Scratch, history, staging, verify_stage};

unsafe extern "C" {
    fn renamex_np(from: *const c_char, to: *const c_char, flags: u32) -> c_int;
}

/// Verify edits against the table originally loaded by the editor and
/// atomically exchange the saved project with the staged project.
/// The staged project's change history includes these edits.
/// Returns the location of the previous project for recovery.
pub fn save(
    root: &Path,
    project: &str,
    baseline: &[u8],
    changes: &ChangeSet,
) -> Result<PathBuf> {
    let root = root.canonicalize()?;
    if root.starts_with("/Volumes") {
        return Err(
            "Choose a working copy on your Mac to edit projects.".into()
        );
    }
    if changes.replacements.is_empty() {
        return Err("No changes to save.".into());
    }

    let source = staging::project_path(&root, project)?;
    let parent = source.parent().unwrap();
    let directory = File::open(parent)?;
    directory.try_lock().map_err(|error| {
        format!("Could not lock the project folder for Save: {error}")
    })?;
    let scratch = Scratch::snapshot(&root, project, parent)?;
    let mut verified = verify_stage(&root, scratch, changes, Some(baseline))?;
    history::append(&source, verified.path(), project, baseline, changes)?;

    for entry in fs::read_dir(verified.path())? {
        File::open(entry?.path())?.sync_all()?;
    }
    File::open(verified.path())?.sync_all()?;

    let backup = verified.path().to_owned();
    let from = CString::new(backup.as_os_str().as_bytes())?;
    let to = CString::new(source.as_os_str().as_bytes())?;
    if staging::project_path(&root, project)? != source
        || pool::read_assignments(&source)?.1 != baseline
    {
        return Err("The saved project changed during verification.".into());
    }

    // SAFETY: Both paths are existing directories on the same filesystem.
    // RENAME_SWAP atomically exchanges them or leaves both in place.
    if unsafe { renamex_np(from.as_ptr(), to.as_ptr(), 0x00000002) } != 0 {
        return Err(std::io::Error::last_os_error().into());
    }

    verified.scratch.0.clear();
    if let Err(error) = directory.sync_all() {
        eprintln!(
            "Saved project, but could not sync its parent directory: {error}"
        );
    }
    Ok(backup)
}

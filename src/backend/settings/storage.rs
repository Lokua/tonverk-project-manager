//! Find the app's own data folder, and read and write the small JSON files in
//! it. Never on the card.
//!
//! `settings::last_opened` and `settings::preferences` keep their files here.
//! `app::session` passes the folder to `writer` for backups.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use directories::BaseDirs;
use serde::Serialize;
use serde::de::DeserializeOwned;

pub(crate) fn folder() -> io::Result<PathBuf> {
    #[cfg(all(debug_assertions, target_os = "macos"))]
    if let Some(folder) = std::env::var_os("TONVERK_SCREENSHOT_DIR") {
        return Ok(folder.into());
    }

    // Application Support on macOS, `~/.local/share` on Linux and
    // `%LOCALAPPDATA%` on Windows.
    let dirs = BaseDirs::new()
        .ok_or_else(|| io::Error::other("Home folder unavailable."))?;
    Ok(dirs.data_local_dir().join("Tonverk Project Manager"))
}

pub(crate) fn location(name: &str) -> io::Result<PathBuf> {
    Ok(folder()?.join(name))
}

/// Returns `None` when the file does not exist yet.
pub(crate) fn read<T: DeserializeOwned>(path: &Path) -> io::Result<Option<T>> {
    match fs::read(path) {
        Ok(data) => Ok(Some(serde_json::from_slice(&data)?)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

/// Replace the whole file at once, so a crash can't leave half of it.
pub(crate) fn write(path: &Path, value: &impl Serialize) -> io::Result<()> {
    fs::create_dir_all(path.parent().unwrap())?;
    let temporary = path.with_extension(format!("{}.tmp", std::process::id()));
    fs::write(&temporary, serde_json::to_vec(value)?)?;
    fs::rename(temporary, path)
}

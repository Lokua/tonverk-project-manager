//! Find the projects and WAV files in a card folder.
//!
//! - [`discover`] lists the projects. `app::session` calls it when a folder is
//!   chosen or reopened.
//! - [`list_samples`] lists the WAV files. `card::audio_files` calls it for the
//!   file browser.
//! - [`portable_path`] writes a path with forward slashes on every OS. `writer`
//!   uses it too, to record where a backup is.

pub(crate) mod audio_files;
pub(crate) mod project_usage;

use std::fs::{self, File};
use std::io::{self, Read};
use std::path::Path;

use serde::Serialize;

#[derive(Clone, Debug, Serialize)]
pub(crate) struct Card {
    root: String,
    projects: Vec<Project>,
}

#[derive(Clone, Debug, Serialize)]
struct Project {
    name: String,
    path: String,
    factory: bool,
}

impl Card {
    pub(crate) fn project_paths(&self) -> impl Iterator<Item = &str> {
        self.projects.iter().map(|project| project.path.as_str())
    }

    pub(crate) fn root(&self) -> &Path {
        Path::new(&self.root)
    }

    pub(crate) fn project(&self, index: usize) -> Option<std::path::PathBuf> {
        Some(self.root().join(self.relative_project(index)?))
    }

    pub(crate) fn relative_project(&self, index: usize) -> Option<&Path> {
        Some(Path::new(&self.projects.get(index)?.path))
    }

    pub(crate) fn project_index(&self, relative: &Path) -> Option<usize> {
        self.projects
            .iter()
            .position(|project| Path::new(&project.path) == relative)
    }
}

pub(crate) fn discover(root: &Path) -> io::Result<Card> {
    let mut projects = Vec::new();
    let mut pending = vec![root.to_owned()];

    while let Some(directory) = pending.pop() {
        if is_project(&directory)? {
            if directory == root {
                return Err(io::Error::other(
                    "Choose the SD card copy containing this project.",
                ));
            }
            let relative = directory.strip_prefix(root).unwrap();
            projects.push(Project {
                name: directory
                    .file_name()
                    .unwrap()
                    .to_string_lossy()
                    .into_owned(),
                path: portable_path(relative),
                factory: relative
                    .starts_with("Elektron/Tonverk Factory Library"),
            });
            continue;
        }

        for entry in fs::read_dir(directory)? {
            let entry = entry?;
            if entry.file_type()?.is_dir()
                && !entry.file_name().as_encoded_bytes().starts_with(b".")
            {
                pending.push(entry.path());
            }
        }
    }

    projects.sort_by(|a, b| (a.factory, &a.path).cmp(&(b.factory, &b.path)));
    Ok(Card {
        root: root.display().to_string(),
        projects,
    })
}

/// List the WAV files below a card root as sorted, card-relative paths.
///
/// Links and hidden entries are skipped. Files are not opened, so a listed
/// file can still turn out to be invalid.
pub(crate) fn list_samples(root: &Path) -> io::Result<Vec<String>> {
    let mut samples = Vec::new();
    let mut pending = vec![root.to_owned()];

    while let Some(directory) = pending.pop() {
        for entry in fs::read_dir(directory)? {
            let entry = entry?;

            if entry.file_name().as_encoded_bytes().starts_with(b".") {
                continue;
            }

            let path = entry.path();
            let kind = entry.file_type()?;

            if kind.is_dir() {
                pending.push(path);
                continue;
            }

            let is_wave = path
                .extension()
                .is_some_and(|ext| ext.eq_ignore_ascii_case("wav"));

            // Projects store UTF-8 paths, so other names can't be assigned.
            if kind.is_file() && is_wave && path.to_str().is_some() {
                samples.push(portable_path(path.strip_prefix(root).unwrap()));
            }
        }
    }

    samples.sort();
    Ok(samples)
}

/// Join a relative path with forward slashes, as Tonverk stores it. Windows
/// would use backslashes.
pub(crate) fn portable_path(relative: &Path) -> String {
    relative
        .iter()
        .map(|part| part.to_string_lossy())
        .collect::<Vec<_>>()
        .join("/")
}

fn is_project(directory: &Path) -> io::Result<bool> {
    let current = directory.join("CURRENT");
    match current.symlink_metadata() {
        Ok(meta) if meta.is_file() && meta.len() <= 64 => {}
        Ok(_) => return Ok(false),
        Err(error) if error.kind() == io::ErrorKind::NotFound => {
            return Ok(false);
        }
        Err(error) => return Err(error),
    }
    let pointer = fs::read(current)?;
    let Ok(pointer) = std::str::from_utf8(&pointer) else {
        return Ok(false);
    };
    let manifest = pointer.trim();
    let Some(number) = manifest.strip_prefix("MANIFEST-") else {
        return Ok(false);
    };
    if number.is_empty()
        || !number.bytes().all(|byte| byte.is_ascii_digit())
        || !directory
            .join(manifest)
            .symlink_metadata()
            .is_ok_and(|meta| meta.is_file())
    {
        return Ok(false);
    }

    // Both observed firmware formats expose the leading project key in
    // Snappy's first literal.
    for entry in fs::read_dir(directory)? {
        let entry = entry?;
        let path = entry.path();
        if path.extension().is_some_and(|ext| ext == "sst")
            && entry.file_type()?.is_file()
        {
            let mut prefix = Vec::new();
            File::open(path)?.take(512).read_to_end(&mut prefix)?;
            if prefix
                .windows(b"/project/data/".len())
                .any(|key| key == b"/project/data/")
            {
                return Ok(true);
            }
        }
    }
    Ok(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discovers_nested_projects_and_skips_links_and_unrelated_databases() {
        let root = std::env::temp_dir()
            .join(format!("tonverk-test-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        for folder in [
            "User/Projects/26L",
            "Elektron/Tonverk Factory Library/5-Projects/Factory",
            "other",
        ] {
            let path = root.join(folder);
            fs::create_dir_all(&path).unwrap();
            fs::write(path.join("CURRENT"), "MANIFEST-1\n").unwrap();
            fs::write(path.join("MANIFEST-1"), "").unwrap();
            let key = if folder == "other" {
                "other"
            } else {
                "/project/data/kits"
            };
            fs::write(path.join("1.sst"), key).unwrap();
        }
        #[cfg(unix)]
        std::os::unix::fs::symlink(&root, root.join("loop")).unwrap();
        let card = discover(&root).unwrap();
        fs::remove_dir_all(root).unwrap();
        assert_eq!(card.projects.len(), 2);
        assert_eq!(card.projects[0].name, "26L");
        assert!(card.projects[1].factory);
    }

    #[test]
    fn lists_visible_waves_without_following_links() {
        let root = std::env::temp_dir()
            .join(format!("tonverk-samples-{}", std::process::id()));
        fs::create_dir_all(root.join("User/drums")).unwrap();
        fs::create_dir_all(root.join(".system")).unwrap();
        for file in [
            "User/drums/kick.WAV",
            "User/bass.wav",
            "User/notes.txt",
            "User/._bass.wav",
            ".system/hidden.wav",
        ] {
            fs::write(root.join(file), "").unwrap();
        }
        #[cfg(unix)]
        std::os::unix::fs::symlink(&root, root.join("loop")).unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(
            root.join("User/bass.wav"),
            root.join("link.wav"),
        )
        .unwrap();
        let samples = list_samples(&root).unwrap();
        fs::remove_dir_all(root).unwrap();

        assert_eq!(samples, ["User/bass.wav", "User/drums/kick.WAV"]);
    }

    #[test]
    #[ignore = "requires a local card copy"]
    fn list_backup_samples() {
        let root = std::env::var("TONVERK_CARD").unwrap();
        let root = Path::new(&root).canonicalize().unwrap();
        let start = std::time::Instant::now();
        let samples = list_samples(&root).unwrap();
        println!("{} samples in {:?}", samples.len(), start.elapsed());

        let invalid = samples
            .iter()
            .filter(|path| crate::writer::validate_sample(&root, path).is_err())
            .collect::<Vec<_>>();
        println!("Invalid: {invalid:?}");
        assert!(!samples.is_empty());
    }

    #[test]
    #[ignore = "requires a local card copy"]
    fn scan_backup() {
        let root = std::env::var("TONVERK_CARD").unwrap();
        let card = discover(Path::new(&root)).unwrap();
        assert!(!card.projects.is_empty());
        for index in 0..card.projects.len() {
            let path = card.project(index).unwrap();
            let pools =
                crate::project::pools::read(&path, card.root()).unwrap();
            let json = serde_json::to_value(&pools).unwrap();
            println!(
                "Wavetables: {} loaded, {} referenced, missing {}, \
                 limitations {}",
                pools.wavetables.len(),
                json["usage"]["wavetables"].as_object().unwrap().len(),
                json["missingWavetables"],
                json["usage"]["limitations"]
            );
            println!(
                "{}: {} regular, {} internal",
                path.display(),
                json["slots"].as_object().unwrap().len(),
                json["internal"].as_object().unwrap().len()
            );
        }
    }
}

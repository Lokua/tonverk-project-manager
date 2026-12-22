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
                path: relative.to_string_lossy().into_owned(),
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
        std::os::unix::fs::symlink(&root, root.join("loop")).unwrap();
        let card = discover(&root).unwrap();
        fs::remove_dir_all(root).unwrap();
        assert_eq!(card.projects.len(), 2);
        assert_eq!(card.projects[0].name, "26L");
        assert!(card.projects[1].factory);
    }

    #[test]
    #[ignore = "requires a local card copy"]
    fn scan_backup() {
        let root = std::env::var("TONVERK_CARD").unwrap();
        let card = discover(Path::new(&root)).unwrap();
        assert!(!card.projects.is_empty());
        for index in 0..card.projects.len() {
            let path = card.project(index).unwrap();
            let pool = crate::pool::read(&path, card.root()).unwrap();
            let json = serde_json::to_value(&pool).unwrap();
            println!(
                "Wavetables: {} loaded, {} referenced, missing {}, \
                 limitations {}",
                pool.wavetables.len(),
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

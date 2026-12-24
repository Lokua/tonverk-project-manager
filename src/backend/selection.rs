//! Remember only the working folder and the last successfully opened project.

use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::card::Card;
use crate::storage;

#[derive(Debug, Serialize, Deserialize)]
pub(crate) struct Selection {
    pub(crate) root: PathBuf,
    pub(crate) project: Option<PathBuf>,
}

const FILE: &str = "selection.json";

pub(crate) fn load() -> io::Result<Option<Selection>> {
    read(&storage::location(FILE)?)
}

fn read(path: &Path) -> io::Result<Option<Selection>> {
    let selection: Option<Selection> = storage::read(path)?;
    if selection
        .as_ref()
        .is_some_and(|saved| !saved.root.is_absolute())
    {
        return Err(io::Error::other("Invalid saved card folder."));
    }
    Ok(selection)
}

pub(crate) fn save(card: &Card, index: Option<usize>) -> io::Result<()> {
    let selection = Selection {
        root: card.root().to_owned(),
        project: index
            .and_then(|id| card.relative_project(id))
            .map(Path::to_owned),
    };
    storage::write(&storage::location(FILE)?, &selection)
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;

    #[test]
    fn restores_by_relative_path_after_the_project_list_changes() {
        let root = std::env::temp_dir()
            .join(format!("tonverk-selection-{}", std::process::id()));
        let path = root.join("selection.json");
        let project = PathBuf::from("User/Projects/26L H9Ø");
        let selected = Selection {
            root: root.clone(),
            project: Some(project.clone()),
        };
        assert!(read(&path).unwrap().is_none());
        storage::write(&path, &selected).unwrap();
        let loaded = read(&path).unwrap().unwrap();
        assert_eq!(loaded.root, root);
        assert_eq!(loaded.project, Some(project.clone()));
        let add_project = |name: &Path| {
            let folder = root.join(name);
            fs::create_dir_all(&folder).unwrap();
            fs::write(folder.join("CURRENT"), "MANIFEST-1\n").unwrap();
            fs::write(folder.join("MANIFEST-1"), "").unwrap();
            fs::write(folder.join("1.sst"), "/project/data/kits").unwrap();
        };
        add_project(Path::new("User/Projects/00"));
        let card = crate::card::discover(&root).unwrap();
        assert_eq!(card.project_index(&project), None);
        add_project(&project);
        let card = crate::card::discover(&root).unwrap();
        assert_eq!(
            card.project_index(loaded.project.as_deref().unwrap()),
            Some(1)
        );
        fs::remove_dir_all(root).unwrap();
    }
}

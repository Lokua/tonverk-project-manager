//! Find which projects on the card use each audio file, and what each project
//! plays. A file counts as used when a slot holds it, even if no pattern does.
//!
//! `app::session` runs this after a card is opened and after each save.

use std::collections::BTreeMap;

use serde::Serialize;

use crate::card::Card;
use crate::project::{pools, usage};

#[derive(Default, Serialize)]
pub(crate) struct Index {
    files: BTreeMap<String, Vec<References>>,
    usage: BTreeMap<String, usage::Usage>,
    skipped: BTreeMap<String, String>,
}

#[derive(Default, Serialize)]
struct References {
    project: String,
    samples: Vec<u32>,
    wavetables: Vec<u32>,
}

/// Keep readable projects available even when another project is unsupported.
pub(crate) fn scan(card: &Card) -> Index {
    let mut index = Index::default();
    for path in card.project_paths() {
        match pools::read_assignments(&card.root().join(path)) {
            Ok((pools, bytes)) => {
                index.add(path, &pools);
                index.usage.insert(path.to_owned(), usage::trace(&bytes));
            }
            Err(error) => {
                index.skipped.insert(path.to_owned(), error);
            }
        }
    }
    index
}

impl Index {
    fn add(&mut self, project: &str, pools: &pools::Pools) {
        for (id, path) in pools.samples() {
            self.entry(project, path).samples.push(id);
        }
        for (&id, path) in &pools.wavetables {
            self.entry(project, path).wavetables.push(id);
        }
    }

    // Each project is visited once, so its group is always last.
    fn entry(&mut self, project: &str, path: &str) -> &mut References {
        let path = path.strip_prefix("/mnt/sdcard/").unwrap_or(path);
        let groups = self.files.entry(path.to_owned()).or_default();
        if groups.last().is_none_or(|group| group.project != project) {
            groups.push(References {
                project: project.to_owned(),
                ..Default::default()
            });
        }
        groups.last_mut().unwrap()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_card_paths_by_project_and_keeps_wave_ids_distinct() {
        let mut index = Index::default();
        index
            .entry("User/26L", "/mnt/sdcard/User/x.wav")
            .samples
            .push(550);
        index.entry("User/26L", "User/x.wav").samples.push(7733);
        index.entry("User/26L", "User/x.wav").wavetables.push(1);
        index.entry("User/26Lb", "User/x.wav").samples.push(1);
        index.entry("User/26Lb", "Other/x.wav").samples.push(2);
        let groups = &index.files["User/x.wav"];
        assert_eq!(groups.len(), 2);
        assert_eq!(groups[0].samples, [550, 7733]);
        assert_eq!(groups[0].wavetables, [1]);
        assert_eq!(groups[1].samples, [1]);
    }
}

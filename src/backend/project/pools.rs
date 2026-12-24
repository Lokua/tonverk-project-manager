//! Read which file each sample, internal sample and wavetable slot holds.
//!
//! - [`read_with_table`] also finds missing files and traces usage.
//!   `app::session` calls it when a project opens.
//! - [`read_assignments`] reads only the slots. `card::project_usage` and
//!   `writer` call it.

use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::Path;

use serde::Serialize;

use crate::project::database;

/// The two independent slot pools in a project.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Sample,
    Wavetable,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Pools {
    pub(crate) wavetables: BTreeMap<u32, String>,
    missing_samples: Vec<u32>,
    missing_wavetables: Vec<u32>,
    slots: BTreeMap<u32, String>,
    internal: BTreeMap<u32, String>,
    usage: crate::project::usage::Usage,
}

impl Pools {
    /// The saved path in a slot, or `None` while it is empty.
    pub(crate) fn path(&self, kind: Kind, id: u32) -> Option<&str> {
        let slots = match kind {
            Kind::Sample => &self.slots,
            Kind::Wavetable => &self.wavetables,
        };
        slots.get(&id).map(String::as_str)
    }

    pub(crate) fn samples(&self) -> impl Iterator<Item = (u32, &str)> {
        self.slots
            .iter()
            .chain(&self.internal)
            .map(|(&id, path)| (id, path.as_str()))
    }

    fn insert(
        &mut self,
        key: &str,
        mut value: &[u8],
    ) -> Result<(), &'static str> {
        let (number, field) = key.split_once('/').unwrap_or((key, ""));
        let id = number.parse::<u32>().map_err(|_| "Invalid sample ID.")?;
        match field {
            "data/data" => {}
            "" => {
                if database::varint(&mut value)? != 2
                    || database::varint(&mut value)? != value.len()
                {
                    return Err("Unknown packed sample format.");
                }
            }
            "tag"
            | "data/tag"
            | "data/data/tag"
            | "data/data/data/name"
            | "data/data/data/capacity/data/nanos"
            | "data/data/data/capacity/data/secs"
            | "data/data/data/capacity/tag" => return Ok(()),
            _ => return Err("Unknown sample field."),
        }
        let path =
            std::str::from_utf8(value).map_err(|_| "Invalid sample path.")?;
        if id == 0 || path.is_empty() {
            return Err("Invalid sample entry.");
        }
        let group = if id < 1024 {
            &mut self.slots
        } else {
            &mut self.internal
        };
        if group.insert(id, path.to_owned()).is_some() {
            return Err("Multiple versions of a sample slot.");
        }
        Ok(())
    }
}

#[cfg(test)]
pub(crate) fn read(directory: &Path, root: &Path) -> Result<Pools, String> {
    Ok(read_with_table(directory, root)?.0)
}

pub(crate) fn read_with_table(
    directory: &Path,
    root: &Path,
) -> Result<(Pools, Vec<u8>), String> {
    let (mut pools, bytes) = read_assignments(directory)?;
    let root = root.canonicalize().map_err(|error| error.to_string())?;
    pools.missing_samples = pools
        .samples()
        .filter(|(_, name)| {
            crate::card::audio_files::resolve(&root, name).is_err()
        })
        .map(|(id, _)| id)
        .collect();
    for (&id, name) in &pools.wavetables {
        if crate::card::audio_files::resolve(&root, name).is_err() {
            pools.missing_wavetables.push(id);
        }
    }
    pools.usage = crate::project::usage::trace(&bytes);
    Ok((pools, bytes))
}

/// Read file assignments without tracing patterns or opening audio files.
pub(crate) fn read_assignments(
    directory: &Path,
) -> Result<(Pools, Vec<u8>), String> {
    let mut table_path = None;
    for entry in fs::read_dir(directory).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;

        // On SD cards, macOS keeps a file's metadata in a second file, such as
        // `._000009.sst`.
        if entry.file_name().as_encoded_bytes().starts_with(b"._") {
            continue;
        }

        let path = entry.path();
        let ext = path.extension().and_then(|ext| ext.to_str());
        if !matches!(ext, Some("sst" | "log")) {
            continue;
        }
        let meta = fs::symlink_metadata(&path).map_err(|e| e.to_string())?;
        if !meta.is_file() {
            return Err("Expected a regular database file.".into());
        }
        if ext == Some("log") {
            if meta.len() != 0 {
                return Err("This project has pending database changes. \
                     Open a fully saved copy."
                    .into());
            }
        } else if table_path.replace(path).is_some() {
            return Err(
                "Projects with multiple database tables are not supported yet."
                    .into(),
            );
        }
    }
    let mut bytes = Vec::new();
    let file = File::open(table_path.ok_or("No project table found.")?)
        .map_err(|e| e.to_string())?;
    const LIMIT: u64 = 128 * 1024 * 1024;
    file.take(LIMIT + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > LIMIT {
        return Err("Project table exceeds 128 MiB.".into());
    }
    let mut pools = Pools::default();
    database::visit(&bytes, b"/project/data/samples/", |key, value| {
        pools.insert(key, value)
    })?;
    database::visit(&bytes, b"/project/data/wavetables/", |key, value| {
        let id = key.parse::<u32>().map_err(|_| "Invalid wavetable ID.")?;
        let name = std::str::from_utf8(value)
            .map_err(|_| "Invalid wavetable path.")?;
        if !(1..=127).contains(&id)
            || name.is_empty()
            || pools.wavetables.insert(id, name.to_owned()).is_some()
        {
            return Err("Invalid wavetable entry.");
        }
        Ok(())
    })?;
    Ok((pools, bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_internal_duplicates_out_of_the_bank() {
        let mut pools = Pools::default();
        pools.insert("0000000141/data/data", b"cy.wav").unwrap();
        pools.insert("0000007905", b"\x02\x06cy.wav").unwrap();
        pools
            .insert("0000001024/data/data/data/name", b"BUFFER")
            .unwrap();
        assert_eq!(pools.slots.len(), 1);
        assert_eq!(pools.internal.len(), 1);
        assert_eq!(pools.slots[&141], pools.internal[&7905]);
    }

    #[test]
    fn rejects_truncated_paths() {
        assert!(
            Pools::default()
                .insert("0000000001", b"\x02\x08cy.wav")
                .is_err()
        );
    }
}

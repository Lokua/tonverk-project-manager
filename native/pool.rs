use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::Path;

use serde::Serialize;

use crate::table;

#[derive(Default, Serialize)]
pub(crate) struct Pool {
    slots: BTreeMap<u32, String>,
    internal: BTreeMap<u32, String>,
}

impl Pool {
    fn insert(&mut self, key: &str, mut value: &[u8]) -> Result<(), &'static str> {
        let (number, field) = key.split_once('/').unwrap_or((key, ""));
        let id = number.parse::<u32>().map_err(|_| "Invalid sample ID.")?;
        match field {
            "data/data" => {}
            "" => {
                if table::varint(&mut value)? != 2 || table::varint(&mut value)? != value.len() {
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
        let path = std::str::from_utf8(value).map_err(|_| "Invalid sample path.")?;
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

pub(crate) fn read(directory: &Path) -> Result<Pool, String> {
    let mut table_path = None;
    for entry in fs::read_dir(directory).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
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
                return Err(
                    "This project has pending database changes. Open a fully saved copy.".into(),
                );
            }
        } else if table_path.replace(path).is_some() {
            return Err("Projects with multiple database tables are not supported yet.".into());
        }
    }
    let mut bytes = Vec::new();
    let file =
        File::open(table_path.ok_or("No project table found.")?).map_err(|e| e.to_string())?;
    const LIMIT: u64 = 128 * 1024 * 1024;
    file.take(LIMIT + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > LIMIT {
        return Err("Project table exceeds 128 MiB.".into());
    }
    let mut pool = Pool::default();
    table::visit(&bytes, b"/project/data/samples/", |key, value| {
        pool.insert(key, value)
    })?;
    Ok(pool)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_internal_duplicates_out_of_the_bank() {
        let mut pool = Pool::default();
        pool.insert("0000000141/data/data", b"cy.wav").unwrap();
        pool.insert("0000007905", b"\x02\x06cy.wav").unwrap();
        pool.insert("0000001024/data/data/data/name", b"BUFFER")
            .unwrap();
        assert_eq!(pool.slots.len(), 1);
        assert_eq!(pool.internal.len(), 1);
        assert_eq!(pool.slots[&141], pool.internal[&7905]);
    }

    #[test]
    fn rejects_truncated_paths() {
        assert!(
            Pool::default()
                .insert("0000000001", b"\x02\x08cy.wav")
                .is_err()
        );
    }
}

//! Find and read the card's WAV files. Never changes them.
//!
//! - [`AudioFiles`] sends audio to the player and the file browser.
//!   `app::window` passes it their `tonverk://audio_files` requests, and
//!   `app::session` tells it which project is open.
//! - [`resolve`] turns a path saved in a project into a file on the card.
//!   `project::pools` uses it to find missing files, and `writer` to check new
//!   assignments.
//! - [`wave_header`] checks that a file is a WAV. `writer` uses it too.

use std::collections::BTreeMap;
use std::fs::File;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex};

use wry::http::Response;

use crate::project::pools::Pools;
use crate::{card, writer};

#[derive(Clone, Default)]
pub(crate) struct AudioFiles(Arc<Mutex<Files>>);

#[derive(Default)]
struct Files {
    root: PathBuf,
    paths: BTreeMap<String, String>,
}

impl AudioFiles {
    pub(crate) fn set_pools(&self, root: &Path, pools: &Pools) {
        let paths =
            pools
                .samples()
                .map(|(id, name)| (format!("/sample/{id}"), name.to_owned()))
                .chain(pools.wavetables.iter().map(|(id, name)| {
                    (format!("/wavetable/{id}"), name.clone())
                }))
                .collect();
        *self.0.lock().unwrap() = Files {
            root: root.to_owned(),
            paths,
        };
    }

    pub(crate) fn clear(&self) {
        *self.0.lock().unwrap() = Files::default();
    }

    /// Answer a read-only request for the open project's card.
    ///
    /// - `/sample/{id}` and `/wavetable/{id}` play a pool assignment.
    /// - `/files` lists every WAV on the card as JSON.
    /// - `/file/{path}` plays any listed file. The path is percent-encoded.
    ///
    /// Nothing is available until a project's pool is set.
    pub(crate) fn response(&self, path: &str) -> Response<Vec<u8>> {
        let (root, assigned) = {
            let files = self.0.lock().unwrap();
            (files.root.clone(), files.paths.get(path).cloned())
        };
        let result = if root.as_os_str().is_empty() {
            Err("Open a project first.".into())
        } else if path == "/files" {
            list_files(&root).map(|bytes| ("application/json", bytes))
        } else if let Some(name) = path.strip_prefix("/file/") {
            read_card_file(&root, name).map(|bytes| ("audio/wav", bytes))
        } else {
            assigned
                .ok_or("Unknown sample.")
                .and_then(|name| read_wave(&root, &name))
                .map(|bytes| ("audio/wav", bytes))
                .map_err(String::from)
        };
        let response = Response::builder()
            .header("Access-Control-Allow-Origin", "*")
            .header("Cache-Control", "no-store");
        match result {
            Ok((kind, bytes)) => {
                response.header("Content-Type", kind).body(bytes)
            }
            Err(error) => response.status(404).body(error.into_bytes()),
        }
        .unwrap()
    }
}

pub(crate) fn resolve(
    root: &Path,
    name: &str,
) -> Result<PathBuf, &'static str> {
    let path = Path::new(name.strip_prefix("/mnt/sdcard/").unwrap_or(name));
    if !path
        .components()
        .all(|part| matches!(part, Component::Normal(_)))
    {
        return Err("Invalid audio path.");
    }
    let file = root
        .join(path)
        .canonicalize()
        .map_err(|_| "Audio file missing.")?;
    if !file.starts_with(root) || !file.is_file() {
        return Err("Audio outside the card folder.");
    }
    Ok(file)
}

fn list_files(root: &Path) -> Result<Vec<u8>, String> {
    let samples = card::list_samples(root)
        .map_err(|error| format!("Cannot list the card. {error}"))?;
    serde_json::to_vec(&samples).map_err(|error| error.to_string())
}

/// Read a file by card path, using the same checks as assigning it to a slot.
fn read_card_file(root: &Path, encoded: &str) -> Result<Vec<u8>, String> {
    let name = decode_path(encoded).ok_or("Invalid audio path.")?;
    let root = root
        .canonicalize()
        .map_err(|_| "Card folder unavailable.")?;
    writer::validate_sample(&root, &name).map_err(|error| error.to_string())?;
    Ok(read_wave(&root, &name)?)
}

/// Decode `encodeURIComponent` output.
fn decode_path(encoded: &str) -> Option<String> {
    let mut parts = encoded.split('%');
    let mut bytes = parts.next()?.as_bytes().to_vec();

    for part in parts {
        let (code, rest) = part.split_at_checked(2)?;
        bytes.push(u8::from_str_radix(code, 16).ok()?);
        bytes.extend_from_slice(rest.as_bytes());
    }

    String::from_utf8(bytes).ok()
}

fn read_wave(root: &Path, name: &str) -> Result<Vec<u8>, &'static str> {
    let root = root
        .canonicalize()
        .map_err(|_| "Card folder unavailable.")?;
    let file = resolve(&root, name)?;
    let mut bytes = Vec::new();
    let mut file = File::open(file).map_err(|_| "Cannot open sample.")?;
    let header = wave_header(&mut file)?;
    bytes.extend_from_slice(&header);
    file.read_to_end(&mut bytes)
        .map_err(|_| "Cannot read sample.")?;
    Ok(bytes)
}

/// Validate the container header without loading the whole audio file.
pub(crate) fn wave_header(file: &mut File) -> Result<[u8; 12], &'static str> {
    let mut header = [0; 12];
    file.read_exact(&mut header)
        .map_err(|_| "Incomplete WAV file.")?;
    if &header[8..] != b"WAVE" {
        return Err("Unsupported sample format.");
    }
    Ok(header)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[cfg(unix)]
    fn refuses_audio_outside_the_selected_card() {
        let root = std::env::temp_dir()
            .join(format!("tonverk-audio-{}", std::process::id()));
        let card = root.join("card");
        std::fs::create_dir_all(&card).unwrap();
        let wave = b"RIFF0000WAVE";
        std::fs::write(root.join("elsewhere.wav"), wave).unwrap();
        std::fs::write(card.join("inside.wav"), wave).unwrap();
        let link = card.join("link.wav");
        std::os::unix::fs::symlink(root.join("elsewhere.wav"), &link).unwrap();
        let outside = read_wave(&card, "link.wav");
        let inside = read_wave(&card, "/mnt/sdcard/inside.wav");
        std::fs::remove_dir_all(root).unwrap();

        assert!(outside.is_err());
        assert_eq!(inside.unwrap(), wave);
    }

    #[test]
    fn plays_card_files_that_are_not_in_the_pool() {
        let root = std::env::temp_dir()
            .join(format!("tonverk-browse-{}", std::process::id()));
        let card = root.join("card");
        std::fs::create_dir_all(card.join("User")).unwrap();
        let wave = b"RIFF0000WAVE";
        std::fs::write(root.join("elsewhere.wav"), wave).unwrap();
        std::fs::write(card.join("User/50% caf\u{e9}.wav"), wave).unwrap();
        std::fs::write(card.join("User/fake.wav"), "not audio").unwrap();

        let audio_files = AudioFiles::default();
        let closed = audio_files.response("/files");
        audio_files.set_pools(&card, &Pools::default());
        let files = audio_files.response("/files");
        let inside = audio_files.response("/file/User%2F50%25%20caf%C3%A9.wav");
        let outside = audio_files.response("/file/..%2Felsewhere.wav");
        let fake = audio_files.response("/file/User%2Ffake.wav");
        std::fs::remove_dir_all(root).unwrap();

        assert_eq!(closed.status(), 404);
        let files: Vec<String> = serde_json::from_slice(files.body()).unwrap();
        assert_eq!(files.len(), 2);
        assert_eq!(inside.status(), 200);
        assert_eq!(inside.body(), wave);
        assert_eq!(outside.status(), 404);
        assert_eq!(fake.status(), 404);
    }
}

use std::collections::BTreeMap;
use std::fs::File;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex};

use wry::http::Response;

use crate::pool::Pool;

#[derive(Clone, Default)]
pub(crate) struct Library(Arc<Mutex<Files>>);

#[derive(Default)]
struct Files {
    root: PathBuf,
    paths: BTreeMap<String, String>,
}

impl Library {
    pub(crate) fn set_pool(&self, root: &Path, pool: &Pool) {
        let paths =
            pool.samples()
                .map(|(id, name)| (format!("/sample/{id}"), name.to_owned()))
                .chain(pool.wavetables.iter().map(|(id, name)| {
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

    pub(crate) fn response(&self, path: &str) -> Response<Vec<u8>> {
        let file = {
            let files = self.0.lock().unwrap();
            files
                .paths
                .get(path)
                .map(|file| (files.root.clone(), file.clone()))
        };
        let result = file
            .ok_or("Unknown sample.")
            .and_then(|(root, file)| read_wave(&root, &file));
        let response = Response::builder()
            .header("Access-Control-Allow-Origin", "*")
            .header("Cache-Control", "no-store");
        match result {
            Ok(bytes) => {
                response.header("Content-Type", "audio/wav").body(bytes)
            }
            Err(error) => response.status(404).body(error.as_bytes().to_vec()),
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
}

//! Remember the player settings between launches.

use std::io;

use serde::{Deserialize, Serialize};

use crate::storage;

const FILE: &str = "preferences.json";

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Preferences {
    loop_mode: LoopMode,
    /// The MIDI note that wavetables play.
    note: u8,
    play_on_select: bool,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
enum LoopMode {
    Once,
    Loop,
    PingPong,
}

pub(crate) fn load() -> io::Result<Option<Preferences>> {
    storage::read(&storage::location(FILE)?)
}

pub(crate) fn save(preferences: &Preferences) -> io::Result<()> {
    storage::write(&storage::location(FILE)?, preferences)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_settings_the_player_sends() {
        let sent = r#"{"loopMode":"ping-pong","note":48,"playOnSelect":false}"#;
        let preferences: Preferences = serde_json::from_str(sent).unwrap();
        assert_eq!(serde_json::to_string(&preferences).unwrap(), sent);

        let root = std::env::temp_dir()
            .join(format!("tonverk-preferences-{}", std::process::id()));
        let path = root.join("preferences.json");
        assert_eq!(storage::read::<Preferences>(&path).unwrap(), None);
        storage::write(&path, &preferences).unwrap();
        assert_eq!(storage::read(&path).unwrap(), Some(preferences));
        std::fs::remove_dir_all(root).unwrap();
    }
}

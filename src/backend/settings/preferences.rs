//! Remember app preferences between launches.
//!
//! `app` loads them before opening the window. `app::session` saves changes
//! from the UI.

use std::io;

use serde::{Deserialize, Serialize};

use crate::settings::storage;

const FILE: &str = "preferences.json";

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Preferences {
    /// Missing from files saved before pattern mode.
    #[serde(default)]
    editing_mode: EditingMode,
    loop_mode: LoopMode,
    /// The MIDI note that wavetables play.
    note: u8,
    play_on_select: bool,
    /// Missing from files saved before the app had a theme choice.
    #[serde(default)]
    pub(crate) theme: Theme,
}

/// The app appearance chosen in Settings.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
enum EditingMode {
    Patterns,
    #[default]
    Pools,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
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
    fn keeps_the_settings_the_app_sends() {
        let player = r#""loopMode":"ping-pong","note":48,"playOnSelect":false"#;
        let sent =
            format!(r#"{{"editingMode":"patterns",{player},"theme":"dark"}}"#);
        let preferences: Preferences = serde_json::from_str(&sent).unwrap();
        assert_eq!(preferences.theme, Theme::Dark);
        assert_eq!(serde_json::to_string(&preferences).unwrap(), sent);

        let older: Preferences =
            serde_json::from_str(&format!("{{{player}}}")).unwrap();
        assert_eq!(older.editing_mode, EditingMode::Pools);
        assert_eq!(older.theme, Theme::System);

        let root = std::env::temp_dir()
            .join(format!("tonverk-preferences-{}", std::process::id()));
        let path = root.join("preferences.json");
        assert_eq!(storage::read::<Preferences>(&path).unwrap(), None);
        storage::write(&path, &preferences).unwrap();
        assert_eq!(storage::read(&path).unwrap(), Some(preferences));
        std::fs::remove_dir_all(root).unwrap();
    }
}

//! What the UI and the backend tell each other. The UI's side is in
//! `src/frontend/project/bridge.ts`.
//!
//! `app::window` parses the UI's commands into messages, and `app::session`
//! handles them and sends the replies.

use serde::{Deserialize, Serialize};

use crate::card::{Card, project_usage};
use crate::project::patterns::{self, PatternEdit};
use crate::project::pools;
use crate::settings::preferences::Preferences;

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub(super) enum Message {
    Restore,
    Ready,
    #[cfg(target_os = "macos")]
    OpenSettings,
    Preferences {
        preferences: Preferences,
    },
    SavePreferences {
        preferences: Preferences,
    },
    Open {
        index: usize,
    },
    Opened {
        pools: pools::Pools,
        /// Missing when the project's patterns can't be read.
        patterns: Option<patterns::Overview>,
        index: usize,
        editable: bool,
        #[serde(skip)]
        baseline: Vec<u8>,
    },
    CardPanelClosed {
        path: Option<String>,
    },
    Save {
        edits: Edits,
    },
    Saved {
        backup: String,
        index: usize,
    },
    SaveFailed {
        message: String,
    },
    Quit,
    References {
        generation: usize,
        index: project_usage::Index,
    },
    Choose,
    Cancelled,
    Loaded {
        card: Card,
        project: Option<usize>,
        missing: bool,
    },
    Failed {
        message: String,
    },
}

impl Message {
    /// Read a command sent by the UI. Unknown and malformed ones are ignored.
    pub(super) fn parse(command: &str) -> Option<Message> {
        match command {
            "hello" => return Some(Message::Restore),
            "choose" => return Some(Message::Choose),
            "quit" => return Some(Message::Quit),
            _ => {}
        }
        let (name, value) = command.split_once(':')?;
        match name {
            "preferences" => Some(Message::SavePreferences {
                preferences: serde_json::from_str(value).ok()?,
            }),
            "save" => Some(Message::Save {
                edits: serde_json::from_str(value).ok()?,
            }),
            "open" => Some(Message::Open {
                index: value.parse().ok()?,
            }),
            _ => None,
        }
    }
}

#[derive(Deserialize, Serialize)]
pub(super) struct Edits {
    pub(super) samples: SlotEdits,
    pub(super) wavetables: SlotEdits,
    pub(super) patterns: Vec<PatternEdit>,
}

#[derive(Deserialize, Serialize)]
pub(super) struct SlotEdits {
    pub(super) assignments: Vec<Assignment>,
    /// Pairs of saved and new slots for references that follow a file.
    pub(super) moves: Vec<(u32, u32)>,
}

#[derive(Deserialize, Serialize)]
pub(super) struct Assignment {
    pub(super) id: u32,
    pub(super) before: Option<String>,
    pub(super) after: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_commands_the_ui_sends() {
        assert!(matches!(Message::parse("hello"), Some(Message::Restore)));
        assert!(matches!(
            Message::parse("open:3"),
            Some(Message::Open { index: 3 })
        ));
        let save = concat!(
            r#"save:{"samples":{"assignments":[{"id":1,"before":null,"#,
            r#""after":"User/a:b.wav"}],"moves":[[2,3]]},"#,
            r#""wavetables":{"assignments":[],"moves":[]},"patterns":[]}"#,
        );
        let Some(Message::Save { edits }) = Message::parse(save) else {
            panic!("Expected a save.");
        };
        assert_eq!(
            edits.samples.assignments[0].after.as_deref(),
            Some("User/a:b.wav")
        );
        assert_eq!(edits.samples.moves, [(2, 3)]);
    }

    #[test]
    fn ignores_malformed_commands() {
        for command in ["", "open", "open:x", "save:{}", "other:1"] {
            assert!(Message::parse(command).is_none(), "{command}");
        }
    }
}

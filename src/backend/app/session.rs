//! Keep track of the open card and project, and do what the UI asks: open,
//! save, and remember settings.
//!
//! `app` creates one session and passes it the UI's messages. Most of the work
//! happens in `card`, `project`, `writer` and `settings`.

use std::io;
use std::path::Path;
use std::sync::Arc;

use tao::event_loop::EventLoopProxy;
use tao::window::Window;
use wry::WebView;

use crate::card::audio_files::AudioFiles;
use crate::card::{Card, discover, project_usage};
use crate::project::patterns;
use crate::project::pools::{self, Kind};
use crate::settings::preferences::{self, Preferences};
use crate::settings::{last_opened, storage};
use crate::writer;

use super::messages::{Assignment, Edits, Message};
#[cfg(target_os = "macos")]
use super::platform;
use super::window::show_folder_picker;

/// The open card and project. Slow work runs on other threads and comes back
/// as a [`Message`].
pub(super) struct Session {
    window: Window,
    webview: WebView,
    audio_files: AudioFiles,
    events: EventLoopProxy<Message>,
    preferences: Option<Preferences>,
    card: Option<Card>,
    project: Option<OpenProject>,
    saving: bool,
    picking: bool,
    /// Counts project usage scans, so results from an older one are dropped.
    scan: usize,
}

struct OpenProject {
    index: usize,
    /// The project's database as the UI last saw it.
    baseline: Arc<Vec<u8>>,
    editable: bool,
}

impl Session {
    pub(super) fn new(
        window: Window,
        webview: WebView,
        audio_files: AudioFiles,
        events: EventLoopProxy<Message>,
        preferences: Option<Preferences>,
    ) -> Session {
        Session {
            window,
            webview,
            audio_files,
            events,
            preferences,
            card: None,
            project: None,
            saving: false,
            picking: false,
            scan: 0,
        }
    }

    /// Whether a save or the folder picker has to finish first.
    pub(super) fn is_busy(&self) -> bool {
        self.saving || self.picking
    }

    /// Let the UI ask about unsaved edits before it quits.
    pub(super) fn request_close(&self) {
        if !self.picking {
            let _ = self
                .webview
                .evaluate_script("window.onHostMessage?.({type:'close'})");
        }
    }

    pub(super) fn handle(&mut self, message: Message) {
        match message {
            Message::Save { .. } | Message::Choose | Message::Open { .. }
                if self.is_busy() => {}
            Message::Save { edits } => self.save(edits),
            Message::Choose => self.choose_card(),
            Message::Open { index } => self.open_project(index),
            Message::CardPanelClosed { path } => self.open_card(path),
            Message::Restore => self.restore(),
            #[cfg(target_os = "macos")]
            Message::OpenSettings if self.picking => {}
            Message::SavePreferences { preferences } => {
                self.update_preferences(preferences);
            }
            Message::References { generation, .. }
                if generation != self.scan => {}
            message => self.finish(message),
        }
    }

    fn save(&mut self, edits: Edits) {
        let Some(OpenProject {
            index,
            baseline,
            editable: true,
        }) = &self.project
        else {
            let _ = self.events.send_event(Message::SaveFailed {
                message: "Open an editable project first.".into(),
            });
            return;
        };
        let Some(card) = self.card.clone() else {
            return;
        };
        let index = *index;
        let baseline = baseline.clone();
        self.saving = true;
        self.run(move || match save_project(&card, index, &baseline, edits) {
            Ok(backup) => Message::Saved { backup, index },
            Err(message) => Message::SaveFailed { message },
        });
    }

    fn choose_card(&mut self) {
        self.picking = true;
        let events = self.events.clone();
        show_folder_picker(&self.window, move |path| {
            let _ = events.send_event(Message::CardPanelClosed { path });
        });
    }

    fn open_card(&mut self, path: Option<String>) {
        self.picking = false;
        self.run(move || {
            let Some(root) = path else {
                return Message::Cancelled;
            };
            match discover(Path::new(&root)) {
                Ok(card) => {
                    remember(&card, None);
                    Message::Loaded {
                        card,
                        project: None,
                        missing: false,
                    }
                }
                Err(error) => Message::Failed {
                    message: error.to_string(),
                },
            }
        });
    }

    fn open_project(&mut self, index: usize) {
        self.project = None;
        let card = self.card.clone();
        self.run(move || {
            card.ok_or_else(|| "Unknown project.".to_string())
                .and_then(|card| read_project(&card, index))
                .unwrap_or_else(|message| Message::Failed { message })
        });
    }

    fn update_preferences(&mut self, preferences: Preferences) {
        #[cfg(target_os = "macos")]
        {
            let previous =
                self.preferences.as_ref().and_then(platform::window_theme);
            let theme = platform::window_theme(&preferences);
            if theme != previous {
                self.window.set_theme(theme);
            }
        }

        save_preferences(&preferences);
        self.preferences = Some(preferences);
    }

    fn restore(&mut self) {
        if let Some(preferences) = self.preferences.clone() {
            self.finish(Message::Preferences { preferences });
        }

        self.run(move || {
            reopen_card().unwrap_or_else(|error| Message::Failed {
                message: format!("Could not reopen the saved folder. {error}"),
            })
        });
    }

    /// Keep the result of finished work and pass it on to the UI.
    fn finish(&mut self, message: Message) {
        let json = serde_json::to_string(&message).unwrap();
        let rescan =
            matches!(message, Message::Loaded { .. } | Message::Saved { .. });
        match message {
            Message::Opened {
                pools,
                index,
                baseline,
                editable,
                ..
            } => {
                if let Some(card) = &self.card {
                    self.audio_files.set_pools(card.root(), &pools);
                    remember(card, Some(index));
                    self.project = Some(OpenProject {
                        index,
                        baseline: Arc::new(baseline),
                        editable,
                    });
                }
            }
            Message::Loaded { card, .. } => {
                self.audio_files.clear();
                self.project = None;
                self.card = Some(card);
            }
            Message::Saved { .. } => {
                self.saving = false;
                self.project = None;
            }
            Message::SaveFailed { .. } => self.saving = false,
            _ => {}
        }
        if rescan {
            self.scan_project_usage();
        }
        if let Err(error) = self
            .webview
            .evaluate_script(&format!("window.onHostMessage?.({json})"))
        {
            eprintln!("{error}");
        }
    }

    fn scan_project_usage(&mut self) {
        let Some(card) = self.card.clone() else {
            return;
        };
        self.scan += 1;
        let generation = self.scan;
        self.run(move || Message::References {
            generation,
            index: project_usage::scan(&card),
        });
    }

    /// Do slow work on another thread and handle its result as an event.
    fn run(&self, work: impl FnOnce() -> Message + Send + 'static) {
        let events = self.events.clone();
        std::thread::spawn(move || {
            let _ = events.send_event(work());
        });
    }
}

fn read_project(card: &Card, index: usize) -> Result<Message, String> {
    let unknown = || "Unknown project.".to_string();
    let path = card.project(index).ok_or_else(unknown)?;
    let relative = card.relative_project(index).ok_or_else(unknown)?;
    let (pools, baseline) = pools::read_with_table(&path, card.root())?;
    Ok(Message::Opened {
        pools,
        patterns: patterns::read(&baseline),
        index,
        editable: writer::can_edit(card.root(), relative, &baseline),
        baseline,
    })
}

fn save_project(
    card: &Card,
    index: usize,
    baseline: &[u8],
    edits: Edits,
) -> Result<String, String> {
    let relative = card.relative_project(index).ok_or("Unknown project.")?;
    let name = relative
        .strip_prefix("User/Projects")
        .ok()
        .and_then(|path| path.to_str())
        .ok_or("Expected a saved user project.")?;
    let mut plan = writer::ChangeSet::default();
    for (kind, slots) in [
        (Kind::Sample, edits.samples),
        (Kind::Wavetable, edits.wavetables),
    ] {
        for Assignment { id, before, after } in slots.assignments {
            plan.assign(kind, id, before.as_deref(), after.as_deref())
                .map_err(|error| error.to_string())?;
        }
        for (from, to) in slots.moves {
            plan.move_references(kind, from, to)
                .map_err(|error| error.to_string())?;
        }
    }
    for edit in edits.patterns {
        plan.edit_pattern(edit).map_err(|error| error.to_string())?;
    }
    let data = storage::folder().map_err(|error| error.to_string())?;
    writer::save(card.root(), name, baseline, &plan, &data)
        .map(|path| path.display().to_string())
        .map_err(|error| error.to_string())
}

fn reopen_card() -> io::Result<Message> {
    let Some(saved) = last_opened::load()? else {
        return Ok(Message::Ready);
    };
    let card = discover(&saved.root)?;
    let project = saved
        .project
        .as_deref()
        .and_then(|path| card.project_index(path));
    let missing = saved.project.is_some() && project.is_none();
    Ok(Message::Loaded {
        card,
        project,
        missing,
    })
}

fn save_preferences(preferences: &Preferences) {
    if let Err(error) = preferences::save(preferences) {
        eprintln!("Could not remember preferences: {error}");
    }
}

fn remember(card: &Card, index: Option<usize>) {
    if let Err(error) = last_opened::save(card, index) {
        eprintln!("Could not remember the last opened project: {error}");
    }
}

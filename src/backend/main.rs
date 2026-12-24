mod app;
mod card;
mod project;
mod settings;
pub mod writer;

use std::error::Error;
use std::sync::Arc;

use rfd::AsyncFileDialog;
use serde::{Deserialize, Serialize};
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::window::{Window, WindowBuilder};
use wry::WebViewBuilder;

use app::platform;
use card::{Card, audio, discover, project_usage};
use project::patterns::{self, PatternEdit};
use project::pools::{self, Kind};
use settings::preferences::{self, Preferences};
use settings::{last_opened, storage};

#[derive(Deserialize, Serialize)]
struct Edits {
    samples: SlotEdits,
    wavetables: SlotEdits,
    patterns: Vec<PatternEdit>,
}

#[derive(Deserialize, Serialize)]
struct SlotEdits {
    assignments: Vec<Assignment>,
    /// Pairs of saved and new slots for references that follow a file.
    moves: Vec<(u32, u32)>,
}

#[derive(Deserialize, Serialize)]
struct Assignment {
    id: u32,
    before: Option<String>,
    after: Option<String>,
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum Message {
    Restore,
    Ready,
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

fn main() -> Result<(), Box<dyn Error>> {
    let event_loop = EventLoopBuilder::<Message>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let window = WindowBuilder::new()
        .with_title("Tonverk Project Manager")
        .with_inner_size(LogicalSize::new(900, 580))
        .with_min_inner_size(LogicalSize::new(560, 420))
        .build(&event_loop)?;
    let html = format!(
        concat!(
            r#"<!doctype html><html lang="en"><meta charset="utf-8">"#,
            r#"<div id="root"></div><script>{}</script></html>"#,
        ),
        include_str!("../../dist/app.js").replace("</script", "<\\/script")
    );
    let audio = audio::Library::default();
    let library = audio.clone();
    // `bun run dev` serves the UI from Vite so source edits appear live.
    let dev_server = cfg!(debug_assertions)
        .then(|| std::env::var("TONVERK_DEV_SERVER").ok())
        .flatten();
    let builder = match &dev_server {
        Some(url) => WebViewBuilder::new().with_url(url),
        None => WebViewBuilder::new().with_html(html),
    };
    let builder = builder
        .with_asynchronous_custom_protocol(
            "tonverk".into(),
            move |_, request, responder| {
                let library = library.clone();
                std::thread::spawn(move || {
                    responder.respond(library.response(request.uri().path()));
                });
            },
        )
        .with_navigation_handler(move |url| match &dev_server {
            Some(server) => url.starts_with(server.as_str()),
            // WebView2 reports the embedded page as a data URL.
            None => url == "about:blank" || url.starts_with("data:text/html"),
        })
        .with_ipc_handler(move |request| {
            let message = match request.body().as_str() {
                "hello" => Message::Restore,
                "choose" => Message::Choose,
                "quit" => Message::Quit,
                command if command.starts_with("preferences:") => {
                    let Ok(preferences) = serde_json::from_str(&command[12..])
                    else {
                        return;
                    };
                    Message::SavePreferences { preferences }
                }
                command if command.starts_with("save:") => {
                    let Ok(edits) = serde_json::from_str(&command[5..]) else {
                        return;
                    };
                    Message::Save { edits }
                }
                command => {
                    let Some(index) = command
                        .strip_prefix("open:")
                        .and_then(|id| id.parse().ok())
                    else {
                        return;
                    };
                    Message::Open { index }
                }
            };
            let _ = proxy.send_event(message);
        });
    let webview = platform::build_webview(builder, &window)?;
    let sender = event_loop.create_proxy();
    let mut active: Option<Card> = None;
    let mut opened = None::<(usize, Arc<Vec<u8>>, bool)>;
    let mut saving = false;
    let mut picking = false;
    let mut generation = 0;
    event_loop.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } if !picking => {
                let _ = webview
                    .evaluate_script("window.onHostMessage?.({type:'close'})");
            }
            Event::UserEvent(Message::Quit) if !saving && !picking => {
                *flow = ControlFlow::Exit
            }
            Event::UserEvent(Message::Save { edits })
                if !saving && !picking =>
            {
                let Some((index, baseline, true)) = &opened else {
                    let _ = sender.send_event(Message::SaveFailed {
                        message: "Open an editable project first.".into(),
                    });
                    return;
                };
                let Some(card) = active.as_ref() else { return };
                let index = *index;
                let baseline = baseline.clone();
                let card = card.clone();
                let sender = sender.clone();
                saving = true;
                std::thread::spawn(move || {
                    let result = save_project(&card, index, &baseline, edits);
                    let response = match result {
                        Ok(backup) => Message::Saved { backup, index },
                        Err(message) => Message::SaveFailed { message },
                    };
                    let _ = sender.send_event(response);
                });
            }
            Event::UserEvent(Message::Save { .. } | Message::Quit) => {}
            Event::UserEvent(Message::Choose | Message::Open { .. })
                if saving || picking => {}

            Event::UserEvent(Message::SavePreferences { preferences }) => {
                if let Err(error) = preferences::save(&preferences) {
                    eprintln!("Could not remember player settings: {error}");
                }
            }
            Event::UserEvent(Message::Restore) => {
                let sender = sender.clone();
                std::thread::spawn(move || {
                    match preferences::load() {
                        Ok(Some(preferences)) => {
                            let _ = sender.send_event(Message::Preferences {
                                preferences,
                            });
                        }
                        Ok(None) => {}
                        Err(error) => {
                            eprintln!("Could not read player settings: {error}")
                        }
                    }
                    let message =
                        restore().unwrap_or_else(|error| Message::Failed {
                            message: format!(
                                "Could not reopen the saved folder. {error}"
                            ),
                        });
                    let _ = sender.send_event(message);
                });
            }
            Event::UserEvent(Message::Choose) => {
                picking = true;
                let sender = sender.clone();
                show_folder_picker(&window, move |path| {
                    let _ =
                        sender.send_event(Message::CardPanelClosed { path });
                });
            }
            Event::UserEvent(Message::CardPanelClosed { path }) => {
                picking = false;
                let sender = sender.clone();
                std::thread::spawn(move || {
                    let response = match path {
                        None => Message::Cancelled,
                        Some(root) => {
                            match discover(std::path::Path::new(&root)) {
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
                        }
                    };
                    let _ = sender.send_event(response);
                });
            }
            Event::UserEvent(Message::Open { index }) => {
                opened = None;
                let path = active.as_ref().and_then(|card| {
                    Some((
                        card.project(index)?,
                        card.root().to_owned(),
                        card.relative_project(index)?.to_owned(),
                    ))
                });
                let sender = sender.clone();
                std::thread::spawn(move || {
                    let result = path
                        .ok_or_else(|| "Unknown project.".to_string())
                        .and_then(|(path, root, relative)| {
                            let (pools, baseline) =
                                pools::read_with_table(&path, &root)?;
                            let editable =
                                writer::can_edit(&root, &relative, &baseline);
                            Ok((pools, baseline, editable))
                        });
                    let _ = sender.send_event(match result {
                        Ok((pools, baseline, editable)) => Message::Opened {
                            pools,
                            patterns: patterns::read(&baseline),
                            index,
                            baseline,
                            editable,
                        },
                        Err(message) => Message::Failed { message },
                    });
                });
            }
            Event::UserEvent(Message::References {
                generation: scan, ..
            }) if scan != generation => {}
            Event::UserEvent(message) => {
                let json = serde_json::to_string(&message).unwrap();
                let refresh = matches!(
                    message,
                    Message::Loaded { .. } | Message::Saved { .. }
                );
                match message {
                    Message::Opened {
                        pools,
                        index,
                        baseline,
                        editable,
                        ..
                    } => {
                        if let Some(card) = &active {
                            audio.set_pools(card.root(), &pools);
                            remember(card, Some(index));
                            opened =
                                Some((index, Arc::new(baseline), editable));
                        }
                    }
                    Message::Loaded { card, .. } => {
                        audio.clear();
                        opened = None;
                        active = Some(card);
                    }
                    Message::Saved { .. } => {
                        saving = false;
                        opened = None;
                    }
                    Message::SaveFailed { .. } => saving = false,
                    _ => {}
                }

                if refresh && let Some(projects) = active.clone() {
                    generation += 1;
                    let scan = generation;
                    let sender = sender.clone();
                    std::thread::spawn(move || {
                        let index = project_usage::scan(&projects);
                        let _ = sender.send_event(Message::References {
                            generation: scan,
                            index,
                        });
                    });
                }
                if let Err(error) = webview
                    .evaluate_script(&format!("window.onHostMessage({json})"))
                {
                    eprintln!("{error}");
                }
            }
            _ => {}
        }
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

/// Must be called on the main thread. The answer arrives on another one.
fn show_folder_picker(
    window: &Window,
    complete: impl FnOnce(Option<String>) + Send + 'static,
) {
    let answer = AsyncFileDialog::new()
        .set_parent(window)
        .set_can_create_directories(false)
        .pick_folder();

    std::thread::spawn(move || {
        let folder = pollster::block_on(answer);
        complete(folder.map(|folder| folder.path().display().to_string()));
    });
}

fn restore() -> std::io::Result<Message> {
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

fn remember(card: &Card, index: Option<usize>) {
    if let Err(error) = last_opened::save(card, index) {
        eprintln!("Could not remember the last opened project: {error}");
    }
}

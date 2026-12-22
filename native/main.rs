mod audio;
mod card;
mod patterns;
mod pool;
mod preferences;
mod references;
mod selection;
mod storage;
mod table;
mod usage;
pub mod writer;

use std::error::Error;
use std::sync::Arc;

use block2::RcBlock;
use objc2::{MainThreadMarker, MainThreadOnly, sel};
use objc2_app_kit::{
    NSApplication, NSMenu, NSMenuItem, NSModalResponse, NSModalResponseOK,
    NSOpenPanel, NSWindow,
};
use objc2_foundation::ns_string;
use serde::{Deserialize, Serialize};
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::platform::macos::WindowExtMacOS;
use tao::window::WindowBuilder;
use wry::WebViewBuilder;

use card::{Card, discover};
use patterns::PatternEdit;
use pool::Kind;
use preferences::Preferences;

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
    Samples {
        pool: pool::Pool,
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
        index: references::Index,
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
    install_menu(MainThreadMarker::new().unwrap());
    let html = format!(
        concat!(
            r#"<!doctype html><html lang="en"><meta charset="utf-8">"#,
            r#"<div id="root"></div><script>{}</script></html>"#,
        ),
        include_str!("../dist/app.js").replace("</script", "<\\/script")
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
    let webview = builder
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
            None => url == "about:blank",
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
        })
        .build(&window)?;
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
                            let (pool, baseline) =
                                pool::read_with_table(&path, &root)?;
                            let editable =
                                writer::can_edit(&root, &relative, &baseline);
                            Ok((pool, baseline, editable))
                        });
                    let _ = sender.send_event(match result {
                        Ok((pool, baseline, editable)) => Message::Samples {
                            pool,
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
                    Message::Samples {
                        pool,
                        index,
                        baseline,
                        editable,
                        ..
                    } => {
                        if let Some(card) = &active {
                            audio.set_pool(card.root(), &pool);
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
                        let index = references::scan(&projects);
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
    writer::save(card.root(), name, baseline, &plan)
        .map(|path| path.display().to_string())
        .map_err(|error| error.to_string())
}

fn show_folder_picker(
    window: &tao::window::Window,
    complete: impl Fn(Option<String>) + 'static,
) {
    let panel = NSOpenPanel::openPanel(MainThreadMarker::new().unwrap());
    panel.setCanChooseDirectories(true);
    panel.setCanChooseFiles(false);
    panel.setCanCreateDirectories(false);

    let picked = panel.clone();
    let completion = RcBlock::new(move |response: NSModalResponse| {
        let path = (response == NSModalResponseOK)
            .then(|| picked.URL()?.path())
            .flatten()
            .map(|path| path.to_string());
        complete(path);
    });
    // SAFETY: Tao owns this NSWindow and its event loop runs on the main thread.
    let parent = unsafe { &*window.ns_window().cast::<NSWindow>() };
    panel.beginSheetModalForWindow_completionHandler(parent, &completion);
}

fn restore() -> std::io::Result<Message> {
    let Some(saved) = selection::load()? else {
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
    if let Err(error) = selection::save(card, index) {
        eprintln!("Could not remember selection: {error}");
    }
}

fn install_menu(mtm: MainThreadMarker) {
    let app = NSApplication::sharedApplication(mtm);
    let bar = NSMenu::new(mtm);
    let item = NSMenuItem::new(mtm);
    let menu = NSMenu::new(mtm);
    // SAFETY: performClose: is a standard responder action with one sender.
    // Tao receives the same CloseRequested event as a click on the red button.
    unsafe {
        menu.addItemWithTitle_action_keyEquivalent(
            ns_string!("Quit Tonverk Project Manager"),
            Some(sel!(performClose:)),
            ns_string!("q"),
        );
    }
    bar.addItem(&item);
    item.setSubmenu(Some(&menu));
    let edit = NSMenu::initWithTitle(NSMenu::alloc(mtm), ns_string!("Edit"));
    let edit_item = NSMenuItem::new(mtm);
    // SAFETY: Let the focused WebView handle standard macOS editing actions.
    unsafe {
        edit.addItemWithTitle_action_keyEquivalent(
            ns_string!("Cut"),
            Some(sel!(cut:)),
            ns_string!("x"),
        );
        edit.addItemWithTitle_action_keyEquivalent(
            ns_string!("Copy"),
            Some(sel!(copy:)),
            ns_string!("c"),
        );
        edit.addItemWithTitle_action_keyEquivalent(
            ns_string!("Paste"),
            Some(sel!(paste:)),
            ns_string!("v"),
        );
        edit.addItemWithTitle_action_keyEquivalent(
            ns_string!("Select All"),
            Some(sel!(selectAll:)),
            ns_string!("a"),
        );
    }
    bar.addItem(&edit_item);
    edit_item.setSubmenu(Some(&edit));
    app.setMainMenu(Some(&bar));
}

mod audio;
mod card;
mod pool;
mod references;
mod selection;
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
use objc2_foundation::{NSString, NSURL, ns_string};
use serde::{Deserialize, Serialize};
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::platform::macos::WindowExtMacOS;
use tao::window::WindowBuilder;
use wry::WebViewBuilder;

use card::{Card, discover};

#[derive(Deserialize, Serialize)]
struct Replacement {
    id: u32,
    before: String,
    after: String,
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum Message {
    Restore,
    Ready,
    Open {
        index: usize,
    },
    Samples {
        pool: pool::Pool,
        index: usize,
        editable: bool,
        #[serde(skip)]
        baseline: Vec<u8>,
    },
    PickSample {
        id: u32,
    },
    SamplePanelClosed {
        id: u32,
        path: Option<String>,
    },
    CardPanelClosed {
        path: Option<String>,
    },
    SamplePicked {
        id: u32,
        path: String,
    },
    Save {
        changes: Vec<Replacement>,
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
    let webview = WebViewBuilder::new()
        .with_html(html)
        .with_asynchronous_custom_protocol(
            "tonverk".into(),
            move |_, request, responder| {
                let library = library.clone();
                std::thread::spawn(move || {
                    responder.respond(library.response(request.uri().path()));
                });
            },
        )
        .with_navigation_handler(|url| url == "about:blank")
        .with_ipc_handler(move |request| {
            let message = match request.body().as_str() {
                "hello" => Message::Restore,
                "choose" => Message::Choose,
                "quit" => Message::Quit,
                command if command.starts_with("pick:") => {
                    let Ok(id) = command[5..].parse() else { return };
                    Message::PickSample { id }
                }
                command if command.starts_with("save:") => {
                    let Ok(changes) = serde_json::from_str(&command[5..])
                    else {
                        return;
                    };
                    Message::Save { changes }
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
            Event::UserEvent(Message::PickSample { id })
                if !saving && !picking =>
            {
                let selected = active.as_ref().filter(|_| {
                    opened.as_ref().is_some_and(|(_, _, editable)| *editable)
                });
                if let Some(card) = selected {
                    picking = true;
                    let sender = sender.clone();
                    show_picker(&window, Some(card.root()), move |path| {
                        let _ = sender.send_event(Message::SamplePanelClosed {
                            id,
                            path,
                        });
                    });
                } else {
                    let _ = sender.send_event(Message::Cancelled);
                }
            }
            Event::UserEvent(Message::SamplePanelClosed { id, path }) => {
                picking = false;
                let response = match (&active, path) {
                    (Some(card), Some(path)) => {
                        validate_replacement(card, id, &path)
                    }
                    _ => Message::Cancelled,
                };
                let _ = sender.send_event(response);
            }
            Event::UserEvent(Message::Save { changes })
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
                    let result = save_project(&card, index, &baseline, changes);
                    let response = match result {
                        Ok(backup) => Message::Saved { backup, index },
                        Err(message) => Message::SaveFailed { message },
                    };
                    let _ = sender.send_event(response);
                });
            }
            Event::UserEvent(
                Message::PickSample { .. }
                | Message::Save { .. }
                | Message::Quit,
            ) => {}
            Event::UserEvent(Message::Choose | Message::Open { .. })
                if saving || picking => {}

            Event::UserEvent(Message::Restore) => {
                let sender = sender.clone();
                std::thread::spawn(move || {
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
                show_picker(&window, None, move |path| {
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
                audio.clear();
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
    changes: Vec<Replacement>,
) -> Result<String, String> {
    let relative = card.relative_project(index).ok_or("Unknown project.")?;
    let name = relative
        .strip_prefix("User/Projects")
        .ok()
        .and_then(|path| path.to_str())
        .ok_or("Expected a saved user project.")?;
    let mut plan = writer::ChangeSet::default();
    for change in changes {
        plan.replace_sample(change.id, &change.before, &change.after)
            .map_err(|error| error.to_string())?;
    }
    writer::save(card.root(), name, baseline, &plan)
        .map(|path| path.display().to_string())
        .map_err(|error| error.to_string())
}

fn show_picker(
    window: &tao::window::Window,
    card: Option<&std::path::Path>,
    complete: impl Fn(Option<String>) + 'static,
) {
    let panel = NSOpenPanel::openPanel(MainThreadMarker::new().unwrap());
    panel.setCanChooseDirectories(card.is_none());
    panel.setCanChooseFiles(card.is_some());
    panel.setCanCreateDirectories(false);
    if let Some(card) = card {
        let directory = NSURL::fileURLWithPath_isDirectory(
            &NSString::from_str(&card.display().to_string()),
            true,
        );
        panel.setDirectoryURL(Some(&directory));
    }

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

fn validate_replacement(card: &Card, id: u32, chosen: &str) -> Message {
    let result = (|| {
        let root = card
            .root()
            .canonicalize()
            .map_err(|error| error.to_string())?;
        let file = std::path::PathBuf::from(chosen)
            .canonicalize()
            .map_err(|error| error.to_string())?;
        let path = file
            .strip_prefix(&root)
            .ok()
            .and_then(|path| path.to_str())
            .ok_or("Choose an existing WAV inside the selected card folder.")?;
        writer::validate_sample(&root, path)
            .map_err(|error| error.to_string())?;
        Ok::<_, String>(path.to_owned())
    })();

    match result {
        Ok(path) => Message::SamplePicked { id, path },
        Err(message) => Message::Failed { message },
    }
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
            ns_string!("Copy"),
            Some(sel!(copy:)),
            ns_string!("c"),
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

mod audio;
mod card;
mod pool;
mod selection;
mod table;
mod usage;

use std::error::Error;

use objc2::{MainThreadMarker, sel};
use objc2_app_kit::{
    NSApplication, NSMenu, NSMenuItem, NSModalResponseOK, NSOpenPanel,
};
use objc2_foundation::ns_string;
use serde::Serialize;
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::window::WindowBuilder;
use wry::WebViewBuilder;

use card::{Card, discover};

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
    install_quit_menu(MainThreadMarker::new().unwrap());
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
    event_loop.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => *flow = ControlFlow::Exit,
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
                let panel =
                    NSOpenPanel::openPanel(MainThreadMarker::new().unwrap());
                panel.setCanChooseDirectories(true);
                panel.setCanChooseFiles(false);
                panel.setCanCreateDirectories(false);
                let path = (panel.runModal() == NSModalResponseOK)
                    .then(|| panel.URL()?.path())
                    .flatten()
                    .map(|path| path.to_string());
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
                let path = active.as_ref().and_then(|card| {
                    Some((card.project(index)?, card.root().to_owned()))
                });
                let sender = sender.clone();
                std::thread::spawn(move || {
                    let result = path
                        .ok_or_else(|| "Unknown project.".to_string())
                        .and_then(|(path, root)| pool::read(&path, &root));
                    let _ = sender.send_event(match result {
                        Ok(pool) => Message::Samples { pool, index },
                        Err(message) => Message::Failed { message },
                    });
                });
            }
            Event::UserEvent(message) => {
                let json = serde_json::to_string(&message).unwrap();
                if let (Message::Samples { pool, index }, Some(card)) =
                    (&message, &active)
                {
                    audio.set_pool(card.root(), pool);
                    remember(card, Some(*index));
                }
                if let Message::Loaded { card, .. } = message {
                    audio.clear();
                    active = Some(card);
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

fn install_quit_menu(mtm: MainThreadMarker) {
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
    app.setMainMenu(Some(&bar));
}

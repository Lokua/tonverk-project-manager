mod card;
mod pool;
mod table;

use std::error::Error;

use objc2::{MainThreadMarker, sel};
use objc2_app_kit::{NSApplication, NSMenu, NSMenuItem, NSModalResponseOK, NSOpenPanel};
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
    Ready,
    Open { index: usize },
    Samples { pool: pool::Pool },
    Choose,
    Cancelled,
    Loaded { card: Card },
    Failed { message: String },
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
        r#"<!doctype html><html lang="en"><meta charset="utf-8"><div id="root"></div><script>{}</script></html>"#,
        include_str!("../dist/app.js").replace("</script", "<\\/script")
    );
    let webview = WebViewBuilder::new()
        .with_html(html)
        .with_navigation_handler(|url| url == "about:blank")
        .with_ipc_handler(move |request| {
            let message = match request.body().as_str() {
                "hello" => Message::Ready,
                "choose" => Message::Choose,
                command => {
                    let Some(index) = command.strip_prefix("open:").and_then(|id| id.parse().ok())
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
            Event::UserEvent(Message::Choose) => {
                let panel = NSOpenPanel::openPanel(MainThreadMarker::new().unwrap());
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
                        Some(root) => match discover(std::path::Path::new(&root)) {
                            Ok(card) => Message::Loaded { card },
                            Err(error) => Message::Failed {
                                message: error.to_string(),
                            },
                        },
                    };
                    let _ = sender.send_event(response);
                });
            }
            Event::UserEvent(Message::Open { index }) => {
                let path = active.as_ref().and_then(|card| card.project(index));
                let sender = sender.clone();
                std::thread::spawn(move || {
                    let result = path
                        .ok_or_else(|| "Unknown project.".to_string())
                        .and_then(|path| pool::read(&path));
                    let _ = sender.send_event(match result {
                        Ok(pool) => Message::Samples { pool },
                        Err(message) => Message::Failed { message },
                    });
                });
            }
            Event::UserEvent(message) => {
                let json = serde_json::to_string(&message).unwrap();
                if let Message::Loaded { card } = message {
                    active = Some(card);
                }
                if let Err(error) =
                    webview.evaluate_script(&format!("window.onHostMessage({json})"))
                {
                    eprintln!("{error}");
                }
            }
            _ => {}
        }
    })
}

fn install_quit_menu(mtm: MainThreadMarker) {
    let app = NSApplication::sharedApplication(mtm);
    let bar = NSMenu::new(mtm);
    let item = NSMenuItem::new(mtm);
    let menu = NSMenu::new(mtm);
    // SAFETY: performClose: is a standard responder action with a single sender.
    // Closing the window sends Tao the same CloseRequested event as the red button.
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

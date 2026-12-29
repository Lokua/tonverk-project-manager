//! Create the window with the UI in it, and show the folder picker.
//!
//! `app` opens the window at startup. `app::session` shows the picker.

use std::error::Error;

use rfd::AsyncFileDialog;
use tao::dpi::LogicalSize;
use tao::event_loop::EventLoop;
use tao::window::{Theme, Window, WindowBuilder};
use wry::{WebView, WebViewBuilder};

use crate::card::audio_files::AudioFiles;

use super::messages::Message;
use super::platform;

/// Open the window with the UI in it. Commands from the UI arrive as events.
pub(super) fn open(
    event_loop: &EventLoop<Message>,
    audio_files: AudioFiles,
    theme: Option<Theme>,
) -> Result<(Window, WebView), Box<dyn Error>> {
    let builder = WindowBuilder::new()
        .with_title("Tonverk Project Manager")
        .with_inner_size(LogicalSize::new(900, 580))
        .with_min_inner_size(LogicalSize::new(560, 420))
        .with_theme(theme);
    let window = platform::add_icon(builder, event_loop)?.build(event_loop)?;
    // `bun run dev` serves the UI from Vite so source edits appear live.
    let dev_server = cfg!(debug_assertions)
        .then(|| std::env::var("TONVERK_DEV_SERVER").ok())
        .flatten();
    let mut context = platform::web_context()?;
    let builder = WebViewBuilder::with_web_context(&mut context);
    let builder = match &dev_server {
        Some(url) => builder.with_url(url),
        None => builder.with_html(page()),
    };
    #[cfg(all(debug_assertions, target_os = "macos"))]
    let embedded = dev_server.is_none();
    let proxy = event_loop.create_proxy();
    let builder = builder
        .with_asynchronous_custom_protocol(
            "tonverk".into(),
            move |_, request, responder| {
                let audio_files = audio_files.clone();
                std::thread::spawn(move || {
                    responder
                        .respond(audio_files.response(request.uri().path()));
                });
            },
        )
        .with_navigation_handler(move |url| match &dev_server {
            Some(server) => url.starts_with(server.as_str()),
            // WebView2 reports the embedded page as a data URL.
            None => url == "about:blank" || url.starts_with("data:text/html"),
        })
        .with_ipc_handler(move |request| {
            if let Some(message) = Message::parse(request.body()) {
                let _ = proxy.send_event(message);
            }
        });
    #[cfg(all(debug_assertions, target_os = "macos"))]
    if embedded && let Some(folder) = std::env::var_os("TONVERK_SCREENSHOT_DIR")
    {
        let webview =
            super::screenshots::build(builder, &window, folder.into())?;
        return Ok((window, webview));
    }
    let webview = platform::build_webview(builder, &window)?;
    Ok((window, webview))
}

/// Must be called on the main thread. The answer arrives on another one.
pub(super) fn show_folder_picker(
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

fn page() -> String {
    format!(
        concat!(
            r#"<!doctype html><html lang="en"><meta charset="utf-8">"#,
            r#"<div id="root"></div><script>{}</script></html>"#,
        ),
        include_str!("../../../dist/app.js").replace("</script", "<\\/script")
    )
}

//! Run the app: open the window and pass each event to the session.
//!
//! Called by `main`.

mod messages;
mod platform;
#[cfg(all(debug_assertions, target_os = "macos"))]
mod screenshots;
mod session;
mod window;

use std::error::Error;

#[cfg(all(debug_assertions, target_os = "macos"))]
use tao::event::StartCause;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};

use crate::card::audio_files::AudioFiles;
use crate::settings::preferences;
use messages::Message;
use session::Session;

/// Open the window and handle its events until the user quits.
pub(crate) fn run() -> Result<(), Box<dyn Error>> {
    let event_loop = EventLoopBuilder::<Message>::with_user_event().build();
    let preferences = preferences::load().unwrap_or_else(|error| {
        eprintln!("Could not read preferences: {error}");
        None
    });
    let audio_files = AudioFiles::default();
    let (window, webview) = window::open(
        &event_loop,
        audio_files.clone(),
        preferences.as_ref().and_then(platform::window_theme),
    )?;
    #[cfg(target_os = "macos")]
    let _menu_target = platform::install_menu(event_loop.create_proxy());
    let mut session = Session::new(
        window,
        webview,
        audio_files,
        event_loop.create_proxy(),
        preferences,
    );

    event_loop.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        match event {
            #[cfg(all(debug_assertions, target_os = "macos"))]
            Event::NewEvents(StartCause::Init) => platform::set_dock_icon(),
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => session.request_close(),
            Event::UserEvent(Message::Quit) => {
                if !session.is_busy() {
                    *flow = ControlFlow::Exit;
                }
            }
            Event::UserEvent(message) => session.handle(message),
            _ => {}
        }
    })
}

//! Run the app: open the window and pass each event to the session.
//!
//! Called by `main`.

mod messages;
mod platform;
mod session;
mod window;

use std::error::Error;

use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};

use crate::card::audio_files::AudioFiles;
use messages::Message;
use session::Session;

/// Open the window and handle its events until the user quits.
pub(crate) fn run() -> Result<(), Box<dyn Error>> {
    let event_loop = EventLoopBuilder::<Message>::with_user_event().build();
    let audio_files = AudioFiles::default();
    let (window, webview) = window::open(&event_loop, audio_files.clone())?;
    let mut session =
        Session::new(window, webview, audio_files, event_loop.create_proxy());

    event_loop.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        match event {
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

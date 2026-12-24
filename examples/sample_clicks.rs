//! Check that clicks and arrow keys work in the real web view.
//! `sample_clicks.js` runs in the page and does the clicking.
//!
//! Run after `bun run ui` with `cargo run --example sample_clicks` on macOS.
//! Native WebKit hit testing is essential here. Direct button.click() calls
//! bypass overlays and can pass even when the app ignores every mouse click.

use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoop};
use tao::window::WindowBuilder;
use wry::WebViewBuilder;

fn main() {
    let events = EventLoop::new();
    let window = WindowBuilder::new()
        .with_inner_size(tao::dpi::LogicalSize::new(900, 580))
        .build(&events)
        .unwrap();
    let html = format!(
        "<!doctype html><meta charset=utf-8><div id=root></div>\
         <script>{}</script><script>{}</script>",
        include_str!("../dist/app.js").replace("</script", "<\\/script"),
        include_str!("sample_clicks.js")
    );
    let _view = WebViewBuilder::new()
        .with_html(html)
        .with_ipc_handler(|request| match request.body().as_str() {
            "hello" | "open:0" => {}
            "passed" => std::process::exit(0),
            error => {
                eprintln!("{error}");
                std::process::exit(1)
            }
        })
        .build(&window)
        .unwrap();
    events.run(|event, _, flow| {
        *flow = ControlFlow::Wait;
        if let Event::WindowEvent {
            event: WindowEvent::CloseRequested,
            ..
        } = event
        {
            std::process::exit(1);
        }
    });
}

//! The few places where the window needs something different on each OS.
//!
//! Called by `app::window` while it opens the window.

use std::error::Error;
use std::io;

use tao::event_loop::EventLoop;
use tao::window::{Window, WindowBuilder};
use wry::{WebContext, WebView, WebViewBuilder};

use crate::settings::preferences::{Preferences, Theme};

use super::messages::Message;

#[cfg(target_os = "macos")]
use {
    objc2::rc::Retained,
    objc2::{DefinedClass, MainThreadMarker, MainThreadOnly, msg_send, sel},
    objc2_app_kit::{NSApplication, NSMenu, NSMenuItem},
    objc2_foundation::{NSObject, ns_string},
    tao::event_loop::EventLoopProxy,
};

#[cfg(target_os = "macos")]
objc2::define_class!(
    // SAFETY: NSObject has no subclassing requirements.
    #[unsafe(super = NSObject)]
    #[thread_kind = MainThreadOnly]
    #[ivars = EventLoopProxy<Message>]
    pub(super) struct SettingsMenuTarget;

    impl SettingsMenuTarget {
        #[unsafe(method(openTonverkSettings:))]
        fn open_settings(&self, _sender: &NSMenuItem) {
            let _ = self.ivars().send_event(Message::OpenSettings);
        }
    }
);

// WebView2's loader needs this Windows library, but webview2-com-sys 0.36
// doesn't link it, and Rust stopped doing so in 1.87.
#[cfg(windows)]
#[link(name = "advapi32")]
unsafe extern "system" {}

/// Match the Mac window chrome to the app's theme preference.
pub(super) fn window_theme(
    preferences: &Preferences,
) -> Option<tao::window::Theme> {
    if !cfg!(target_os = "macos") {
        return None;
    }

    match preferences.theme {
        Theme::System => None,
        Theme::Light => Some(tao::window::Theme::Light),
        Theme::Dark => Some(tao::window::Theme::Dark),
    }
}

/// Set the icon for the title bar and taskbar. macOS shows the app's icon
/// instead.
#[cfg(target_os = "macos")]
pub(super) fn add_icon(
    builder: WindowBuilder,
    _event_loop: &EventLoop<Message>,
) -> Result<WindowBuilder, Box<dyn Error>> {
    Ok(builder)
}

/// Set the icon for the title bar and taskbar, from the resource that
/// `build.rs` adds to the app.
#[cfg(windows)]
pub(super) fn add_icon(
    builder: WindowBuilder,
    event_loop: &EventLoop<Message>,
) -> Result<WindowBuilder, Box<dyn Error>> {
    use tao::dpi::PhysicalSize;
    use tao::platform::windows::{IconExtWindows, WindowBuilderExtWindows};
    use tao::window::Icon;

    // Ask for the exact sizes this display uses, so Windows doesn't blur them.
    let scale = event_loop
        .primary_monitor()
        .map_or(1.0, |monitor| monitor.scale_factor());
    let load = |points: f64| {
        let size = (points * scale).round() as u32;
        Icon::from_resource(1, Some(PhysicalSize::new(size, size)))
    };

    Ok(builder
        .with_window_icon(Some(load(16.0)?))
        .with_taskbar_icon(Some(load(32.0)?)))
}

/// Set the icon for the title bar and taskbar. Wayland ignores it and uses the
/// installed desktop entry.
#[cfg(target_os = "linux")]
pub(super) fn add_icon(
    builder: WindowBuilder,
    _event_loop: &EventLoop<Message>,
) -> Result<WindowBuilder, Box<dyn Error>> {
    use tao::window::Icon;

    let pixels = include_bytes!("../../../assets/icon/linux-window.rgba");
    let icon = Icon::from_rgba(pixels.to_vec(), 128, 128)?;
    Ok(builder.with_window_icon(Some(icon)))
}

/// Show the icon in the Dock for a local build, which has no app bundle to get
/// it from. Call this once the event loop starts. Tao adds the app to the Dock
/// just before that, which resets the icon.
#[cfg(all(debug_assertions, target_os = "macos"))]
pub(super) fn set_dock_icon() {
    use objc2::AnyThread;
    use objc2_app_kit::NSImage;

    let mtm = MainThreadMarker::new().unwrap();
    let path = ns_string!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/assets/icon/mac.icns",
    ));

    if let Some(icon) = NSImage::initWithContentsOfFile(NSImage::alloc(), path)
    {
        // SAFETY: The image is valid and this runs on the main thread.
        unsafe {
            NSApplication::sharedApplication(mtm)
                .setApplicationIconImage(Some(&icon));
        }
    }
}

/// Where the web view keeps its own data. The default suits this OS.
#[cfg(not(windows))]
pub(crate) fn web_context() -> io::Result<WebContext> {
    Ok(WebContext::default())
}

/// Where the web view keeps its own data. By default WebView2 puts it beside
/// the app, and can't start if that folder is read-only.
#[cfg(windows)]
pub(crate) fn web_context() -> io::Result<WebContext> {
    let folder = crate::settings::storage::location("WebView2")?;
    Ok(WebContext::new(Some(folder)))
}

/// Put the web view in the window.
#[cfg(target_os = "macos")]
pub(crate) fn build_webview(
    builder: WebViewBuilder<'_>,
    window: &Window,
) -> wry::Result<WebView> {
    builder.build(window)
}

/// Put the web view in the window. The browser's own shortcuts are off, since
/// reloading with F5 or Ctrl+R would drop unsaved edits.
#[cfg(windows)]
pub(crate) fn build_webview(
    builder: WebViewBuilder<'_>,
    window: &Window,
) -> wry::Result<WebView> {
    use wry::WebViewBuilderExtWindows;

    builder.with_browser_accelerator_keys(false).build(window)
}

/// Put the web view in the window. Wayland only supports adding it through GTK.
#[cfg(target_os = "linux")]
pub(crate) fn build_webview(
    builder: WebViewBuilder<'_>,
    window: &Window,
) -> wry::Result<WebView> {
    use tao::platform::unix::WindowExtUnix;
    use wry::WebViewBuilderExtUnix;

    builder.build_gtk(window.default_vbox().unwrap())
}

/// macOS sends Cut, Copy, Paste and Select All to a web view only through a
/// menu. Keep the returned target alive while the Settings item can be used.
#[cfg(target_os = "macos")]
pub(super) fn install_menu(
    events: EventLoopProxy<Message>,
) -> Retained<SettingsMenuTarget> {
    let mtm = MainThreadMarker::new().unwrap();
    let target = SettingsMenuTarget::alloc(mtm).set_ivars(events);
    // SAFETY: This calls NSObject's initializer on the allocated target.
    let target: Retained<SettingsMenuTarget> =
        unsafe { msg_send![super(target), init] };
    let app = NSApplication::sharedApplication(mtm);
    let bar = NSMenu::new(mtm);
    let item = NSMenuItem::new(mtm);
    let menu = NSMenu::new(mtm);
    // SAFETY: The target implements the action with one menu item sender.
    unsafe {
        let settings = menu.addItemWithTitle_action_keyEquivalent(
            ns_string!("Settings…"),
            Some(sel!(openTonverkSettings:)),
            ns_string!(","),
        );
        settings.setTarget(Some(&target));
    }
    menu.addItem(&NSMenuItem::separatorItem(mtm));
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
    target
}

//! The few places where the window needs something different on each OS.
//!
//! Called by `app::window` while it opens the window.

use std::io;

use tao::window::Window;
use wry::{WebContext, WebView, WebViewBuilder};

// WebView2's loader needs this Windows library, but webview2-com-sys 0.36
// doesn't link it, and Rust stopped doing so in 1.87.
#[cfg(windows)]
#[link(name = "advapi32")]
unsafe extern "system" {}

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
    install_menu();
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
/// menu. Quit is here too, where people expect to find it.
#[cfg(target_os = "macos")]
fn install_menu() {
    use objc2::{MainThreadMarker, MainThreadOnly, sel};
    use objc2_app_kit::{NSApplication, NSMenu, NSMenuItem};
    use objc2_foundation::ns_string;

    let mtm = MainThreadMarker::new().unwrap();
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

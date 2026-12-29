//! Capture the debug app's own macOS window for `bun run update-screenshots`.

use std::error::Error;
use std::ffi::c_void;
use std::io;
use std::path::{Path, PathBuf};

use objc2::rc::{Retained, Weak};
use objc2::{AnyThread, msg_send};
use objc2_app_kit::{NSBitmapImageFileType, NSBitmapImageRep, NSWindow};
use objc2_foundation::{NSDictionary, NSRect};
use tao::platform::macos::WindowExtMacOS;
use tao::window::Window;
use wry::http::Response;
use wry::{WebView, WebViewBuilder};

const INCLUDING_WINDOW: u32 = 1 << 3;
const BEST_RESOLUTION: u32 = 1 << 3;

// Screen capture by window ID is available to the process that owns the
// window. This CoreGraphics API is deprecated and used only in debug builds.
#[link(name = "CoreGraphics", kind = "framework")]
unsafe extern "C" {
    static CGRectNull: NSRect;
    fn CGWindowListCreateImage(
        bounds: NSRect,
        windows: u32,
        window: u32,
        options: u32,
    ) -> *mut c_void;
    fn CGImageGetWidth(image: *const c_void) -> usize;
    fn CGImageRelease(image: *mut c_void);
}

pub(super) fn build(
    builder: WebViewBuilder<'_>,
    window: &Window,
    folder: PathBuf,
) -> Result<WebView, Box<dyn Error>> {
    let script = std::fs::read_to_string(folder.join("capture.js"))?;
    // SAFETY: Tao owns this NSWindow and we're on the main thread.
    let native =
        unsafe { Retained::retain(window.ns_window().cast::<NSWindow>()) }
            .ok_or_else(|| {
                io::Error::other("The native window is unavailable.")
            })?;
    let target = Weak::from_retained(&native);

    let builder = builder
        .with_initialization_script(&script)
        .with_custom_protocol(
            "tonverk-screenshot".into(),
            move |_, request| {
                let name = request.uri().path().trim_start_matches('/');
                let result = match name {
                    "error" => {
                        eprintln!(
                            "{}",
                            String::from_utf8_lossy(request.body())
                        );
                        Ok(())
                    }
                    "patterns-light.png" | "pools-light.png"
                    | "patterns-dark.png" | "pools-dark.png" => target
                        .load()
                        .ok_or_else(|| {
                            io::Error::other("The app window was closed.")
                        })
                        .and_then(|window| {
                            capture(&window, &folder.join(name))
                        }),
                    _ => Err(io::Error::other("Unknown screenshot filename.")),
                };
                let (status, body) = match result {
                    Ok(()) => (200, Vec::new()),
                    Err(error) => {
                        eprintln!("Screenshot failed: {error}");
                        (500, error.to_string().into_bytes())
                    }
                };
                Response::builder()
                    .header("Access-Control-Allow-Origin", "*")
                    .status(status)
                    .body(body.into())
                    .unwrap()
            },
        );
    Ok(super::platform::build_webview(builder, window)?)
}

fn capture(window: &NSWindow, destination: &Path) -> io::Result<()> {
    let number = u32::try_from(window.windowNumber())
        .ok()
        .filter(|number| *number != 0)
        .ok_or_else(|| io::Error::other("The app window is not on screen."))?;

    // SAFETY: Use only this process's live window ID. CGRectNull keeps the
    // automatic bounds, including the compositor's window shadow.
    let image = unsafe {
        CGWindowListCreateImage(
            CGRectNull,
            INCLUDING_WINDOW,
            number,
            BEST_RESOLUTION,
        )
    };
    if image.is_null() {
        return Err(io::Error::other(
            "macOS could not capture the app window.",
        ));
    }

    // SAFETY: CoreGraphics returned a CGImage we own. The bitmap initializer
    // reads the image before we release our reference.
    let bitmap: Option<Retained<NSBitmapImageRep>> = unsafe {
        let bitmap = if CGImageGetWidth(image) > 1 {
            msg_send![NSBitmapImageRep::alloc(), initWithCGImage: image]
        } else {
            None
        };
        CGImageRelease(image);
        bitmap
    };
    let bitmap = bitmap.ok_or_else(|| {
        io::Error::other("macOS returned an empty window image.")
    })?;

    // SAFETY: The empty dictionary contains no format-specific options.
    let png = unsafe {
        bitmap.representationUsingType_properties(
            NSBitmapImageFileType::PNG,
            &NSDictionary::new(),
        )
    }
    .ok_or_else(|| {
        io::Error::other("Could not encode the screenshot as PNG.")
    })?;
    std::fs::write(destination, png.to_vec())
}

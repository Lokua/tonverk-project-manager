//! Put the icon in the Windows app, where File Explorer and the taskbar find
//! it.

use std::env;

fn main() {
    let icon = "assets/icon/windows.res";
    println!("cargo::rerun-if-changed={icon}");

    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let root = env::var("CARGO_MANIFEST_DIR").unwrap();
        println!("cargo::rustc-link-arg-bins={root}/{icon}");
    }
}

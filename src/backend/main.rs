//! Where the app starts. It only hands over to `app::run`.

// Without this, Windows opens a console window behind the app. Debug builds keep
// it to show error messages.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod card;
mod project;
mod settings;
pub mod writer;

use std::error::Error;

fn main() -> Result<(), Box<dyn Error>> {
    app::run()
}

mod app;
mod card;
mod project;
mod settings;
pub mod writer;

use std::error::Error;

fn main() -> Result<(), Box<dyn Error>> {
    app::run()
}

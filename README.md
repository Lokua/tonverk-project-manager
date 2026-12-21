# Tonverk Project Manager

This project targets **Tonverk OS 1.5.2**. Other firmware versions may work,
but compatibility is not guaranteed. Project database writes require
**RocksDB 10.4.2**, the version used by Tonverk OS 1.5.2.

## Disclaimer

This is a personal project with no affiliation with Elektron. **Use at your
own risk.** Work on a copy of your SD card and keep an untouched backup.

## Reloading the Active Project

Tonverk keeps a separate copy of the active project in `.system/active_project`
on the SD card. If you edit the saved project in `User/Projects`, **reload it
on Tonverk for the changes to take effect**.

Load a different project, then load the edited project again. If prompted,
decline to save the active copy over the edited project. Save any unsaved
work under a different name first.

## Running the App

Run the app from the project root with `bun start`.
Run `bun run clear-cache` to forget the last SD card folder and project.

## Prior Art

Shout-out to @romainguerif for [tonverk-merger](https://github.com/romainguerif/tonverk-merger)
and for reverse-engineering and documenting the Tonverk project format.

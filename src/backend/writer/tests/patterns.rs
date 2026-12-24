//! Test pattern and track edits on a small made-up project.
//!
//! The ignored tests need a copy of a real card, named by `TONVERK_CARD`.

use crate::project::patterns::{Part, Place, label};

use super::*;

const SONG_ROW: &str = "/project/data/songs/00000/data/rows/00000/data";
const OPEN_PATTERN: &str = "/project/data/master_track/data/pattern_id";

fn float(value: f32) -> Vec<u8> {
    value.to_le_bytes().into()
}

fn node(kit: u16, node: u16, param: u16) -> String {
    format!(
        "/project/data/kits/{kit:05}/data/presets/{node:05}/data\
         /parameters/{param:05}"
    )
}

fn sequence(id: u16, field: &str) -> String {
    format!("/project/data/sequences/{id:05}/data/{field}")
}

fn destination(param: u32, node: u32) -> Vec<u8> {
    float((param * 4096 + node) as f32)
}

/// One lock for a sample parameter on `node`.
fn lock(node: &[u8], slot: f32) -> Vec<u8> {
    let head = [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1];
    [&head[..], node, &[1, 7, 0, 0], &slot.to_le_bytes()].concat()
}

/// A01 plays samples on T1 and T2, with T1 as the source of a bus compressor.
/// A02 plays a sample on T3. A03 is empty. A song plays A01.
fn project() -> Result<Scratch> {
    let mut rows = Vec::new();
    let mut add = |key: String, value: Vec<u8>| rows.push((key.into(), value));

    for pattern in 0..3 {
        let kit = format!("/project/data/kits/{pattern:05}");
        add(format!("{kit}/tag"), b"KitV2".into());
        add(format!("{kit}/data/presets"), vec![]);
        add(node(pattern, 1613, 0), float(0.75));
    }
    for (pattern, name) in [(0, "ONE"), (1, "TWO")] {
        let root = format!("/project/data/patterns/{pattern:05}");
        add(format!("{root}/tag"), b"PatternV2".into());
        add(format!("{root}/data/metadata/data/name"), name.into());
        add(
            format!("{root}/data/metadata/data/bpm"),
            28_800_u32.to_le_bytes().into(),
        );
        for track in 0..16_u16 {
            // Mark each record so it can be told apart after a move.
            let record = vec![2, track as u8, pattern as u8 * 16 + track as u8];
            add(format!("{root}/data/tracks/{track:05}"), record);
        }
    }

    add(node(0, 104, 7), float(10.0));
    add(node(0, 101, 2), destination(7, 104));
    add(node(0, 110, 9), destination(3, 204));
    add(node(0, 204, 7), float(20.0));
    add(node(0, 904, 0), float(3.0));
    add(node(0, 911, 0), float(1.0));
    add(node(1, 304, 7), float(30.0));
    add(sequence(0, "events/0000000000"), vec![1]);
    add(sequence(0, "length"), vec![9]);
    add(sequence(0, "group_modifiers/00000"), lock(&[104], 11.0));
    add(sequence(1, "events/0000000000"), vec![2]);
    // Node 304 takes two bytes.
    add(
        sequence(18, "group_modifiers/00000"),
        lock(&[0xb0, 2], 31.0),
    );

    add(format!("{SONG_ROW}/pattern_slot"), vec![0, 0]);
    add(format!("{SONG_ROW}/mute/00000/data/direct"), vec![1]);
    add(format!("{SONG_ROW}/mute/00001/data/direct"), vec![0]);
    add(OPEN_PATTERN.into(), vec![0, 0]);
    fixture_with(&rows)
}

fn edited(root: &Scratch, edits: &[PatternEdit]) -> Result<Records> {
    let mut changes = ChangeSet::default();
    for edit in edits {
        changes.edit_pattern(edit.clone())?;
    }
    staged(root, &changes)
}

fn place(pattern: u16, track: u16) -> Place {
    Place { pattern, track }
}

fn value<'a>(records: &'a Records, key: &str) -> Option<&'a [u8]> {
    records.get(key.as_bytes()).map(Vec::as_slice)
}

fn track_record(records: &Records, pattern: u16, track: u16) -> &[u8] {
    let key =
        format!("/project/data/patterns/{pattern:05}/data/tracks/{track:05}");
    &records[key.as_bytes()]
}

#[test]
fn moving_a_pattern_takes_its_kit_sequences_and_songs() -> Result<()> {
    let root = project()?;
    let original = edited(&root, &[])?;
    let to_empty = PatternEdit::Move { from: 0, to: 2 };
    let moved = edited(&root, &[to_empty])?;
    assert_eq!(moved.len(), original.len());
    assert_eq!(moved[node(2, 104, 7).as_bytes()], float(10.0));
    assert_eq!(value(&moved, &node(0, 104, 7)), None);
    assert_eq!(value(&moved, &sequence(32, "length")), Some(&[9][..]));
    assert_eq!(track_record(&moved, 2, 1), [2, 1, 33]);
    let song = format!("{SONG_ROW}/pattern_slot");
    assert_eq!(value(&moved, &song), Some(&[2, 0][..]));
    assert_eq!(value(&moved, OPEN_PATTERN), Some(&[2, 0][..]));

    let swap = PatternEdit::Move { from: 0, to: 1 };
    let swapped = edited(&root, std::slice::from_ref(&swap))?;
    assert_eq!(swapped[node(0, 304, 7).as_bytes()], float(30.0));
    assert_eq!(swapped[node(1, 104, 7).as_bytes()], float(10.0));
    assert!(edited(&root, &[swap.clone(), swap])? == original);

    let empty = edited(&root, &[PatternEdit::Move { from: 2, to: 0 }]);
    assert!(empty.err().unwrap().to_string().contains("A03 is empty"));
    Ok(())
}

#[test]
fn copying_replaces_the_destination_and_keeps_the_source() -> Result<()> {
    let root = project()?;
    let original = edited(&root, &[])?;
    let copied = edited(&root, &[PatternEdit::Copy { from: 0, to: 1 }])?;
    assert_eq!(copied[node(1, 104, 7).as_bytes()], float(10.0));
    assert_eq!(value(&copied, &node(1, 304, 7)), None);
    assert_eq!(value(&copied, &sequence(18, "group_modifiers/00000")), None);

    // Clearing the copy leaves the same thing as clearing the original A02.
    let clear = PatternEdit::Clear {
        pattern: 1,
        track: None,
        what: Part::All,
    };
    let cleared = edited(&root, std::slice::from_ref(&clear))?;
    let copy = PatternEdit::Copy { from: 0, to: 1 };
    assert!(edited(&root, &[copy, clear])? == cleared);

    let is_untouched = |(key, value): (&Vec<u8>, &Vec<u8>)| {
        cleared.get(key) == Some(value)
            || key.starts_with(b"/project/data/patterns/00001")
            || key.starts_with(b"/project/data/kits/00001")
            || key.starts_with(b"/project/data/sequences/00018")
    };
    assert!(original.iter().all(is_untouched));
    Ok(())
}

#[test]
fn clearing_a_pattern_leaves_an_empty_slot() -> Result<()> {
    let root = project()?;
    let clear = |what| PatternEdit::Clear {
        pattern: 0,
        track: None,
        what,
    };
    let under = |records: &Records, root: &str| {
        records
            .iter()
            .filter_map(|(key, value)| {
                let field = key.strip_prefix(root.as_bytes())?;
                Some((field.to_vec(), value.clone()))
            })
            .collect::<Vec<_>>()
    };
    let all = edited(&root, &[clear(Part::All)])?;
    let kit = under(&all, "/project/data/kits/00000/");
    assert_eq!(kit, under(&all, "/project/data/kits/00002/"));
    assert!(under(&all, "/project/data/patterns/00000/").is_empty());
    assert!(under(&all, "/project/data/sequences/00000/").is_empty());
    // The project opens on A02, since A01 is gone.
    assert_eq!(value(&all, OPEN_PATTERN), Some(&[1, 0][..]));

    let trigs = edited(&root, &[clear(Part::Sequence)])?;
    assert_eq!(value(&trigs, &sequence(0, "events/0000000000")), None);
    assert_eq!(value(&trigs, &sequence(0, "length")), Some(&[9][..]));
    assert_eq!(trigs[node(0, 104, 7).as_bytes()], float(10.0));

    let sound = edited(&root, &[clear(Part::Sound)])?;
    assert_eq!(value(&sound, &node(0, 104, 7)), None);
    assert!(value(&sound, &sequence(0, "events/0000000000")).is_some());
    Ok(())
}

#[test]
fn swapping_tracks_renumbers_everything_that_names_them() -> Result<()> {
    let root = project()?;
    let original = edited(&root, &[])?;
    let swap = PatternEdit::MoveTrack {
        from: place(0, 0),
        to: place(0, 1),
    };
    let swapped = edited(&root, std::slice::from_ref(&swap))?;
    assert_eq!(swapped[node(0, 204, 7).as_bytes()], float(10.0));
    assert_eq!(swapped[node(0, 104, 7).as_bytes()], float(20.0));
    assert_eq!(swapped[node(0, 201, 2).as_bytes()], destination(7, 204));
    // T1 had a stale destination on T2, which must stay dead.
    assert_eq!(swapped[node(0, 210, 9).as_bytes()], float(-1.0));
    assert_eq!(swapped[node(0, 911, 0).as_bytes()], float(2.0));
    // Node 204 takes two bytes where 104 took one.
    assert_eq!(
        value(&swapped, &sequence(1, "group_modifiers/00000")),
        Some(&lock(&[0xcc, 1], 11.0)[..])
    );
    assert_eq!(track_record(&swapped, 0, 1), [2, 0, 1]);
    let mute = |track| format!("{SONG_ROW}/mute/{track:05}/data/direct");
    assert_eq!(value(&swapped, &mute(0)), Some(&[0][..]));
    assert_eq!(value(&swapped, &mute(1)), Some(&[1][..]));

    let mut expected = original;
    expected.insert(node(0, 110, 9).into(), float(-1.0));
    assert!(edited(&root, &[swap.clone(), swap])? == expected);
    Ok(())
}

#[test]
fn moving_a_track_to_another_pattern_replaces_the_one_there() -> Result<()> {
    let root = project()?;
    let moved = edited(
        &root,
        &[PatternEdit::MoveTrack {
            from: place(0, 0),
            to: place(1, 2),
        }],
    )?;
    assert_eq!(moved[node(1, 304, 7).as_bytes()], float(10.0));
    assert_eq!(value(&moved, &node(0, 104, 7)), None);
    assert_eq!(value(&moved, &sequence(0, "length")), None);
    assert_eq!(value(&moved, &sequence(18, "length")), Some(&[9][..]));
    assert_eq!(
        value(&moved, &sequence(18, "group_modifiers/00000")),
        Some(&lock(&[0xb0, 2], 11.0)[..])
    );
    assert_eq!(track_record(&moved, 0, 0), [2, 0, 0]);
    assert_eq!(track_record(&moved, 1, 2), [2, 0, 18]);
    // The bus still listens to A01 T1, which is now empty.
    assert_eq!(moved[node(0, 911, 0).as_bytes()], float(1.0));

    let into_empty = PatternEdit::MoveTrack {
        from: place(0, 0),
        to: place(2, 0),
    };
    assert!(edited(&root, &[into_empty]).is_err());
    let bus = PatternEdit::MoveTrack {
        from: place(0, 8),
        to: place(0, 9),
    };
    assert!(ChangeSet::default().edit_pattern(bus).is_err());
    Ok(())
}

#[test]
fn renaming_and_setting_the_tempo_change_only_those_records() -> Result<()> {
    let root = project()?;
    let mut expected = edited(&root, &[])?;
    let rename = |pattern, name: &str| PatternEdit::Rename {
        pattern,
        name: name.into(),
    };
    let tempo = |bpm| PatternEdit::SetBpm { pattern: 0, bpm };
    let after = edited(&root, &[rename(0, "NEW NAME"), tempo(134.5)])?;
    let field = |name| {
        format!("/project/data/patterns/00000/data/metadata/data/{name}")
    };
    expected.insert(field("name").into(), b"NEW NAME".into());
    expected.insert(field("bpm").into(), 32_280_u32.to_le_bytes().into());
    assert!(after == expected);

    let refused = [
        rename(0, "Seventeen letters"),
        rename(0, "caf\u{e9}"),
        tempo(29.9),
        tempo(f64::NAN),
    ];
    for edit in refused {
        assert!(ChangeSet::default().edit_pattern(edit).is_err());
    }
    assert!(edited(&root, &[rename(2, "EMPTY")]).is_err());
    Ok(())
}

#[test]
fn slot_and_pattern_edits_save_together() -> Result<()> {
    let root = project()?;
    fs::write(root.0.join("User/old.wav"), b"RIFF0000WAVE")?;
    let mut changes = ChangeSet::default();
    changes.assign(Kind::Sample, 550, Some("User/old.wav"), None)?;
    changes.assign(Kind::Sample, 10, None, Some("User/old.wav"))?;
    changes.move_references(Kind::Sample, 550, 10)?;
    changes.move_references(Kind::Sample, 10, 550)?;
    changes.edit_pattern(PatternEdit::Copy { from: 0, to: 2 })?;
    let after = staged(&root, &changes)?;
    assert_eq!(after[node(0, 104, 7).as_bytes()], float(550.0));
    assert_eq!(after[node(2, 104, 7).as_bytes()], float(550.0));

    let bytes = pools::read_assignments(&root.0.join("User/Projects/Test"))?.1;
    let entry: serde_json::Value =
        serde_json::from_str(&history::entry("Test", "b", &bytes, &changes)?)?;
    assert_eq!(entry["patterns"][0], "Copied A01 to A03");
    Ok(())
}

#[test]
#[ignore = "requires the local 2026.12b card copy"]
fn verify_backup_patterns_26l() -> Result<()> {
    verify_backup_patterns("26L")
}

#[test]
#[ignore = "requires the local 2026.12b card copy"]
fn verify_backup_patterns_26lb() -> Result<()> {
    verify_backup_patterns("26Lb")
}

#[test]
#[ignore = "requires the local 2026.12b card copy"]
fn verify_backup_patterns_test() -> Result<()> {
    verify_backup_patterns("TEST")
}

/// Every edit that can be undone by another must restore each record.
fn verify_backup_patterns(name: &str) -> Result<()> {
    let root = std::env::var("TONVERK_CARD")?;
    let root = Path::new(&root);
    let source = root.join("User/Projects").join(name);
    let bytes = pools::read_assignments(&source)?.1;
    let original = records(&bytes)?;
    let run = |edits: &[PatternEdit]| -> Result<Records> {
        let mut changes = ChangeSet::default();
        for edit in edits {
            changes.edit_pattern(edit.clone())?;
        }
        let project = stage(root, name, &changes)?;
        records(&pools::read_assignments(project.path())?.1)
    };
    let used: Vec<u16> = (0..128)
        .filter(|id| {
            let tag = format!("/project/data/patterns/{id:05}/tag");
            original.contains_key(tag.as_bytes())
        })
        .collect();
    let empty = (0..128).find(|id| !used.contains(id)).unwrap();
    let (first, last) = (used[0], *used.last().unwrap());

    let swap = PatternEdit::Move {
        from: first,
        to: last,
    };
    let away = PatternEdit::Move {
        from: first,
        to: empty,
    };
    let back = PatternEdit::Move {
        from: empty,
        to: first,
    };
    assert!(run(&[swap.clone(), swap])? == original);
    assert!(run(&[away, back])? == original);

    let copy = PatternEdit::Copy {
        from: first,
        to: empty,
    };
    let clear = |pattern| PatternEdit::Clear {
        pattern,
        track: None,
        what: Part::All,
    };
    let restored = run(&[copy, clear(empty)])?;
    let differences: Vec<_> = original
        .iter()
        .filter(|(key, value)| restored.get(*key) != Some(value))
        .map(|(key, _)| String::from_utf8_lossy(key))
        .collect();
    assert_eq!(restored.len(), original.len(), "{name}");
    println!("{name}: copy and clear differ in {differences:?}");

    // Swap every neighboring pair of audio tracks in every pattern.
    let swaps: Vec<_> = used
        .iter()
        .flat_map(|&pattern| {
            [0, 2, 4, 6].map(|track| PatternEdit::MoveTrack {
                from: place(pattern, track),
                to: place(pattern, track + 1),
            })
        })
        .collect();
    let twice = run(&[&swaps[..], &swaps[..]].concat())?;
    assert_eq!(twice.len(), original.len());
    let mut dropped = 0;
    for (key, value) in &original {
        if twice[key] != *value {
            assert_eq!(twice[key], float(-1.0), "{key:?}");
            dropped += 1;
        }
    }
    println!("{name}: {} track swaps, {dropped} dropped", swaps.len());

    let across = PatternEdit::MoveTrack {
        from: place(first, 0),
        to: place(last, 5),
    };
    let rename = PatternEdit::Rename {
        pattern: first,
        name: "RENAMED".into(),
    };
    let tempo = PatternEdit::SetBpm {
        pattern: first,
        bpm: 134.5,
    };
    let moved = run(&[across, rename, tempo])?;
    println!(
        "{name}: {} T1 to {} T6, {} to {} records",
        label(first),
        label(last),
        original.len(),
        moved.len()
    );
    for what in [Part::Sequence, Part::Sound, Part::All] {
        run(&[PatternEdit::Clear {
            pattern: first,
            track: None,
            what,
        }])?;
    }
    assert_eq!(pools::read_assignments(&source)?.1, bytes);
    Ok(())
}

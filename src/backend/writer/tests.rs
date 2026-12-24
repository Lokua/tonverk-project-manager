//! Test slot edits and saving, and hold the fixtures that the pattern
//! tests share.
//!
//! The ignored tests need a copy of a real card, named by `TONVERK_CARD`.

use std::fs;

use rocksdb::BlockBasedOptions;

use super::*;

mod patterns;

const SLOT: &[u8] = b"/project/data/samples/0000000550";

#[test]
#[ignore = "requires the local 2026.12b card copy"]
fn verify_backup_26l() -> Result<()> {
    verify_backup("26L")
}

#[test]
#[ignore = "requires the local 2026.12b card copy"]
fn verify_backup_26lb() -> Result<()> {
    verify_backup("26Lb")
}

fn verify_backup(name: &str) -> Result<()> {
    let root = std::env::var("TONVERK_CARD")?;
    let root = Path::new(&root);
    let source = root.join("User/Projects").join(name);
    let (pools, bytes) = pools::read_assignments(&source)?;
    let original = records(&bytes)?;
    let unchanged = stage(root, name, &ChangeSet::default())?;
    assert_eq!(unchanged.records(), original.len());
    assert_eq!(
        records(&pools::read_assignments(unchanged.path())?.1)?,
        original
    );
    println!("{name}: {} identical records", unchanged.records());

    let before = pools.samples().find(|(id, _)| *id == 550).unwrap().1;
    let replacement = pools.samples().find(|(id, _)| *id == 551).unwrap().1;
    assert_ne!(before, replacement);
    let mut edits = ChangeSet::default();
    edits.assign(Kind::Sample, 550, Some(before), Some(replacement))?;
    let edited = stage(root, name, &edits)?;
    let updated = records(&pools::read_assignments(edited.path())?.1)?;
    assert_eq!(updated.len(), original.len());
    assert_eq!(updated[SLOT], packed_path(replacement));
    assert_eq!(
        original
            .iter()
            .filter(|(k, v)| updated.get(*k) != Some(*v))
            .count(),
        1
    );
    assert_eq!(pools::read_assignments(&source)?.1, bytes);
    println!("{name}: only E38 changed; source intact");
    println!("{}", history::entry(name, "backup", &bytes, &edits)?);
    verify_slot_edits(root, name)?;
    verify_wavetable_edits(root, name)?;
    Ok(())
}

/// Swap two used slots, move a third to an empty one, clear a slot that is
/// only used through internal IDs, and fill another. Then move everything back.
fn verify_slot_edits(root: &Path, name: &str) -> Result<()> {
    let source = root.join("User/Projects").join(name);
    let (pools, bytes) = pools::read_assignments(&source)?;
    let original = records(&bytes)?;
    let usage = usage::trace(&bytes);
    assert_eq!(usage.limitations, Vec::<String>::new());

    let banks: BTreeMap<_, _> =
        pools.samples().filter(|(id, _)| *id < 1024).collect();
    let used: Vec<_> = banks
        .iter()
        .filter(|(id, _)| usage.by_slot.contains_key(id))
        .collect();
    let (&a, a_path) = used[0];
    let (&b, b_path) = used[1];
    let (&c, c_path) = used[2];
    let mut free = (1..1024).filter(|id| {
        !banks.contains_key(id) && !usage.by_slot.contains_key(id)
    });
    let (d, added) = (free.next().unwrap(), free.next().unwrap());
    let (&cleared, cleared_path) = banks
        .iter()
        .find(|(id, path)| {
            !usage.by_slot.contains_key(id)
                && pools.samples().any(|(other, name)| {
                    other >= 1024
                        && name == **path
                        && usage.by_slot.contains_key(&other)
                })
        })
        .unwrap();

    let mut edits = ChangeSet::default();
    edits.assign(Kind::Sample, a, Some(a_path), Some(b_path))?;
    edits.assign(Kind::Sample, b, Some(b_path), Some(a_path))?;
    edits.assign(Kind::Sample, c, Some(c_path), None)?;
    edits.assign(Kind::Sample, d, None, Some(c_path))?;
    edits.assign(Kind::Sample, cleared, Some(cleared_path), None)?;
    edits.assign(Kind::Sample, added, None, Some(a_path))?;
    for (from, to) in [(a, b), (b, a), (c, d), (d, c)] {
        edits.move_references(Kind::Sample, from, to)?;
    }
    let staged = stage(root, name, &edits)?;
    let updated = pools::read_assignments(staged.path())?.1;
    let changed = records(&updated)?;
    assert_eq!(changed.len(), original.len());
    let mut kinds = BTreeMap::<String, usize>::new();
    for (key, value) in &changed {
        if original.get(key) != Some(value) {
            let kind = String::from_utf8_lossy(key)
                .replace(|character: char| character.is_ascii_digit(), "");
            *kinds.entry(kind).or_default() += 1;
        }
    }
    println!("{name}: slot edits changed {kinds:?}");
    println!("{}", history::entry(name, "backup", &bytes, &edits)?);

    let mut scratch = Records::from_iter(changed);
    let mut undo = ChangeSet::default();
    undo.assign(Kind::Sample, a, Some(b_path), Some(a_path))?;
    undo.assign(Kind::Sample, b, Some(a_path), Some(b_path))?;
    undo.assign(Kind::Sample, c, None, Some(c_path))?;
    undo.assign(Kind::Sample, d, Some(c_path), None)?;
    undo.assign(Kind::Sample, cleared, None, Some(cleared_path))?;
    undo.assign(Kind::Sample, added, Some(a_path), None)?;
    for (from, to) in [(a, b), (b, a), (c, d), (d, c)] {
        undo.move_references(Kind::Sample, from, to)?;
    }
    undo.apply(root, &mut scratch, &usage::trace(&updated))?;
    assert!(scratch == original);

    let mut used_clear = ChangeSet::default();
    used_clear.assign(Kind::Sample, a, Some(a_path), None)?;
    let error = stage(root, name, &used_clear).err().unwrap();
    assert!(error.to_string().contains("can't be cleared"), "{error}");
    assert_eq!(pools::read_assignments(&source)?.1, bytes);
    Ok(())
}

/// Make the same kinds of edits to wavetables, then undo them.
fn verify_wavetable_edits(root: &Path, name: &str) -> Result<()> {
    let source = root.join("User/Projects").join(name);
    let (pools, bytes) = pools::read_assignments(&source)?;
    let original = records(&bytes)?;
    let usage = usage::trace(&bytes);
    let waves = &pools.wavetables;
    let mut used = waves
        .iter()
        .filter(|(id, _)| usage.wavetables.contains_key(id));
    let (&a, a_path) = used.next().unwrap();
    let (&b, b_path) = used.next().unwrap();
    let (&c, c_path) = used.next().unwrap();
    let (&cleared, cleared_path) = waves
        .iter()
        .find(|(id, _)| !usage.wavetables.contains_key(id))
        .unwrap();
    let mut free = (1..128).filter(|id| {
        !waves.contains_key(id) && !usage.wavetables.contains_key(id)
    });
    let (d, added) = (free.next().unwrap(), free.next().unwrap());
    let assignments = [
        (a, Some(a_path), Some(b_path)),
        (b, Some(b_path), Some(a_path)),
        (c, Some(c_path), None),
        (d, None, Some(c_path)),
        (cleared, Some(cleared_path), None),
        (added, None, Some(a_path)),
    ];

    let mut edits = ChangeSet::default();
    let mut undo = ChangeSet::default();
    for (id, before, after) in assignments {
        let before = before.map(String::as_str);
        let after = after.map(String::as_str);
        edits.assign(Kind::Wavetable, id, before, after)?;
        undo.assign(Kind::Wavetable, id, after, before)?;
    }
    for (from, to) in [(a, b), (b, a), (c, d), (d, c)] {
        edits.move_references(Kind::Wavetable, from, to)?;
        undo.move_references(Kind::Wavetable, from, to)?;
    }

    let staged = stage(root, name, &edits)?;
    let updated = pools::read_assignments(staged.path())?.1;
    let mut changed = records(&updated)?;
    let count = changed
        .iter()
        .filter(|(key, value)| original.get(*key) != Some(*value))
        .count();
    println!("{name}: wavetable edits changed {count} records");
    undo.apply(root, &mut changed, &usage::trace(&updated))?;
    assert!(changed == original);
    assert_eq!(pools::read_assignments(&source)?.1, bytes);
    Ok(())
}

fn fixture() -> Result<Scratch> {
    fixture_with(&[])
}

fn fixture_with(rows: &[(Vec<u8>, Vec<u8>)]) -> Result<Scratch> {
    let root = Scratch::new_in(&std::env::temp_dir())?;
    let project = root.0.join("User/Projects/Test");
    fs::create_dir_all(&project)?;
    let mut table = BlockBasedOptions::default();
    table.set_format_version(5);
    let mut options = Options::default();
    options.set_block_based_table_factory(&table);
    options.create_if_missing(true);
    let db = DB::open(&options, project)?;
    db.put(b"/project/tag", b"ProjectV19")?;
    db.put(SLOT, packed_path("User/old.wav"))?;
    db.put(b"/project/data/unknown", [0, 255, 2, 0])?;
    for (key, value) in rows {
        db.put(key, value)?;
    }
    db.flush()?;
    Ok(root)
}

#[test]
fn round_trip_preserves_unknown_values_and_discards_stage() -> Result<()> {
    let root = fixture()?;
    let result = stage(&root.0, "Test", &ChangeSet::default())?;
    let path = result.path().to_owned();
    assert_eq!(result.records(), 3);
    assert!(path.is_dir());
    drop(result);
    assert!(!path.exists());
    Ok(())
}

#[test]
fn rejects_stale_or_missing_replacements() -> Result<()> {
    let root = fixture()?;
    let mut stale = ChangeSet::default();
    stale.assign(
        Kind::Sample,
        550,
        Some("User/stale.wav"),
        Some("User/new.wav"),
    )?;
    let error = stage(&root.0, "Test", &stale).err().unwrap();
    assert!(error.to_string().contains("changed since"), "{error}");

    let mut missing = ChangeSet::default();
    missing.assign(
        Kind::Sample,
        550,
        Some("User/old.wav"),
        Some("User/new.wav"),
    )?;
    let error = stage(&root.0, "Test", &missing).err().unwrap();
    assert!(error.to_string().contains("Audio file missing"), "{error}");
    Ok(())
}

#[test]
fn detects_unplanned_change_to_unknown_data() -> Result<()> {
    let root = fixture()?;
    let project = root.0.join("User/Projects/Test");
    let expected = records(&pools::read_assignments(&project)?.1)?;
    let db = DB::open_default(&project)?;
    db.put(b"/project/data/unknown", [0, 255, 2, 1])?;
    drop(db);
    assert!(verify(&project, &expected).is_err());
    Ok(())
}

#[test]
fn staged_replacement_round_trips_a_multibyte_path_length() -> Result<()> {
    let root = fixture()?;
    let replacement = format!("User/{}.wav", "é".repeat(65));
    let file = root.0.join(&replacement);
    let wav = b"RIFF0000WAVE";
    fs::write(&file, wav)?;
    let mut changes = ChangeSet::default();
    changes.assign(
        Kind::Sample,
        550,
        Some("User/old.wav"),
        Some(&replacement),
    )?;
    let verified = stage(&root.0, "Test", &changes)?;
    let (edited, _) = pools::read_assignments(verified.path())?;
    assert_eq!(edited.samples().next(), Some((550, replacement.as_str())));
    assert_eq!(fs::read(file)?, wav);
    Ok(())
}

#[test]
fn rejects_unknown_engine_before_opening_a_writable_database() -> Result<()> {
    let root = fixture()?;
    let project = root.0.join("User/Projects/Test");
    fs::write(project.join("OPTIONS-999999"), "rocksdb_version=9.8.4")?;
    let error = stage(&root.0, "Test", &ChangeSet::default()).err().unwrap();
    assert!(error.to_string().contains("10.4.2"), "{error}");
    Ok(())
}

#[test]
fn rejects_pending_writes_and_non_project_paths() -> Result<()> {
    let root = fixture()?;
    let changes = ChangeSet::default();
    assert!(stage(&root.0, "../../.system/active_project", &changes).is_err());
    fs::write(root.0.join("User/Projects/Test/123456.log"), b"pending")?;
    let error = stage(&root.0, "Test", &changes).err().unwrap();
    assert!(error.to_string().contains("pending"), "{error}");
    Ok(())
}

#[test]
fn ignores_the_metadata_files_macos_adds_on_sd_cards() -> Result<()> {
    let root = fixture()?;
    let project = root.0.join("User/Projects/Test");
    fs::write(project.join("._000008.log"), b"metadata")?;
    fs::write(project.join("._000009.sst"), b"metadata")?;

    let (pools, _) = pools::read_assignments(&project)?;

    assert_eq!(pools.samples().next(), Some((550, "User/old.wav")));
    Ok(())
}

#[test]
fn save_replaces_the_project_and_keeps_a_recoverable_backup() -> Result<()> {
    let root = fixture()?;
    let project = root.0.join("User/Projects/Test");
    let original = pools::read_assignments(&project)?.1;
    let wav = b"RIFF0000WAVE";
    let replacement = root.0.join("User/new.wav");
    fs::write(&replacement, wav)?;
    let mut changes = ChangeSet::default();
    changes.assign(
        Kind::Sample,
        550,
        Some("User/old.wav"),
        Some("User/new.wav"),
    )?;

    let data = root.0.join("Data");
    let data = data.as_path();
    let backups = data.join("Backups");
    fs::write(project.join("notes.txt"), b"kept")?;
    let backup = save(&root.0, "Test", &original, &changes, data)?;
    assert!(backup.starts_with(&backups));
    assert_eq!(fs::read(backup.join("notes.txt"))?, b"kept");
    let (updated, _) = pools::read_assignments(&project)?;
    assert_eq!(updated.samples().next(), Some((550, "User/new.wav")));
    assert_eq!(pools::read_assignments(&backup)?.1, original);
    assert_eq!(fs::read(replacement)?, wav);
    assert!(save(&root.0, "Test", &original, &changes, data).is_err());
    // Nothing is left beside the project, and the failed save adds no backup.
    assert_eq!(fs::read_dir(project.parent().unwrap())?.count(), 1);
    assert_eq!(fs::read_dir(backup.parent().unwrap())?.count(), 1);
    assert_eq!(fs::read_dir(data.join("Staging"))?.count(), 0);
    assert_eq!(fs::read(project.join("notes.txt"))?, b"kept");

    let first = fs::read_to_string(project.join(history::FILE_NAME))?;
    let entry: serde_json::Value = serde_json::from_str(&first)?;
    assert_eq!(entry["project"], "Test");
    assert_eq!(
        entry["backup"],
        crate::card::portable_path(backup.strip_prefix(&backups)?)
    );
    assert_eq!(entry["changes"][0]["slot"], "E38");
    assert_eq!(entry["changes"][0]["before"], "User/old.wav");
    assert_eq!(entry["changes"][0]["after"], "User/new.wav");
    assert!(!backup.join(history::FILE_NAME).exists());

    // A second save keeps the first line and adds its own.
    fs::write(root.0.join("User/old.wav"), wav)?;
    let current = pools::read_assignments(&project)?.1;
    let mut undo = ChangeSet::default();
    undo.assign(
        Kind::Sample,
        550,
        Some("User/new.wav"),
        Some("User/old.wav"),
    )?;
    let second = save(&root.0, "Test", &current, &undo, data)?;
    assert_ne!(second, backup);
    let both = fs::read_to_string(project.join(history::FILE_NAME))?;
    assert!(both.starts_with(&first));
    assert_eq!(both.lines().count(), 2);
    assert!(can_edit(
        &root.0,
        Path::new("User/Projects/Test"),
        &pools::read_assignments(&project)?.1
    ));
    Ok(())
}

/// Stop a save at each step, as a crash would, and open the project there.
#[test]
fn an_interrupted_save_leaves_a_complete_project() -> Result<()> {
    let root = fixture()?;
    let project = root.0.join("User/Projects/Test");
    let before = records(&pools::read_assignments(&project)?.1)?;
    fs::write(root.0.join("User/new.wav"), b"RIFF0000WAVE")?;
    let mut changes = ChangeSet::default();
    changes.assign(
        Kind::Sample,
        550,
        Some("User/old.wav"),
        Some("User/new.wav"),
    )?;
    let staged = stage(&root.0, "Test", &changes)?;
    let after = records(&pools::read_assignments(staged.path())?.1)?;
    assert!(before != after);

    let mut added = publish::AddedFiles::default();
    publish::add_files(staged.path(), &project, &mut added)?;
    verify(&project, &before)?;

    publish::switch_current(staged.path(), &project, &mut added)?;
    verify(&project, &after)?;

    publish::remove_replaced_files(staged.path(), &project)?;
    verify(&project, &after)?;
    assert!(records(&pools::read_assignments(&project)?.1)? == after);
    Ok(())
}

#[test]
fn a_failed_save_removes_the_files_it_added() -> Result<()> {
    let root = fixture()?;
    let project = root.0.join("User/Projects/Test");
    let table = pools::read_assignments(&project)?.1;
    let mut before = staging::database_files(&project)?;
    let staged = stage(&root.0, "Test", &ChangeSet::default())?;
    fs::remove_file(staged.path().join("CURRENT"))?;

    assert!(publish::replace_database(staged.path(), &project).is_err());
    let mut after = staging::database_files(&project)?;
    before.sort();
    after.sort();
    assert_eq!(after, before);
    assert!(pools::read_assignments(&project)?.1 == table);
    Ok(())
}

const PARAMETER: &[u8] =
    b"/project/data/kits/0000000000/data/presets/0000000104/data/parameters\
      /0000000007";
const LOCK: &[u8] =
    b"/project/data/sequences/0000000000/data/group_modifiers/0000000000";
const MAPPING: &[u8] = b"/project/data/sample_mappings/0000000024";

/// Track 1 of A01 plays E38 and locks one step to A2. Track 2 plays E39's
/// file through Subtracks and an internal ID.
fn used_fixture() -> Result<Scratch> {
    let lock = [
        &[
            2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 104, 1, 7, 0, 0,
        ][..],
        &2_f32.to_le_bytes(),
    ]
    .concat();
    let mapping = [
        &[
            2, 1, 60, 0, 0, 0x70, 0x42, 1, 255, 1, 0, 0, 0, 0, 0, 0xe1, 0x3d,
        ][..],
        &[0, 0, 0, 1, 0, 0, 0],
    ]
    .concat();
    let track = b"/project/data/patterns/0000000000/data/tracks/0000000000";
    let subtracks = "/project/data/kits/0000000000/data/presets/0000000204\
                     /data/parameters";
    let float = |value: f32| value.to_le_bytes().to_vec();
    let root = fixture_with(&[
        (PARAMETER.into(), float(550.0)),
        (LOCK.into(), lock),
        (track.into(), vec![2, 0]),
        (format!("{subtracks}/0000000000").into(), float(2.0)),
        (format!("{subtracks}/0000000168").into(), float(24.0)),
        (MAPPING.into(), mapping),
        (slot_key(Kind::Sample, 551), packed_path("User/sub.wav")),
        (slot_key(Kind::Sample, 7905), packed_path("User/sub.wav")),
    ])?;
    for name in ["old", "sub", "new"] {
        fs::write(root.0.join(format!("User/{name}.wav")), b"RIFF0000WAVE")?;
    }
    Ok(root)
}

fn staged(root: &Scratch, changes: &ChangeSet) -> Result<Records> {
    let project = stage(&root.0, "Test", changes)?;
    records(&pools::read_assignments(project.path())?.1)
}

#[test]
fn clearing_a_slot_keeps_references_and_internal_samples() -> Result<()> {
    let root = used_fixture()?;
    let before = staged(&root, &ChangeSet::default())?;
    let mut clear = ChangeSet::default();
    clear.assign(Kind::Sample, 551, Some("User/sub.wav"), None)?;
    let after = staged(&root, &clear)?;

    let mut expected = before.clone();
    expected.remove(&slot_key(Kind::Sample, 551));
    assert!(after == expected);
    assert_eq!(
        after[&slot_key(Kind::Sample, 7905)],
        packed_path("User/sub.wav")
    );
    assert_eq!(after[MAPPING], before[MAPPING]);

    let mut used = ChangeSet::default();
    used.assign(Kind::Sample, 550, Some("User/old.wav"), None)?;
    let error = staged(&root, &used).err().unwrap();
    assert!(error.to_string().contains("can't be cleared"), "{error}");
    Ok(())
}

#[test]
fn adding_a_sample_fills_only_an_empty_slot() -> Result<()> {
    let root = used_fixture()?;
    let mut expected = staged(&root, &ChangeSet::default())?;
    let mut add = ChangeSet::default();
    add.assign(Kind::Sample, 2, None, Some("User/new.wav"))?;
    expected.insert(slot_key(Kind::Sample, 2), packed_path("User/new.wav"));
    assert!(staged(&root, &add)? == expected);

    let mut occupied = ChangeSet::default();
    occupied.assign(Kind::Sample, 550, None, Some("User/new.wav"))?;
    let error = staged(&root, &occupied).err().unwrap();
    assert!(error.to_string().contains("changed since"), "{error}");
    assert!(
        ChangeSet::default()
            .assign(Kind::Sample, 0, None, Some("a"))
            .is_err()
    );
    assert!(
        ChangeSet::default()
            .assign(Kind::Sample, 7905, Some("a"), None)
            .is_err()
    );
    Ok(())
}

#[test]
fn moving_a_slot_takes_presets_and_locks_along() -> Result<()> {
    let root = used_fixture()?;
    // A missing file can move with its slot.
    fs::remove_file(root.0.join("User/old.wav"))?;
    let mut expected = staged(&root, &ChangeSet::default())?;
    let mut edits = ChangeSet::default();
    edits.assign(Kind::Sample, 550, Some("User/old.wav"), None)?;
    edits.assign(Kind::Sample, 2, None, Some("User/old.wav"))?;
    edits.move_references(Kind::Sample, 550, 2)?;
    edits.move_references(Kind::Sample, 2, 550)?;

    expected.remove(SLOT);
    expected.insert(slot_key(Kind::Sample, 2), packed_path("User/old.wav"));
    expected.insert(PARAMETER.into(), 2_f32.to_le_bytes().into());
    let lock = expected.get_mut(LOCK).unwrap();
    let value = lock.len() - 4;
    lock[value..].copy_from_slice(&550_f32.to_le_bytes());
    assert!(staged(&root, &edits)? == expected);

    let bytes = pools::read_assignments(&root.0.join("User/Projects/Test"))?.1;
    let entry: serde_json::Value =
        serde_json::from_str(&history::entry("Test", "b", &bytes, &edits)?)?;
    assert_eq!(entry["changes"][0]["after"], "User/old.wav");
    assert_eq!(entry["changes"][0]["before"], serde_json::Value::Null);
    assert_eq!(entry["moves"][1]["from"], "E38");
    assert_eq!(entry["moves"][1]["to"], "A2");
    assert_eq!(entry["moves"][1]["patterns"][0]["pattern"], "A01");
    Ok(())
}

#[test]
fn rejects_moves_that_would_merge_slots() -> Result<()> {
    let root = used_fixture()?;
    let mut merge = ChangeSet::default();
    merge.move_references(Kind::Sample, 550, 2)?;
    let error = staged(&root, &merge).err().unwrap();
    assert!(error.to_string().contains("trade places"), "{error}");
    Ok(())
}

/// Track 3 plays wavetables 1 and 2 on its two oscillators, and locks the
/// first oscillator to empty slot 3 on one step. Slot 4 is unused.
fn wavetable_fixture() -> Result<Scratch> {
    let lock = [
        &[2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1][..],
        // Node 304 and parameter 940.
        &[0xb0, 2, 1, 0xac, 7, 0, 0],
        &3_f32.to_le_bytes(),
    ]
    .concat();
    let track = b"/project/data/patterns/0000000000/data/tracks/0000000002";
    let float = |value: f32| value.to_le_bytes().to_vec();
    let root = fixture_with(&[
        (oscillator(0), float(5.0)),
        (oscillator(940), float(1.0)),
        (oscillator(941), float(2.0)),
        // A sample slot with the same number must not follow.
        (PARAMETER.into(), float(1.0)),
        (LOCK.into(), lock),
        (track.into(), vec![2, 0]),
        (slot_key(Kind::Wavetable, 1), "User/one.wav".into()),
        (slot_key(Kind::Wavetable, 2), "User/two.wav".into()),
        (slot_key(Kind::Wavetable, 4), "User/four.wav".into()),
    ])?;
    for name in ["one", "two", "four", "new"] {
        fs::write(root.0.join(format!("User/{name}.wav")), b"RIFF0000WAVE")?;
    }
    Ok(root)
}

fn oscillator(param: u16) -> Vec<u8> {
    format!(
        "/project/data/kits/0000000000/data/presets/0000000304/data\
         /parameters/{param:010}"
    )
    .into()
}

#[test]
fn moving_wavetables_takes_oscillators_and_locks_along() -> Result<()> {
    let root = wavetable_fixture()?;
    let mut expected = staged(&root, &ChangeSet::default())?;
    let one = Some("User/one.wav");
    let two = Some("User/two.wav");
    let mut edits = ChangeSet::default();
    // Slot 1 goes to 3, slot 3 goes to 2, and slot 2 goes to 1.
    edits.assign(Kind::Wavetable, 1, one, two)?;
    edits.assign(Kind::Wavetable, 2, two, None)?;
    edits.assign(Kind::Wavetable, 3, None, one)?;
    for (from, to) in [(1, 3), (3, 2), (2, 1)] {
        edits.move_references(Kind::Wavetable, from, to)?;
    }

    expected.insert(slot_key(Kind::Wavetable, 1), "User/two.wav".into());
    expected.remove(&slot_key(Kind::Wavetable, 2));
    expected.insert(slot_key(Kind::Wavetable, 3), "User/one.wav".into());
    expected.insert(oscillator(940), 3_f32.to_le_bytes().into());
    expected.insert(oscillator(941), 1_f32.to_le_bytes().into());
    let lock = expected.get_mut(LOCK).unwrap();
    let value = lock.len() - 4;
    lock[value..].copy_from_slice(&2_f32.to_le_bytes());
    assert!(staged(&root, &edits)? == expected);

    let bytes = pools::read_assignments(&root.0.join("User/Projects/Test"))?.1;
    let entry: serde_json::Value =
        serde_json::from_str(&history::entry("Test", "b", &bytes, &edits)?)?;
    assert_eq!(entry["changes"][0]["kind"], "wavetable");
    assert_eq!(entry["changes"][0]["slot"], "WT 1");
    let track = &entry["moves"][0]["patterns"][0]["tracks"][0];
    assert_eq!(
        (&track["track"], &track["oscillator"]),
        (&"T3".into(), &1.into())
    );
    Ok(())
}

#[test]
fn adds_and_clears_only_wavetables_that_are_free() -> Result<()> {
    let root = wavetable_fixture()?;
    let mut expected = staged(&root, &ChangeSet::default())?;
    let mut edits = ChangeSet::default();
    edits.assign(Kind::Wavetable, 4, Some("User/four.wav"), None)?;
    edits.assign(Kind::Wavetable, 127, None, Some("User/new.wav"))?;
    expected.remove(&slot_key(Kind::Wavetable, 4));
    expected.insert(slot_key(Kind::Wavetable, 127), "User/new.wav".into());
    assert!(staged(&root, &edits)? == expected);

    let mut used = ChangeSet::default();
    used.assign(Kind::Wavetable, 2, Some("User/two.wav"), None)?;
    let error = staged(&root, &used).err().unwrap();
    assert!(error.to_string().contains("WT 2 is used"), "{error}");
    for id in [0, 128] {
        let add = used.assign(Kind::Wavetable, id, None, Some("a"));
        assert!(add.is_err());
    }
    Ok(())
}

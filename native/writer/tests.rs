use std::fs;

use rocksdb::BlockBasedOptions;

use super::*;

const SLOT: &[u8] = b"/project/data/samples/0000000550";

#[test]
#[ignore = "requires the local 2026.12b card copy"]
fn verify_backup() -> Result<()> {
    let root = std::env::var("TONVERK_CARD")?;
    let root = Path::new(&root);

    for name in ["26L", "26Lb"] {
        let source = root.join("User/Projects").join(name);
        let (pool, bytes) = pool::read_assignments(&source)?;
        let original = records(&bytes)?;
        let unchanged = stage(root, name, &ChangeSet::default())?;
        assert_eq!(unchanged.records(), original.len());
        assert_eq!(
            records(&pool::read_assignments(unchanged.path())?.1)?,
            original
        );
        println!("{name}: {} identical records", unchanged.records());

        let before = pool.samples().find(|(id, _)| *id == 550).unwrap().1;
        let replacement = pool.samples().find(|(id, _)| *id == 551).unwrap().1;
        assert_ne!(before, replacement);
        let mut edits = ChangeSet::default();
        edits.replace_sample(550, before, replacement)?;
        let edited = stage(root, name, &edits)?;
        let updated = records(&pool::read_assignments(edited.path())?.1)?;
        assert_eq!(updated.len(), original.len());
        assert_eq!(updated[SLOT], packed_path(replacement));
        assert_eq!(
            original
                .iter()
                .filter(|(k, v)| updated.get(*k) != Some(*v))
                .count(),
            1
        );
        assert_eq!(pool::read_assignments(&source)?.1, bytes);
        println!("{name}: only E38 changed; source intact");
        println!("{}", history::entry(name, "backup", &bytes, &edits)?);
    }
    Ok(())
}

fn fixture() -> Result<Scratch> {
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
    stale.replace_sample(550, "User/stale.wav", "User/new.wav")?;
    let error = stage(&root.0, "Test", &stale).err().unwrap();
    assert!(error.to_string().contains("changed since"), "{error}");

    let mut missing = ChangeSet::default();
    missing.replace_sample(550, "User/old.wav", "User/new.wav")?;
    let error = stage(&root.0, "Test", &missing).err().unwrap();
    assert!(error.to_string().contains("Audio file missing"), "{error}");
    Ok(())
}

#[test]
fn detects_unplanned_change_to_unknown_data() -> Result<()> {
    let root = fixture()?;
    let project = root.0.join("User/Projects/Test");
    let expected = records(&pool::read_assignments(&project)?.1)?;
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
    changes.replace_sample(550, "User/old.wav", &replacement)?;
    let verified = stage(&root.0, "Test", &changes)?;
    let (edited, _) = pool::read_assignments(verified.path())?;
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
fn save_exchanges_the_project_and_keeps_a_recoverable_backup() -> Result<()> {
    let root = fixture()?;
    let project = root.0.join("User/Projects/Test");
    let original = pool::read_assignments(&project)?.1;
    let wav = b"RIFF0000WAVE";
    let replacement = root.0.join("User/new.wav");
    fs::write(&replacement, wav)?;
    let mut changes = ChangeSet::default();
    changes.replace_sample(550, "User/old.wav", "User/new.wav")?;

    let backup = save(&root.0, "Test", &original, &changes)?;
    let (updated, _) = pool::read_assignments(&project)?;
    assert_eq!(updated.samples().next(), Some((550, "User/new.wav")));
    assert_eq!(pool::read_assignments(&backup)?.1, original);
    assert_eq!(fs::read(replacement)?, wav);
    assert!(save(&root.0, "Test", &original, &changes).is_err());
    assert_eq!(fs::read_dir(project.parent().unwrap())?.count(), 2);

    let first = fs::read_to_string(project.join(history::FILE_NAME))?;
    let entry: serde_json::Value = serde_json::from_str(&first)?;
    assert_eq!(entry["project"], "Test");
    assert_eq!(
        entry["backup"],
        backup.file_name().unwrap().to_str().unwrap()
    );
    assert_eq!(entry["changes"][0]["slot"], "E38");
    assert_eq!(entry["changes"][0]["before"], "User/old.wav");
    assert_eq!(entry["changes"][0]["after"], "User/new.wav");
    assert!(!backup.join(history::FILE_NAME).exists());

    // A second save keeps the first line and adds its own.
    fs::write(root.0.join("User/old.wav"), wav)?;
    let current = pool::read_assignments(&project)?.1;
    let mut undo = ChangeSet::default();
    undo.replace_sample(550, "User/new.wav", "User/old.wav")?;
    save(&root.0, "Test", &current, &undo)?;
    let both = fs::read_to_string(project.join(history::FILE_NAME))?;
    assert!(both.starts_with(&first));
    assert_eq!(both.lines().count(), 2);
    assert!(can_edit(
        &root.0,
        Path::new("User/Projects/Test"),
        &pool::read_assignments(&project)?.1
    ));
    Ok(())
}

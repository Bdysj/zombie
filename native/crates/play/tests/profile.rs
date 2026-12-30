//! In its own process: production startup installs the immutable profile exactly once.
use play::{
    Session, configure_garden, save_stem,
    sim::{Kind, Side, tactics::Config},
};
use std::fs;

#[test]
fn published_data_controls_new_sessions_and_does_not_hot_swap() {
    let folder = std::env::temp_dir().join(format!(
        "night-rules-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    fs::create_dir(&folder).unwrap();
    let path = folder.join("garden.json");
    fs::write(&path, b"{broken}").unwrap();
    assert!(configure_garden(&folder).is_err());
    let mut cfg = Config::factory();
    cfg.units
        .iter_mut()
        .find(|r| r.kind == Kind::Pea.id())
        .unwrap()
        .atk = 88;
    cfg.bonds[0].name = "前排花圃".into();
    cfg.statuses[2].duration = 84;
    fs::write(&path, serde_json::to_vec(&cfg).unwrap()).unwrap();
    configure_garden(&folder).unwrap();
    let first = Session::new(271, Side::Plants, false, &mut Vec::new());
    assert!(save_stem().starts_with("match-workshop-"));
    assert_eq!(first.rules.unit(Kind::Pea).atk, 88);
    assert_eq!(first.rules.tactics, cfg);
    let bytes = first.save();
    fs::write(&path, serde_json::to_vec(&Config::factory()).unwrap()).unwrap();
    assert!(configure_garden(&folder).is_err());
    let mut second = Session::new(431, Side::Zombies, false, &mut Vec::new());
    assert!(second.restore(&bytes));
    assert_eq!(second.rules, first.rules);
    assert_eq!(second.game.hash(), first.game.hash());
    fs::remove_file(path).unwrap();
    fs::remove_dir(folder).unwrap();
}

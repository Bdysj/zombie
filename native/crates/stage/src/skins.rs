//! Local-only cosmetics. No definition here is part of a unit, a rule or a network order.
//! The catalogue cannot supply paths: a model must be the character itself or its exact alternate rig.
use bevy::prelude::*;
use serde::Deserialize;
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::{Path, PathBuf},
};

pub const ALTERNATES: [(&str, &str); 10] = [
    ("pea", "ember-pea"),
    ("nut", "jade-wall"),
    ("classic-sunflower", "tide-bloom"),
    ("classic-melon-pult", "comet-gourd"),
    ("frost", "moon-bell"),
    ("normal", "ash-walker"),
    ("classic-buckethead", "copper-guard"),
    ("classic-digger-zombie", "rift-miner"),
    ("charger", "thunder-ram"),
    ("classic-catapult-zombie", "dusk-hurler"),
];

#[derive(Default, Deserialize)]
#[serde(default)]
struct Colors {
    body: String,
    trim: String,
    gear: String,
    glow: String,
    fx: String,
}

#[derive(Deserialize)]
struct Item {
    id: String,
    kind: String,
    name: String,
    model: String,
    enabled: bool,
    #[serde(default)]
    colors: Colors,
    metallic: i16,
    roughness: i16,
    emission: u16,
    stars: [u16; 5],
}

#[derive(Deserialize)]
struct File {
    version: u32,
    items: Vec<Item>,
    #[serde(default)]
    defaults: BTreeMap<String, String>,
}

fn slug(id: &str) -> bool {
    (1..=48).contains(&id.len())
        && id
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
}

fn parse_color(src: &str) -> Result<Option<LinearRgba>, String> {
    if src.is_empty() {
        return Ok(None);
    }
    if src.len() == 7 && src.starts_with('#') && src[1..].bytes().all(|c| c.is_ascii_hexdigit()) {
        if let Ok(color) = Srgba::hex(src) {
            return Ok(Some(color.into()));
        }
    }
    Err("皮肤颜色应为空或 #RRGGBB 格式。".into())
}

pub struct Skin {
    pub id: String,
    pub name: String,
    pub model: String,
    pub colors: [Option<LinearRgba>; 5], // body, trim, gear, glow, fx
    shaders: [[f32; 4]; 5],
    stars: [f32; 5],
}

impl Skin {
    fn compile(item: Item) -> Result<Self, String> {
        let own = item.model == item.kind;
        if !slug(&item.id)
            || !slug(&item.kind)
            || item.name.trim().is_empty()
            || item.name.chars().count() > 32
            || item.name.chars().any(char::is_control)
            || item.name.contains(['<', '>'])
            || ALTERNATES.iter().any(|(_, alt)| *alt == item.kind)
            || !(own || ALTERNATES.contains(&(item.kind.as_str(), item.model.as_str())))
        {
            return Err("请检查皮肤名称、编号及所属角色；只能使用此角色的原型或专属外观。".into());
        }
        if !(-1..=100).contains(&item.metallic)
            || !(-1..=100).contains(&item.roughness)
            || item.emission > 200
            || item.stars.iter().any(|v| !(50..=200).contains(v))
        {
            return Err("材质与升星亮度超出允许范围。".into());
        }
        let c = item.colors;
        let colors = [
            parse_color(&c.body)?,
            parse_color(&c.trim)?,
            parse_color(&c.gear)?,
            parse_color(&c.glow)?,
            parse_color(&c.fx)?,
        ];
        let mut shaders = [[0.; 4]; 5];
        for (out, input) in shaders.iter_mut().zip(&colors) {
            if let Some(c) = input {
                *out = [c.red, c.green, c.blue, 1.0];
            }
        }
        shaders[4] = [
            item.metallic as f32 * 0.01,
            item.roughness as f32 * 0.01,
            item.emission as f32 * 0.01,
            1.0,
        ];
        Ok(Self {
            id: item.id,
            name: item.name,
            model: item.model,
            colors,
            shaders,
            stars: item.stars.map(|v| v as f32 * 0.01),
        })
    }

    fn intensity(&self, star: u8) -> f32 {
        self.stars[(star.clamp(1, 5) - 1) as usize]
    }
}

const FILE_LIMIT: u64 = 2 * 1024 * 1024;

#[derive(Default)]
struct Catalog {
    rows: BTreeMap<String, Vec<Skin>>,
    defaults: BTreeMap<String, String>,
}

impl Catalog {
    fn parse(text: &str) -> Result<Self, String> {
        if text.len() as u64 > FILE_LIMIT {
            return Err("皮肤清单不能超过 2 MiB。".into());
        }
        let file: File = serde_json::from_str(text.trim_start_matches('\u{feff}'))
            .map_err(|_| "无法读取皮肤清单，请检查文件格式。")?;
        if file.version != 1 {
            return Err("皮肤清单版本不兼容。".into());
        }
        let mut ids = BTreeSet::new();
        let mut out = Self {
            defaults: file.defaults,
            ..default()
        };
        for row in file.items.into_iter().filter(|i| i.enabled) {
            if !ids.insert(row.id.clone()) {
                return Err("已开放的皮肤编号重复。".into());
            }
            out.rows
                .entry(row.kind.clone())
                .or_default()
                .push(Skin::compile(row)?);
        }
        Ok(out)
    }

    fn get(&self, kind: &str, id: &str) -> Option<&Skin> {
        self.rows.get(kind)?.iter().find(|s| s.id == id)
    }
}

/// An empty preference means explicitly choosing the original appearance. Missing means follow publisher.
#[derive(Resource, Default)]
pub struct Wardrobe {
    live: Catalog,
    preview: Option<Catalog>,
    choices: BTreeMap<String, String>,
    store: Option<PathBuf>,
    pub warning: Option<String>,
}

impl Wardrobe {
    pub fn load(path: &Path) -> Self {
        let mut w = Self::default();
        match fs::metadata(path) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return w,
            Ok(m) if m.len() <= FILE_LIMIT => {
                match fs::read_to_string(path)
                    .map_err(|_| "无法读取已发布的皮肤。".to_string())
                    .and_then(|text| Catalog::parse(&text))
                {
                    Ok(catalog) => w.live = catalog,
                    Err(err) => w.warning = Some(err),
                }
            }
            _ => w.warning = Some("无法读取皮肤清单，暂用原始外观。".into()),
        }
        w
    }

    pub fn load_preferences(&mut self, path: PathBuf) {
        self.choices = fs::metadata(&path)
            .ok()
            .filter(|m| m.len() < 65536)
            .and_then(|_| fs::read(&path).ok())
            .and_then(|d| serde_json::from_slice(&d).ok())
            .unwrap_or_default();
        self.choices
            .retain(|k, id| id.is_empty() || self.live.get(k, id).is_some());
        self.store = Some(path);
    }

    pub fn preview(&mut self, json: &str) -> Result<(), String> {
        let c = Catalog::parse(json)?;
        self.preview = Some(c);
        Ok(())
    }
    pub fn clear_preview(&mut self) {
        self.preview = None;
    }

    pub fn choices(&self, kind: &str) -> &[Skin] {
        self.live
            .rows
            .get(kind)
            .map(Vec::as_slice)
            .unwrap_or_default()
    }
    pub fn choice(&self, kind: &str) -> Option<&str> {
        self.choices.get(kind).map(String::as_str)
    }
    pub fn choose(&mut self, kind: &str, id: Option<&str>) -> Result<(), String> {
        if !slug(kind) || id.is_some_and(|v| !v.is_empty() && self.live.get(kind, v).is_none()) {
            return Err("此皮肤未开放或不属于所选角色。".into());
        }
        if let Some(id) = id {
            self.choices.insert(kind.into(), id.into());
        } else {
            self.choices.remove(kind);
        }
        let Some(path) = &self.store else {
            return Ok(());
        };
        let save = || -> std::io::Result<()> {
            if let Some(dir) = path.parent() {
                fs::create_dir_all(dir)?;
            }
            let tmp = path.with_extension(format!("{}.tmp", std::process::id()));
            fs::write(&tmp, serde_json::to_vec(&self.choices)?)?;
            fs::rename(&tmp, path)
        };
        save().map_err(|_| "本局已切换，未能保存皮肤偏好。".into())
    }

    pub fn active(&self, kind: &str) -> Option<&Skin> {
        let c = self.preview.as_ref().unwrap_or(&self.live);
        if self.preview.is_none()
            && let Some(id) = self.choice(kind)
        {
            return c.get(kind, id);
        }
        c.get(kind, c.defaults.get(kind)?)
    }
    pub fn model<'a>(&'a self, kind: &'a str) -> &'a str {
        self.active(kind).map_or(kind, |skin| &skin.model)
    }
    pub fn fx(&self, kind: &str, star: u8) -> Option<LinearRgba> {
        let skin = self.active(kind)?;
        let c = skin.colors[4]?;
        let k = skin.intensity(star);
        Some(LinearRgba::rgb(c.red * k, c.green * k, c.blue * k))
    }
    pub(crate) fn palette(&self, kind: &str, star: u8) -> [[f32; 4]; 5] {
        let Some(skin) = self.active(kind) else {
            return [[0.; 4]; 5];
        };
        let mut out = skin.shaders;
        out[4][3] = skin.intensity(star);
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};
    fn fixture() -> Value {
        json!({ "version":1, "items":[{
            "kind":"pea", "model":"ember-pea", "name":"烬星射手", "enabled":true, "id":"hot-1",
            "stars":[100,105,110,120,135],"metallic":-1,"roughness":45,"emission":80,
            "colors":{"body":"#0080ff","gear":"#000000","fx":"#FF0000"}
        }], "defaults":{"pea":"hot-1"} })
    }
    #[test]
    fn alternate_appearances_are_model_bound_and_cannot_be_units() {
        for (kind, model) in ALTERNATES {
            let mut data = fixture();
            data["items"][0]["kind"] = json!(kind);
            data["items"][0]["model"] = json!(model);
            data["defaults"] = json!({ (kind):"hot-1" });
            let mut w = Wardrobe::default();
            w.preview(&data.to_string()).unwrap();
            assert_eq!(w.model(kind), model);
            data["items"][0]["kind"] = json!(model);
            assert!(w.preview(&data.to_string()).is_err());
        }
    }

    #[test]
    fn preview_is_atomic_and_isolated_from_player_selection() {
        let mut w = Wardrobe {
            live: Catalog::parse(&fixture().to_string()).unwrap(),
            ..default()
        };
        assert_eq!(w.model("pea"), "ember-pea");
        assert_eq!(w.model("nut"), "nut");
        assert!(w.choose("nut", Some("hot-1")).is_err());
        w.choose("pea", Some("")).unwrap();
        assert_eq!(w.model("pea"), "pea");
        w.preview(&fixture().to_string()).unwrap();
        assert_eq!(w.model("pea"), "ember-pea");
        let p = w.palette("pea", 5);
        assert_eq!(p[1], [0.; 4]);
        assert_eq!(p[2], [0., 0., 0., 1.]);
        assert!(p[4][0] < 0.);
        assert_eq!(w.fx("pea", 1).unwrap(), LinearRgba::rgb(1., 0., 0.));
        assert!((w.fx("pea", 5).unwrap().red - 1.35).abs() < 1e-5);
        assert_eq!(w.fx("pea", 9), w.fx("pea", 5));
        for (k, v) in [
            ("model", json!("../path")),
            ("model", json!("jade-wall")),
            ("kind", json!("../path")),
            ("colors", json!({"fx":"#FF0"})),
            ("emission", json!(201)),
            ("stars", json!([100, 105, 106, 103, 300])),
            ("name", json!("a".repeat(33))),
            ("id", json!("UPPER")),
        ] {
            let mut data = fixture();
            data["items"][0][k] = v;
            assert!(w.preview(&data.to_string()).is_err());
            assert_eq!(w.model("pea"), "ember-pea");
        }
        w.clear_preview();
        assert_eq!(w.model("pea"), "pea");
        assert_eq!(w.palette("pea", 5), [[0.; 4]; 5]);
        w.choose("pea", None).unwrap();
        assert_eq!(w.model("pea"), "ember-pea");
    }

    #[test]
    fn local_preferences_round_trip_and_closed_skins_cannot_be_revived() {
        let pref = std::env::temp_dir().join(format!(
            "garden-wardrobe-{}-{}.json",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        assert!(!pref.exists());
        let mut data = fixture();
        data["defaults"] = json!({});
        let catalog = |data: &Value| Wardrobe {
            live: Catalog::parse(&data.to_string()).unwrap(),
            ..default()
        };
        let mut w = catalog(&data);
        w.load_preferences(pref.clone());
        w.choose("pea", Some("hot-1")).unwrap();
        let mut w = catalog(&data);
        w.load_preferences(pref.clone());
        assert_eq!(w.model("pea"), "ember-pea");
        data["items"][0]["enabled"] = json!(false);
        let mut w = catalog(&data);
        w.load_preferences(pref.clone());
        assert!(w.choices("pea").is_empty());
        assert_eq!(w.model("pea"), "pea");
        assert!(w.choose("pea", Some("hot-1")).is_err());
        std::fs::remove_file(pref).unwrap();
    }
}

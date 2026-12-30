//! Offline skin masks. Keep the source GLBs, UVs, animation clips and texture blocks byte-identical.
//! Older rigs use named joints and materials; the workshop rigs have an explicit 4×4 atlas.
use serde_json::{Value, json};

type Mask = [u8; 4];
const BODY: Mask = [255, 0, 0, 0];
const TRIM: Mask = [0, 255, 0, 0];
const GEAR: Mask = [0, 0, 255, 0];
const GLOW: Mask = [0, 0, 0, 255];
const FIXED: Mask = [0; 4];

fn atlas(u: f32, v: f32) -> Mask {
    if v < 0.25 {
        BODY
    } else if v < 0.5 {
        TRIM
    } else if v < 0.75 {
        GEAR
    } else if u < 0.5 {
        GLOW
    } else {
        FIXED
    }
}

fn zone(joint: &str, material: &str, mesh: &str) -> Mask {
    let is = |groups: &[&str]| groups.iter().any(|prefix| joint.starts_with(prefix));
    if material == "eyes" || is(&["eye", "lid", "tongue", "brow", "teeth"]) {
        return FIXED;
    }
    if matches!(material, "tool" | "armor" | "metal" | "tarnished brass")
        || mesh.starts_with("weapon")
        || mesh.starts_with("armor")
    {
        return GEAR;
    }
    if is(&[
        "glove", "gun", "gate", "bell", "clap", "blade", "shield", "prism", "thunder", "weapon",
        "rack", "cart", "wheel", "drum", "grip", "coil", "pod", "muz", "paper", "dish", "lens",
        "trap", "coffin", "shell", "a1", "a2", "a3", "b1", "b2", "b3", "c1", "c2", "c3", "g1",
        "g2", "g3", "amel", "bmel", "cmel", "gmel", "fruit", "jar", "urn",
    ]) {
        return GEAR;
    }
    if matches!(material, "brocade" | "amber" | "honey")
        || is(&[
            "cloak", "arm.", "coat", "collar", "cape", "boot", "sleeve", "ear", "base", "frill",
            "leaf", "stalk", "stem", "cord", "cap", "arc", "fin", "vine", "cloak", "skirt", "hem",
            "spine", "chest", "uparm", "thigh", "belly", "shin", "toe", "cuff", "hood", "foot",
            "plume", "grass", "crown", "standard", "fall", "bloom", "fringe", "crest", "petal",
        ])
    {
        return TRIM;
    }
    if mesh.starts_with("star") || mesh.starts_with("rage") {
        return GEAR;
    }
    BODY
}

struct Attribute<'a> {
    data: &'a [u8],
    count: usize,
    stride: usize,
    width: usize,
}
impl<'a> Attribute<'a> {
    fn at(j: &Value, bin: &'a [u8], index: &Value, dim: usize) -> Result<Self, String> {
        let a = &j["accessors"][index.as_u64().ok_or("skin: missing attribute")? as usize];
        let v = &j["bufferViews"][a["bufferView"]
            .as_u64()
            .ok_or("skin: missing buffer view")? as usize];
        let offset = |o: &Value| o["byteOffset"].as_u64().unwrap_or_default() as usize;
        let start = offset(v)
            .checked_add(offset(a))
            .ok_or("skin: invalid offset")?;
        let count = a["count"].as_u64().ok_or("skin: missing count")? as usize;
        let width = match a["componentType"].as_u64() {
            Some(5121) => 1,
            Some(5123) => 2,
            Some(5126) => 4,
            _ => return Err("skin: unsupported vertex type".into()),
        };
        let stride = v["byteStride"].as_u64().map_or(width * dim, |v| v as usize);
        let data = bin.get(start..).ok_or("skin: bad attribute offset")?;
        if count == 0
            || stride < width * dim
            || data.len() < width * dim
            || count - 1 > (data.len() - width * dim) / stride
        {
            return Err("skin: truncated attribute".into());
        }
        Ok(Self {
            data,
            count,
            stride,
            width,
        })
    }
    fn scalar(&self, i: usize, n: usize) -> f32 {
        let start = i * self.stride + n * self.width;
        let s = &self.data[start..];
        match self.width {
            1 => s[0] as f32,
            2 => u16::from_le_bytes([s[0], s[1]]) as f32,
            _ => f32::from_le_bytes(s[..4].try_into().unwrap()),
        }
    }
}

fn masks(
    j: &Value,
    bin: &[u8],
    mesh: &Value,
    p: &Value,
    bones: &[String],
) -> Result<Vec<Mask>, String> {
    let m = p["material"].as_u64().map_or("", |i| {
        j["materials"][i as usize]["name"].as_str().unwrap_or("")
    });
    let a = &p["attributes"];
    if m == "garden-zones" {
        let uv = Attribute::at(j, bin, &a["TEXCOORD_0"], 2)?;
        let scale = match uv.width {
            1 => 255.,
            2 => 65535.,
            _ => 1.,
        };
        return Ok((0..uv.count)
            .map(|i| atlas(uv.scalar(i, 0) / scale, uv.scalar(i, 1) / scale))
            .collect());
    }
    let name = mesh["name"].as_str().unwrap_or_default();
    let joints = Attribute::at(j, bin, &a["JOINTS_0"], 4)?;
    let weights = Attribute::at(j, bin, &a["WEIGHTS_0"], 4)?;
    if weights.count != joints.count {
        return Err("skin: weight count differs from joint count".into());
    }
    let dye: Vec<_> = bones.iter().map(|b| zone(b, m, name)).collect();
    Ok((0..joints.count)
        .map(|i| {
            let mut best = 0;
            for k in 1..4 {
                if weights.scalar(i, k) > weights.scalar(i, best) {
                    best = k;
                }
            }
            dye.get(joints.scalar(i, best) as usize)
                .copied()
                .unwrap_or(BODY)
        })
        .collect())
}

pub(super) fn add(j: &mut Value, bin: &mut Vec<u8>) -> Result<(), String> {
    let Some(joints) = j["skins"][0]["joints"].as_array() else {
        return Ok(());
    };
    let bones: Vec<_> = joints
        .iter()
        .map(|i| {
            j["nodes"][i.as_u64().unwrap_or_default() as usize]["name"]
                .as_str()
                .unwrap_or_default()
                .to_ascii_lowercase()
        })
        .collect();
    for i in 0..j["meshes"].as_array().map_or(0, Vec::len) {
        for k in 0..j["meshes"][i]["primitives"].as_array().map_or(0, Vec::len) {
            let mesh = &j["meshes"][i];
            let p = &mesh["primitives"][k];
            if p["attributes"]["JOINTS_0"].is_null() || !p["attributes"]["COLOR_0"].is_null() {
                continue;
            }
            let mask = masks(j, bin, mesh, p, &bones)?;
            bin.resize(bin.len().next_multiple_of(4), 0);
            let views = j["bufferViews"]
                .as_array_mut()
                .ok_or("skin: missing buffer views")?;
            let view = views.len();
            views.push(json!({"buffer":0, "byteOffset": bin.len(), "byteLength": mask.len()*4, "target":34962}));
            let attrs = j["accessors"]
                .as_array_mut()
                .ok_or("skin: missing accessors")?;
            let attr = attrs.len();
            attrs.push(json!({"bufferView":view,"count":mask.len(),"componentType":5121,"normalized":true,"type":"VEC4"}));
            j["meshes"][i]["primitives"][k]["attributes"]["COLOR_0"] = json!(attr);
            bin.extend_from_slice(mask.as_flattened());
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn atlas_keeps_highlights_and_eyes_untouched() {
        for (y, expected) in [(0.11, BODY), (0.30, TRIM), (0.60, GEAR), (0.90, GLOW)] {
            assert_eq!(atlas(0.31, y), expected);
        }
        assert_eq!(atlas(0.76, 0.90), FIXED);
        assert_eq!(zone("eye.l", "tool", "star5"), FIXED);
        assert_eq!(zone("head", "eyes", "body"), FIXED);
        assert_eq!(zone("pod", "skin", "body"), GEAR);
    }

    #[test]
    fn every_character_has_a_valid_mask_without_perturbing_the_rig() {
        use std::path::Path;
        let out = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../art/out");
        if !out.is_dir() {
            return;
        }
        let mut count = 0;
        for (_, id, path) in crate::list(&out) {
            let src = std::fs::read(path).unwrap();
            let (mut j, data) = crate::split_glb(&src).unwrap();
            let mut bin = data.to_vec();
            let anim = j["animations"].clone();
            add(&mut j, &mut bin).unwrap_or_else(|e| panic!("{id}: {e}"));
            assert_eq!(anim, j["animations"]);
            assert!(bin.starts_with(data));
            let mut n = [0usize; 5];
            for mesh in j["meshes"].as_array().unwrap() {
                for p in mesh["primitives"].as_array().unwrap() {
                    let a = &p["attributes"];
                    let m = Attribute::at(&j, &bin, &a["COLOR_0"], 4).unwrap();
                    assert_eq!(
                        m.count,
                        Attribute::at(&j, &bin, &a["POSITION"], 3).unwrap().count
                    );
                    for q in m.data[..m.count * 4].chunks_exact(4) {
                        let k = [BODY, TRIM, GEAR, GLOW, FIXED]
                            .iter()
                            .position(|v| v == q)
                            .unwrap();
                        n[k] += 1;
                    }
                }
            }
            let before = bin.len();
            add(&mut j, &mut bin).unwrap();
            assert_eq!(before, bin.len());
            eprintln!("{id} body/trim/gear/glow/keep {n:?}");
            assert!(
                n[0] > 0 && n[1] > 0 && n[2] > 0,
                "{id} lacks mask regions: {n:?}"
            );
            if j["materials"][0]["name"] == "garden-zones" {
                assert!(n[3] > 0 && n[4] > 0, "{id}: incomplete glow/protected mask");
            }
            count += 1;
        }
        assert!(count > 0);
    }
}

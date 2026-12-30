//! Turns the artists' .glb (PNG textures) into the .glb the game loads: BC7 textures with full mip chains.
//! Without mip levels small characters shimmer and cost more GPU time, and Bevy does not build them for PNG.
use rayon::prelude::*;
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

/// Raise this when the output changes; cooked files live in a folder of this name.
pub const VERSION: &str = "v1";
mod zones;
const GLB: u32 = 0x4654_6C67;
const JSON: u32 = 0x4E4F_534A;
const BIN: u32 = 0x004E_4942;

#[derive(Clone, Copy, PartialEq)]
pub enum Kind { Color, Normal, Data }

fn u32_at(d: &[u8], at: usize) -> Result<usize, String> {
    d.get(at..at + 4).map(|b| u32::from_le_bytes(b.try_into().unwrap()) as usize).ok_or_else(|| "file is cut off".to_string())
}

pub fn split_glb(d: &[u8]) -> Result<(Value, &[u8]), String> {
    if u32_at(d, 0)? != GLB as usize { return Err("not a .glb file".into()); }
    let len = u32_at(d, 12)?;
    let json = serde_json::from_slice(d.get(20..20 + len).ok_or("file is cut off")?).map_err(|e| e.to_string())?;
    Ok((json, d.get(28 + len..).ok_or("file has no binary part")?))
}

fn mips(img: image::RgbaImage, kind: Kind) -> Vec<image::RgbaImage> {
    let lut: Vec<f32> = (0..256).map(|v| { let x = v as f32 / 255.0; if kind == Kind::Color { x.powf(2.2) } else { x } }).collect();
    let back = |v: f32| ((if kind == Kind::Color { v.max(0.0).powf(1.0 / 2.2) } else { v }).clamp(0.0, 1.0) * 255.0 + 0.5) as u8;
    let mut out = vec![img];
    while out.last().unwrap().width().min(out.last().unwrap().height()) > 4 {
        let p = out.last().unwrap();
        let next = image::RgbaImage::from_fn(p.width() / 2, p.height() / 2, |x, y| {
            let mut a = [0f32; 4];
            for (dx, dy) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
                let c = p.get_pixel(x * 2 + dx, y * 2 + dy).0;
                for i in 0..3 { a[i] += lut[c[i] as usize] / 4.0; }
                a[3] += c[3] as f32 / 4.0;
            }
            if kind == Kind::Normal {
                let n = [a[0] * 2.0 - 1.0, a[1] * 2.0 - 1.0, a[2] * 2.0 - 1.0];
                let l = (n[0] * n[0] + n[1] * n[1] + n[2] * n[2]).sqrt().max(1e-4);
                for i in 0..3 { a[i] = n[i] / l * 0.5 + 0.5; }
            }
            image::Rgba([back(a[0]), back(a[1]), back(a[2]), (a[3] + 0.5) as u8])
        });
        out.push(next);
    }
    out
}

/// Wraps BC7 levels (largest first) in a KTX2 container.
fn ktx2(levels: &[Vec<u8>], w: u32, h: u32, srgb: bool) -> Vec<u8> {
    let n = levels.len();
    let mut o = vec![0xAB, 0x4B, 0x54, 0x58, 0x20, 0x32, 0x30, 0xBB, 0x0D, 0x0A, 0x1A, 0x0A];
    let p32 = |o: &mut Vec<u8>, v: u32| o.extend(v.to_le_bytes());
    let p64 = |o: &mut Vec<u8>, v: usize| o.extend((v as u64).to_le_bytes());
    for v in [if srgb { 146 } else { 145 }, 1, w, h, 0, 0, 1, n as u32, 0] { p32(&mut o, v); }
    let (dfd_at, dfd) = (80 + 24 * n, 44usize);
    for v in [dfd_at as u32, dfd as u32, 0, 0] { p32(&mut o, v); }
    p64(&mut o, 0); p64(&mut o, 0);
    // the smallest level comes first in the file
    let mut at = (dfd_at + dfd).next_multiple_of(16);
    let mut off = vec![0; n];
    for i in (0..n).rev() { off[i] = at; at += levels[i].len(); }
    for i in 0..n { p64(&mut o, off[i]); p64(&mut o, levels[i].len()); p64(&mut o, levels[i].len()); }
    p32(&mut o, dfd as u32); p32(&mut o, 0); p32(&mut o, 2 | (40 << 16));
    o.extend([134u8, 1, if srgb { 2 } else { 1 }, 0, 3, 3, 0, 0, 16, 0, 0, 0, 0, 0, 0, 0]);
    p32(&mut o, 127 << 16); p32(&mut o, 0); p32(&mut o, 0); p32(&mut o, u32::MAX);
    o.resize(off[n - 1], 0);
    for l in levels.iter().rev() { o.extend(l); }
    o
}

fn compress(png: &[u8], kind: Kind, best: bool) -> Result<Vec<u8>, String> {
    let img = image::load_from_memory(png).map_err(|e| e.to_string())?.to_rgba8();
    let (w, h) = img.dimensions();
    if !w.is_power_of_two() || !h.is_power_of_two() || w < 4 || h < 4 { return Err(format!("texture is {w}x{h}; both sides must be a power of two")); }
    let set = if best { intel_tex_2::bc7::opaque_basic_settings() } else { intel_tex_2::bc7::opaque_ultra_fast_settings() };
    let levels: Vec<Vec<u8>> = mips(img, kind).par_iter().map(|m| intel_tex_2::bc7::compress_blocks(&set, &intel_tex_2::RgbaSurface { data: m.as_raw(), width: m.width(), height: m.height(), stride: m.width() * 4 })).collect();
    Ok(ktx2(&levels, w, h, kind == Kind::Color))
}

pub fn cook_glb(src: &[u8], best: bool) -> Result<Vec<u8>, String> {
    let (mut j, bin) = split_glb(src)?;
    let old = j.clone();
    let tex = |v: &Value| v["index"].as_u64().and_then(|i| old["textures"][i as usize]["source"].as_u64());
    let (mut color, mut normal) = (HashSet::new(), HashSet::new());
    for m in old["materials"].as_array().into_iter().flatten() {
        color.extend(tex(&m["pbrMetallicRoughness"]["baseColorTexture"]));
        color.extend(tex(&m["emissiveTexture"]));
        normal.extend(tex(&m["normalTexture"]));
    }
    let view = |i: usize| -> Result<&[u8], String> {
        let v = &old["bufferViews"][i];
        let at = v["byteOffset"].as_u64().unwrap_or(0) as usize;
        bin.get(at..at + v["byteLength"].as_u64().unwrap_or(0) as usize).ok_or_else(|| format!("buffer view {i} is outside the file"))
    };
    let images = old["images"].as_array().cloned().unwrap_or_default();
    let done: HashMap<usize, Vec<u8>> = images.par_iter().enumerate().map(|(i, im)| {
        let at = im["bufferView"].as_u64().ok_or_else(|| format!("image {i} is not stored inside the .glb"))? as usize;
        let kind = if color.contains(&(i as u64)) { Kind::Color } else if normal.contains(&(i as u64)) { Kind::Normal } else { Kind::Data };
        Ok((at, compress(view(at)?, kind, best).map_err(|e| format!("image {} ({i}): {e}", im["name"].as_str().unwrap_or("?")))?))
    }).collect::<Result<_, String>>()?;
    let mut out: Vec<u8> = Vec::new();
    for i in 0..old["bufferViews"].as_array().map_or(0, Vec::len) {
        out.resize(out.len().next_multiple_of(16), 0);
        let data = match done.get(&i) { Some(d) => d.as_slice(), None => view(i)? };
        j["bufferViews"][i]["byteOffset"] = json!(out.len());
        j["bufferViews"][i]["byteLength"] = json!(data.len());
        out.extend(data);
    }
    for im in j["images"].as_array_mut().into_iter().flatten() { im["mimeType"] = json!("image/ktx2"); }
    out.resize(out.len().next_multiple_of(4), 0);
    finish_glb(j, out)
}

fn finish_glb(mut j: Value, mut out: Vec<u8>) -> Result<Vec<u8>, String> {
    zones::add(&mut j, &mut out)?;
    j["buffers"][0]["byteLength"] = json!(out.len());
    let mut js = serde_json::to_vec(&j).map_err(|e| e.to_string())?;
    js.resize(js.len().next_multiple_of(4), b' ');
    let mut o = Vec::with_capacity(28 + js.len() + out.len());
    for v in [GLB, 2, (28 + js.len() + out.len()) as u32, js.len() as u32, JSON] { o.extend(v.to_le_bytes()); }
    o.extend(js);
    for v in [out.len() as u32, BIN] { o.extend(v.to_le_bytes()); }
    o.extend(out);
    Ok(o)
}

fn stamp(src: &Path) -> Option<String> {
    let m = std::fs::metadata(src).ok()?;
    Some(format!("{} {}", m.len(), m.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_nanos()))
}

/// True when `dst` was made from exactly this version of `src`.
pub fn fresh(src: &Path, dst: &Path, best: bool) -> bool {
    let Some(now) = stamp(src) else { return dst.exists() };
    dst.exists() && std::fs::read_to_string(dst.with_extension("stamp")).is_ok_and(|s| s == format!("{now} zones1 best") || (!best && s == format!("{now} zones1 quick")))
}

/// Cooks one file if needed. Writes to a temporary name first, so a reader never sees half a file.
pub fn cook_file(src: &Path, dst: &Path, best: bool) -> Result<bool, String> {
    if fresh(src, dst, best) { return Ok(false); }
    let err = |e: std::io::Error| format!("{}: {e}", src.display());
    let made_from = stamp(src).ok_or("source file is gone")?;
    // Upgrade an existing BC7 texture cache in place without decoding or recompressing it.
    // Only exact source stamps qualify; released data is not a cook destination.
    let prior = std::fs::read_to_string(dst.with_extension("stamp")).unwrap_or_default();
    let current = prior == format!("{made_from} best") || (!best && prior == format!("{made_from} quick"));
    let upgraded = current.then(|| {
        let file = std::fs::read(dst).ok()?; let (j, bin) = split_glb(&file).ok()?;
        if !j["images"].as_array()?.iter().all(|im| im["mimeType"] == "image/ktx2") { return None; }
        finish_glb(j, bin.to_vec()).ok()
    }).flatten();
    let quality = if best || (upgraded.is_some() && prior.ends_with(" best")) { "best" } else { "quick" };
    let data = match upgraded {
        Some(v) => v,
        None => cook_glb(&std::fs::read(src).map_err(err)?, best).map_err(|e| format!("{}: {e}", src.display()))?,
    };
    std::fs::create_dir_all(dst.parent().unwrap()).map_err(err)?;
    let tmp = dst.with_extension(format!("tmp{}", std::process::id()));
    std::fs::write(&tmp, data).map_err(err)?;
    // another viewer may be reading the old file at this moment
    let mut tries = 0;
    while let Err(e) = std::fs::rename(&tmp, dst) { tries += 1; if tries > 20 { let _ = std::fs::remove_file(&tmp); return Err(err(e)); } std::thread::sleep(std::time::Duration::from_millis(100)); }
    std::fs::write(dst.with_extension("stamp"), format!("{made_from} zones1 {quality}")).map_err(err)?;
    Ok(true)
}

/// Ground, garden and towers.
pub const ARENA: [&str; 4] = ["board", "garden", "tower-plants", "tower-zombies"];

/// Every character in art/out: (side folder, id, path).
pub fn list(art_out: &Path) -> Vec<(String, String, PathBuf)> {
    let mut v = Vec::new();
    for side in ["plants", "zombies"] {
        for e in std::fs::read_dir(art_out.join(side)).into_iter().flatten().flatten() {
            let p = e.path();
            if p.extension().is_some_and(|x| x == "glb") { v.push((side.to_string(), p.file_stem().unwrap().to_string_lossy().into_owned(), p)); }
        }
    }
    v.sort();
    v
}

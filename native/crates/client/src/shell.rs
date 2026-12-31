//! What the player meets when something goes wrong: a sentence in Chinese and a log file, never a silent exit.
use std::{fs::File, io::Write, path::PathBuf, sync::{Mutex, OnceLock, atomic::{AtomicBool, AtomicU32, Ordering}}, time::Instant};

static LOG: Mutex<Option<File>> = Mutex::new(None);
static TOLD: AtomicBool = AtomicBool::new(false);
/// Set for the game itself; tools print and never open a box.
static PLAYER: AtomicBool = AtomicBool::new(false);
/// How often the game has restarted itself without two calm minutes in between.
static AGAIN: AtomicU32 = AtomicU32::new(0);
static SINCE: OnceLock<Instant> = OnceLock::new();

#[cfg(target_os = "macos")]
pub fn folder() -> PathBuf {
    stage::roster::application_support().unwrap_or_else(std::env::temp_dir).join("夜光花园")
}
#[cfg(not(target_os = "macos"))]
pub fn folder() -> PathBuf {
    let v = |n: &str| std::env::var_os(n).map(PathBuf::from);
    v("LOCALAPPDATA").or_else(|| v("HOME")).unwrap_or_else(std::env::temp_dir).join("夜光花园")
}
pub fn log_file() -> PathBuf { folder().join("log.txt") }

pub fn note(s: &str) { if let Ok(mut l) = LOG.lock() && let Some(f) = l.as_mut() { let _ = writeln!(f, "{s}"); let _ = f.flush(); } }

/// Starts the log (the five before are kept as log-1.txt and so on) and catches crashes.
pub fn start(again: u32) {
    AGAIN.store(again, Ordering::Relaxed); let _ = SINCE.set(Instant::now());
    PLAYER.store(true, Ordering::Relaxed); let _ = std::fs::create_dir_all(folder()); let f = log_file(); for n in (1..5).rev() { let _ = std::fs::rename(folder().join(format!("log-{n}.txt")), folder().join(format!("log-{}.txt", n + 1))); } let _ = std::fs::rename(&f, folder().join("log-1.txt")); *LOG.lock().unwrap() = File::create(&f).ok();
    note(&format!("夜光花园 {} {} {}", env!("CARGO_PKG_VERSION"), std::env::consts::OS, std::env::consts::ARCH)); note(&format!("{:?}", std::env::current_exe()));
    let old = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |p| {
        let what = p.payload().downcast_ref::<&str>().map(|s| s.to_string()).or_else(|| p.payload().downcast_ref::<String>().cloned()).unwrap_or_default();
        note(&format!("PANIC {what} at {}", p.location().map_or(String::new(), |l| l.to_string()))); old(p);
        if !what.contains("find a GPU") { revive("panic"); }
        tell(if what.contains("find a GPU") { "没有找到能用的显卡。\n\n请先更新显卡驱动再试；如果是在远程桌面或虚拟机里运行，请换到电脑本机上运行。" } else { "游戏连续出错，自动恢复没有成功。\n\n这一局已经存好，重新打开会接着打。如果还是出错，请更新显卡驱动。" });
    }));
}

/// Keep both the current match and its .night backup separate from older boards.
pub fn save_file() -> PathBuf { folder().join(play::save_stem()).with_extension("sav") }

/// Starts the game again, which goes on with the saved match, and ends this one. Returns only when that is no use:
/// for tools, or after three failures in a row.
pub fn revive(why: &str) {
    if !PLAYER.load(Ordering::Relaxed) || TOLD.load(Ordering::Relaxed) { return; }
    let calm = SINCE.get().is_none_or(|t| t.elapsed().as_secs() > 120); let n = if calm { 1 } else { AGAIN.load(Ordering::Relaxed) + 1 }; note(&format!("restart {n} because of: {why}")); if n > 3 { return; }
    if TOLD.swap(true, Ordering::Relaxed) { std::thread::sleep(std::time::Duration::from_secs(5)); return; }
    let Ok(exe) = std::env::current_exe() else { return }; let mut args: Vec<String> = std::env::args().skip(1).collect(); if let Some(i) = args.iter().position(|a| a == "--again") { args.drain(i..(i + 2).min(args.len())); } if args.is_empty() { args.push("play".into()); }
    let mut c = std::process::Command::new(exe); if n >= 3 && cfg!(windows) { note("trying DX12"); c.env("WGPU_BACKEND", "dx12"); }
    match c.args(args).args(["--again", &n.to_string()]).spawn() { Ok(_) => std::process::exit(3), Err(e) => note(&format!("cannot restart: {e}")) }
}

/// One message at most: the first cause is the one that helps.
pub fn tell(s: &str) {
    static SHOWN: AtomicBool = AtomicBool::new(false); if SHOWN.swap(true, Ordering::Relaxed) { return; } note(s); let text = format!("{s}\n\n详细记录：{}", log_file().display()); eprintln!("{text}");
    if PLAYER.load(Ordering::Relaxed) { show(&text); }
}

#[cfg(windows)]
fn show(text: &str) {
    #[link(name = "user32")] unsafe extern "system" { fn MessageBoxW(owner: *mut std::ffi::c_void, text: *const u16, title: *const u16, kind: u32) -> i32; }
    let w = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>(); let (t, h) = (w(text), w("夜光花园"));
    // SAFETY: both strings end in zero and live through the call. 0x50010 = error icon, in front, task modal off.
    unsafe { MessageBoxW(std::ptr::null_mut(), t.as_ptr(), h.as_ptr(), 0x5_0010); }
}
#[cfg(target_os = "macos")]
fn show(text: &str) { let s = text.replace('\\', "").replace('"', ""); let _ = std::process::Command::new("osascript").args(["-e", &format!("display alert \"夜光花园\" message \"{s}\"")]).status(); }
#[cfg(not(any(windows, target_os = "macos")))]
fn show(_: &str) {}

/// Sends the engine's own messages to the log file as well.
pub struct Sink;
impl Write for Sink { fn write(&mut self, b: &[u8]) -> std::io::Result<usize> { if let Ok(mut l) = LOG.lock() && let Some(f) = l.as_mut() { let _ = f.write_all(b); } Ok(b.len()) } fn flush(&mut self) -> std::io::Result<()> { Ok(()) } }
pub fn layer(_: &mut bevy::prelude::App) -> Option<bevy::log::BoxedLayer> { use bevy::log::tracing_subscriber::{Layer, fmt}; Some(fmt::layer().with_ansi(false).with_writer(|| Sink).boxed()) }

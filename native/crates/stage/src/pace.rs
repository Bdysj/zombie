//! Even frames. On a 143 Hz screen a game that needs 10 ms shows frames for 7, 14 or 21 ms in turn, which feels rough.
//! So the game starts a frame only on every n-th refresh, counted on the screen's own vertical blank.
//! That alone is not enough: when the GPU happens to finish right at a refresh, tiny differences push a frame to the one before or
//! after. A small thread notes when each frame is really finished, and the start is shifted until that falls between two refreshes.
use bevy::{prelude::*, window::{Monitor, PrimaryMonitor, PrimaryWindow, WindowPosition}};
use std::{sync::{Arc, Mutex, mpsc}, time::{Duration, Instant}};

#[derive(Resource)]
pub struct Pace {
    /** Show a frame every n-th refresh; 0 = as fast as possible, None = chosen for about 60 to 85 frames per second. */ pub every: Option<u32>,
    /** Refreshes per second of the screen. */ pub refresh: f32,
    /** The screen the window is on, as the system calls it. */ pub screen: String,
    /** Shift of the start of a frame after the refresh, 0 to 1 refresh. */ pub shift: f32,
    last: Instant, source: vblank::Source, finished: Finished, read: usize,
}

/// When the GPU finished each of the latest frames.
#[derive(Resource, Clone, Default)]
pub struct Finished(Arc<Mutex<Vec<Instant>>>);
impl Finished { pub fn all(&self) -> Vec<Instant> { self.0.lock().unwrap().clone() } }
#[derive(Resource)] struct Tell(Mutex<mpsc::Sender<()>>);

fn watch_gpu(app: &mut App, f: Finished) {
    use bevy::render::{Render, RenderApp, RenderSystems, render_resource::PollType, renderer::RenderDevice};
    let (tx, rx) = mpsc::channel::<()>(); let rx = Mutex::new(Some(rx));
    app.sub_app_mut(RenderApp).insert_resource(Tell(Mutex::new(tx))).add_systems(Render, (move |d: Res<RenderDevice>, t: Res<Tell>| {
        if let Some(rx) = rx.lock().unwrap().take() { let (d, f) = (d.clone(), f.clone()); std::thread::spawn(move || while rx.recv().is_ok() { let _ = d.poll(PollType::wait_indefinitely()); let mut v = f.0.lock().unwrap(); if v.len() > 20_000 { v.drain(..10_000); } v.push(Instant::now()); }); }
        let _ = t.0.lock().unwrap().send(());
    }).in_set(RenderSystems::Cleanup));
}
impl Pace {
    pub fn steps(&self) -> u32 { self.every.unwrap_or_else(|| ((self.refresh / 60.0 + 0.02).floor() as u32).max(1)) }
    /// Length of one frame in seconds, or 0 without a lock.
    pub fn frame(&self) -> f32 { self.steps() as f32 / self.refresh }
}

/// The first thing in a frame: wait for the right vertical blank.
fn wait(mut p: ResMut<Pace>, monitors: Query<(&Monitor, Has<PrimaryMonitor>)>, window: Query<&Window, With<PrimaryWindow>>) {
    let middle = window.single().ok().and_then(|w| match w.position { WindowPosition::At(at) => Some(at + w.physical_size().as_ivec2() / 2), _ => None });
    let on = |m: &Monitor| middle.is_some_and(|c| { let o = m.physical_position; c.x >= o.x && c.y >= o.y && c.x < o.x + m.physical_width as i32 && c.y < o.y + m.physical_height as i32 });
    if let Some((m, _)) = monitors.iter().max_by_key(|(m, first)| (on(m), *first)) {
        if let Some(r) = m.refresh_rate_millihertz { p.refresh = r as f32 / 1000.0; }
        if let Some(name) = m.name.as_ref().filter(|n| **n != p.screen) { info!("screen {name}, {:.1} Hz, one frame every {} refreshes", p.refresh, p.steps()); p.screen = name.clone(); p.source = vblank::Source::open(name); }
    }
    let n = p.steps(); if n == 0 { return; } let one = 1.0 / p.refresh; let least = Duration::from_secs_f32((n as f32 - 0.5) * one);
    loop {
        if !p.source.wait() { let left = Duration::from_secs_f32(n as f32 * one).saturating_sub(p.last.elapsed()); if left > Duration::from_millis(2) { std::thread::sleep(left - Duration::from_millis(1)); } while p.last.elapsed().as_secs_f32() < n as f32 * one { std::hint::spin_loop(); } break; }
        if p.last.elapsed() >= least { break; }
    }
    p.last = Instant::now();
    // where between two refreshes did the latest frames finish? average on the circle, then move towards the middle
    let (blank, one) = (p.last, one as f64); let (mut x, mut y, mut k) = (0.0f64, 0.0f64, 0);
    { let v = p.finished.0.lock().unwrap(); let from = p.read.min(v.len()); for t in &v[from..] { let d = if blank > *t { -(blank - *t).as_secs_f64() } else { (*t - blank).as_secs_f64() }; let a = (d / one).rem_euclid(1.0) * std::f64::consts::TAU; x += a.cos(); y += a.sin(); k += 1; } }
    let read = p.finished.0.lock().unwrap().len(); if k >= 12 { p.read = read; let at = (y.atan2(x) / std::f64::consts::TAU).rem_euclid(1.0) as f32; p.shift = (p.shift + (0.45 - at) * 0.35).rem_euclid(1.0); }
    let until = p.last + Duration::from_secs_f64(p.shift as f64 * one); let left = until.saturating_duration_since(Instant::now());
    if left > Duration::from_micros(1500) { std::thread::sleep(left - Duration::from_micros(1000)); } while Instant::now() < until { std::hint::spin_loop(); }
}

#[cfg(windows)]
pub mod vblank {
    //! The kernel call behind DXGI's WaitForVBlank; it works next to any graphics API.
    use std::ffi::c_void;
    #[repr(C)] struct Open { hdc: *mut c_void, adapter: u32, luid: [u32; 2], source: u32 }
    #[repr(C)] struct Wait { adapter: u32, device: u32, source: u32 }
    #[link(name = "gdi32")] unsafe extern "system" { fn D3DKMTOpenAdapterFromHdc(p: *mut Open) -> i32; fn D3DKMTWaitForVerticalBlankEvent(p: *const Wait) -> i32; fn CreateDCW(driver: *const u16, device: *const u16, port: *const u16, mode: *const c_void) -> *mut c_void; fn DeleteDC(dc: *mut c_void) -> i32; }
    pub struct Source(Option<(u32, u32)>);
    impl Source {
        pub fn none() -> Source { Source(None) }
        /// A screen by its system name, such as `\\\\.\\DISPLAY1`.
        pub fn open(name: &str) -> Source {
            let wide: Vec<u16> = name.encode_utf16().chain([0]).collect();
            // SAFETY: plain system calls; the structs match d3dkmthk.h and live through the calls.
            unsafe { let hdc = CreateDCW(std::ptr::null(), wide.as_ptr(), std::ptr::null(), std::ptr::null()); if hdc.is_null() { return Source(None); } let mut o = Open { hdc, adapter: 0, luid: [0; 2], source: 0 }; let ok = D3DKMTOpenAdapterFromHdc(&mut o) == 0; DeleteDC(hdc); Source(ok.then_some((o.adapter, o.source))) }
        }
        /// Returns after the next vertical blank, or false when the screen gives none.
        pub fn wait(&mut self) -> bool {
            let Some((adapter, source)) = self.0 else { return false };
            // SAFETY: as above; the handle was opened by us.
            let ok = unsafe { D3DKMTWaitForVerticalBlankEvent(&Wait { adapter, device: 0, source }) == 0 }; if !ok { self.0 = None; } ok
        }
    }
}
#[cfg(not(windows))]
pub mod vblank { pub struct Source; impl Source { pub fn none() -> Source { Source } pub fn open(_: &str) -> Source { Source } pub fn wait(&mut self) -> bool { false } } }

pub struct PacePlugin(pub Option<u32>);
impl Plugin for PacePlugin { fn build(&self, app: &mut App) { let finished = Finished::default(); watch_gpu(app, finished.clone()); app.insert_resource(finished.clone()).insert_resource(Pace { shift: 0.0, finished, read: 0, every: self.0, refresh: 60.0, last: Instant::now(), screen: String::new(), source: vblank::Source::none() }).add_systems(First, wait.before(bevy::time::TimeSystems)); } }

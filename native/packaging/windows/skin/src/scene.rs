//! Pure drawing and hit testing in 1120x800 logical units. Touches no window.
use crate::layers::LAYERS;
use std::collections::HashMap;

pub const W: f32 = 1120.0;
pub const H: f32 = 800.0;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Page {
    Ready,
    Busy,
    Fail,
    Install,
    Confirm,
    Stop,
    Done,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Hit {
    Install,
    Browse,
    Cancel,
    Resume,
    Stop,
    Play,
    Finish,
    Retry,
    Quit,
    Game,
    Console,
    Minimize,
    Close,
}

type Rect = [f32; 4];

/// Buttons in Tab order. Rectangles match art/scene.html.
pub fn buttons(page: Page) -> &'static [(Hit, &'static str, Rect)] {
    const MIN: (Hit, &str, Rect) = (Hit::Minimize, "", [760.0, 63.0, 34.0, 34.0]);
    const CLOSE: (Hit, &str, Rect) = (Hit::Close, "", [798.0, 63.0, 34.0, 34.0]);
    match page {
        Page::Ready => &[
            (Hit::Install, "b_install", [410.0, 520.0, 300.0, 78.0]),
            (Hit::Browse, "b_browse", [746.0, 632.0, 96.0, 38.0]),
            MIN,
            CLOSE,
        ],
        Page::Busy | Page::Fail => &[
            (Hit::Retry, "b_retry", [340.0, 550.0, 270.0, 74.0]),
            (Hit::Quit, "b_quit", [630.0, 550.0, 150.0, 74.0]),
            MIN,
            CLOSE,
        ],
        Page::Install => &[(Hit::Cancel, "b_cancel", [480.0, 660.0, 160.0, 56.0]), MIN, CLOSE],
        Page::Confirm => &[
            (Hit::Resume, "b_resume", [340.0, 614.0, 250.0, 72.0]),
            (Hit::Stop, "b_stop", [610.0, 614.0, 170.0, 72.0]),
            MIN,
            CLOSE,
        ],
        Page::Stop => &[MIN],
        Page::Done => &[
            (Hit::Play, "b_play", [340.0, 508.0, 270.0, 74.0]),
            (Hit::Finish, "b_finish", [630.0, 508.0, 150.0, 74.0]),
            (Hit::Game, "", [262.0, 604.0, 290.0, 84.0]),
            (Hit::Console, "", [568.0, 604.0, 290.0, 84.0]),
            MIN,
            CLOSE,
        ],
    }
}

pub struct View {
    pub page: Page,
    /// 0..=1, already eased.
    pub progress: f32,
    pub glow: f32,
    pub game: bool,
    pub console: bool,
    pub can_install: bool,
    pub hover: Option<Hit>,
    pub pressed: Option<Hit>,
    pub focus: Option<Hit>,
}

/// Premultiplied BGRA pixels, the format UpdateLayeredWindow consumes.
pub struct Canvas {
    pub w: i32,
    pub h: i32,
    pub px: Vec<[u8; 4]>,
}

struct Sprite {
    x: i32,
    y: i32,
    w: i32,
    h: i32,
    px: Vec<[u8; 4]>,
}

pub struct Renderer {
    pub scale: f32,
    sprites: HashMap<&'static str, Sprite>,
}

fn decode(bytes: &[u8]) -> Option<(usize, usize, Vec<u8>)> {
    let mut reader = png::Decoder::new(std::io::Cursor::new(bytes)).read_info().ok()?;
    let mut buf = vec![0; reader.output_buffer_size()?];
    let info = reader.next_frame(&mut buf).ok()?;
    (info.color_type == png::ColorType::Rgba && info.bit_depth == png::BitDepth::Eight)
        .then_some((info.width as usize, info.height as usize, buf))
}

/// Source pixels and weights which one output pixel covers.
fn spans(origin: i32, len: usize, ratio: f32) -> (i32, Vec<Vec<(usize, f32)>>) {
    let first = (origin as f32 * ratio).floor() as i32;
    let last = ((origin as f32 + len as f32) * ratio).ceil() as i32;
    let spans = (first..last)
        .map(|p| {
            let a = p as f32 / ratio - origin as f32;
            let b = a + 1.0 / ratio;
            (a.floor().max(0.0) as usize..(b.ceil().max(0.0) as usize).min(len))
                .map(|i| (i, ((b.min(i as f32 + 1.0) - a.max(i as f32)) * ratio).max(0.0)))
                .collect()
        })
        .collect();
    (first, spans)
}

/// Area average in premultiplied space: stays clean at every DPI, unlike bilinear.
fn shrink(left: i32, top: i32, (w, h, src): (usize, usize, Vec<u8>), ratio: f32) -> Sprite {
    let (x, cols) = spans(left, w, ratio);
    let (y, rows) = spans(top, h, ratio);
    let mut mid = vec![[0f32; 4]; cols.len() * h];
    for sy in 0..h {
        for (dx, col) in cols.iter().enumerate() {
            let out = &mut mid[sy * cols.len() + dx];
            for &(sx, k) in col {
                let p = &src[(sy * w + sx) * 4..][..4];
                let a = p[3] as f32 * k;
                out[0] += p[2] as f32 * a / 255.0;
                out[1] += p[1] as f32 * a / 255.0;
                out[2] += p[0] as f32 * a / 255.0;
                out[3] += a;
            }
        }
    }
    let mut px = Vec::with_capacity(cols.len() * rows.len());
    for row in &rows {
        for dx in 0..cols.len() {
            let mut out = [0f32; 4];
            for &(sy, k) in row {
                let p = mid[sy * cols.len() + dx];
                for c in 0..4 {
                    out[c] += p[c] * k;
                }
            }
            px.push(out.map(|v| (v + 0.5) as u8));
        }
    }
    Sprite { x, y, w: cols.len() as i32, h: rows.len() as i32, px }
}

fn over(dst: &mut [u8; 4], src: [u8; 4], alpha: f32) {
    if src[3] == 0 || alpha <= 0.0 {
        return;
    }
    let a = (alpha.min(1.0) * 256.0) as u32;
    let keep = 255 - (src[3] as u32 * a >> 8);
    for c in 0..4 {
        dst[c] = ((src[c] as u32 * a >> 8) + (dst[c] as u32 * keep + 127) / 255).min(255) as u8;
    }
}

impl Canvas {
    fn sprite(&mut self, s: &Sprite, dx: i32, dy: i32, tint: impl Fn(i32, i32, [u8; 4]) -> ([u8; 4], f32)) {
        for y in 0..s.h {
            let ty = s.y + dy + y;
            if ty < 0 || ty >= self.h {
                continue;
            }
            for x in 0..s.w {
                let tx = s.x + dx + x;
                if tx >= 0 && tx < self.w {
                    let (color, alpha) = tint(tx, ty, s.px[(y * s.w + x) as usize]);
                    over(&mut self.px[(ty * self.w + tx) as usize], color, alpha);
                }
            }
        }
    }

    /// Fill (`line` = 0) or outline a rounded rectangle given in device pixels.
    fn round(&mut self, [x, y, w, h]: Rect, radius: f32, line: f32, bgr: [u8; 3], alpha: f32) {
        let (cx, cy) = (x + w / 2.0, y + h / 2.0);
        for py in (y - line - 1.0).max(0.0) as i32..((y + h + line + 2.0) as i32).min(self.h) {
            for px in (x - line - 1.0).max(0.0) as i32..((x + w + line + 2.0) as i32).min(self.w) {
                let qx = (px as f32 + 0.5 - cx).abs() - w / 2.0 + radius;
                let qy = (py as f32 + 0.5 - cy).abs() - h / 2.0 + radius;
                let mut d = qx.max(0.0).hypot(qy.max(0.0)) + qx.max(qy).min(0.0) - radius;
                if line > 0.0 {
                    d = d.abs() - line / 2.0;
                }
                let color = [bgr[0], bgr[1], bgr[2], 255];
                over(&mut self.px[(py * self.w + px) as usize], color, (0.5 - d).clamp(0.0, 1.0) * alpha);
            }
        }
    }

    /// Blend a coverage mask, used for text drawn by GDI.
    pub fn mask(&mut self, x: i32, y: i32, w: i32, cover: &[u8], bgr: [u8; 3]) {
        for (i, &a) in cover.iter().enumerate() {
            let (tx, ty) = (x + i as i32 % w, y + i as i32 / w);
            if a > 0 && tx >= 0 && ty >= 0 && tx < self.w && ty < self.h {
                over(&mut self.px[(ty * self.w + tx) as usize], [bgr[0], bgr[1], bgr[2], 255], a as f32 / 255.0);
            }
        }
    }
}

impl Renderer {
    pub fn new(scale: f32) -> Option<Self> {
        let mut sprites = HashMap::new();
        for &(name, x, y, bytes) in LAYERS {
            sprites.insert(name, shrink(x, y, decode(bytes)?, scale / 2.0));
        }
        Some(Self { scale, sprites })
    }

    pub fn size(&self) -> (i32, i32) {
        ((W * self.scale).round() as i32, (H * self.scale).round() as i32)
    }

    pub fn hit(&self, page: Page, x: i32, y: i32) -> Option<Hit> {
        let (x, y) = (x as f32 / self.scale, y as f32 / self.scale);
        buttons(page)
            .iter()
            .find(|(_, _, r)| x >= r[0] && y >= r[1] && x < r[0] + r[2] && y < r[1] + r[3])
            .map(|b| b.0)
    }

    fn put(&self, out: &mut Canvas, name: &str, x: f32, y: f32, alpha: f32) {
        let (dx, dy) = ((x * self.scale).round() as i32, (y * self.scale).round() as i32);
        out.sprite(&self.sprites[name], dx, dy, |_, _, p| (p, alpha));
    }

    /// Everything except the two lines of system text.
    pub fn draw(&self, v: &View) -> Canvas {
        let (w, h) = self.size();
        let k = self.scale;
        let mut out = Canvas { w, h, px: vec![[0; 4]; (w * h) as usize] };
        let running = matches!(v.page, Page::Install | Page::Confirm | Page::Stop);
        if v.page == Page::Done {
            self.put(&mut out, "glow", 0.0, 0.0, v.glow);
        }
        self.put(&mut out, "base", 0.0, 0.0, 1.0);
        if running {
            // Clockwise from behind the stone block on the left to the right.
            const START: f32 = 132.2;
            const SWEEP: f32 = 275.6;
            let (cx, cy) = (560.0 * k, 300.0 * k);
            let end = SWEEP * v.progress;
            out.sprite(&self.sprites["ring"], 0, 0, |x, y, p| {
                if p[3] == 0 {
                    return (p, 0.0);
                }
                let (dx, dy) = (x as f32 + 0.5 - cx, y as f32 + 0.5 - cy);
                let angle = (dy.atan2(dx).to_degrees() - START).rem_euclid(360.0);
                (p, ((end - angle).to_radians() * dx.hypot(dy) + 0.5).clamp(0.0, 1.0))
            });
        } else {
            self.put(&mut out, if v.page == Page::Done { "ring" } else { "crescent" }, 0.0, 0.0, 1.0);
        }
        self.put(&mut out, "front", 0.0, 0.0, 1.0);
        let ui = match v.page {
            Page::Ready => "ui_ready",
            Page::Busy => "ui_busy",
            Page::Fail => "ui_fail",
            Page::Install => "ui_install",
            Page::Confirm => "ui_confirm",
            Page::Stop => "ui_stop",
            Page::Done => "ui_done",
        };
        self.put(&mut out, ui, 0.0, 0.0, 1.0);
        if running {
            const STEP: f32 = 68.0;
            let text = ((v.progress * 100.0) as i32).to_string();
            let mut x = 560.0 - (text.len() as f32 * STEP + 52.0) / 2.0;
            for c in text.bytes() {
                let name = LAYERS.iter().map(|l| l.0).find(|n| n.as_bytes() == [b'd', c]).unwrap();
                self.put(&mut out, name, x - 104.0, 0.0, 1.0);
                x += STEP;
            }
            self.put(&mut out, "dp", x - 104.0, 0.0, 1.0);
        }
        for &(hit, name, r) in buttons(v.page) {
            let down = v.pressed == Some(hit) && v.hover == Some(hit);
            let hot = v.hover == Some(hit) && !down;
            let area = r.map(|n| n * k);
            if name.is_empty() {
                if v.hover == Some(hit) {
                    let radius = if matches!(hit, Hit::Game | Hit::Console) { 14.0 } else { 10.0 };
                    out.round(area, radius * k, 0.0, [255; 3], if down { 0.18 } else { 0.1 });
                }
                if (hit == Hit::Game && v.game) || (hit == Hit::Console && v.console) {
                    self.put(&mut out, "tick", r[0] + 240.0, r[1] + 26.0, 1.0);
                }
            } else {
                let off = hit == Hit::Install && !v.can_install;
                let dy = if down && !off { (3.0 * k).round() as i32 } else { 0 };
                let gain = if hot && !off { 276 } else { 256 };
                out.sprite(&self.sprites[name], 0, dy, |_, _, p| {
                    let lit = [0, 1, 2].map(|c| (p[c] as u32 * gain >> 8).min(p[3] as u32) as u8);
                    ([lit[0], lit[1], lit[2], p[3]], if off { 0.4 } else { 1.0 })
                });
            }
            if v.focus == Some(hit) {
                let grow = 5.0 * k;
                let ring = [area[0] - grow, area[1] - grow, area[2] + 2.0 * grow, area[3] + 2.0 * grow];
                out.round(ring, 17.0 * k, 3.0 * k, [0xbf, 0xf0, 0xff], 1.0);
            }
        }
        out
    }
}

//! Shaped installer window hosted by setup.iss. Inno Setup still does the installation:
//! this window runs the same EXE again with /VERYSILENT and shows its progress.
mod layers;
pub mod scene;

use scene::{buttons, Canvas, Hit, Page, Renderer, View};
use std::{
    cell::RefCell,
    env,
    ffi::OsString,
    fs::OpenOptions,
    mem::{size_of, zeroed},
    os::windows::ffi::OsStringExt,
    path::{Path, PathBuf},
    ptr::{null, null_mut},
};
use windows_sys::Win32::{
    Foundation::*,
    Graphics::Gdi::*,
    Storage::FileSystem::GetDiskFreeSpaceExW,
    System::{
        Com::CoTaskMemFree, LibraryLoader::GetModuleHandleW, Ole::*, Threading::*,
    },
    UI::{HiDpi::*, Input::KeyboardAndMouse::*, Shell::*, WindowsAndMessaging::*},
};

/// Sent by the silent setup: position, maximum. Returns 1 when it should cancel.
const PROGRESS: u32 = WM_APP + 1;
const TIMER: usize = 1;
const WM_MOUSELEAVE: u32 = 0x02a3;
const CREAM: [u8; 3] = [0xd6, 0xf0, 0xfb];
const LILAC: [u8; 3] = [0xdc, 0xb1, 0xb9];
const FOLDER: &str = "夜光花园";
/// Refuse to replace these while they run; the silent setup must not close a match.
const PROGRAMS: [&str; 2] = ["夜光花园.exe", "管理中心/管理中心.exe"];

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}

/// # Safety
/// `text` is null or a NUL-terminated UTF-16 string.
unsafe fn string(text: *const u16) -> String {
    if text.is_null() {
        return String::new();
    }
    let len = (0..).take_while(|&i| *text.add(i) != 0).count();
    OsString::from_wide(std::slice::from_raw_parts(text, len)).to_string_lossy().into_owned()
}

struct App {
    window: HWND,
    draw: Renderer,
    view: View,
    setup: String,
    dir: String,
    version: String,
    need_mb: u64,
    note: String,
    target: f32,
    child: HANDLE,
    tracking: bool,
    result: i32,
}

thread_local!(static APP: RefCell<Option<App>> = const { RefCell::new(None) });

/// Modal shell calls and window messages can nest, so a busy borrow is simply skipped.
fn with<T>(f: impl FnOnce(&mut App) -> T) -> Option<T> {
    APP.with(|app| app.try_borrow_mut().ok()?.as_mut().map(f))
}

fn free_mb(dir: &str) -> Option<u64> {
    let place = Path::new(dir).ancestors().find(|p| p.is_dir())?;
    let mut free = 0u64;
    // SAFETY: the path and output live through the call.
    let ok = unsafe { GetDiskFreeSpaceExW(wide(&place.to_string_lossy()).as_ptr(), &mut free, null_mut(), null_mut()) };
    (ok != 0).then_some(free >> 20)
}

/// True when a program from this folder is running.
fn in_use(dir: &str) -> bool {
    PROGRAMS.iter().any(|name| {
        OpenOptions::new()
            .write(true)
            .open(Path::new(dir).join(name))
            .is_err_and(|e| matches!(e.raw_os_error(), Some(32 | 33)))
    })
}

fn title(page: Page) -> &'static str {
    match page {
        Page::Ready => "夜光花园 安装",
        Page::Busy => "夜光花园 请先关闭游戏",
        Page::Fail => "夜光花园 安装失败",
        Page::Install => "夜光花园 正在安装",
        Page::Confirm => "夜光花园 停止安装？",
        Page::Stop => "夜光花园 正在停止",
        Page::Done => "夜光花园 安装完成",
    }
}

fn log_path() -> PathBuf {
    env::temp_dir().join("NightGarden-setup.log")
}

/// The parent of a folder ending in a backslash would escape the closing quote.
fn command(setup: &str, dir: &str, window: isize) -> String {
    format!(
        "\"{setup}\" /SP- /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /NOCLOSEAPPLICATIONS /SKINWND={window} /DIR=\"{}\" /LOG=\"{}\"",
        dir.trim_end_matches('\\'),
        log_path().display()
    )
}

fn install_dir(chosen: &str) -> String {
    let path = Path::new(chosen);
    if path.file_name().is_some_and(|n| n == FOLDER) {
        chosen.into()
    } else {
        path.join(FOLDER).to_string_lossy().into_owned()
    }
}

/// Coverage of one line of system text, drawn into memory only.
fn text(line: &str, size: f32, w: i32, h: i32, flags: u32) -> Vec<u8> {
    let mut cover = vec![0; (w * h) as usize];
    // SAFETY: every GDI object is created, selected, restored and freed here.
    unsafe {
        let dc = CreateCompatibleDC(null_mut());
        let mut bits = null_mut();
        let bitmap = CreateDIBSection(dc, &header(w, h), DIB_RGB_COLORS, &mut bits, null_mut(), 0);
        if !bitmap.is_null() {
            let old = SelectObject(dc, bitmap);
            let font = CreateFontW(-(size.round() as i32), 0, 0, 0, 400, 0, 0, 0, DEFAULT_CHARSET as _,
                0, 0, ANTIALIASED_QUALITY as _, 0, wide("Microsoft YaHei UI").as_ptr());
            let old_font = SelectObject(dc, font);
            SetTextColor(dc, 0x00ff_ffff);
            SetBkMode(dc, TRANSPARENT as _);
            let mut area = RECT { left: 0, top: 0, right: w, bottom: h };
            DrawTextW(dc, wide(line).as_ptr(), -1, &mut area, flags | DT_SINGLELINE | DT_VCENTER | DT_NOPREFIX);
            GdiFlush();
            let px = std::slice::from_raw_parts(bits as *const [u8; 4], cover.len());
            for (c, p) in cover.iter_mut().zip(px) {
                *c = p[1];
            }
            SelectObject(dc, old_font);
            DeleteObject(font);
            SelectObject(dc, old);
            DeleteObject(bitmap);
        }
        DeleteDC(dc);
    }
    cover
}

fn header(w: i32, h: i32) -> BITMAPINFO {
    // SAFETY: an all-zero BITMAPINFO is valid.
    let mut info: BITMAPINFO = unsafe { zeroed() };
    info.bmiHeader = BITMAPINFOHEADER {
        biSize: size_of::<BITMAPINFOHEADER>() as u32,
        biWidth: w,
        biHeight: -h,
        biPlanes: 1,
        biBitCount: 32,
        ..info.bmiHeader
    };
    info
}

/// The complete frame, including the two lines of system text.
pub fn frame(draw: &Renderer, view: &View, dir: &str, note: &str) -> Canvas {
    let mut out = draw.draw(view);
    let k = draw.scale;
    let mut line = |t: &str, size: f32, r: [f32; 4], flags, color| {
        let [x, y, w, h] = r.map(|n| (n * k).round() as i32);
        out.mask(x, y, w, &text(t, size * k, w, h, flags), color);
    };
    if view.page == Page::Ready {
        line(dir, 18.0, [290.0, 624.0, 440.0, 54.0], DT_LEFT | DT_PATH_ELLIPSIS, CREAM);
    }
    let y = if view.page == Page::Busy || view.page == Page::Fail { 650.0 } else { 696.0 };
    if matches!(view.page, Page::Ready | Page::Confirm | Page::Done | Page::Fail) {
        line(note, 16.0, [220.0, y, 680.0, 34.0], DT_CENTER | DT_PATH_ELLIPSIS, LILAC);
    }
    out
}

impl App {
    fn paint(&self) {
        let out = frame(&self.draw, &self.view, &self.dir, &self.note);
        // SAFETY: the bitmap is exactly w*h 32-bit pixels and is freed after the update.
        unsafe {
            let dc = CreateCompatibleDC(null_mut());
            let mut bits = null_mut();
            let bitmap = CreateDIBSection(dc, &header(out.w, out.h), DIB_RGB_COLORS, &mut bits, null_mut(), 0);
            if !bitmap.is_null() {
                std::ptr::copy_nonoverlapping(out.px.as_ptr(), bits as *mut [u8; 4], out.px.len());
                let old = SelectObject(dc, bitmap);
                let blend = BLENDFUNCTION {
                    BlendOp: AC_SRC_OVER as u8,
                    BlendFlags: 0,
                    SourceConstantAlpha: 255,
                    AlphaFormat: AC_SRC_ALPHA as u8,
                };
                let (size, from) = (SIZE { cx: out.w, cy: out.h }, POINT { x: 0, y: 0 });
                UpdateLayeredWindow(self.window, null_mut(), null(), &size, dc, &from, 0, &blend, ULW_ALPHA);
                SelectObject(dc, old);
                DeleteObject(bitmap);
            }
            DeleteDC(dc);
        }
    }

    /// Check space for the current folder and refresh the status line.
    fn check(&mut self) {
        let free = free_mb(&self.dir);
        self.view.can_install = free.is_some_and(|n| n >= self.need_mb);
        self.note = match free {
            None => "找不到这个磁盘，请更改安装位置".into(),
            Some(n) if n < self.need_mb => format!("空间不足，还差 {} MB", self.need_mb - n),
            Some(_) => format!("需要 {} MB，空间充足 · 版本 {}", self.need_mb, self.version),
        };
    }

    fn go(&mut self, page: Page) {
        self.view.page = page;
        self.view.focus = None;
        self.view.pressed = None;
        self.view.hover = None;
        self.view.glow = 0.0;
        // SAFETY: our own window; read by the taskbar and assistive tools.
        unsafe { SetWindowTextW(self.window, wide(title(page)).as_ptr()) };
    }

    fn start(&mut self) {
        self.check();
        if !self.view.can_install {
            return self.go(Page::Ready);
        }
        if in_use(&self.dir) {
            return self.go(Page::Busy);
        }
        // Inno Setup removes a stopped new installation but cannot restore replaced files.
        let update = Path::new(&self.dir).join(PROGRAMS[0]).exists();
        self.note = if update { "这次是更新，停止后需要重新安装才能继续玩" } else { "" }.into();
        self.target = 0.0;
        self.view.progress = 0.0;
        let mut line = wide(&command(&self.setup, &self.dir, self.window as isize));
        // SAFETY: structures and the mutable command line live through the call.
        let ok = unsafe {
            let mut info: STARTUPINFOW = zeroed();
            info.cb = size_of::<STARTUPINFOW>() as u32;
            let mut child: PROCESS_INFORMATION = zeroed();
            let ok = CreateProcessW(null(), line.as_mut_ptr(), null(), null(), 0, 0, null(), null(), &info, &mut child);
            if ok != 0 {
                CloseHandle(child.hThread);
                self.child = child.hProcess;
            }
            ok != 0
        };
        if ok {
            self.go(Page::Install);
        } else {
            self.fail();
        }
    }

    fn fail(&mut self) {
        self.note = format!("安装记录：{}", log_path().display());
        self.go(Page::Fail);
    }

    /// Advance animation and watch the silent setup. Returns whether to repaint.
    fn tick(&mut self) -> bool {
        let mut dirty = false;
        if !self.child.is_null() {
            let step = (self.target - self.view.progress) * 0.18;
            if step > 0.0002 {
                self.view.progress += step;
                dirty = true;
            }
            // SAFETY: the handle is owned by this struct until closed here.
            unsafe {
                if WaitForSingleObject(self.child, 0) == WAIT_OBJECT_0 {
                    let mut code = 1;
                    GetExitCodeProcess(self.child, &mut code);
                    CloseHandle(self.child);
                    self.child = null_mut();
                    let stopped = self.view.page == Page::Stop;
                    if code == 0 {
                        self.note = "开始菜单里始终能找到它们".into();
                        self.go(Page::Done);
                    } else if stopped {
                        PostMessageW(self.window, WM_CLOSE, 0, 0);
                    } else {
                        self.fail();
                    }
                    dirty = true;
                }
            }
        } else if self.view.page == Page::Done && self.view.glow < 1.0 {
            self.view.glow = (self.view.glow + 0.06).min(1.0);
            dirty = true;
        }
        dirty
    }

    fn finish(&mut self, play: bool) {
        self.result = 1 | (play as i32) << 1 | (self.view.game as i32) << 2 | (self.view.console as i32) << 3;
    }
}

/// Runs outside any borrow because the folder dialog pumps messages.
fn browse(window: HWND) {
    let title = wide("选择安装位置");
    // SAFETY: strings outlive the modal call; the returned list is freed.
    unsafe {
        let mut info: BROWSEINFOW = zeroed();
        info.hwndOwner = window;
        info.lpszTitle = title.as_ptr();
        info.ulFlags = BIF_RETURNONLYFSDIRS | BIF_NEWDIALOGSTYLE;
        let item = SHBrowseForFolderW(&info);
        if item.is_null() {
            return;
        }
        let mut path = [0u16; 1024];
        let ok = SHGetPathFromIDListEx(item, path.as_mut_ptr(), path.len() as u32, 0);
        CoTaskMemFree(item as _);
        if ok != 0 {
            let chosen = string(path.as_ptr());
            with(|a| {
                a.dir = install_dir(&chosen);
                a.check();
                a.paint();
            });
        }
    }
}

fn act(window: HWND, hit: Hit) {
    // SAFETY: plain calls on our own window, made without holding the borrow.
    unsafe {
        match hit {
            Hit::Minimize => {
                ShowWindow(window, SW_MINIMIZE);
            }
            Hit::Browse => browse(window),
            Hit::Quit => {
                DestroyWindow(window);
            }
            Hit::Close => {
                SendMessageW(window, WM_CLOSE, 0, 0);
            }
            Hit::Play | Hit::Finish => {
                with(|a| a.finish(hit == Hit::Play));
                DestroyWindow(window);
            }
            _ => {
                with(|a| {
                    match hit {
                        Hit::Install if a.view.can_install => a.start(),
                        Hit::Retry => a.start(),
                        Hit::Cancel => a.go(Page::Confirm),
                        Hit::Resume => a.go(Page::Install),
                        Hit::Stop => a.go(Page::Stop),
                        Hit::Game => a.view.game ^= true,
                        Hit::Console => a.view.console ^= true,
                        _ => {}
                    }
                    a.paint();
                });
            }
        }
    }
}

fn key(window: HWND, code: u16) {
    let mut run = None;
    with(|a| {
        let list = buttons(a.view.page);
        match code {
            VK_TAB => {
                // SAFETY: reads this thread's keyboard state.
                let back = unsafe { GetKeyState(VK_SHIFT as i32) } < 0;
                let at = list.iter().position(|b| Some(b.0) == a.view.focus);
                let next = match (at, back) {
                    (None, false) => 0,
                    (None, true) => list.len() - 1,
                    (Some(i), false) => (i + 1) % list.len(),
                    (Some(i), true) => (i + list.len() - 1) % list.len(),
                };
                a.view.focus = Some(list[next].0);
                a.paint();
            }
            // Enter without a focus runs the main button, but never cancels an install.
            VK_RETURN if a.view.focus.is_none() => {
                run = Some(list[0].0).filter(|h| !matches!(h, Hit::Cancel | Hit::Minimize));
            }
            VK_RETURN | VK_SPACE => run = a.view.focus,
            VK_ESCAPE => run = Some(Hit::Close),
            _ => {}
        }
    });
    if let Some(hit) = run {
        act(window, hit);
    }
}

unsafe extern "system" fn proc(window: HWND, message: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    let at = ((lp & 0xffff) as i16 as i32, (lp >> 16 & 0xffff) as i16 as i32);
    match message {
        PROGRESS => {
            return with(|a| {
                if lp > 0 {
                    a.target = a.target.max((wp as f32 / lp as f32).clamp(0.0, 1.0));
                }
                (a.view.page == Page::Stop) as LRESULT
            })
            .unwrap_or(0);
        }
        WM_TIMER => {
            with(|a| a.tick().then(|| a.paint()));
        }
        WM_MOUSEMOVE => {
            with(|a| {
                if !a.tracking {
                    let mut track = TRACKMOUSEEVENT {
                        cbSize: size_of::<TRACKMOUSEEVENT>() as u32,
                        dwFlags: TME_LEAVE,
                        hwndTrack: window,
                        dwHoverTime: 0,
                    };
                    a.tracking = TrackMouseEvent(&mut track) != 0;
                }
                let hover = a.draw.hit(a.view.page, at.0, at.1);
                if hover != a.view.hover {
                    a.view.hover = hover;
                    a.paint();
                }
            });
        }
        WM_MOUSELEAVE => {
            with(|a| {
                a.tracking = false;
                if a.view.hover.take().is_some() {
                    a.paint();
                }
            });
        }
        WM_LBUTTONDOWN => {
            let hit = with(|a| {
                a.view.focus = None;
                a.view.pressed = a.draw.hit(a.view.page, at.0, at.1);
                a.view.hover = a.view.pressed;
                a.paint();
                a.view.pressed
            });
            if hit == Some(None) {
                // Any painted area that is not a button drags the window.
                ReleaseCapture();
                SendMessageW(window, WM_NCLBUTTONDOWN, HTCAPTION as usize, 0);
            } else {
                SetCapture(window);
            }
        }
        WM_LBUTTONUP => {
            ReleaseCapture();
            let hit = with(|a| {
                let pressed = a.view.pressed.take()?;
                a.paint();
                (a.draw.hit(a.view.page, at.0, at.1) == Some(pressed)).then_some(pressed)
            });
            if let Some(Some(hit)) = hit {
                act(window, hit);
            }
        }
        WM_SETCURSOR => {
            let hot = with(|a| a.view.hover.is_some()).unwrap_or(false);
            SetCursor(LoadCursorW(null_mut(), if hot { IDC_HAND } else { IDC_ARROW }));
            return 1;
        }
        WM_KEYDOWN => key(window, wp as u16),
        WM_CLOSE => {
            let quit = with(|a| {
                let quit = a.child.is_null();
                if a.view.page == Page::Install {
                    a.go(Page::Confirm);
                    a.paint();
                }
                quit
            });
            if quit == Some(true) {
                DestroyWindow(window);
            }
        }
        WM_DESTROY => PostQuitMessage(0),
        _ => return DefWindowProcW(window, message, wp, lp),
    }
    0
}

/// Largest whole-window scale up to the monitor DPI that still fits its work area.
unsafe fn place() -> (f32, RECT) {
    let mut at = POINT { x: 0, y: 0 };
    GetCursorPos(&mut at);
    let monitor = MonitorFromPoint(at, MONITOR_DEFAULTTOPRIMARY);
    let mut info: MONITORINFO = zeroed();
    info.cbSize = size_of::<MONITORINFO>() as u32;
    GetMonitorInfoW(monitor, &mut info);
    let (mut dpi, mut dpi_y) = (96, 96);
    GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi, &mut dpi_y);
    let area = info.rcWork;
    let (w, h) = ((area.right - area.left) as f32, (area.bottom - area.top) as f32);
    let fit = (w / scene::W).min(h / scene::H) * 0.98;
    ((dpi as f32 / 96.0).min(fit).clamp(0.5, 4.0), area)
}

unsafe fn run(setup: String, dir: String, version: String, need_mb: u64) -> Option<(i32, String)> {
    let (scale, area) = place();
    let draw = Renderer::new(scale)?;
    let (w, h) = draw.size();
    let module = GetModuleHandleW(null());
    let class = wide("NightGardenSetup");
    let main_icon = wide("MAINICON");
    let mut kind: WNDCLASSW = zeroed();
    kind.lpfnWndProc = Some(proc);
    kind.hInstance = module;
    kind.hIcon = LoadIconW(module, main_icon.as_ptr());
    kind.lpszClassName = class.as_ptr();
    RegisterClassW(&kind);
    let window = CreateWindowExW(
        WS_EX_LAYERED | WS_EX_APPWINDOW,
        class.as_ptr(),
        wide(title(Page::Ready)).as_ptr(),
        WS_POPUP | WS_MINIMIZEBOX | WS_SYSMENU,
        area.left + (area.right - area.left - w) / 2,
        area.top + (area.bottom - area.top - h) / 2,
        w,
        h,
        null_mut(),
        null_mut(),
        module,
        null(),
    );
    if window.is_null() {
        return None;
    }
    let mut app = App {
        window,
        draw,
        view: View {
            page: Page::Ready,
            progress: 0.0,
            glow: 0.0,
            game: true,
            console: false,
            can_install: true,
            hover: None,
            pressed: None,
            focus: None,
        },
        setup,
        dir,
        version,
        need_mb,
        note: String::new(),
        target: 0.0,
        child: null_mut(),
        tracking: false,
        result: 0,
    };
    app.check();
    app.paint();
    APP.with(|slot| *slot.borrow_mut() = Some(app));
    ShowWindow(window, SW_SHOWNORMAL);
    SetForegroundWindow(window);
    SetTimer(window, TIMER, 33, None);
    let mut message: MSG = zeroed();
    while GetMessageW(&mut message, null_mut(), 0, 0) > 0 {
        DispatchMessageW(&message);
    }
    UnregisterClassW(class.as_ptr(), module);
    APP.with(|slot| slot.borrow_mut().take()).map(|a| (a.result, a.dir))
}

/// Blocks until the window closes. Returns -1 when it could not be shown, otherwise
/// 0 (closed) or bits 1 = finished, 2 = play, 4 = game shortcut, 8 = console shortcut.
///
/// # Safety
/// Strings are NUL-terminated UTF-16; `out` holds `cap` UTF-16 units.
#[no_mangle]
pub unsafe extern "system" fn SkinRun(
    setup: *const u16,
    dir: *const u16,
    version: *const u16,
    need_mb: i32,
    out: *mut u16,
    cap: i32,
) -> i32 {
    let dpi = SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    let ole = OleInitialize(null()) >= 0;
    let result = std::panic::catch_unwind(|| {
        let (code, dir) = run(string(setup), string(dir), string(version), need_mb.max(0) as u64)?;
        let dir = wide(&dir);
        if code != 0 && dir.len() > cap as usize {
            return None;
        }
        if code != 0 {
            std::ptr::copy_nonoverlapping(dir.as_ptr(), out, dir.len());
        }
        Some(code)
    });
    if ole {
        OleUninitialize();
    }
    SetThreadDpiAwarenessContext(dpi);
    result.ok().flatten().unwrap_or(-1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paths_and_command() {
        assert_eq!(install_dir("D:\\"), "D:\\夜光花园");
        assert_eq!(install_dir("D:\\夜光花园"), "D:\\夜光花园");
        let line = command("C:\\a b\\s.exe", "D:\\x\\", 7);
        assert!(line.starts_with("\"C:\\a b\\s.exe\" /SP- /VERYSILENT /SUPPRESSMSGBOXES"));
        assert!(line.contains("/SKINWND=7 /DIR=\"D:\\x\" "));
        assert!(free_mb("C:\\no\\such\\folder").is_some());
    }

    /// Renders every page off screen; set SKIN_SHOTS to a folder to keep the images.
    #[test]
    fn pages_render() {
        for scale in [0.8, 1.0, 1.5] {
            let draw = Renderer::new(scale).unwrap();
            for page in [Page::Ready, Page::Busy, Page::Fail, Page::Install, Page::Confirm, Page::Stop, Page::Done] {
                let view = View {
                    page,
                    progress: 0.62,
                    glow: 1.0,
                    game: true,
                    console: false,
                    can_install: true,
                    hover: None,
                    pressed: None,
                    focus: (page == Page::Confirm).then_some(Hit::Resume),
                };
                let out = frame(&draw, &view, r"C:\Users\Player\AppData\Local\Programs\夜光花园", concat!("需要 412 MB，空间充足 · 版本 ", env!("CARGO_PKG_VERSION")));
                let alpha = |x: f32, y: f32| out.px[((y * scale) as i32 * out.w + (x * scale) as i32) as usize][3];
                assert_eq!(alpha(4.0, 4.0), 0, "the corner must stay see-through");
                assert_eq!(alpha(1000.0, 780.0), 0);
                // Clicks pass through transparent pixels, so buttons must be solid.
                for (hit, _, r) in buttons(page) {
                    let (x, y) = (r[0] + r[2] / 2.0, r[1] + r[3] / 2.0);
                    assert!(alpha(x, y) > 250, "{page:?} {hit:?}");
                    assert_eq!(draw.hit(page, (x * scale) as i32, (y * scale) as i32), Some(*hit));
                }
                if let Some(folder) = env::var_os("SKIN_SHOTS") {
                    let file = std::fs::File::create(Path::new(&folder).join(format!("{page:?}-{scale}.png"))).unwrap();
                    let mut png = png::Encoder::new(file, out.w as u32, out.h as u32);
                    png.set_color(png::ColorType::Rgba);
                    let data: Vec<u8> = out.px.iter().flat_map(|p| {
                        let a = (p[3] as u32).max(1);
                        let c = |v: u8| (v as u32 * 255 / a).min(255) as u8;
                        [c(p[2]), c(p[1]), c(p[0]), p[3]]
                    }).collect();
                    png.write_header().unwrap().write_image_data(&data).unwrap();
                }
            }
        }
    }
}

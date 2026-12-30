#![windows_subsystem = "windows"]
mod service;

use service::{origin, Service};
use std::{
    cell::Cell,
    env,
    io::{Read, Write},
    net::{Ipv4Addr, TcpStream},
    path::Path,
    rc::Rc,
    time::{Duration, Instant},
};
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoop},
    platform::run_return::EventLoopExtRunReturn,
    window::WindowBuilder,
};
use windows_sys::Win32::UI::WindowsAndMessaging::*;
use wry::{NewWindowResponse, WebContext, WebViewBuilder, WebViewBuilderExtWindows};

const TITLE: &str = "夜光花园 · 战斗管理中心";
const RUNTIME: &str = "请确认 Windows 已安装可用的 Microsoft Edge WebView2 Runtime。";

fn message(text: &str, flags: u32) -> i32 {
    let body: Vec<u16> = text.encode_utf16().chain([0]).collect();
    let name: Vec<u16> = TITLE.encode_utf16().chain([0]).collect();
    // SAFETY: the two NUL-terminated strings live through the synchronous call.
    unsafe { MessageBoxW(std::ptr::null_mut(), body.as_ptr(), name.as_ptr(), flags) }
}

// Headless packaging probe: no Tao window, webview, browser, shell, or dialogs.
fn probe(dir: &Path) -> i32 {
    if wry::webview_version().is_err() {
        return 21;
    }
    let Ok(service) = Service::start(dir) else {
        return 22;
    };
    let (host, secret) = service.url[7..].split_once("/#").unwrap();
    let port: u16 = host.split_once(':').unwrap().1.parse().unwrap();
    let Ok(mut socket) = TcpStream::connect((Ipv4Addr::LOCALHOST, port)) else {
        return 23;
    };
    if socket.set_read_timeout(Some(Duration::from_secs(15))).is_err() || write!(socket,
        "GET /api/state HTTP/1.1\r\nHost: {host}\r\nX-Garden-Token: {secret}\r\nConnection: close\r\n\r\n").is_err() {return 24;}
    let mut bytes = Vec::new();
    if socket.take(2_000_000).read_to_end(&mut bytes).is_err()
        || !bytes.starts_with(b"HTTP/1.1 200 ")
    {
        return 25;
    }
    0
}

fn window(dir: &Path) -> Result<(), &'static str> {
    wry::webview_version().map_err(|_| RUNTIME)?;
    let mut service = Service::start(dir)?;
    let local = format!("{}/", origin(&service.url).unwrap());
    let page = service.url.clone();
    let mut events = EventLoop::new();
    let icon = tao::window::Icon::from_rgba(include_bytes!("../../branding/console.rgba").to_vec(),64,64).ok();
    let window = WindowBuilder::new().with_window_icon(icon)
        .with_title(TITLE)
        .with_visible(false)
        .with_inner_size(LogicalSize::new(1320.0, 860.0))
        .with_min_inner_size(LogicalSize::new(780.0, 560.0))
        .build(&events)
        .map_err(|_| "无法创建管理窗口。")?;
    let cache = env::var_os("LOCALAPPDATA")
        .map(|v| Path::new(&v).join("NightGarden/WebView2"))
        .ok_or("缺少可写用户缓存目录。")?;
    let mut web = WebContext::new(Some(cache));
    let dirty = Rc::new(Cell::new(false));
    let signal = dirty.clone();
    let view = WebViewBuilder::new_with_web_context(&mut web)
        .with_url(&page)
        .with_incognito(true)
        .with_general_autofill_enabled(false)
        .with_browser_accelerator_keys(false)
        .with_default_context_menus(false)
        .with_additional_browser_args("--disable-background-networking")
        .with_background_color((12, 23, 31, 255))
        .with_navigation_handler(move |url| url == page || url == local)
        .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
        .with_document_title_changed_handler(move |text| signal.set(text.starts_with('*')))
        .build(&window)
        .map_err(|_| RUNTIME)?;
    window.set_visible(true);
    let mut lost = false;
    let mut next = Instant::now();
    events.run_return(|event, _, flow| {
        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                if !dirty.get()
                    || message(
                        "存在未保存的修改。确定关闭并放弃这些修改吗？",
                        MB_YESNO | MB_DEFBUTTON2 | MB_ICONWARNING,
                    ) == IDYES
                {
                    *flow = ControlFlow::Exit;
                    return;
                }
            }
            Event::WindowEvent {
                event: WindowEvent::Destroyed,
                ..
            } => {
                *flow = ControlFlow::Exit;
                return;
            }
            _ => {}
        }
        if Instant::now() >= next {
            if !service.alive() {
                lost = true;
                *flow = ControlFlow::Exit;
                return;
            }
            next = Instant::now() + Duration::from_secs(2);
        }
        *flow = ControlFlow::WaitUntil(next);
    });
    drop(view);
    if lost {
        return Err("本机管理服务异常退出，请重新启动。 ");
    }
    Ok(())
}

fn main() {
    let silent = env::args_os()
        .nth(1)
        .is_some_and(|arg| arg == "--self-check");
    let Ok(exe) = env::current_exe() else {
        std::process::exit(20)
    };
    let Some(dir) = exe.parent() else {
        std::process::exit(20)
    };
    if silent {
        std::process::exit(probe(dir));
    }
    let result = std::panic::catch_unwind(|| window(dir)).unwrap_or(Err("桌面组件初始化失败。"));
    if let Err(problem) = result {
        message(
            &format!("{problem}\n\n也可手动运行同目录的 start.cmd 使用浏览器版。"),
            MB_ICONERROR,
        );
        std::process::exit(1);
    }
}

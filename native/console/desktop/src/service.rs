//! One local server per window. Its only stdout record is a validated fragment URL.
use std::{
    io::{self, BufRead, BufReader, Read, Write},
    os::windows::{
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
        process::CommandExt,
    },
    path::Path,
    process::{Child, Command, Stdio},
    ptr::null,
    sync::mpsc,
    thread,
    time::Duration,
};
use windows_sys::Win32::System::{JobObjects::*, Threading::CREATE_NO_WINDOW};

fn job() -> io::Result<OwnedHandle> {
    // SAFETY: no name, no inheritable handle, and an exactly sized native structure.
    unsafe {
        let raw = CreateJobObjectW(null(), null());
        if raw.is_null() {
            return Err(io::Error::last_os_error());
        }
        let handle = OwnedHandle::from_raw_handle(raw);
        let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        if SetInformationJobObject(
            raw,
            JobObjectExtendedLimitInformation,
            (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
            std::mem::size_of_val(&limits) as u32,
        ) == 0
        {
            return Err(io::Error::last_os_error());
        }
        Ok(handle)
    }
}

pub fn origin(url: &str) -> Option<&str> {
    let (host, key) = url.split_once("/#")?;
    if key.len() != 48 || !key.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let s = host.strip_prefix("http://127.0.0.1:")?;
    let port = s.parse::<u16>().ok()?;
    (port > 0 && s == port.to_string()).then_some(host)
}

pub struct Service {
    child: Child,
    group: OwnedHandle,
    pub url: String,
}

impl Service {
    pub fn start(dir: &Path) -> Result<Self, &'static str> {
        const INCOMPLETE: &str = "请完整解压游戏和管理中心。";
        const START: &str = "无法启动本机管理服务，请检查端口权限、目录写入权限和文件完整性。";
        for file in [
            "node.exe",
            "desktop.mjs",
            "server.mjs",
            "gardenctl.exe",
            "public/index.html",
        ] {
            if !dir.join(file).is_file() {
                return Err(INCOMPLETE);
            }
        }
        let group = job().map_err(|_| START)?;
        let child = Command::new(dir.join("node.exe"))
            .current_dir(dir)
            .arg(dir.join("desktop.mjs"))
            .env_remove("NODE_OPTIONS")
            .env_remove("NODE_PATH")
            .env_remove("NODE_DEBUG")
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| START)?;
        let mut app = Self {
            child,
            group,
            url: String::new(),
        };
        // SAFETY: both owned handles stay alive through assignment.
        if unsafe { AssignProcessToJobObject(app.group.as_raw_handle(), app.child.as_raw_handle()) }
            == 0
        {
            return Err(START);
        }
        let output = app.child.stdout.take().ok_or(START)?;
        let (tx, rx) = mpsc::channel();
        thread::spawn(move || {
            let mut line = String::new();
            if BufReader::new(output.take(129))
                .read_line(&mut line)
                .is_ok()
            {
                let _ = tx.send(line);
            }
        });
        app.child
            .stdin
            .as_mut()
            .ok_or(START)?
            .write_all(b"start\n")
            .map_err(|_| START)?;
        let line = rx
            .recv_timeout(Duration::from_secs(26))
            .map_err(|_| START)?;
        let url = line.strip_suffix('\n').ok_or(START)?;
        origin(url).ok_or(START)?;
        app.url = url.to_owned();
        Ok(app)
    }

    pub fn alive(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
    }
}

impl Drop for Service {
    fn drop(&mut self) {
        drop(self.child.stdin.take());
        // The job is a final safety net, including crashes and an active simulation.
        if self.alive() {
            let _ = self.child.kill();
        }
        let _ = self.child.wait();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn strict_startup_origin() {
        let secret = "ab".repeat(24);
        assert_eq!(
            origin(&format!("http://127.0.0.1:65000/#{secret}")),
            Some("http://127.0.0.1:65000")
        );
        for host in [
            "localhost:30",
            "127.0.0.1:65536",
            "127.0.0.1:0",
            "127.0.0.1:00",
            "127.0.0.1:42@evil",
            "127.0.0.1:4/other",
        ] {
            assert!(origin(&format!("http://{host}/#{secret}")).is_none());
        }
        for key in ["", "xyz", &format!("{secret} "), &"!".repeat(48)] {
            assert!(origin(&format!("http://127.0.0.1:42/#{key}")).is_none());
        }
    }
}

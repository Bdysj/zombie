"""Click through the real installer on a hidden Windows desktop: nothing is ever shown.

Uses stand-in programs, a separate AppId and temporary menu/desktop folders.
"""
import argparse
import ctypes as C
from ctypes import wintypes as W
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
import time
import winreg

from build_installer import compile_setup

ID = "NightGarden.InstallerTest"
KEY = rf"Software\Microsoft\Windows\CurrentVersion\Uninstall\{ID}_is1"
DESKTOP = f"NightGardenTest{os.getpid()}"
BUTTONS = {"install": (560, 559), "browse": (794, 651), "cancel": (560, 688), "resume": (465, 650), "stop": (695, 650),
    "play": (475, 545), "finish": (705, 545), "console": (650, 646), "retry": (475, 587),
    "quit": (705, 587), "close": (815, 80)}
user = C.WinDLL("user32", use_last_error=True)
user.CreateDesktopW.restype = W.HANDLE
user.CreateDesktopW.argtypes = [W.LPCWSTR, C.c_void_p, C.c_void_p, W.DWORD, W.DWORD, C.c_void_p]
user.SetThreadDesktop.argtypes = [W.HANDLE]
user.FindWindowW.restype = W.HWND
user.SendMessageW.argtypes = [W.HWND, W.UINT, C.c_size_t, C.c_ssize_t]
user.PostMessageW.argtypes = [W.HWND, W.UINT, C.c_size_t, C.c_ssize_t]
user.GetWindowTextW.argtypes = [W.HWND, W.LPWSTR, C.c_int]
user.GetWindowRect.argtypes = [W.HWND, C.c_void_p]
user.SetProcessDpiAwarenessContext.argtypes = [C.c_void_p]


user.GetLayeredWindowAttributes.argtypes = [W.HWND, C.c_void_p, C.c_void_p, C.c_void_p]
user.IsWindowVisible.argtypes = [W.HWND]
user.GetClassNameW.argtypes = [W.HWND, W.LPWSTR, C.c_int]
SEEN, STRAY = set(), set()
# Windows draws its input-language indicator inside the active program when a desktop
# has no taskbar, as here.
EXPECTED = {"NightGardenSetup", "UAC Input Indicator", "UAC_InputIndicatorOverlayWnd"}

@C.WINFUNCTYPE(W.BOOL, W.HWND, W.LPARAM)
def inspect(hwnd, _):
    """Collect windows a user could see besides the shaped one."""
    name, r, alpha, flags = C.create_unicode_buffer(100), W.RECT(), W.BYTE(255), W.DWORD()
    user.GetClassNameW(hwnd, name, 100)
    if user.IsWindowVisible(hwnd) and user.GetWindowRect(hwnd, C.byref(r)):
        SEEN.add(name.value)
        clear = user.GetLayeredWindowAttributes(hwnd, None, C.byref(alpha), C.byref(flags)) and flags.value & 2 and not alpha.value
        if name.value not in EXPECTED and r.right > r.left and r.bottom > r.top and not clear:
            STRAY.add((name.value, r.left, r.top, r.right, r.bottom))
    return True


def until(check, what, seconds=60):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        user.EnumDesktopWindows(None, inspect, 0)
        if value := check():
            return value
        time.sleep(0.002)
    raise AssertionError(f"Timed out: {what}")


class Window:
    def __init__(self, setup, app, env, options="", kind="NightGardenSetup"):
        # subprocess has no lpDesktop, so start through CreateProcessW directly.
        class SI(C.Structure):
            _fields_ = [("cb", W.DWORD), ("r", W.LPWSTR), ("desktop", W.LPWSTR), ("title", W.LPWSTR),
                *((n, W.DWORD) for n in ("x", "y", "w", "h", "cx", "cy", "fill", "flags")),
                ("show", W.WORD), ("cb2", W.WORD), ("r2", C.c_void_p),
                *((n, W.HANDLE) for n in ("i", "o", "e"))]
        class PI(C.Structure):
            _fields_ = [("process", W.HANDLE), ("thread", W.HANDLE), ("pid", W.DWORD), ("tid", W.DWORD)]
        si, self.pi = SI(cb=C.sizeof(SI), desktop=DESKTOP), PI()
        line = C.create_unicode_buffer(f'"{setup}" /DIR="{app}" {options}')
        block = C.create_unicode_buffer("".join(f"{k}={v}\0" for k, v in env.items()) + "\0")
        kernel = C.WinDLL("kernel32", use_last_error=True)
        if not kernel.CreateProcessW(None, line, None, None, False, 0x400, block, None, C.byref(si), C.byref(self.pi)):
            raise C.WinError(C.get_last_error())
        self.kernel = kernel
        self.hwnd = until(lambda: user.FindWindowW(kind, None), "window")
        if kind == "NightGardenSetup":
            self.wait("夜光花园 安装")

    def title(self):
        text = C.create_unicode_buffer(100)
        user.GetWindowTextW(self.hwnd, text, 100)
        return text.value

    def wait(self, title):
        until(lambda: self.title() == title, f"{title!r}, still {self.title()!r}")

    def click(self, name):
        r = W.RECT()
        user.GetWindowRect(self.hwnd, C.byref(r))
        x, y = (round(v * (r.right - r.left) / 1120) for v in BUTTONS[name])
        for message in (0x200, 0x201, 0x202):  # move, button down, button up
            # Posted, because the folder dialog only returns once it closes.
            user.PostMessageW(self.hwnd, message, 0, y << 16 | x)

    def keys(self, *codes):
        for code in codes:
            user.PostMessageW(self.hwnd, 0x100, code, 0)

    def ended(self):
        until(lambda: self.kernel.WaitForSingleObject(W.HANDLE(self.pi.process), 0) == 0, "setup exit")


def registered():
    try:
        winreg.CloseKey(winreg.OpenKey(winreg.HKEY_CURRENT_USER, KEY))
        return True
    except FileNotFoundError:
        return False


def scenarios(tmp, setup, menu, desk):
    env = {**os.environ, "TEMP": str(tmp / "temp"), "TMP": str(tmp / "temp")}
    app = tmp / "安装 测试"
    game, console = app / "夜光花园.exe", app / "管理中心/管理中心.exe"
    links = lambda: sorted(p.stem for p in desk.iterdir())

    def uninstall():
        subprocess.run([app / "unins000.exe", "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"],
            check=True, env=env, creationflags=subprocess.CREATE_NO_WINDOW)
        until(lambda: not registered() and not game.exists(), "uninstall")

    w = Window(setup, app, env)
    w.click("close")
    w.ended()
    assert not app.exists() and not registered() and not links()
    print("ok  close before installing changes nothing")

    w = Window(setup, app, env)
    w.click("install")
    w.wait("夜光花园 正在安装")
    w.click("cancel")
    w.wait("夜光花园 停止安装？")
    w.click("resume")
    w.wait("夜光花园 正在安装")
    w.click("cancel")
    w.click("stop")
    w.wait("夜光花园 正在停止")
    w.ended()
    assert not game.exists() and not registered() and not links()
    print("ok  stopping rolls everything back")

    w = Window(setup, app, env)
    w.click("install")
    w.wait("夜光花园 安装完成")
    assert game.exists() and console.exists() and not links(), "links are only made on finish"
    w.click("finish")
    w.ended()
    assert links() == ["夜光花园"], links()
    assert len(list(menu.iterdir())) == 3
    print("ok  default finish adds only the game shortcut")

    (app / "garden.json").write_text("edited", "utf-8")
    w = Window(setup, app, env)
    # Sharing only reads blocks replacement just like a running program.
    lock = w.kernel.CreateFileW(str(game), 0x80000000, 1, None, 3, 0, None)
    assert lock not in (0, -1)
    w.click("install")
    w.wait("夜光花园 请先关闭游戏")
    w.kernel.CloseHandle(W.HANDLE(lock))
    w.click("retry")
    w.wait("夜光花园 安装完成")
    w.click("console")
    w.click("play")
    w.ended()
    until((app / "played.txt").exists, "game start in its own folder")
    assert links() == ["夜光花园", "管理中心"], links()
    assert (app / "garden.json").read_text("utf-8") == "edited"
    print("ok  busy game, retry, upgrade keeps settings, both shortcuts, play")

    uninstall()
    assert not links() and (app / "garden.json").read_text("utf-8") == "edited"
    print("ok  uninstall removes shortcuts and keeps settings")

    blocked = tmp / "file"
    blocked.write_text("not a folder")
    w = Window(setup, blocked / "x", env)
    w.click("install")
    w.wait("夜光花园 安装失败")
    w.click("quit")
    w.ended()
    assert not registered() and (tmp / "temp/NightGarden-setup.log").is_file()
    print("ok  failure is reported with a log")

    assert "NightGardenSetup" in SEEN and not STRAY, STRAY
    print("ok  no other window ever became visible; saw", sorted(SEEN))

    w = Window(setup, app, env)
    w.click("browse")
    dialog = until(lambda: user.FindWindowW("#32770", None), "folder dialog")
    user.PostMessageW(dialog, 0x111, 2, 0)  # its Cancel button
    until(lambda: not user.FindWindowW("#32770", None), "folder dialog closing")
    w.keys(0x0D)  # Enter: install
    w.wait("夜光花园 安装完成")
    w.keys(0x09, 0x09, 0x0D)  # Tab to Finish, Enter
    w.ended()
    assert links() == ["夜光花园"], links()
    print("ok  folder dialog opens and cancels; keyboard installs and finishes")

    w = Window(setup, app, env)
    w.click("install")
    w.wait("夜光花园 正在安装")
    w.click("cancel")
    w.wait("夜光花园 停止安装？")
    w.click("stop")
    w.ended()
    assert (app / "garden.json").read_text("utf-8") == "edited"
    print("ok  stopped update keeps settings; game still there:", game.exists(), "registered:", registered())

    w = Window(setup, app, env, "/CLASSIC=1", "TWizardForm")
    # Inno Setup recreates this window while starting, so look it up again.
    find = lambda: user.FindWindowW("TWizardForm", None)
    until(lambda: (h := find()) and user.IsWindowVisible(h), f"plain wizard, visible: {STRAY}")
    user.PostMessageW(find(), 0x10, 0, 0)
    confirm = until(lambda: user.FindWindowW("#32770", None), "exit question")
    user.PostMessageW(confirm, 0x111, 6, 0)  # Yes
    w.ended()
    print("ok  plain wizard is available")
    if registered():
        uninstall()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--iscc", type=Path,
        default=Path(os.environ["ProgramFiles(x86)"]) / "Inno Setup 6/ISCC.exe")
    args = parser.parse_args()
    assert not registered(), f"Left over from an earlier test: HKCU\\{KEY}"
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        tmp = Path(tmp).resolve()
        release, menu, desk = tmp / "release", tmp / "menu", tmp / "desk"
        root = release / "夜光花园"
        for folder in (root / "data", root / "管理中心", menu, desk, tmp / "temp"):
            folder.mkdir(parents=True)
        code = tmp / "game.rs"
        code.write_text('#![windows_subsystem="windows"]\nfn main(){std::fs::write("played.txt","ok").unwrap()}', "utf-8")
        rustc = shutil.which("rustc.exe") or Path.home() / ".cargo/bin/rustc.exe"
        subprocess.run([rustc, code, "-o", root / "夜光花园.exe"], check=True, creationflags=subprocess.CREATE_NO_WINDOW)
        shutil.copy(root / "夜光花园.exe", root / "管理中心/管理中心.exe")
        for name in ("使用指南.txt", "balance.txt", "garden.json", "skins.json", "管理中心/server.mjs"):
            (root / name).write_text(name, "utf-8")
        for n in range(60):  # Incompressible, so there is time to cancel.
            (root / f"data/{n}.bin").write_bytes(os.urandom(4 << 20))
        setup = compile_setup(release, args.iscc.resolve(strict=True), Id=ID, MenuDir=menu, DesktopDir=desk)

        user.SetProcessDpiAwarenessContext(-4)
        desktop = user.CreateDesktopW(DESKTOP, None, None, 0, 0x10000000, None)
        if not desktop:
            raise C.WinError(C.get_last_error())
        failure = []

        def work():
            try:
                if not user.SetThreadDesktop(desktop):
                    raise C.WinError(C.get_last_error())
                scenarios(tmp, setup, menu, desk)
            except BaseException as error:
                failure.append(error)
                log = tmp / "temp/NightGarden-setup.log"
                if log.is_file():
                    print(log.read_text("utf-8-sig", "replace")[-4000:])
                # Leave neither test processes nor the test registration behind.
                subprocess.run(["taskkill", "/F", "/T", "/IM", setup.name], capture_output=True,
                    creationflags=subprocess.CREATE_NO_WINDOW)
                if registered():
                    winreg.DeleteKey(winreg.HKEY_CURRENT_USER, KEY)

        thread = threading.Thread(target=work)
        thread.start()
        thread.join()
        if failure:
            raise failure[0]


if __name__ == "__main__":
    main()

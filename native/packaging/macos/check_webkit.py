"""Exercise the shipped Mac desktop service and WebKit on a clean temporary profile."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


def check(tmp, mount):
    app = mount / "夜光花园管理中心.app/Contents"
    res = app / "Resources"
    probe = tmp / "check-webkit"
    subprocess.run(["xcrun", "clang", "-fobjc-arc", "-fblocks", "-framework", "Cocoa",
                    "-framework", "WebKit", Path(__file__).with_suffix(".m"), "-o", probe], check=True)
    profile = tmp / "profile"
    profile.mkdir()
    shutil.copytree(res / "data", profile / "data")
    shutil.copyfile(res / "garden.json", profile / "garden.json")
    # Session URL stays in the pipe, never in a command line or build log.
    with subprocess.Popen([app / "MacOS/node", res / "desktop.mjs", profile], cwd=res,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE) as service:
        try:
            service.stdin.write(b"start\n")
            service.stdin.flush()
            subprocess.run([probe], stdin=service.stdout, check=True, timeout=90)
        finally:
            service.stdin.close()
            try:
                service.wait(timeout=10)
            except subprocess.TimeoutExpired:
                service.kill()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as work:
        tmp = Path(work).resolve()
        mount = tmp / "image"
        subprocess.run(["hdiutil", "attach", "-readonly", "-nobrowse", "-noautoopen",
                        "-mountpoint", mount, sys.argv[1]], check=True)
        try:
            check(tmp, mount)
        finally:
            subprocess.run(["hdiutil", "detach", mount], check=True)

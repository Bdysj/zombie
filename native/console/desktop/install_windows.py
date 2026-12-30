"""Add a native console to a fresh game package. Build entirely from the local cargo cache."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent


def cargo_path():
    rustup = Path.home() / ".cargo/bin/cargo.exe"
    return str(rustup) if rustup.is_file() else "cargo"


def licenses():
    meta = json.loads(subprocess.check_output([cargo_path(), "metadata", "--format-version", "1",
        "--filter-platform", "x86_64-pc-windows-msvc", "--locked", "--offline"], cwd=HERE))
    notices = ["夜光花园 · Windows desktop host · Open-source notices",
        "This host uses the system Microsoft Edge WebView2 Runtime, not a bundled browser.",
        "WebView2 SDK loader: Microsoft Corporation, https://aka.ms/webview2terms ."]
    for pkg in sorted(meta["packages"], key=lambda p: (p["name"], p["version"])):
        if not pkg["source"]:
            continue
        notices.append("\n### {name} {version} · {license} · {repository}".format(**pkg))
        root = Path(pkg["manifest_path"]).parent
        files = [p for p in sorted(root.iterdir()) if p.is_file() and
                 p.name.upper().startswith(("LICENSE", "LICENCE", "COPYING", "NOTICE", "COPYRIGHT"))]
        for file in files:
            notices.append(file.read_text(encoding="utf-8", errors="replace"))
    return "\n".join(notices).encode("utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", type=Path, help="fresh game folder after package.py")
    parser.add_argument("--target-dir", type=Path, default=HERE / "target")
    args = parser.parse_args()
    if sys.platform != "win32":
        parser.error("Run on x64 Windows with Rust MSVC and the Windows SDK.")
    game = args.game.resolve(strict=True)
    manager = (game / "管理中心").resolve(strict=True)
    if manager.parent != game or not (game / "garden.json").is_file():
        parser.error("Pass a complete, unpacked game folder, not the console directory.")
    for name in ("node.exe", "gardenctl.exe", "server.mjs", "public/index.html", "start.cmd"):
        if not (manager / name).is_file():
            parser.error(f"Missing {name}; run console/package.py first.")
    destinations = [manager / name for name in ("desktop.mjs", "Desktop-LICENSES.txt", "管理中心.exe")]
    if any(path.exists() or path.is_symlink() for path in destinations):
        parser.error("Refusing to overwrite an existing desktop installation.")
    target = args.target_dir.resolve()
    subprocess.run([cargo_path(), "build", "--locked", "--offline", "--release",
                    "--target-dir", str(target)], cwd=HERE, check=True)
    exe = target / "release/garden-desktop.exe"
    files = [(HERE / "desktop.mjs").read_bytes(), licenses(), exe.read_bytes()]
    for target, data in zip(destinations, files):
        with target.open("xb") as dst:
            dst.write(data)
    print("Windows desktop host installed; no runtime processes launched.")


if __name__ == "__main__":
    main()

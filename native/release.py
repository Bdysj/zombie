"""Build a fresh Windows game and desktop editor, without launching either."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
from zipfile import ZipFile, ZIP_DEFLATED

NATIVE = Path(__file__).resolve().parent


def run(*cmd, target=None):
    # gardenctl and the fast packer have their own well-known target directories.
    env = os.environ.copy()
    env.pop("CARGO_TARGET_DIR", None)
    if target is not None:
        env["CARGO_TARGET_DIR"] = str(target)
    subprocess.run(cmd, cwd=NATIVE, env=env, check=True, creationflags=subprocess.CREATE_NO_WINDOW)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path, help="New folder, relative to the working directory or absolute")
    parser.add_argument("--node", type=Path, default=shutil.which("node.exe"), help="Portable Node.js 22+ executable")
    parser.add_argument("--license", type=Path, help="Node license (default: LICENSE beside node.exe)")
    parser.add_argument("--mac-kit", action="store_true", help="Also include the offline Mac console source kit")
    args = parser.parse_args()
    if sys.platform != "win32" or not args.node:
        parser.error("Windows and a local Node.js distribution are required.")
    if os.path.lexists(args.out):
        parser.error("Destination exists. Use a new directory; existing releases are never replaced.")
    out = args.out.resolve()
    if any(p.parent == NATIVE and p.name.lower().startswith("dist-") for p in out.parents):
        parser.error("Refusing to write inside another release.")
    node = args.node.resolve(strict=True)
    license_file = args.license or node.with_name("LICENSE")
    if not args.license and not license_file.is_file() and node.parent.name.lower() == "bin":
        license_file = node.parent.parent / "LICENSE"
    if not license_file.is_file():
        parser.error("Missing Node.js license. Pass --license pointing to this Node distribution’s LICENSE.")
    license_file = license_file.resolve(strict=True)
    cargo = shutil.which("cargo.exe") or Path.home() / ".cargo/bin/cargo.exe"
    client_target = Path(os.environ.get("CARGO_TARGET_DIR", NATIVE / "target")).resolve()
    locked = ("--locked", "--offline")
    run(cargo, "build", *locked, "--manifest-path", "crates/sim/Cargo.toml", "--release", "--bin", "gardenctl")
    run(cargo, "build", *locked, "-p", "cook", "--profile", "fast", "--bin", "pack")
    run(cargo, "build", *locked, "-p", "client", "--release", "--features", "ship", target=client_target)

    # Reserve a new directory after compilation. Never ask pack to refresh an old data tree.
    out.mkdir(parents=True, exist_ok=False)
    game = out / "夜光花园"
    run(NATIVE / "target/fast/pack.exe", NATIVE.parent, "--no-build", "--to", out, target=client_target)
    run(sys.executable, "-B", "console/package.py", game, node, license_file)
    run(sys.executable, "-B", "console/desktop/install_windows.py", game)
    if args.mac_kit:
        run(sys.executable, "-B", "console/desktop/pack_mac.py", game, out / "管理中心-macOS构建包.zip")

    archive = out / "夜光花园-Windows.zip"
    with ZipFile(archive, "x", compression=ZIP_DEFLATED) as z:
        for path in sorted(game.rglob("*")):
            if path.is_file():
                z.write(path, path.relative_to(out).as_posix())
    with ZipFile(archive) as z:
        if (bad := z.testzip()) is not None:
            raise RuntimeError(f"Archive check failed: {bad}")
        print(f"Verified {len(z.namelist())} entries: {archive}")


if __name__ == "__main__":
    main()

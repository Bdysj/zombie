"""Build the shaped installer window, then compile setup.iss around a release.py output."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess

HERE = Path(__file__).resolve().parent
NATIVE = HERE.parents[1]
TARGET = "i686-pc-windows-msvc"  # Inno Setup loads 32-bit DLLs only.


def run(*cmd, **options):
    # A hidden console would swallow compiler errors, so relay them.
    done = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        creationflags=subprocess.CREATE_NO_WINDOW, **options)
    if done.returncode:
        raise SystemExit(done.stdout.decode(errors="replace"))


def compile_setup(release, iscc, **defines):
    cargo = shutil.which("cargo.exe") or Path.home() / ".cargo/bin/cargo.exe"
    env = {k: v for k, v in os.environ.items() if k != "CARGO_TARGET_DIR"}
    # Run in native/ so that its .cargo/config.toml links the C runtime statically.
    run(cargo, "build", "--locked", "--release", "--target", TARGET,
        "--manifest-path", HERE / "skin/Cargo.toml", cwd=NATIVE, env=env)
    size = sum(p.stat().st_size for p in (release / "夜光花园").rglob("*") if p.is_file())
    defines = {"ReleaseDir": release, "SkinDll": HERE / f"skin/target/{TARGET}/release/skin.dll",
        "NeedMB": (size >> 20) + 1, **defines}
    run(iscc, "/Qp", *(f"/D{k}={v}" for k, v in defines.items()), HERE / "setup.iss")
    return next(release.glob("NightGarden-*-setup.exe"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("release", type=Path, help="Folder created by release.py")
    parser.add_argument("--iscc", type=Path,
        default=Path(os.environ["ProgramFiles(x86)"]) / "Inno Setup 6/ISCC.exe")
    args = parser.parse_args()
    print(compile_setup(args.release.resolve(strict=True), args.iscc.resolve(strict=True)))


if __name__ == "__main__":
    main()

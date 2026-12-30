"""Assemble an offline Mac *source* kit. No customer profile or application binary is copied."""
import argparse
import json
import re
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

sys.dont_write_bytecode = True
from install_windows import cargo_path

HERE = Path(__file__).resolve().parent
SIM = HERE.parents[1] / "crates/sim"
TOP = "NightGarden-Mac/"
PUBLIC = ("workbench.js", "workbench.css", "skins.js", "skins.css", "providers.js", "providers.css", "studio.js", "studio.css", "logo.png", "app.js", "style.css", "index.html", "designer.js", "designer.css", "council.js", "council.css")
SERVICES = ("workbench.mjs", "skins.mjs", "providers.mjs", "server.mjs", "model.mjs", "designer.mjs", "council.mjs")
MAC = ("build-mac.command", "Info.plist", "main.m", "README.txt", "browser-mac.command", "browser-mac.mjs")


def files(game, cache):
    # Only known, immutable portrait IDs are selected from the game. The Mac
    # app generates garden.json via its locally built engine on first install.
    program = SIM / "target/release/gardenctl.exe"
    profile = json.loads(subprocess.check_output([program, "factory"], creationflags=subprocess.CREATE_NO_WINDOW))
    for row in profile["units"]:
        key = row["kind"]
        if not re.fullmatch("[a-z0-9_-]+", key):
            raise ValueError("Bad portrait identifier")
        filename = f"data/portraits/{key}.png"
        yield filename, game / filename
    for key in ["ember-pea","jade-wall","tide-bloom","comet-gourd","moon-bell","ash-walker","copper-guard","rift-miner","thunder-ram","dusk-hurler"]:
        filename = f"data/portraits/{key}.png"
        yield filename, game / filename
    yield "NightGarden.icns", HERE.parent / "branding/NightGarden.icns"
    yield "console/desktop.mjs", HERE / "desktop.mjs"
    for name in SERVICES:
        yield f"console/{name}", HERE.parent / name
    for name in PUBLIC:
        yield f"console/public/{name}", HERE.parent / "public" / name
    for name in MAC:
        yield name, HERE / "mac" / name
    for name in ("Cargo.toml", "Cargo.lock"):
        yield f"crates/sim/{name}", SIM / name
    for src in sorted((SIM / "src").rglob("*.rs")):
        yield "crates/sim/" + src.relative_to(SIM).as_posix(), src
    subprocess.run([cargo_path(), "vendor", "--offline", "--locked", "--versioned-dirs",
                    "--quiet", str(cache / "vendor")], cwd=SIM, stdout=subprocess.DEVNULL, check=True)
    for path in sorted((cache / "vendor").rglob("*")):
        if path.is_file():
            yield path.relative_to(cache).as_posix(), path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", type=Path, help="fresh release game folder for the factory portraits")
    parser.add_argument("archive", type=Path, help="new .zip destination")
    args = parser.parse_args()
    game = args.game.resolve(strict=True)
    if args.archive.suffix.lower() != ".zip" or args.archive.exists():
        parser.error("Provide a new .zip path; no existing file will be replaced.")
    cargo_config = b'[source.crates-io]\nreplace-with = "vendored-sources"\n[source.vendored-sources]\ndirectory = "vendor"\n'
    with TemporaryDirectory(prefix="garden-mac-") as tmp:
        kit = {".cargo/config.toml": cargo_config}
        for name, path in files(game, Path(tmp)):
            if path.is_symlink() or not path.is_file() or path.suffix.lower() in {".exe", ".dylib", ".dll"}:
                raise ValueError(f"Unexpected input: {path}")
            data = path.read_bytes()
            if name.endswith(".command"):
                data = data.replace(b"\r\n", b"\n")
            kit[name] = data
        with ZipFile(args.archive, "x") as z:
            for name, data in kit.items():
                entry = ZipInfo(TOP + name)
                entry.create_system = 3
                executable = name.endswith(".command")
                entry.external_attr = (0o100755 if executable else 0o100644) << 16
                z.writestr(entry, data, compress_type=ZIP_DEFLATED)
        with ZipFile(args.archive) as z:
            assert len(z.infolist()) == len(kit)
            assert all(z.read(TOP + name) == data for name, data in kit.items())
            print(f"Mac offline source: verified {len(kit)} files, {args.archive.stat().st_size} bytes")


if __name__ == "__main__":
    main()

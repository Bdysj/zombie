"""Build the two Apple Silicon apps and a verified DMG from fresh release binaries.
Run from the repository root after the native client (ship), pack and gardenctl builds:
python3 native/packaging/macos/package.py --version 0.6.0 --output dist
Requires Xcode command line tools and the official arm64 Node 22+ distribution.
"""
import argparse
import json
import os
from pathlib import Path
import platform
import plistlib
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
NATIVE = HERE.parents[1]
CONSOLE = NATIVE / "console"
DESKTOP = CONSOLE / "desktop"
RELEASE = NATIVE / "target/release"
CTL = NATIVE / "crates/sim/target/release/gardenctl"

# Reuse the offline Mac kit’s allowlists. Never collect a local installation or profile.
sys.dont_write_bytecode = True
sys.path.insert(0, str(DESKTOP))
from pack_mac import PUBLIC, SERVICES


def run(*args):
    subprocess.run(args, check=True)


def check_file(path):
    if path.is_symlink() or not path.is_file() or not path.stat().st_size:
        raise ValueError(f"Missing or unexpected release file: {path}")
    return path


def copy(src, dest):
    with check_file(src).open("rb") as source, dest.open("xb") as output:
        shutil.copyfileobj(source, output)


def check_binary(path):
    run("lipo", check_file(path), "-verify_arch", "arm64")
    # Fail before distribution if a Homebrew tool/library leaked into a binary.
    linked = subprocess.check_output(["otool", "-L", path], text=True)
    for line in linked.splitlines()[1:]:
        if not line.strip().startswith(("/usr/lib/", "/System/Library/")):
            raise ValueError(f"Unexpected dynamic dependency in {path.name}: {line}")


def factory(ctl, node):
    profile = subprocess.check_output([ctl, "factory"])
    if json.loads(subprocess.check_output([ctl, "validate"], input=profile)).get("ok") is not True:
        raise ValueError("Invalid factory configuration")
    skins = subprocess.check_output([node, "--input-type=module", "-e",
        "const {stock}=await import(process.argv[1]); console.log(JSON.stringify(stock()))",
        (CONSOLE / "skins.mjs").as_uri()])
    return profile, skins


def check_data(data, profile, skins):
    for file in ("fonts/NotoSansSC-Medium.ttf", "fonts/NotoSansSC-Black.ttf", "fonts/OFL.txt",
                 "arena/board.glb", "arena/garden.glb", "arena/tower-plants.glb", "arena/tower-zombies.glb"):
        check_file(data / file)
    if not any((data / "icons").glob("*.png")):
        raise ValueError("Missing game icons")
    models = {u["kind"] for u in json.loads(profile)["units"]}
    models.update(s["model"] for s in json.loads(skins)["items"])
    for name in sorted(models):
        if not re.fullmatch(r"[a-z0-9_-]+", name):
            raise ValueError("Invalid model identifier")
        check_file(data / "portraits" / f"{name}.png")
        model, = data.glob(f"*/{name}.glb")
        check_file(model)
        check_file(model.with_suffix(".cues.json"))


def sign(app, version, info):
    info.update(CFBundleShortVersionString=version, CFBundleVersion=os.getenv("GITHUB_RUN_NUMBER", "1"),
                LSMinimumSystemVersion="13.0", CFBundleIconFile="NightGarden.icns")
    plist = app / "Contents/Info.plist"
    plist.write_bytes(plistlib.dumps(info))
    run("plutil", "-lint", plist)
    check_binary(app / "Contents/MacOS" / info["CFBundleExecutable"])
    run("codesign", "--force", "--sign", "-", "--timestamp=none", app)
    run("codesign", "--verify", "--deep", "--strict", "--verbose=2", app)


def game(stage, version, node):
    run(RELEASE / "pack", NATIVE.parent, "--mac", "--no-build", "--to", stage)
    app = stage / "夜光花园.app"
    res = app / "Contents/Resources"
    info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
    if info["CFBundleShortVersionString"] != version:
        raise ValueError("Package version does not match the Rust workspace")
    profile, skins = factory(CTL, node)
    check_data(res / "data", profile, skins)
    for name, payload in (("garden.json", profile), ("skins.json", skins)):
        with (res / name).open("xb") as f:
            f.write(payload)
    iconset = stage.parent / "NightGarden.iconset"
    iconset.mkdir()
    for size in (16, 32, 128, 256, 512):
        for scale, suffix in ((1, ""), (2, "@2x")):
            pixels = str(size * scale)
            run("sips", "-z", pixels, pixels, CONSOLE / "branding/garden.png", "--out",
                iconset / f"icon_{size}x{size}{suffix}.png")
    run("iconutil", "-c", "icns", iconset, "-o", res / "NightGarden.icns")
    info["LSApplicationCategoryType"] = "public.app-category.strategy-games"
    sign(app, version, info)
    return res


def manager(stage, version, node, license_path, game_res):
    app = stage / "夜光花园管理中心.app"
    bin_dir = app / "Contents/MacOS"
    res = app / "Contents/Resources"
    bin_dir.mkdir(parents=True)
    (res / "public").mkdir(parents=True)
    run("xcrun", "clang", "-O2", "-arch", "arm64", "-mmacosx-version-min=13.0",
        "-fobjc-arc", "-fblocks", "-DNIGHT_GARDEN_BUNDLED_NODE", "-framework", "Cocoa",
        "-framework", "WebKit", "-framework", "UniformTypeIdentifiers",
        DESKTOP / "mac/main.m", "-o", bin_dir / "Garden")
    for name in SERVICES:
        copy(CONSOLE / name, res / name)
    for name in PUBLIC:
        copy(CONSOLE / "public" / name, res / "public" / name)
    copy(DESKTOP / "desktop.mjs", res / "desktop.mjs")
    copy(CONSOLE / "branding/NightGarden.icns", res / "NightGarden.icns")
    copy(game_res / "garden.json", res / "garden.json")
    shutil.copytree(game_res / "data/portraits", res / "data/portraits")
    copy(license_path, res / "Node-LICENSE.txt")
    # Preserve the official Node binary’s signature and JIT entitlements.
    for src, dest in ((node, bin_dir / "node"), (CTL, res / "gardenctl")):
        copy(src, dest)
        dest.chmod(0o755)
        if src == CTL:
            run("codesign", "--force", "--sign", "-", "--timestamp=none", dest)
        run("codesign", "--verify", "--strict", dest)
    run(bin_dir / "node", "--input-type=module", "-e", "await import(process.argv[1])",
        (res / "server.mjs").as_uri())
    sign(app, version, plistlib.loads((DESKTOP / "mac/Info.plist").read_bytes()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", required=True)
    parser.add_argument("--output", type=Path, default=Path("dist"))
    parser.add_argument("--node-license", type=Path, help="LICENSE for the exact Node release")
    args = parser.parse_args()
    if platform.system() != "Darwin" or platform.machine() != "arm64":
        parser.error("Build on an Apple Silicon Mac")
    if not re.fullmatch(r"[0-9]+[.][0-9]+[.][0-9]+", args.version):
        parser.error("Expected a numeric x.y.z version")
    out = args.output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    dmg = out / f"NightGarden-{args.version}-macos-arm64.dmg"
    if dmg.exists() or dmg.is_symlink():
        parser.error(f"Refusing to replace {dmg}")
    for key in ("NODE_OPTIONS", "NODE_PATH", "NODE_DEBUG"):
        os.environ.pop(key, None)
    node = Path(subprocess.check_output(["node", "-p", "process.execPath"], text=True).strip())
    license_path = check_file(args.node_license or node.parents[1] / "LICENSE")
    run(node, "-e", "if (process.arch !== 'arm64' || parseInt(process.versions.node) < 22) process.exit(1)")
    for binary in (node, CTL, RELEASE / "zombie", RELEASE / "pack"):
        check_binary(binary)
    with TemporaryDirectory(prefix=".nightgarden-", dir=out) as tmp:
        stage = Path(tmp) / "install"
        stage.mkdir()
        res = game(stage, args.version, node)
        manager(stage, args.version, node, license_path, res)
        copy(HERE / "安装说明.txt", stage / "安装说明.txt")
        (stage / "Applications").symlink_to("/Applications", target_is_directory=True)
        image = Path(tmp) / dmg.name
        run("hdiutil", "create", "-volname", f"NightGarden {args.version}", "-srcfolder", stage,
            "-fs", "HFS+", "-format", "UDZO", image)
        run("hdiutil", "verify", image)
        os.link(image, dmg)  # Same filesystem, atomic publication without overwriting.
    print(f"Verified {dmg} ({dmg.stat().st_size} bytes)")


if __name__ == "__main__":
    main()

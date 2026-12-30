"""Install the portable editor only into a freshly built Windows game folder.
Example: python console/package.py dist-next/夜光花园 path/to/node.exe path/to/LICENSE
Build the release sim gardenctl binary and run the regular game packer first.
"""
import json
from pathlib import Path
import shutil
import subprocess
import sys

source = Path(__file__).resolve().parent
target, node, license_path = [Path(arg).resolve(strict=True) for arg in sys.argv[1:]]
ctl = source.parent / "crates/sim/target/release/gardenctl.exe"
manager = target / "管理中心"
settings = target / "garden.json"
if not (target / "夜光花园.exe").is_file() or not (target / "data/portraits").is_dir():
    raise SystemExit("Select the unpacked game folder")
if any(p.exists() for p in [manager, settings, target / "skins.json", target / "管理数据", target / "使用指南.txt"]):
    raise SystemExit("Refusing to overwrite an existing installation")

def invoke(*args, data=None):
    return subprocess.run([str(arg) for arg in args], check=True, input=data, stdout=subprocess.PIPE, creationflags=subprocess.CREATE_NO_WINDOW).stdout

if int(invoke(node, "-p", "process.versions.node.split('.')[0]")) < 22:
    raise SystemExit("Use a portable Node.js 22+ distribution with its license")
if not license_path.is_file():
    raise SystemExit("Missing runtime license")
cfg = json.loads(invoke(ctl, "factory"))
profile = json.dumps(cfg, ensure_ascii=False, indent=2).encode("utf-8") + b"\n"
assert json.loads(invoke(ctl, "validate", data=profile))["ok"]
for row in cfg["units"]:
    assert (target / "data/portraits" / (row["kind"] + ".png")).is_file()
(manager / "public").mkdir(parents=True)
for file in ["server.mjs", "providers.mjs", "workbench.mjs", "skins.mjs", "public/workbench.js", "public/workbench.css", "public/skins.js", "public/skins.css", "public/providers.js", "public/providers.css", "public/studio.js", "public/studio.css", "public/logo.png", "model.mjs", "designer.mjs", "council.mjs", "public/council.js", "public/council.css", "public/designer.js", "public/designer.css", "public/index.html", "public/app.js", "public/style.css", "start.cmd"]:
    shutil.copyfile(source / file, manager / file)
shutil.copyfile(ctl, manager / "gardenctl.exe")
shutil.copyfile(node, manager / "node.exe")
shutil.copyfile(license_path, manager / "Node-LICENSE.txt")
shutil.copyfile(source / "guide.txt", target / "使用指南.txt")
shutil.copyfile(source / "lan.txt", target / "局域网联机说明.txt")
with settings.open("xb") as fp:
    fp.write(profile)
palette = invoke(node, "--input-type=module", "-e",
                 "const {stock}=await import(process.argv[1]); console.log(JSON.stringify(stock()))",
                 (source / "skins.mjs").resolve().as_uri())
skins = json.loads(palette)
for item in skins["items"]:
    assert (target / "data/portraits" / (item["model"] + ".png")).is_file()
with (target / "skins.json").open("xb") as fp:
    fp.write(palette)
print("Portable console installed; UTF-8 profile verified.")

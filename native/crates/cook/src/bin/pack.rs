//! pack <repo> [--to dist-next] [--no-build]: builds the players' version and puts it, with the newest art, into native/dist-next/.
//! Run it in native/: cargo run -p cook --profile fast --bin pack -- ..
use std::{fs, path::{Path, PathBuf}};
fn copy(from: &Path, to: &Path) -> std::io::Result<u64> { fs::create_dir_all(to.parent().unwrap())?; fs::copy(from, to).map_err(|e| std::io::Error::other(format!("{}: {e}", from.display()))) }
fn main() -> std::io::Result<()> {
    let repo = PathBuf::from(std::env::args().nth(1).expect("usage: pack <repo>")); let native = repo.join("native"); let art = repo.join("art"); let cooked = native.join("cooked").join(cook::VERSION);
    let mac = std::env::args().any(|a| a == "--mac"); let target = std::env::var_os("CARGO_TARGET_DIR").map_or(native.join("target"), PathBuf::from);
    // Native Apple Silicon builds use the ordinary host release directory.
    let cross_mac = mac && !cfg!(all(target_os = "macos", target_arch = "aarch64"));
    let to = std::env::args().skip_while(|a| a != "--to").nth(1).unwrap_or("dist-next".into()); let top = native.join(to).join(if mac { "夜光花园.app" } else { "夜光花园" }); let (exe, data) = if mac { (top.join("Contents/MacOS/zombie"), top.join("Contents/Resources/data")) } else { (top.join("夜光花园.exe"), top.join("data")) };
    if !std::env::args().any(|a| a == "--no-build") {
        let mut c = std::process::Command::new(std::env::var_os("CARGO").unwrap_or("cargo".into())); c.current_dir(&native).args(["build", "-p", "client", "--release", "--features", "ship"]); if cross_mac { c.args(["--target", "aarch64-apple-darwin"]); }
        if !c.status()?.success() { return Err(std::io::Error::other("the program does not build; the old package is untouched")); }
    }
    if mac {
        // Never update an existing (possibly signed) application in place.
        fs::create_dir_all(top.parent().unwrap())?;
        fs::create_dir(&top)?;
    }
    // a running game cannot be replaced: find out before anything is deleted
    if exe.is_file() { fs::OpenOptions::new().append(true).open(&exe).map_err(|e| std::io::Error::other(format!("close the game first ({}): {e}", exe.display())))?; }
    // only the data folder made by this program is replaced
    if data.join("arena").is_dir() { fs::remove_dir_all(&data)?; }
    let mut bytes = 0;
    for (side, id, src) in cook::list(&art.join("out")) { let c = cooked.join(&side).join(format!("{id}.glb")); cook::cook_file(&src, &c, true).map_err(std::io::Error::other)?; bytes += copy(&c, &data.join(&side).join(format!("{id}.glb")))?; copy(&src.with_extension("cues.json"), &data.join(&side).join(format!("{id}.cues.json")))?; }
    for n in cook::ARENA { let c = cooked.join("arena").join(format!("{n}.glb")); cook::cook_file(&art.join("out/arena").join(format!("{n}.glb")), &c, true).map_err(std::io::Error::other)?; bytes += copy(&c, &data.join("arena").join(format!("{n}.glb")))?; }
    for (from, name) in [("ui/fonts", "fonts"), ("ui/out/icons", "icons"), ("ui/out/portraits", "portraits")] { for e in fs::read_dir(art.join(from))? { let p = e?.path(); if p.is_file() { bytes += copy(&p, &data.join(name).join(p.file_name().unwrap()))?; } } }
    let balance = data.with_file_name("balance.txt");
    if !balance.exists() { bytes += copy(&native.join("balance.txt"), &balance)?; }
    let built = target.join(if cross_mac { "aarch64-apple-darwin/release/zombie" } else if mac { "release/zombie" } else { "release/zombie.exe" }); bytes += copy(&built, &exe)?;
    if mac { fs::write(top.join("Contents/Info.plist"), concat!("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\"><dict><key>CFBundleName</key><string>夜光花园</string><key>CFBundleExecutable</key><string>zombie</string><key>CFBundleIdentifier</key><string>local.zombie.garden</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>", env!("CARGO_PKG_VERSION"), "</string><key>LSMinimumSystemVersion</key><string>13.0</string><key>NSHighResolutionCapable</key><true/><key>NSLocalNetworkUsageDescription</key><string>用来和同一网络里的另一台电脑对战</string></dict></plist>\n"))?; }
    println!("{} ({:.0} MB)", top.display(), bytes as f64 / 1e6); Ok(())
}

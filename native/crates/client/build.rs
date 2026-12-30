fn main() {
    let icon = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../console/branding/garden.res");
    println!("cargo:rerun-if-changed={}", icon.display());
    if std::env::var("TARGET").unwrap().ends_with("windows-msvc") {
        println!("cargo:rustc-link-arg-bins={}", icon.display());
    }
}
//! cook <art/out> <cooked folder>: brings every character up to date at shipping quality.
fn main() {
    let a: Vec<String> = std::env::args().collect();
    if a.len() != 3 { eprintln!("usage: cook <art/out> <native/cooked>"); std::process::exit(2); }
    let out = std::path::Path::new(&a[2]).join(cook::VERSION);
    let mut bad = 0;
    for (side, id, src) in cook::list(std::path::Path::new(&a[1])) {
        let t = std::time::Instant::now();
        match cook::cook_file(&src, &out.join(&side).join(format!("{id}.glb")), true) {
            Ok(true) => println!("{side}/{id} cooked in {:.2} s", t.elapsed().as_secs_f32()),
            Ok(false) => println!("{side}/{id} up to date"),
            Err(e) => { bad += 1; eprintln!("FAILED {e}"); }
        }
        let cues = src.with_extension("cues.json");
        if cues.exists() && std::fs::copy(&cues, out.join(&side).join(format!("{id}.cues.json"))).is_err() { bad += 1; eprintln!("FAILED to copy {}", cues.display()); }
    }
    for n in cook::ARENA { let src = std::path::Path::new(&a[1]).join("arena").join(format!("{n}.glb")); match cook::cook_file(&src, &out.join("arena").join(format!("{n}.glb")), true) { Ok(new) => println!("arena/{n} {}", if new { "cooked" } else { "up to date" }), Err(e) => { bad += 1; eprintln!("FAILED {e}"); } } }
    std::process::exit((bad > 0) as i32);
}

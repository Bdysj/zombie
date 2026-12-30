//! The game client. Without arguments it opens the game; `view` and `shot` are the character viewer.
#![cfg_attr(feature = "ship", windows_subsystem = "windows")]
mod bench;
mod game;
mod shell;
mod viewer;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let code = match args.first().map(String::as_str) {
        Some("view" | "shot") => viewer::run(&args),
        Some("workbench") => game::workbench::run(&args[1..]),
        Some(m @ ("play" | "film" | "bench" | "soak")) => game::run(m, &args[1..]),
        Some("help" | "--help" | "-h") => { println!("{}\n\n{}", game::HELP, viewer::HELP); 0 }
        _ => game::run("play", &args),
    };
    std::process::exit(code);
}

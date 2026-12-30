//! Runs every case of art/ui/input-cases.json against the state machine.
//! Commands must match exactly. Listed effects must appear in that order; others may come in between.
//! `light` goes out with every step, so it is compared only in cases that list them.

use sim::battle::Event;
use sim::board::{Cell, LINE_X, Side, Tower, row_y};
use sim::data::Kind;
use sim::fx::V2;
use ui::night::{Ending, Night};
use ui::*;

const FAR: Ground = [-9.0, 6.0];
/// Stands for "the same mouse position seen by a camera that moved".
const MOVED_CAMERA: Ground = [99.0, 99.0];

struct Desk {
    phase: Phase, lan: bool, foe_ready: bool, paused: bool, hand: usize, cores: u8, bench: usize, units: Vec<UnitView>, same: Vec<String>, core_fits: bool,
    refuse: Vec<(String, Reason)>, undo: Undo, history: usize, gap: Vec<u8>, breach: Vec<(u8, i32)>, after_place: Option<Vec<(u8, i32)>>,
    before_place: Vec<(u8, i32)>, trial: Option<(Spot, Vec<(u8, i32)>)>, slow: bool, dear: Vec<String>,
}

impl Table for Desk {
    fn phase(&self) -> Phase { self.phase }
    fn night(&self) -> u8 { 5 }
    fn lan(&self) -> bool { self.lan }
    fn foe_ready(&self) -> bool { self.foe_ready }
    fn paused(&self) -> bool { self.paused }
    fn hand(&self) -> usize { self.hand }
    fn cores(&self) -> u8 { self.cores }
    fn bench(&self) -> usize { self.bench }
    fn units(&self) -> &[UnitView] { &self.units }
    fn can_star(&self, with: Held, unit: u16) -> bool {
        let has = |s: String| self.same.contains(&s);
        let fits = if with == Held::Core { self.core_fits } else { has(with.to_string()) && has(format!("unit:{unit}")) };
        fits && self.units.iter().any(|u| u.id == unit && u.star < 5 && !u.bud)
    }
    fn allows(&self, c: &Command) -> Result<(), Reason> {
        let text = c.to_string();
        if let Some((_, r)) = self.refuse.iter().find(|(what, _)| text.contains(what.as_str())) {
            return Err(*r);
        }
        Ok(())
    }
    fn dear(&self, h: Held) -> bool { self.dear.contains(&h.to_string()) || self.units.iter().any(|u| h == Held::Unit(u.id) && (u.star == 5 || u.bud)) }
    fn undo(&self) -> Undo { if self.undo == Undo::Nothing && self.history > 0 { Undo::Yes } else { self.undo } }
    fn open_rows(&self) -> Vec<u8> { self.gap.clone() }
    fn breaches(&self, with: Option<(Held, Spot)>) -> Option<Vec<(u8, i32)>> {
        match (&self.trial, with) {
            (Some((at, rows)), Some((_, s))) if *at == s => Some(rows.clone()),
            _ => Some(self.breach.clone()),
        }
    }
    fn preview_ready(&self, _: Held, _: Spot) -> bool { !self.slow }
    fn toggle(&self, _: Toggle) -> bool { false }
    fn slider(&self, _: Slider, px: Px) -> f32 { px[0] / 1000.0 }
}

fn cell(s: &str) -> Cell {
    let (c, r) = s.split_once(',').unwrap();
    Cell::new(c.parse().unwrap(), r.parse().unwrap())
}
fn metres(c: Cell, side: Side) -> Ground { ui::desk::metres(c.center(side)) }
fn ground(s: &str) -> Ground {
    let (x, z) = s.split_once(',').unwrap();
    [x.parse().unwrap(), z.parse().unwrap()]
}
fn id(s: &str) -> u16 { s.trim_start_matches("unit:").parse().unwrap() }
fn reason(s: &str) -> Reason { match s { "light" => Reason::Light, "bench" => Reason::Bench, _ => Reason::Other } }

struct Run {
    desk: Desk, hands: Hands, night: Night, commands: Vec<String>, effects: Vec<String>, line_strikes: bool, ending: Ending, px: Px, now: Ms, ground: Option<Ground>, hit: Hit,
}

impl Run {
    fn new(given: &str) -> Run {
        let unit = |id: u16, col, row, mine| { let c = Cell::new(col, row); UnitView { id, mine, at: metres(c, if mine { Side::Plants } else { Side::Zombies }), cell: c, star: 3, bud: false } };
        let mut d = Desk {
            phase: Phase::Place, lan: false, foe_ready: false, paused: false, hand: 5, cores: 0, bench: 0, same: vec![], core_fits: false, refuse: vec![], undo: Undo::Nothing, history: 0, gap: vec![],
            breach: vec![], after_place: None, before_place: vec![], trial: None, slow: false, dear: vec![],
            units: vec![unit(7, 3, 2, true), unit(8, 1, 3, true), unit(9, 4, 4, true), unit(10, 2, 4, true), unit(21, 2, 3, false)],
        };
        let mut run = Run { night: Night::new(Side::Plants), hands: Hands::default(), commands: vec![], effects: vec![], line_strikes: given.contains("cross-rule=tower"), px: [0.0; 2], now: 0, ground: None, hit: Hit::Nothing,
            ending: Ending { cleared: None, lost_mine: 0, lost_foe: 0, bonus: 0, line_strikes: given.contains("cross-rule=tower") }, desk: Desk { units: vec![], same: vec![], refuse: vec![], gap: vec![], breach: vec![], after_place: None, before_place: vec![], trial: None, dear: vec![], ..d_empty() } };
        let points = if run.line_strikes { 1 } else { 0 };
        let rows = |s: &str| -> Vec<(u8, i32)> { s.split(',').filter_map(|r| r.strip_prefix("row:")).map(|r| (r.parse().unwrap(), points)).collect() };
        let mut words = given.split_whitespace();
        let mut trainer = false;
        let mut pick = None;
        while let Some(w) = words.next() {
            let (key, v) = w.split_once('=').unwrap_or((w, ""));
            match (key, v) {
                ("at", _) => {
                    let (u, c) = words.next().unwrap().split_once('=').unwrap();
                    let c = cell(&c[5..]);
                    let x = d.units.iter_mut().find(|x| x.id == id(u)).unwrap();
                    (x.cell, x.at) = (c, metres(c, Side::Plants));
                }
                ("if", _) => {
                    let c = cell(&words.next().unwrap()[5..]);
                    d.trial = Some((Spot::Cell(c), rows(words.next().unwrap().split_once('=').unwrap().1)));
                }
                ("phase", p) => d.phase = match p { "draft" => Phase::Draft, "battle" => Phase::Battle, "towerhit" => Phase::TowerHit, "result" => Phase::Result, _ => panic!("{p}") },
                ("mode", m) => d.lan = m == "lan",
                ("hand", n) => d.hand = n.parse().unwrap(),
                ("bench", n) => d.bench = n.parse().unwrap(),
                ("dear", h) => d.dear.push(h.into()),
                ("core", n) => (d.cores, d.core_fits) = (n.parse().unwrap(), true),
                ("poor", card) => d.refuse.push((format!("place {card}"), Reason::Light)),
                ("full", _) => d.refuse.push(("place".into(), Reason::Full)),
                ("offered", _) => d.refuse.push(("offer".into(), Reason::Other)),
                ("illegal", x) => { let (at, why) = x.rsplit_once(':').unwrap(); d.refuse.push((at.into(), reason(why))); }
                ("bud", u) => d.units.iter_mut().find(|x| x.id == id(u)).unwrap().bud = true,
                ("cross-rule", _) => {}
                ("star4", u) => d.units.iter_mut().find(|x| x.id == id(u)).unwrap().star = 4,
                ("star5", u) => d.units.iter_mut().find(|x| x.id == id(u)).unwrap().star = 5,
                ("star", u) => { let (u, n) = u.rsplit_once(':').unwrap(); d.units.iter_mut().find(|x| x.id == id(u)).unwrap().star = n.parse().unwrap(); }
                ("same", list) => d.same = list.split(',').map(String::from).collect(),
                ("history", "draw") => {}
                ("history", "bud") => if d.lan { d.undo = Undo::No(Reason::Bud) } else { d.history = 1 },
                ("history", n) => d.history = n.parse().unwrap(),
                ("slow-preview", _) => d.slow = true,
                ("gap", r) => d.gap = rows(r).iter().map(|r| r.0).collect(),
                ("breach", r) => d.breach = rows(r),
                ("after-place-breach", r) => d.after_place = Some(rows(r)),
                ("broken", r) => { let row = rows(r)[0].0; run.night.see(&Event::LineCrossed { unit: 20, tower: Tower::of_row(row), damage: 0, at: V2::new(LINE_X, row_y(row)) }); }
                ("foe-ready", "") => d.foe_ready = true,
                // Somebody of the other side is ready: the table never tells the hands.
                ("foe-ready", _) => {}
                ("trainer" | "trainer-open", _) => trainer = true,
                ("pick", p) => { let (k, s) = p.split_once(':').unwrap(); pick = Some(Pick { kind: Kind::from_id(k).unwrap(), star: s.parse().unwrap() }); }
                ("paused", _) => d.paused = true,
                ("cleared", w) => run.ending.cleared = Some(if w == "mine" { Side::Plants } else { Side::Zombies }),
                ("lost", l) => { let n = |k: &str| l.split(',').find_map(|x| x.strip_prefix(k)).unwrap().parse().unwrap(); (run.ending.lost_mine, run.ending.lost_foe) = (n("mine:"), n("foe:")); }
                ("bonus", n) => run.ending.bonus = n.parse().unwrap(),
                _ => panic!("given: {w}"),
            }
        }
        run.desk = d;
        // Things that were so before the case begins leave no trace in it.
        run.hands.update(0, In::Leave, &Quiet(&run.desk));
        if trainer { run.hands.update(0, In::TrainerGranted, &Quiet(&run.desk)); }
        if pick.is_some() { run.hands.update(0, In::Pick(pick), &Quiet(&run.desk)); }
        run
    }

    fn send(&mut self, e: In) {
        for o in self.hands.update(self.now, e, &self.desk) {
            match o {
                Out::Show(e) => self.effects.push(e.to_string()),
                Out::Do(c) => { self.commands.push(c.to_string().replace("99.0,99.0", "reproject")); self.apply(c); }
            }
        }
    }

    /// What the rules would do with it, as far as a case can notice.
    fn apply(&mut self, c: Command) {
        let d = &mut self.desk;
        if let Command::Place { cell, .. } = c {
            // Somebody stands there now, and the pointer rests on him.
            d.units.push(UnitView { id: 90, mine: true, at: metres(cell, Side::Plants), cell, star: 1, bud: false });
            self.hit = Hit::Unit(90);
        }
        match c {
            Command::Place { .. } | Command::Move { .. } | Command::Swap { .. } | Command::StarUp { .. } | Command::Replace { .. } | Command::Reserve { .. } | Command::Recall { .. } | Command::Return { .. } | Command::Sell { .. } | Command::SellBench { .. } | Command::SellHand { .. } => {
                d.history += 1;
                if let Some(b) = d.after_place.clone() { d.before_place = std::mem::replace(&mut d.breach, b); }
            }
            Command::Undo => { d.history -= 1; if d.after_place.is_some() { d.breach = std::mem::take(&mut d.before_place); } }
            Command::Keep { .. } => d.phase = Phase::Place,
            Command::Discard { .. } => d.hand -= 1,
            Command::Skip => d.phase = Phase::Result,
            Command::Pause => d.paused = true,
            Command::Resume => d.paused = false,
            Command::SetStar { unit, star } => d.units.iter_mut().find(|u| u.id == unit).unwrap().star = star,
            _ => {}
        }
    }

    fn hit(&self, s: &str) -> (Hit, Option<Ground>) {
        let (k, v) = s.split_once(':').unwrap_or((s, ""));
        match (k, v) {
            ("hand", n) => (Hit::Hand(n.parse().unwrap()), Some(FAR)),
            ("bench", n) => (Hit::Bench(n.parse().unwrap()), Some(FAR)),
            ("draft", n) => (Hit::Draft(n.parse().unwrap()), Some(FAR)),
            ("furnace", _) => (Hit::Furnace, Some(FAR)),
            ("core", _) => (Hit::Core, Some(FAR)),
            ("cell", c) => (Hit::Cell(cell(c)), Some(metres(cell(c), Side::Plants))),
            ("foe", c) => (Hit::FoeCell(cell(c)), Some(metres(cell(c), Side::Zombies))),
            ("unit", u) => (Hit::Unit(id(u)), self.desk.units.iter().find(|x| x.id == id(u)).map(|x| x.at)),
            ("tower", _) => (Hit::MyMainTower, Some(FAR)),
            ("outside", _) => (Hit::Outside, Some(FAR)),
            ("dawnbar", _) => (Hit::Nothing, None),
            ("panel", _) => (Hit::Panel, None),
            ("button", "go") => (Hit::Button(Button::Go), None),
            ("toggle", "light") => (Hit::Toggle(Toggle::Light), None),
            ("head", k) => (Hit::Head(Kind::from_id(k).unwrap()), None),
            ("star", n) => (Hit::Star(n.parse().unwrap()), None),
            ("slider", "speed") => (Hit::Slider(Slider::Speed), None),
            _ => panic!("target {s}"),
        }
    }

    fn go(&mut self, target: &str, extra: Option<&str>) {
        let (hit, mut g) = self.hit(target);
        // A new target is far away on the screen, so the way there is a drag.
        self.px = [self.px[0] + 100.0, self.px[1]];
        match extra {
            Some(x) if x.contains(',') => g = Some(ground(x)),
            Some(x) => self.px = [x.parse::<f32>().unwrap() * 1000.0, 0.0],
            None => {}
        }
        self.point(hit, g);
    }

    fn point(&mut self, hit: Hit, g: Option<Ground>) {
        (self.hit, self.ground) = (hit, g.or(self.ground));
        self.send(In::Point { px: self.px, hit, ground: g });
    }

    fn key(&mut self, name: &str, down: bool, repeat: bool) {
        let (mods, name) = name.rsplit_once('+').unwrap_or(("", name));
        let key = match name {
            "V" => Key::V, "P" => Key::P, "R" => Key::R, "Z" => Key::Z, "Enter" => Key::Enter, "Esc" => Key::Esc, "Tab" => Key::Tab, "F1" => Key::F1, "Period" => Key::Period,
            n => Key::Digit(n.trim_start_matches("Num").parse().unwrap()),
        };
        self.send(if down { In::KeyDown { key, repeat, ctrl: mods == "Ctrl", alt: mods == "Alt" } } else { In::KeyUp(key) });
    }

    fn fight(&mut self, e: Event) {
        let shown = self.night.see(&e);
        self.effects.extend(shown.iter().map(|x| x.to_string()));
    }

    fn step(&mut self, s: &str) {
        let w: Vec<&str> = s.split_whitespace().collect();
        self.now = w[0].parse().unwrap();
        self.send(In::Point { px: self.px, hit: self.hit, ground: self.ground });
        match (w[1], &w[2..]) {
            ("down", []) => self.send(In::Down),
            ("down", [t, rest @ ..]) => { self.go(t, rest.first().copied()); self.send(In::Down); }
            ("up", _) => self.send(In::Up),
            ("click", [t]) => { self.go(t, None); self.send(In::Down); self.send(In::Up); }
            ("drag", [n]) => { self.px[0] += n.parse::<f32>().unwrap(); self.point(self.hit, None); }
            ("over", [t, rest @ ..]) => self.go(t, rest.first().copied()),
            ("ground", [g]) => { self.px[0] += 100.0; self.point(Hit::Nothing, Some(ground(g))); }
            ("camera", _) => self.point(self.hit, Some(MOVED_CAMERA)),
            ("near", pairs) => {
                // The units come to the pointer, each from another direction.
                for (i, p) in pairs.chunks(2).enumerate() {
                    let far = p[1].parse::<f32>().unwrap() * CELL_M;
                    let turn = i as f32 * 2.0;
                    self.desk.units.iter_mut().find(|u| u.id == id(p[0])).unwrap().at = [3.0 + far * turn.cos(), 3.0 + far * turn.sin()];
                }
                self.px[0] += 10.0;
                self.point(Hit::Outside, Some([3.0, 3.0]));
            }
            ("rdown", _) => self.send(In::RightDown),
            ("key", [k]) => { self.key(k, true, false); self.key(k, false, false); }
            ("keydown", [k]) => self.key(k, true, false),
            ("keyup", [k]) => self.key(k, false, false),
            ("repeat", [k]) => self.key(k, true, true),
            ("wheel", [n]) => self.send(In::Wheel(n.parse().unwrap())),
            ("blur", _) => self.send(In::Blur),
            ("leave", _) => self.send(In::Leave),
            // Results are fetched by the table; one for a place left long ago changes nothing.
            ("step" | "tick" | "focus" | "resize" | "result", _) => {}
            ("enter", _) => { let shown = self.night.end(self.ending); self.effects.extend(shown.iter().map(|x| x.to_string())); }
            ("event", ["timeup"]) => self.send(In::TimeUp),
            ("event", ["foe-bud"]) => self.send(In::FoeBud),
            ("event", ["ace-dead", _]) => self.fight(Event::LightOut { side: Side::Plants, steps: None }),
            ("event", ["emerge", u, _]) => self.fight(Event::Emerge { unit: id(u), at: V2::new(0, 0) }),
            ("event", ["cross", u, row, rest @ ..]) => {
                let row: u8 = row[4..].parse().unwrap();
                let damage = rest.get(1).map_or(0, |n| n.parse().unwrap());
                self.fight(Event::LineCrossed { unit: id(u), tower: Tower::of_row(row), damage, at: V2::new(LINE_X, row_y(row)) });
                if damage == 0 { self.fight(Event::Frenzied { unit: id(u) }); }
            }
            _ => panic!("step {s}"),
        }
        self.send(In::Tick);
        if self.desk.phase == Phase::Battle { self.send(In::Step); }
    }
}

fn d_empty() -> Desk {
    Desk { phase: Phase::Place, lan: false, foe_ready: false, paused: false, hand: 0, cores: 0, bench: 0, units: vec![], same: vec![], core_fits: false, refuse: vec![], undo: Undo::Nothing, history: 0, gap: vec![],
        breach: vec![], after_place: None, before_place: vec![], trial: None, slow: false, dear: vec![] }
}

/// The same table before anything red is known, so that the first effects fall into the case itself.
struct Quiet<'a>(&'a Desk);
impl Table for Quiet<'_> {
    fn phase(&self) -> Phase { self.0.phase() } fn night(&self) -> u8 { self.0.night() } fn lan(&self) -> bool { self.0.lan() } fn foe_ready(&self) -> bool { self.0.foe_ready() }
    fn paused(&self) -> bool { self.0.paused() } fn hand(&self) -> usize { self.0.hand() } fn cores(&self) -> u8 { self.0.cores() } fn units(&self) -> &[UnitView] { self.0.units() } fn bench(&self) -> usize { self.0.bench() }
    fn can_star(&self, w: Held, u: u16) -> bool { self.0.can_star(w, u) } fn allows(&self, c: &Command) -> Result<(), Reason> { self.0.allows(c) } fn undo(&self) -> Undo { self.0.undo() } fn dear(&self, h: Held) -> bool { self.0.dear(h) }
    fn open_rows(&self) -> Vec<u8> { vec![] } fn breaches(&self, _: Option<(Held, Spot)>) -> Option<Vec<(u8, i32)>> { None } fn preview_ready(&self, h: Held, s: Spot) -> bool { self.0.preview_ready(h, s) }
    fn toggle(&self, t: Toggle) -> bool { self.0.toggle(t) } fn slider(&self, s: Slider, p: Px) -> f32 { self.0.slider(s, p) }
}

/// Listed effects in order; `no-x` forbids, `x once` counts.
fn effects_match(want: &str, got: &[String]) -> Result<(), String> {
    let mut from = 0;
    for w in want.split("; ").filter(|w| !w.is_empty()) {
        let banned = |start: &[&str]| got.iter().find(|g| start.iter().any(|s| g.starts_with(s))).map_or(Ok(()), |g| Err(format!("must not show \"{g}\"")));
        match w {
            "no-lines" => banned(&["preview"])?,
            "no-number" => banned(&["toll"])?,
            "no-bonus" => banned(&["bonus"])?,
            "no-word win,lose" => banned(&["word win", "word lose"])?,
            _ => {
                let (w, once) = w.strip_suffix(" once").map_or((w, false), |w| (w, true));
                if once && got.iter().filter(|g| *g == w).count() != 1 { return Err(format!("\"{w}\" must come once")); }
                let i = got[from..].iter().position(|g| g == w).ok_or(format!("missing \"{w}\""))?;
                from += i + 1;
            }
        }
    }
    Ok(())
}

#[test]
fn every_case_of_the_list() {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../art/ui/input-cases.json");
    let list: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(path).expect(path)).unwrap();
    let mut bad = vec![];
    let list = list.as_array().unwrap();
    for c in list {
        let s = |k: &str| c[k].as_str().unwrap_or("").to_string();
        let mut run = Run::new(&s("given"));
        for step in s("steps").split("; ") { run.step(step); }
        let want: Vec<String> = c["commands"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().into()).collect();
        let steady = |x: &String| x.starts_with("light ");
        let with_light = want.iter().any(steady);
        let got: Vec<String> = run.commands.iter().filter(|x| with_light || !steady(x)).cloned().collect();
        let state = run.hands.state();
        let state_ok = match s("state").as_str() { "not-snapped" => !state.starts_with("snap"), w => w == state };
        let fx = effects_match(&s("effect"), &run.effects);
        if got != want || !state_ok || fx.is_err() {
            bad.push(format!("{} {}\n   commands want {want:?}\n            got  {got:?}\n   state    want {}  got {state}\n   effects  {} | got {:?}", s("id"), s("what"), s("state"), fx.err().unwrap_or("ok".into()), run.effects));
        }
    }
    println!("{} of {} cases pass", list.len() - bad.len(), list.len());
    assert!(bad.is_empty(), "{} of {} fail\n{}", bad.len(), list.len(), bad.join("\n"));
}

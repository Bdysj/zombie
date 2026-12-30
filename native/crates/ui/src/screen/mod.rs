//! Everything the player sees on top of the field, and the way from mouse and keys to orders.
//!
//! Order in a frame: `listen` turns input into orders (Flow::Ui), the rules advance, `learn` takes in what
//! happened, then the panels and the marks on the ground are brought up to date.
mod bonds;
mod runes;
mod burn;
mod cursor;
mod feedback;
mod furnace;
mod ceremony;
mod ground;
mod halo;
mod hud;
mod lan;
mod pacts;
mod report;
pub mod kit;
pub mod wardrobe;
pub use hud::Parts;
pub use lan::LobbyPreview;

use crate::desk::{Bars, Desk, cell_at, foe_id, sale_quote, to_toys};
use crate::seat::Seat;
use crate::story::{Line, Teller};
use crate::types::{Command, Effect, Hit, In, Key, Out, *};
use bevy::{ecs::system::SystemParam, input::{ButtonState, keyboard::KeyboardInput, mouse::{MouseButtonInput, MouseWheel}}, prelude::*, ui::{ComputedNode, ComputedStackIndex, UiGlobalTransform, UiScale}, window::{CursorLeft, WindowFocused}};
use kit::{Hot, Strip, TRAINER, Theme, Track};
use play::lan::{Lan, LanRequest};
use play::{merge::Merges, Happened, Order, Refused, Session, field::{Body, CameraWish}, scenery::tower_at};
use sim::{MatchEvent, Side, board::{ROWS, Tower}, game::Phase as Stage};
use stage::actor::STAR_SIZE;
use stage::{pointer::{Flow, GameEye, Pointer}, rig::to_screen};
use std::collections::BTreeMap;

/// Buttons that belong to no state of the hands: menu and last screen.
#[derive(Component, Clone, Copy, Debug, PartialEq)]
pub enum Choice {
    Continue, Again, OtherSide, Play(Side), Flare(u8), Follow, Trainer,
    Lan, Host, Join, Back, MoreIps, Leave, Menu, Address, Room(std::net::SocketAddrV4),
    Outfit(wardrobe::Action),
    Report, ReportClose, ReportPage(i8), ReportSort(u8),
    Pact(pacts::Action),
    Bond(usize), Sheet(usize), Tier(usize, usize), Shelf(usize), Numbers,
}

/// A local preference. Existing three-character preference files default to Quiet.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Floats { #[default] Quiet, All, Off }
impl Floats {
    fn next(self) -> Self { match self { Self::Quiet => Self::All, Self::All => Self::Off, Self::Off => Self::Quiet } }
    fn label(self) -> &'static str { match self { Self::Quiet => "伤害飘字：简洁", Self::All => "伤害飘字：详细", Self::Off => "伤害飘字：关" } }
    fn save(self) -> char { match self { Self::Quiet => '0', Self::All => '1', Self::Off => '2' } }
    fn read(b: Option<&u8>) -> Self { match b { Some(b'1') => Self::All, Some(b'2') => Self::Off, _ => Self::Quiet } }
}

/// During GPU warmup, drain raw input but keep the menu and match inert.
#[derive(Resource)]
pub struct Loading;

/// File that remembers which hints the player no longer needs and whether the camera follows, one digit each. Without it
/// they are remembered until the game is closed.
#[derive(Resource)]
pub struct Memory(pub std::path::PathBuf);

/// Insert this before the start to let the player choose a side first. True when a saved match was loaded that he may go on with.
#[derive(Resource)]
pub struct AskToGoOn(pub bool);

/// Uses of the light after which its hint is not shown any more.
pub const LEARNT_AFTER: u8 = 3;

#[derive(Resource)]
pub struct Screen {
    pub seat: Seat,
    /// Seconds since the start, for everything that moves here.
    pub time: f32,
    pub red: BTreeMap<u8, i32>,
    pub broken: [bool; ROWS as usize + 1],
    pub gaps: Vec<(u8, f32)>,
    pub refused: Option<(Reason, f32)>,
    pub shaken: f32,
    pub tip: Option<u16>,
    pub rehearse: Option<Option<Spot>>,
    pub line: Option<Line>,
    pub bonus: i32,
    pub teller: Teller,
    /// What the mouse is on, and my five-stars that wait for their turn.
    pub over: Hit,
    pub ults: Vec<u16>,
    /// Candidates that lasted or fell since the last frame, those that are safe tonight and since when.
    pub buds: Vec<(u16, halo::News)>,
    pub held: Vec<(u16, f32)>,
    /// The enemy has a new candidate: where and when.
    pub alarm: Option<(sim::Cell, f32)>,
    bonds: bonds::Focus,
    pacts: pacts::View,
    outfits: Option<wardrobe::Panel>,
    pub numbers: Floats,
    /// Stars gained lately, and the stars my units had a moment ago.
    pub raises: Vec<feedback::Raise>,
    stars: BTreeMap<u32, u8>,
    /// When my light last picked somebody out.
    pub named_at: f32,
    /// The question at the start is still open: go on with the last match or begin a new one.
    pub asking: bool,
    /// A saved match waits behind the first question.
    pub saved: bool,
    /// Flare asked for, until the rules have taken it in.
    pub flare: Option<u8>,
    /// My bench a moment ago, with the night it belongs to; who has just sat down.
    pub bench: (u8, Vec<sim::game::Fighter>),
    pub seated: Vec<(u32, f32)>,
    /// Letting go now would need a free seat, and there is none.
    pub crowded: bool,
    /// The card in the hand cannot go onto the board, but the bench has room for it.
    pub beckons: bool,
    /// Those sold lately, as long as their light is in the air.
    pub sales: Vec<furnace::Sale>,
    /// Why the thing in the hand cannot go onto a free cell right now.
    pub blocked: Option<Reason>,
    /// Where the mouse points on the ground.
    pub point: Option<Vec2>,
    /// Those of mine that have just been told whom to strike.
    pub calls: Vec<feedback::Call>,
    /// How often the player's light has picked out an enemy and lit a friend.
    pub taught: [u8; 2],
    /// Both hints, focus and speed: once done they never come back.
    pub learnt: [bool; 2],
    /// The camera goes after the fighters. Off unless the player chose it.
    pub follow: bool,
    /// When a friend last stepped into my light.
    lit_at: f32,
    /// The match is about to be put back to before the last fight.
    back: bool,
    ticks: u64,
    paused_by_menu: bool,
    chosen: Option<Choice>,
    report: Option<report::View>,
    /// Waiting for this local planning action to be echoed by the host.
    pending: bool,
}

impl Screen {
    /// Another match. What the player has learnt stays.
    fn renew(&mut self, me: Side) {
        let (learnt, follow, numbers) = (self.learnt, self.follow, self.numbers);
        *self = Screen::new(me);
        (self.learnt, self.follow, self.numbers) = (learnt, follow, numbers);
    }
    fn new(me: Side) -> Screen {
        Screen {
            seat: Seat::new(me, 3), time: 0.0, red: BTreeMap::new(), broken: Default::default(), gaps: vec![], refused: None, shaken: -9.0, tip: None, rehearse: None,
            pending: false, report: None, pacts: default(), outfits: None,
            line: None, bonus: 0, teller: Teller::new(me), over: Hit::Nothing, ults: vec![], buds: vec![], held: vec![], alarm: None, numbers: Floats::Quiet, bonds: default(), raises: vec![], stars: BTreeMap::new(), named_at: -99.0, asking: false, saved: false, flare: None, bench: (0, vec![]), seated: vec![], crowded: false, beckons: false, sales: vec![], blocked: None, point: None, calls: vec![], taught: [0; 2], learnt: [false; 2], follow: false, lit_at: -99.0, back: false, ticks: 0, paused_by_menu: false, chosen: None,
        }
    }
    fn remember(&self, to: Option<&Memory>) {
        // Not worth a word if it fails: then the hint comes once more.
        if let Some(f) = to { let _ = std::fs::write(&f.0, [self.learnt[0], self.learnt[1], self.follow].map(|x| if x { '1' } else { '0' }).into_iter().chain([self.numbers.save()]).collect::<String>()); }
    }
    fn now(&self) -> Ms {
        (self.time * 1000.0) as Ms
    }
    /// How long ago, or None when it is over after `len` seconds.
    pub fn since(&self, at: f32, len: f32) -> Option<f32> {
        let t = self.time - at;
        (0.0..len).contains(&t).then_some(t)
    }
    /// Who has come to the bench, and what it says to the hand.
    fn sit(&mut self, session: &Session) {
        let g = &session.game;
        let now = &g.players[session.me.i()].bench;
        let t = self.time;
        self.sales.retain(|x| t - x.at < furnace::SALE_TIME && g.phase == Stage::Plan);
        self.seated.retain(|x| t - x.1 < hud::SEAT_TIME);
        if self.bench.0 == g.night && g.phase == Stage::Plan {
            self.seated.extend(now.iter().filter(|u| self.bench.1.iter().all(|x| x.id != u.id) && self.stars.contains_key(&u.id)).map(|u| (u.id, t)));
        }
        if self.bench.0 != g.night || self.bench.1 != *now { self.bench = (g.night, now.clone()); }
        let hands = &self.seat.hands;
        let free = now.len() < sim::game::BENCH;
        self.beckons = free && self.blocked.is_some() && matches!(hands.holding(), Some(Held::Card(_)));
        self.crowded = !free && g.phase == Stage::Plan && match hands.holding() {
            Some(Held::Unit(_)) => matches!(self.over, Hit::Hand(_) | Hit::Bench(_)) || self.over == Hit::Outside && !hands.sticky(),
            Some(Held::Card(_)) => matches!(self.over, Hit::Bench(_)) || self.blocked == Some(Reason::Bench),
            _ => false,
        };
    }
    fn show(&mut self, e: Effect) {
        let t = self.time;
        match e {
            Effect::Gap(row) => self.gaps.push((row, t)),
            Effect::ClearGap => self.gaps.clear(),
            Effect::LedgeRed(row) => { self.red.insert(row, 0); }
            Effect::Toll { row, points } => { self.red.insert(row, points); }
            Effect::LedgeClear(row) => { self.red.remove(&row); }
            Effect::Refuse(r) => self.refused = Some((r, t)),
            Effect::Reverse { .. } => self.sales.clear(),
            Effect::Shake => self.shaken = t,
            Effect::Tip(u) => self.tip = Some(u),
            Effect::TipOff => self.tip = None,
            Effect::Rehearse(s) => self.rehearse = Some(s),
            Effect::RehearseOff => self.rehearse = None,
            // The sentence about last night stays until the hand does something.
            Effect::Pickup(_) | Effect::HandAway => self.line = None,
            _ => {}
        }
    }
}

/// Whether the one under the mouse in a fight is mine; None over nobody.
fn hud_side(s: &Screen, session: &Session) -> Option<bool> {
    let Hit::Unit(n) = s.over else { return None };
    session.battle()?.units.get(n as usize).filter(|u| u.up()).map(|u| u.side == session.me)
}
impl Screen {
    fn on_panel(&self) -> bool { !matches!(self.over, Hit::Nothing | Hit::Outside | Hit::Unit(_) | Hit::Cell(_) | Hit::FoeCell(_)) }
}

/// What lies under the mouse.
#[derive(SystemParam)]
struct Eyes<'w, 's> {
    eye: Query<'w, 's, (&'static Camera, &'static Transform), With<GameEye>>,
    hot: Query<'w, 's, (&'static ComputedNode, &'static UiGlobalTransform, &'static ComputedStackIndex, &'static InheritedVisibility, Option<&'static Hot>, Option<&'static Choice>), Or<(With<Hot>, With<Choice>)>>,
    bodies: Query<'w, 's, &'static Body>,
    tracks: Query<'w, 's, (&'static Track, &'static ComputedNode, &'static UiGlobalTransform)>,
}

impl Eyes<'_, '_> {
    /// Ends of the sliders in the pixels of the pointer.
    fn bars(&self, bars: &mut Bars) {
        let scale = self.eye.single().ok().and_then(|(c, _)| c.target_scaling_factor()).unwrap_or(1.0);
        for (t, n, at) in &self.tracks {
            let (mid, half) = (at.transform_point2(Vec2::ZERO).x, n.size().x / 2.0);
            bars[t.0 as usize] = ((mid - half) / scale, (mid + half) / scale);
        }
    }
    fn panel(&self, at: Vec2) -> Option<(Option<Hit>, Option<Choice>)> {
        let scale = self.eye.single().ok().and_then(|(c, _)| c.target_scaling_factor()).unwrap_or(1.0);
        self.hot.iter().filter(|(n, t, _, v, ..)| v.get() && n.contains_point(**t, at * scale)).max_by_key(|x| x.2.0).map(|x| (x.4.map(|h| h.0), x.5.copied()))
    }
    fn field(&self, at: Vec2, g: Option<Vec2>, s: &Session, seat: &Seat) -> Hit {
        let Ok((c, t)) = self.eye.single() else { return Hit::Nothing };
        let t = GlobalTransform::from(*t);
        let point = |p: Vec3| to_screen(c, &t, p);
        // Inside the upright box above this spot of the ground?
        let inside = |foot: Vec2, half: f32, high: f32| {
            let (Some(a), Some(b), Some(top)) = (point(Vec3::new(foot.x - half, 0.0, foot.y)), point(Vec3::new(foot.x + half, 0.0, foot.y)), point(Vec3::new(foot.x, high, foot.y))) else { return false };
            at.x >= a.x && at.x <= b.x && at.y >= top.y && at.y <= a.y + (b.x - a.x) * 0.25
        };
        let (p, h) = tower_at(s.me, Tower::Main);
        if s.phase() == Stage::Plan && inside(Vec2::new(p.x, p.z), 0.75, h) {
            return Hit::MyMainTower;
        }
        // With something in the hand the cell counts, not whose head is in the way.
        let picked = seat.hands.picked().is_some();
        if picked {
            // About to put somebody down: a character counts only where its feet are, so that the ground around it stays free.
            if let (Some(g), Some(_)) = (g, s.battle()) && let Some(n) = self.bodies.iter().find(|b| b.ground.distance(g) < 0.5 * STAR_SIZE[b.star.clamp(1, 5) as usize - 1]).and_then(|b| b.unit) {
                return Hit::Unit(n as u16);
            }
        } else if seat.hands.holding().is_none() {
            // Where the body is drawn, not where the rules have it. In a crowd the one whose middle is closest is meant.
            let off = |b: &Body| point(Vec3::new(b.head.x, b.head.y * 0.5, b.head.z)).map_or(f32::MAX, |m| m.distance(at));
            let b = self.bodies.iter().filter(|b| b.unit.is_none_or(|n| s.battle().is_none_or(|x| x.units.get(n).is_some_and(|u| u.up())))).filter(|b| inside(Vec2::new(b.head.x, b.head.z), 0.42 * STAR_SIZE[b.star.clamp(1, 5) as usize - 1], b.head.y)).min_by(|a, b| off(a).total_cmp(&off(b)));
            if let Some(b) = b {
                return Hit::Unit(match b.unit { Some(n) => n as u16, None if b.side == s.me => b.id as u16, None => foe_id(b.id) });
            }
        }
        let Some(g) = g else { return Hit::Nothing };
        let hit = cell_at([g.x, g.y], s.me);
        let desk = Desk::new(&s.rules, &s.game, s.me, &seat.foresight, false);
        let there = |mine: bool, c| desk.units().iter().find(|u| u.mine == mine && u.cell == c && s.battle().is_none()).map(|u| Hit::Unit(u.id));
        match hit {
            Hit::Cell(c) => there(true, c).unwrap_or(hit),
            Hit::FoeCell(c) => there(false, c).unwrap_or(hit),
            _ => hit,
        }
    }
}

/// Raw input of a frame.
#[derive(SystemParam)]
struct Raw<'w, 's> {
    keys: MessageReader<'w, 's, KeyboardInput>,
    buttons: MessageReader<'w, 's, MouseButtonInput>,
    wheel: MessageReader<'w, 's, MouseWheel>,
    focus: MessageReader<'w, 's, WindowFocused>,
    left: MessageReader<'w, 's, CursorLeft>,
    held: Res<'w, ButtonInput<KeyCode>>,
}

impl Raw<'_, '_> {
    fn drain(&mut self) {
        self.buttons.clear();
        self.keys.clear();
        self.wheel.clear();
        self.focus.clear();
        self.left.clear();
    }
}

/// Physical keys, so a Chinese input method cannot swallow them.
fn key(k: KeyCode) -> Option<Key> {
    Some(match k {
        KeyCode::Digit1 | KeyCode::Numpad1 => Key::Digit(1),
        KeyCode::Digit2 | KeyCode::Numpad2 => Key::Digit(2),
        KeyCode::Digit3 | KeyCode::Numpad3 => Key::Digit(3),
        KeyCode::Digit4 | KeyCode::Numpad4 => Key::Digit(4),
        KeyCode::Digit5 | KeyCode::Numpad5 => Key::Digit(5),
        KeyCode::Digit6 | KeyCode::Numpad6 => Key::Digit(6),
        KeyCode::Digit7 | KeyCode::Numpad7 => Key::Digit(7),
        KeyCode::Digit8 | KeyCode::Numpad8 => Key::Digit(8),
        KeyCode::Digit9 | KeyCode::Numpad9 => Key::Digit(9),
        KeyCode::KeyV => Key::V,
        KeyCode::KeyP => Key::P,
        KeyCode::KeyR => Key::R,
        KeyCode::KeyZ => Key::Z,
        KeyCode::Enter | KeyCode::NumpadEnter => Key::Enter,
        KeyCode::Escape => Key::Esc,
        KeyCode::Period => Key::Period,
        KeyCode::Tab => Key::Tab,
        KeyCode::F1 => Key::F1,
        _ => return None,
    })
}

fn tap(key: Key) -> In {
    In::KeyDown { key, repeat: false, ctrl: false, alt: false }
}

#[allow(clippy::too_many_arguments)]
fn listen(mut s: ResMut<Screen>, mut session: ResMut<Session>, mut pointer: ResMut<Pointer>, eyes: Eyes, mut raw: Raw, mut order: MessageWriter<Order>, clock: Res<Time<Real>>, memory: Option<Res<Memory>>, scale: Res<UiScale>,
    mut wardrobe: Option<ResMut<stage::skins::Wardrobe>>,
    lan: Res<Lan>, mut lobby: ResMut<lan::Lobby>, mut request: MessageWriter<LanRequest>, loading: Option<Res<Loading>>) {
    let s = &mut *s;
    if s.seat.me != session.me {
        s.renew(session.me);
    }
    s.time = clock.elapsed_secs();
    let panel = eyes.panel(pointer.screen);
    let online = session.game.mode.online;
    let pending = online && session.phase() == Stage::Plan && lan.plan_pending();
    if loading.is_some() || lobby.visible(lan.status(), &session) {
        s.report = None;
        s.outfits = None;
        s.pacts = default();
        pointer.over_ui = true;
        s.over = Hit::Panel;
        if loading.is_none() && let Some(r) = lobby.listen(s, &mut raw, panel.and_then(|p| p.1), lan.status()) {
            request.write(r);
        }
        raw.drain();
        return;
    }
    if s.outfits.is_some() && let Some(ref mut w) = wardrobe {
        pointer.over_ui = true; s.over = Hit::Panel;
        wardrobe::listen(s, &mut raw, panel.and_then(|p| p.1), w);
        return;
    }
    let now = s.now();
    s.seat.paused = session.paused;
    s.seat.begin(&session.rules, &session.game);
    let mut out = vec![];
    pointer.over_ui = panel.is_some();
    if s.asking {
        // The match waits behind the question.
        if !session.paused {
            order.write(Order::Pause(true));
        }
        let choice = panel.and_then(|p| p.1);
        for b in raw.buttons.read().filter(|b| b.button == MouseButton::Left) {
            if b.state == ButtonState::Pressed {
                s.chosen = choice;
                continue;
            }
            match s.chosen.take().filter(|c| Some(*c) == choice) {
                Some(Choice::Continue) => {
                    s.asking = false;
                    order.write(Order::Pause(false));
                }
                Some(Choice::Play(side)) => {
                    s.renew(side);
                    order.write(Order::Restart(side));
                    order.write(Order::Pause(false));
                }
                Some(Choice::Lan) => { lobby.open = true; break; }
                Some(Choice::Outfit(wardrobe::Action::Open)) => { if let Some(w) = wardrobe.as_deref() { s.outfits = Some(wardrobe::Panel::open(w, session.me)); } break; }
                _ => {}
            }
        }
        raw.drain();
        return;
    }
    // Report clicks are not game clicks (in particular, a press must not skip settlement).
    let blurred = raw.focus.read().any(|f| !f.focused);
    if report::capture(s, &session, &mut raw, panel.and_then(|p| p.1), blurred) {
        s.over = Hit::Panel;
        pointer.over_ui = true;
        raw.drain();
        return;
    }
    let widget = panel.and_then(|p| p.1);
    if pacts::capture(s, &session, &mut raw, widget, blurred, pending, &mut order) {
        s.over = Hit::Panel;
        s.point = None;
        s.bonds.dismiss();
        pointer.over_ui = true;
        session.steer = (session.phase() == Stage::Fight).then(sim::Input::default);
        raw.drain();
        return;
    }
    if blurred || !bonds::visible(s, &session) { s.bonds = default(); } else { s.bonds.point(widget); }
    let on_rail = bonds::on_rail(widget) || matches!(widget, Some(Choice::Pact(_)));
    let hit = match panel {
        Some((h, _)) => h.unwrap_or(Hit::Panel),
        None => eyes.field(pointer.screen, pointer.ground, &session, &s.seat),
    };
    s.over = hit;
    eyes.bars(&mut s.seat.bars);
    // On the body of somebody the feet count: the ground behind his head is a cell further away.
    s.point = match (hit, session.battle()) {
        _ if on_rail => None,
        (Hit::Unit(n), Some(b)) if (n as usize) < b.units.len() => Some(session.unit_at(n as usize)),
        _ => pointer.ground,
    };
    let mut events = vec![In::Point { px: pointer.screen.to_array(), hit, ground: s.point.map(|g| g.to_array()) }];
    let mut leaving = false;
    for b in raw.buttons.read() {
        let down = b.state == ButtonState::Pressed;
        if down && !on_rail { s.bonds.dismiss(); }
        if on_rail && b.button != MouseButton::Left { continue; }
        if pending && !s.seat.hands.menu() && panel.and_then(|p| p.1) != Some(Choice::Menu) { continue; }
        match b.button {
            MouseButton::Left => {
                events.push(if down { In::Down } else { In::Up });
                let choice = panel.and_then(|p| p.1);
                if down {
                    s.chosen = choice;
                } else if let Some(c) = s.chosen.take().filter(|c| Some(*c) == choice) {
                    if online && matches!(c, Choice::Trainer | Choice::Again | Choice::OtherSide | Choice::Play(_) | Choice::Lan) { continue; }
                    match c {
                        Choice::Lan => { lobby.open = true; break; }
                        Choice::Outfit(wardrobe::Action::Open) => { if let Some(w) = wardrobe.as_deref() { s.outfits = Some(wardrobe::Panel::open(w, session.me)); } break; }
                        Choice::Outfit(_) => {}
                        Choice::Leave if online => { leaving = true; break; }
                        Choice::Host | Choice::Join | Choice::MoreIps | Choice::Back | Choice::Leave | Choice::Address | Choice::Room(_) => {}
                        Choice::Report | Choice::ReportClose | Choice::ReportPage(_) | Choice::ReportSort(_) => {}
                        Choice::Pact(_) => {} // captured before dispatching to the hand
                        Choice::Bond(_) | Choice::Tier(..) | Choice::Sheet(_) | Choice::Shelf(_) => s.bonds.click(c),
                        Choice::Numbers => { s.numbers = s.numbers.next(); s.remember(memory.as_deref()); }
                        Choice::Continue | Choice::Menu => events.push(tap(Key::Esc)),
                        Choice::Trainer => {
                            if s.seat.hands.menu() {
                                events.push(tap(Key::Esc));
                            }
                            events.push(tap(Key::F1));
                        }
                        Choice::Again => { order.write(Order::Restart(session.me)); }
                        Choice::OtherSide => { order.write(Order::Restart(session.me.foe())); }
                        Choice::Play(side) => { order.write(Order::Restart(side)); }
                        Choice::Flare(t) => s.flare = Some(t),
                        Choice::Follow => {
                            s.follow = !s.follow;
                            s.remember(memory.as_deref());
                        }
                    }
                    if matches!(c, Choice::Again | Choice::OtherSide) {
                        s.renew(if c == Choice::OtherSide { session.me.foe() } else { session.me });
                        order.write(Order::Pause(false));
                        return;
                    }
                }
            }
            MouseButton::Right if down => events.push(In::RightDown),
            _ => {}
        }
    }
    if leaving { request.write(LanRequest::Leave); }
    if lobby.open || leaving { raw.drain(); return; }
    let (ctrl, alt) = (raw.held.any_pressed([KeyCode::ControlLeft, KeyCode::ControlRight]), raw.held.any_pressed([KeyCode::AltLeft, KeyCode::AltRight]));
    let draft = session.phase() == Stage::Plan && !session.game.players[session.me.i()].shown.is_empty();
    let lock = draft && raw.held.any_pressed([KeyCode::ShiftLeft, KeyCode::ShiftRight]);
    for k in raw.keys.read() {
        if let Some(key) = key(k.key_code) {
            let key = match key { Key::Digit(n @ 1..=5) if lock => Key::LockDigit(n), _ => key };
            if pending && key != Key::Esc && k.state == ButtonState::Pressed { continue; }
            let refresh = key == Key::R && draft;
            if online && !refresh && matches!(key, Key::P | Key::R | Key::F1 | Key::Period | Key::Tab) { continue; }
            // In a fight the hand of cards is gone: 1 and 2 are the side towers.
            if let (Key::Digit(n @ 1..=2), Stage::Fight, false, ButtonState::Pressed) = (key, session.phase(), s.seat.hands.trainer(), k.state) {
                if !s.seat.hands.menu() && !alt && !ctrl && !k.repeat { s.flare = Some(n - 1); }
                continue;
            }
            events.push(if k.state == ButtonState::Pressed { In::KeyDown { key, repeat: k.repeat, ctrl, alt } } else { In::KeyUp(key) });
        }
    }
    events.extend(raw.wheel.read().filter(|w| !on_rail && w.y != 0.0).map(|w| In::Wheel(w.y.signum() as i8)));
    if raw.left.read().count() > 0 {
        events.push(In::Leave);
    }
    if blurred {
        s.chosen = None;
        events.push(In::Blur);
    }
    if session.phase() == Stage::Fight {
        events.push(In::Step);
    }
    let auto = session.computer[session.me.i()].is_some();
    let mut changed = false;
    let mut committed = false;
    if !auto {
        for e in events {
            let before = s.seat.hands.selected_mask();
            out.extend(s.seat.feed(now, e, &session.rules, &session.game));
            changed |= before != s.seat.hands.selected_mask() && matches!(e, In::KeyDown { .. } | In::Up);
            // Closing the menu must not let a second key skip the contract in the same frame.
            if pacts::offering(&session) && !s.seat.hands.menu() { break; }
            // Remaining input in this frame still refers to the old offer. In particular a
            // simultaneous click and Enter must not refresh twice or skip the replacement.
            if out.iter().any(|o| matches!(o, Out::Do(Command::Draft { .. } | Command::Refresh | Command::RefreshLocked { .. } | Command::Keep { .. }))) { committed = true; break; }
        }
    }
    // At most one non-blocking timeout preference per frame. A refresh or confirmation supersedes it.
    if changed && online && !committed && !pending && session.phase() == Stage::Plan
        && session.game.players[session.me.i()].deck.uniform {
        order.write(Order::Plan(sim::game::Cmd::MarkDraft { mask: s.seat.hands.selected_mask() }));
    }
    for o in out {
        match o {
            Out::Show(e) => {
                if let Effect::Menu(on) = e && !online && (on && !session.paused || !on && s.paused_by_menu) {
                    s.paused_by_menu = on;
                    order.write(Order::Pause(on));
                }
                s.show(e);
            }
            Out::Do(c) => {
                let sold = match c {
                    Command::Sell { unit } => Some(Held::Unit(unit)),
                    Command::SellBench { bench } => Some(Held::Bench(bench)),
                    Command::SellHand { hand } => Some(Held::Card(hand)),
                    _ => None,
                };
                if let Some((worth, _)) = sold.and_then(|h| sale_quote(&session.game.players[session.me.i()], h)) {
                    let tint = if session.me == Side::Plants { kit::LEAF } else { kit::LILAC };
                    s.sales.push(furnace::Sale { from: pointer.screen / scale.0, worth, tint, at: s.time });
                }
                if let Some(c) = s.seat.cmd(&session.game, &c) {
                    s.pending = online;
                    order.write(Order::Plan(c));
                    continue;
                }
                if online { continue; }
                for t in to_toys(&session.game, session.me, &c) {
                    order.write(Order::Toy(t));
                }
                match c {
                    // The ace with five stars is in the hand at once: that is what everybody opens it for.
                    Command::Trainer(true) => {
                        let kind = session.game.players[session.me.i()].deck.ace;
                        s.seat.feed(now, In::Pick(Some(Pick { kind, star: 5 })), &session.rules, &session.game);
                    }
                    Command::Pause => { order.write(Order::Pause(true)); }
                    Command::Resume => { order.write(Order::Pause(false)); }
                    Command::StepOnce => { order.write(Order::StepOnce); }
                    Command::Rewind => {
                        order.write(Order::Rewind);
                        s.back = true;
                    }
                    Command::Slide(Slider::Speed, v) => { order.write(Order::Speed(v)); }
                    _ => {}
                }
            }
        }
    }
    session.steer = (session.phase() == Stage::Fight && !auto).then(|| {
        // On somebody's body he is meant, and nobody next to him.
        let on = match s.over { Hit::Unit(n) if !s.seat.hands.menu() => Some(n), _ => None };
        sim::Input { flare: s.flare, on, ..s.seat.input() }
    });
}

fn learn(mut s: ResMut<Screen>, session: Res<Session>, merges: Res<Merges>, mut happened: MessageReader<Happened>, mut refused: MessageReader<Refused>, memory: Option<Res<Memory>>) {
    let s = &mut *s;
    if session.ticks != s.ticks {
        s.ticks = session.ticks;
        s.flare = None;
    }
    let g = &session.game;
    if std::mem::take(&mut s.back) {
        s.teller.rewind(g.night);
        s.seat.rewound();
        (s.broken, s.bonus, s.line) = (Default::default(), 0, None);
        s.buds.clear();
        s.held.clear();
    }
    {
        let desk = Desk::new(&session.rules, g, session.me, &s.seat.foresight, false);
        s.ults = desk.ults();
        let free = sim::Cell::all().find(|c| g.players[session.me.i()].units.iter().all(|u| u.cell != *c));
        s.blocked = s.seat.hands.holding().filter(|h| *h != Held::Core && g.phase == Stage::Plan).and_then(|h| Command::of(h, match s.seat.hands.trial() { Some((_, at @ Spot::Unit(_))) => at, _ => Spot::Cell(free?) })).and_then(|c| desk.allows(&c).err());
    }
    s.sit(&session);
    let t = s.time;
    s.calls.retain(|c| t - c.at < feedback::SHIELD_TIME);
    if g.phase == Stage::Plan {
        let now: BTreeMap<u32, u8> = g.players[session.me.i()].units.iter().map(|u| (u.id, merges.star(session.me, u.id).unwrap_or(u.star))).collect();
        for (id, star) in &now {
            match s.stars.get(id) {
                Some(was) if was < star => s.raises.push(feedback::Raise { id: *id, from: *was, to: *star, at: s.time }),
                // Taken back.
                Some(was) if was > star => s.raises.retain(|r| r.id != *id),
                _ => {}
            }
        }
        s.stars = now;
        let t = s.time;
        s.raises.retain(|r| t - r.at < feedback::RAISE_TIME);
    }
    // Only what the player's own hand does teaches, not a computer playing for him.
    let mine_hand = session.computer[session.me.i()].is_none();
    for Happened(e) in happened.read() {
        match *e {
            MatchEvent::NightBegins { .. } => {
                (s.broken, s.bonus) = (Default::default(), 0);
                s.teller.night_begins();
                s.held.clear();
                s.alarm = None;
            }
            MatchEvent::Sealed { side, cell } if side != session.me => s.alarm = Some((cell, s.time)),
            MatchEvent::Unsealed { side } if side != session.me => s.alarm = None,
            MatchEvent::Revealed => s.line = None,
            MatchEvent::Fight(e) => {
                s.teller.see(g.battle.as_ref().map_or(0, |b| b.tick), &e);
                match e {
                    sim::Event::LineCrossed { at, .. } => s.broken[crate::desk::row_of(at) as usize] = true,
                    // The light has found somebody: everyone who can reach him turns, all at once.
                    sim::Event::Marked { unit, on: true } => if let Some(b) = g.battle.as_ref().filter(|b| b.units.get(unit as usize).is_some_and(|u| u.side != session.me)) {
                        let at = s.time;
                        s.named_at = at;
                        if mine_hand { s.taught[0] = s.taught[0].saturating_add(1); }
                        s.calls.extend(b.sights(&session.rules, unit).into_iter().filter(|x| x.reach).map(|x| feedback::Call { from: x.unit, to: unit, blocked: x.blocked_by, at }));
                    },
                    // A friend steps into my light; several at once count as one use.
                    sim::Event::Lit { unit, on: true } if mine_hand && s.since(s.lit_at, 0.5).is_none() && g.battle.as_ref().and_then(|b| b.units.get(unit as usize)).is_some_and(|u| u.side == session.me) => {
                        s.lit_at = s.time;
                        s.taught[1] = s.taught[1].saturating_add(1);
                    }
                    sim::Event::BudHeld { unit } => s.buds.push((unit, halo::News::Held)),
                    sim::Event::Death { unit, .. } if g.battle.as_ref().and_then(|b| b.units.get(unit as usize)).is_some_and(|u| u.bud && !u.bud_safe) => s.buds.push((unit, halo::News::Kept)),
                    _ => {}
                }
            }
            MatchEvent::NightEnds { score } => {
                s.teller.night_ends(&session.rules, g, score);
                let mine = score * session.me.forward();
                if mine < 0 {
                    s.line = s.teller.nights.last().map(|n| n.line.clone()).filter(|l| !l.parts.is_empty());
                    s.bonus = session.rules.catch_up[(g.players[session.me.i()].behind as usize).min(2)];
                }
            }
            MatchEvent::Over { winner } => s.line = winner.and_then(|w| s.teller.decisive(w == session.me)),
            _ => {}
        }
    }
    // Three times done and the hint never comes back.
    let new = [0, 1].map(|i| s.learnt[i] || s.taught[i] >= LEARNT_AFTER);
    if new != s.learnt {
        s.learnt = new;
        s.remember(memory.as_deref());
    }
    for Refused(o, d) in refused.read() {
        // The hands ask before they send, so this is a fault worth hearing about.
        warn!("order refused: {o:?}: {d:?}");
    }
    if session.computer[session.me.i()].is_none() {
        let now = s.now();
        for o in s.seat.end(now, &session.rules, g) {
            if let Out::Show(e) = o {
                s.show(e);
            }
        }
    }
}

/// 1920x1080 is the measure; small windows keep the text readable.
fn fit(eye: Query<&Camera, With<GameEye>>, s: Res<Screen>, session: Res<Session>, net: Res<Lan>, mut room: ResMut<lan::Lobby>,
    mut scale: ResMut<UiScale>, mut strip: ResMut<Strip>, mut wish: ResMut<CameraWish>) {
    let Some(size) = eye.single().ok().and_then(|c| c.logical_viewport_size()) else { return };
    if room.visible(net.status(), &session) {
        if size.min_element() > 0.0 {
            let k = room.fit(size);
            if scale.0 != k { scale.0 = k; }
        }
        return;
    }
    let mut k = (size.x / 1920.0).min(size.y / 1080.0).max(0.8);
    // Keep all modal actions on screen even on a small, high-DPI laptop.
    if s.asking || s.seat.hands.menu() || session.game.mode.online || bonds::visible(&s, &session) || pacts::modal(&s, &session) || matches!(session.phase(), Stage::Plan | Stage::Settle | Stage::Over) {
        // Nine cards can be held temporarily (six carried plus three picks). Leave room
        // for the bench and ready button instead of clipping either end of the hand.
        let inset = if s.seat.hands.trainer() { TRAINER } else { 0.0 };
        k = k.min(size.x / (1760.0 + inset)).min(size.y / 900.0).max(0.1);
    }
    if scale.0 != k {
        scale.0 = k;
    }
    let inset = if s.seat.hands.trainer() { TRAINER } else { 0.0 };
    // Button, moves and margins on the right; the left side needs less and wraps.
    let room = size.x / k - inset - 2.0 * 430.0;
    strip.set_if_neq(Strip::of(size.y, k, room, session.game.players[session.me.i()].hand.len()));
    wish.right = inset * k;
    wish.follow = s.follow;
}

fn setup(mut wardrobe: ResMut<stage::skins::Wardrobe>, mut commands: Commands, server: Res<AssetServer>, mut images: ResMut<Assets<Image>>, session: Res<Session>, ask: Option<Res<AskToGoOn>>, memory: Option<Res<Memory>>) {
    // An older single-player save can have a smaller deck than a new LAN match.
    let mut kinds: Vec<_> = session.game.players.iter().flat_map(|p| p.deck.bag.clone()).collect();
    kinds.extend(play::small_decks().into_iter().flat_map(|d| d.bag));
    kinds.sort();
    kinds.dedup();
    let mut theme = Theme::load(&server, kinds.into_iter());
    runes::install(&mut theme, &mut images);
    commands.insert_resource(theme);
    let mut screen = Screen::new(session.me);
    screen.asking = ask.is_some();
    screen.saved = ask.is_some_and(|a| a.0);
    if let Some(file) = &memory { wardrobe.load_preferences(file.0.with_file_name("outfits.json")); }
    if let Some(s) = memory.and_then(|f| std::fs::read_to_string(&f.0).ok()) {
        screen.learnt = [0, 1].map(|i| s.as_bytes().get(i) == Some(&b'1'));
        screen.follow = s.as_bytes().get(2) == Some(&b'1');
        screen.numbers = Floats::read(s.as_bytes().get(3));
    }
    commands.insert_resource(screen);
}

pub struct ScreenPlugin;
impl Plugin for ScreenPlugin {
    fn build(&self, app: &mut App) {
        app.init_resource::<hud::Parts>()
            .init_resource::<lan::Lobby>()
            .init_resource::<stage::skins::Wardrobe>()
            .add_systems(Update, wardrobe::build.after(Flow::Field))
            .add_systems(Update, lan::sync.after(Flow::Rules).before(Flow::Field))
            .insert_resource(Strip(172.0))
            .add_systems(Startup, setup)
            .add_systems(Update, (fit, listen).chain().in_set(Flow::Ui))
            .add_systems(Update, (learn, hud::build, hud::place, hud::grow, hud::drift, ceremony::animate, furnace::burn, feedback::numbers, ground::ghost, ground::marks, burn::burns, halo::halos, report::build).chain().after(Flow::Field))
            .add_systems(Update, cursor::cursor.after(Flow::Ui));
    }
}

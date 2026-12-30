//! What the hands do: one state machine for placing, the light and the trainer. Ultimates go off by themselves.
//!
//! It never decides a rule. It forms the command the player means and asks the `Table` whether it is allowed.

use crate::types::*;
use sim::board::ROWS;

/// A press is a click while it stays within both limits, else a drag.
const CLICK_PX: f32 = 6.0;
const CLICK_MS: Ms = 180;
const TIP_MS: Ms = 250;
/// Two distances, so a hand trembling at the edge does not flip the snap on and off.
const SNAP_IN: f32 = 0.75 * CELL_M;
const SNAP_OUT: f32 = 0.95 * CELL_M;
const UNDO_MS: Ms = 160;
/// How long somebody dear has to be held in the furnace.
pub const MELT_MS: Ms = 600;

#[derive(Clone, Copy, Debug, PartialEq)]
enum Role {
    /// Its release means nothing.
    Spent,
    Carry,
    /// Acts on release over the same thing.
    Widget(Hit),
    Slide(Slider),
}

#[derive(Clone, Copy, Debug)]
struct Press {
    at: Ms,
    px: Px,
    moved: bool,
    role: Role,
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Mode {
    Free,
    Locked,
    /// Cards still to give up before the fight can start.
    Discard(usize),
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Holding {
    what: Held,
    /// Stays on the pointer without a button; put down with the next click.
    stick: bool,
}

#[derive(Debug)]
pub struct Hands {
    out: Vec<Out>,
    now: Ms,
    phase: Option<Phase>,
    night: u8,
    px: Px,
    hit: Hit,
    ground: Option<Ground>,
    left: Option<Press>,
    mode: Mode,
    holding: Option<Holding>,
    snap: Option<u16>,
    spot: Option<Spot>,
    drawn: bool,
    /// What the pointer rests on while carrying, to notice when it enters the tower or leaves the board.
    carried_over: Hit,
    /// Since when somebody dear has been held in the furnace.
    melt: Option<Ms>,
    gap_due: bool,
    gap_on: bool,
    gap_shown: [bool; ROWS as usize + 1],
    ledge: Vec<(u8, i32)>,
    hover: Option<(u16, Ms)>,
    tip: Option<u16>,
    /// The hand just did something here: no tip until the mouse really moves. The place itself may have changed
    /// under a resting pointer, so it is the position that counts.
    quiet: Option<Px>,
    slid: Option<f32>,
    rehearse: Option<Option<Spot>>,
    v_down: bool,
    undone: Option<Ms>,
    kept: Vec<u8>,
    /// A successful refresh selects locked slots. That selection remains independently editable.
    draft_locks: u8,
    light: Option<Ground>,
    menu: bool,
    trainer: bool,
    used_trainer: bool,
    pick: Option<Pick>,
    /// Star of the next character taken from the trainer.
    star: u8,
}

impl Default for Hands {
    fn default() -> Hands {
        Hands {
            out: vec![], now: 0, phase: None, night: 0, px: [0.0; 2], hit: Hit::Nothing, ground: None, left: None, mode: Mode::Free,
            draft_locks: 0,
            holding: None, snap: None, spot: None, drawn: false, carried_over: Hit::Nothing, melt: None, gap_due: false, gap_on: false,
            gap_shown: [false; ROWS as usize + 1], ledge: vec![], hover: None, tip: None, quiet: None, slid: None, rehearse: None, v_down: false,
            undone: None, kept: vec![], light: None, menu: false, trainer: false, used_trainer: false, pick: None, star: 5,
        }
    }
}

impl Hands {
    pub fn update(&mut self, now: Ms, ev: In, t: &dyn Table) -> Vec<Out> {
        self.now = now;
        if self.phase != Some(t.phase()) || self.night != t.night() {
            self.enter(t);
        }
        match ev {
            In::Point { px, hit, ground } => self.point(px, hit, ground, t),
            In::Leave => self.hit = Hit::Nothing,
            In::Down => self.down(t),
            In::Up => self.up(t),
            In::RightDown => self.right(t),
            In::KeyDown { repeat: true, .. } => {}
            In::KeyDown { key, ctrl, alt, .. } => self.key(key, ctrl, alt, t),
            In::KeyUp(key) => self.key_up(key),
            In::Wheel(n) => self.wheel(n, t),
            In::Blur => self.blur(),
            In::Tick => {}
            In::Step => self.step(t),
            In::TimeUp => self.time_up(t),
            In::FoeBud => {
                if self.mode == Mode::Locked {
                    self.mode = Mode::Free;
                    self.show(Effect::HandBack);
                }
                self.show(Effect::Banner);
            }
            In::TrainerGranted => self.open_trainer(),
            In::Pick(p) => {
                self.pick = p.filter(|_| self.trainer && self.holding.is_none());
                self.star = self.pick.map_or(self.star, |p| p.star);
            }
        }
        self.settle(t);
        std::mem::take(&mut self.out)
    }

    fn act(&mut self, c: Command) {
        self.out.push(Out::Do(c));
    }

    fn show(&mut self, e: Effect) {
        self.out.push(Out::Show(e));
    }

    /// A command of the trainer: from now on this match carries the wrench.
    fn cheat(&mut self, c: Command) {
        self.act(c);
        if !std::mem::replace(&mut self.used_trainer, true) {
            self.show(Effect::Wrench);
        }
    }

    fn enter(&mut self, t: &dyn Table) {
        let first = self.phase.is_none();
        self.phase = Some(t.phase());
        if self.night != t.night() {
            self.night = t.night();
            self.gap_shown = Default::default();
            self.undone = None;
        }
        self.kept.clear();
        self.draft_locks = 0;
        if t.phase() == Phase::Draft && let Some(mask) = t.draft_marked() {
            self.restore_selection(mask);
        }
        if first {
            return;
        }
        self.quiet = Some(self.px);
        if t.phase() != Phase::Place {
            self.put_back();
        }
        if !(self.mode == Mode::Locked && t.phase() == Phase::Place) {
            self.mode = Mode::Free;
        }
        self.spend();
        self.light = None;
    }

    pub(crate) fn restore_selection(&mut self, mask: u8) {
        self.kept = (0..sim::game::OFFER_SIZE as u8).filter(|i| mask & (1 << i) != 0)
            .take(sim::game::DRAFT_LIMIT as usize).collect();
    }

    pub fn selected_mask(&self) -> u8 { self.kept.iter().fold(0, |mask, i| mask | (1 << i)) }

    /// The button is still down, but its release no longer means anything.
    fn spend(&mut self) {
        if let Some(p) = &mut self.left {
            p.role = Role::Spent;
        }
    }

    fn press(&mut self, role: Role) {
        self.left = Some(Press { at: self.now, px: self.px, moved: false, role });
    }

    // ---- pointer ----

    fn point(&mut self, px: Px, hit: Hit, ground: Option<Ground>, t: &dyn Table) {
        self.px = px;
        if self.quiet.is_some_and(|q| (px[0] - q[0]).hypot(px[1] - q[1]) > CLICK_PX) {
            self.quiet = None;
        }
        self.hit = hit;
        self.ground = ground.or(self.ground);
        if let Some(p) = &mut self.left {
            p.moved |= (px[0] - p.px[0]).hypot(px[1] - p.px[1]) > CLICK_PX;
            if let Role::Slide(s) = p.role {
                self.slide(s, t);
            }
        }
        self.heat(t);
    }

    /// Somebody dear melts only while the button holds him in the furnace, and only once the ring is full.
    fn heat(&mut self, t: &dyn Table) {
        let what = self.holding.filter(|h| self.hit == Hit::Furnace && !h.stick && self.left.is_some_and(|p| p.role == Role::Carry) && t.dear(h.what)).map(|h| h.what);
        let Some(what) = what else { return self.melt = None };
        if self.now - *self.melt.get_or_insert(self.now) >= MELT_MS && let Some(c) = Command::sale(what) {
            self.send(c, Effect::Sell, t);
        }
    }

    fn down(&mut self, t: &dyn Table) {
        self.press(Role::Spent);
        if self.menu {
            return;
        }
        if t.phase() == Phase::TowerHit {
            return self.act(Command::Skip);
        }
        match self.hit {
            Hit::Slider(s) => {
                self.press(Role::Slide(s));
                self.slid = None;
                return self.slide(s, t);
            }
            Hit::Button(_) | Hit::Toggle(_) | Hit::Head(_) | Hit::Star(_) => return self.press(Role::Widget(self.hit)),
            Hit::Panel => return,
            _ => {}
        }
        if let Some(pick) = self.pick.filter(|_| !matches!(self.hit, Hit::Draft(_))) {
            let at = match self.hit {
                Hit::Cell(c) => Some(Spot::Cell(c)),
                Hit::FoeCell(c) => Some(Spot::Foe(c)),
                // The cards stay within reach.
                Hit::Hand(_) | Hit::Bench(_) | Hit::Core | Hit::Draft(_) => None,
                Hit::Unit(_) => return self.show(Effect::Return),
                _ => return,
            };
            if let Some(at) = at {
                let c = Command::Spawn { pick, at };
                return if t.allows(&c).is_ok() { self.cheat(c) } else { self.show(Effect::Return) };
            }
        }
        match t.phase() {
            Phase::Draft if self.mode != Mode::Locked => {
                if let Hit::Draft(_) = self.hit {
                    self.press(Role::Widget(self.hit));
                }
            }
            Phase::Place => self.down_place(t),
            _ => {}
        }
    }

    fn down_place(&mut self, t: &dyn Table) {
        match self.mode {
            Mode::Free => {}
            Mode::Discard(_) => {
                if let Hit::Hand(_) = self.hit {
                    self.press(Role::Widget(self.hit));
                }
                return;
            }
            _ => return,
        }
        let source = match self.hit {
            Hit::Hand(i) if (i as usize) < t.hand() => Some(Held::Card(i)),
            Hit::Bench(i) if (i as usize) < t.bench() => Some(Held::Bench(i)),
            Hit::Core if t.cores() > 0 => Some(Held::Core),
            _ => None,
        };
        if let Some(h) = self.holding {
            // A card goes onto the bench, also where somebody sits already.
            let source = source.filter(|_| !matches!((h.what, self.hit), (Held::Card(_), Hit::Bench(_))));
            match source {
                Some(s) => {
                    self.put_back();
                    if s != h.what {
                        self.pick_up(s, false);
                        self.press(Role::Carry);
                    }
                }
                // Not at once: the button has to stay down until the ring is full.
                None if self.hit == Hit::Furnace && t.dear(h.what) => {
                    self.holding = Some(Holding { stick: false, ..h });
                    self.press(Role::Carry);
                }
                None => self.put_down(t),
            }
            return;
        }
        let unit = match self.hit {
            Hit::Unit(u) => t.units().iter().find(|x| x.id == u && x.mine),
            _ => None,
        };
        if let Some(s) = source.or(unit.map(|u| Held::Unit(u.id))) {
            self.pick_up(s, false);
            self.press(Role::Carry);
        }
    }

    fn up(&mut self, t: &dyn Table) {
        let Some(p) = self.left.take() else { return };
        let click = !p.moved && self.now - p.at <= CLICK_MS;
        match p.role {
            Role::Spent | Role::Slide(_) => {}
            Role::Carry if click => {
                if let Some(h) = &mut self.holding {
                    h.stick = true;
                }
            }
            Role::Carry => self.put_down(t),
            Role::Widget(w) => {
                if w == self.hit && !self.menu {
                    self.activate(w, t);
                }
            }
        }
    }

    fn right(&mut self, t: &dyn Table) {
        if self.menu || self.let_go() {
            return;
        }
        self.quiet = Some(self.px);
        if let (true, Hit::Unit(unit)) = (self.trainer, self.hit) {
            if t.units().iter().any(|u| u.id == unit) {
                self.cheat(Command::Remove { unit });
            }
        }
    }

    /// Cancels whatever the hand is busy with. False when it was empty.
    fn let_go(&mut self) -> bool {
        if self.holding.is_some() {
            self.put_back();
        } else if self.pick.take().is_some() {
            self.show(Effect::Return);
        } else if let Mode::Discard(_) = self.mode {
            self.mode = Mode::Free;
            self.show(Effect::HandBack);
        } else {
            return false;
        }
        true
    }

    fn slide(&mut self, s: Slider, t: &dyn Table) {
        let v = t.slider(s, self.px);
        if self.slid.replace(v) != Some(v) {
            self.cheat(Command::Slide(s, v));
        }
    }

    fn wheel(&mut self, n: i8, t: &dyn Table) {
        let Hit::Unit(id) = self.hit else { return };
        if !self.trainer || self.menu {
            return;
        }
        if let Some(u) = t.units().iter().find(|u| u.id == id) {
            let star = (u.star as i8 + n.signum()).clamp(1, 5) as u8;
            if star != u.star {
                self.cheat(Command::SetStar { unit: id, star });
            }
        }
    }

    /// The release that belongs to a pressed button may never arrive once another window is in front.
    fn blur(&mut self) {
        self.put_back();
        self.left = None;
        self.v_down = false;
    }

    // ---- carrying ----

    fn pick_up(&mut self, what: Held, stick: bool) {
        self.pick = None;
        self.holding = Some(Holding { what, stick });
        self.carried_over = Hit::Nothing;
        self.gap_due = true;
        self.show(Effect::Pickup(what));
    }

    fn empty(&mut self, e: Effect) {
        self.holding = None;
        self.melt = None;
        self.quiet = Some(self.px);
        self.spend();
        self.show(e);
    }

    fn put_back(&mut self) {
        if self.holding.is_some() {
            self.empty(Effect::Return);
        }
    }

    fn put_down(&mut self, t: &dyn Table) {
        let Some(h) = self.holding else { return };
        let over = self.snap.map_or(self.hit, Hit::Unit);
        let mine = |u: u16| t.units().iter().find(|x| x.id == u && x.mine);
        // Dropped on anybody, a card still finds the one it melts into.
        let twin = || t.units().iter().find(|x| x.mine && t.can_star(h.what, x.id)).map(|x| x.id);
        let command = match (h.what, over) {
            (Held::Card(hand), Hit::Cell(cell)) => Some(Command::Place { hand, cell }),
            (Held::Card(hand), Hit::MyMainTower) => Some(Command::Offer { hand }),
            (Held::Bench(bench), Hit::Cell(cell)) => Some(Command::Return { bench, cell }),
            (Held::Card(_) | Held::Core | Held::Bench(_), Hit::Unit(unit)) if t.can_star(h.what, unit) => Some(Command::StarUp { with: h.what, unit }),
            // Nobody to melt into: he takes the place, the other one goes to the bench.
            (Held::Card(_) | Held::Bench(_), Hit::Unit(on)) if mine(on).is_some() => Some(twin().map_or(Command::Replace { with: h.what, unit: on }, |unit| Command::StarUp { with: h.what, unit })),
            (Held::Unit(unit), Hit::Cell(cell)) if mine(unit).is_some_and(|u| u.cell != cell) => Some(Command::Move { unit, cell }),
            (Held::Unit(a), Hit::Unit(b)) if a != b && mine(b).is_some() => Some(Command::Swap { a, b }),
            (Held::Card(hand), Hit::Bench(_)) => Some(Command::Reserve { hand }),
            (Held::Card(_) | Held::Unit(_) | Held::Bench(_), Hit::Furnace) if !t.dear(h.what) => Command::sale(h.what),
            (Held::Unit(unit), Hit::Hand(_) | Hit::Bench(_)) => Some(Command::Recall { unit }),
            // Only a real drag; a stray click beside the board must not send him away.
            (Held::Unit(unit), Hit::Outside) if !h.stick => Some(Command::Recall { unit }),
            _ => None,
        };
        let Some(c) = command else { return self.put_back() };
        let shown = match c {
            Command::Offer { .. } => Effect::Offer,
            Command::Recall { .. } | Command::Reserve { .. } => Effect::Recall,
            Command::Sell { .. } | Command::SellBench { .. } | Command::SellHand { .. } => Effect::Sell,
            Command::StarUp { unit, .. } if mine(unit).is_some_and(|u| u.star == 4) => Effect::Bud,
            _ => Effect::Drop,
        };
        self.send(c, shown, t);
    }

    /// Gives the order for what is in the hand, or says why not.
    fn send(&mut self, c: Command, shown: Effect, t: &dyn Table) {
        match t.allows(&c) {
            Err(Reason::Other) => self.put_back(),
            Err(r) => self.empty(Effect::Refuse(r)),
            Ok(()) => {
                self.act(c);
                self.empty(shown);
                self.show(Effect::Recompute);
            }
        }
    }

    // ---- keys and buttons ----

    fn key(&mut self, key: Key, ctrl: bool, alt: bool, t: &dyn Table) {
        if self.menu && key != Key::Esc || alt || ctrl != (key == Key::Z) {
            return;
        }
        let place = t.phase() == Phase::Place;
        let free = place && self.mode == Mode::Free;
        match key {
            Key::Digit(n @ 1..=5) if t.phase() == Phase::Draft && t.draft_size().is_some() => self.activate(Hit::Draft(n - 1), t),
            Key::LockDigit(n @ 1..=5) => self.activate(Hit::Button(Button::LockDraft(n - 1)), t),
            Key::Enter if t.phase() == Phase::Draft => self.activate(Hit::Button(Button::Confirm), t),
            Key::R if t.phase() == Phase::Draft && t.draft_size().is_some() && !self.trainer => self.activate(Hit::Button(Button::Refresh), t),
            // The carry limit applies at Ready, not to the cards just picked this night.
            Key::Digit(n) if free && n >= 1 && n as usize <= t.hand() => {
                let card = Held::Card(n - 1);
                let same = self.holding.is_some_and(|h| h.what == card);
                self.put_back();
                if !same {
                    self.pick_up(card, true);
                }
            }
            Key::Digit(_) => {}
            Key::V => self.v_down = true,
            Key::Enter if place => self.go(t),
            Key::Z if free => self.undo(t),
            Key::P => self.activate(Hit::Button(Button::Pause), t),
            Key::Period => self.activate(Hit::Button(Button::StepOnce), t),
            Key::R => self.activate(Hit::Button(Button::Rewind), t),
            Key::Tab => self.activate(Hit::Button(Button::SwitchSide), t),
            Key::F1 if self.trainer => self.close_trainer(),
            Key::F1 if t.lan() => self.act(Command::TrainerAsk),
            Key::F1 => self.open_trainer(),
            Key::Esc if self.menu => {
                self.menu = false;
                self.show(Effect::Menu(false));
            }
            Key::Esc => {
                if self.let_go() {
                } else if self.trainer {
                    self.close_trainer();
                } else {
                    self.menu = true;
                    self.show(Effect::Menu(true));
                }
            }
            _ => {}
        }
    }

    fn key_up(&mut self, key: Key) {
        if key == Key::V {
            self.v_down = false;
        }
    }

    fn activate(&mut self, w: Hit, t: &dyn Table) {
        let trainer = self.trainer;
        match w {
            Hit::Button(Button::Go) => self.go(t),
            Hit::Button(Button::LockDraft(i)) if t.phase() == Phase::Draft && self.mode == Mode::Free => {
                if (i as usize) < t.draft_size().unwrap_or(0).min(sim::game::OFFER_SIZE) {
                    if self.draft_locks & (1 << i) == 0 && self.draft_locks.count_ones() >= sim::game::DRAFT_LIMIT as u32 {
                        return self.show(Effect::Shake);
                    }
                    self.draft_locks ^= 1 << i;
                }
            }
            Hit::Button(button @ (Button::Confirm | Button::SkipDraft | Button::Refresh))
                if t.phase() == Phase::Draft && t.draft_size().is_some() && self.mode == Mode::Free => {
                let c = match button {
                    Button::Refresh if self.draft_locks != 0 => Command::RefreshLocked { mask: self.draft_locks },
                    Button::Refresh => Command::Refresh,
                    Button::SkipDraft => Command::Draft { mask: 0 },
                    _ => Command::Draft { mask: self.selected_mask() },
                };
                if let Err(reason) = t.allows(&c) { return self.show(Effect::Refuse(reason)); }
                self.spend();
                if matches!(c, Command::Draft { .. }) { self.draft_locks = 0; }
                self.restore_selection(self.draft_locks);
                self.act(c);
                if matches!(c, Command::Draft { mask } if mask != 0) { self.show(Effect::Fly); }
            }
            Hit::Button(Button::Pause) if t.phase() == Phase::Battle && !t.lan() => self.act(if t.paused() { Command::Resume } else { Command::Pause }),
            Hit::Button(Button::StepOnce) if trainer && t.paused() => self.cheat(Command::StepOnce),
            Hit::Button(Button::Rewind) if trainer => self.cheat(Command::Rewind),
            Hit::Button(Button::Clear) if trainer => self.cheat(Command::ClearAll),
            Hit::Button(Button::SwitchSide) if trainer => self.cheat(Command::SwitchSide),
            Hit::Button(Button::Horde) if trainer => self.cheat(Command::Horde),
            Hit::Toggle(x) if trainer => self.cheat(Command::Cheat(x, !t.toggle(x))),
            Hit::Head(kind) if trainer => {
                self.put_back();
                self.pick = Some(Pick { kind, star: self.star });
            }
            Hit::Star(star) => {
                self.star = star;
                if let Some(p) = &mut self.pick {
                    p.star = star;
                }
            }
            Hit::Draft(i) if t.phase() == Phase::Draft && self.mode == Mode::Free => {
                let fair = t.draft_size();
                if i as usize >= fair.unwrap_or(3).min(sim::game::OFFER_SIZE) { return; }
                if let Some(k) = self.kept.iter().position(|x| *x == i) {
                    self.kept.remove(k);
                } else if self.kept.len() >= sim::game::DRAFT_LIMIT as usize {
                    return self.show(Effect::Shake);
                } else {
                    self.kept.push(i);
                }
                if fair.is_none() && let [a, b] = self.kept[..] {
                    self.act(Command::Keep { a: a.min(b), b: a.max(b) });
                    self.show(Effect::Fly);
                    self.kept.clear();
                }
            }
            Hit::Hand(hand) => {
                if let Mode::Discard(left) = self.mode {
                    self.act(Command::Discard { hand });
                    self.mode = Mode::Discard(left - 1);
                    if left == 1 {
                        self.lock();
                        self.act(Command::Ready);
                    }
                }
            }
            _ => {}
        }
    }

    fn lock(&mut self) {
        self.mode = Mode::Locked;
        self.show(Effect::HandAway);
    }

    fn go(&mut self, t: &dyn Table) {
        if t.phase() != Phase::Place {
            return;
        }
        if self.holding.is_some() {
            return self.show(Effect::Shake);
        }
        match self.mode {
            Mode::Free if t.hand() > t.hand_limit() => {
                self.mode = Mode::Discard(t.hand() - t.hand_limit());
                self.show(Effect::Lift);
            }
            Mode::Free => {
                self.act(Command::Ready);
                self.lock();
            }
            Mode::Locked if t.lan() && !t.foe_ready() => {
                self.act(Command::Unready);
                self.mode = Mode::Free;
                self.show(Effect::HandBack);
            }
            _ => {}
        }
    }

    fn undo(&mut self, t: &dyn Table) {
        if self.holding.is_some() {
            return self.put_back();
        }
        match t.undo() {
            Undo::Nothing => {}
            Undo::No(r) => self.show(Effect::Refuse(r)),
            Undo::Yes => {
                let skip = self.undone.is_some_and(|at| self.now - at < UNDO_MS);
                self.undone = Some(self.now);
                self.act(Command::Undo);
                self.show(Effect::Reverse { skip });
                self.show(Effect::Recompute);
            }
        }
    }

    fn time_up(&mut self, t: &dyn Table) {
        self.put_back();
        match t.phase() {
            Phase::Draft => {
                self.kept.clear();
                self.draft_locks = 0;
                self.show(Effect::AutoKeep);
            }
            Phase::Place if self.mode == Mode::Locked => return,
            Phase::Place => {}
            _ => return,
        }
        if t.phase() == Phase::Place && t.hand() > t.hand_limit() {
            self.show(Effect::AutoDiscard);
        }
        self.lock();
    }

    fn open_trainer(&mut self) {
        self.trainer = true;
        self.act(Command::Trainer(true));
    }

    fn close_trainer(&mut self) {
        self.trainer = false;
        self.pick = None;
        self.spend();
        self.act(Command::Trainer(false));
        self.show(Effect::PanelOff);
    }

    // ---- fight ----

    fn step(&mut self, t: &dyn Table) {
        if t.phase() != Phase::Battle {
            return;
        }
        // The light rests while the menu is open.
        if !self.menu {
            self.light = self.ground;
        }
        if let Some(g) = self.light {
            self.act(Command::Light(g));
        }
    }

    // ---- what follows from the state ----

    fn settle(&mut self, t: &dyn Table) {
        self.settle_snap(t);
        self.settle_spot(t);
        self.settle_rehearsal(t);
        self.settle_ledge(t);
        self.settle_tip(t);
    }

    fn settle_snap(&mut self, t: &dyn Table) {
        let before = self.snap;
        self.snap = match (self.holding, self.ground) {
            (Some(Holding { what: what @ (Held::Card(_) | Held::Core | Held::Bench(_)), .. }), Some(g)) if !matches!(self.hit, Hit::Nothing | Hit::Bench(_) | Hit::Furnace) => {
                let far = |u: &UnitView| (u.at[0] - g[0]).hypot(u.at[1] - g[1]);
                let fits = |u: &&UnitView| u.mine && t.can_star(what, u.id);
                let kept = t.units().iter().filter(fits).find(|u| Some(u.id) == before && far(u) <= SNAP_OUT);
                kept.or_else(|| t.units().iter().filter(fits).filter(|u| far(u) <= SNAP_IN).min_by(|a, b| far(a).total_cmp(&far(b)))).map(|u| u.id)
            }
            _ => None,
        };
        if self.snap == before {
            return;
        }
        match self.snap {
            Some(u) => {
                self.show(Effect::Snap(u));
                if t.lan() && t.units().iter().any(|x| x.id == u && x.star == 4) {
                    self.show(Effect::WarnNoUndo);
                }
            }
            None if self.holding.is_some() => self.show(Effect::Unsnap),
            None => {}
        }
    }

    fn settle_spot(&mut self, t: &dyn Table) {
        let home = |u: u16| t.units().iter().find(|x| x.id == u).map(|x| x.cell);
        let spot = self.holding.and_then(|h| match (h.what, self.snap, self.hit) {
            (_, Some(u), _) => Some(Spot::Unit(u)),
            (Held::Card(_) | Held::Bench(_), _, Hit::Cell(c)) => Some(Spot::Cell(c)),
            (Held::Card(_) | Held::Bench(_), _, Hit::Unit(b)) if t.units().iter().any(|x| x.id == b && x.mine) && !t.units().iter().any(|x| x.mine && t.can_star(h.what, x.id)) => Some(Spot::Unit(b)),
            (Held::Unit(u), _, Hit::Cell(c)) if home(u) != Some(c) => Some(Spot::Cell(c)),
            (Held::Unit(a), _, Hit::Unit(b)) if a != b && t.units().iter().any(|x| x.id == b && x.mine) => Some(Spot::Unit(b)),
            _ => None,
        });
        if spot != self.spot {
            if let Some(old) = self.spot {
                self.show(Effect::Clear(old));
            }
            self.spot = spot;
            self.drawn = false;
        }
        if self.gap_on && (self.spot.is_some() || self.holding.is_none()) {
            self.gap_on = false;
            self.show(Effect::ClearGap);
        }
        if std::mem::take(&mut self.gap_due) && self.spot.is_none() && self.holding.is_some() {
            for row in t.open_rows() {
                if !std::mem::replace(&mut self.gap_shown[row as usize], true) {
                    self.gap_on = true;
                    self.show(Effect::Gap(row));
                }
            }
        }
        let Some(h) = self.holding else { return };
        if let (Some(s), false) = (self.spot, self.drawn) {
            if t.preview_ready(h.what, s) {
                self.drawn = true;
                self.show(Effect::Preview(s));
            }
        }
        if self.carried_over != self.hit {
            self.carried_over = self.hit;
            match (h.what, self.hit) {
                (Held::Unit(unit), x) if (matches!(x, Hit::Hand(_) | Hit::Bench(_)) || x == Hit::Outside && !h.stick) && t.allows(&Command::Recall { unit }).is_ok() => self.show(Effect::BenchHint),
                (Held::Card(hand), Hit::Bench(_)) if t.allows(&Command::Reserve { hand }).is_ok() => self.show(Effect::BenchHint),
                (Held::Card(hand), Hit::MyMainTower) if t.allows(&Command::Offer { hand }).is_ok() => self.show(Effect::OfferHint),
                _ => {}
            }
        }
    }

    fn settle_rehearsal(&mut self, t: &dyn Table) {
        let may = t.phase() == Phase::Place || self.trainer && t.paused();
        let want = (self.v_down && may && !self.menu).then_some(self.spot);
        if want != self.rehearse {
            self.rehearse = want;
            self.show(want.map_or(Effect::RehearseOff, Effect::Rehearse));
        }
    }

    fn settle_ledge(&mut self, t: &dyn Table) {
        let want = match t.phase() {
            Phase::Draft | Phase::Place => t.breaches(self.holding.map(|h| h.what).zip(self.spot)).unwrap_or_default(),
            _ => vec![],
        };
        if want == self.ledge {
            return;
        }
        for (row, _) in std::mem::replace(&mut self.ledge, want.clone()) {
            if want.iter().all(|w| w.0 != row) {
                self.show(Effect::LedgeClear(row));
            }
        }
        for (row, points) in want {
            self.show(Effect::LedgeRed(row));
            self.show(if points > 0 { Effect::Toll { row, points } } else { Effect::RageIcon(row) });
        }
    }

    fn settle_tip(&mut self, t: &dyn Table) {
        let may = matches!(t.phase(), Phase::Draft | Phase::Place) && self.holding.is_none() && self.pick.is_none() && self.left.is_none() && !self.menu;
        let over = match self.hit {
            Hit::Unit(u) if may && self.quiet.is_none() => Some(u),
            _ => None,
        };
        if self.hover.map(|h| h.0) != over {
            self.hover = over.map(|u| (u, self.now));
        }
        let tip = self.hover.filter(|(_, since)| self.tip.is_some() || self.now - since >= TIP_MS).map(|h| h.0);
        if tip != self.tip {
            self.tip = tip;
            self.show(tip.map_or(Effect::TipOff, Effect::Tip));
        }
    }

    pub fn holding(&self) -> Option<Held> {
        self.holding.map(|h| h.what)
    }
    /// How far somebody dear has melted, 0 to 1.
    pub fn melting(&self) -> f32 {
        self.melt.map_or(0.0, |at| ((self.now - at) as f32 / MELT_MS as f32).min(1.0))
    }
    /// Stays on the pointer without a button.
    pub fn sticky(&self) -> bool {
        self.holding.is_some_and(|h| h.stick)
    }
    pub fn locked(&self) -> bool {
        self.mode == Mode::Locked
    }
    /// Cards still to give up before the fight.
    pub fn discarding(&self) -> Option<usize> {
        if let Mode::Discard(n) = self.mode { Some(n) } else { None }
    }
    pub fn menu(&self) -> bool {
        self.menu
    }
    pub fn picked(&self) -> Option<Pick> {
        self.pick
    }
    pub fn star(&self) -> u8 {
        self.star
    }
    pub fn trainer(&self) -> bool {
        self.trainer
    }
    /// Slot bitset sent with each paid refresh until the draft ends.
    pub fn draft_locks(&self) -> u8 { self.draft_locks }
    /// Cards selected for confirmation, independent of refresh locks.
    pub fn kept(&self) -> &[u8] {
        &self.kept
    }

    /// What is in the hand and where it would go.
    pub fn trial(&self) -> Option<(Held, Spot)> {
        self.holding.map(|h| h.what).zip(self.spot)
    }

    /// Short name of the state, for logs and tests.
    pub fn state(&self) -> String {
        if self.menu {
            return "menu".into();
        }
        match self.mode {
            Mode::Discard(_) => return "discard".into(),
            Mode::Locked => return "locked".into(),
            Mode::Free => {}
        }
        if let Some(p) = self.pick {
            return format!("trainer-hold {p}");
        }
        if let Some(h) = self.holding {
            return match (self.snap, self.spot, self.hit) {
                (Some(u), ..) => format!("snap unit:{u}"),
                (_, Some(Spot::Cell(c)), _) => format!("over-cell {}", Spot::Cell(c)),
                (_, _, Hit::Outside) if matches!(h.what, Held::Unit(_)) && !h.stick => "over-outside".into(),
                _ => format!("hold-{} {}", if h.stick { "stick" } else { "drag" }, h.what),
            };
        }
        if self.trainer {
            return "trainer-idle".into();
        }
        match self.phase {
            Some(Phase::Draft) => "draft".into(),
            Some(Phase::Reveal) => "reveal".into(),
            Some(Phase::Battle) => "battle".into(),
            Some(Phase::TowerHit) => "towerhit".into(),
            Some(Phase::Result) => "result".into(),
            _ => match (self.tip, self.hover) {
                (Some(u), _) => format!("hover unit:{u}"),
                (_, Some((u, _))) => format!("hover-wait unit:{u}"),
                _ => "idle".into(),
            },
        }
    }
}

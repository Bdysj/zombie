//! One player's side of a match: cards, light, the units on the board, and what may be done with them.
//!
//! Planning is private and only touches this struct, so the two sides can plan in any order and a network client
//! may hold back the other player's commands until both are ready.

use crate::board::{Cell, Side, TOWERS};
use crate::codec_struct;
use crate::data::{Kind, Rules};
use crate::rng::Rng;

pub const REFRESH_COST: i32 = 2;
pub const OFFER_SIZE: usize = 5;
pub const DRAFT_LIMIT: u32 = 3;

/// A hand card has tonight’s level; units on the board and bench use their actual stars.
pub const fn sell_value(star: u8) -> i32 { 2 * star as i32 }

/// Cards of one bag. The ace is in it twice.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Deck {
    pub ace: Kind,
    pub bag: Vec<Kind>,
    pub uniform: bool,
}
codec_struct!(Deck { ace, bag, uniform });

impl Deck {
    /// The same roster for the client and simulation runs. Choose an ace from each side.
    pub fn garden(plant_ace: Kind, zombie_ace: Kind) -> [Self; 2] {
        use Kind::*;
        [
            Self::fair(plant_ace, &[Pea, Nut, Frost, Sunflower, MelonPult, PotatoMine, Chomper, LanternBerry,
                StormIris, FistRadish, PrismLotus, ThornPod, MistBell,
                ChronoBloom, SnareVine, HiveTree, MirrorOrchid, VoidCap]),
            Self::fair(zombie_ace, &[Charger, Normal, Buckethead, Digger, Gargantuar, Newspaper, Catapult, MothCatcher,
                DrumZombie, SickleZombie, LanternGuard, FrostSmith, BellRunner,
                StitchDoc, SwapMage, PuppetMaster, BlastEngineer, DirgeBard]),
        ]
    }

    /// Default garden: each eligible kind appears at most once in an offer.
    /// The ace still matters in combat, but never has extra draw weight.
    pub fn fair(ace: Kind, kinds: &[Kind]) -> Deck {
        let mut deck = Self::small(ace, kinds, 2);
        deck.uniform = true;
        deck
    }

    /// Only distinct, still eligible cards count. Copies and the ace have no extra weight.
    pub(super) fn pool(&self) -> Vec<Kind> {
        let mut pool = Vec::new();
        for &kind in &self.bag {
            if !pool.contains(&kind) { pool.push(kind); }
        }
        pool
    }

    /// The rule: eight kinds of one side, the ace counted twice.
    pub fn new(ace: Kind, kinds: &[Kind]) -> Option<Deck> {
        let fits = kinds.len() == 8 && kinds.contains(&ace) && kinds.iter().all(|k| k.side() == ace.side());
        let twice = (1..kinds.len()).any(|i| kinds[..i].contains(&kinds[i]));
        (fits && !twice).then(|| Deck::small(ace, kinds, 1))
    }
    /// Any kinds, `each` copies of the others; for the first playable build and for tests.
    pub fn small(ace: Kind, kinds: &[Kind], each: usize) -> Deck {
        let mut bag = vec![ace, ace];
        for k in kinds.iter().filter(|k| **k != ace) {
            bag.extend(std::iter::repeat_n(*k, each));
        }
        Deck { ace, bag, uniform: false }
    }
}

/// A unit that stays from night to night.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Fighter {
    pub id: u32,
    pub kind: Kind,
    pub star: u8,
    pub cell: Cell,
    /// Light spent on it so far.
    pub spent: i32,
    /// Came onto the board tonight and may still be moved freely.
    pub fresh: bool,
    /// Sealed in its bud tonight.
    pub bud: bool,
    /// The fifth card is paid for; only the light is needed to try again.
    pub fifth: bool,
    /// Seconds its bud has held so far, all nights together.
    pub torn: u8,
    /// Laid by from the hand and not paid for yet: the price falls due when he first comes onto the board.
    pub owed: bool,
}
codec_struct!(Fighter { id, kind, star, cell, spent, fresh, bud, fifth, torn, owed });

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cmd {
    /// Select a position in tonight’s pact offer, not a configuration index.
    Pact { index: u8 },
    /// Compatibility command: keep exactly two shown cards by position.
    Keep { a: u8, b: u8 },
    /// For the fair deck, keep up to three cards in offer order. Zero skips the offer.
    Draft { mask: u8 },
    /// Last tentative draft received before the common deadline. Does not consume the offer.
    MarkDraft { mask: u8 },
    /// Spend light for a different offer before confirming a draft.
    Refresh,
    /// Same purchase, preserving the shown cards at the indicated positions.
    /// Locks are local choices, not part of a confirmed draft or a later night.
    RefreshLocked { mask: u8 },
    /// With one of the same name and star on the board: melts into him, wherever it is dropped. Else a new unit; whoever
    /// stands on the cell goes to the bench.
    Play { card: u8, cell: Cell },
    /// A card straight onto the bench, for nothing; its price falls due when he comes onto the board.
    Reserve { card: u8 },
    /// Uses a crystal as a card of the unit on this cell.
    PlayCrystal { cell: Cell },
    /// Gives a card to the tower for light, once a night.
    Offer { card: u8 },
    Move { from: Cell, to: Cell },
    /// From the board to the bench, for nothing.
    Recall { cell: Cell },
    /// Selling removes the card or unit and returns two light per star.
    SellHand { card: u8 },
    Sell { cell: Cell },
    SellBench { bench: u8 },
    /// From the bench to the board, for nothing unless he is still owed. Like a card: melts into his twin, changes with whoever stands there.
    Return { bench: u8, cell: Cell },
    Discard { card: u8 },
    Undo,
    Ready,
    NotReady,
}

/// Why a command is refused.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Deny {
    NotNow,
    /// Confirm or skip the current offer before getting ready.
    KeepFirst,
    NoSuchCard,
    BadCell,
    NoLight,
    BoardFull,
    /// Candidates for five stars cannot be raised.
    Sealed,
    TopStar,
    OfferedAlready,
    NoCrystal,
    NothingToUndo,
    NoSuchUnit,
    BadStar,
    /// Nobody is pushed off the bench any more: it has to be made free first.
    BenchFull,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Player {
    pub side: Side,
    pub deck: Deck,
    pub bag: Vec<Kind>,
    pub rng: Rng,
    /// Indices in the frozen tactics profile, in screen order.
    pub pact_offers: Vec<u8>,
    /// Confirmed pacts in acquisition order, independent of the undo stack.
    pub pacts: Vec<u8>,
    /// Cards shown tonight, still to be chosen from.
    pub shown: Vec<Kind>,
    /// None = untouched, Some(0) = intentionally empty.
    pub marked: Option<u8>,
    /// Oldest first.
    pub hand: Vec<Kind>,
    pub light: i32,
    pub crystals: u8,
    pub towers: [i32; 3],
    pub units: Vec<Fighter>,
    /// Taken off the board, oldest first, at most `BENCH`. Their `cell` is where they stood last.
    pub bench: Vec<Fighter>,
    pub next_id: u32,
    pub cap: u8,
    /// Star of the cards tonight.
    pub level: u8,
    /// Always 0, everybody moves freely. Only `client/src/game.rs` still reads it.
    pub moves: u8,
    pub offered: bool,
    pub ready: bool,
    /// Tonight's cards are certain to hold the ace, because last night's did not.
    pub ace_due: bool,
    /// Nights in a row with a negative score.
    pub behind: u8,
    /// Light earned by tearing down a bud, paid out next night on top of everything else.
    pub bonus: i32,
    /// Online the enemy reacts to a bud at once, so sealing cannot be undone. Against the computer it can.
    pub seal_final: bool,
    /// Toy box: light is not used up; the fifth card makes five stars at once.
    pub free_light: bool,
    pub blooms: bool,
    /// Earlier states of this planning phase, for `Undo`.
    pub past: Vec<Plan>,
}
codec_struct!(Player { side, deck, bag, rng, pact_offers, pacts, shown, marked, hand, light, crystals, towers, units, bench, next_id, cap, level, moves, offered, ready, ace_due, behind, bonus, seal_final, free_light, blooms, past });

/// The part of a player that planning changes.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Plan {
    // A sold five-star unit can return a retired kind to the pool. Undo that as well.
    deck_bag: Vec<Kind>,
    pub hand: Vec<Kind>,
    pub light: i32,
    pub crystals: u8,
    pub units: Vec<Fighter>,
    pub bench: Vec<Fighter>,
    pub offered: bool,
}
codec_struct!(Plan { deck_bag, hand, light, crystals, units, bench, offered });

/// Most units on the bench; one more pushes out the oldest.
pub const BENCH: usize = 3;

impl Player {
    pub fn new(side: Side, deck: Deck, seed: u64, seal_final: bool) -> Player {
        Player {
            side,
            bag: Vec::new(),
            deck,
            rng: Rng::new(seed),
            pact_offers: Vec::new(),
            pacts: Vec::new(),
            shown: Vec::new(),
            marked: None,
            hand: Vec::new(),
            light: 0,
            crystals: 0,
            towers: TOWERS,
            units: Vec::new(),
            bench: Vec::new(),
            next_id: 0,
            cap: 0,
            level: 1,
            moves: 0,
            offered: false,
            ready: false,
            ace_due: false,
            behind: 0,
            bonus: 0,
            seal_final,
            free_light: false,
            blooms: false,
            past: Vec::new(),
        }
    }

    fn take(&mut self) -> Option<Kind> {
        if self.bag.is_empty() {
            self.bag = self.deck.bag.clone();
        }
        if self.bag.is_empty() {
            return None;
        }
        let n = self.rng.below(self.bag.len());
        Some(self.bag.remove(n))
    }

    /// Starts a night: income, limits, cards.
    pub(super) fn dawn_of_night(&mut self, r: &Rules, night: u8) {
        let n = (night as usize).clamp(1, 9) - 1;
        let extra = r.catch_up[(self.behind as usize).min(2)];
        self.light = self.light.saturating_add(r.night_light[n])
            .saturating_add(extra).saturating_add(std::mem::take(&mut self.bonus));
        self.cap = r.night_cap[n];
        (self.offered, self.ready) = (false, false);
        self.marked = None;
        self.past.clear();
        // Whoever is smaller than tonight's cards grows with them, so that nobody is left without a partner.
        self.level = Player::card_star(r, night);
        for u in self.units.iter_mut().chain(&mut self.bench) {
            u.fresh = false;
            u.star = u.star.max(self.level);
            // On his way to five: goes on from where he was, for nothing.
            u.bud |= u.fifth && u.star == 4;
        }
        self.merge();
        // A kind that has reached five stars brings no more cards.
        for u in self.units.iter().chain(&self.bench).filter(|u| u.star == 5) {
            self.deck.bag.retain(|k| *k != u.kind);
            self.bag.retain(|k| *k != u.kind);
        }
        if self.deck.uniform {
            // Fresh sample without replacement for each offer. Drawing a card last
            // night or declining it does not make it less likely to appear tonight.
            let mut pool = self.deck.pool();
            self.rng.shuffle(&mut pool);
            pool.truncate(OFFER_SIZE);
            self.ace_due = false;
            if night == 1 { self.hand.extend(pool); } else { self.shown = pool; }
            return;
        }
        let ace = self.deck.ace;
        // The first night offers one of every kind, up to five, so that there is a real choice from the start.
        let mut cards: Vec<Kind> = if night == 1 {
            self.bag = self.deck.bag.clone();
            let mut kinds = vec![ace];
            self.deck.bag.iter().for_each(|k| if !kinds.contains(k) { kinds.push(*k) });
            while kinds.len() > 5 {
                let n = 1 + self.rng.below(kinds.len() - 1);
                kinds.remove(n);
            }
            kinds.iter().for_each(|k| { self.bag.iter().position(|b| b == k).map(|n| self.bag.remove(n)); });
            kinds
        } else {
            (0..3).filter_map(|_| self.take()).collect()
        };
        if (night == 1 || self.ace_due) && !cards.is_empty() && self.deck.bag.contains(&ace) && !cards.contains(&ace) {
            // Swap one card for an ace; a bag without one is filled up first.
            if !self.bag.contains(&ace) {
                self.bag.extend(self.deck.bag.iter().copied());
            }
            let k = self.bag.iter().position(|c| *c == ace).unwrap_or(0);
            self.bag.remove(k);
            let n = self.rng.below(cards.len());
            self.bag.push(std::mem::replace(&mut cards[n], ace));
        }
        self.ace_due = !cards.contains(&ace);
        // Two or fewer leave nothing to choose.
        if night == 1 || cards.len() < 3 {
            self.hand.extend(cards);
        } else {
            self.shown = cards;
        }
    }

    fn refresh(&mut self, mask: u8) -> Result<(), Deny> {
        if !self.deck.uniform || self.shown.is_empty() { return Err(Deny::NotNow); }
        if mask >> self.shown.len().min(OFFER_SIZE) != 0 { return Err(Deny::NoSuchCard); }
        let locked = mask.count_ones() as usize;
        if locked == self.shown.len() { return Err(Deny::NotNow); }
        if locked > DRAFT_LIMIT as usize { return Err(Deny::NoSuchCard); }
        let mut pool = self.deck.pool();
        // A sale followed by Undo can have put a maxed type back in the bag.
        pool.retain(|k| !self.units.iter().chain(&self.bench).any(|u| u.star == 5 && u.kind == *k));
        let size = OFFER_SIZE.min(pool.len());
        // A changed pool must not move a locked card, duplicate it or restore a retired kind.
        if mask >> size != 0 { return Err(Deny::NoSuchCard); }
        let pinned = |i: usize| mask & (1 << i) != 0;
        for i in (0..size).filter(|&i| pinned(i)) {
            let pos = pool.iter().position(|k| *k == self.shown[i]).ok_or(Deny::NoSuchCard)?;
            pool.remove(pos);
        }
        let draws = size - locked;
        if draws == 0 || pool.iter().all(|k| self.shown.contains(k)) { return Err(Deny::NotNow); }
        if self.light < REFRESH_COST { return Err(Deny::NoLight); }
        // Uniform permutations of unlocked kinds, conditioned on at least one new kind.
        // No RNG or balance changes before all checks have passed.
        loop {
            self.rng.shuffle(&mut pool);
            if pool.iter().take(draws).any(|k| !self.shown.contains(k)) { break; }
        }
        pool.truncate(draws);
        for i in (0..size).filter(|&i| pinned(i)) { pool.insert(i, self.shown[i]); }
        self.shown = pool;
        self.marked = (mask != 0).then_some(mask);
        self.light -= REFRESH_COST;
        // Old plans contain the pre-payment balance. Undo must never restore it.
        self.past.clear();
        Ok(())
    }

    fn collect_offer(&mut self, mask: u8) {
        self.marked = None;
        self.default_pact();
        for (i, kind) in std::mem::take(&mut self.shown).into_iter().enumerate() {
            if i < OFFER_SIZE && mask & (1 << i) != 0 {
                self.hand.push(kind);
            } else if !self.deck.uniform {
                self.bag.push(kind);
            }
        }
        // No earlier hand snapshot should erase cards after a confirmed choice.
        self.past.clear();
    }

    pub(super) fn valid_mark(&self) -> bool {
        self.marked.is_none_or(|mask| self.deck.uniform && !self.shown.is_empty()
            && mask.count_ones() <= DRAFT_LIMIT && mask >> self.shown.len().min(OFFER_SIZE) == 0)
    }

    /// Honour an explicit selection; otherwise keep the ace, then the first cards that fit.
    pub(super) fn timed_out(&mut self) {
        let limit = if self.deck.uniform { DRAFT_LIMIT } else { 2 };
        let shown = &self.shown[..self.shown.len().min(OFFER_SIZE)];
        let mut mask = shown.iter().position(|k| *k == self.deck.ace).map_or(0u8, |i| 1 << i);
        for i in 0..shown.len() {
            if mask.count_ones() >= limit { break; }
            mask |= 1 << i;
        }
        self.collect_offer(self.marked.unwrap_or(mask));
        self.ready = true;
    }

    pub fn at(&self, cell: Cell) -> Option<usize> {
        self.units.iter().position(|u| u.cell == cell)
    }

    pub fn cost(&self, r: &Rules, k: Kind) -> i32 {
        r.unit(k).cost
    }

    fn plan(&self) -> Plan {
        Plan { deck_bag: self.deck.bag.clone(), hand: self.hand.clone(), light: self.light, crystals: self.crystals, units: self.units.clone(), bench: self.bench.clone(), offered: self.offered }
    }

    fn restore(&mut self, p: Plan) {
        self.deck.bag = p.deck_bag;
        (self.hand, self.light, self.crystals, self.units, self.bench, self.offered) = (p.hand, p.light, p.crystals, p.units, p.bench, p.offered);
    }

    /// What a command would do, without doing it. The light it costs, negative when light comes back.
    pub fn check(&self, r: &Rules, cmd: Cmd) -> Result<i32, Deny> {
        let mut copy = self.clone();
        copy.apply(r, cmd)?;
        Ok(self.light - copy.light)
    }

    /// Cells where `cmd` (built from a cell) is allowed, for highlighting while something is held.
    pub fn legal_cells(&self, r: &Rules, cmd: impl Fn(Cell) -> Cmd) -> Vec<Cell> {
        Cell::all().filter(|c| self.check(r, cmd(*c)).is_ok()).collect()
    }

    /// Carries out a command. Returns the unit that was sealed in a bud by it, which the enemy sees at once.
    pub(super) fn apply(&mut self, r: &Rules, cmd: Cmd) -> Result<Option<Cell>, Deny> {
        match cmd {
            Cmd::Ready => {
                if !self.shown.is_empty() {
                    return Err(Deny::KeepFirst);
                }
                self.default_pact();
                self.ready = true;
                return Ok(None);
            }
            Cmd::NotReady => {
                self.ready = false;
                return Ok(None);
            }
            _ if self.ready => return Err(Deny::NotNow),
            Cmd::Pact { index } => return self.pick_pact(index).map(|()| None),
            Cmd::Refresh => return self.refresh(0).map(|()| None),
            Cmd::RefreshLocked { mask } => return self.refresh(mask).map(|()| None),
            Cmd::Draft { mask } | Cmd::MarkDraft { mask } => {
                if !self.deck.uniform || self.shown.is_empty() { return Err(Deny::NotNow); }
                if mask.count_ones() > DRAFT_LIMIT || mask >> self.shown.len().min(OFFER_SIZE) != 0 {
                    return Err(Deny::NoSuchCard);
                }
                if matches!(cmd, Cmd::MarkDraft { .. }) {
                    self.marked = Some(mask);
                } else {
                    self.collect_offer(mask);
                }
                return Ok(None);
            }
            Cmd::Keep { a, b } => {
                let (a, b) = (a as usize, b as usize);
                if self.shown.is_empty() {
                    return Err(Deny::NotNow);
                }
                if a == b || a.max(b) >= self.shown.len().min(OFFER_SIZE) {
                    return Err(Deny::NoSuchCard);
                }
                self.collect_offer((1 << a) | (1 << b));
                return Ok(None);
            }
            Cmd::Undo => {
                let p = self.past.pop().ok_or(Deny::NothingToUndo)?;
                self.restore(p);
                return Ok(None);
            }
            _ => {}
        }
        let before = self.plan();
        let sealed = match self.change(r, cmd) {
            Ok(s) => s,
            Err(e) => {
                self.restore(before);
                return Err(e);
            }
        };
        if sealed.is_some() && self.seal_final {
            // The enemy has seen it: no way back, neither for this nor for what was done before.
            self.past.clear();
        } else {
            self.past.push(before);
        }
        Ok(sealed)
    }

    fn pay(&mut self, n: i32) -> Result<(), Deny> {
        if self.free_light {
            return Ok(());
        }
        if self.light < n {
            return Err(Deny::NoLight);
        }
        self.light -= n;
        Ok(())
    }

    fn card(&mut self, n: u8) -> Result<Kind, Deny> {
        if n as usize >= self.hand.len() {
            return Err(Deny::NoSuchCard);
        }
        Ok(self.hand.remove(n as usize))
    }

    /// Star of every card played tonight: they grow as the match goes on.
    pub fn card_star(r: &Rules, night: u8) -> u8 {
        1 + r.card_nights.iter().filter(|n| night >= **n).count() as u8
    }

    /// The one a card of this kind would melt into: same kind, same star, not on its way to five.
    pub fn twin(&self, kind: Kind) -> Option<usize> {
        self.twin_of(kind, self.level)
    }
    /// The same for somebody of this star.
    pub fn twin_of(&self, kind: Kind, star: u8) -> Option<usize> {
        self.units.iter().position(|u| star < 5 && u.kind == kind && u.star == star && !u.bud && !u.fifth)
    }

    /// Takes the unit at `n` off the board.
    fn sit(&mut self, n: usize) -> Result<(), Deny> {
        if self.bench.len() >= BENCH {
            return Err(Deny::BenchFull);
        }
        let u = self.units.remove(n);
        self.bench.push(u);
        Ok(())
    }

    /// Light that comes back for him.
    pub fn worth(u: &Fighter) -> i32 {
        sell_value(u.star)
    }

    fn sell(&mut self, u: Fighter) {
        self.light = self.light.saturating_add(Player::worth(&u));
        // The last one with five stars is gone: his cards come again.
        if u.star == 5 && !self.deck.bag.contains(&u.kind) && self.units.iter().chain(&self.bench).all(|x| x.kind != u.kind || x.star < 5) {
            self.deck.bag.extend([u.kind; 2]);
        }
    }

    /// Makes room on `cell` for one more unit: whoever stands there goes to the bench.
    fn clear(&mut self, cell: Cell) -> Result<(), Deny> {
        match self.at(cell) {
            Some(n) => self.sit(n)?,
            None if self.units.len() >= self.cap as usize => return Err(Deny::BoardFull),
            None => {}
        }
        Ok(())
    }

    /// One star more for the unit at `n`; the fourth makes it a candidate for five. Returns its cell if so.
    fn grow(&mut self, n: usize) -> Option<Cell> {
        let u = &mut self.units[n];
        if u.star < 4 || self.blooms {
            u.star += 1;
            return None;
        }
        (u.fifth, u.bud) = (true, true);
        Some(u.cell)
    }

    /// Two of the same kind and star become one of the next, again and again. The older one stays where it stands.
    fn merge(&mut self) -> Option<Cell> {
        let mut sealed = None;
        loop {
            let open = |u: &Fighter| u.star < 5 && !u.bud && !u.fifth;
            let pair = (0..self.units.len()).flat_map(|a| (a + 1..self.units.len()).map(move |b| (a, b))).find(|(a, b)| {
                let (a, b) = (&self.units[*a], &self.units[*b]);
                a.kind == b.kind && a.star == b.star && open(a) && open(b)
            });
            let Some((a, b)) = pair else { return sealed };
            let (stay, go) = if self.units[a].id < self.units[b].id { (a, b) } else { (b, a) };
            self.units[stay].spent += self.units[go].spent;
            sealed = self.grow(stay).or(sealed);
            self.units.remove(go);
        }
    }


    fn change(&mut self, r: &Rules, cmd: Cmd) -> Result<Option<Cell>, Deny> {
        match cmd {
            Cmd::Play { card, cell } => {
                if !cell.valid() {
                    return Err(Deny::BadCell);
                }
                let kind = self.card(card)?;
                let twin = self.twin(kind);
                // With a twin on the board it may be dropped anywhere, also on somebody else: it finds him by itself.
                if twin.is_none() {
                    self.clear(cell)?;
                }
                let spent = self.cost(r, kind);
                self.pay(spent)?;
                if let Some(n) = twin {
                    self.units[n].spent += spent;
                    let sealed = self.grow(n);
                    return Ok(self.merge().or(sealed));
                }
                self.units.push(Fighter { id: self.next_id, kind, star: self.level, cell, spent, fresh: true, bud: false, fifth: false, torn: 0, owed: false });
                self.next_id += 1;
            }
            Cmd::Reserve { card } => {
                let kind = self.card(card)?;
                if self.bench.len() >= BENCH {
                    return Err(Deny::BenchFull);
                }
                // He has not stood anywhere yet.
                self.bench.push(Fighter { id: self.next_id, kind, star: self.level, cell: Cell::new(1, 1), spent: 0, fresh: true, bud: false, fifth: false, torn: 0, owed: true });
                self.next_id += 1;
            }
            Cmd::PlayCrystal { cell } => {
                if self.crystals == 0 {
                    return Err(Deny::NoCrystal);
                }
                let n = self.at(cell).ok_or(Deny::BadCell)?;
                if self.units[n].bud {
                    return Err(Deny::Sealed);
                }
                if self.units[n].star >= 5 {
                    return Err(Deny::TopStar);
                }
                self.crystals -= 1;
                let sealed = self.grow(n);
                return Ok(self.merge().or(sealed));
            }

            Cmd::Offer { card } => {
                if self.offered {
                    return Err(Deny::OfferedAlready);
                }
                self.card(card)?;
                self.offered = true;
                self.light = self.light.saturating_add(1);
            }
            Cmd::SellHand { card } => {
                self.card(card)?;
                self.light = self.light.saturating_add(sell_value(self.level));
            }
            Cmd::Discard { card } => {
                self.card(card)?;
            }
            Cmd::Move { from, to } => {
                if !to.valid() || from == to {
                    return Err(Deny::BadCell);
                }
                let a = self.at(from).ok_or(Deny::BadCell)?;
                let b = self.at(to);
                self.units[a].cell = to;
                if let Some(b) = b {
                    self.units[b].cell = from;
                }
            }
            Cmd::Recall { cell } => {
                let n = self.at(cell).ok_or(Deny::BadCell)?;
                self.sit(n)?;
            }
            Cmd::Sell { cell } => {
                let n = self.at(cell).ok_or(Deny::BadCell)?;
                let u = self.units.remove(n);
                self.sell(u);
            }
            Cmd::SellBench { bench } => {
                if bench as usize >= self.bench.len() {
                    return Err(Deny::NoSuchUnit);
                }
                let u = self.bench.remove(bench as usize);
                self.sell(u);
            }
            Cmd::Return { bench, cell } => {
                if !cell.valid() {
                    return Err(Deny::BadCell);
                }
                if bench as usize >= self.bench.len() {
                    return Err(Deny::NoSuchUnit);
                }
                // His own seat is free before anybody else needs one.
                let mut u = self.bench.remove(bench as usize);
                if u.owed {
                    let price = self.cost(r, u.kind);
                    self.pay(price)?;
                    (u.owed, u.spent) = (false, price);
                }
                if let Some(n) = (!u.bud && !u.fifth).then(|| self.twin_of(u.kind, u.star)).flatten() {
                    self.units[n].spent += u.spent;
                    let sealed = self.grow(n);
                    return Ok(self.merge().or(sealed));
                }
                self.clear(cell)?;
                self.units.push(Fighter { cell, ..u });
            }

            _ => return Err(Deny::NotNow),
        }
        Ok(None)
    }

    /// Brings the hand down to its limit when the fight starts: newest cards first, the ace last.
    pub(super) fn trim_hand(&mut self, limit: usize) {
        while self.hand.len() > limit {
            let n = self.hand.iter().rposition(|k| *k != self.deck.ace).unwrap_or(self.hand.len() - 1);
            self.hand.remove(n);
        }
    }
}

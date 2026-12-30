//! A rehearsal owns its own Rules and Battle. No rehearsal state is read by play, saves, or LAN.
//! Both the 3D workbench and gardenctl advance a scene through the same controller.
use super::{Battle, Event, Input, Life, Setup, Spawn, Unit};
use crate::{rng::Rng, Kind, Rules, TPS};
use serde::Deserialize;
use std::collections::{BTreeSet, VecDeque};

#[derive(Clone, Copy, Debug, Default, PartialEq, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Behavior {
    #[default]
    Auto,
    Dummy,
    Turret,
    Move,
    Basic,
    Skill,
    Manual,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Action {
    #[default]
    Basic,
    Skill,
    Ult,
    Status,
    Clear,
    Heal,
    Energy,
    Reset,
    Upper,
    Lower,
    Stun,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Control {
    kind: String,
    star: u8,
    col: u8,
    row: u8,
    #[serde(default)]
    behavior: Behavior,
    #[serde(default)]
    pub god: bool,
    #[serde(default)]
    energy: bool,
    #[serde(default)]
    no_cooldown: bool,
    #[serde(default)]
    root: bool,
    #[serde(default)]
    pub no_push: bool,
    #[serde(default)]
    no_counter: bool,
    #[serde(default)]
    respawn: i32,
    #[serde(default)]
    pub(super) target: Option<usize>,
    #[serde(default = "full")]
    hp: u8,
    #[serde(skip)]
    order: Option<Action>,
}
fn full() -> u8 {
    100
}
impl Control {
    pub fn dummy(&self) -> bool {
        self.behavior == Behavior::Dummy
    }
    pub fn no_counter(&self) -> bool {
        self.no_counter || self.dummy()
    }
    pub(super) fn rooted(&self) -> bool {
        self.root
            || matches!(
                self.behavior,
                Behavior::Dummy | Behavior::Manual | Behavior::Turret
            )
    }
    pub(super) fn may_cast(&self) -> bool {
        self.order.map_or(
            matches!(
                self.behavior,
                Behavior::Auto | Behavior::Skill | Behavior::Turret
            ),
            |a| a == Action::Skill,
        )
    }
    pub(super) fn may_attack(&self) -> bool {
        self.order.map_or(
            matches!(
                self.behavior,
                Behavior::Auto | Behavior::Basic | Behavior::Turret
            ),
            |a| a == Action::Basic,
        )
    }
    fn may_ult(&self) -> bool {
        self.order.map_or(
            matches!(self.behavior, Behavior::Auto | Behavior::Turret),
            |a| a == Action::Ult,
        )
    }
    pub fn behavior(&self) -> &'static str {
        match self.behavior {
            Behavior::Auto => "正常作战",
            Behavior::Dummy => "静止木桩",
            Behavior::Turret => "固定炮台",
            Behavior::Move => "只移动",
            Behavior::Basic => "仅普攻",
            Behavior::Skill => "仅技能",
            Behavior::Manual => "手动控制",
        }
    }
    pub fn cycle(&mut self) {
        use Behavior::*;
        self.behavior = match self.behavior {
            Auto => Dummy,
            Dummy => Turret,
            Turret => Move,
            Move => Basic,
            Basic => Skill,
            Skill => Manual,
            Manual => Auto,
        }
    }
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(deny_unknown_fields, default)]
pub struct Cue {
    pub frame: i32,
    pub unit: usize,
    pub action: Action,
    pub source: Option<usize>,
    pub status: String,
    pub stacks: u8,
    pub duration: i32,
}
#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields, default)]
struct Pacts {
    plants: Vec<String>,
    zombies: Vec<String>,
}
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Force {
    id: String,
    need: u8,
}
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields, default)]
struct Scene {
    units: Vec<Control>,
    seconds: i32,
    night: u8,
    seed: u32,
    bonds: bool,
    force: Vec<Force>,
    pacts: Pacts,
    events: Vec<Cue>,
    selected: usize,
    debug: bool,
    paused: bool,
    preview: bool,
}
impl Default for Scene {
    fn default() -> Self {
        Self {
            units: vec![],
            seconds: 30,
            night: 1,
            seed: 7,
            bonds: true,
            force: vec![],
            pacts: Pacts::default(),
            events: vec![],
            selected: 0,
            debug: false,
            paused: false,
            preview: false,
        }
    }
}

#[derive(Default)]
pub struct Meter {
    pub casts: i32,
    pub applied: i32,
    pub first_skill: Option<i32>,
    pub alive: i32,
}
pub struct Arena {
    events: VecDeque<Cue>,
    restore: Vec<i32>,
    opening: Vec<Unit>,
    pub selected: usize,
    pub debug: bool,
    pub paused: bool,
    pub preview: bool,
    pub end: i32,
    pub meters: Vec<Meter>,
    pub log: VecDeque<(i32, usize, String)>,
    pub synergies: [Vec<String>; 2],
    pub contracts: [Vec<String>; 2],
}

pub fn validate(r: &Rules, input: &str) -> Result<(), String> {
    Arena::load(r, input).map(|_| ())
}

impl Arena {
    pub fn load(base: &Rules, input: &str) -> Result<(Self, Rules, Battle), String> {
        let mut scene: Scene = serde_json::from_str(input)
            .map_err(|_| "试验场参数格式不正确，请检查行为、布阵和定时事件。")?;
        if !(1..=180).contains(&scene.seconds) || !(1..=30).contains(&scene.night) {
            return Err("时长请设为 1–180 秒，夜次请设为 1–30。".into());
        }
        let n = scene.units.len();
        if n == 0 || n > 20 || scene.selected >= n {
            return Err("请放置试演角色，双方各不超过 10 人，并选定操作对象。".into());
        }
        let mut counts = [0; 2];
        let mut units: Vec<Spawn> = Vec::new();
        for (i, c) in scene.units.iter().enumerate() {
            let kind = Kind::from_id(&c.kind)
                .filter(|_| base.tactics.units.iter().any(|u| u.kind == c.kind))
                .ok_or_else(|| format!("第 {} 位不是正式角色。", i + 1))?;
            let s = Spawn::new(kind, c.star, c.col, c.row);
            if !(1..=5).contains(&s.star) || !s.cell.valid() {
                return Err(format!("{}的星级须为 1–5，行列须为 1–7。", kind.zh()));
            }
            if units
                .iter()
                .any(|v| v.kind.side() == kind.side() && v.cell == s.cell)
            {
                return Err(format!("{}与队友站位重叠，请选择一个空格。", kind.zh()));
            }
            if !(1..=100).contains(&c.hp) || !(0..=1800).contains(&c.respawn) {
                return Err(format!(
                    "{}初始生命请填 1–100%，复活延时为 0–1800 帧。",
                    kind.zh()
                ));
            }
            counts[kind.side().i()] += 1;
            units.push(s);
        }
        if counts
            .into_iter()
            .any(|count| count > 10 || (!scene.preview && count == 0))
        {
            return Err("请为双方各安排 1–10 名角色，单人展示请使用外观预览。".into());
        }
        for (i, c) in scene.units.iter().enumerate() {
            if c.target.is_some_and(|t| {
                units
                    .get(t)
                    .is_none_or(|u| u.kind.side() == units[i].kind.side())
            }) {
                return Err(format!("{}的固定目标必须为敌方角色。", units[i].kind.zh()));
            }
        }
        let end = scene.seconds * TPS;
        if scene.events.len() > 128 {
            return Err("同一场试验最多设置 128 个定时事件。".into());
        }
        for (i, cue) in scene.events.iter().enumerate() {
            if !(0..end).contains(&cue.frame)
                || cue.unit >= n
                || cue.source.is_some_and(|s| s >= n)
                || cue.stacks > 5
                || !(0..=1800).contains(&cue.duration)
            {
                return Err(format!("第 {} 个事件超出试验时段、人数或状态范围。", i + 1));
            }
            if cue.action == Action::Status
                && !base
                    .tactics
                    .statuses
                    .iter()
                    .any(|s| s.enabled && s.id == cue.status)
            {
                return Err(format!("第 {} 个事件用了不存在或未启用的状态。", i + 1));
            }
        }
        scene.events.sort_by_key(|e| e.frame);
        // Rewrite only this throwaway copy. A forced tier targets its original members/team,
        // never adds fake combatants or unlocks a second bond by accident.
        let mut r = base.clone();
        r.rehearsal = scene.units;
        if !scene.bonds {
            for bond in &mut r.tactics.bonds {
                bond.enabled = false;
            }
        }
        let mut forced = BTreeSet::new();
        for force in scene.force {
            let Some(bond) = r.tactics.bonds.iter_mut().find(|b| b.id == force.id) else {
                return Err("强制羁绊已不存在，请重新选择。".into());
            };
            if !forced.insert(force.id) {
                return Err("同一羁绊只可指定一档效果。".into());
            }
            bond.tiers.retain(|t| t.need == force.need);
            let Some(tier) = bond.tiers.first_mut() else {
                return Err(format!("{}没有 {} 人效果。", bond.name, force.need));
            };
            tier.need = 0;
            bond.enabled = true;
        }
        let mut picks = [vec![], vec![]];
        let mut contracts = [vec![], vec![]];
        for (s, ids) in [scene.pacts.plants, scene.pacts.zombies].iter().enumerate() {
            if ids.len() > 3 {
                return Err("每侧最多签订 3 份契约。".into());
            }
            for id in ids {
                let Some((idx, p)) = r
                    .tactics
                    .pacts
                    .iter()
                    .enumerate()
                    .find(|(_, p)| &p.id == id)
                else {
                    return Err("选择的契约不存在。".into());
                };
                if (p.side != "both" && p.side != ["plants", "zombies"][s])
                    || picks[s].contains(&(idx as u8))
                    || ids.iter().any(|k| p.exclude.contains(k))
                {
                    return Err(format!("{}与当前阵营或其他契约冲突。", p.name));
                }
                contracts[s].push(p.name.clone());
                picks[s].push(idx as u8);
                // A not-yet-published draft may be tested without enabling it in the real game.
                r.tactics.pacts[idx].enabled = true;
            }
        }
        let mut b = Battle::new(
            &r,
            &Setup {
                units,
                night: scene.night,
                side_towers: [2; 2],
                ..Default::default()
            },
        );
        b.bind_pacts(&r, picks);
        b.dice = Rng::new(u64::from(scene.seed));
        b.proc_dice = Rng::new(u64::from(scene.seed) ^ 0x7461_6374_6963_7301);
        let mut synergies = [vec![], vec![]];
        for bond in &r.tactics.bonds {
            if let Some(tier) = bond.active(&b.lineup) {
                let notice = if tier.need == 0 {
                    format!("{}·指定", bond.name)
                } else {
                    format!("{}·{}人", bond.name, tier.need)
                };
                synergies[usize::from(bond.side == "zombies")].push(notice);
            }
        }
        for (u, c) in b.units.iter_mut().zip(&r.rehearsal) {
            u.hp = (u.max_hp * i32::from(c.hp) / 100).max(1);
            if c.rooted() || c.behavior == Behavior::Move {
                (u.charging, u.crouch) = (false, 0);
            }
            if c.dummy() {
                u.procs.clear();
                u.risen = true;
            }
        }
        let lab = Self {
            events: scene.events.into(),
            restore: vec![0; n],
            opening: b.units.clone(),
            selected: scene.selected,
            paused: scene.paused,
            preview: scene.preview,
            debug: scene.debug,
            end,
            meters: (0..n).map(|_| Meter::default()).collect(),
            log: VecDeque::new(),
            synergies,
            contracts,
        };
        Ok((lab, r, b))
    }
    pub fn finished(&self, b: &Battle) -> bool {
        b.over || b.tick >= self.end
    }
    pub fn queue(&mut self, b: &Battle, mut cue: Cue) {
        cue.frame = b.tick;
        self.events.push_front(cue)
    }
    fn record(&mut self, time: i32, actor: usize, text: String) {
        if self.log.len() >= 600 {
            self.log.pop_front();
        }
        self.log.push_back((time, actor, text));
    }
    fn cue(
        &mut self,
        r: &mut Rules,
        b: &mut Battle,
        q: Cue,
        inputs: &mut [Input; 2],
        events: &mut Vec<Event>,
    ) {
        let i = q.unit;
        if i >= r.rehearsal.len() {
            return;
        }
        let needs = b.talent_requirement(r, i);
        let c = &mut r.rehearsal[i];
        let me = &mut b.units[i];
        let side = me.side.i();
        use Action::*;
        let label = match q.action {
            Basic | Skill | Ult if !me.up() => "当前角色不在场",
            Basic | Skill | Ult if me.busy() || !me.free() => "动作或控制尚未结束",
            Skill | Ult if me.silenced() => "已被沉默",
            Basic if me.wait > 0 && !self.debug => "普攻在冷却中",
            Basic => {
                if self.debug {
                    me.wait = 0;
                }
                c.order = Some(Basic);
                "尝试普攻"
            }
            Skill if me.star < 3 => "技能需要三星",
            Skill if me.energy < r.energy_full && !self.debug => "技能能量不足",
            Skill if needs.is_some() => needs.unwrap(),
            Skill => {
                if self.debug {
                    me.energy = r.energy_full;
                }
                me.ready = 1;
                c.order = Some(Skill);
                "尝试技能"
            }
            Ult if me.star < 5 || super::ult_length(me.kind).is_none() => {
                "请先选择有大招的五星角色"
            }
            Ult if !self.debug && me.ult != 0 => "大招尚未就绪或已使用",
            Ult => {
                me.ult = 0;
                me.ult_wait = 0;
                c.order = Some(Ult);
                inputs[side].ult = Some(i as u16);
                "尝试大招"
            }
            Energy => {
                me.energy = r.energy_full;
                me.ready = 1;
                "能量已充满"
            }
            Reset => {
                me.wait = 0;
                if me.star == 5 && !me.in_ult && super::ult_length(me.kind).is_some() {
                    me.ult = 0;
                    me.ult_wait = 2;
                }
                "冷却已重置"
            }
            Heal => {
                if me.up() {
                    me.hp = me.max_hp;
                    me.armor = me.max_armor;
                }
                "恢复生命与护甲"
            }
            Upper | Lower => {
                inputs[side].flare = Some(if q.action == Upper { 0 } else { 1 });
                "尝试分路强光"
            }
            Clear => {
                me.effects.clear();
                b.field.cleanse(i);
                me.stun = 0;
                me.slow_t = 0;
                me.taunt = 0;
                me.controls.clear();
                me.regen_t = 0;
                me.shield_t = 0;
                me.shield = 0;
                "清空状态"
            }
            Status | Stun => {
                let status = if q.action == Stun {
                    "stun"
                } else {
                    q.status.as_str()
                };
                let Some(id) = r
                    .tactics
                    .statuses
                    .iter()
                    .position(|s| s.enabled && s.id == status)
                else {
                    return;
                };
                let source = q.source.filter(|&s| s < b.units.len()).unwrap_or(i);
                if status == "taunt" && b.units[source].side == b.units[i].side {
                    self.record(b.tick, i, "嘲讽需选择敌方来源".into());
                    return;
                }
                let old = r.tactics.statuses[id].duration;
                if q.duration > 0 {
                    r.tactics.statuses[id].duration = q.duration.clamp(1, 1800);
                }
                let mut count = 0;
                for _ in 0..q.stacks.clamp(1, 5) {
                    if b.put_status(r, id as u8, source, i, b.tick - 1, false, events) {
                        count += 1;
                    }
                }
                r.tactics.statuses[id].duration = old;
                b.status_counts[id] += count;
                let name = &r.tactics.statuses[id].name;
                let text = if count > 0 {
                    format!("施加{name} ×{count}")
                } else {
                    format!("{name}未生效 · 检查控制免疫")
                };
                if let Some(m) = self.meters.get_mut(source) {
                    m.applied += count as i32;
                }
                self.record(b.tick, i, text);
                return;
            }
        };
        self.record(b.tick, i, label.into());
    }

    /// Advance just one combat step. The host owns the Battle so FieldPlugin can display
    /// its original entity indices without moving or copying a second simulation.
    pub fn step(&mut self, r: &mut Rules, b: &mut Battle, events: &mut Vec<Event>) {
        if self.finished(b) {
            return;
        }
        let start = events.len();
        let mut inputs = [Input::default(); 2];
        for (i, c) in r.rehearsal.iter_mut().enumerate() {
            c.order = None;
            let u = &mut b.units[i];
            if self.restore[i] > 0 && b.tick >= self.restore[i] {
                let life = (u.dealt, u.healed, u.taken, u.kills, u.pact);
                *u = self.opening[i].clone();
                (u.dealt, u.healed, u.taken, u.kills, u.pact) = life;
                self.restore[i] = 0;
                events.push(Event::Rise {
                    unit: i as u16,
                    at: u.pos,
                });
            }
            if !u.up() {
                continue;
            }
            if c.rooted() {
                u.charging = false;
                u.crouch = 0;
            }
            if c.energy {
                u.energy = r.energy_full;
            }
            if c.no_cooldown {
                u.wait = 0;
                if u.star == 5 && !u.in_ult && super::ult_length(u.kind).is_some() {
                    u.ult = 0;
                }
            }
        }
        while self.events.front().is_some_and(|e| e.frame <= b.tick) {
            let cue = self.events.pop_front().unwrap();
            self.cue(r, b, cue, &mut inputs, events);
        }
        for (i, c) in r.rehearsal.iter().enumerate() {
            if !c.may_ult() {
                b.units[i].ult_wait = b.units[i].ult_wait.max(2);
            }
        }
        self.meters.resize_with(b.units.len(), Meter::default);
        for (i, u) in b.units.iter().enumerate() {
            if u.alive() {
                self.meters[i].alive += 1;
            }
        }
        b.step(r, &inputs, events);
        self.meters.resize_with(b.units.len(), Meter::default);
        let t = b.tick - 1;
        for (i, u) in b.units.iter().enumerate() {
            if let Some(c) = r.rehearsal.get(i) {
                if c.respawn > 0 && u.life == Life::Dead && self.restore[i] == 0 {
                    self.restore[i] = b.tick + c.respawn;
                }
                if let Some(order) = c.order {
                    let started = events[start..].iter().any(|e| match *e {
                        Event::AttackStart { unit, .. } => {
                            order == Action::Basic && i == unit as usize
                        }
                        Event::CastStart { unit, .. } => {
                            order == Action::Skill && i == unit as usize
                        }
                        Event::UltStart { unit, .. } => order == Action::Ult && i == unit as usize,
                        _ => false,
                    });
                    if !started {
                        self.record(t, i, "未出手 · 请检查距离、目标或前摇".into());
                    }
                }
            }
            for (id, owner) in u.rehearsal_effects(t) {
                if let Some(m) = self.meters.get_mut(owner) {
                    m.applied += 1;
                }
                self.record(t, i, format!("受到{}", r.tactics.statuses[id].name));
            }
        }
        if b.over && self.restore.iter().any(|&due| due > 0) {
            b.over = false;
            b.winner = None;
            events.retain(|e| !matches!(e, Event::End { .. }));
        }
        let who = |id: u16| b.units.get(id as usize).map_or("场地", |u| u.kind.zh());
        for &event in &events[start..] {
            use Event::*;
            let (n, text) = match event {
                AttackStart { unit, hit_in, .. } => (unit, format!("普攻 · 前摇 {hit_in} 帧")),
                AttackCancel { unit } => (unit, "普攻打断".into()),
                CastStart { unit, hit_in, .. } => (unit, format!("技能 · 前摇 {hit_in} 帧")),
                CastBroken { unit } => (unit, "技能打断".into()),
                Cast { unit, .. } | UltStart { unit, .. } => {
                    let meter = &mut self.meters[unit as usize];
                    meter.casts += 1;
                    meter.first_skill.get_or_insert(t);
                    (
                        unit,
                        if matches!(event, Cast { .. }) {
                            "技能生效".into()
                        } else {
                            "大招开启".into()
                        },
                    )
                }
                UltEnd { unit, .. } => (unit, "大招结束".into()),
                Hit {
                    by,
                    to,
                    lost,
                    armor,
                    ..
                } => (
                    by,
                    format!("命中{} · {:.1}", who(to), (lost + armor) as f64 / 10.0),
                ),
                Heal { by, to, amount } => {
                    (by, format!("治疗{} · {:.1}", who(to), amount as f64 / 10.0))
                }
                Stunned { unit, steps } => (unit, format!("眩晕 {steps} 帧")),
                Shielded { unit, amount } => (unit, format!("护盾 {:.1}", amount as f64 / 10.0)),
                Death { unit, .. } => (unit, "退场".into()),
                Rise { unit, .. } => (unit, "再起".into()),
                _ => continue,
            };
            self.record(t, n as usize, text);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};
    fn setup() -> Rules {
        crate::tactics::Config::factory().rules().unwrap()
    }
    fn duel() -> Value {
        json!({"units":[{"kind":"pea","star":5,"row":4,"col":1,"behavior":"manual"},{"kind":"normal","star":1,"row":4,"col":1,"behavior":"dummy","god":true}],"seconds":6,"debug":true})
    }
    #[test]
    fn requests_require_valid_seats_events_and_pacts() {
        let r = setup();
        let mut scene = duel();
        scene["units"][1]["kind"] = json!("pea");
        assert!(validate(&r, &scene.to_string()).is_err());
        for bad in [
            json!({"frame":201}),
            json!({"unit":2}),
            json!({"action":"status","status":"no-such-effect"}),
        ] {
            let mut s = duel();
            s["events"] = json!([bad]);
            assert!(validate(&r, &s.to_string()).is_err());
        }
        let mut s = duel();
        s["pacts"] = json!({"plants":["break_boats","rebirth"]});
        assert!(validate(&r, &s.to_string()).is_err());
        assert!(validate(
            &r,
            &json!({"units":[duel()["units"][0]],"preview":true}).to_string()
        )
        .is_ok());
    }
    #[test]
    fn manual_attack_uses_formal_windup_and_invulnerable_seat_reports_damage() {
        let base = setup();
        let mut scene = duel();
        scene["events"] = json!([{"unit":0,"frame":4,"action":"basic"}]);
        let (mut lab, mut r, mut b) = Arena::load(&base, &scene.to_string()).unwrap();
        let pos = b.units[1].pos;
        let mut ev = vec![];
        while !lab.finished(&b) {
            lab.step(&mut r, &mut b, &mut ev)
        }
        assert_eq!(b.units[1].pos, pos);
        assert_eq!(b.units[1].hp, b.units[1].max_hp);
        assert!(b.units[0].dealt > 0);
        assert_eq!(
            ev.iter()
                .filter(|e| matches!(e, Event::AttackStart { .. }))
                .count(),
            1
        );
        assert!(base.rehearsal.is_empty());
    }
    #[test]
    fn scheduled_control_breaks_cast_and_can_be_cleared() {
        let mut scene = duel();
        scene["events"] = json!([{"action":"skill"},{"frame":3,"source":1,"action":"status","status":"stun","duration":12},{"action":"clear","frame":6}]);
        let (mut lab, mut r, mut b) = Arena::load(&setup(), &scene.to_string()).unwrap();
        let mut ev = vec![];
        for _ in 0..5 {
            lab.step(&mut r, &mut b, &mut ev)
        }
        assert!(
            ev.iter()
                .any(|e| matches!(e, Event::CastBroken { unit: 0 })),
            "{ev:?}"
        );
        assert!(b.units[0].status_detail(6).is_some());
        for _ in 0..4 {
            lab.step(&mut r, &mut b, &mut ev)
        }
        assert!(b.units[0].status_detail(6).is_none());
    }
    #[test]
    fn last_dead_seat_with_respawn_keeps_the_scene_running() {
        let mut scene = duel();
        scene["units"][1]["respawn"] = json!(4);
        scene["units"][1]["god"] = json!(false);
        let (mut lab, mut r, mut b) = Arena::load(&setup(), &scene.to_string()).unwrap();
        let mut ev = vec![];
        b.units[1].hp = 0;
        for _ in 0..7 {
            lab.step(&mut r, &mut b, &mut ev)
        }
        assert!(b.units[1].up() && b.units[1].hp > 0);
        assert_eq!(b.tick, 7);
    }
    #[test]
    fn forced_bonds_and_pacts_are_local_only() {
        let base = setup();
        let bond = &base.tactics.bonds[0];
        let mut scene = duel();
        scene["bonds"] = json!(false);
        scene["force"] = json!([{"id":bond.id,"need":bond.tiers[0].need}]);
        scene["pacts"] = json!({"zombies":["break_boats"]});
        let (lab, _, _) = Arena::load(&base, &scene.to_string()).unwrap();
        assert_eq!(lab.synergies.concat().len(), 1);
        assert_eq!(lab.contracts[1].len(), 1);
        assert!(bond.tiers[0].need > 0);
    }
    #[test]
    fn all_current_characters_at_every_star_use_the_same_controller() {
        let base = setup();
        for def in &base.tactics.units {
            let k = Kind::from_id(&def.kind).unwrap();
            for star in 1..=5 {
                let mut scene = duel();
                scene["units"][0] = json!({"kind":k.id(),"star":star,"row":3,"col":1});
                if k.side() == crate::Side::Zombies {
                    scene["units"][1]["kind"] = json!("nut")
                }
                scene["events"] =
                    json!([{"action":if star==5{"ult"}else if star>=3{"skill"}else{"basic"}}]);
                let (mut lab, mut r, mut b) = Arena::load(&base, &scene.to_string()).unwrap();
                let mut ev = vec![];
                while !lab.finished(&b) {
                    ev.clear();
                    lab.step(&mut r, &mut b, &mut ev)
                }
                assert!(b.tick > 0);
            }
        }
    }

    #[test]
    fn target_lock_and_release_of_each_manual_actor_stay_per_seat() {
        let base = setup();
        let mut scene = duel();
        scene["units"][0]["target"] = json!(2);
        scene["units"]
            .as_array_mut()
            .unwrap()
            .push(json!({"kind":"normal","star":1,"row":3,"col":1,"behavior":"dummy","god":true}));
        let (mut lab, mut r, mut b) = Arena::load(&base, &scene.to_string()).unwrap();
        let mut ev = vec![];
        lab.queue(
            &b,
            Cue {
                action: Action::Basic,
                ..Default::default()
            },
        );
        lab.step(&mut r, &mut b, &mut ev);
        assert!(
            ev.iter().any(|e| matches!(
                e,
                Event::AttackStart {
                    unit: 0,
                    target: Some(2),
                    ..
                }
            )),
            "{ev:?}"
        );
    }
    #[test]
    fn special_skills_do_not_synthesize_missing_resources_even_in_debug() {
        let mut scene = duel();
        scene["units"][0]["kind"] = json!("chrono-bloom");
        let (mut lab, mut r, mut b) = Arena::load(&setup(), &scene.to_string()).unwrap();
        let reason = b.talent_requirement(&r, 0).unwrap();
        lab.queue(
            &b,
            Cue {
                action: Action::Skill,
                ..Default::default()
            },
        );
        lab.step(&mut r, &mut b, &mut vec![]);
        assert!(lab.log.iter().any(|(_, _, line)| line == reason));
        assert_eq!(b.units[0].cast, 0);
    }
}

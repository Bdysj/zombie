//! LAN is a separate match, not a restart of the one behind the side picker or Esc menu.
use super::{Choice, Raw, Screen, kit::*};
use crate::types::{Hit, In, Out};
use bevy::{input::ButtonState, prelude::*};
use play::{Session, lan::{Lan, LanRequest, LanStatus, PORT, RoomBrowser, valid_address}};
use sim::{Kind, Phase};
use std::net::SocketAddrV4;

/// A film can show the actual lobby without touching the network.
#[derive(Resource)]
pub struct LobbyPreview(pub Vec<SocketAddrV4>);

#[derive(Resource, Default)]
pub(super) struct Lobby {
    pub open: bool,
    ip: String,
    focused: bool,
    caret: usize,
    selected: bool,
    invalid: bool,
    rooms: Vec<SocketAddrV4>,
    unavailable: bool,
    compact: bool,
    page: usize,
    reconnecting: bool,
}

const PER_PAGE: usize = 3;

impl Lobby {
    pub fn visible(&self, status: &LanStatus, session: &Session) -> bool {
        // The other player leaving the results screen must not hide our win or loss.
        if session.game.mode.online && session.phase() == Phase::Over { return false; }
        match status { LanStatus::Idle => self.open, LanStatus::Playing => false, _ => true }
    }

    // The lobby replaces the hand completely. Scale against its own layout, not the wide card strip.
    pub(super) fn fit(&mut self, size: Vec2) -> f32 {
        self.compact = size.x < 1.25 * size.y;
        let (w, h) = if self.compact { (800.0, 1080.0) } else { (1280.0, 900.0) };
        (size.x / w).min(size.y / h)
    }

    fn focus(&mut self, focused: bool) {
        self.focused = focused;
        self.caret = self.ip.len();
        self.selected = false;
    }

    /// ASCII-only IPv4[:port]. Use physical keys too: an IME can change punctuation.
    fn edit(&mut self, code: KeyCode, text: Option<&str>) {
        use KeyCode::*;
        let c = match code {
            Home | End | ArrowLeft | ArrowRight => {
                self.caret = match code {
                    Home => 0, End => self.ip.len(),
                    ArrowLeft if self.selected => 0,
                    ArrowLeft => self.caret.saturating_sub(1),
                    _ => (self.caret + 1).min(self.ip.len()),
                };
                self.selected = false;
                return;
            }
            Backspace | NumpadBackspace | Delete | NumpadClear => {
                if self.selected || code == NumpadClear {
                    self.ip.clear();
                    self.caret = 0;
                } else if code == Delete {
                    if self.caret < self.ip.len() { self.ip.remove(self.caret); }
                } else if self.caret > 0 {
                    self.caret -= 1;
                    self.ip.remove(self.caret);
                }
                self.selected = false;
                self.invalid = false;
                return;
            }
            Digit0 | Numpad0 => '0', Digit1 | Numpad1 => '1', Digit2 | Numpad2 => '2',
            Digit3 | Numpad3 => '3', Digit4 | Numpad4 => '4', Digit5 | Numpad5 => '5',
            Digit6 | Numpad6 => '6', Digit7 | Numpad7 => '7', Digit8 | Numpad8 => '8',
            Digit9 | Numpad9 => '9', Period | NumpadDecimal | NumpadComma => '.', Semicolon => ':',
            _ => match text { Some(":" | "：") => ':', Some("." | "。") => '.', _ => return },
        };
        if self.selected { self.ip.clear(); self.caret = 0; self.selected = false; }
        if self.ip.len() < 21 && (c != ':' || !self.ip.contains(':')) {
            self.ip.insert(self.caret, c);
            self.caret += 1;
            self.invalid = false;
        }
    }

    fn join(&mut self) -> Option<LanRequest> {
        self.invalid = !valid_address(&self.ip);
        self.focus(self.invalid);
        (!self.invalid).then(|| LanRequest::Join(self.ip.clone()))
    }

    /// Press and release must belong to the same endpoint, not just the same row.
    pub fn listen(&mut self, s: &mut Screen, raw: &mut Raw, over: Option<Choice>, status: &LanStatus) -> Option<LanRequest> {
        use KeyCode::*;
        if raw.focus.read().any(|f| !f.focused) {
            s.chosen = None;
            self.focus(false);
            return None;
        }
        let idle = matches!(status, LanStatus::Idle);
        let mut click = None;
        for b in raw.buttons.read().filter(|b| b.button == MouseButton::Left) {
            if b.state == ButtonState::Pressed {
                s.chosen = over;
                if over != Some(Choice::Address) { self.focus(false); }
            } else {
                click = s.chosen.take().filter(|c| Some(*c) == over);
                if idle && click == Some(Choice::Address) { self.focus(true); }
            }
        }
        if raw.held.any_pressed([AltLeft, AltRight]) { return self.action(status, click?); }
        let ctrl = raw.held.any_pressed([ControlLeft, ControlRight, SuperLeft, SuperRight]);
        for k in raw.keys.read().filter(|k| k.state == ButtonState::Pressed) {
            if ctrl {
                if idle && self.focused {
                    match k.key_code {
                        KeyA => self.selected = !self.ip.is_empty(),
                        Backspace | Delete => self.edit(NumpadClear, None),
                        _ => {}
                    }
                }
                continue;
            }
            match k.key_code {
                Escape if !k.repeat => {
                    s.chosen = None;
                    if self.focused { self.focus(false); return None; }
                    return self.action(status, Choice::Back);
                }
                Tab if idle && !k.repeat => self.focus(!self.focused),
                Enter | NumpadEnter if !k.repeat && (!idle || self.focused) => {
                    s.chosen = None;
                    return self.action(status, Choice::Join);
                }
                _ if idle && self.focused => self.edit(k.key_code, k.text.as_deref()),
                _ => {}
            }
        }
        self.action(status, click?)
    }

    fn shown(&self) -> &[SocketAddrV4] {
        self.rooms.chunks(PER_PAGE).nth(self.page).unwrap_or_default()
    }

    fn action(&mut self, status: &LanStatus, click: Choice) -> Option<LanRequest> {
        match (status, click) {
            (LanStatus::Idle, Choice::Host) => { self.invalid = false; self.page = 0; Some(LanRequest::Host) }
            (LanStatus::Idle, Choice::Join) => self.join(),
            (LanStatus::Idle, Choice::Room(addr)) if self.shown().contains(&addr) => {
                self.invalid = false;
                Some(LanRequest::Join(addr.to_string()))
            }
            (LanStatus::Idle, Choice::MoreIps) => {
                self.page = (self.page + 1) % self.rooms.len().div_ceil(PER_PAGE).max(1);
                None
            }
            (LanStatus::Reconnecting { host: false, .. }, Choice::Join) => Some(LanRequest::Retry),
            (LanStatus::Idle, Choice::Back) => { self.open = false; self.invalid = false; None }
            (LanStatus::Hosting(ips), Choice::MoreIps) => {
                self.page = (self.page + 1) % ips.lines().count().div_ceil(PER_PAGE).max(1);
                None
            }
            (_, Choice::Back | Choice::Leave) => {
                self.open = click == Choice::Back;
                Some(LanRequest::Leave)
            }
            _ => None,
        }
    }
}

/// Swap before `learn`, even if both seats are plants. The original screen owns the paused game’s
/// hand, menu, tutorial and conversation; none of these can refer to indices in the other match.
pub(super) fn sync(mut screen: ResMut<Screen>, mut solo: Local<Option<Screen>>, session: Res<Session>, lan: Res<Lan>,
    mut room: ResMut<Lobby>, mut browser: Local<RoomBrowser>, preview: Option<Res<LobbyPreview>>, windows: Query<&Window>) {
    let s = &mut *screen;
    let online = session.game.mode.online;
    if online && solo.is_none() {
        let mut fresh = Screen::new(session.me);
        fresh.time = s.time;
        fresh.learnt = s.learnt;
        fresh.follow = s.follow;
        *solo = Some(std::mem::replace(s, fresh));
        room.open = false;
    } else if !online && let Some(mut previous) = solo.take() {
        previous.time = s.time;
        previous.follow = s.follow;
        previous.learnt = s.learnt;
        *s = previous;
    }
    if preview.is_some() { room.open = true; }
    let browsing = matches!(lan.status(), LanStatus::Idle) && room.visible(lan.status(), &session);
    browser.poll(browsing && !cfg!(test) && preview.is_none() && !windows.is_empty());
    if browsing {
        let rooms = preview.as_ref().map_or_else(|| browser.rooms(), |p| p.0.as_slice());
        if room.rooms != rooms {
            room.rooms = rooms.to_vec();
            room.page = room.page.min(rooms.len().saturating_sub(1) / PER_PAGE);
        }
        room.unavailable = browser.unavailable();
    } else {
        room.rooms.clear();
        if room.focused { room.focus(false); }
        if !matches!(lan.status(), LanStatus::Hosting(_)) { room.page = 0; }
    }
    let reconnecting = matches!(lan.status(), LanStatus::Reconnecting { .. });
    if room.reconnecting != reconnecting {
        room.reconnecting = reconnecting;
        if online {
            // Do not carry mouse-down, a pending menu click, or a flare over the
            // interruption. Keep the same screen, draft locks and match report.
            s.chosen = None;
            s.flare = None;
            if reconnecting {
                s.pending = true;
                s.seat.feed(s.now(), In::Blur, &session.rules, &session.game);
            } else if session.phase() == Phase::Plan {
                // A disconnect can drop an unacknowledged hover/selection change. Restore the
                // exact mask the server will use on timeout; lock preference stays local.
                let me = &session.game.players[session.me.i()];
                if !me.shown.is_empty() { s.seat.hands.restore_selection(me.marked.unwrap_or(0)); }
            }
        }
    }
    if !online || lan.plan_pending() { return; }
    // Previews started when the order was sent may still contain the old board.
    if std::mem::take(&mut s.pending) { s.seat.rewound(); }
    if session.phase() == Phase::Plan {
        let ready = session.game.players[session.me.i()].ready;
        // The common clock can force Ready. An enemy bud can revoke it at any time.
        if ready != s.seat.hands.locked() {
            let event = if ready { In::TimeUp } else { In::FoeBud };
            for out in s.seat.feed(s.now(), event, &session.rules, &session.game) {
                if let Out::Show(e) = out { s.show(e); }
            }
        }
    }
}

fn face(p: &mut ChildSpawnerCommands, t: &Theme, kind: Kind, size: f32) {
    p.spawn((ImageNode::new(t.face(kind)), Node { width: px(size), height: px(size), ..default() }));
}

pub(super) fn entry(p: &mut ChildSpawnerCommands, t: &Theme) {
    p.spawn((Choice::Lan, Hot(Hit::Panel), Node { height: px(82), padding: UiRect::horizontal(px(26)), border: UiRect::all(px(2)), border_radius: round(), ..row(16.0) },
        BorderColor::all(GOLD), BackgroundColor(Color::srgb(0.16, 0.15, 0.32)),
        BoxShadow::new(GOLD.with_alpha(0.26), px(0), px(3), px(1), px(14)))).with_children(|p| {
        face(p, t, Kind::Pea, 58.0);
        p.spawn(bold(t, "局域网联机", 36.0, GOLD));
        face(p, t, Kind::Normal, 58.0);
    });
}

fn button(p: &mut ChildSpawnerCommands, t: &Theme, action: Choice, label: &str, bright: bool) {
    let mut b = p.spawn((action, Hot(Hit::Panel)));
    if bright { b.insert(gold_button(64.0)); } else { b.insert(plain_button(64.0)); }
    b.with_child(bold(t, label, 28.0, if bright { INK } else { CREAM }));
}

fn column(gap: f32) -> Node {
    Node { flex_direction: FlexDirection::Column, align_items: AlignItems::Center, row_gap: px(gap), ..default() }
}

impl Lobby {
    pub fn signature(&self, status: &LanStatus) -> String {
        match status {
            LanStatus::Hosting(ips) => format!("host {} {ips}", self.page),
            LanStatus::Connecting(ip) => format!("join {ip}"),
            LanStatus::Reconnecting { seconds, host } => format!("retry {seconds} {host}"),
            LanStatus::Error(error) => format!("error {error}"),
            _ => format!("edit {} {} {} {} {} {} {} {} {} {:?}", self.compact, self.ip, self.focused, self.caret,
                self.selected, self.invalid, self.unavailable, self.page, self.rooms.len(), self.shown()),
        }
    }

    pub fn panel(&self, c: &mut Commands, t: &Theme, status: &LanStatus) -> Entity {
        let backdrop = Node { position_type: PositionType::Absolute, width: percent(100), height: percent(100), justify_content: JustifyContent::Center, ..column(0.0) };
        c.spawn((Hot(Hit::Panel), backdrop, GlobalZIndex(30), BackgroundColor(Color::srgba(0.02, 0.02, 0.06, 0.74)))).with_children(|p| {
            let frame = Node { padding: UiRect::all(px(28)), border: UiRect::all(px(2)), border_radius: BorderRadius::all(px(26)), ..column(18.0) };
            p.spawn((frame, BackgroundColor(Color::srgb(0.10, 0.09, 0.21)), BorderColor::all(LILAC.with_alpha(0.55)))).with_children(|p| {
                p.spawn(row(14.0)).with_children(|p| {
                    p.spawn(icon(t, "light", 44.0, GOLD));
                    p.spawn(bold(t, "局域网对战", 42.0, CREAM));
                });
                match status {
                    LanStatus::Idle => self.form(p, t),
                    LanStatus::Hosting(ips) => {
                        p.spawn(bold(t, "你是植物房主，等待僵尸加入…", 30.0, LEAF));
                        if ips.starts_with("请用") {
                            p.spawn(text(t, "未识别到内网地址，请检查网络或手动查看。", 24.0, RED));
                        } else {
                            p.spawn(text(t, "让对方在大厅点击房间，或手动输入以下地址", 24.0, CREAM));
                        }
                        let pages = ips.lines().count().div_ceil(PER_PAGE).max(1);
                        let page = self.page % pages;
                        for ip in ips.lines().skip(page * PER_PAGE).take(PER_PAGE) {
                            p.spawn(bold(t, ip, 34.0, GOLD));
                        }
                        if pages > 1 { button(p, t, Choice::MoreIps, &format!("更多地址  {}/{pages}", page + 1), false); }
                        button(p, t, Choice::Back, "取消建房  Esc", false);
                    }
                    LanStatus::Connecting(ip) => {
                        p.spawn(bold(t, "你是僵尸，正在连接植物房主…", 30.0, LILAC));
                        p.spawn(bold(t, ip, 34.0, GOLD));
                        button(p, t, Choice::Back, "取消连接  Esc", false);
                    }
                    LanStatus::Reconnecting { seconds, host } => {
                        let title = if *host { "连接中断，等待对方重新加入" } else { "连接中断，正在自动重连" };
                        p.spawn(bold(t, title, 32.0, LILAC));
                        p.spawn(bold(t, format!("剩余 {seconds} 秒"), 40.0, GOLD));
                        p.spawn(text(t, "对局和计时已暂停，请保持游戏开启。", 24.0, CREAM));
                        p.spawn(text(t, "恢复后请核对刚才的操作，未生效的指令不会自动重发。", 21.0, SOFT));
                        p.spawn(row(20.0)).with_children(|p| {
                            button(p, t, Choice::Back, "放弃本局  Esc", false);
                            if !host { button(p, t, Choice::Join, "立即重试  回车", true); }
                        });
                    }
                    LanStatus::Error(error) => {
                        p.spawn(bold(t, error, 28.0, RED));
                        p.spawn(text(t, "请确认两台电脑在同一局域网，且游戏版本相同。", 23.0, SOFT));
                        p.spawn(row(24.0)).with_children(|p| {
                            button(p, t, Choice::Leave, "返回单机", false);
                            button(p, t, Choice::Back, "返回大厅  Esc", true);
                        });
                    }
                    LanStatus::Playing => {}
                }
            });
        }).id()
    }

    fn form(&self, p: &mut ChildSpawnerCommands, t: &Theme) {
        p.spawn(text(t, "两台电脑连接同一局域网，加入后自动开局", 24.0, SOFT));
        let cards = if self.compact { column(20.0) } else { Node { align_items: AlignItems::Stretch, ..row(22.0) } };
        p.spawn(cards).with_children(|p| {
            let card = |width, color: Color, layout: Node| (
                Node { width: px(width), padding: UiRect::all(px(20)), border: UiRect::all(px(2)), border_radius: round(), ..layout },
                BackgroundColor(color.with_alpha(0.08)), BorderColor::all(color.with_alpha(0.46)),
            );
            let host = if self.compact { row(16.0) } else { column(20.0) };
            let host = Node { justify_content: JustifyContent::Center, ..host };
            p.spawn(card(if self.compact { 656.0 } else { 396.0 }, LEAF, host)).with_children(|p| {
                face(p, t, Kind::Pea, if self.compact { 76.0 } else { 116.0 });
                p.spawn(column(8.0)).with_children(|p| {
                    p.spawn(bold(t, "植物 · 房主", 30.0, LEAF));
                    p.spawn(text(t, "建房后等待对方加入", 24.0, CREAM));
                });
                button(p, t, Choice::Host, "创建房间", true);
                if !self.compact { p.spawn(text(t, format!("默认端口  {PORT}"), 21.0, SOFT)); }
            });
            p.spawn(card(656.0, LILAC, column(14.0))).with_children(|p| {
                self.discovery(p, t);
                self.address_bar(p, t);
            });
        });
        p.spawn(text(t, "普通夜 30 秒，契约夜 40 秒。选牌、签约和布阵共用计时。", 21.0, SOFT));
        button(p, t, Choice::Back, "返回  Esc", false);
    }

    fn discovery(&self, p: &mut ChildSpawnerCommands, t: &Theme) {
        p.spawn(Node { width: percent(100), justify_content: JustifyContent::SpaceBetween, ..row(8.0) }).with_children(|p| {
            p.spawn(row(10.0)).with_children(|p| {
                face(p, t, Kind::Normal, 60.0);
                p.spawn(bold(t, "僵尸 · 加入方", 30.0, LILAC));
            });
            let count = self.rooms.len();
            if count > 0 {
                p.spawn(text(t, format!("发现 {count} 个房间"), 22.0, LEAF));
                if count > PER_PAGE {
                    let pages = count.div_ceil(PER_PAGE);
                    p.spawn((Choice::MoreIps, Hot(Hit::Panel), plain_button(48.0)))
                        .with_child(bold(t, format!("换页  {}/{pages}", self.page + 1), 21.0, CREAM));
                }
            } else if self.unavailable {
                p.spawn(text(t, "自动搜索不可用", 22.0, RED));
            } else {
                p.spawn(text(t, "正在自动搜索…", 22.0, GOLD));
            }
        });
        // Keep the address bar still when rooms appear or expire during an edit.
        let list = Node { width: percent(100), height: px(184), border_radius: round(), ..column(8.0) };
        if self.rooms.is_empty() {
            let list = Node { justify_content: JustifyContent::Center, ..list };
            p.spawn((list, BackgroundColor(DARK))).with_children(|p| {
                if self.unavailable {
                    p.spawn(bold(t, "无法自动发现房间", 26.0, CREAM));
                    p.spawn(text(t, "请检查网络，或在下方手动输入房主地址", 22.0, SOFT));
                } else {
                    p.spawn(bold(t, "暂未发现房间", 26.0, CREAM));
                    p.spawn(text(t, "请对方创建房间，地址会自动出现在这里", 22.0, SOFT));
                }
            });
        } else {
            p.spawn(list).with_children(|p| {
                for &addr in self.shown() {
                    let line = Node { width: percent(100), height: px(56), padding: UiRect::horizontal(px(20)),
                        border_radius: round(), justify_content: JustifyContent::SpaceBetween, ..row(12.0) };
                    p.spawn((Choice::Room(addr), Hot(Hit::Panel), line, BackgroundColor(Color::srgb(0.26, 0.24, 0.44)))).with_children(|p| {
                        p.spawn(bold(t, addr.to_string(), 26.0, CREAM));
                        p.spawn(bold(t, "点击加入", 23.0, GOLD));
                    });
                }
            });
        }
    }

    fn address_bar(&self, p: &mut ChildSpawnerCommands, t: &Theme) {
        let manual = Node { width: percent(100), padding: UiRect::top(px(12)), border: UiRect::top(px(2)), ..column(10.0) };
        p.spawn((manual, BorderColor::all(LILAC.with_alpha(0.36)))).with_children(|p| {
            p.spawn(Node { width: percent(100), justify_content: JustifyContent::SpaceBetween, ..row(10.0) }).with_children(|p| {
                p.spawn(bold(t, "手动加入", 24.0, CREAM));
                p.spawn(text(t, format!("默认端口 {PORT}，也可输入 IP:端口"), 20.0, SOFT));
            });
            p.spawn(Node { width: percent(100), ..row(14.0) }).with_children(|p| {
                let rim = if self.focused { GOLD } else if self.invalid { RED } else { LILAC };
                let field = Node { flex_grow: 1.0, height: px(64), padding: UiRect::horizontal(px(16)), border: UiRect::all(px(3)), border_radius: round(), ..row(0.0) };
                p.spawn((Choice::Address, Hot(Hit::Panel), field, BackgroundColor(DARK), BorderColor::all(rim))).with_children(|p| {
                    if self.selected {
                        p.spawn((text(t, &self.ip, 26.0, INK), BackgroundColor(GOLD)));
                    } else if self.focused {
                        let (before, after) = self.ip.split_at(self.caret);
                        if !before.is_empty() { p.spawn(text(t, before, 26.0, CREAM)); }
                        p.spawn((Node { width: px(4), height: px(34), ..default() }, BackgroundColor(GOLD)));
                        if !after.is_empty() { p.spawn(text(t, after, 26.0, CREAM)); }
                    } else if self.ip.is_empty() {
                        p.spawn(text(t, "点击输入房主 IP", 24.0, SOFT));
                    } else {
                        p.spawn(text(t, &self.ip, 26.0, CREAM));
                    }
                });
                button(p, t, Choice::Join, "加入", true);
            });
            let (hint, color) = if self.invalid {
                ("请输入有效的局域网地址，例如 192.168.1.8", RED)
            } else if self.focused {
                ("回车加入   方向键移动   退格删除   Esc 取消输入", GOLD)
            } else {
                ("未找到房间？点击输入框或按 Tab 手动填写", SOFT)
            };
            p.spawn(text(t, hint, 21.0, color));
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use bevy::{input::{keyboard::{Key, KeyboardInput}, mouse::{MouseButtonInput, MouseWheel}}, ui::UiScale, window::{CursorLeft, WindowFocused}};
    use play::Order;
    use sim::{Side, game::Mode};
    use stage::pointer::Pointer;
    use std::time::Instant;

    #[test]
    fn address_editor_accepts_both_keypads_and_checks_the_port() {
        use KeyCode::*;
        let mut room = Lobby::default();
        for key in [Digit1, Numpad0, Period, Numpad0, NumpadDecimal, Digit0, Period, Digit8, Backspace, Digit2] {
            room.edit(key, None);
        }
        assert!(matches!(room.join(), Some(LanRequest::Join(ip)) if ip == "10.0.0.2"));
        for key in [Semicolon, Digit0] { room.edit(key, None); }
        assert!(room.join().is_none() && room.invalid);
        for key in [Backspace, Digit4, Digit7, Numpad6, Digit3, Digit1] { room.edit(key, None); }
        assert!(matches!(room.join(), Some(LanRequest::Join(ip)) if ip == "10.0.0.2:47631"));
        room.edit(NumpadClear, None);
        assert!(room.join().is_none() && room.ip.is_empty());
        room.ip = "8.8.8.8".into();
        assert!(room.join().is_none() && room.invalid);
    }

    // No renderer, socket or window. Swap the session just as the handshake and Leave do.
    fn fixture() -> App {
        let mut app = App::new();
        app.insert_resource(Session::new(17, Side::Plants, false, &mut vec![]))
            .insert_resource(Screen::new(Side::Plants))
            .insert_resource(Pointer { screen: Vec2::ZERO, ground: None, moved: Instant::now(), clicked: Instant::now(), over_ui: false })
            .init_resource::<Lobby>().init_resource::<Lan>().init_resource::<Time<Real>>().init_resource::<UiScale>()
            .init_resource::<ButtonInput<KeyCode>>().add_message::<Order>().add_message::<LanRequest>()
            .add_message::<KeyboardInput>().add_message::<MouseButtonInput>().add_message::<MouseWheel>()
            .add_message::<WindowFocused>().add_message::<CursorLeft>()
            .add_systems(Update, (sync, super::super::listen).chain());
        app
    }

    fn tap(app: &mut App, key_code: KeyCode) {
        app.world_mut().write_message(KeyboardInput { key_code, logical_key: Key::Escape, state: ButtonState::Pressed, text: None, repeat: false, window: Entity::PLACEHOLDER });
    }

    fn target(app: &mut App, action: Choice) -> Entity {
        use bevy::ui::{ComputedNode, ComputedStackIndex, UiGlobalTransform};
        app.world_mut().spawn((action, Hot(Hit::Panel), ComputedNode { size: Vec2::splat(80.0), ..default() },
            ComputedStackIndex(2), InheritedVisibility::VISIBLE, UiGlobalTransform::default())).id()
    }

    fn mouse(app: &mut App, state: ButtonState) {
        app.world_mut().write_message(MouseButtonInput { button: MouseButton::Left, state, window: Entity::PLACEHOLDER });
        app.update();
    }

    #[test]
    fn manual_entry_owns_keys_only_until_blur_and_cancels_before_back() {
        use KeyCode::*;
        let mut app = fixture();
        app.world_mut().resource_mut::<Lobby>().open = true;
        let field = target(&mut app, Choice::Address);
        mouse(&mut app, ButtonState::Pressed);
        mouse(&mut app, ButtonState::Released);
        assert!(app.world().resource::<Lobby>().focused);
        for key in [Digit1, Digit2, Digit3, ArrowLeft, Delete, Home, ArrowRight, Digit4] { tap(&mut app, key); }
        app.update();
        assert_eq!(app.world().resource::<Lobby>().ip, "142");
        app.world_mut().resource_mut::<ButtonInput<KeyCode>>().press(ControlLeft);
        tap(&mut app, KeyA);
        app.update();
        assert!(app.world().resource::<Lobby>().selected);
        app.world_mut().resource_mut::<ButtonInput<KeyCode>>().release(ControlLeft);
        for key in [Digit1, Digit0, Period, Digit0, Period, Digit0, Period, Numpad3] { tap(&mut app, key); }
        app.update();
        assert_eq!(app.world().resource::<Lobby>().ip, "10.0.0.3");
        app.world_mut().entity_mut(field).remove::<Choice>();
        mouse(&mut app, ButtonState::Pressed);
        mouse(&mut app, ButtonState::Released);
        tap(&mut app, Backspace);
        tap(&mut app, Enter);
        app.update();
        assert!(!app.world().resource::<Lobby>().focused);
        assert_eq!(app.world().resource::<Lobby>().ip, "10.0.0.3");
        tap(&mut app, Tab);
        app.update();
        app.world_mut().write_message(WindowFocused { window: Entity::PLACEHOLDER, focused: false });
        tap(&mut app, Enter);
        app.update();
        assert!(!app.world().resource::<Lobby>().focused);
        assert!(app.world().resource::<Messages<LanRequest>>().is_empty());
        tap(&mut app, Tab);
        tap(&mut app, Escape);
        app.update();
        assert!(app.world().resource::<Lobby>().open && !app.world().resource::<Lobby>().focused);
        tap(&mut app, Escape);
        app.update();
        assert!(!app.world().resource::<Lobby>().open);
        assert!(app.world().resource::<Messages<Order>>().is_empty());
    }

    #[test]
    fn discovery_refresh_cannot_retarget_a_click_or_join_an_expired_room() {
        let mut app = fixture();
        let a = "10.0.0.2:47631".parse().unwrap();
        let b = "10.0.0.3:47632".parse().unwrap();
        app.insert_resource(LobbyPreview(vec![a, b])).update();
        let row = target(&mut app, Choice::Room(a));
        mouse(&mut app, ButtonState::Pressed);
        app.insert_resource(LobbyPreview(vec![b]));
        app.world_mut().entity_mut(row).insert(Choice::Room(b));
        mouse(&mut app, ButtonState::Released);
        assert!(app.world().resource::<Messages<LanRequest>>().is_empty());
        mouse(&mut app, ButtonState::Pressed);
        app.insert_resource(LobbyPreview(vec![]));
        mouse(&mut app, ButtonState::Released);
        assert!(app.world().resource::<Messages<LanRequest>>().is_empty());
        app.insert_resource(LobbyPreview(vec![b]));
        mouse(&mut app, ButtonState::Pressed);
        mouse(&mut app, ButtonState::Released);
        let mut requests = app.world_mut().resource_mut::<Messages<LanRequest>>();
        assert_eq!(requests.len(), 1);
        assert!(matches!(requests.drain().next(), Some(LanRequest::Join(ip)) if ip == b.to_string()));
    }

    #[test]
    fn discovery_uses_pages_and_shrinks_back_to_a_valid_page() {
        let mut app = fixture();
        let rooms: Vec<_> = (1..=7).map(|n| SocketAddrV4::new([192, 168, 1, n].into(), PORT)).collect();
        app.insert_resource(LobbyPreview(rooms.clone())).update();
        {
            let mut room = app.world_mut().resource_mut::<Lobby>();
            assert_eq!(room.shown(), &rooms[..3]);
            let first = room.signature(&LanStatus::Idle);
            room.action(&LanStatus::Idle, Choice::MoreIps);
            assert_ne!(first, room.signature(&LanStatus::Idle));
            assert_eq!(room.shown(), &rooms[3..6]);
            room.action(&LanStatus::Idle, Choice::MoreIps);
            assert_eq!(room.shown(), &rooms[6..]);
            assert!(room.action(&LanStatus::Idle, Choice::Room(rooms[0])).is_none());
        }
        app.insert_resource(LobbyPreview(rooms[..2].to_vec())).update();
        assert_eq!(app.world().resource::<Lobby>().shown(), &rooms[..2]);
    }

    #[test]
    fn lobby_layout_switches_for_portrait_without_stale_controls() {
        let mut room = Lobby::default();
        let idle = LanStatus::Idle;
        let wide = room.signature(&idle);
        for (w, h, compact) in [(1920., 1080., false), (1024., 768., false), (760., 720., true), (480., 854., true)] {
            let scale = room.fit(Vec2::new(w, h));
            assert_eq!(compact, room.compact);
            assert_eq!(compact, room.signature(&idle) != wide);
            let (width, height) = if compact { (716., 1000.) } else { (1134., 840.) };
            assert!(width * scale < w && height * scale < h);
        }
    }

    #[test]
    fn lobby_consumes_card_keys_and_never_submits_on_alt_enter() {
        let mut app = fixture();
        app.world_mut().resource_mut::<Lobby>().open = true;
        for code in [KeyCode::Digit1, KeyCode::Period, KeyCode::F1, KeyCode::KeyP] { tap(&mut app, code); }
        app.update();
        assert!(app.world().resource::<Lobby>().ip.is_empty());
        tap(&mut app, KeyCode::Tab);
        for code in [KeyCode::Digit1, KeyCode::Period, KeyCode::F1, KeyCode::KeyP] { tap(&mut app, code); }
        app.update();
        assert_eq!(app.world().resource::<Lobby>().ip, "1.");
        assert!(app.world().resource::<Messages<Order>>().is_empty());
        app.world_mut().resource_mut::<Lobby>().ip = "192.168.1.4".into();
        app.world_mut().resource_mut::<ButtonInput<KeyCode>>().press(KeyCode::AltLeft);
        tap(&mut app, KeyCode::Enter);
        app.update();
        assert!(app.world().resource::<Messages<LanRequest>>().is_empty());
        app.world_mut().resource_mut::<ButtonInput<KeyCode>>().release(KeyCode::AltLeft);
        tap(&mut app, KeyCode::NumpadEnter);
        app.update();
        assert_eq!(app.world().resource::<Messages<LanRequest>>().len(), 1);
    }

    #[test]
    fn reconnect_counts_down_above_the_game_but_not_over_the_result() {
        let mut room = Lobby::default();
        let mut s = Session::new(5, Side::Plants, false, &mut vec![]);
        s.game.mode = Mode::ONLINE;
        let retry = |seconds| LanStatus::Reconnecting { seconds, host: false };
        assert!(room.visible(&retry(30), &s));
        assert_ne!(room.signature(&retry(30)), room.signature(&retry(29)));
        assert!(matches!(room.action(&retry(29), Choice::Join), Some(LanRequest::Retry)));
        assert!(room.action(&retry(28), Choice::Host).is_none());
        assert!(matches!(room.action(&retry(27), Choice::Back), Some(LanRequest::Leave)));
        assert!(room.open);
        assert!(!room.visible(&LanStatus::Playing, &s));
        s.game.phase = Phase::Over;
        assert!(!room.visible(&retry(1), &s));
        assert!(!room.visible(&LanStatus::Error("对方离开".into()), &s));
    }

    #[test]
    fn pact_modal_owns_keys_and_requires_a_fresh_matching_lan_click() {
        use super::super::pacts::Action;
        use bevy::ui::{ComputedNode, ComputedStackIndex, UiGlobalTransform};
        use sim::game::Cmd;
        for me in Side::BOTH {
            let mut app = fixture();
            let mut game = Session::new(3, me, false, &mut vec![]);
            game.rules.tactics = sim::tactics::Config::factory();
            game.game.mode = Mode::ONLINE;
            game.computer = [None, None];
            game.game.night = 2;
            let p = &mut game.game.players[me.i()];
            p.shown = std::mem::take(&mut p.hand);
            p.pact_offers = vec![2, 0, 1];
            app.insert_resource(game);
            let orders = |a: &mut App| a.world_mut().resource_mut::<Messages<Order>>().drain().collect::<Vec<_>>();
            for key in [KeyCode::Digit2, KeyCode::Enter, KeyCode::KeyR] { tap(&mut app, key); }
            app.update();
            tap(&mut app, KeyCode::Enter);
            app.update();
            assert!(orders(&mut app).is_empty());
            assert!(app.world().resource::<Screen>().seat.hands.kept().is_empty());
            let button = app.world_mut().spawn((Hot(Hit::Panel), Choice::Pact(Action::Sign(1, 0)),
                ComputedNode { size: Vec2::splat(80.0), ..default() }, ComputedStackIndex(8),
                InheritedVisibility::VISIBLE, UiGlobalTransform::default())).id();
            let send = |a: &mut App, state| {
                a.world_mut().write_message(MouseButtonInput { button: MouseButton::Left, state, window: Entity::PLACEHOLDER });
            };
            send(&mut app, ButtonState::Pressed);
            app.update();
            app.world_mut().entity_mut(button).insert(Choice::Pact(Action::Sign(0, 2)));
            send(&mut app, ButtonState::Released);
            app.update();
            assert!(orders(&mut app).is_empty());
            app.world_mut().entity_mut(button).insert(Choice::Pact(Action::Sign(1, 0)));
            for _ in 0..2 { send(&mut app, ButtonState::Pressed); send(&mut app, ButtonState::Released); }
            tap(&mut app, KeyCode::Digit1);
            app.update();
            assert!(matches!(orders(&mut app).as_slice(), [Order::Plan(Cmd::Pact { index: 1 })]));
            // Stale control, even before the server echo: confirmation already consumed.
            send(&mut app, ButtonState::Pressed);
            send(&mut app, ButtonState::Released);
            app.update();
            assert!(orders(&mut app).is_empty());
            let game = &mut *app.world_mut().resource_mut::<Session>();
            game.game.command(&game.rules, me, Cmd::Pact { index: 1 }, &mut vec![]).unwrap();
            tap(&mut app, KeyCode::Digit3);
            app.update();
            assert_eq!(app.world().resource::<Screen>().seat.hands.kept(), [2]);
            assert!(matches!(orders(&mut app).as_slice(), [Order::Plan(Cmd::MarkDraft { mask: 4 })]));
        }
    }

    #[test]
    fn online_offer_filters_duplicate_refresh_and_clock_clears_selection() {
        use sim::game::Cmd;
        for me in Side::BOTH {
            let mut app = fixture();
            let mut game = Session::new(3, me, false, &mut vec![]);
            game.game.mode = Mode::ONLINE;
            game.computer = [None, None];
            game.game.night = 2;
            let p = &mut game.game.players[me.i()];
            p.shown = std::mem::take(&mut p.hand);
            assert_eq!(p.shown.len(), 5);
            app.insert_resource(game);
            let orders = |a: &mut App| a.world_mut().resource_mut::<Messages<Order>>().drain().collect::<Vec<_>>();
            for code in [KeyCode::Digit5, KeyCode::Numpad1, KeyCode::Digit2] { tap(&mut app, code); }
            app.update();
            assert_eq!(app.world().resource::<Screen>().seat.hands.kept(), [4, 0, 1]);
            assert!(matches!(orders(&mut app).as_slice(), [Order::Plan(Cmd::MarkDraft { mask: 0b10011 })]));
            for code in [KeyCode::KeyR, KeyCode::Enter, KeyCode::KeyR] { tap(&mut app, code); }
            app.update();
            assert!(matches!(orders(&mut app).as_slice(), [Order::Plan(Cmd::Refresh)]));
            assert!(app.world().resource::<Screen>().seat.hands.kept().is_empty());
            app.world_mut().resource_mut::<ButtonInput<KeyCode>>().press(KeyCode::ShiftLeft);
            for code in [KeyCode::Digit2, KeyCode::Digit5] { tap(&mut app, code); }
            app.update();
            app.world_mut().resource_mut::<ButtonInput<KeyCode>>().release(KeyCode::ShiftLeft);
            assert!(orders(&mut app).is_empty());
            tap(&mut app, KeyCode::KeyR);
            app.update();
            assert!(matches!(orders(&mut app).as_slice(), [Order::Plan(Cmd::RefreshLocked { mask: 0b10010 })]));
            assert_eq!(app.world().resource::<Screen>().seat.hands.kept(), [1, 4]);
            for code in [KeyCode::Digit2, KeyCode::Digit4, KeyCode::NumpadEnter] { tap(&mut app, code); }
            app.update();
            assert!(matches!(orders(&mut app).as_slice(), [Order::Plan(Cmd::Draft { mask: 0b11000 })]));
            tap(&mut app, KeyCode::Digit2);
            app.update();
            assert!(matches!(orders(&mut app).as_slice(), [Order::Plan(Cmd::MarkDraft { mask: 2 })]));
            let session = &mut *app.world_mut().resource_mut::<Session>();
            session.game.time[me.i()] = 0;
            session.game.reserve[me.i()] = 0;
            session.game.step(&session.rules, &Default::default(), &mut vec![]);
            app.update();
            let h = &app.world().resource::<Screen>().seat.hands;
            assert!(h.kept().is_empty());
            let game = &app.world().resource::<Session>().game;
            assert_eq!(game.phase, Phase::Reveal);
            assert!(game.players.iter().all(|p| p.ready && p.shown.is_empty()));
            assert!(orders(&mut app).is_empty());
        }
    }

    #[test]
    fn constellation_clicks_do_not_change_the_hand_or_point_the_light() {
        use bevy::ui::{ComputedNode, ComputedStackIndex, UiGlobalTransform};
        for me in Side::BOTH {
            let mut app = fixture();
            let mut game = Session::new(99, me, false, &mut vec![]);
            game.rules.tactics = sim::tactics::Config::factory();
            game.game.mode = Mode::ONLINE;
            game.computer = [None, None];
            let faction = if me == Side::Plants { "plants" } else { "zombies" };
            let i = game.rules.tactics.bonds.iter().position(|b| b.side == faction).unwrap();
            let before = game.game.players[me.i()].hand.clone();
            app.insert_resource(game);
            app.world_mut().resource_mut::<Pointer>().ground = Some(Vec2::new(5.0, -2.5));
            app.world_mut().spawn((Hot(Hit::Panel), Choice::Bond(i), ComputedNode { size: Vec2::splat(80.0), ..default() },
                ComputedStackIndex(8), InheritedVisibility::VISIBLE, UiGlobalTransform::default()));
            for state in [ButtonState::Pressed, ButtonState::Released] {
                app.world_mut().write_message(MouseButtonInput { button: MouseButton::Left, state, window: Entity::PLACEHOLDER });
                app.update();
            }
            let s = app.world().resource::<Screen>();
            assert_eq!(s.over, Hit::Panel);
            assert_eq!(s.point, None);
            assert!(!s.bonds.closed());
            assert!(app.world().resource::<Pointer>().over_ui);
            assert_eq!(app.world().resource::<Session>().game.players[me.i()].hand, before);
            assert!(app.world().resource::<Messages<Order>>().is_empty());
            assert!(app.world().resource::<Messages<LanRequest>>().is_empty());
        }
    }

    #[test]
    fn menu_blocks_restart_while_hosting_and_preserves_solo_pause() {
        use bevy::ui::{ComputedNode, ComputedStackIndex, UiGlobalTransform};
        let mut app = fixture();
        tap(&mut app, KeyCode::Escape);
        app.update();
        let orders = |a: &mut App| a.world_mut().resource_mut::<Messages<Order>>().drain().collect::<Vec<_>>();
        assert!(matches!(orders(&mut app).as_slice(), [Order::Pause(true)]));
        app.world_mut().resource_mut::<Session>().paused = true;
        let hot = |z| (Hot(Hit::Panel), ComputedNode { size: Vec2::splat(100.0), ..default() }, ComputedStackIndex(z), InheritedVisibility::VISIBLE, UiGlobalTransform::default());
        app.world_mut().spawn((hot(1), Choice::Again));
        let button = app.world_mut().spawn((hot(2), Choice::Lan)).id();
        let click = |a: &mut App| {
            for state in [ButtonState::Pressed, ButtonState::Released] {
                a.world_mut().write_message(MouseButtonInput { button: MouseButton::Left, state, window: Entity::PLACEHOLDER });
                a.update();
            }
        };
        click(&mut app);
        assert!(app.world().resource::<Lobby>().open);
        app.world_mut().entity_mut(button).insert(Choice::Host);
        click(&mut app);
        assert!(matches!(app.world_mut().resource_mut::<Messages<LanRequest>>().drain().next(), Some(LanRequest::Host)));
        let mut online = Session::new(6, Side::Zombies, false, &mut vec![]);
        online.game.mode = Mode::ONLINE;
        online.computer = [None, None];
        let mut solo = std::mem::replace(&mut *app.world_mut().resource_mut::<Session>(), online);
        app.update();
        assert!(!app.world().resource::<Screen>().seat.hands.menu());
        solo.paused = true;
        app.insert_resource(solo).update();
        assert!(app.world().resource::<Screen>().seat.hands.menu());
        assert!(orders(&mut app).is_empty());
        tap(&mut app, KeyCode::Escape);
        app.update();
        assert!(matches!(orders(&mut app).as_slice(), [Order::Pause(false)]));
    }

    #[test]
    fn both_online_seats_have_clean_hands_and_return_to_the_saved_match() {
        for me in Side::BOTH {
            let mut app = fixture();
            let mut original = app.world_mut().resource_mut::<Screen>();
            original.saved = true;
            original.asking = true;
            original.tip = Some(8);
            let mut online = Session::new(9, me, false, &mut vec![]);
            online.computer = [None, None];
            online.game.mode = Mode::ONLINE;
            app.insert_resource(online);
            for code in [KeyCode::F1, KeyCode::KeyP, KeyCode::KeyR, KeyCode::Tab, KeyCode::Period, KeyCode::Escape] { tap(&mut app, code); }
            app.update();
            let s = app.world().resource::<Screen>();
            assert!(!s.asking && !s.saved && s.tip.is_none());
            assert!(s.seat.hands.menu() && !s.seat.hands.trainer());
            assert_eq!(s.seat.me, me);
            assert!(app.world().resource::<Messages<Order>>().is_empty());
            for ready in [true, false] {
                app.world_mut().resource_mut::<Session>().game.players[me.i()].ready = ready;
                app.update();
                assert_eq!(app.world().resource::<Screen>().seat.hands.locked(), ready);
            }
            let mut paused = Session::new(17, Side::Plants, false, &mut vec![]);
            paused.paused = true;
            app.insert_resource(paused).update();
            let s = app.world().resource::<Screen>();
            assert!(s.asking && s.saved && s.tip == Some(8));
            assert!(!s.seat.hands.menu() && app.world().resource::<Messages<Order>>().is_empty());
        }
    }
}

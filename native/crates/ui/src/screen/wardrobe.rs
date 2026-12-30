//! The selection is local to this installation, including in a LAN match. It never sends an order.
use super::{Choice, Hot, Raw, Screen, Theme, kit::*};
use crate::types::Hit;
use bevy::{input::ButtonState, prelude::*};
use sim::{Kind, Side};
use stage::skins::Wardrobe;

const PAGE: usize = 5;
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Action {
    Open,
    Close,
    Pick(Kind),
    Original,
    Published,
    Use(usize),
    Page(i8),
    Side(Side),
}

#[derive(Clone, PartialEq)]
pub(super) struct Panel {
    side: Side,
    kind: Option<Kind>,
    page: usize,
    message: String,
}

fn offered(w: &Wardrobe, side: Side) -> impl Iterator<Item = Kind> + '_ {
    Kind::ALL
        .into_iter()
        .filter(move |k| k.side() == side && !w.choices(k.id()).is_empty())
}

impl Panel {
    pub(super) fn open(w: &Wardrobe, side: Side) -> Self {
        let side = if offered(w, side).next().is_none() {
            side.foe()
        } else {
            side
        };
        Self {
            side,
            kind: offered(w, side).next(),
            page: 0,
            message: String::new(),
        }
    }

    fn apply(&mut self, action: Action, w: &mut Wardrobe) {
        self.message.clear();
        match action {
            Action::Side(side) => {
                self.side = side;
                self.kind = offered(w, side).next();
                self.page = 0;
            }
            Action::Pick(k) if k.side() == self.side && !w.choices(k.id()).is_empty() => {
                self.kind = Some(k);
                self.page = 0;
            }
            Action::Page(n) => {
                if let Some(k) = self.kind {
                    let last = w.choices(k.id()).len().saturating_sub(1) / PAGE;
                    self.page = self.page.saturating_add_signed(n as isize).min(last);
                }
            }
            Action::Original | Action::Published | Action::Use(_) => {
                let Some(k) = self.kind else {
                    return;
                };
                let id = match action {
                    Action::Use(index) => {
                        let Some(item) = w.choices(k.id()).get(index) else {
                            return;
                        };
                        Some(item.id.clone())
                    }
                    Action::Original => Some(String::new()),
                    _ => None,
                };
                self.message = w
                    .choose(k.id(), id.as_deref())
                    .err()
                    .unwrap_or_else(|| "已应用 · 仅在本机生效".into());
            }
            _ => {}
        }
    }
}

/// Consume both halves of a click so a change of outfit cannot place a unit or unpause the game.
pub(super) fn listen(
    s: &mut Screen,
    raw: &mut Raw,
    hovered: Option<Choice>,
    w: &mut ResMut<Wardrobe>,
) {
    let escape = raw
        .keys
        .read()
        .any(|e| e.key_code == KeyCode::Escape && e.state == ButtonState::Pressed);
    let mut close = escape;
    for event in raw.buttons.read().filter(|b| b.button == MouseButton::Left) {
        if event.state == ButtonState::Pressed {
            s.chosen = hovered;
            continue;
        }
        if let Some(Choice::Outfit(a)) = s.chosen.take().filter(|c| Some(*c) == hovered) {
            if a == Action::Close {
                close = true;
                break;
            }
            if let Some(panel) = &mut s.outfits {
                panel.apply(a, w);
            }
        }
    }
    if close {
        s.chosen = None;
        s.outfits = None;
    }
    raw.drain();
}

fn card(
    p: &mut ChildSpawnerCommands,
    a: Action,
    selected: bool,
    w: f32,
    h: f32,
    contents: impl FnOnce(&mut ChildSpawnerCommands),
) {
    let edge = if selected {
        GOLD
    } else {
        Color::srgb(0.26, 0.27, 0.42)
    };
    let base = if selected {
        Color::srgb(0.28, 0.23, 0.25)
    } else {
        Color::srgb(0.13, 0.13, 0.24)
    };
    p.spawn((
        Choice::Outfit(a),
        Hot(Hit::Panel),
        Node {
            width: px(w),
            height: px(h),
            justify_content: JustifyContent::Center,
            border: UiRect::all(px(2)),
            border_radius: round(),
            ..row(12.0)
        },
        BorderColor::all(edge),
        BackgroundColor(base),
    ))
    .with_children(contents);
}

fn chip(
    p: &mut ChildSpawnerCommands,
    t: &Theme,
    a: Action,
    selected: bool,
    width: f32,
    label: &str,
) {
    card(p, a, selected, width, 64.0, |p| {
        p.spawn(bold(t, label, 29.0, if selected { GOLD } else { CREAM }));
    });
}

fn photo(p: &mut ChildSpawnerCommands, face: Handle<Image>, size: f32) {
    p.spawn((
        ImageNode::new(face),
        Node {
            height: px(size),
            width: px(size),
            ..default()
        },
    ));
}

fn short(name: &str, max: usize) -> String {
    if name.chars().count() <= max {
        return name.into();
    }
    format!("{}…", name.chars().take(max - 1).collect::<String>())
}

fn stack(gap: f32) -> Node {
    Node {
        flex_direction: FlexDirection::Column,
        row_gap: px(gap),
        ..default()
    }
}

fn appearance(
    p: &mut ChildSpawnerCommands,
    t: &Theme,
    server: &AssetServer,
    w: &Wardrobe,
    state: &Panel,
    k: Kind,
) {
    let selected = w.choice(k.id());
    let active = w.active(k.id()).map_or("原始外观", |s| s.name.as_str());
    let list = w.choices(k.id());
    p.spawn(row(24.0)).with_children(|p| {
        p.spawn(bold(t, k.zh(), 36.0, CREAM));
        p.spawn(text(
            t,
            format!("使用中 · {}", short(active, 14)),
            28.0,
            GOLD,
        ));
    });
    p.spawn(row(14.0)).with_children(|p| {
        chip(
            p,
            t,
            Action::Published,
            selected.is_none(),
            254.0,
            "跟随管理端默认",
        );
        chip(
            p,
            t,
            Action::Original,
            selected == Some(""),
            205.0,
            "原始外观",
        );
        p.spawn(text(t, format!("开放 {} 套", list.len()), 26.0, SOFT));
    });
    for (i, skin) in list.iter().enumerate().skip(state.page * PAGE).take(PAGE) {
        let picked = selected == Some(skin.id.as_str());
        card(p, Action::Use(i), picked, 734.0, 78.0, |p| {
            let face = if skin.model == k.id() {
                t.face(k)
            } else {
                server.load(format!("portraits/{}.png", skin.model))
            };
            photo(p, face, 70.0);
            p.spawn(Node {
                width: px(328),
                ..default()
            })
            .with_child(bold(t, short(&skin.name, 11), 28.0, CREAM));
            for color in &skin.colors {
                p.spawn((
                    Node {
                        width: px(22),
                        height: px(22),
                        border_radius: round(),
                        border: UiRect::all(px(1)),
                        ..default()
                    },
                    BackgroundColor(color.map_or(Color::NONE, Color::from)),
                    BorderColor::all(SOFT),
                ));
            }
            p.spawn(bold(
                t,
                if picked { "已选用" } else { "选用" },
                26.0,
                if picked { GOLD } else { LEAF },
            ));
        });
    }
    if list.len() > PAGE {
        p.spawn(row(20.0)).with_children(|p| {
            chip(p, t, Action::Page(-1), false, 144.0, "上一页");
            p.spawn(text(
                t,
                format!("{} / {}", state.page + 1, list.len().div_ceil(PAGE)),
                26.0,
                SOFT,
            ));
            chip(p, t, Action::Page(1), false, 144.0, "下一页");
        });
    }
}

pub(super) fn build(
    mut c: Commands,
    s: Res<Screen>,
    w: Res<Wardrobe>,
    t: Res<Theme>,
    server: Res<AssetServer>,
    mut current: Local<Option<(Entity, Panel)>>,
) {
    if let Some((root, previous)) = current.as_ref() {
        if s.outfits.as_ref() == Some(previous) && !w.is_changed() {
            return;
        }
        c.entity(*root).despawn();
        *current = None;
    }
    let Some(ref panel) = s.outfits else {
        return;
    };
    let root = c
        .spawn((
            Hot(Hit::Panel),
            Node {
                position_type: PositionType::Absolute,
                width: percent(100),
                height: percent(100),
                justify_content: JustifyContent::Center,
                align_items: AlignItems::Center,
                ..default()
            },
            GlobalZIndex(70),
            BackgroundColor(Color::srgba(0.015, 0.02, 0.055, 0.96)),
        ))
        .with_children(|p| {
            p.spawn(Node {
                width: px(1610),
                ..stack(22.0)
            })
            .with_children(|p| {
                p.spawn(Node {
                    justify_content: JustifyContent::SpaceBetween,
                    ..row(16.0)
                })
                .with_children(|p| {
                    p.spawn(bold(&t, "角色皮肤", 44.0, GOLD));
                    let note = if panel.message.is_empty() {
                        w.warning
                            .as_deref()
                            .unwrap_or("只改变本机外观，不改变战斗属性；联机对战不会暂停。")
                    } else {
                        &panel.message
                    };
                    p.spawn(text(&t, note, 26.0, SOFT));
                    chip(p, &t, Action::Close, false, 196.0, "返回  Esc");
                });
                p.spawn(Node {
                    align_items: AlignItems::Start,
                    ..row(54.0)
                })
                .with_children(|p| {
                    p.spawn(Node {
                        width: px(812),
                        ..stack(14.0)
                    })
                    .with_children(|p| {
                        p.spawn(row(18.0)).with_children(|p| {
                            for (side, name) in [(Side::Plants, "植物"), (Side::Zombies, "僵尸")]
                            {
                                chip(
                                    p,
                                    &t,
                                    Action::Side(side),
                                    panel.side == side,
                                    236.0,
                                    &format!("{} · {}", name, offered(&w, side).count()),
                                );
                            }
                        });
                        for kinds in offered(&w, panel.side).collect::<Vec<_>>().chunks(3) {
                            p.spawn(row(12.0)).with_children(|p| {
                                for &k in kinds {
                                    card(
                                        p,
                                        Action::Pick(k),
                                        Some(k) == panel.kind,
                                        260.0,
                                        85.0,
                                        |p| {
                                            photo(p, t.face(k), 75.0);
                                            p.spawn(bold(&t, k.zh(), 26.0, CREAM));
                                        },
                                    );
                                }
                            });
                        }
                        if panel.kind.is_none() {
                            p.spawn(text(
                                &t,
                                "此阵营暂无开放皮肤，可在管理中心发布。",
                                30.0,
                                SOFT,
                            ));
                        }
                    });
                    if let Some(k) = panel.kind {
                        p.spawn(stack(12.0))
                            .with_children(|p| appearance(p, &t, &server, &w, panel, k));
                    }
                });
            });
        })
        .id();
    *current = Some((root, panel.clone()));
}

#[cfg(test)]
mod tests {
    use super::super::{KeyboardInput, MouseWheel, Pointer, lan::Lobby};
    use super::*;
    use bevy::{
        input::mouse::MouseButtonInput,
        ui::{ComputedNode, ComputedStackIndex, UiGlobalTransform, UiScale},
        window::{CursorLeft, WindowFocused},
    };
    use play::{
        Order, Session,
        lan::{Lan, LanRequest},
    };
    use std::time::Instant;

    #[test]
    fn wardrobe_modal_applies_only_unlocked_choices_without_game_orders() {
        let f = std::env::temp_dir().join(format!(
            "garden-wardrobe-ui-{}-{}.json",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        assert!(!f.exists());
        let items:Vec<_> = (0..7).map(|i|serde_json::json!({"id":format!("outfit-{i}"),"kind":"pea","model":"ember-pea",
            "name":format!("星火{i}"),"enabled":i<6,"metallic":-1,"roughness":-1,"emission":100,"stars":[100,105,110,120,135]})).collect();
        std::fs::write(
            &f,
            serde_json::json!({"version":1,"defaults":{},"items":items}).to_string(),
        )
        .unwrap();
        let w = Wardrobe::load(&f);
        std::fs::remove_file(f).unwrap();
        assert_eq!(w.choices("pea").len(), 6);
        let mut app = App::new();
        let mut session = Session::new(44, Side::Plants, false, &mut vec![]);
        session.paused = true;
        let mut screen = Screen::new(Side::Plants);
        screen.asking = true;
        app.insert_resource(session)
            .insert_resource(screen)
            .insert_resource(w)
            .insert_resource(Pointer {
                screen: Vec2::ZERO,
                ground: None,
                moved: Instant::now(),
                clicked: Instant::now(),
                over_ui: false,
            })
            .init_resource::<Lobby>()
            .init_resource::<Lan>()
            .init_resource::<Time<Real>>()
            .init_resource::<UiScale>()
            .init_resource::<ButtonInput<KeyCode>>()
            .add_message::<Order>()
            .add_message::<LanRequest>()
            .add_message::<KeyboardInput>()
            .add_message::<MouseButtonInput>()
            .add_message::<MouseWheel>()
            .add_message::<WindowFocused>()
            .add_message::<CursorLeft>()
            .add_systems(Update, super::super::listen);
        let b = app
            .world_mut()
            .spawn((
                Hot(Hit::Panel),
                ComputedNode {
                    size: Vec2::splat(100.),
                    ..default()
                },
                ComputedStackIndex(1),
                InheritedVisibility::VISIBLE,
                UiGlobalTransform::default(),
            ))
            .id();
        let click = |app: &mut App, action| {
            app.world_mut().entity_mut(b).insert(Choice::Outfit(action));
            for state in [ButtonState::Pressed, ButtonState::Released] {
                app.world_mut().write_message(MouseButtonInput {
                    button: MouseButton::Left,
                    state,
                    window: Entity::PLACEHOLDER,
                });
                app.update();
                assert!(app.world().resource::<Messages<Order>>().is_empty());
                assert!(app.world().resource::<Messages<LanRequest>>().is_empty());
            }
        };
        click(&mut app, Action::Open);
        click(&mut app, Action::Page(1));
        assert_eq!(
            app.world()
                .resource::<Screen>()
                .outfits
                .as_ref()
                .unwrap()
                .page,
            1
        );
        click(&mut app, Action::Use(5));
        assert_eq!(
            app.world().resource::<Wardrobe>().choice("pea"),
            Some("outfit-5")
        );
        click(&mut app, Action::Original);
        assert_eq!(app.world().resource::<Wardrobe>().model("pea"), "pea");
        click(&mut app, Action::Published);
        assert_eq!(app.world().resource::<Wardrobe>().choice("pea"), None);
        click(&mut app, Action::Close);
        assert!(app.world().resource::<Screen>().outfits.is_none());
        assert!(app.world().resource::<Screen>().asking);
    }
}

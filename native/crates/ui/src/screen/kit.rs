//! Colours, fonts, pictures and the few building blocks every panel is made of. Sizes are for 1920x1080.
use crate::types::Hit;
use bevy::{prelude::*, text::{FontSize, FontWeight}};
use sim::Kind;
use std::collections::{BTreeMap, HashMap};

pub const CREAM: Color = Color::srgb(0.969, 0.937, 0.847);
pub const SOFT: Color = Color::srgb(0.725, 0.702, 0.839);
pub const GOLD: Color = Color::srgb(1.0, 0.788, 0.361);
pub const RED: Color = Color::srgb(1.0, 0.51, 0.447);
pub const LEAF: Color = Color::srgb(0.56, 0.83, 0.37);
pub const LILAC: Color = Color::srgb(0.765, 0.66, 0.95);
pub const INK: Color = Color::srgb(0.227, 0.133, 0.024);
pub const PANE: Color = Color::srgba(0.11, 0.098, 0.22, 0.82);
pub const DARK: Color = Color::srgba(0.043, 0.051, 0.10, 0.8);

const ICONS: &[&str] = &["light", "core", "ace", "cap", "move", "star", "dawn", "rage", "tower", "bud", "wrench", "play", "pause", "step", "rewind", "clear", "swap", "horde", "focus", "haste", "named", "shield", "atk-direct", "atk-lob", "atk-melee", "atk-backline", "atk-support", "atk-ambush"];

#[derive(Resource)]
#[cfg_attr(test, derive(Default))]
pub struct Theme { medium: Handle<Font>, black: Handle<Font>, icons: HashMap<String, Handle<Image>>, pub(super) runes: HashMap<&'static str, Handle<Image>>, faces: BTreeMap<Kind, Handle<Image>> }

impl Theme {
    pub fn load(server: &AssetServer, kinds: impl Iterator<Item = Kind>) -> Theme {
        // Derive both art paths from the same playable roster, including custom decks.
        let mut icons: HashMap<String, Handle<Image>> = ICONS.iter()
            .map(|n| ((*n).into(), server.load(format!("icons/{n}.png")))).collect();
        let faces = kinds.map(|k| {
            let name = format!("ult-{}", k.id());
            icons.insert(name.clone(), server.load(format!("icons/{name}.png")));
            (k, server.load(format!("portraits/{}.png", k.id())))
        }).collect();
        Theme {
            medium: server.load("fonts/NotoSansSC-Medium.ttf"),
            black: server.load("fonts/NotoSansSC-Black.ttf"),
            icons,
            runes: HashMap::new(),
            faces,
        }
    }
    pub fn icon(&self, name: &str) -> Handle<Image> {
        self.icons.get(name).cloned().unwrap_or_default()
    }
    pub fn face(&self, k: Kind) -> Handle<Image> {
        self.faces.get(&k).cloned().unwrap_or_default()
    }
}

/// Height of the cards in the hand. The strip below the last row is 197 of 1080 pixels high, whatever the window;
/// where the text may not shrink any further, the cards do.
#[derive(Resource, Clone, Copy, PartialEq, Debug)]
pub struct Strip(pub f32);
pub const EDGE: f32 = 8.0;
impl Strip {
    /// `room` is the width the hand may take, `cards` how many there are.
    pub fn of(height: f32, scale: f32, room: f32, cards: usize) -> Strip {
        let high = (height * 197.0 / 1080.0 / scale - 2.0 * EDGE).min(172.0);
        let wide = room / cards.max(1) as f32 - 8.0;
        Strip(high.min(wide * 172.0 / 124.0).floor())
    }
    pub fn wide(self) -> f32 {
        (self.0 * 124.0 / 172.0).floor()
    }
}

/// Width of the trainer on the right.
pub const TRAINER: f32 = 380.0;

/// The bar a slider is dragged along.
#[derive(Component)]
pub struct Track(pub crate::types::Slider);

/// Reacts to the mouse as this thing.
#[derive(Component, Clone, Copy, Debug)]
pub struct Hot(pub Hit);

pub type Words = (Text, TextFont, TextColor, TextLayout);
pub fn text(t: &Theme, s: impl Into<String>, size: f32, color: Color) -> Words {
    words(t.medium.clone(), FontWeight(500), s.into(), size, color)
}
pub fn bold(t: &Theme, s: impl Into<String>, size: f32, color: Color) -> Words {
    words(t.black.clone(), FontWeight(900), s.into(), size, color)
}
fn words(font: Handle<Font>, weight: FontWeight, s: String, size: f32, color: Color) -> Words {
    (Text::new(s), TextFont { font: font.into(), font_size: FontSize::Px(size), weight, ..default() }, TextColor(color), TextLayout::no_wrap())
}
/// For words that stand on the scene without a pane behind them.
pub fn shade() -> TextShadow {
    TextShadow { offset: Vec2::new(0.0, 3.0), color: Color::srgba(0.02, 0.03, 0.07, 0.9) }
}
pub fn icon(t: &Theme, name: &str, size: f32, color: Color) -> impl Bundle + use<> {
    (ImageNode::new(t.icon(name)).with_color(color), Node { width: px(size), height: px(size), flex_shrink: 0.0, ..default() })
}
pub fn round() -> BorderRadius {
    BorderRadius::all(px(12))
}
/// A row of things on a pane.
pub fn pane(pad: UiRect, gap: f32) -> impl Bundle + use<> {
    (Node { padding: pad, column_gap: px(gap), align_items: AlignItems::Center, border_radius: round(), ..default() }, BackgroundColor(PANE))
}
pub fn row(gap: f32) -> Node {
    Node { column_gap: px(gap), align_items: AlignItems::Center, ..default() }
}
/// Middle of the screen, `y` from the top or from the bottom.
/// `inset` is what a panel covers on the right.
pub fn centered(top: Option<f32>, bottom: Option<f32>, inset: f32) -> impl Bundle + use<> {
    Node { position_type: PositionType::Absolute, left: px(0), right: px(inset), top: top.map_or(auto(), px), bottom: bottom.map_or(auto(), px), justify_content: JustifyContent::Center, align_items: AlignItems::End, ..default() }
}
pub fn gold_button(height: f32) -> impl Bundle + use<> {
    (
        Node { height: px(height), padding: UiRect::new(px(38), px(38), px(0), px(5)), column_gap: px(16), align_items: AlignItems::Center, border_radius: round(), ..default() },
        BackgroundGradient::from(LinearGradient::to_bottom(vec![ColorStop::percent(Color::srgb(1.0, 0.86, 0.52), 0.0), ColorStop::percent(Color::srgb(0.953, 0.663, 0.235), 100.0)])),
        BoxShadow::new(Color::srgb(0.66, 0.396, 0.11), px(0), px(5), px(0), px(0)),
    )
}
pub fn plain_button(height: f32) -> impl Bundle + use<> {
    (Node { height: px(height), padding: UiRect::new(px(34), px(34), px(0), px(5)), column_gap: px(14), align_items: AlignItems::Center, border_radius: round(), ..default() }, BackgroundColor(Color::srgb(0.29, 0.267, 0.47)), BoxShadow::new(Color::srgb(0.165, 0.145, 0.314), px(0), px(5), px(0), px(0)))
}

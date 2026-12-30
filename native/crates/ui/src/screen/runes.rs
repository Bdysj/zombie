//! Tiny, hand-drawn masks. Their silhouette identifies an effect even when two
//! templates use the same colour. No filenames derived from configuration IDs.
use super::kit::{CREAM, DARK, Theme, row};
use bevy::{asset::RenderAssetUsages, prelude::*, render::render_resource::{Extent3d, TextureDimension, TextureFormat}};
use sim::tactics::StatusDef;

const GLYPHS: [(&str, [u8; 8]); 22] = [
    ("burn",        [8, 12, 46, 126, 251, 231, 102, 60]),
    ("poison",      [60, 126, 255, 153, 153, 126, 60, 36]),
    ("bleed",       [24, 24, 60, 126, 255, 223, 102, 60]),
    ("shock",       [14, 28, 56, 126, 60, 24, 48, 32]),
    ("slow",        [255, 66, 36, 24, 24, 36, 126, 255]),
    ("freeze",      [24, 90, 60, 255, 255, 60, 90, 24]),
    ("stun",        [24, 24, 255, 126, 60, 126, 102, 66]),
    ("root",        [24, 24, 126, 24, 60, 90, 153, 129]),
    ("silence",     [3, 23, 62, 252, 248, 116, 194, 128]),
    ("taunt",       [126, 255, 231, 231, 255, 231, 126, 32]),
    ("weak",        [0, 102, 60, 24, 102, 60, 24, 0]),
    ("vulnerable",  [24, 60, 102, 219, 219, 102, 60, 24]),
    ("shred",       [247, 230, 110, 122, 50, 54, 12, 8]),
    ("wound",       [102, 255, 231, 207, 231, 102, 60, 24]),
    ("attack",      [7, 15, 30, 92, 56, 28, 100, 128]),
    ("haste",       [0, 204, 102, 51, 51, 102, 204, 0]),
    ("sprint",      [15, 30, 252, 24, 240, 32, 192, 0]),
    ("guard",       [255, 129, 189, 165, 189, 66, 36, 24]),
    ("shield",      [255, 255, 255, 255, 126, 126, 60, 24]),
    ("regen",       [24, 24, 24, 255, 255, 24, 24, 24]),
    ("unstoppable", [24, 60, 126, 219, 24, 24, 60, 60]),
    ("cleanse",     [16, 16, 56, 254, 56, 18, 23, 2]),
];

pub(super) fn install(theme: &mut Theme, images: &mut Assets<Image>) {
    for (id, rows) in GLYPHS {
        let mut rgba = Vec::with_capacity(24 * 24 * 4);
        for y in 0..24 {
            for x in 0..24 {
                let on = rows[y / 3] & (128 >> (x / 3)) != 0;
                rgba.extend([255, 255, 255, if on { 255 } else { 0 }]);
            }
        }
        theme.runes.insert(id, images.add(Image::new(
            Extent3d { width: 24, height: 24, depth_or_array_layers: 1 }, TextureDimension::D2,
            rgba, TextureFormat::Rgba8UnormSrgb, RenderAssetUsages::RENDER_WORLD,
        )));
    }
}

pub(super) fn paint(def: &StatusDef) -> Color {
    Srgba::hex(&def.color).map_or(CREAM, Color::from)
}

pub(super) fn icon(p: &mut ChildSpawnerCommands, theme: &Theme, def: &StatusDef, size: f32) {
    let ink = paint(def);
    let background = if Vec3::from_array(ink.to_linear().to_f32_array_no_alpha()).dot(Vec3::new(0.2126, 0.7152, 0.0722)) < 0.12 { CREAM } else { DARK };
    p.spawn((Node { width: px(size), height: px(size), border: UiRect::all(px(1)),
        border_radius: if def.positive() { BorderRadius::MAX } else { BorderRadius::all(px(4)) },
        justify_content: JustifyContent::Center, align_items: AlignItems::Center, flex_shrink: 0.0, ..default() },
        BackgroundColor(background), BorderColor::all(ink.with_alpha(0.76))))
        .with_child((ImageNode::new(theme.runes.get(def.id.as_str()).cloned().unwrap_or_default()).with_color(ink),
            Node { width: px(size * 0.66), height: px(size * 0.66), ..default() }));
}

/// Additional details are intentionally opt-in. The floating list has no Hot
/// component, so reading it cannot steal the light from the hovered fighter.
pub(super) fn inspect(c: &mut Commands, theme: &Theme, unit: &sim::Unit, defs: &[StatusDef],
    effects: &[(usize, u8, i32)], lit: Option<&str>, inset: f32) -> Entity {
    c.spawn((GlobalZIndex(1), Node { position_type: PositionType::Absolute, top: px(118),
        right: px(16.0 + inset),
        border_radius: BorderRadius::all(px(14)), flex_direction: FlexDirection::Column,
        row_gap: px(3), padding: UiRect::all(px(11)), ..default() }, BackgroundColor(DARK))).with_children(|p| {
        let shield = unit.status_shield() + unit.shield;
        let name = if shield > 0 { format!("{}  ·  护盾 {}", unit.kind.zh(), (shield + sim::HP - 1) / sim::HP) }
            else { unit.kind.zh().to_owned() };
        p.spawn(super::kit::bold(theme, name, 19.0, CREAM));
        if let Some(buff) = lit { p.spawn(super::kit::text(theme, buff, 17.0, super::kit::GOLD)); }
        // Two columns for stacked templates keep the tooltip clear of the bottom controls.
        let rows = if effects.len() > 11 { effects.len().div_ceil(2) } else { effects.len().max(1) };
        p.spawn(row(15.0)).with_children(|p| for column in effects.chunks(rows) {
            p.spawn(Node { flex_direction: FlexDirection::Column, row_gap: px(3), ..default() }).with_children(|p| {
                for &(i, stacks, seconds) in column {
                    let Some(def) = defs.get(i) else { continue };
                    p.spawn(row(7.0)).with_children(|p| {
                        icon(p, theme, def, 21.0);
                        let layers = if stacks > 1 { format!(" ×{stacks}") } else { String::new() };
                        p.spawn(super::kit::text(theme, format!("{}{layers}    {seconds} 秒", def.name), 17.0, CREAM));
                    });
                }
            });
        });
    }).id()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn hover_places_every_status_and_current_light_on_the_right_only() {
        let mut theme = Theme::default();
        install(&mut theme, &mut Assets::<Image>::default());
        let mut world = World::new();
        let cfg = sim::tactics::Config::factory();
        let unit = sim::Battle::spawn(&sim::Rules::default(), 2, &sim::Spawn::new(sim::Kind::Nut, 1, 1, 1));
        let list = (0..cfg.statuses.len()).map(|n| (n, 2, 5)).collect::<Vec<_>>();
        let panel = inspect(&mut world.commands(), &theme, &unit, &cfg.statuses, &list, Some("上路强光 · 攻速+50%  伤害+30%"), 0.0);
        world.flush();
        let node = world.get::<Node>(panel).unwrap();
        assert_eq!((node.left, node.right), (Val::Auto, px(16.0)));
        assert_eq!(world.query::<&ImageNode>().iter(&world).count(), 22);
        assert_eq!(world.query::<&super::super::hud::OverUnit>().iter(&world).count(), 0);
        assert!(world.query::<&Text>().iter(&world).any(|w| w.0.contains("攻速+50%")));
    }

    #[test]
    fn right_panel_uses_independent_template_glyphs() {
        let mut theme = Theme::default();
        let mut images = Assets::<Image>::default();
        install(&mut theme, &mut images);
        let config = sim::tactics::Config::factory();
        for def in &config.statuses { assert!(theme.runes.contains_key(def.id.as_str())); }
        for (i, glyph) in GLYPHS.iter().enumerate() { assert!(GLYPHS[..i].iter().all(|g| g.1 != glyph.1)); }
        let mut world = World::new();
        world.commands().spawn(Node::default()).with_children(|p| {
            for def in &config.statuses { icon(p, &theme, def, 21.0); }
        });
        world.flush();
        assert_eq!(world.query::<&ImageNode>().iter(&world).count(), config.statuses.len());
    }
}

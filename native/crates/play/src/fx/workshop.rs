//! Shared live combat + rehearsal art. No timers here: every mark follows simulation ticks,
//! including when scrubbing a paused rehearsal. The warning radius is never skin-tinted.
use super::*;
use sim::battle::FieldFx::*;
use stage::look::CELL;
use std::f32::consts::{PI, TAU};

fn tone(kind: Kind) -> LinearRgba {
    use Kind::*;
    let (r, g, b) = match kind {
        ChronoBloom => (0.96, 0.69, 0.16),
        SnareVine => (0.18, 0.84, 0.22),
        HiveTree => (1.0, 0.49, 0.035),
        MirrorOrchid => (0.17, 0.8, 1.0),
        VoidCap => (0.58, 0.22, 1.0),
        StitchDoc => (0.18, 0.95, 0.69),
        SwapMage => (0.96, 0.17, 0.33),
        PuppetMaster => (0.72, 0.23, 1.0),
        BlastEngineer => (1.0, 0.28, 0.03),
        DirgeBard => (0.26, 0.53, 1.0),
        _ => (0.8, 0.76, 0.7),
    };
    LinearRgba::rgb(r, g, b)
}
fn xyz(p: Vec2, h: f32) -> Vec3 {
    Vec3::new(p.x, h, p.y)
}
fn point(s: &mut Sparks, at: Vec3, size: f32, color: LinearRgba) {
    s.now.push(Spark {
        at,
        size,
        color,
        ball: true,
        ..default()
    });
}
fn stroke(s: &mut Sparks, a: Vec3, b: Vec3, size: f32, color: LinearRgba) {
    let d = b - a;
    if d.length_squared() < 0.0001 {
        return;
    }
    s.now.push(Spark {
        at: a.lerp(b, 0.5),
        speed: d,
        size,
        color,
        long: (d.length() / size).clamp(1.01, 42.0),
        solid: true,
        ..default()
    });
}
fn angle(a: f32) -> Vec2 {
    Vec2::new(a.cos(), a.sin())
}

pub fn projectile(f: &Fly, s: &mut Sparks) -> bool {
    let c = tone(f.kind);
    let a = f.at;
    let d = f.dir.normalize_or_zero();
    match f.kind {
        Kind::VoidCap => {
            point(s, a, 0.28, LinearRgba::rgb(0.13, 0.014, 0.28));
            for j in 0..3 {
                let v = angle(f.age * 12. + j as f32 * TAU / 3.);
                point(
                    s,
                    a + Vec3::new(v.x * 0.13, v.y * 0.13, v.y * 0.09),
                    0.085,
                    c,
                );
            }
        }
        Kind::StitchDoc => {
            stroke(s, a - d * 0.31, a, 0.036, LinearRgba::WHITE);
            point(s, a - d * 0.29, 0.1, c);
        }
        Kind::SwapMage => {
            let up = Vec3::new(0., (f.age * 20.).cos(), (f.age * 20.).sin()) * 0.11;
            for k in [-1., 1.] {
                stroke(s, a + up * k - d * 0.1, a + up * k + d * 0.1, 0.045, c);
            }
            point(s, a, 0.125, LinearRgba::WHITE);
        }
        Kind::MirrorOrchid | Kind::ChronoBloom => {
            stroke(s, a - d * 0.24, a + d * 0.13, 0.078, c);
            stroke(
                s,
                a - Vec3::Y * 0.09,
                a + Vec3::Y * 0.09,
                0.055,
                LinearRgba::WHITE,
            );
        }
        Kind::PuppetMaster => {
            point(s, a, 0.13, c);
            stroke(s, a - d * 0.38, a, 0.035, c);
        }
        _ => return false,
    }
    true
}

pub fn cast(a: &Act, s: &mut Sparks, d: &mut Decals) -> bool {
    let wait = matches!(a.moment, Moment::Windup | Moment::UltLast);
    let span = if wait { a.wait.max(0.09) } else { 0.38 };
    let t = a.age / span;
    if t >= 1.0 {
        return false;
    }
    let c = tone(a.kind);
    let center = if wait { a.from } else { a.to };
    let r = if wait {
        0.66 - 0.42 * t
    } else {
        0.28 + 0.82 * t
    };
    let steps = if matches!(
        a.moment,
        Moment::UltStart | Moment::UltStroke | Moment::UltLast
    ) {
        7
    } else {
        4
    };
    if !wait {
        d.light.ring(center, r, 0.08, c.with_alpha((1. - t) * 0.67));
    }
    for i in 0..steps {
        let p = center + angle(i as f32 * TAU / steps as f32 + t * PI) * r;
        let at = xyz(p, if wait { 0.18 + t * 0.8 } else { 0.1 + t * 0.49 });
        point(s, at, 0.095, c.with_alpha(if wait { 0.86 } else { 1. - t }));
    }
    true
}

pub fn fields(
    s: &crate::Session,
    sparks: &mut Sparks,
    d: &mut Decals,
    wardrobe: &stage::skins::Wardrobe,
) {
    let Some(b) = s.battle().filter(|b| !b.over) else {
        return;
    };
    let t = (b.tick as f32 + s.blend) / 30.;
    let danger = LinearRgba::rgb(1.0, 0.14, 0.06);
    // Leave the front of the shared draw buffers available to shots and status overlays.
    for m in b.marks().take(128) {
        if sparks.now.len() > 335 {
            break;
        }
        let Some(actor) = b.units.get(m.by as usize) else {
            continue;
        };
        let skin = wardrobe.fx(actor.kind.id(), actor.star);
        let col = skin.unwrap_or_else(|| tone(actor.kind));
        let at = crate::to_ground(m.pos);
        let aim = crate::to_ground(m.aim);
        let r = (m.radius as f32 * CELL / sim::CELL as f32).clamp(0.12, 7.0);
        let phase = t * 4.3 + f32::from(m.by);
        let left = m.left as f32;
        let halo = col.with_alpha(0.49);
        let light = col.with_alpha(0.29);
        match m.kind {
            Clock => {
                d.light.ring(at, r, 0.054, halo);
                for j in 0..12 {
                    let v = angle(j as f32 * TAU / 12.);
                    d.light.streak(at + v * (r * 0.86), at + v * r, 0.028, halo);
                }
                for speed in [0.27, 1.0] {
                    d.light
                        .streak(at, at + angle(-phase * speed) * r * 0.75, 0.05, col);
                }
            }
            Trap => {
                d.paint.ring(at, r, 0.049, halo);
                for i in 0..5 {
                    let v = angle(i as f32 * TAU / 5.);
                    stroke(
                        sparks,
                        xyz(at + v * r * 0.87, 0.05),
                        xyz(at + v * r * 0.57, 0.2 + phase.sin() * 0.03),
                        0.066,
                        col,
                    );
                }
            }
            Tether | Thread if m.target != u16::MAX => {
                let high = if m.kind == Thread { 1.16 } else { 0.32 };
                let p = xyz(at, high);
                let q = xyz(aim, high);
                let mut prev = p;
                for i in 1..=6 {
                    let f = i as f32 / 6.;
                    let next = p.lerp(q, f) + Vec3::Y * (phase + f * TAU).sin() * 0.11;
                    stroke(
                        sparks,
                        prev,
                        next,
                        if m.kind == Tether { 0.075 } else { 0.037 },
                        col,
                    );
                    prev = next;
                }
            }
            Bee | GuardBee | Queen => {
                let scale = match m.kind {
                    Queen => 1.65,
                    GuardBee => 1.2,
                    _ => 0.82,
                };
                let orbit = if m.kind == GuardBee {
                    angle(phase) * r
                } else {
                    Vec2::ZERO
                };
                let p = xyz(at + orbit, 0.81 * scale + 0.09 * (t * 18.).cos());
                point(sparks, p, 0.19 * scale, col);
                for k in [-1., 1.] {
                    let flap =
                        Vec3::new(k * 0.115, 0.12 + (t * 44.).cos() * 0.07, k * 0.07) * scale;
                    stroke(sparks, p, p + flap, 0.056 * scale, LinearRgba::WHITE);
                }
                if m.kind != Bee {
                    d.light.ring(at, r, 0.036, light);
                }
            }
            Mirror => {
                d.light.ring(at, r, 0.045, halo);
                for j in 0..3 {
                    let v = angle(phase * 0.35 + j as f32 * TAU / 3.);
                    let p = at + v * r;
                    let tip = v.perp() * 0.23;
                    let a = xyz(p, 0.14);
                    let z = xyz(p, 1.02);
                    for k in [-1., 1.] {
                        let q = xyz(p + tip * k, 0.63);
                        stroke(sparks, a, q, 0.047, col);
                        stroke(sparks, q, z, 0.047, col);
                    }
                }
            }
            Vortex => {
                d.paint
                    .disc(at, r * 0.33, LinearRgba::new(0.015, 0.006, 0.04, 0.72));
                for j in 0..3 {
                    let k = j as f32;
                    let f = (t * 1.5 + k / 3.).fract();
                    d.light.ring(at, r * (1. - 0.78 * f), 0.057, halo);
                    for n in 0..4 {
                        let v = angle(phase + k * 2.1 + n as f32 * 0.26);
                        point(sparks, xyz(at + v * r * (1. - f), 0.4 - 0.2 * f), 0.09, col);
                    }
                }
            }
            Remains => {
                d.paint.disc(at, 0.26, light);
                for k in [-1., 1.] {
                    stroke(
                        sparks,
                        xyz(at + Vec2::new(-0.14, k * 0.14), 0.08),
                        xyz(at + Vec2::new(0.14, -k * 0.14), 0.08),
                        0.054,
                        col,
                    );
                }
            }
            Stitch => {
                let p = if m.power > 0 && (m.target as usize) < b.units.len() {
                    s.unit_at(m.target as usize)
                } else {
                    at
                };
                for j in 0..5 {
                    let y = 0.37 + j as f32 * 0.18;
                    let v = angle(phase + j as f32 * 0.74);
                    let q = p + v * 0.35;
                    stroke(
                        sparks,
                        xyz(q - v.perp() * 0.095, y),
                        xyz(q + v.perp() * 0.095, y + 0.07),
                        0.056,
                        col,
                    );
                }
                d.light.ring(p, r, 0.048, light);
            }
            Portal => {
                d.light.line(at, aim, 0.043, 0.18, 0.72, halo, t);
                for p in [at, aim] {
                    d.light.ring(p, r, 0.07, col);
                    d.light.dial(p, r * 0.81, 0.08, (left / 30.).fract(), col);
                    for i in 0..6 {
                        let v = angle(i as f32 * TAU / 6. + phase);
                        point(sparks, xyz(p + v * r, 0.64 + 0.59 * v.x), 0.085, col);
                    }
                }
            }
            Bomb => {
                let blink = (left * 0.66).cos() * 0.24 + 0.48;
                let p = xyz(at, 0.2);
                point(sparks, p, 0.26, col);
                point(sparks, p + Vec3::Y * 0.15, 0.103, danger.with_alpha(blink));
                d.paint.ring(at, r, 0.046, danger.with_alpha(blink * 0.8));
                d.light.dial(at, 0.27, 0.05, (left / 45.).min(1.), danger);
            }
            Drone => {
                let p = xyz(at + angle(phase) * 0.57, 1.95);
                point(sparks, p, 0.27, col);
                for k in [-1., 1.] {
                    let hub = p + Vec3::X * k * 0.23;
                    let v = xyz(angle(t * 32.) * 0.2, 0.);
                    stroke(sparks, hub - v, hub + v, 0.057, col);
                }
                d.light.ring(at, r, 0.039, danger.with_alpha(0.44));
            }
            Beat | Stage => {
                let wave = 1. - (left / 14.).fract();
                if at.distance(aim) > 0.001 {
                    d.light
                        .sector(at, r, (aim - at).normalize_or_zero(), 0.79, light);
                } else {
                    d.light.ring(at, r * (0.3 + wave * 0.7), 0.062, halo);
                }
                if m.kind == Stage {
                    for n in 0..10 {
                        let v = angle(n as f32 * TAU / 10.);
                        let p = at + v * r;
                        stroke(
                            sparks,
                            xyz(p, 0.03),
                            xyz(p, 0.36 + 0.29 * (n as f32 * 2.4 + t * 12.).cos()),
                            0.08,
                            col,
                        );
                    }
                }
            }
            Burst => {
                let f = (1. - left / 12.).clamp(0.01, 1.);
                d.light.ring(at, r * f, 0.115, col.with_alpha(1. - f));
                d.light.spot(at, r * 0.77, light);
            }
            // Free projectiles are painted at the interpolated muzzle height by `projectile`.
            Thread | Tether | Orb | Card | Needle | Shard => {}
        }
    }
}

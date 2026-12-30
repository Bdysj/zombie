//! Status overlays are reconstructed at the interpolated body position. No
//! entity spawns, persistent timers or detached trails after expiry/death.
use super::{Spark, Sparks};
use bevy::prelude::*;
use sim::tactics::StatusDef;

#[derive(Clone, Copy)]
pub(super) struct Anchor {
    pub foot: Vec3,
    pub height: f32,
    pub time: f32,
    pub seed: usize,
    pub stride: Vec2,
}

impl Anchor {
    pub fn status(self, sparks: &mut Sparks, ids: &[usize], defs: &[StatusDef], budget: usize) {
        if ids.is_empty() { return; }
        // Preserve the leading status; rotate other layers without adding slots.
        for i in 0..budget {
            let index = if ids.len() <= budget { i % ids.len() } else if i == 0 { 0 }
                else { 1 + (i - 1 + (self.time * 1.6) as usize) % (ids.len() - 1) };
            let Some(def) = defs.get(ids[index]) else { continue };
            let Ok(value) = Srgba::hex(&def.color) else { continue };
            sparks.ambient(self.sample(&def.id, value.into(), i));
        }
    }

    fn sample(self, id: &str, color: LinearRgba, i: usize) -> Spark {
        let seed = self.seed as f32 * 0.371 + i as f32 * 0.382;
        let phase = |hz: f32| (self.time * hz + seed).fract();
        let height = self.height.clamp(0.7, 2.6);
        let width = (height * 0.31).clamp(0.34, 0.63);
        let edge = if i % 2 == 0 { -1.0 } else { 1.0 };
        let mut p = Spark { at: self.foot, size: 0.095, color, ..default() };
        let age = phase(1.15);
        let orbit = phase(0.64) * std::f32::consts::TAU;
        let (sin, cos) = orbit.sin_cos();
        let envelope = (4.0 * age * (1.0 - age)).sqrt();
        p.color.alpha = 0.25 + 0.72 * envelope;
        match id {
            "poison" => {
                // Long viscous streaks cling to the front and sides of the torso.
                p.at += Vec3::new(width * 0.78 * edge + 0.055 * sin, height * (0.88 - 0.78 * age), width * 0.79);
                p.speed = Vec3::new(0.16 * sin, -1.0, 0.0);
                p.size = 0.071; p.long = 2.7; p.solid = true;
            }
            "bleed" | "wound" => {
                // Parabolic droplets lag behind a running actor, not the camera.
                let fall = phase(1.72);
                let trail = self.stride.clamp_length_max(2.6) * (fall * 0.26);
                p.at += Vec3::new(edge * width * 0.58 - trail.x, 0.045 + height * 0.60 * (1.0 - fall * fall), width * 0.94 - trail.y);
                p.ball = true; p.size = 0.057 + 0.021 * fall;
            }
            "freeze" | "slow" => {
                p.at += Vec3::new(width * 1.15 * cos, height * (0.14 + 0.32 * age), width * sin);
                p.speed = Vec3::new(0.5 * cos, 1.0, 0.5 * sin);
                p.size = 0.07; p.long = 2.0; p.solid = true;
            }
            "burn" => {
                p.at += Vec3::new(width * (0.8 * edge + 0.24 * sin), height * (0.10 + 0.68 * age), width * 0.71);
                p.speed = Vec3::new(0.29 * sin, 1.0, 0.0); p.long = 2.3;
                p.size = 0.18 * (1.0 - age * 0.78);
            }
            "shock" | "stun" | "silence" | "taunt" => {
                p.at += Vec3::new(width * 1.1 * cos, height * 0.82 + 0.09 * sin, width * sin);
                p.speed = Vec3::new(-sin, 0.3 * edge, cos); p.long = 2.7;
            }
            "root" | "weak" | "vulnerable" | "shred" => {
                p.at += Vec3::new(width * 0.94 * cos, 0.1 + (1.0 - age) * 0.33, width * sin);
                p.ball = true; p.size = 0.065;
            }
            "shield" | "guard" | "unstoppable" => {
                p.at += Vec3::new(width * 1.15 * cos, height * 0.46, width * sin);
                p.speed = Vec3::new(-sin, 0.0, cos); p.long = 2.9;
            }
            _ => {
                // Restoration and positive effects drift upwards, never above the head.
                p.at += Vec3::new(width * cos, 0.08 + height * 0.8 * age, width * sin);
                p.speed = Vec3::Y; p.long = 1.8; p.size = 0.13;
            }
        }
        p
    }
}

pub(super) fn victory_frame(frames: f32, left: i32, total: i32, blend: f32) -> f32 {
    // Reach and hold the actual last pose before the final settlement tick,
    // even if the source animation is longer than the two-second ceremony.
    let elapsed = (total - left) as f32 + blend;
    frames * (elapsed / (total - 3).max(1) as f32).clamp(0.0, 1.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use stage::actor::Playback;

    const ANCHOR: Anchor = Anchor {
        foot: Vec3::ZERO, height: 2.0, time: 0.10, seed: 0, stride: Vec2::ZERO,
    };

    #[test]
    fn poison_runs_down_bleed_trails_and_boons_rise() {
        let pigment = LinearRgba::rgb(0.50, 0.13, 0.91);
        let later = Anchor { time: 0.4, ..ANCHOR };
        let first = ANCHOR.sample("poison", pigment, 0);
        let last = later.sample("poison", pigment, 0);
        assert!(last.at.y < first.at.y && last.long > 2.0 && last.solid);
        assert_eq!(last.color.to_f32_array_no_alpha(), pigment.to_f32_array_no_alpha());
        let trail = Anchor { stride: Vec2::new(1.6, 0.0), ..later }.sample("bleed", pigment, 0);
        let still = later.sample("bleed", pigment, 0);
        assert!(trail.ball && trail.at.x < still.at.x && trail.at.y < ANCHOR.sample("bleed", pigment, 0).at.y);
        let ice = ANCHOR.sample("freeze", pigment, 0);
        assert!(ice.solid && ice.speed.y > 0.0 && ice.at.y < first.at.y);
        assert!(later.sample("attack", pigment, 0).at.y > ANCHOR.sample("attack", pigment, 0).at.y);
    }

    #[test]
    fn full_victory_pose_precedes_transition_at_any_clip_length() {
        for frames in [24.0, 48.0, 60.0, 90.0, 112.0] {
            let mut playback = Playback::default();
            playback.paused = true;
            playback.done = true;
            for left in (1..=60).rev() {
                let frame = victory_frame(frames, left, 60, 0.0);
                assert!(frame >= playback.frame());
                playback.celebrate(frame);
                assert_eq!(playback.clip(), "victory");
                assert!(!playback.paused && !playback.done);
                if left <= 3 { assert_eq!(playback.frame(), frames); }
            }
        }
    }
}

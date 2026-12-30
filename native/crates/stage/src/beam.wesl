// Tower light seen in the air: a cone from the crystal to the lit circle. Shape comes from the stage buffer.
import bevy_pbr::render::mesh_view_bindings::{view, globals};
struct Stage { moon: vec4<f32>, moon_color: vec4<f32>, fill: vec4<f32>, fill_color: vec4<f32>, sky: vec4<f32>, earth: vec4<f32>, tower_a: vec4<f32>, tower_a_color: vec4<f32>, tower_b: vec4<f32>, tower_b_color: vec4<f32>, opts: vec4<f32>, spare: vec4<f32>, lamps: array<vec4<f32>, 4>, lamp_colors: array<vec4<f32>, 4> }
@group(3) @binding(0) var<storage, read> stage: Stage;
@group(3) @binding(1) var<uniform> apex: vec4<f32>;
struct Out { @builtin(position) pos: vec4<f32>, @location(0) up: f32, @location(1) n: vec3<f32>, @location(2) w: vec3<f32> }
// apex.w: 0 and 1 the main lights, 2 to 5 the side lamps, two for each side
fn beam() -> vec4<f32> { let i = u32(apex.w + 0.5); if (i == 0u) { return stage.tower_a; } if (i == 1u) { return stage.tower_b; } return stage.lamps[i - 2u]; }
@vertex fn vertex(@location(0) p: vec3<f32>) -> Out {
    let t = beam(); let thin = select(0.10, 0.05, apex.w > 1.5);
    let rim = vec3<f32>(t.x + p.x * t.z, 0.02, t.y + p.z * t.z); let w = mix(rim, apex.xyz + vec3<f32>(p.x, 0.0, p.z) * thin, p.y);
    var o: Out; o.up = p.y; o.w = w; o.n = vec3<f32>(p.x, 0.0, p.z); o.pos = view.clip_from_world * vec4<f32>(w, 1.0);
    if (t.w <= 0.0 || stage.opts.x == 1.0) { o.pos = vec4<f32>(0.0, 0.0, 2.0, 1.0); } return o;
}
@fragment fn fragment(o: Out) -> @location(0) vec4<f32> {
    let t = beam(); let i = u32(apex.w + 0.5); var c = stage.tower_a_color.rgb; if (i == 1u) { c = stage.tower_b_color.rgb; } if (i > 1u) { c = stage.lamp_colors[i - 2u].rgb * 0.8; }
    let v = normalize(view.world_position.xyz - o.w); let n = normalize(cross(dpdx(o.w), dpdy(o.w))); let facing = abs(dot(n, v)); let soft = smoothstep(0.02, 0.55, facing);
    let dust = 0.82 + 0.18 * sin(o.w.x * 7.0 + o.w.y * 9.0 - globals.time * 0.9) * sin(o.w.z * 6.0 - o.w.y * 4.0 + globals.time * 0.6);
    let a = soft * mix(0.045, 0.15, o.up) * t.w * dust; return vec4<f32>(c * a, 0.0);
}

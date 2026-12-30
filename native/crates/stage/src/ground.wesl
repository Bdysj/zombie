import bevy_pbr::render::forward_io::VertexOutput;
import bevy_pbr::render::shadows::world_to_directional_light_local;
import bevy_pbr::render::shadow_sampling::sample_shadow_map_hardware;
struct Unit { glow: f32, flash: f32, gray: f32, full: f32, tint: vec4<f32>, aura: vec4<f32>, crack: vec4<f32>, body: vec4<f32>, trim: vec4<f32>, gear: vec4<f32>, energy: vec4<f32>, surface: vec4<f32> }
struct Stage {
    moon: vec4<f32>, moon_color: vec4<f32>, fill: vec4<f32>, fill_color: vec4<f32>,
    sky: vec4<f32>, earth: vec4<f32>,
    tower_a: vec4<f32>, tower_a_color: vec4<f32>, tower_b: vec4<f32>, tower_b_color: vec4<f32>,
    opts: vec4<f32>, spare: vec4<f32>,
    lamps: array<vec4<f32>, 4>, lamp_colors: array<vec4<f32>, 4>,
    units: array<Unit>,
}
@group(3) @binding(0) var<storage, read> stage: Stage;
fn hash(p: vec2<f32>) -> f32 { let q = vec2<u32>(vec2<i32>(floor(p)) + vec2<i32>(4096)); var h = q.x * 374761393u + q.y * 668265263u; h = (h ^ (h >> 13u)) * 1274126177u; return f32((h ^ (h >> 16u)) & 0xffffu) / 65535.0; }
fn pool(p: vec3<f32>, t: vec4<f32>) -> f32 { return (1.0 - smoothstep(t.z * 0.94, t.z * 1.06, distance(p.xz, t.xy))) * t.w; }
@fragment
fn fragment(in: VertexOutput) -> @location(0) vec4<f32> {
    if (stage.opts.x == 1.0) { return vec4<f32>(0.86, 0.86, 0.86, 1.0); }
    let p = in.world_position; let up = vec3<f32>(0.0, 1.0, 0.0);
    // four taps half a texel apart are soft enough on the ground and far cheaper than the standard filter
    let l = world_to_directional_light_local(0u, 0u, vec4<f32>(p.xyz + up * 0.02, 1.0)); var sh = 1.0;
    if (l.w > 0.0) { let o = 0.75 / 2048.0; sh = 0.25 * (sample_shadow_map_hardware(l.xy + vec2<f32>(o, o), l.z, 0) + sample_shadow_map_hardware(l.xy + vec2<f32>(-o, o), l.z, 0) + sample_shadow_map_hardware(l.xy + vec2<f32>(o, -o), l.z, 0) + sample_shadow_map_hardware(l.xy + vec2<f32>(-o, -o), l.z, 0)); }
    // board: 10 x 5 cells of 1.3 m, centred on the origin
    let cell = p.xz / 1.3 + vec2<f32>(0.0, 0.5); let e = abs(fract(cell) - 0.5);
    let w = fwidth(cell.x) + 0.012; let on = step(abs(p.x), 6.5) * step(abs(p.z), 4.55);
    let seam = smoothstep(0.5 - w * 1.6, 0.5 - w * 0.4, max(e.x, e.y)) * on;
    let q = p.xz; let tone = 0.42 + 0.16 * sin(q.x * 1.7 + sin(q.y * 1.3) * 1.4) * sin(q.y * 1.9 - q.x * 0.6) + hash(floor(cell)) * 0.18 * on;
    var paint = mix(vec3<f32>(0.060, 0.070, 0.040), vec3<f32>(0.058, 0.058, 0.082), smoothstep(-0.12, 0.12, p.x));
    paint = paint * (0.36 + 0.34 * tone) * mix(0.45, 1.0, on) * (1.0 - 0.45 * seam);
    let tower = stage.tower_a_color.rgb * pool(p.xyz, stage.tower_a) + stage.tower_b_color.rgb * pool(p.xyz, stage.tower_b);
    let lamps = stage.lamp_colors[0].rgb * pool(p.xyz, stage.lamps[0]) + stage.lamp_colors[1].rgb * pool(p.xyz, stage.lamps[1]) + stage.lamp_colors[2].rgb * pool(p.xyz, stage.lamps[2]) + stage.lamp_colors[3].rgb * pool(p.xyz, stage.lamps[3]);
    let far = smoothstep(4.0, 16.0, length(p.xz * vec2<f32>(0.7, 1.0)));
    var c = paint * (stage.sky.rgb + stage.moon_color.rgb * max(stage.moon.y, 0.0) * mix(0.18, 1.0, sh) + stage.fill_color.rgb * 0.5 + tower * 2.6 + lamps * 1.1);
    c = mix(c, vec3<f32>(0.012, 0.015, 0.026), far);
    if (stage.opts.x == 2.0) { c = vec3<f32>(dot(c, vec3<f32>(0.2126, 0.7152, 0.0722))); }
    return vec4<f32>(c, 1.0);
}

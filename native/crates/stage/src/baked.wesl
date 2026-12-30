// Ground and garden: light, still shadows and joints are already painted into the picture. Only what moves is added.
import bevy_pbr::render::forward_io::VertexOutput;
@if(MOVING_SHADOWS) import bevy_pbr::render::shadows::world_to_directional_light_local;
@if(MOVING_SHADOWS) import bevy_pbr::render::shadow_sampling::sample_shadow_map_hardware;
struct Stage { moon: vec4<f32>, moon_color: vec4<f32>, fill: vec4<f32>, fill_color: vec4<f32>, sky: vec4<f32>, earth: vec4<f32>, tower_a: vec4<f32>, tower_a_color: vec4<f32>, tower_b: vec4<f32>, tower_b_color: vec4<f32>, opts: vec4<f32>, spare: vec4<f32>, lamps: array<vec4<f32>, 4>, lamp_colors: array<vec4<f32>, 4> }
@group(3) @binding(0) var base_t: texture_2d<f32>;
@group(3) @binding(1) var samp: sampler;
@group(3) @binding(2) var<storage, read> stage: Stage;
fn pool(p: vec3<f32>, t: vec4<f32>) -> f32 { return (1.0 - smoothstep(t.z * 0.94, t.z * 1.06, distance(p.xz, t.xy))) * t.w; }
@fragment fn fragment(in: VertexOutput) -> @location(0) vec4<f32> {
    if (stage.opts.x == 1.0) { return vec4<f32>(0.86, 0.86, 0.86, 1.0); }
    let p = in.world_position.xyz; let paint = textureSample(base_t, samp, in.uv).rgb; var sh = 1.0;
    @if(MOVING_SHADOWS) { let l = world_to_directional_light_local(0u, 0u, vec4<f32>(p + vec3<f32>(0.0, 0.02, 0.0), 1.0)); if (l.w > 0.0) { let o = 0.75 / 2048.0; sh = 0.25 * (sample_shadow_map_hardware(l.xy + vec2<f32>(o, o), l.z, 0) + sample_shadow_map_hardware(l.xy + vec2<f32>(-o, o), l.z, 0) + sample_shadow_map_hardware(l.xy + vec2<f32>(o, -o), l.z, 0) + sample_shadow_map_hardware(l.xy + vec2<f32>(-o, -o), l.z, 0)); } }
    let tower = stage.tower_a_color.rgb * pool(p, stage.tower_a) + stage.tower_b_color.rgb * pool(p, stage.tower_b);
    let lamps = stage.lamp_colors[0].rgb * pool(p, stage.lamps[0]) + stage.lamp_colors[1].rgb * pool(p, stage.lamps[1]) + stage.lamp_colors[2].rgb * pool(p, stage.lamps[2]) + stage.lamp_colors[3].rgb * pool(p, stage.lamps[3]);
    var c = paint * (stage.sky.rgb + stage.moon_color.rgb * max(stage.moon.y, 0.0) * mix(0.18, 1.0, sh) + stage.fill_color.rgb * 0.5 + tower * 1.7 + lamps * 0.75);
    if (stage.opts.x == 2.0) { c = vec3<f32>(dot(c, vec3<f32>(0.2126, 0.7152, 0.0722))); }
    return vec4<f32>(c, 1.0);
}

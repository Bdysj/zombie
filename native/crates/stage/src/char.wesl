// Hand-painted look: painted colour first, then moon, warm fill, rim and tower light. No full PBR on purpose:
// on the UHD 770 the standard material alone costs about 10 ms per frame.
import bevy_pbr::render::forward_io::VertexOutput;
import bevy_pbr::render::mesh_functions::get_tag;
import bevy_pbr::render::mesh_view_bindings::view;
import bevy_pbr::render::shadows::fetch_directional_shadow;

struct Unit { glow: f32, flash: f32, gray: f32, full: f32, tint: vec4<f32>, aura: vec4<f32>, crack: vec4<f32>, body: vec4<f32>, trim: vec4<f32>, gear: vec4<f32>, energy: vec4<f32>, surface: vec4<f32> }
struct Stage {
    moon: vec4<f32>, moon_color: vec4<f32>, fill: vec4<f32>, fill_color: vec4<f32>,
    sky: vec4<f32>, earth: vec4<f32>,
    tower_a: vec4<f32>, tower_a_color: vec4<f32>, tower_b: vec4<f32>, tower_b_color: vec4<f32>,
    opts: vec4<f32>, spare: vec4<f32>,
    lamps: array<vec4<f32>, 4>, lamp_colors: array<vec4<f32>, 4>,
    units: array<Unit>,
}
@group(3) @binding(0) var base_t: texture_2d<f32>;
@group(3) @binding(1) var samp: sampler;
@group(3) @binding(2) var normal_t: texture_2d<f32>;
@group(3) @binding(3) var orm_t: texture_2d<f32>;
@group(3) @binding(4) var glow_t: texture_2d<f32>;
@group(3) @binding(5) var<storage, read> stage: Stage;

fn shadow(p: vec4<f32>, n: vec3<f32>, frag: vec2<f32>) -> f32 {
    let z = dot(vec4<f32>(view.view_from_world[0].z, view.view_from_world[1].z, view.view_from_world[2].z, view.view_from_world[3].z), p);
    return fetch_directional_shadow(0u, p, n, z, frag);
}
fn pool(p: vec3<f32>, t: vec4<f32>) -> f32 { return (1.0 - smoothstep(t.z * 0.94, t.z * 1.06, distance(p.xz, t.xy))) * t.w; }
// Keeps strong light from bleaching the paint: linear below the knee, then a soft shoulder.
// The brightest channel is held back and the others with it, so a red cap stays red and does not turn pink.
fn shoulder(c: vec3<f32>) -> vec3<f32> { let k = 0.72; let m = max(c.r, max(c.g, c.b)); if (m <= k) { return c; } let over = m - k; let to = k + (1.0 - k) * over / (over + (1.0 - k)); return mix(c * to / m, vec3<f32>(to), 0.12 * (to - k) / (1.0 - k)); }

fn dice(c: vec2<f32>) -> vec2<f32> { let q = vec2<f32>(dot(c, vec2<f32>(127.1, 311.7)), dot(c, vec2<f32>(269.5, 183.3))); return fract(sin(q) * 43758.5453); }
// Cracks in the skin itself: borders of irregular plates laid out on the texture, so they bend and turn with every limb.
// x: distance to the closest border in plates, y: 0 to 1, how late this border breaks open.
fn plates(q: vec2<f32>) -> vec2<f32> {
    let cell = floor(q); let f = fract(q); var best = 9.0; var near = vec2<f32>(0.0); var id = cell;
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let o = vec2<f32>(f32(x), f32(y)); let r = o + dice(cell + o) * 0.8 + 0.1 - f; let d = dot(r, r); if (d < best) { best = d; near = r; id = cell + o; } } }
    var edge = 9.0; var late = 0.0;
    for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) { let o = vec2<f32>(f32(x), f32(y)); let r = o + dice(cell + o) * 0.8 + 0.1 - f; let way = r - near; if (dot(way, way) > 0.0001) { let d = dot(0.5 * (near + r), normalize(way)); if (d < edge) { edge = d; late = fract(dice(cell + o).x + dice(id).x); } } } }
    return vec2<f32>(edge, late);
}

@fragment
fn fragment(in: VertexOutput, @builtin(front_facing) front: bool) -> @location(0) vec4<f32> {
    let u = stage.units[get_tag(in.instance_index)];
    if (stage.opts.x == 1.0) { return vec4<f32>(0.0, 0.0, 0.0, 1.0); }
    var paint = textureSample(base_t, samp, in.uv).rgb;
    let tn = textureSample(normal_t, samp, in.uv).xyz * 2.0 - 1.0;
    let orm = textureSample(orm_t, samp, in.uv).rgb;
    var lines = textureSample(glow_t, samp, in.uv).rgb;
    var n0 = normalize(in.world_normal); if (!front) { n0 = -n0; }
    let t = in.world_tangent.xyz; let b = cross(n0, t) * in.world_tangent.w;
    let n = normalize(t * tn.x + b * tn.y + n0 * tn.z);
    let p = in.world_position.xyz; let v = normalize(view.world_position.xyz - p);
    let sh = shadow(in.world_position, n0, in.position.xy);
    let ao = orm.r; var rough = orm.g; var metal = orm.b;
    // COLOR_0 is authored at cook time. Black is protected (eyes, teeth, highlights).
    // Hue is replaced before lighting; occlusion, highlights and normal maps stay intact.
    @if(VERTEX_COLORS) {
        if (u.surface.w > 0.0) {
            let mask = in.color;
            let zone = u.body * mask.r + u.trim * mask.g + u.gear * mask.b + u.energy * mask.a;
            let gain = u.surface.w;
            let value = dot(paint, vec3<f32>(0.30, 0.52, 0.18));
            let shaded = 0.075 + 0.50 * sqrt(value) + value * 0.60;
            paint = paint * (1.0 - zone.w) + zone.rgb * shaded * gain;
            if (mask.r + mask.g + mask.b + mask.a > 0.5) {
                if (u.surface.x >= 0.0) { metal = u.surface.x; }
                if (u.surface.y >= 0.0) { rough = u.surface.y; }
                let power = max(lines.r, max(lines.g, lines.b));
                lines = mix(lines, u.energy.rgb * power, u.energy.a) * (u.surface.z * gain);
            }
        }
    }
    // wrapped light: soft terminator, never dead black
    let m = clamp(dot(n, stage.moon.xyz) * 0.72 + 0.28, 0.0, 1.0) * mix(0.30, 1.0, sh);
    let f = clamp(dot(n, stage.fill.xyz) * 0.6 + 0.4, 0.0, 1.0);
    let amb = mix(stage.earth.rgb, stage.sky.rgb, n.y * 0.5 + 0.5) * ao;
    let tower = stage.tower_a_color.rgb * pool(p, stage.tower_a) + stage.tower_b_color.rgb * pool(p, stage.tower_b);
    let lamps = stage.lamp_colors[0].rgb * pool(p, stage.lamps[0]) + stage.lamp_colors[1].rgb * pool(p, stage.lamps[1]) + stage.lamp_colors[2].rgb * pool(p, stage.lamps[2]) + stage.lamp_colors[3].rgb * pool(p, stage.lamps[3]);
    let from_above = clamp(n.y * 0.5 + 0.45, 0.0, 1.0) * 0.62;
    // exposure: light paint must stay below the shoulder, or grooves and shell end up equally bright
    var light = (amb + stage.moon_color.rgb * m + stage.fill_color.rgb * f * mix(0.6, 1.0, ao)) * 0.70 + (tower + lamps * 0.5) * from_above;
    let g = 1.0 - rough; let h = normalize(stage.moon.xyz + v);
    let spec = pow(max(dot(n, h), 0.0), 6.0 + 120.0 * g * g) * (0.05 + 0.75 * g * g) * sh;
    let hf = normalize(stage.fill.xyz + v);
    let spec_f = pow(max(dot(n, hf), 0.0), 6.0 + 60.0 * g * g) * (0.02 + 0.35 * g * g);
    let shine = mix(vec3<f32>(1.0), paint * 2.2, metal);
    let rim = pow(1.0 - max(dot(n, v), 0.0), 3.5) * ao * (0.35 + 0.65 * clamp(dot(n, stage.moon.xyz) + 0.6, 0.0, 1.0));
    var c = paint * light * mix(1.0, 0.75, metal);
    c += (stage.moon_color.rgb * spec + stage.fill_color.rgb * spec_f + tower * spec * 0.6) * shine;
    c += rim * (stage.moon_color.rgb * 0.34 + tower * 0.35);
    c = shoulder(c);
    c += lines * u.glow;
    c = mix(c, vec3<f32>(dot(c, vec3<f32>(0.2126, 0.7152, 0.0722))), u.gray);
    // Light from inside: it seeps through the paint and out of the grooves and gathers softly towards the edge. Added to what
    // is still dark only, so face and colours stay. A candidate is filled from the feet up to `aura.w`, in metres.
    if (u.full > 0.0) {
        let turned = 1.0 - max(dot(normalize(mix(n0, n, 0.35)), v), 0.0); let breath = 0.86 + 0.14 * sin(stage.opts.y * 1.9 + in.world_position.y * 0.8);
        let wave = 0.035 * sin(p.x * 7.0 + stage.opts.y * 2.0) * sin(p.z * 6.0 - stage.opts.y * 1.4); let above = p.y - u.aura.w + wave;
        let filled = 1.0 - smoothstep(-0.10, 0.05, above); let brim = exp(-above * above * 160.0) * step(u.full, 0.999);
        let seep = paint * 0.38 + vec3<f32>(0.05 + 0.25 * (1.0 - ao)); let soft = pow(turned, 2.0) * 0.75;
        let lit = u.aura.rgb * (((seep + vec3<f32>(soft)) * filled) * breath + vec3<f32>(brim * 0.8));
        c = c * mix(0.72, 1.0, max(filled, step(0.999, u.full)));
        c += lit * (vec3<f32>(1.0) - clamp(c, vec3<f32>(0.0), vec3<f32>(0.92)));
    }
    // cold or stunned: a lit edge and patches of frost on top; the paint below stays itself
    if (u.tint.a > 0.0) { let edge = pow(1.0 - max(dot(n, v), 0.0), 2.2); let rime = smoothstep(0.35, 0.9, sin(p.x * 23.0 + p.y * 9.0) * sin(p.z * 21.0 - p.y * 13.0) * 0.5 + 0.5) * smoothstep(0.1, 0.9, n0.y); c = c * mix(vec3<f32>(1.0), vec3<f32>(0.78) + u.tint.rgb * 0.24, u.tint.a) + u.tint.rgb * u.tint.a * (edge * 0.55 + rime * 0.30); }
    // Burnt through by the enemy's light: more borders break open the longer it lasts, dark at the rim, glowing inside.
    let grain = fwidth(in.uv.x) + fwidth(in.uv.y);
    if (u.crack.a > 0.0) {
        let k = u.crack.a; let bent = in.uv + 0.006 * vec2<f32>(sin(in.uv.y * 90.0), sin(in.uv.x * 90.0)); let s = plates(bent * 11.0);
        let open = smoothstep(s.y * 0.85, s.y * 0.85 + 0.15, k); let wide = (0.035 + 0.05 * k) * open; let soft = clamp(grain * 11.0, 0.01, 0.12);
        let core = (1.0 - smoothstep(wide - soft * 0.5, wide + soft * 0.5, s.x)) * open; let rim_dark = (1.0 - smoothstep(wide, wide + 0.10 + soft, s.x)) * open; let halo = exp(-s.x * 9.0) * open * k;
        c = c * (1.0 - 0.75 * rim_dark); c = mix(c, u.crack.rgb, core) + u.crack.rgb * halo * 0.30;
    }
    c = c + vec3<f32>(1.0, 0.96, 0.86) * u.flash;
    if (stage.opts.x == 2.0) { c = vec3<f32>(dot(c, vec3<f32>(0.2126, 0.7152, 0.0722))); }
    return vec4<f32>(c, 1.0);
}

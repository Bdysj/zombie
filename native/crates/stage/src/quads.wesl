// Ground decals and sparks: one static mesh of many quads, placed in the vertex shader from a storage buffer.
import bevy_pbr::render::mesh_view_bindings::view;
struct Quad { at: vec4<f32>, size: vec4<f32>, color: vec4<f32>, extra: vec4<f32> }
@group(3) @binding(0) var<storage, read> quads: array<Quad>;
struct Out { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32>, @location(1) @interpolate(flat) i: u32, @location(2) half: vec2<f32> }
// kinds: 0 off, 1 disc, 2 ring, 3 cell, 4 line, 5 arc through the air, 6 arrow head, 7 sector, 8 soft spot, 20 spark
@vertex
fn vertex(@location(0) p: vec3<f32>) -> Out {
    var o: Out; let i = u32(p.z); let q = quads[i]; let kind = u32(q.at.w); o.i = i; o.uv = p.xy; o.half = q.size.xy;
    if (kind == 0u) { o.pos = vec4<f32>(0.0, 0.0, 2.0, 1.0); return o; }
    var w: vec3<f32>;
    if (kind >= 20u) {
        let right = view.world_from_view[0].xyz; let up = view.world_from_view[1].xyz; let dir = q.extra.xyz; let fast = length(dir);
        var a = right; var b = up;
        if (fast > 0.01) { let fwd = view.world_from_view[2].xyz; let d = dir / fast; b = normalize(d - fwd * dot(d, fwd) * 0.9); a = normalize(cross(b, fwd)); }
        w = q.at.xyz + a * p.x * q.size.x + b * p.y * q.size.y;
    } else {
        // at = x, height, z, kind; size = half length, half width, turn, arc height
        let c = cos(q.size.z); let s = sin(q.size.z); let l = vec2<f32>(p.x * q.size.x, p.y * q.size.y);
        w = vec3<f32>(q.at.x + l.x * c - l.y * s, q.at.y, q.at.z + l.x * s + l.y * c);
        if (kind == 5u) { w.y += q.size.w * (1.0 - p.x * p.x); }
    }
    o.pos = view.clip_from_world * vec4<f32>(w, 1.0); return o;
}
fn edge(d: f32) -> f32 { let w = max(fwidth(d), 1e-4); return 1.0 - smoothstep(-w, w, d); }
@fragment
fn fragment(o: Out) -> @location(0) vec4<f32> {
    let q = quads[o.i]; let kind = u32(q.at.w); let m = o.uv * o.half; let r = length(m); var a = 0.0;
    switch (kind) {
        case 1u: { a = edge(r - o.half.x); }
        case 2u: { a = edge(abs(r - o.half.x + q.extra.x) - q.extra.x); }
        case 3u: { let b = abs(m) - o.half + q.extra.x; let d = length(max(b, vec2<f32>(0.0))) + min(max(b.x, b.y), 0.0) - q.extra.x; a = max(edge(d) * q.extra.y, edge(abs(d + q.extra.z) - q.extra.z)); }
        case 4u, 5u: { let along = (o.uv.x * 0.5 + 0.5) * o.half.x * 2.0; a = edge(abs(m.y) - o.half.y * 0.7); if (q.extra.x > 0.0) { let d = abs(fract((along - q.extra.y) / q.extra.x) - 0.5) * q.extra.x; a *= edge(d - q.extra.x * 0.28); } a *= smoothstep(0.0, 0.12, along); if (q.extra.z > 0.0) { a *= pow(1.0 - abs(o.uv.y), 0.8) * smoothstep(1.0, 0.2, o.uv.x * 0.5 + 0.5); } }
        case 6u: { a = edge(abs(m.y) - (o.half.x - m.x) * 0.5 * o.half.y / o.half.x) * edge(-m.x - o.half.x * 0.9); }
        case 7u: { let ang = abs(atan2(m.y, m.x)); a = edge(r - o.half.x) * edge((ang - q.extra.x) * r) * mix(0.35, 1.0, smoothstep(o.half.x * 0.6, o.half.x, r)); }
        case 9u: { let turn = fract(atan2(m.x, -m.y) / 6.2831853 + 1.0); a = edge(abs(r - o.half.x + q.extra.x) - q.extra.x) * edge((turn - q.extra.y) * 6.2831853 * r) * step(0.0001, q.extra.y); }
        case 8u: { let d = length(o.uv); a = pow(max(1.0 - d, 0.0), 1.4); }
        case 22u: { let d = length(o.uv); let e = edge(d - 0.96); let z = sqrt(max(1.0 - d * d, 0.0)); let l = dot(vec3<f32>(o.uv, z), vec3<f32>(-0.36, 0.72, 0.6)); let shade = 0.42 + 0.62 * clamp(l, 0.0, 1.0); let glint = pow(clamp(l, 0.0, 1.0), 22.0) * 0.8; let c = q.color.rgb * shade + vec3<f32>(glint); return vec4<f32>(c * e, e) * q.color.a; }
        case 20u: { let d = length(o.uv); a = pow(max(1.0 - d, 0.0), 1.6 - q.extra.w); }
        default: {}
    }
    a = clamp(a, 0.0, 1.0) * q.color.a;
    // additive when extra blend flag is set by the material; premultiplied output works for both
    // sparks only add light, unless they are solid bits such as earth or wood
    if (kind == 20u) { return vec4<f32>(q.color.rgb * a, select(0.0, a, q.extra.w > 0.0)); }
    return vec4<f32>(q.color.rgb * a, a);
}

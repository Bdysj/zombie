import {
  T,
  mat,
  glowMat,
  glassMat,
  metalMat,
  geometries,
  part,
  group,
  buildEyes,
  buildLeafRing,
  buildStem,
  applyCommonPlantMotion,
  registerCharacterModels,
} from './models3d-shared.js';

const TAU = Math.PI * 2;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth01 = (v) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

// Cached custom sculpted 3D geometries for ranged, shooter & lobber plants
const CUSTOM_GEOS = (() => {
  // 1. Flared Peashooter trumpet snout (axis +Y from y=0 throat to y=1 lip; rotate X +PI/2 for +Z)
  const snoutPts = [
    new T.Vector2(0.46, 0.0),
    new T.Vector2(0.44, 0.22),
    new T.Vector2(0.49, 0.52),
    new T.Vector2(0.64, 0.78),
    new T.Vector2(0.86, 0.93),
    new T.Vector2(0.92, 0.98),
    new T.Vector2(0.76, 1.0),
    new T.Vector2(0.56, 0.92),
  ];
  const trumpetSnout = new T.LatheGeometry(snoutPts, 18);

  // 2. Stout mushroom / gloom nozzle pipe (axis +Y from y=0 base to y=1 flared rim)
  const nozzlePts = [
    new T.Vector2(0.52, 0.0),
    new T.Vector2(0.5, 0.45),
    new T.Vector2(0.68, 0.78),
    new T.Vector2(0.95, 0.94),
    new T.Vector2(0.88, 1.0),
    new T.Vector2(0.58, 0.9),
  ];
  const pipeNozzle = new T.LatheGeometry(nozzlePts, 14);

  // 3. Droopy wizard-bell mushroom cap for Scaredy-shroom
  const droopyCapPts = [
    new T.Vector2(0.001, 1.0),
    new T.Vector2(0.14, 0.92),
    new T.Vector2(0.32, 0.74),
    new T.Vector2(0.56, 0.48),
    new T.Vector2(0.86, 0.22),
    new T.Vector2(1.02, 0.06),
    new T.Vector2(0.96, 0.0),
    new T.Vector2(0.68, 0.05),
  ];
  const droopyCap = new T.LatheGeometry(droopyCapPts, 20);

  // 4. Plump 3D 5-pointed Starfruit extruded body
  const starShape = new T.Shape();
  const outerR = 0.31;
  const innerR = 0.148;
  for (let i = 0; i < 10; i += 1) {
    const angle = Math.PI * 0.5 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) starShape.moveTo(x, y);
    else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const starfruitBody = new T.ExtrudeGeometry(starShape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.078,
    bevelSize: 0.058,
    bevelSegments: 5,
    curveSegments: 10,
  });
  starfruitBody.center();

  // 5. Notched 3D Lily-pad base for Cattail (extruded in XY then rotated flat to XZ)
  const padShape = new T.Shape();
  const padR = 0.41;
  const notchHalf = 0.24;
  const segs = 28;
  padShape.moveTo(0.05, 0);
  for (let i = 0; i <= segs; i += 1) {
    // Notch faces back-right so front cat face is unobstructed
    const a = -Math.PI * 0.75 + notchHalf + (i / segs) * (TAU - notchHalf * 2);
    padShape.lineTo(Math.cos(a) * padR, Math.sin(a) * padR);
  }
  padShape.closePath();
  const lilyPad = new T.ExtrudeGeometry(padShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  lilyPad.center();
  lilyPad.rotateX(Math.PI * 0.5);

  // 6. Curved overhead spring-leaf catapult stalk
  const pultCurve = new T.CatmullRomCurve3([
    new T.Vector3(0, 0, 0),
    new T.Vector3(0, 0.16, -0.14),
    new T.Vector3(0, 0.34, -0.12),
    new T.Vector3(0, 0.44, 0.04),
    new T.Vector3(0, 0.42, 0.18),
  ]);
  const pultArm = new T.TubeGeometry(pultCurve, 18, 0.032, 10, false);

  // 7. Threepeater braided side stalks (left & right) and center stalk
  const makeSideStem = (side) =>
    new T.TubeGeometry(
      new T.CatmullRomCurve3([
        new T.Vector3(0, 0.02, 0),
        new T.Vector3(side * 0.05, 0.18, 0.02),
        new T.Vector3(-side * 0.03, 0.31, -0.02),
        new T.Vector3(side * 0.16, 0.44, 0.01),
        new T.Vector3(side * 0.25, 0.55, 0.03),
      ]),
      18,
      0.038,
      10,
      false,
    );
  const threeStemL = makeSideStem(-1);
  const threeStemR = makeSideStem(1);
  const threeStemC = new T.TubeGeometry(
    new T.CatmullRomCurve3([
      new T.Vector3(0, 0.02, 0),
      new T.Vector3(-0.02, 0.22, -0.02),
      new T.Vector3(0.02, 0.44, 0.01),
      new T.Vector3(0, 0.68, -0.01),
    ]),
    18,
    0.044,
    10,
    false,
  );

  // 8. Cupped catapult basket bowl
  const basketPts = [
    new T.Vector2(0.001, 0.0),
    new T.Vector2(0.45, 0.06),
    new T.Vector2(0.82, 0.28),
    new T.Vector2(1.0, 0.64),
    new T.Vector2(0.92, 0.7),
    new T.Vector2(0.72, 0.34),
    new T.Vector2(0.35, 0.12),
  ];
  const basketBowl = new T.LatheGeometry(basketPts, 16);

  const all = {
    trumpetSnout,
    pipeNozzle,
    droopyCap,
    starfruitBody,
    lilyPad,
    pultArm,
    threeStemL,
    threeStemR,
    threeStemC,
    basketBowl,
  };
  // Shared across every instance: actors.js must never dispose these when a unit is removed.
  for (const geo of Object.values(all)) geo.userData.shared3D = true;
  return Object.freeze(all);
})();

// Scratch state reused every frame so update() never allocates.
const ANIM_STATE = {
  t: 0, action: 'idle', frame: 0, attacking: false, casting: false, firing: false,
  hiding: false, moving: false, dying: false, star: 1, idleWave: 0,
};

function parseAnimCtx(ctx = {}, speed = 2.6) {
  const st = ANIM_STATE;
  const t = ctx.visualTime ?? ctx.time ?? 0;
  const action = ctx.action ?? 'idle';
  st.t = t;
  st.action = action;
  st.frame = Number.isFinite(ctx.frame) ? clamp01(ctx.frame) : (t * 1.6) % 1;
  st.attacking = Boolean(ctx.attacking || action === 'attack' || action === 'battle-attack');
  st.casting = Boolean(ctx.casting || action === 'cast' || action === 'skill' || ctx.entity?.skill);
  st.firing = st.attacking || st.casting;
  st.hiding = Boolean(ctx.hiding || action === 'hide' || ctx.entity?.classicHiding);
  st.moving = Boolean(ctx.moving || action === 'walk' || action === 'run');
  st.dying = Boolean(action === 'death' || ctx.dead);
  st.star = ctx.star ?? ctx.entity?.star ?? 1;
  st.idleWave = Math.sin(t * speed);
  return st;
}

// Small ring of reusable envelope results (a few envelopes may be alive at once per update).
const ENV_POOL = Array.from({ length: 4 }, () => ({ swell: 0, recoil: 0, flare: 0 }));
let envCursor = 0;

// Smooth windup -> snap release -> settle envelope across frame in [0..1]
function shotEnvelope(frame, releaseAt = 0.38) {
  const out = ENV_POOL[envCursor];
  envCursor = (envCursor + 1) % ENV_POOL.length;
  const f = clamp01(frame);
  if (f < releaseAt) {
    const p = smooth01(f / releaseAt);
    out.swell = p;
    out.recoil = -0.35 * p;
    out.flare = 0.15 * p;
    return out;
  }
  const p = clamp01((f - releaseAt) / Math.max(0.001, 1 - releaseAt));
  const kick = Math.sin(p * Math.PI);
  const snap = Math.exp(-p * 4.2) * Math.sin(p * Math.PI * 1.4);
  out.swell = (1 - smooth01(Math.min(1, p * 2.4))) * 0.45;
  out.recoil = kick * 0.95 + snap * 0.35;
  out.flare = Math.max(0, Math.sin(Math.min(1, p * 2.1) * Math.PI));
  return out;
}

function buildTrumpetMuzzle({
  color = 0x6fd936,
  rimColor = 0x8ef04e,
  boreColor = 0x162b10,
  length = 0.21,
  radius = 0.115,
  rings = 0,
  ringColor = 0x4ba624,
  glowCore = null,
} = {}) {
  const snoutGroup = group();
  const snoutMat = mat(color, { roughness: 0.42, side: T.DoubleSide });
  const rimMat = mat(rimColor, { roughness: 0.38 });
  const boreMat = glowCore ? glowMat(glowCore, 1.15) : mat(boreColor, { roughness: 0.85 });

  const tube = part(
    CUSTOM_GEOS.trumpetSnout,
    snoutMat,
    [0, 0, 0],
    [radius, length, radius],
    [Math.PI * 0.5, 0, 0],
  );
  const lipRing = part(
    geometries.torus,
    rimMat,
    [0, 0, length * 0.96],
    [radius * 0.84, radius * 0.84, radius * 0.72],
  );
  const bore = part(
    geometries.cyl,
    boreMat,
    [0, 0, length * 0.74],
    [radius * 0.52, length * 0.36, radius * 0.52],
    [Math.PI * 0.5, 0, 0],
  );
  snoutGroup.add(tube, lipRing, bore);

  if (rings > 0) {
    const rMat = mat(ringColor, { roughness: 0.44 });
    for (let i = 0; i < rings; i += 1) {
      const z = length * (0.28 + i * 0.28);
      const s = radius * (0.56 + i * 0.1);
      snoutGroup.add(part(geometries.torus, rMat, [0, 0, z], [s, s, s * 0.85]));
    }
  }

  const tip = group([0, 0, length + 0.02]);
  snoutGroup.add(tip);
  return { snoutGroup, tube, lipRing, tip };
}

function buildHeadSproutLeaves(parent, { count = 1, color = 0x4db528, y = 0.16, z = -0.18, scale = 1 } = {}) {
  const leafMat = mat(color, { roughness: 0.46 });
  const leaves = [];
  for (let i = 0; i < count; i += 1) {
    const spread = count === 1 ? 0 : (i - (count - 1) * 0.5) * 0.34;
    const pitch = -0.55 - i * 0.16;
    const leafPivot = group([spread * 0.18 * scale, y + i * 0.03 * scale, z], [pitch, spread * 0.5, 0]);
    const blade = part(
      geometries.lowSphere,
      leafMat,
      [0, 0.02 * scale, -0.09 * scale],
      [0.058 * scale, 0.022 * scale, 0.11 * scale],
      [0.24, 0, 0],
    );
    const tip = part(
      geometries.cone,
      leafMat,
      [0, 0.05 * scale, -0.19 * scale],
      [0.042 * scale, 0.1 * scale, 0.02 * scale],
      [-Math.PI * 0.42, 0, 0],
    );
    leafPivot.add(blade, tip);
    parent.add(leafPivot);
    leaves.push(leafPivot);
  }
  return leaves;
}

// ---------------------------------------------------------------------------
// 1. pea (豌豆射手)
// ---------------------------------------------------------------------------
function buildPea() {
  const root = group();
  const leaves = buildLeafRing(root, { count: 4, radius: 0.26, length: 0.3, width: 0.16, y: 0.05, color: 0x4eb334, tilt: 0.13 });
  const { stemGroup, top } = buildStem(root, { height: 0.44, rBottom: 0.068, rTop: 0.054, color: 0x4ca634, lean: -0.05 });

  // Calyx cup under head
  const calyxMat = mat(0x3f9629, { roughness: 0.5 });
  top.add(part(geometries.cone, calyxMat, [0, 0.02, 0], [0.1, 0.09, 0.1], [Math.PI, 0, 0]));

  const headPivot = group([0, 0.18, 0.02]);
  top.add(headPivot);

  const headMat = mat(0x74e33a, { roughness: 0.38 });
  const cheekMat = mat(0x88f24b, { roughness: 0.36 });
  const cranium = part(geometries.sphere, headMat, [0, 0, -0.02], [0.225, 0.215, 0.24]);
  const cheekL = part(geometries.lowSphere, cheekMat, [0.13, -0.045, 0.08], [0.085, 0.075, 0.09]);
  const cheekR = part(geometries.lowSphere, cheekMat, [-0.13, -0.045, 0.08], [0.085, 0.075, 0.09]);
  headPivot.add(cranium, cheekL, cheekR);

  buildEyes(headPivot, { y: 0.058, z: 0.19, spread: 0.095, size: 0.052, pupilColor: 0x0f170e });
  const backLeaves = buildHeadSproutLeaves(headPivot, { count: 1, color: 0x4ab028, y: 0.11, z: -0.2, scale: 1.05 });

  const { snoutGroup, lipRing, tip } = buildTrumpetMuzzle({
    color: 0x6dd934,
    rimColor: 0x90f551,
    length: 0.22,
    radius: 0.115,
  });
  snoutGroup.position.set(0, -0.015, 0.18);
  headPivot.add(snoutGroup);

  const headAnchor = group([0, 0.24, 0]);
  headPivot.add(headAnchor);
  const center = group([0, 0.48, 0]);
  root.add(center);

  return {
    root,
    height: 0.96,
    anchors: { mouth: tip, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root, leaves }, ctx, { speed: 2.7, attackPitch: 0.16 });
      const st = parseAnimCtx(ctx, 2.7);
      if (st.dying) return;

      if (st.firing) {
        const env = shotEnvelope(st.frame, 0.36);
        headPivot.rotation.x = env.recoil * 0.22 - env.swell * 0.14;
        headPivot.position.z = 0.02 + env.recoil * 0.05 - env.swell * 0.035;
        const cheekS = 1 + env.swell * 0.28;
        cranium.scale.set(0.225 * (1 + env.swell * 0.12), 0.215 * (1 - env.swell * 0.06), 0.24);
        cheekL.scale.set(0.085 * cheekS, 0.075 * cheekS, 0.09 * cheekS);
        cheekR.scale.set(0.085 * cheekS, 0.075 * cheekS, 0.09 * cheekS);
        snoutGroup.scale.set(1 + env.flare * 0.22, 1 + env.flare * 0.22, 1 + env.recoil * 0.14 - env.swell * 0.1);
        lipRing.scale.setScalar(0.115 * 0.84 * (1 + env.flare * 0.18));
        if (st.casting && st.star >= 5) {
          headPivot.rotation.y = Math.sin(st.t * 18) * 0.35;
        } else {
          headPivot.rotation.y = 0;
        }
      } else {
        headPivot.rotation.set(Math.sin(st.t * 2.7) * 0.04, Math.sin(st.t * 1.5) * 0.06, 0);
        headPivot.position.z = 0.02;
        cranium.scale.set(0.225, 0.215, 0.24);
        cheekL.scale.set(0.085, 0.075, 0.09);
        cheekR.scale.set(0.085, 0.075, 0.09);
        snoutGroup.scale.set(1, 1, 1);
        lipRing.scale.set(0.115 * 0.84, 0.115 * 0.84, 0.115 * 0.72);
      }
      if (st.moving) {
        stemGroup.rotation.z = Math.sin(st.t * 7) * 0.09;
      } else {
        stemGroup.rotation.z = 0;
      }
      backLeaves[0].rotation.x = -0.55 + Math.sin(st.t * 3.4) * 0.1;
    },
  };
}

// ---------------------------------------------------------------------------
// 2. frost (寒冰射手)
// ---------------------------------------------------------------------------
function buildFrost() {
  const root = group();
  const leaves = buildLeafRing(root, { count: 5, radius: 0.26, length: 0.29, width: 0.15, y: 0.05, color: 0x3ba8c9, tilt: 0.13 });
  // Base frost crystal accents
  const iceCrystalMat = glassMat(0x9ef0ff, 0.62);
  const iceCoreMat = glowMat(0x7be4ff, 1.15);
  for (let i = 0; i < 4; i += 1) {
    const a = i * (TAU / 4) + 0.4;
    root.add(
      part(
        geometries.octa,
        iceCrystalMat,
        [Math.cos(a) * 0.2, 0.07, Math.sin(a) * 0.2],
        [0.036, 0.085, 0.036],
        [0.2 * Math.sin(a), a, -0.2 * Math.cos(a)],
      ),
    );
  }

  const { top } = buildStem(root, { height: 0.43, rBottom: 0.068, rTop: 0.054, color: 0x359ab8, lean: -0.04 });
  const headPivot = group([0, 0.185, 0.02]);
  top.add(headPivot);

  const innerHeadMat = mat(0x5fd4ff, { roughness: 0.24, metalness: 0.12, emissive: 0x1a6a9c, emissiveIntensity: 0.28 });
  const frostShellMat = glassMat(0xb5f5ff, 0.42);
  const cranium = part(geometries.sphere, innerHeadMat, [0, 0, -0.02], [0.215, 0.208, 0.23]);
  const shell = part(geometries.lowSphere, frostShellMat, [0, 0.004, -0.02], [0.232, 0.224, 0.246]);
  headPivot.add(cranium, shell);

  buildEyes(headPivot, {
    y: 0.055,
    z: 0.19,
    spread: 0.094,
    size: 0.05,
    pupilColor: 0x082842,
    scleraColor: 0xeaffff,
    angry: true,
  });

  // Faceted frost crystal crown around back & top of head
  const crownGroup = group([0, 0.04, -0.08]);
  headPivot.add(crownGroup);
  const crownCrystals = [];
  const crystalSpecs = [
    [0, 0.22, -0.1, 0.062, 0.18, -0.42, 0],
    [0.12, 0.19, -0.1, 0.052, 0.16, -0.48, -0.45],
    [-0.12, 0.19, -0.1, 0.052, 0.16, -0.48, 0.45],
    [0.2, 0.1, -0.09, 0.048, 0.145, -0.35, -0.92],
    [-0.2, 0.1, -0.09, 0.048, 0.145, -0.35, 0.92],
    [0.14, -0.02, -0.15, 0.044, 0.13, -0.78, -0.65],
    [-0.14, -0.02, -0.15, 0.044, 0.13, -0.78, 0.65],
  ];
  for (const [cx, cy, cz, r, len, rx, rz] of crystalSpecs) {
    const spike = part(
      geometries.octa,
      iceCrystalMat,
      [cx, cy, cz],
      [r, len, r * 0.82],
      [rx, 0, rz],
    );
    const core = part(
      geometries.octa,
      iceCoreMat,
      [cx * 0.92, cy * 0.92, cz * 0.92],
      [r * 0.52, len * 0.68, r * 0.45],
      [rx, 0, rz],
    );
    crownGroup.add(spike, core);
    crownCrystals.push(spike);
  }

  // Crystalline frost muzzle
  const { snoutGroup, tip } = buildTrumpetMuzzle({
    color: 0x6ce0ff,
    rimColor: 0xd4fbff,
    boreColor: 0x0b3559,
    length: 0.22,
    radius: 0.114,
    rings: 1,
    ringColor: 0x9cf0ff,
    glowCore: 0x5cd8ff,
  });
  snoutGroup.position.set(0, -0.014, 0.18);
  // Faceted frost lip shards around muzzle
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU;
    snoutGroup.add(
      part(
        geometries.octa,
        iceCrystalMat,
        [Math.cos(a) * 0.095, Math.sin(a) * 0.095, 0.19],
        [0.02, 0.02, 0.048],
        [0, 0, a],
      ),
    );
  }
  headPivot.add(snoutGroup);

  const headAnchor = group([0, 0.26, 0]);
  headPivot.add(headAnchor);
  const center = group([0, 0.5, 0]);
  root.add(center);

  return {
    root,
    height: 1.0,
    anchors: { mouth: tip, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root, leaves }, ctx, { speed: 2.3, attackPitch: 0.15 });
      const st = parseAnimCtx(ctx, 2.3);
      if (st.dying) return;

      const shimmer = 1 + Math.sin(st.t * 4.5) * 0.05;
      crownGroup.scale.setScalar(st.firing ? 1.12 + Math.sin(st.frame * Math.PI) * 0.12 : shimmer);

      if (st.firing) {
        const env = shotEnvelope(st.frame, 0.38);
        headPivot.rotation.x = env.recoil * 0.2 - env.swell * 0.13;
        headPivot.position.z = 0.02 + env.recoil * 0.045 - env.swell * 0.03;
        snoutGroup.scale.set(1 + env.flare * 0.22, 1 + env.flare * 0.22, 1 + env.recoil * 0.14);
      } else {
        headPivot.rotation.set(Math.sin(st.t * 2.2) * 0.035, Math.sin(st.t * 1.4) * 0.05, 0);
        headPivot.position.z = 0.02;
        snoutGroup.scale.set(1, 1, 1);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 3. classic-repeater (双发射手)
// ---------------------------------------------------------------------------
function buildRepeater() {
  const root = group();
  const leaves = buildLeafRing(root, { count: 5, radius: 0.28, length: 0.3, width: 0.16, y: 0.05, color: 0x3e9d2b, tilt: 0.13 });
  const { top } = buildStem(root, { height: 0.45, rBottom: 0.074, rTop: 0.058, color: 0x429f2e, lean: -0.06 });

  const headPivot = group([0, 0.19, 0.02]);
  top.add(headPivot);

  const headMat = mat(0x69d134, { roughness: 0.4 });
  const darkLeafMat = mat(0x28731b, { roughness: 0.48 });
  const cranium = part(geometries.sphere, headMat, [0, 0, -0.02], [0.235, 0.222, 0.248]);
  headPivot.add(cranium);

  buildEyes(headPivot, { y: 0.055, z: 0.2, spread: 0.098, size: 0.052, angry: true });

  // Fierce sculpted 3D leaf-brows
  for (const side of [-1, 1]) {
    const browLeaf = part(
      geometries.lowSphere,
      darkLeafMat,
      [side * 0.105, 0.118, 0.195],
      [0.098, 0.028, 0.045],
      [0.18, -side * 0.18, side * 0.42],
    );
    headPivot.add(browLeaf);
  }

  // Spiky warrior crest back leaves (3 tiered spikes)
  const crestLeaves = buildHeadSproutLeaves(headPivot, { count: 3, color: 0x358d22, y: 0.11, z: -0.2, scale: 1.15 });
  headPivot.add(
    part(geometries.cone, darkLeafMat, [0, 0.01, -0.27], [0.052, 0.14, 0.032], [-Math.PI * 0.58, 0, 0]),
  );

  // Double-ringed barrel snout
  const { snoutGroup, tip } = buildTrumpetMuzzle({
    color: 0x5fc42d,
    rimColor: 0x86eb4b,
    length: 0.25,
    radius: 0.122,
    rings: 2,
    ringColor: 0x35871e,
  });
  snoutGroup.position.set(0, -0.018, 0.185);
  headPivot.add(snoutGroup);

  const headAnchor = group([0, 0.25, 0]);
  headPivot.add(headAnchor);
  const center = group([0, 0.5, 0]);
  root.add(center);

  return {
    root,
    height: 1.03,
    anchors: { mouth: tip, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root, leaves }, ctx, { speed: 2.9, attackPitch: 0.19 });
      const st = parseAnimCtx(ctx, 2.9);
      if (st.dying) return;

      if (st.firing) {
        // Double-pulse burst recoil (2 distinct shots per cycle!)
        const subFrame = (st.frame * 2) % 1;
        const env = shotEnvelope(subFrame, 0.34);
        headPivot.rotation.x = env.recoil * 0.22 - env.swell * 0.14;
        headPivot.position.z = 0.02 + env.recoil * 0.055 - env.swell * 0.03;
        cranium.scale.set(0.235 * (1 + env.swell * 0.12), 0.222 * (1 - env.swell * 0.05), 0.248);
        snoutGroup.scale.set(1 + env.flare * 0.24, 1 + env.flare * 0.24, 1 + env.recoil * 0.12);
      } else {
        headPivot.rotation.set(Math.sin(st.t * 2.9) * 0.04, Math.sin(st.t * 1.7) * 0.06, 0);
        headPivot.position.z = 0.02;
        cranium.scale.set(0.235, 0.222, 0.248);
        snoutGroup.scale.set(1, 1, 1);
      }
      for (let i = 0; i < crestLeaves.length; i += 1) {
        crestLeaves[i].rotation.x = -0.55 - i * 0.16 + Math.sin(st.t * 3.6 + i) * 0.09;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 4. classic-gatling-pea (机枪豌豆)
// ---------------------------------------------------------------------------
function buildGatlingPea() {
  const root = group();
  const leaves = buildLeafRing(root, { count: 5, radius: 0.29, length: 0.31, width: 0.17, y: 0.05, color: 0x3a8f29, tilt: 0.12 });
  const { top } = buildStem(root, { height: 0.45, rBottom: 0.08, rTop: 0.064, color: 0x3e962c, lean: -0.04 });

  const headPivot = group([0, 0.195, 0.02]);
  top.add(headPivot);

  const headMat = mat(0x68c938, { roughness: 0.42 });
  const cranium = part(geometries.sphere, headMat, [0, -0.01, -0.02], [0.235, 0.22, 0.245]);
  headPivot.add(cranium);

  buildEyes(headPivot, { y: 0.04, z: 0.205, spread: 0.096, size: 0.048, angry: true });

  // Steel combat helmet with rolled brim, rivets, badge & leather chinstrap
  const helmetGroup = group([0, 0.045, -0.02], [-0.08, 0, 0]);
  const steelHelmetMat = metalMat(0x4a5944, 0.34, 0.72);
  const darkSteelMat = metalMat(0x2d362b, 0.38, 0.8);
  const strapMat = mat(0x5e3c22, { roughness: 0.72 });
  const brassMat = metalMat(0xd4a838, 0.28, 0.85);

  const domeShell = part(geometries.dome, steelHelmetMat, [0, 0.01, 0], [0.258, 0.225, 0.278]);
  const brim = part(
    geometries.torus,
    darkSteelMat,
    [0, 0.02, 0.01],
    [0.254, 0.272, 0.14],
    [Math.PI * 0.5 + 0.05, 0, 0],
  );
  // Front combat emblem star/shield
  const badge = part(geometries.octa, brassMat, [0, 0.1, 0.245], [0.034, 0.038, 0.016]);
  helmetGroup.add(domeShell, brim, badge);
  for (const side of [-1, 1]) {
    helmetGroup.add(part(geometries.lowSphere, brassMat, [side * 0.238, 0.045, 0.06], [0.016, 0.016, 0.016]));
  }
  headPivot.add(helmetGroup);

  // Chinstrap looping under jaw + brass buckle
  const chinStrap = part(
    geometries.torus,
    strapMat,
    [0, -0.03, 0.02],
    [0.225, 0.195, 0.08],
    [0.18, 0, 0],
  );
  const buckle = part(geometries.box, brassMat, [0.06, -0.205, 0.055], [0.042, 0.026, 0.026]);
  headPivot.add(chinStrap, buckle);

  // Armored outer snout shroud + 4 rotating inner Gatling barrel tubes
  const snoutShroud = group([0, -0.025, 0.18]);
  headPivot.add(snoutShroud);

  const shroudTube = part(
    CUSTOM_GEOS.trumpetSnout,
    mat(0x52a829, { roughness: 0.44, side: T.DoubleSide }),
    [0, 0, 0],
    [0.132, 0.19, 0.132],
    [Math.PI * 0.5, 0, 0],
  );
  const armorCollar = part(geometries.torus, darkSteelMat, [0, 0, 0.175], [0.118, 0.118, 0.095]);
  const backPlate = part(geometries.cyl, mat(0x182415), [0, 0, 0.08], [0.09, 0.02, 0.09], [Math.PI * 0.5, 0, 0]);
  snoutShroud.add(shroudTube, armorCollar, backPlate);

  const barrelCluster = group([0, 0, 0.1]);
  snoutShroud.add(barrelCluster);
  const gunBarrelMat = metalMat(0x8c99a1, 0.26, 0.84);
  const boreDarkMat = mat(0x111518, { roughness: 0.9 });

  const clampMid = part(geometries.cyl, darkSteelMat, [0, 0, 0.085], [0.082, 0.02, 0.082], [Math.PI * 0.5, 0, 0]);
  const clampFront = part(geometries.cyl, darkSteelMat, [0, 0, 0.155], [0.082, 0.018, 0.082], [Math.PI * 0.5, 0, 0]);
  barrelCluster.add(clampMid, clampFront);

  const offsets = [
    [0.036, 0.036],
    [-0.036, 0.036],
    [-0.036, -0.036],
    [0.036, -0.036],
  ];
  for (const [bx, by] of offsets) {
    barrelCluster.add(
      part(geometries.cyl, gunBarrelMat, [bx, by, 0.095], [0.021, 0.19, 0.021], [Math.PI * 0.5, 0, 0]),
      part(geometries.cyl, boreDarkMat, [bx, by, 0.191], [0.014, 0.01, 0.014], [Math.PI * 0.5, 0, 0]),
    );
  }

  const mouthTip = group([0, 0, 0.21]);
  barrelCluster.add(mouthTip);

  const headAnchor = group([0, 0.28, 0]);
  headPivot.add(headAnchor);
  const center = group([0, 0.52, 0]);
  root.add(center);

  return {
    root,
    height: 1.06,
    anchors: { mouth: mouthTip, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root, leaves }, ctx, { speed: 3.0, attackPitch: 0.14 });
      const st = parseAnimCtx(ctx, 3.0);
      if (st.dying) return;

      if (st.firing) {
        // High-speed 4-barrel rotary Gatling spin + rapid 4-beat jackhammer recoil
        barrelCluster.rotation.z = st.t * 28 + st.frame * TAU * 2;
        const chatter = Math.sin(st.frame * TAU * 4);
        headPivot.position.z = 0.02 - Math.abs(chatter) * 0.038;
        headPivot.rotation.x = chatter * 0.075;
        helmetGroup.rotation.x = -0.08 + Math.abs(chatter) * 0.05;
        snoutShroud.scale.set(1 + Math.abs(chatter) * 0.08, 1 + Math.abs(chatter) * 0.08, 1);
        if (ctx.entity?.skill?.mode === 'spin') {
          headPivot.rotation.y = st.t * TAU;
        } else {
          headPivot.rotation.y = 0;
        }
      } else {
        barrelCluster.rotation.z = st.t * 1.6;
        headPivot.position.z = 0.02;
        headPivot.rotation.set(Math.sin(st.t * 2.6) * 0.03, Math.sin(st.t * 1.4) * 0.05, 0);
        helmetGroup.rotation.x = -0.08;
        snoutShroud.scale.set(1, 1, 1);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 5. classic-threepeater (三线射手)
// ---------------------------------------------------------------------------
function buildThreepeater() {
  const root = group();
  const leaves = buildLeafRing(root, { count: 6, radius: 0.31, length: 0.31, width: 0.16, y: 0.055, color: 0x45a832, tilt: 0.13 });

  const stemMat = mat(0x49ab33, { roughness: 0.46 });
  const nexusMat = mat(0x3a9127, { roughness: 0.52 });

  const trunkGroup = group();
  root.add(trunkGroup);

  trunkGroup.add(
    part(geometries.lowSphere, nexusMat, [0, 0.07, 0], [0.12, 0.09, 0.12]),
    part(CUSTOM_GEOS.threeStemC, stemMat),
    part(CUSTOM_GEOS.threeStemL, stemMat),
    part(CUSTOM_GEOS.threeStemR, stemMat),
  );

  // Braided collar knot mid-stalk
  trunkGroup.add(part(geometries.torus, nexusMat, [0, 0.25, 0], [0.085, 0.085, 0.09], [Math.PI * 0.5, 0, 0]));

  const headDefs = [
    { pos: [0, 0.72, 0.01], yaw: 0, scale: 0.96, color: 0x74e33a, angry: false, sleepy: false },
    { pos: [-0.26, 0.57, 0.04], yaw: -0.32, scale: 0.84, color: 0x7ee843, angry: false, sleepy: false },
    { pos: [0.26, 0.55, 0.04], yaw: 0.32, scale: 0.84, color: 0x6cd934, angry: true, sleepy: false },
  ];

  const heads = headDefs.map((def) => {
    const hGroup = group(def.pos, [0, def.yaw, 0]);
    hGroup.scale.setScalar(def.scale);
    const cranium = part(geometries.sphere, mat(def.color, { roughness: 0.38 }), [0, 0, -0.02], [0.21, 0.2, 0.225]);
    hGroup.add(cranium);
    buildEyes(hGroup, { y: 0.055, z: 0.18, spread: 0.09, size: 0.048, angry: def.angry, sleepy: def.sleepy });
    buildHeadSproutLeaves(hGroup, { count: 1, color: 0x44a825, y: 0.1, z: -0.19, scale: 0.92 });
    const { snoutGroup, tip } = buildTrumpetMuzzle({
      color: def.color,
      rimColor: 0x95f759,
      length: 0.2,
      radius: 0.105,
    });
    snoutGroup.position.set(0, -0.012, 0.17);
    hGroup.add(snoutGroup);
    trunkGroup.add(hGroup);
    return { hGroup, snoutGroup, cranium, tip, baseYaw: def.yaw, basePos: def.pos, baseScale: def.scale };
  });

  const headAnchor = group([0, 0.96, 0]);
  trunkGroup.add(headAnchor);
  const center = group([0, 0.54, 0]);
  root.add(center);

  return {
    root,
    height: 1.08,
    anchors: { mouth: heads[0].tip, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root, leaves }, ctx, { speed: 2.5, attackPitch: 0.14 });
      const st = parseAnimCtx(ctx, 2.5);
      if (st.dying) return;

      for (let idx = 0; idx < heads.length; idx += 1) {
        const h = heads[idx];
        const phaseOffset = idx * 0.18;
        if (st.firing) {
          const localFrame = (st.frame + phaseOffset) % 1;
          const env = shotEnvelope(localFrame, 0.36);
          h.hGroup.rotation.x = env.recoil * 0.22 - env.swell * 0.14;
          h.hGroup.rotation.y = h.baseYaw;
          h.snoutGroup.scale.set(
            1 + env.flare * 0.24,
            1 + env.flare * 0.24,
            1 + env.recoil * 0.14 - env.swell * 0.08,
          );
        } else {
          h.hGroup.rotation.x = Math.sin(st.t * 2.6 + idx * 1.7) * 0.055;
          h.hGroup.rotation.y = h.baseYaw + Math.sin(st.t * 1.8 + idx * 2.1) * 0.07;
          h.hGroup.rotation.z = Math.cos(st.t * 2.1 + idx) * 0.04;
          h.snoutGroup.scale.set(1, 1, 1);
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 6. classic-split-pea (裂荚射手)
// ---------------------------------------------------------------------------
function buildSplitPea() {
  const root = group();
  const leaves = buildLeafRing(root, { count: 5, radius: 0.27, length: 0.3, width: 0.16, y: 0.05, color: 0x49ab33, tilt: 0.13 });
  const { top } = buildStem(root, { height: 0.43, rBottom: 0.075, rTop: 0.062, color: 0x48a832, lean: 0 });

  const turret = group([0, 0.02, 0]);
  top.add(turret);

  // Y-collar split cradle
  const collarMat = mat(0x3b8f26, { roughness: 0.5 });
  turret.add(
    part(geometries.cyl, collarMat, [0, 0.05, 0.07], [0.048, 0.12, 0.048], [0.42, 0, 0]),
    part(geometries.cyl, collarMat, [0, 0.05, -0.07], [0.052, 0.12, 0.052], [-0.42, 0, 0]),
  );

  // Forward single Peashooter head (+Z)
  const frontHead = group([0, 0.16, 0.11]);
  turret.add(frontHead);
  frontHead.add(part(geometries.sphere, mat(0x78e63e, { roughness: 0.38 }), [0, 0, -0.01], [0.195, 0.188, 0.205]));
  buildEyes(frontHead, { y: 0.052, z: 0.168, spread: 0.082, size: 0.046 });
  buildHeadSproutLeaves(frontHead, { count: 1, color: 0x4db528, y: 0.13, z: -0.08, scale: 0.85 });
  const frontMuzzle = buildTrumpetMuzzle({
    color: 0x6fd936,
    rimColor: 0x93f556,
    length: 0.19,
    radius: 0.102,
  });
  frontMuzzle.snoutGroup.position.set(0, -0.012, 0.155);
  frontHead.add(frontMuzzle.snoutGroup);

  // Rear twin-shot Repeater head (-Z)
  const rearHead = group([0, 0.165, -0.12], [0, Math.PI, 0]);
  turret.add(rearHead);
  rearHead.add(part(geometries.sphere, mat(0x63c930, { roughness: 0.4 }), [0, 0, -0.01], [0.205, 0.195, 0.215]));
  buildEyes(rearHead, { y: 0.052, z: 0.175, spread: 0.086, size: 0.047, angry: true });
  for (const side of [-1, 1]) {
    rearHead.add(
      part(
        geometries.lowSphere,
        mat(0x28731b),
        [side * 0.092, 0.108, 0.172],
        [0.082, 0.024, 0.04],
        [0.16, -side * 0.16, side * 0.4],
      ),
    );
  }
  buildHeadSproutLeaves(rearHead, { count: 2, color: 0x358d22, y: 0.14, z: -0.08, scale: 0.88 });
  const rearMuzzle = buildTrumpetMuzzle({
    color: 0x58bd28,
    rimColor: 0x86eb4b,
    length: 0.21,
    radius: 0.11,
    rings: 2,
    ringColor: 0x34821d,
  });
  rearMuzzle.snoutGroup.position.set(0, -0.014, 0.165);
  rearHead.add(rearMuzzle.snoutGroup);

  const headAnchor = group([0, 0.39, 0]);
  turret.add(headAnchor);
  const center = group([0, 0.48, 0]);
  root.add(center);

  return {
    root,
    height: 0.98,
    anchors: { mouth: frontMuzzle.tip, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root, leaves }, ctx, { speed: 2.8, attackPitch: 0.08 });
      const st = parseAnimCtx(ctx, 2.8);
      if (st.dying) return;

      if (st.firing) {
        const frontEnv = shotEnvelope(st.frame, 0.35);
        const rearEnv = shotEnvelope((st.frame * 2) % 1, 0.34);
        frontHead.rotation.x = frontEnv.recoil * 0.2 - frontEnv.swell * 0.12;
        frontMuzzle.snoutGroup.scale.set(1 + frontEnv.flare * 0.22, 1 + frontEnv.flare * 0.22, 1 + frontEnv.recoil * 0.12);

        rearHead.rotation.x = rearEnv.recoil * 0.22 - rearEnv.swell * 0.14;
        rearMuzzle.snoutGroup.scale.set(1 + rearEnv.flare * 0.25, 1 + rearEnv.flare * 0.25, 1 + rearEnv.recoil * 0.14);

        if (st.casting && st.star === 4) {
          turret.rotation.y = st.frame * TAU * 3;
        } else {
          turret.rotation.y = 0;
        }
      } else {
        turret.rotation.y = Math.sin(st.t * 1.4) * 0.06;
        frontHead.rotation.x = Math.sin(st.t * 2.8) * 0.04;
        rearHead.rotation.x = -Math.sin(st.t * 2.8) * 0.04;
        frontMuzzle.snoutGroup.scale.set(1, 1, 1);
        rearMuzzle.snoutGroup.scale.set(1, 1, 1);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 7. classic-cactus (仙人掌 — ribbed body, arms, blossom crown, 3D spines, elongates!)
// ---------------------------------------------------------------------------
function buildCactus() {
  const root = group();

  const cactusMat = mat(0x499e38, { roughness: 0.52 });
  const ribMat = mat(0x62bd48, { roughness: 0.48 });
  const darkGreenMat = mat(0x2f7524, { roughness: 0.58 });
  const spineMat = mat(0xf5e6a8, { roughness: 0.34 });

  // Base succulent collar
  const leaves = buildLeafRing(root, { count: 6, radius: 0.21, length: 0.16, width: 0.12, color: 0x3b872c, tilt: 0.12 });

  // Lower trunk (fixed at base)
  const lowerTrunk = group([0, 0, 0]);
  root.add(lowerTrunk);
  lowerTrunk.add(part(geometries.cyl, cactusMat, [0, 0.26, 0], [0.175, 0.52, 0.175]));
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU;
    const rx = Math.cos(a) * 0.168;
    const rz = Math.sin(a) * 0.168;
    lowerTrunk.add(part(geometries.cyl, ribMat, [rx, 0.26, rz], [0.032, 0.5, 0.032]));
    // Visible 3D spines along lower ribs
    lowerTrunk.add(
      part(
        geometries.cone,
        spineMat,
        [Math.cos(a) * 0.215, 0.18 + (i % 2) * 0.14, Math.sin(a) * 0.215],
        [0.014, 0.068, 0.014],
        [Math.sin(a) * Math.PI * 0.5, 0, -Math.cos(a) * Math.PI * 0.5],
      ),
    );
  }

  // Telescoping mid-section for high-star snipe elongation
  const teleSleeve = group([0, 0.46, 0]);
  root.add(teleSleeve);
  teleSleeve.add(part(geometries.cyl, cactusMat, [0, 0.2, 0], [0.168, 0.42, 0.168]));
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU;
    teleSleeve.add(part(geometries.cyl, ribMat, [Math.cos(a) * 0.162, 0.2, Math.sin(a) * 0.162], [0.029, 0.42, 0.029]));
  }

  // Upper torso + arms + sniper face + blossom crown (elevates during snipe!)
  const upperBody = group([0, 0.48, 0]);
  root.add(upperBody);

  upperBody.add(
    part(geometries.cyl, cactusMat, [0, 0.21, 0], [0.175, 0.42, 0.175]),
    part(geometries.dome, cactusMat, [0, 0.415, 0], [0.175, 0.155, 0.175]),
  );

  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU;
    const rx = Math.cos(a) * 0.168;
    const rz = Math.sin(a) * 0.168;
    upperBody.add(part(geometries.capsule, ribMat, [rx, 0.24, rz], [0.058, 0.34, 0.058]));
    // Skip front face zone so eyes/mouth stay super clean
    if (Math.abs(a - Math.PI * 0.5) > 0.55) {
      for (const sy of [0.14, 0.32, 0.45]) {
        upperBody.add(
          part(
            geometries.cone,
            spineMat,
            [Math.cos(a) * 0.22, sy, Math.sin(a) * 0.22],
            [0.015, 0.075, 0.015],
            [Math.sin(a) * Math.PI * 0.5, 0, -Math.cos(a) * Math.PI * 0.5],
          ),
        );
      }
    }
  }

  // Side L-shaped ribbed cactus arms with spines
  const makeSideArm = (side, yPos, foreH) => {
    const arm = group([side * 0.16, yPos, 0]);
    const shoulder = part(geometries.cyl, cactusMat, [side * 0.09, 0, 0], [0.068, 0.18, 0.068], [0, 0, Math.PI * 0.5]);
    const elbow = part(geometries.lowSphere, cactusMat, [side * 0.175, 0, 0], [0.072, 0.072, 0.072]);
    const forearm = part(geometries.cyl, cactusMat, [side * 0.175, foreH * 0.5, 0], [0.068, foreH, 0.068]);
    const cap = part(geometries.dome, ribMat, [side * 0.175, foreH, 0], [0.068, 0.065, 0.068]);
    const s1 = part(
      geometries.cone,
      spineMat,
      [side * 0.26, foreH * 0.55, 0],
      [0.013, 0.062, 0.013],
      [0, 0, -side * Math.PI * 0.5],
    );
    const s2 = part(
      geometries.cone,
      spineMat,
      [side * 0.175, foreH + 0.07, 0],
      [0.013, 0.06, 0.013],
    );
    const s3 = part(
      geometries.cone,
      spineMat,
      [side * 0.175, foreH * 0.35, 0.09],
      [0.013, 0.058, 0.013],
      [Math.PI * 0.5, 0, 0],
    );
    arm.add(shoulder, elbow, forearm, cap, s1, s2, s3);
    upperBody.add(arm);
    return arm;
  };
  const leftArm = makeSideArm(1, 0.08, 0.24);
  const rightArm = makeSideArm(-1, 0.02, 0.27);

  // Sniper eyes + furrowed dark brow + tubular thorn blowgun mouth
  buildEyes(upperBody, {
    y: 0.29,
    z: 0.17,
    spread: 0.078,
    size: 0.046,
    pupilColor: 0x17120a,
    scleraColor: 0xffe46b,
    angry: true,
  });
  upperBody.add(part(geometries.box, darkGreenMat, [0, 0.345, 0.175], [0.21, 0.028, 0.055], [0.14, 0, 0]));

  const mouthTube = group([0, 0.185, 0.175]);
  upperBody.add(mouthTube);
  mouthTube.add(
    part(geometries.cyl, darkGreenMat, [0, 0, 0.04], [0.052, 0.09, 0.052], [Math.PI * 0.5, 0, 0]),
    part(geometries.torus, ribMat, [0, 0, 0.082], [0.046, 0.046, 0.05]),
    part(geometries.cyl, mat(0x111a0e), [0, 0, 0.084], [0.032, 0.02, 0.032], [Math.PI * 0.5, 0, 0]),
    // Tip of loaded golden thorn peeking inside blowgun
    part(geometries.cone, spineMat, [0, 0, 0.095], [0.018, 0.055, 0.018], [Math.PI * 0.5, 0, 0]),
  );
  const mouthTip = group([0, 0, 0.12]);
  mouthTube.add(mouthTip);

  // Red & Gold desert blossom crown on head top
  const crown = group([0, 0.555, 0]);
  upperBody.add(crown);
  const petalRed = mat(0xe63546, { roughness: 0.36 });
  const petalPink = mat(0xff6b7a, { roughness: 0.34 });
  const goldCore = glowMat(0xffcf38, 0.85);
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * TAU;
    const pPivot = group([0, 0, 0], [0, a, 0]);
    pPivot.add(
      part(
        geometries.lowSphere,
        i % 2 === 0 ? petalRed : petalPink,
        [0, 0.028, 0.072],
        [0.042, 0.018, 0.072],
        [-0.38, 0, 0],
      ),
    );
    crown.add(pPivot);
  }
  crown.add(part(geometries.lowSphere, goldCore, [0, 0.036, 0], [0.05, 0.038, 0.05]));

  const headAnchor = group([0, 0.61, 0]);
  upperBody.add(headAnchor);
  const center = group([0, 0.52, 0]);
  root.add(center);

  return {
    root,
    height: 1.1,
    anchors: { mouth: mouthTip, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root, leaves }, ctx, { speed: 2.2, attackPitch: 0.12 });
      const st = parseAnimCtx(ctx, 2.2);
      if (st.dying) return;

      if (st.firing) {
        // High-star snipe telescopes tall cleanly!
        const snipeBoost = st.star >= 3 ? 0.36 + (st.star - 3) * 0.06 : 0.18;
        const env = shotEnvelope(st.frame, 0.42);
        const rise = Math.max(0, env.swell * 0.75 + env.flare * 0.95) * snipeBoost;
        upperBody.position.y = 0.48 + rise;
        teleSleeve.scale.y = 0.25 + (rise / 0.42) * 0.95;
        upperBody.rotation.x = env.recoil * 0.16 - env.swell * 0.12;
        mouthTube.scale.set(1 + env.flare * 0.26, 1 + env.flare * 0.26, 1 + env.recoil * 0.22);
        leftArm.rotation.z = -rise * 0.45;
        rightArm.rotation.z = rise * 0.45;
        crown.rotation.y = st.t * 3.5;
      } else {
        upperBody.position.y = 0.48;
        teleSleeve.scale.y = 0.25;
        upperBody.rotation.x = Math.sin(st.t * 2.2) * 0.03;
        mouthTube.scale.set(1, 1, 1);
        leftArm.rotation.z = Math.sin(st.t * 2.2) * 0.06;
        rightArm.rotation.z = -Math.sin(st.t * 2.2 + 0.6) * 0.06;
        crown.rotation.y = Math.sin(st.t * 0.9) * 0.2;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 8. classic-puff-shroom (小喷菇 — compact cute spotted violet cap, cream stem, short spore snout)
// ---------------------------------------------------------------------------
function buildPuffShroom() {
  const root = group();

  const stemMat = mat(0xf4ead8, { roughness: 0.48 });
  const capMat = mat(0x9353db, { roughness: 0.4, emissive: 0x32125c, emissiveIntensity: 0.18 });
  const spotMat = mat(0xebd9ff, { roughness: 0.36 });
  const gillMat = mat(0xd3b8f7, { roughness: 0.55 });
  const cheekMat = mat(0xe39cf7, { roughness: 0.42 });

  // Tiny mycelium base pads
  for (let i = 0; i < 4; i += 1) {
    const a = i * (TAU / 4) + 0.4;
    root.add(part(geometries.lowSphere, gillMat, [Math.cos(a) * 0.12, 0.02, Math.sin(a) * 0.12], [0.055, 0.022, 0.042], [0, a, 0]));
  }

  const bodyGroup = group([0, 0, 0]);
  root.add(bodyGroup);

  // Chubby cream stem
  const stipe = part(geometries.sphere, stemMat, [0, 0.16, 0], [0.145, 0.165, 0.145]);
  bodyGroup.add(stipe);

  buildEyes(bodyGroup, { y: 0.185, z: 0.13, spread: 0.064, size: 0.038, pupilColor: 0x140d1f });
  bodyGroup.add(
    part(geometries.lowSphere, cheekMat, [0.095, 0.15, 0.115], [0.028, 0.02, 0.02]),
    part(geometries.lowSphere, cheekMat, [-0.095, 0.15, 0.115], [0.028, 0.02, 0.02]),
  );

  // Short puckered spore snout
  const snout = group([0, 0.145, 0.135]);
  bodyGroup.add(snout);
  snout.add(
    part(CUSTOM_GEOS.pipeNozzle, stemMat, [0, 0, 0], [0.046, 0.082, 0.046], [Math.PI * 0.5, 0, 0]),
    part(geometries.torus, mat(0xc79ef2), [0, 0, 0.078], [0.04, 0.04, 0.045]),
    part(geometries.cyl, mat(0x2d144a), [0, 0, 0.072], [0.024, 0.02, 0.024], [Math.PI * 0.5, 0, 0]),
  );
  const mouthTip = group([0, 0, 0.095]);
  snout.add(mouthTip);

  // Spotted plump violet mushroom cap
  const capGroup = group([0, 0.275, -0.01], [-0.08, 0, 0.04]);
  bodyGroup.add(capGroup);
  capGroup.add(
    part(geometries.dome, capMat, [0, 0, 0], [0.245, 0.235, 0.245]),
    part(geometries.cyl, gillMat, [0, 0.012, 0], [0.232, 0.028, 0.232]),
    part(geometries.torus, capMat, [0, 0.015, 0], [0.226, 0.226, 0.08], [Math.PI * 0.5, 0, 0]),
  );

  const spots = [
    [0, 0.215, 0.05, 0.052],
    [0.12, 0.14, 0.11, 0.042],
    [-0.13, 0.13, 0.09, 0.045],
    [0.14, 0.12, -0.1, 0.044],
    [-0.11, 0.15, -0.12, 0.04],
    [0.02, 0.1, -0.19, 0.038],
  ];
  for (const [sx, sy, sz, sr] of spots) {
    capGroup.add(part(geometries.lowSphere, spotMat, [sx, sy, sz], [sr, sr * 0.58, sr]));
  }

  const headAnchor = group([0, 0.25, 0]);
  capGroup.add(headAnchor);
  const center = group([0, 0.26, 0]);
  root.add(center);

  return {
    root,
    height: 0.56,
    anchors: { mouth: mouthTip, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root }, ctx, { speed: 3.4, breathe: 0.048, attackPitch: 0.15 });
      const st = parseAnimCtx(ctx, 3.4);
      if (st.dying) return;

      if (st.firing) {
        const env = shotEnvelope(st.frame, 0.34);
        capGroup.scale.set(1 + env.swell * 0.15 - env.flare * 0.08, 1 - env.swell * 0.12 + env.flare * 0.14, 1 + env.swell * 0.15);
        capGroup.rotation.x = -0.08 + env.recoil * 0.18;
        snout.scale.set(1 + env.flare * 0.3, 1 + env.flare * 0.3, 1 + env.recoil * 0.25);
      } else {
        const jiggle = Math.sin(st.t * 3.4);
        capGroup.scale.set(1 + jiggle * 0.03, 1 - jiggle * 0.03, 1 + jiggle * 0.03);
        capGroup.rotation.x = -0.08 + Math.cos(st.t * 2.7) * 0.04;
        snout.scale.set(1, 1, 1);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 9. classic-sea-shroom (海蘑菇 — turquoise bioluminescent cap, wavy tentacle skirt, spore snout)
// ---------------------------------------------------------------------------
function buildSeaShroom() {
  const root = group();

  const aquaCapMat = mat(0x1ebea6, { roughness: 0.28, emissive: 0x0c6b63, emissiveIntensity: 0.34 });
  const bioSpotMat = glowMat(0x8cfff0, 1.25);
  const gillGlassMat = glassMat(0x6bf7e6, 0.55);
  const stemMat = mat(0xc7faee, { roughness: 0.38 });
  const tentacleMat = mat(0x36cfa9, { roughness: 0.34, emissive: 0x115e4e, emissiveIntensity: 0.22 });
  const tentacleTipMat = glowMat(0x7cfce4, 0.9);

  // Translucent water ripple disc at base
  const rippleRing = part(geometries.torus, gillGlassMat, [0, 0.018, 0], [0.25, 0.25, 0.045], [Math.PI * 0.5, 0, 0]);
  root.add(rippleRing);

  const floatBody = group([0, 0.04, 0]);
  root.add(floatBody);

  // Wavy aquatic tentacle skirts (7 articulated tentacles)
  const tentacles = [];
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * TAU + 0.22;
    const tPivot = group([Math.cos(a) * 0.09, 0.09, Math.sin(a) * 0.09], [0, a, 0]);
    const seg1 = part(geometries.capsule, tentacleMat, [0, -0.02, 0.075], [0.055, 0.09, 0.055], [1.05, 0, 0]);
    const seg2 = part(geometries.cone, tentacleTipMat, [0, -0.055, 0.165], [0.03, 0.1, 0.024], [1.45, 0, 0]);
    tPivot.add(seg1, seg2);
    floatBody.add(tPivot);
    tentacles.push(tPivot);
  }

  // Slender aqua-mint stem
  floatBody.add(part(geometries.cyl, stemMat, [0, 0.22, 0], [0.1, 0.28, 0.1]));
  buildEyes(floatBody, {
    y: 0.255,
    z: 0.095,
    spread: 0.056,
    size: 0.038,
    pupilColor: 0x052829,
    scleraColor: 0xeafffc,
  });

  // Aquatic spore snout
  const snout = group([0, 0.205, 0.095]);
  floatBody.add(snout);
  snout.add(
    part(CUSTOM_GEOS.trumpetSnout, tentacleMat, [0, 0, 0], [0.052, 0.11, 0.052], [Math.PI * 0.5, 0, 0]),
    part(geometries.torus, bioSpotMat, [0, 0, 0.106], [0.045, 0.045, 0.045]),
    part(geometries.cyl, mat(0x063633), [0, 0, 0.09], [0.026, 0.025, 0.026], [Math.PI * 0.5, 0, 0]),
  );
  const mouthTip = group([0, 0, 0.125]);
  snout.add(mouthTip);

  // Turquoise bioluminescent jellyfish-mushroom cap
  const capGroup = group([0, 0.365, -0.01]);
  floatBody.add(capGroup);
  capGroup.add(
    part(geometries.dome, aquaCapMat, [0, 0, 0], [0.255, 0.27, 0.255]),
    part(geometries.torus, gillGlassMat, [0, 0.008, 0], [0.245, 0.245, 0.085], [Math.PI * 0.5, 0, 0]),
  );
  const bioSpots = [
    [0, 0.245, 0.04, 0.046],
    [0.13, 0.16, 0.11, 0.038],
    [-0.13, 0.15, 0.1, 0.04],
    [0.15, 0.13, -0.1, 0.038],
    [-0.12, 0.16, -0.12, 0.036],
    [0, 0.11, -0.2, 0.036],
  ];
  for (const [sx, sy, sz, sr] of bioSpots) {
    capGroup.add(part(geometries.lowSphere, bioSpotMat, [sx, sy, sz], [sr, sr * 0.55, sr]));
  }

  const headAnchor = group([0, 0.28, 0]);
  capGroup.add(headAnchor);
  const center = group([0, 0.36, 0]);
  root.add(center);

  return {
    root,
    height: 0.74,
    anchors: { mouth: mouthTip, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root }, ctx, { speed: 2.4, breathe: 0.032, attackPitch: 0.13 });
      const st = parseAnimCtx(ctx, 2.4);
      if (st.dying) return;

      // Buoyant sea bobbing + undulating tentacles
      floatBody.position.y = 0.04 + Math.sin(st.t * 2.6) * 0.025;
      rippleRing.scale.set(
        0.25 * (1 + Math.sin(st.t * 2.6) * 0.08),
        0.25 * (1 + Math.sin(st.t * 2.6) * 0.08),
        0.045,
      );

      for (let i = 0; i < tentacles.length; i += 1) {
        const tent = tentacles[i];
        const wave = Math.sin(st.t * 3.8 + i * 0.95);
        tent.rotation.x = wave * 0.22 + (st.firing ? 0.26 * Math.sin(st.frame * Math.PI) : 0);
      }

      if (st.firing) {
        const env = shotEnvelope(st.frame, 0.36);
        capGroup.scale.set(1 - env.flare * 0.1 + env.swell * 0.14, 1 + env.flare * 0.16 - env.swell * 0.1, 1 - env.flare * 0.1 + env.swell * 0.14);
        snout.scale.set(1 + env.flare * 0.28, 1 + env.flare * 0.28, 1 + env.recoil * 0.22);
      } else {
        const pulse = Math.sin(st.t * 2.8) * 0.035;
        capGroup.scale.set(1 + pulse, 1 - pulse, 1 + pulse);
        snout.scale.set(1, 1, 1);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 10. classic-scaredy-shroom (胆小菇 — tall skinny stem, oversized droopy cap, ducks on ctx.hiding!)
// ---------------------------------------------------------------------------
function buildScaredyShroom() {
  const root = group();

  const stemMat = mat(0xe9e0f5, { roughness: 0.5 });
  const capMat = mat(0x8244bf, { roughness: 0.44 });
  const spotMat = mat(0xd2aef7, { roughness: 0.4 });
  const browMat = mat(0x3a1c59, { roughness: 0.6 });

  const leaves = buildLeafRing(root, { count: 4, radius: 0.18, length: 0.18, width: 0.1, color: 0x557d4a, tilt: 0.14 });

  // Tall skinny articulated stem (scales down cleanly when hiding)
  const stemVisual = group([0, 0, 0]);
  root.add(stemVisual);
  stemVisual.add(
    part(geometries.cyl, stemMat, [0, 0.3, 0], [0.064, 0.6, 0.064]),
    part(geometries.torus, spotMat, [0, 0.42, 0], [0.072, 0.072, 0.055], [Math.PI * 0.5, 0, 0]),
  );

  // Head + nervous eyes + snout + oversized droopy cap (drops to ground when hiding!)
  const headRig = group([0, 0.54, 0]);
  root.add(headRig);

  // Upper neck face zone
  headRig.add(part(geometries.cyl, stemMat, [0, -0.04, 0], [0.072, 0.16, 0.072]));

  // Big wide nervous eyes + worried outward-slanted brows
  const eyes = buildEyes(headRig, {
    y: -0.015,
    z: 0.068,
    spread: 0.048,
    size: 0.046,
    pupilColor: 0x120a1f,
    scleraColor: 0xffffff,
  });
  for (const side of [-1, 1]) {
    headRig.add(
      part(
        geometries.box,
        browMat,
        [side * 0.052, 0.036, 0.095],
        [0.068, 0.014, 0.02],
        [0.1, 0, -side * 0.34],
      ),
    );
  }

  // Slender long-range spore snout
  const snout = group([0, -0.085, 0.068]);
  headRig.add(snout);
  snout.add(
    part(CUSTOM_GEOS.trumpetSnout, mat(0xc7abeb, { side: T.DoubleSide }), [0, 0, 0], [0.048, 0.145, 0.048], [Math.PI * 0.5, 0, 0]),
    part(geometries.torus, capMat, [0, 0, 0.14], [0.042, 0.042, 0.04]),
    part(geometries.cyl, mat(0x220e38), [0, 0, 0.125], [0.024, 0.02, 0.024], [Math.PI * 0.5, 0, 0]),
  );
  const mouthTip = group([0, 0, 0.16]);
  snout.add(mouthTip);

  // Oversized droopy wizard-bell purple cap
  const capGroup = group([0, 0.02, -0.015], [-0.12, 0, 0.05]);
  headRig.add(capGroup);
  capGroup.add(
    part(CUSTOM_GEOS.droopyCap, capMat, [0, 0, 0], [0.27, 0.34, 0.27]),
    // Curled floppy tip at apex
    part(geometries.cone, capMat, [0.03, 0.34, -0.06], [0.055, 0.13, 0.055], [-0.72, 0, -0.3]),
  );
  for (const [sx, sy, sz, sr] of [
    [0, 0.2, 0.15, 0.042],
    [0.14, 0.12, 0.12, 0.038],
    [-0.15, 0.13, 0.1, 0.04],
    [0.15, 0.14, -0.12, 0.038],
    [-0.13, 0.16, -0.14, 0.036],
  ]) {
    capGroup.add(part(geometries.lowSphere, spotMat, [sx, sy, sz], [sr, sr * 0.6, sr]));
  }

  const headAnchor = group([0, 0.36, 0]);
  capGroup.add(headAnchor);
  const center = group([0, 0.45, 0]);
  root.add(center);

  return {
    root,
    height: 0.94,
    anchors: { mouth: mouthTip, head: headAnchor, center },
    update(ctx) {
      const st = parseAnimCtx(ctx, 3.2);
      if (st.dying) {
        applyCommonPlantMotion({ root, leaves }, ctx);
        return;
      }

      if (st.hiding) {
        // Keep root unscaled vertically so our articulated cap genuinely drops flush onto the ground!
        root.scale.set(1, 1, 1);
        const shiverX = Math.sin(st.t * 26) * 0.012;
        const shiverZ = Math.cos(st.t * 23) * 0.025;
        root.position.set(shiverX, 0, 0);
        root.rotation.set(0.05, 0, shiverZ);

        stemVisual.scale.set(1.18, 0.16, 1.18);
        headRig.position.set(0, 0.06, 0.01);
        snout.visible = false;
        eyes.left.visible = false;
        eyes.right.visible = false;
        capGroup.position.set(0, -0.03, 0);
        capGroup.rotation.set(0.06, 0, shiverZ * 1.2);
        capGroup.scale.set(1.14, 0.96, 1.14);
        return;
      }

      root.position.x = 0;
      snout.visible = true;
      eyes.left.visible = true;
      eyes.right.visible = true;
      applyCommonPlantMotion({ root, leaves }, ctx, { speed: 3.2, sway: 0.065, attackPitch: 0.16 });

      stemVisual.scale.set(1, 1, 1);
      capGroup.position.set(0, 0.02, -0.015);
      capGroup.scale.set(1, 1, 1);

      if (st.firing) {
        const env = shotEnvelope(st.frame, 0.34);
        headRig.position.set(0, 0.56 + env.flare * 0.04, env.recoil * 0.035);
        capGroup.rotation.set(-0.12 - env.recoil * 0.16, 0, 0.05);
        snout.scale.set(1 + env.flare * 0.25, 1 + env.flare * 0.25, 1 + env.recoil * 0.22);
      } else {
        // Nervous idle tremble
        const jitter = Math.sin(st.t * 11) * 0.006;
        headRig.position.set(jitter, 0.54, 0);
        capGroup.rotation.set(-0.12 + Math.sin(st.t * 2.8) * 0.05, 0, 0.05 + Math.cos(st.t * 2.3) * 0.04);
        snout.scale.set(1, 1, 1);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 11. classic-starfruit (杨桃 — plump 3D 5-pointed yellow star with eyes & grin, spins dramatically!)
// ---------------------------------------------------------------------------
function buildStarfruit(entity = {}) {
  const root = group();
  const leaves = buildLeafRing(root, { count: 5, radius: 0.22, length: 0.22, width: 0.13, color: 0x59b835, tilt: 0.14 });

  const starMat = mat(0xf7d631, { roughness: 0.34, metalness: 0.04, emissive: 0x6b5200, emissiveIntensity: 0.14 });
  const ridgeMat = mat(0xd7e838, { roughness: 0.38 });
  const cheekMat = mat(0xff9a4d, { roughness: 0.42 });
  const mouthDarkMat = mat(0x3b1e08, { roughness: 0.65 });
  const toothMat = mat(0xffffff, { roughness: 0.18 });

  // Spinning star pivot perched above leafy calyx
  const starPivot = group([0, 0.43, 0], [-0.14, 0, 0]);
  root.add(starPivot);

  // The real Starfruit shows its star face to the viewer rather than to the lane:
  // actors.js yaws the model ~77° toward the enemy, so counter-turn the star so the
  // board camera (+Z world) still sees the 5-pointed silhouette and face.
  const faceTurn = group();
  starPivot.add(faceTurn);
  const faceYawFor = (dir) => (dir == null ? 0 : (dir >= 0 ? -1.05 : 1.05));
  faceTurn.rotation.y = faceYawFor(entity?.direction);

  const starSpin = group();
  faceTurn.add(starSpin);

  // Sculpted extruded 5-pointed star + plump dorsal/ventral belly domes + 5 carambola ridges
  const extruded = part(CUSTOM_GEOS.starfruitBody, starMat);
  const frontBelly = part(geometries.sphere, starMat, [0, 0, 0.02], [0.175, 0.175, 0.145]);
  const backBelly = part(geometries.sphere, starMat, [0, 0, -0.02], [0.17, 0.17, 0.135]);
  starSpin.add(extruded, frontBelly, backBelly);

  for (let i = 0; i < 5; i += 1) {
    const a = Math.PI * 0.5 + (i * TAU) / 5;
    const tipGroup = group([0, 0, 0], [0, 0, a - Math.PI * 0.5]);
    // Plump carambola rib & glowing star-shot tip pore
    tipGroup.add(
      part(geometries.cone, ridgeMat, [0, 0.18, 0], [0.068, 0.25, 0.115]),
      part(geometries.lowSphere, glowMat(0xfff17a, 0.9), [0, 0.315, 0], [0.022, 0.022, 0.022]),
    );
    starSpin.add(tipGroup);
  }

  // Cute expressive eyes, rosy cheeks & big cheerful grin + tooth on +Z face
  buildEyes(starSpin, { y: 0.048, z: 0.142, spread: 0.068, size: 0.042, pupilColor: 0x1a1206 });
  starSpin.add(
    part(geometries.lowSphere, cheekMat, [0.105, 0.005, 0.13], [0.032, 0.022, 0.02]),
    part(geometries.lowSphere, cheekMat, [-0.105, 0.005, 0.13], [0.032, 0.022, 0.02]),
    // Wide cheerful open grin crescent
    part(geometries.dome, mouthDarkMat, [0, -0.024, 0.138], [0.064, 0.052, 0.035], [Math.PI, 0, 0]),
    // Iconic shiny white Starfruit tooth!
    part(geometries.box, toothMat, [0.018, -0.032, 0.156], [0.026, 0.024, 0.016]),
  );

  const mouthTip = group([0, 0, 0.2]);
  starPivot.add(mouthTip);
  // Five star-shot pores (one per point) for VFX that wants per-direction launch points.
  const pointTips = [];
  for (let i = 0; i < 5; i += 1) {
    const a = Math.PI * 0.5 + (i * TAU) / 5;
    const tipAnchor = group([Math.cos(a) * 0.33, Math.sin(a) * 0.33, 0]);
    faceTurn.add(tipAnchor);
    pointTips.push(tipAnchor);
  }
  const headAnchor = group([0, 0.34, 0]);
  starPivot.add(headAnchor);
  const center = group([0, 0.43, 0]);
  root.add(center);

  return {
    root,
    height: 0.86,
    anchors: { mouth: mouthTip, head: headAnchor, center, points: pointTips },
    update(ctx) {
      applyCommonPlantMotion({ root, leaves }, ctx, { speed: 2.8, sway: 0.05, attackPitch: 0.08 });
      const st = parseAnimCtx(ctx, 2.8);
      if (st.dying) return;
      const dir = ctx.entity?.direction;
      if (dir != null) faceTurn.rotation.y = faceYawFor(dir);

      if (st.firing) {
        // Dramatic multi-axis 3D Starfruit spin!
        const spinTurns = st.casting ? 2 + st.star * 0.5 : 1.5;
        starSpin.rotation.z = -st.frame * TAU * spinTurns;
        starSpin.rotation.y = Math.sin(st.frame * Math.PI) * 0.55;
        starPivot.position.y = 0.43 + Math.sin(st.frame * Math.PI) * 0.09;
        const pop = 1 + Math.sin(st.frame * Math.PI) * 0.12;
        starSpin.scale.setScalar(pop);
      } else {
        starSpin.rotation.z = Math.sin(st.t * 2.2) * 0.12;
        starSpin.rotation.y = Math.sin(st.t * 1.5) * 0.1;
        starPivot.position.y = 0.43 + Math.sin(st.t * 2.8) * 0.022;
        starSpin.scale.setScalar(1);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 12. bloom (爆裂菇 — bioluminescent violet/magenta spore-cap, glowing veins, spore sacs & crown vents)
// ---------------------------------------------------------------------------
function buildBloom() {
  const root = group();

  const darkStipeMat = mat(0x4c2270, { roughness: 0.52 });
  const capDeepMat = mat(0x6d28d9, { roughness: 0.36, emissive: 0x3b0764, emissiveIntensity: 0.32 });
  const veinGlowMat = glowMat(0xe879f9, 1.4);
  const sacGlassMat = glassMat(0xd946ef, 0.58);
  const sacCoreMat = glowMat(0xf0abfc, 1.5);
  const ventRimMat = mat(0x9333ea, { roughness: 0.42 });

  // Bioluminescent mycelium base roots & spore nodules
  const leaves = buildLeafRing(root, { count: 6, radius: 0.25, length: 0.26, width: 0.13, color: 0x581c87, tilt: 0.14 });
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * TAU + 0.3;
    root.add(part(geometries.lowSphere, sacCoreMat, [Math.cos(a) * 0.22, 0.045, Math.sin(a) * 0.22], [0.032, 0.028, 0.032]));
  }

  const bodyGroup = group();
  root.add(bodyGroup);

  // Muscular stipe + 4 pulsing bioluminescent spore sacs around collar
  bodyGroup.add(part(geometries.cyl, darkStipeMat, [0, 0.24, 0], [0.125, 0.46, 0.125]));

  const sacs = [];
  for (let i = 0; i < 4; i += 1) {
    const a = i * (TAU / 4) + Math.PI * 0.25;
    const sacGroup = group([Math.cos(a) * 0.135, 0.31, Math.sin(a) * 0.135]);
    sacGroup.add(
      part(geometries.lowSphere, sacGlassMat, [0, 0, 0], [0.072, 0.082, 0.072]),
      part(geometries.lowSphere, sacCoreMat, [0, 0, 0], [0.044, 0.052, 0.044]),
    );
    bodyGroup.add(sacGroup);
    sacs.push(sacGroup);
  }

  // Glowing amethyst eyes & forward bio-cannon spore nozzle
  buildEyes(bodyGroup, {
    y: 0.34,
    z: 0.125,
    spread: 0.064,
    size: 0.042,
    pupilColor: 0x2e054e,
    glowColor: 0xf5d0fe,
    angry: true,
  });

  const frontNozzle = group([0, 0.245, 0.12]);
  bodyGroup.add(frontNozzle);
  frontNozzle.add(
    part(CUSTOM_GEOS.trumpetSnout, ventRimMat, [0, 0, 0], [0.068, 0.16, 0.068], [Math.PI * 0.5, 0, 0]),
    part(geometries.torus, veinGlowMat, [0, 0, 0.155], [0.058, 0.058, 0.052]),
    part(geometries.lowSphere, sacCoreMat, [0, 0, 0.13], [0.034, 0.034, 0.034]),
  );
  const mouthTip = group([0, 0, 0.18]);
  frontNozzle.add(mouthTip);

  // Spore-cap with glowing radial veins & volcanic crown vents
  const capGroup = group([0, 0.46, 0]);
  bodyGroup.add(capGroup);
  capGroup.add(
    part(geometries.dome, capDeepMat, [0, 0, 0], [0.33, 0.32, 0.33]),
    part(geometries.torus, veinGlowMat, [0, 0.012, 0], [0.318, 0.318, 0.065], [Math.PI * 0.5, 0, 0]),
  );

  // 8 raised glowing bioluminescent veins radiating down the cap
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU;
    const vGroup = group([0, 0, 0], [0, a, 0]);
    vGroup.add(
      part(geometries.capsule, veinGlowMat, [0, 0.15, 0.22], [0.022, 0.19, 0.022], [0.78, 0, 0]),
    );
    capGroup.add(vGroup);
  }

  // Crown vents (central apex crater + 3 side vents)
  const vents = [];
  const ventSpecs = [
    [0, 0.31, 0, 0.075, 0, 0],
    [0, 0.23, 0.19, 0.052, 0.55, 0],
    [0.17, 0.22, -0.09, 0.048, -0.25, -0.48],
    [-0.17, 0.22, -0.09, 0.048, -0.25, 0.48],
  ];
  for (const [vx, vy, vz, vr, rx, rz] of ventSpecs) {
    const v = group([vx, vy, vz], [rx, 0, rz]);
    v.add(
      part(CUSTOM_GEOS.pipeNozzle, ventRimMat, [0, 0, 0], [vr, vr * 1.15, vr]),
      part(geometries.lowSphere, sacCoreMat, [0, vr * 0.85, 0], [vr * 0.58, vr * 0.45, vr * 0.58]),
    );
    capGroup.add(v);
    vents.push(v);
  }

  const headAnchor = group([0, 0.42, 0]);
  capGroup.add(headAnchor);
  const center = group([0, 0.46, 0]);
  root.add(center);

  return {
    root,
    height: 0.92,
    anchors: { mouth: mouthTip, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root, leaves }, ctx, { speed: 2.5, attackPitch: 0.15 });
      const st = parseAnimCtx(ctx, 2.5);
      if (st.dying) return;

      // Heartbeat pulsing of spore sacs & crown vents
      for (let i = 0; i < sacs.length; i += 1) {
        const beat = 1 + Math.sin(st.t * 4.2 + i * 1.1) * 0.14 + (st.firing ? Math.sin(st.frame * Math.PI) * 0.34 : 0);
        sacs[i].scale.setScalar(beat);
      }

      if (st.firing) {
        const env = shotEnvelope(st.frame, 0.4);
        capGroup.scale.set(1 + env.swell * 0.18 - env.flare * 0.08, 1 - env.swell * 0.12 + env.flare * 0.2, 1 + env.swell * 0.18 - env.flare * 0.08);
        frontNozzle.scale.set(1 + env.flare * 0.3, 1 + env.flare * 0.3, 1 + env.recoil * 0.22);
        for (let i = 0; i < vents.length; i += 1) vents[i].scale.setScalar(1 + env.flare * 0.32);
      } else {
        capGroup.scale.set(1, 1, 1);
        frontNozzle.scale.set(1, 1, 1);
        for (let i = 0; i < vents.length; i += 1) vents[i].scale.setScalar(1 + Math.sin(st.t * 3.6 + i) * 0.07);
      }
    },
  };
}

// Helper for lobber catapult arm swing envelope
function lobberSwing(frame) {
  const f = clamp01(frame);
  // 0..0.38: draw arm deep backward; 0.38..0.64: whip forward overhead; 0.64..1.0: rebound home
  if (f < 0.38) {
    const p = smooth01(f / 0.38);
    return { armAngle: -0.62 * p, ammoScale: 1 + 0.08 * p, bodySquash: -0.08 * p };
  }
  if (f < 0.64) {
    const p = smooth01((f - 0.38) / 0.26);
    return { armAngle: -0.62 + 1.68 * p, ammoScale: p < 0.65 ? 1.08 : Math.max(0.01, 1.08 * (1 - (p - 0.65) / 0.35)), bodySquash: 0.1 * Math.sin(p * Math.PI) };
  }
  const p = smooth01((f - 0.64) / 0.36);
  const damped = Math.sin(p * Math.PI * 2) * (1 - p) * 0.12;
  return { armAngle: 1.06 * (1 - p) + damped, ammoScale: smooth01(Math.max(0, (p - 0.25) / 0.75)), bodySquash: 0 };
}

function buildMiniCabbageMesh(scale = 1) {
  const g = group();
  const coreMat = mat(0x9be85f, { roughness: 0.42 });
  const leafMat = mat(0x63b839, { roughness: 0.46 });
  g.add(part(geometries.lowSphere, coreMat, [0, 0, 0], [0.095 * scale, 0.088 * scale, 0.095 * scale]));
  for (let i = 0; i < 4; i += 1) {
    const a = i * (TAU / 4) + 0.35;
    g.add(
      part(
        geometries.dome,
        leafMat,
        [Math.cos(a) * 0.018 * scale, -0.01 * scale, Math.sin(a) * 0.018 * scale],
        [0.098 * scale, 0.092 * scale, 0.072 * scale],
        [0.42, a, 0],
      ),
    );
  }
  return g;
}

// ---------------------------------------------------------------------------
// 13. classic-cabbage-pult (卷心菜投手 — layered cabbage-leaf sphere + spring-leaf catapult arm!)
// ---------------------------------------------------------------------------
function buildCabbagePult() {
  const root = group();
  const leaves = buildLeafRing(root, { count: 6, radius: 0.3, length: 0.28, width: 0.2, color: 0x4b9e32, tilt: 0.14 });

  const bodyGroup = group([0, 0.24, 0]);
  root.add(bodyGroup);

  const coreMat = mat(0x8ee055, { roughness: 0.42 });
  const midLeafMat = mat(0x67bd3b, { roughness: 0.46 });
  const outerLeafMat = mat(0x4ea12b, { roughness: 0.5 });

  // Plump layered cabbage sphere
  bodyGroup.add(part(geometries.sphere, coreMat, [0, 0, 0], [0.255, 0.235, 0.255]));
  // Overlapping sculpted outer cabbage leaves wrapping around sides & back
  for (let i = 0; i < 6; i += 1) {
    const a = Math.PI * 0.35 + (i / 5) * Math.PI * 1.3; // leaves open gap on +Z for face
    const wrap = group([0, -0.03, 0], [0, a, 0]);
    wrap.add(
      part(
        geometries.dome,
        i % 2 === 0 ? midLeafMat : outerLeafMat,
        [0, 0.02, 0.04],
        [0.265, 0.245, 0.22],
        [0.36, 0, 0],
      ),
    );
    bodyGroup.add(wrap);
  }

  // Focused catapult eyes + leafy brow ridge on +Z
  buildEyes(bodyGroup, { y: 0.04, z: 0.23, spread: 0.095, size: 0.048, angry: true });
  bodyGroup.add(part(geometries.torus, midLeafMat, [0, 0.095, 0.19], [0.15, 0.045, 0.06], [0.35, 0, 0]));

  // Overhead spring-leaf catapult arm + leaf basket + 3D mini cabbage
  const armPivot = group([0, 0.18, -0.06]);
  bodyGroup.add(armPivot);

  const stalkMat = mat(0x58b030, { roughness: 0.44 });
  const basketMat = mat(0x74cc45, { roughness: 0.42, side: T.DoubleSide });
  armPivot.add(
    part(CUSTOM_GEOS.pultArm, stalkMat),
    // Coiled spring loop at base of stalk
    part(geometries.torus, stalkMat, [0, 0.08, -0.09], [0.062, 0.062, 0.09], [0, Math.PI * 0.5, 0]),
  );

  const basketGroup = group([0, 0.42, 0.18]);
  armPivot.add(basketGroup);
  basketGroup.add(part(CUSTOM_GEOS.basketBowl, basketMat, [0, -0.03, 0], [0.13, 0.09, 0.15]));

  const ammoCabbage = buildMiniCabbageMesh(1.0);
  ammoCabbage.position.set(0, 0.045, 0);
  basketGroup.add(ammoCabbage);

  const mouthTip = group([0, 0.06, 0.03]);
  basketGroup.add(mouthTip);

  const headAnchor = group([0, 0.34, 0]);
  bodyGroup.add(headAnchor);
  const center = group([0, 0.44, 0]);
  root.add(center);

  return {
    root,
    height: 0.96,
    anchors: { mouth: mouthTip, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root, leaves }, ctx, { speed: 2.4, attackPitch: 0.09 });
      const st = parseAnimCtx(ctx, 2.4);
      if (st.dying) return;

      if (st.firing) {
        const sw = lobberSwing(st.frame);
        armPivot.rotation.x = sw.armAngle;
        ammoCabbage.scale.setScalar(sw.ammoScale);
        bodyGroup.scale.set(1 - sw.bodySquash * 0.5, 1 + sw.bodySquash, 1 - sw.bodySquash * 0.5);
      } else {
        armPivot.rotation.x = Math.sin(st.t * 2.6) * 0.07;
        ammoCabbage.scale.setScalar(1);
        bodyGroup.scale.set(1, 1, 1);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 14. classic-kernel-pult (玉米投手 — textured golden corn-cob body + husk leaves + corn/butter basket!)
// ---------------------------------------------------------------------------
function buildKernelPult() {
  const root = group();

  const huskMat = mat(0x5bb536, { roughness: 0.48 });
  const huskLightMat = mat(0x7ad44e, { roughness: 0.44 });
  const cobMat = mat(0xedb926, { roughness: 0.42 });
  const kernelMat = mat(0xffd84a, { roughness: 0.34 });
  const butterMat = mat(0xffe46b, { roughness: 0.24, emissive: 0x6e5200, emissiveIntensity: 0.14 });

  // Peeling green husk base leaves
  const leaves = buildLeafRing(root, { count: 6, radius: 0.26, length: 0.28, width: 0.17, y: 0.055, color: 0x56ad33, tilt: 0.14 });

  const bodyGroup = group([0, 0.04, 0]);
  root.add(bodyGroup);

  // Upright cradle husk leaves hugging lower cob
  for (let i = 0; i < 5; i += 1) {
    const a = Math.PI * 0.42 + (i / 4) * Math.PI * 1.16;
    const hWrap = group([0, 0.08, 0], [0, a, 0]);
    hWrap.add(
      part(
        geometries.lowSphere,
        i % 2 === 0 ? huskMat : huskLightMat,
        [0, 0.14, 0.18],
        [0.095, 0.19, 0.032],
        [-0.22, 0, 0],
      ),
    );
    bodyGroup.add(hWrap);
  }

  // Tapered golden corn-cob body
  bodyGroup.add(
    part(geometries.cyl, cobMat, [0, 0.27, 0], [0.185, 0.44, 0.185]),
    part(geometries.dome, cobMat, [0, 0.48, 0], [0.175, 0.13, 0.175]),
  );

  // 3D textured rings of individual rounded golden corn kernels
  for (let row = 0; row < 4; row += 1) {
    const ky = 0.14 + row * 0.095;
    const kr = 0.184 - row * 0.005;
    for (let k = 0; k < 10; k += 1) {
      const a = (k / 10) * TAU + (row % 2) * 0.31;
      // Leave clear patch for eyes on upper front
      if (row >= 2 && Math.cos(a - Math.PI * 0.5) > 0.72) continue;
      bodyGroup.add(
        part(
          geometries.lowSphere,
          kernelMat,
          [Math.sin(a) * kr, ky, Math.cos(a) * kr],
          [0.034, 0.038, 0.028],
          [0, a, 0],
        ),
      );
    }
  }

  buildEyes(bodyGroup, { y: 0.36, z: 0.178, spread: 0.078, size: 0.046 });
  // Golden corn-brow ridge
  bodyGroup.add(part(geometries.box, cobMat, [0, 0.415, 0.18], [0.18, 0.024, 0.04], [0.12, 0, 0]));

  // Overhead corn-silk stalk catapult + woven husk basket tossing corn & butter block
  const armPivot = group([0, 0.54, -0.03]);
  bodyGroup.add(armPivot);
  armPivot.add(part(CUSTOM_GEOS.pultArm, huskLightMat, [0, 0, 0], [0.85, 0.88, 0.88]));

  const basketGroup = group([0, 0.37, 0.16]);
  armPivot.add(basketGroup);
  basketGroup.add(part(CUSTOM_GEOS.basketBowl, mat(0xd4a437, { roughness: 0.55, side: T.DoubleSide }), [0, -0.025, 0], [0.11, 0.08, 0.12]));

  // Projectile group inside basket: golden butter block + kernel accent
  const ammoGroup = group([0, 0.045, 0]);
  basketGroup.add(ammoGroup);
  const butterBlock = part(geometries.box, butterMat, [0, 0.01, 0], [0.105, 0.075, 0.095], [0.08, 0.22, -0.06]);
  const butterMelt = part(geometries.cyl, butterMat, [0, -0.022, 0], [0.078, 0.014, 0.078]);
  ammoGroup.add(butterBlock, butterMelt);

  const mouthTip = group([0, 0.055, 0.02]);
  basketGroup.add(mouthTip);

  const headAnchor = group([0, 0.62, 0]);
  bodyGroup.add(headAnchor);
  const center = group([0, 0.46, 0]);
  root.add(center);

  return {
    root,
    height: 0.98,
    anchors: { mouth: mouthTip, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root, leaves }, ctx, { speed: 2.6, attackPitch: 0.1 });
      const st = parseAnimCtx(ctx, 2.6);
      if (st.dying) return;

      if (st.firing) {
        const sw = lobberSwing(st.frame);
        armPivot.rotation.x = sw.armAngle;
        ammoGroup.scale.setScalar(sw.ammoScale);
        butterBlock.rotation.y = 0.22 + st.frame * 1.4;
      } else {
        armPivot.rotation.x = Math.sin(st.t * 2.7) * 0.08;
        ammoGroup.scale.setScalar(1);
        butterBlock.rotation.y = 0.22;
      }
    },
  };
}

function buildStripedMelonMesh({ rindColor, stripeColor, scale = 1, icy = false } = {}) {
  const g = group();
  const rindMat = mat(rindColor, { roughness: icy ? 0.25 : 0.38, metalness: icy ? 0.14 : 0.05 });
  const stripeMat = icy ? glowMat(stripeColor, 0.55) : mat(stripeColor, { roughness: 0.36 });

  g.add(part(geometries.sphere, rindMat, [0, 0, 0], [0.27 * scale, 0.235 * scale, 0.295 * scale]));
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI;
    g.add(
      part(
        geometries.torus,
        stripeMat,
        [0, 0, 0],
        [0.255 * scale, 0.225 * scale, 0.16 * scale],
        [0, a, 0],
      ),
    );
  }
  if (icy) {
    g.add(part(geometries.lowSphere, glassMat(0xc4f7ff, 0.34), [0, 0, 0], [0.285 * scale, 0.25 * scale, 0.31 * scale]));
  }
  return g;
}

// ---------------------------------------------------------------------------
// 15. classic-melon-pult (西瓜投手 — striped watermelon body + heavy wooden/vine trebuchet sling!)
// ---------------------------------------------------------------------------
function buildMelonPult() {
  const root = group();
  const leaves = buildLeafRing(root, { count: 6, radius: 0.33, length: 0.32, width: 0.19, color: 0x388e28, tilt: 0.13 });

  const bodyGroup = group([0, 0.24, 0]);
  root.add(bodyGroup);

  const melonBody = buildStripedMelonMesh({ rindColor: 0x226b29, stripeColor: 0x7ee058, scale: 1.08 });
  bodyGroup.add(melonBody);

  // Heavy artillery eyes & stern dark-green brow
  buildEyes(bodyGroup, { y: 0.05, z: 0.295, spread: 0.105, size: 0.05, angry: true });
  bodyGroup.add(part(geometries.box, mat(0x174d1c), [0, 0.108, 0.295], [0.25, 0.032, 0.06], [0.16, 0, 0]));

  // Heavy timber & braided-vine trebuchet frame + sling holding a 3D melon
  const woodMat = mat(0x6e4b2a, { roughness: 0.68 });
  const vineMat = mat(0x3f962c, { roughness: 0.48 });

  // Twin side A-frame support posts mounted on body flanks
  for (const side of [-1, 1]) {
    bodyGroup.add(
      part(geometries.cyl, woodMat, [side * 0.23, 0.13, -0.06], [0.03, 0.28, 0.03], [-0.18, 0, -side * 0.22]),
      part(geometries.torus, vineMat, [side * 0.19, 0.24, -0.08], [0.038, 0.038, 0.06], [Math.PI * 0.5, 0, 0]),
    );
  }
  // Crossbar axle
  bodyGroup.add(part(geometries.cyl, woodMat, [0, 0.25, -0.08], [0.026, 0.42, 0.026], [0, 0, Math.PI * 0.5]));

  const armPivot = group([0, 0.25, -0.08]);
  bodyGroup.add(armPivot);

  // Heavy twin trebuchet throwing arms + counterweight bulb
  for (const side of [-1, 1]) {
    armPivot.add(
      part(geometries.box, woodMat, [side * 0.085, 0.21, 0.04], [0.036, 0.44, 0.046], [0.22, 0, -side * 0.08]),
    );
  }
  armPivot.add(
    part(geometries.lowSphere, vineMat, [0, -0.08, -0.06], [0.075, 0.065, 0.075]),
    part(geometries.torus, vineMat, [0, 0.16, 0.02], [0.095, 0.045, 0.07], [Math.PI * 0.5, 0, 0]),
  );

  const basketGroup = group([0, 0.43, 0.14]);
  armPivot.add(basketGroup);
  basketGroup.add(
    part(CUSTOM_GEOS.basketBowl, mat(0x593c20, { roughness: 0.65, side: T.DoubleSide }), [0, -0.03, 0], [0.165, 0.105, 0.175]),
    part(geometries.torus, vineMat, [0, 0.03, 0], [0.16, 0.168, 0.065], [Math.PI * 0.5, 0, 0]),
  );

  const ammoMelon = buildStripedMelonMesh({ rindColor: 0x26732d, stripeColor: 0x88eb63, scale: 0.48 });
  ammoMelon.position.set(0, 0.065, 0);
  basketGroup.add(ammoMelon);

  const mouthTip = group([0, 0.08, 0.03]);
  basketGroup.add(mouthTip);

  const headAnchor = group([0, 0.38, 0]);
  bodyGroup.add(headAnchor);
  const center = group([0, 0.48, 0]);
  root.add(center);

  return {
    root,
    height: 1.02,
    anchors: { mouth: mouthTip, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root, leaves }, ctx, { speed: 2.1, breathe: 0.03, attackPitch: 0.11 });
      const st = parseAnimCtx(ctx, 2.1);
      if (st.dying) return;

      if (st.firing) {
        const sw = lobberSwing(st.frame);
        armPivot.rotation.x = sw.armAngle;
        ammoMelon.scale.setScalar(sw.ammoScale);
        bodyGroup.scale.set(1 - sw.bodySquash * 0.55, 1 + sw.bodySquash, 1 - sw.bodySquash * 0.55);
      } else {
        armPivot.rotation.x = Math.sin(st.t * 2.1) * 0.055;
        ammoMelon.scale.setScalar(1);
        bodyGroup.scale.set(1, 1, 1);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 16. classic-winter-melon (冰瓜投手 — frost-blue striped icy melon + crystal sling + frost mist!)
// ---------------------------------------------------------------------------
function buildWinterMelon() {
  const root = group();
  const leaves = buildLeafRing(root, { count: 6, radius: 0.33, length: 0.32, width: 0.19, color: 0x2e8cb0, tilt: 0.13 });

  const crystalGlass = glassMat(0xa8f2ff, 0.6);
  const frostGlow = glowMat(0xb8f7ff, 1.15, 0.78);
  const iceWoodMat = mat(0x3f6482, { roughness: 0.44, metalness: 0.18 });

  // Ground ice crystal shards
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * TAU + 0.25;
    root.add(
      part(geometries.octa, crystalGlass, [Math.cos(a) * 0.28, 0.075, Math.sin(a) * 0.28], [0.038, 0.095, 0.038], [0.22, a, 0.18]),
    );
  }

  const bodyGroup = group([0, 0.245, 0]);
  root.add(bodyGroup);

  const winterBody = buildStripedMelonMesh({ rindColor: 0x1b6ca8, stripeColor: 0xa6f2ff, scale: 1.09, icy: true });
  bodyGroup.add(winterBody);

  buildEyes(bodyGroup, {
    y: 0.052,
    z: 0.3,
    spread: 0.106,
    size: 0.05,
    pupilColor: 0x06253d,
    glowColor: 0xd9fbff,
    angry: true,
  });
  bodyGroup.add(part(geometries.box, mat(0xc2f5ff, { roughness: 0.28 }), [0, 0.11, 0.3], [0.26, 0.032, 0.06], [0.16, 0, 0]));

  // Crystal-rimmed trebuchet support posts & axle
  for (const side of [-1, 1]) {
    bodyGroup.add(
      part(geometries.cyl, iceWoodMat, [side * 0.235, 0.13, -0.06], [0.03, 0.28, 0.03], [-0.18, 0, -side * 0.22]),
      part(geometries.octa, crystalGlass, [side * 0.21, 0.26, -0.08], [0.045, 0.075, 0.045]),
    );
  }
  bodyGroup.add(part(geometries.cyl, iceWoodMat, [0, 0.25, -0.08], [0.026, 0.43, 0.026], [0, 0, Math.PI * 0.5]));

  const armPivot = group([0, 0.25, -0.08]);
  bodyGroup.add(armPivot);
  for (const side of [-1, 1]) {
    armPivot.add(
      part(geometries.box, iceWoodMat, [side * 0.088, 0.21, 0.04], [0.036, 0.44, 0.046], [0.22, 0, -side * 0.08]),
    );
  }
  armPivot.add(part(geometries.octa, crystalGlass, [0, -0.09, -0.06], [0.075, 0.095, 0.075]));

  // Crystal-rimmed sling + icy melon + orbiting frost mist orbs
  const basketGroup = group([0, 0.435, 0.14]);
  armPivot.add(basketGroup);
  basketGroup.add(
    part(CUSTOM_GEOS.basketBowl, crystalGlass, [0, -0.03, 0], [0.17, 0.11, 0.18]),
  );
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU;
    basketGroup.add(
      part(geometries.octa, crystalGlass, [Math.cos(a) * 0.165, 0.04, Math.sin(a) * 0.17], [0.025, 0.058, 0.025], [0, a, 0.25]),
    );
  }

  const ammoMelon = buildStripedMelonMesh({ rindColor: 0x1f78b8, stripeColor: 0xc2f8ff, scale: 0.49, icy: true });
  ammoMelon.position.set(0, 0.065, 0);
  basketGroup.add(ammoMelon);

  // Orbiting frost mist flecks around sling & crown
  const mistRing = group([0, 0.08, 0]);
  basketGroup.add(mistRing);
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * TAU;
    mistRing.add(
      part(geometries.icosa, frostGlow, [Math.cos(a) * 0.22, (i % 2) * 0.04, Math.sin(a) * 0.22], [0.026, 0.026, 0.026]),
    );
  }

  const mouthTip = group([0, 0.08, 0.03]);
  basketGroup.add(mouthTip);

  const headAnchor = group([0, 0.39, 0]);
  bodyGroup.add(headAnchor);
  const center = group([0, 0.49, 0]);
  root.add(center);

  return {
    root,
    height: 1.04,
    anchors: { mouth: mouthTip, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root, leaves }, ctx, { speed: 2.0, breathe: 0.028, attackPitch: 0.1 });
      const st = parseAnimCtx(ctx, 2.0);
      if (st.dying) return;

      mistRing.rotation.y = st.t * 2.4;
      if (st.firing) {
        const sw = lobberSwing(st.frame);
        armPivot.rotation.x = sw.armAngle;
        ammoMelon.scale.setScalar(sw.ammoScale);
        mistRing.scale.setScalar(1 + Math.sin(st.frame * Math.PI) * 0.32);
      } else {
        armPivot.rotation.x = Math.sin(st.t * 2.0) * 0.05;
        ammoMelon.scale.setScalar(1);
        mistRing.scale.setScalar(1);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 17. classic-cob-cannon (玉米加农炮 — twin-wheeled carriage + massive ribbed golden cob barrel & fuse!)
// ---------------------------------------------------------------------------
function buildCobCannon() {
  const root = group();

  const woodMat = mat(0x754f2b, { roughness: 0.65 });
  const ironMat = metalMat(0x525860, 0.34, 0.82);
  const bronzeMat = metalMat(0xb8892d, 0.28, 0.8);
  const huskMat = mat(0x4ea82f, { roughness: 0.46 });
  const huskLightMat = mat(0x70cf48, { roughness: 0.42 });
  const cobMat = mat(0xf2ba24, { roughness: 0.38 });
  const kernelMat = mat(0xffdc52, { roughness: 0.32 });
  const muzzleGlowMat = glowMat(0xffae24, 1.45);
  const sparkMat = glowMat(0xff5514, 1.9);

  const carriage = group();
  root.add(carriage);

  // Twin spoked artillery wheels (x = ±0.28, y = 0.198 so outer tire rests flush at y = 0)
  const wheels = [];
  for (const side of [-1, 1]) {
    const wheel = group([side * 0.28, 0.198, 0.02]);
    // Outer iron tire + wooden rim + hub + 4 crossed spoke bars (= 8 spokes)
    wheel.add(
      part(geometries.torus, ironMat, [0, 0, 0], [0.155, 0.155, 0.095], [0, Math.PI * 0.5, 0]),
      part(geometries.torus, woodMat, [0, 0, 0], [0.138, 0.138, 0.11], [0, Math.PI * 0.5, 0]),
      part(geometries.cyl, bronzeMat, [0, 0, 0], [0.046, 0.09, 0.046], [0, 0, Math.PI * 0.5]),
    );
    for (let s = 0; s < 4; s += 1) {
      wheel.add(
        part(geometries.cyl, woodMat, [0, 0, 0], [0.016, 0.28, 0.016], [(s * Math.PI) / 4, 0, 0]),
      );
    }
    carriage.add(wheel);
    wheels.push(wheel);
  }

  // Heavy axle, timber carriage cheeks, rear recoil trail spades & armored husk-leaf fenders
  carriage.add(
    part(geometries.cyl, ironMat, [0, 0.198, 0.02], [0.032, 0.62, 0.032], [0, 0, Math.PI * 0.5]),
    part(geometries.box, woodMat, [0, 0.19, -0.06], [0.42, 0.09, 0.52], [0.14, 0, 0]),
    // Rear ground-anchored recoil trail spade
    part(geometries.box, woodMat, [0, 0.08, -0.34], [0.34, 0.065, 0.22], [0.35, 0, 0]),
    part(geometries.box, ironMat, [0, 0.03, -0.43], [0.38, 0.045, 0.06]),
  );
  for (const side of [-1, 1]) {
    // Trunnion cheek brackets + curved green husk fenders
    carriage.add(
      part(geometries.box, woodMat, [side * 0.185, 0.28, -0.02], [0.055, 0.16, 0.34]),
      part(
        geometries.lowSphere,
        huskMat,
        [side * 0.23, 0.25, -0.04],
        [0.05, 0.11, 0.28],
        [0.12, side * 0.08, -side * 0.25],
      ),
    );
  }

  // Elevating trunnion pivot + recoiling barrel slide
  const trunnionPivot = group([0, 0.34, -0.03], [-0.22, 0, 0]);
  carriage.add(trunnionPivot);

  const barrelSlide = group();
  trunnionPivot.add(barrelSlide);

  // Massive ribbed golden corn-cob cannon barrel pointing +Z (pitched up by trunnionPivot)
  barrelSlide.add(
    // Main cob barrel
    part(geometries.cyl, cobMat, [0, 0, 0.08], [0.165, 0.72, 0.165], [Math.PI * 0.5, 0, 0]),
    // Rounded golden cob breech (-Z)
    part(geometries.sphere, cobMat, [0, 0, -0.27], [0.168, 0.168, 0.15]),
    // Bronze reinforcing artillery bands
    part(geometries.torus, bronzeMat, [0, 0, -0.08], [0.168, 0.168, 0.08]),
    part(geometries.torus, bronzeMat, [0, 0, 0.22], [0.162, 0.162, 0.08]),
    // Flared cannon muzzle collar & glowing energy bore (+Z)
    part(CUSTOM_GEOS.pipeNozzle, bronzeMat, [0, 0, 0.34], [0.185, 0.17, 0.185], [Math.PI * 0.5, 0, 0]),
    part(geometries.torus, ironMat, [0, 0, 0.495], [0.165, 0.165, 0.09]),
    part(geometries.cyl, mat(0x1f1406), [0, 0, 0.45], [0.115, 0.09, 0.115], [Math.PI * 0.5, 0, 0]),
  );

  const muzzleCore = part(geometries.lowSphere, muzzleGlowMat, [0, 0, 0.44], [0.095, 0.095, 0.055]);
  barrelSlide.add(muzzleCore);

  // Green husk breech cradle wrapping the back half of the cob barrel
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU + 0.25;
    barrelSlide.add(
      part(
        geometries.lowSphere,
        i % 2 === 0 ? huskMat : huskLightMat,
        [Math.cos(a) * 0.155, Math.sin(a) * 0.155, -0.11],
        [0.068, 0.068, 0.24],
        [0, 0, a],
      ),
    );
  }

  // 3D golden corn kernel rings along exposed forward cob barrel
  for (const kz of [0.0, 0.1, 0.31]) {
    for (let k = 0; k < 10; k += 1) {
      const a = (k / 10) * TAU + kz * 3;
      barrelSlide.add(
        part(
          geometries.lowSphere,
          kernelMat,
          [Math.cos(a) * 0.166, Math.sin(a) * 0.166, kz],
          [0.032, 0.032, 0.038],
        ),
      );
    }
  }

  // Fierce commander eyes perched atop the barrel crest
  buildEyes(barrelSlide, { y: 0.165, z: 0.06, spread: 0.075, size: 0.044, angry: true });

  // Tail fuse (-Z) + flickering spark
  const fuseGroup = group([0, 0.02, -0.41]);
  barrelSlide.add(fuseGroup);
  fuseGroup.add(
    part(geometries.cyl, mat(0xd9c29c), [0, 0.035, -0.05], [0.018, 0.12, 0.018], [-0.85, 0, 0]),
  );
  const fuseSpark = part(geometries.octa, sparkMat, [0, 0.078, -0.095], [0.042, 0.042, 0.042]);
  fuseGroup.add(fuseSpark);

  const mouthTip = group([0, 0, 0.53]);
  barrelSlide.add(mouthTip);

  const headAnchor = group([0, 0.72, 0]);
  carriage.add(headAnchor);
  const center = group([0, 0.42, 0]);
  root.add(center);

  return {
    root,
    height: 1.07,
    anchors: { mouth: mouthTip, head: headAnchor, center },
    update(ctx) {
      const st = parseAnimCtx(ctx, 2.2);
      if (st.dying) {
        applyCommonPlantMotion({ root }, ctx);
        return;
      }

      // Fuse spark always flickers lively (multiply by base 0.042 mesh radius!)
      const flicker = 0.85 + Math.sin(st.t * 21) * 0.28;
      fuseSpark.scale.setScalar(0.042 * flicker * (st.firing ? 1.65 : 1));
      fuseSpark.rotation.set(st.t * 5, st.t * 7, 0);

      if (st.firing) {
        // Dramatic upward elevation pitch on attack/cast + axial barrel kickback recoil!
        const f = st.frame;
        const elevate = f < 0.46 ? smooth01(f / 0.46) : 1 - smooth01((f - 0.46) / 0.54) * 0.75;
        const kick = f >= 0.42 && f < 0.82 ? Math.sin(((f - 0.42) / 0.4) * Math.PI) : 0;

        trunnionPivot.rotation.x = -0.22 - elevate * (st.casting ? 0.64 : 0.44);
        barrelSlide.position.z = -kick * 0.13;
        const mScale = 1 + elevate * 0.4 + kick * 0.45;
        muzzleCore.scale.set(0.095 * mScale, 0.095 * mScale, 0.055 * mScale);
        carriage.position.z = -kick * 0.045;
        carriage.rotation.x = -kick * 0.08;
        for (let i = 0; i < wheels.length; i += 1) wheels[i].rotation.x = -kick * 0.35;
      } else {
        trunnionPivot.rotation.x = -0.22 + Math.sin(st.t * 2.2) * 0.035;
        barrelSlide.position.z = 0;
        const mIdle = 0.9 + Math.sin(st.t * 3.5) * 0.12;
        muzzleCore.scale.set(0.095 * mIdle, 0.095 * mIdle, 0.055 * mIdle);
        carriage.position.z = 0;
        carriage.rotation.x = 0;
        const roll = st.moving ? st.t * 5.5 : Math.sin(st.t * 2.2) * 0.08;
        for (let i = 0; i < wheels.length; i += 1) wheels[i].rotation.x = roll;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 18. classic-cattail (香蒲 — floating 3D lily-pad base, green cat-ear hood, whiskers, brown cattail spike tail!)
// ---------------------------------------------------------------------------
function buildCattail() {
  const root = group();

  const padMat = mat(0x46ad35, { roughness: 0.44 });
  const padRimMat = mat(0x6bd152, { roughness: 0.42 });
  const hoodMat = mat(0x5ac240, { roughness: 0.44 });
  const faceCreamMat = mat(0xeaf7d5, { roughness: 0.46 });
  const pinkMat = mat(0xf48fb1, { roughness: 0.38 });
  const whiskerMat = mat(0xf7fff0, { roughness: 0.3 });
  const reedMat = mat(0x4ba332, { roughness: 0.48 });
  const cattailBrownMat = mat(0x6e3d21, { roughness: 0.68 });
  const thornRedMat = glowMat(0xff4d6d, 0.95);

  const floatPad = group([0, 0.025, 0]);
  root.add(floatPad);

  // Floating 3D notched Lily-pad + radial leaf veins + tiny pink lotus bud accent
  floatPad.add(part(CUSTOM_GEOS.lilyPad, padMat));
  for (let i = 0; i < 6; i += 1) {
    const a = -Math.PI * 0.35 + (i / 5) * Math.PI * 1.4;
    floatPad.add(
      part(
        geometries.box,
        padRimMat,
        [Math.cos(a) * 0.19, 0.026, Math.sin(a) * 0.19],
        [0.016, 0.008, 0.31],
        [0, -a + Math.PI * 0.5, 0],
      ),
    );
  }
  // Tiny pink lotus flower bud on front-left edge of pad
  const bud = group([-0.29, 0.045, 0.16]);
  bud.add(
    part(geometries.cone, pinkMat, [0, 0.03, 0], [0.038, 0.065, 0.038]),
    part(geometries.torus, padRimMat, [0, 0.005, 0], [0.042, 0.042, 0.04], [Math.PI * 0.5, 0, 0]),
  );
  floatPad.add(bud);

  // Cozy cat-plant torso & paws sitting on lily-pad
  const catBody = group([0, 0.03, 0.02]);
  floatPad.add(catBody);
  catBody.add(
    part(geometries.sphere, hoodMat, [0, 0.13, -0.03], [0.21, 0.16, 0.23]),
    // Cute front leaf-paws
    part(geometries.lowSphere, padRimMat, [0.095, 0.045, 0.175], [0.056, 0.038, 0.068]),
    part(geometries.lowSphere, padRimMat, [-0.095, 0.045, 0.175], [0.056, 0.038, 0.068]),
  );

  // Cat head in green cat-ear hood
  const catHead = group([0, 0.28, 0.05]);
  catBody.add(catHead);
  catHead.add(
    part(geometries.sphere, hoodMat, [0, 0.01, -0.01], [0.195, 0.178, 0.19]),
    // Cream-jade cat face opening inside hood
    part(geometries.sphere, faceCreamMat, [0, -0.005, 0.055], [0.15, 0.135, 0.14]),
  );

  // Perked 3D triangular cat ears with pink inner ears
  const ears = [];
  for (const side of [-1, 1]) {
    const ear = group([side * 0.13, 0.145, 0.01], [0.08, 0, -side * 0.28]);
    ear.add(
      part(geometries.cone, hoodMat, [0, 0.055, 0], [0.068, 0.13, 0.048]),
      part(geometries.cone, pinkMat, [0, 0.048, 0.022], [0.038, 0.085, 0.024]),
    );
    catHead.add(ear);
    ears.push(ear);
  }

  // Cute cat eyes, pink button nose, smile & 4 3D whiskers
  buildEyes(catHead, {
    y: 0.02,
    z: 0.172,
    spread: 0.068,
    size: 0.042,
    pupilColor: 0x162412,
    scleraColor: 0xf7ffe6,
  });
  catHead.add(
    part(geometries.cone, pinkMat, [0, -0.016, 0.195], [0.022, 0.02, 0.018], [Math.PI, 0, 0]),
    part(geometries.torus, mat(0x2c4a22), [0.018, -0.032, 0.186], [0.018, 0.014, 0.02], [Math.PI, 0, 0]),
    part(geometries.torus, mat(0x2c4a22), [-0.018, -0.032, 0.186], [0.018, 0.014, 0.02], [Math.PI, 0, 0]),
  );
  for (const side of [-1, 1]) {
    for (const [wy, wzRot] of [
      [-0.01, side * 0.14],
      [-0.032, -side * 0.12],
    ]) {
      catHead.add(
        part(
          geometries.cyl,
          whiskerMat,
          [side * 0.155, wy, 0.165],
          [0.006, 0.13, 0.006],
          [0, -side * 0.22, Math.PI * 0.5 + wzRot],
        ),
      );
    }
  }

  // Swaying brown cattail spike tail arching up over crown to shoot homing thorns!
  const tailBase = group([0, 0.13, -0.19], [0.22, 0, 0]);
  catBody.add(tailBase);
  tailBase.add(part(geometries.cyl, reedMat, [0, 0.16, -0.03], [0.024, 0.34, 0.024], [-0.22, 0, 0]));

  const tailMid = group([0, 0.32, -0.07], [0.58, 0, 0]);
  tailBase.add(tailMid);
  tailMid.add(
    part(geometries.cyl, reedMat, [0, 0.11, 0], [0.022, 0.22, 0.022]),
    // Plush velvet-brown cattail cylinder spike
    part(geometries.capsule, cattailBrownMat, [0, 0.26, 0], [0.095, 0.15, 0.095]),
    // Golden-red thorn spike tip at top of cattail
    part(geometries.cone, thornRedMat, [0, 0.42, 0], [0.028, 0.11, 0.028]),
    // Side armed thorns ready to launch
    part(geometries.cone, thornRedMat, [0.052, 0.29, 0.03], [0.015, 0.055, 0.015], [0.4, 0, -0.8]),
    part(geometries.cone, thornRedMat, [-0.052, 0.26, 0.03], [0.015, 0.055, 0.015], [0.4, 0, 0.8]),
  );

  const mouthTip = group([0, 0.45, 0.02]);
  tailMid.add(mouthTip);

  const headAnchor = group([0, 0.24, 0]);
  catHead.add(headAnchor);
  const center = group([0, 0.36, 0]);
  root.add(center);

  return {
    root,
    height: 0.82,
    anchors: { mouth: mouthTip, head: headAnchor, center },
    update(ctx) {
      const st = parseAnimCtx(ctx, 2.6);
      if (st.dying) {
        applyCommonPlantMotion({ root }, ctx);
        return;
      }

      // Gentle floating lily-pad water rock
      floatPad.position.y = 0.025 + Math.sin(st.t * 2.4) * 0.018;
      floatPad.rotation.z = Math.sin(st.t * 1.9) * 0.04;
      floatPad.rotation.x = Math.cos(st.t * 2.1) * 0.035;

      // Cute cat ear twitches
      ears[0].rotation.z = 0.28 + Math.max(0, Math.sin(st.t * 4.7)) * 0.12;
      ears[1].rotation.z = -0.28 - Math.max(0, Math.sin(st.t * 3.9 + 1.4)) * 0.12;

      if (st.firing) {
        // Double thorn-flick whip of the cattail spike overhead!
        const flick = Math.sin(st.frame * TAU * 2);
        const whip = Math.sin(st.frame * Math.PI);
        tailBase.rotation.x = 0.22 + whip * 0.35 + flick * 0.18;
        tailMid.rotation.x = 0.58 + whip * 0.52 + flick * 0.25;
        tailMid.rotation.z = Math.cos(st.frame * TAU) * 0.16;
        catHead.rotation.x = -whip * 0.08;
      } else {
        tailBase.rotation.x = 0.22 + Math.sin(st.t * 2.6) * 0.08;
        tailBase.rotation.z = Math.sin(st.t * 2.2) * 0.14;
        tailMid.rotation.x = 0.58 + Math.cos(st.t * 2.6) * 0.1;
        tailMid.rotation.z = Math.sin(st.t * 2.2 - 0.7) * 0.18;
        catHead.rotation.set(Math.sin(st.t * 2.5) * 0.035, Math.sin(st.t * 1.6) * 0.07, 0);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 19. classic-gloom-shroom (忧郁菇 — wide stout purple cap studded with 8 radial 3D pipe nozzles!)
// ---------------------------------------------------------------------------
function buildGloomShroom() {
  const root = group();

  const trunkMat = mat(0xd8c8eb, { roughness: 0.52 });
  const capMat = mat(0x7638b5, { roughness: 0.42, emissive: 0x260c47, emissiveIntensity: 0.2 });
  const nozzleMat = mat(0x9353d3, { roughness: 0.38, side: T.DoubleSide });
  const rimMat = mat(0xc094f5, { roughness: 0.36 });
  const fumeCoreMat = glowMat(0xd982ff, 1.25);
  const darkSpotMat = mat(0x4c1d7a, { roughness: 0.48 });

  // Broad sturdy base folds
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU;
    root.add(
      part(geometries.lowSphere, trunkMat, [Math.cos(a) * 0.18, 0.035, Math.sin(a) * 0.18], [0.095, 0.04, 0.08], [0, a, 0]),
    );
  }

  const bodyGroup = group();
  root.add(bodyGroup);

  // Stout mushroom trunk + puffed cheeks
  bodyGroup.add(
    part(geometries.cyl, trunkMat, [0, 0.2, 0], [0.225, 0.38, 0.225]),
    part(geometries.lowSphere, trunkMat, [0.135, 0.18, 0.175], [0.09, 0.075, 0.08]),
    part(geometries.lowSphere, trunkMat, [-0.135, 0.18, 0.175], [0.09, 0.075, 0.08]),
  );

  // Heavy-lidded gloomy/determined eyes on front trunk
  buildEyes(bodyGroup, {
    y: 0.255,
    z: 0.205,
    spread: 0.09,
    size: 0.05,
    pupilColor: 0x1a0b2e,
    sleepy: true,
    angry: true,
  });

  // Wide stout purple cap
  const capGroup = group([0, 0.37, 0]);
  bodyGroup.add(capGroup);
  capGroup.add(
    part(geometries.dome, capMat, [0, 0, 0], [0.37, 0.39, 0.37]),
    part(geometries.torus, darkSpotMat, [0, 0.015, 0], [0.35, 0.35, 0.09], [Math.PI * 0.5, 0, 0]),
    // Top central fume vent dome
    part(geometries.lowSphere, darkSpotMat, [0, 0.37, 0], [0.11, 0.045, 0.11]),
  );

  // 8 Radial 3D Pipe Nozzles studded evenly around the cap rim (i=0 faces straight +Z!)
  const nozzles = [];
  let frontMouthTip = null;
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * TAU;
    const dirX = Math.sin(angle);
    const dirZ = Math.cos(angle);
    const baseR = 0.295;
    const nGroup = group([dirX * baseR, 0.125, dirZ * baseR], [0, angle, 0]);

    nGroup.add(
      part(
        CUSTOM_GEOS.pipeNozzle,
        nozzleMat,
        [0, 0, 0],
        [0.078, 0.155, 0.078],
        [Math.PI * 0.5 - 0.1, 0, 0],
      ),
      part(geometries.torus, rimMat, [0, 0.015, 0.148], [0.07, 0.07, 0.055], [-0.1, 0, 0]),
      part(geometries.cyl, fumeCoreMat, [0, 0.012, 0.125], [0.042, 0.025, 0.042], [Math.PI * 0.5 - 0.1, 0, 0]),
    );

    if (i === 0) {
      frontMouthTip = group([0, 0.016, 0.17]);
      nGroup.add(frontMouthTip);
    }

    capGroup.add(nGroup);
    nozzles.push({ nGroup, dirX, dirZ, baseR });
  }

  const headAnchor = group([0, 0.44, 0]);
  capGroup.add(headAnchor);
  const center = group([0, 0.42, 0]);
  root.add(center);

  return {
    root,
    height: 0.84,
    anchors: { mouth: frontMouthTip, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root }, ctx, { speed: 2.3, breathe: 0.045, sway: 0.04, attackPitch: 0.06 });
      const st = parseAnimCtx(ctx, 2.3);
      if (st.dying) return;

      if (st.firing) {
        // Multi-wave 360-degree bellows pump: cap squashes while all 8 radial pipes flare & puff outward!
        const puff = Math.abs(Math.sin(st.frame * Math.PI * 2));
        capGroup.scale.set(1 + puff * 0.11, 1 - puff * 0.1, 1 + puff * 0.11);
        for (let i = 0; i < nozzles.length; i += 1) {
          const { nGroup, dirX, dirZ, baseR } = nozzles[i];
          const push = baseR + puff * 0.052;
          nGroup.position.set(dirX * push, 0.125, dirZ * push);
          nGroup.scale.set(1 + puff * 0.32, 1 + puff * 0.32, 1 + puff * 0.24);
        }
      } else {
        capGroup.scale.set(1, 1, 1);
        for (let i = 0; i < nozzles.length; i += 1) {
          const { nGroup, dirX, dirZ, baseR } = nozzles[i];
          const breath = 1 + Math.sin(st.t * 2.8 + i * 0.8) * 0.05;
          nGroup.position.set(dirX * baseR, 0.125, dirZ * baseR);
          nGroup.scale.set(breath, breath, 1);
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Shared rig layer for every ranged plant:
//  - `muzzle` anchor = exact projectile spawn point (barrel tip / pult basket / spike),
//    so actors.js shot lookup (muzzle -> mouth -> head) lands on the animated launch point.
//  - hit flinch: a drop in ctx.hpRatio (or action 'hit') triggers a short recoil wobble.
//  - root transform is restored every frame so effects never accumulate.
// ---------------------------------------------------------------------------
const HIT_DURATION = 0.3;
// Bloom fires its spore shells from the crown vents, which is its `head` anchor.
const MUZZLE_FROM_HEAD = new Set(['bloom']);

function withRangedRig(id, builder) {
  return (entity = {}) => {
    const model = builder(entity);
    const { root } = model;
    root.name = `plant3d:${id}`;
    const anchors = model.anchors ?? (model.anchors = {});
    if (!anchors.muzzle) {
      anchors.muzzle = MUZZLE_FROM_HEAD.has(id) ? (anchors.head ?? anchors.mouth) : anchors.mouth;
    }
    for (const [name, anchor] of Object.entries(anchors)) {
      if (anchor?.isObject3D && !anchor.name) anchor.name = `${id}:${name}`;
    }
    const basePos = root.position.clone();
    const baseRot = root.rotation.clone();
    const baseScale = root.scale.clone();
    const inner = model.update;
    let lastHp = null;
    let hitAt = -Infinity;

    model.update = function update(ctx = {}) {
      root.position.copy(basePos);
      root.rotation.copy(baseRot);
      root.scale.copy(baseScale);
      inner.call(this, ctx);

      const dying = ctx.action === 'death' || Boolean(ctx.dead);
      const t = ctx.visualTime ?? ctx.time ?? 0;
      const hp = ctx.hpRatio;
      if (Number.isFinite(hp)) {
        if (lastHp !== null && hp < lastHp - 0.002) hitAt = t;
        lastHp = hp;
      }
      if (ctx.action === 'hit' || ctx.hit) hitAt = t;
      if (dying) return;
      const age = t - hitAt;
      if (age >= 0 && age < HIT_DURATION) {
        const p = age / HIT_DURATION;
        const k = Math.sin(p * Math.PI) * (1 - p * 0.6);
        // Knocked back away from the facing direction (+Z), squashed, with a quick shiver.
        root.rotation.x -= k * 0.2;
        root.rotation.z += Math.sin(age * 55) * k * 0.06;
        root.scale.x *= 1 + k * 0.06;
        root.scale.z *= 1 + k * 0.06;
        root.scale.y *= 1 - k * 0.09;
      }
    };
    model.flinch = (time) => {
      hitAt = time;
    };
    return model;
  };
}

const BUILDERS = {
  pea: buildPea,
  frost: buildFrost,
  'classic-repeater': buildRepeater,
  'classic-gatling-pea': buildGatlingPea,
  'classic-threepeater': buildThreepeater,
  'classic-split-pea': buildSplitPea,
  'classic-cactus': buildCactus,
  'classic-puff-shroom': buildPuffShroom,
  'classic-sea-shroom': buildSeaShroom,
  'classic-scaredy-shroom': buildScaredyShroom,
  'classic-starfruit': buildStarfruit,
  bloom: buildBloom,
  'classic-cabbage-pult': buildCabbagePult,
  'classic-kernel-pult': buildKernelPult,
  'classic-melon-pult': buildMelonPult,
  'classic-winter-melon': buildWinterMelon,
  'classic-cob-cannon': buildCobCannon,
  'classic-cattail': buildCattail,
  'classic-gloom-shroom': buildGloomShroom,
};

export const RANGED_PLANT_IDS = Object.freeze(Object.keys(BUILDERS));

export const MODELS = Object.fromEntries(
  Object.entries(BUILDERS).map(([id, builder]) => [id, withRangedRig(id, builder)]),
);

registerCharacterModels(MODELS);

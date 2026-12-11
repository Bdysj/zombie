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
const clamp01 = (v) => T.MathUtils.clamp(v, 0, 1);
const smooth01 = (v) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

function parseCtx(ctx = {}, entity = {}) {
  const time = Number.isFinite(ctx.visualTime)
    ? ctx.visualTime
    : Number.isFinite(ctx.time)
      ? ctx.time
      : 0;
  const action = ctx.action || 'idle';
  const attacking = Boolean(ctx.attacking || action === 'attack' || action === 'battle-attack');
  const casting = Boolean(ctx.casting || action === 'cast' || action === 'skill');
  const moving = Boolean(ctx.moving || action === 'walk' || action === 'run');
  const hiding = Boolean(ctx.hiding || action === 'hide');
  const dying = Boolean(ctx.dead || action === 'death');
  const frame = Number.isFinite(ctx.frame) ? clamp01(ctx.frame) : (time * 1.85) % 1;
  const star = Number.isFinite(ctx.star) ? ctx.star : (entity?.star ?? ctx.entity?.star ?? 1);
  const hpRatio = Number.isFinite(ctx.hpRatio) ? clamp01(ctx.hpRatio) : 1;
  return { time, action, attacking, casting, active: attacking || casting, moving, hiding, dying, frame, star, hpRatio };
}

// Watertight tapered & optionally ribbed curved 3D tube built on Three.js Frenet frames.
function makeTaperedTube(points, radiusFn, tubularSegments = 26, radialSegments = 14, ribCount = 0, ribAmp = 0) {
  const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(p[0], p[1], p[2])));
  const geo = new T.TubeGeometry(curve, tubularSegments, 1, radialSegments, false);
  const pos = geo.attributes.position;
  const center = new T.Vector3();
  const vertex = new T.Vector3();
  const ringStride = radialSegments + 1;

  for (let i = 0; i <= tubularSegments; i += 1) {
    const u = i / tubularSegments;
    curve.getPointAt(u, center);
    const endPinch = i === 0 || i === tubularSegments ? 0.002 : 1;
    const baseR = Math.max(0.0015, radiusFn(u) * endPinch);
    for (let j = 0; j <= radialSegments; j += 1) {
      const idx = i * ringStride + j;
      const theta = (j / radialSegments) * TAU;
      const rib = ribCount > 0 ? 1 + ribAmp * Math.cos(ribCount * theta) : 1;
      vertex.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(baseR * rib).add(center);
      pos.setXYZ(idx, vertex.x, vertex.y, vertex.z);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function makeTriPrismGeo() {
  const shape = new T.Shape();
  shape.moveTo(0, 0.58);
  shape.lineTo(-0.52, -0.42);
  shape.lineTo(0.52, -0.42);
  shape.closePath();
  const geo = new T.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -0.5);
  geo.computeVertexNormals();
  return geo;
}

function makeBladeFinGeo() {
  const shape = new T.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.18, 0.24, 0.14, 0.62);
  shape.quadraticCurveTo(0.08, 0.92, -0.08, 1.08);
  shape.quadraticCurveTo(-0.02, 0.72, -0.05, 0.36);
  shape.quadraticCurveTo(-0.07, 0.14, 0, 0);
  const geo = new T.ExtrudeGeometry(shape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.018);
  geo.computeVertexNormals();
  return geo;
}

function makePearSquashGeo() {
  const profile = [
    [0.001, 0.0],
    [0.24, 0.02],
    [0.39, 0.12],
    [0.43, 0.25],
    [0.39, 0.41],
    [0.31, 0.56],
    [0.27, 0.71],
    [0.24, 0.84],
    [0.16, 0.93],
    [0.06, 0.975],
    [0.001, 0.99],
  ].map(([r, y]) => new T.Vector2(r, y));
  const geo = new T.LatheGeometry(profile, 24);
  geo.computeVertexNormals();
  return geo;
}

const CUSTOM_GEO = Object.freeze({
  triPrism: makeTriPrismGeo(),
  gemDome: new T.SphereGeometry(1, 8, 4, 0, TAU, 0, Math.PI * 0.5),
  bladeFin: makeBladeFinGeo(),
  pearSquash: makePearSquashGeo(),
  vineCoil: makeTaperedTube(
    [
      [0.0, 0.03, -0.02],
      [0.25, 0.08, 0.16],
      [0.04, 0.14, 0.27],
      [-0.24, 0.2, 0.08],
      [-0.14, 0.27, -0.22],
      [0.18, 0.34, -0.16],
      [0.19, 0.42, 0.12],
      [-0.05, 0.5, 0.08],
      [-0.04, 0.61, -0.04],
      [0.0, 0.7, 0.04],
    ],
    (u) => 0.095 - u * 0.032,
    36,
    12,
  ),
  chomperStalk: makeTaperedTube(
    [
      [0, 0.01, 0],
      [0, 0.18, -0.08],
      [0, 0.38, -0.15],
      [0, 0.58, -0.07],
      [0, 0.73, 0.05],
    ],
    (u) => 0.125 - u * 0.035,
    22,
    14,
  ),
  chiliBody: makeTaperedTube(
    [
      [0.07, 0.04, -0.16],
      [-0.03, 0.14, -0.08],
      [-0.05, 0.32, 0.02],
      [-0.01, 0.54, 0.06],
      [0.01, 0.76, 0.03],
      [0.0, 0.93, 0.0],
      [0.0, 0.98, -0.01],
    ],
    (u) => {
      if (u < 0.08) return 0.022 + u * 0.55;
      if (u > 0.9) return 0.21 * (1 - (u - 0.9) / 0.105);
      return 0.065 + Math.pow(u, 0.72) * 0.17;
    },
    30,
    18,
    6,
    0.055,
  ),
  chiliStem: makeTaperedTube(
    [
      [0, 0.94, 0],
      [0.01, 1.04, -0.02],
      [0.06, 1.11, -0.07],
      [0.11, 1.12, -0.11],
    ],
    (u) => 0.046 * (1 - u * 0.58),
    14,
    10,
  ),
  cherryStemL: makeTaperedTube(
    [
      [-0.23, 0.49, 0.02],
      [-0.19, 0.68, 0.01],
      [-0.09, 0.81, 0.0],
      [0.0, 0.85, 0.0],
    ],
    (u) => 0.032 - u * 0.008,
    16,
    10,
  ),
  cherryStemR: makeTaperedTube(
    [
      [0.24, 0.45, -0.02],
      [0.2, 0.65, -0.01],
      [0.09, 0.8, 0.0],
      [0.0, 0.85, 0.0],
    ],
    (u) => 0.03 - u * 0.008,
    16,
    10,
  ),
  kelpTentacle: makeTaperedTube(
    [
      [0, 0, 0],
      [0.04, 0.16, 0.05],
      [-0.05, 0.34, 0.09],
      [0.04, 0.52, 0.04],
      [-0.02, 0.68, 0.1],
      [0.02, 0.8, 0.15],
    ],
    (u) => 0.058 * (1 - u * 0.75),
    22,
    10,
  ),
});

function makeAnchors(mouthParent, mouthPos, headParent, headPos, centerParent, centerPos) {
  const mouth = group(mouthPos);
  const head = group(headPos);
  const center = group(centerPos);
  mouthParent.add(mouth);
  headParent.add(head);
  centerParent.add(center);
  return { mouth, head, center };
}

// 1. nut — 坚果守卫
function buildNut(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const leaves = buildLeafRing(body, {
    count: 5,
    radius: 0.28,
    length: 0.27,
    width: 0.16,
    y: 0.025,
    color: 0x629e38,
    tilt: 0.15,
  });

  const shellPivot = group([0, 0.45, 0]);
  body.add(shellPivot);

  const walnutMat = mat(0xc98a3e, { roughness: 0.56, metalness: 0.06 });
  const darkSeamMat = mat(0x8f571d, { roughness: 0.68 });
  const lightNutMat = mat(0xdfa457, { roughness: 0.48 });
  const crackMat = mat(0x3b1f09, { roughness: 0.82 });
  const amberGlow = glowMat(0xffb732, 1.35);
  const amberGlass = glassMat(0xffc447, 0.62);
  const goldTrimMat = metalMat(0xf5c344, 0.26, 0.82);

  // Main ovoid walnut boulder + lumpy upper/cheek contours
  const core = part(geometries.sphere, walnutMat, [0, 0, 0], [0.35, 0.43, 0.33]);
  const crown = part(geometries.lowSphere, lightNutMat, [0, 0.24, -0.01], [0.26, 0.22, 0.25]);
  const cheekL = part(geometries.lowSphere, walnutMat, [0.17, -0.07, 0.12], [0.19, 0.21, 0.18]);
  const cheekR = part(geometries.lowSphere, walnutMat, [-0.17, -0.07, 0.12], [0.19, 0.21, 0.18]);
  const topKnob = part(geometries.cone, darkSeamMat, [0, 0.44, -0.01], [0.065, 0.08, 0.065]);
  shellPivot.add(core, crown, cheekL, cheekR, topKnob);

  // Sculpted vertical ridged shell seams
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU + 0.52;
    if (Math.cos(a) > 0.68) continue; // Keep front face crisp and readable
    const rib = part(
      geometries.torus,
      darkSeamMat,
      [0, 0.02, 0],
      [0.275, 0.33, 0.08],
      [0, a, 0],
    );
    shellPivot.add(rib);
  }
  const sutureTop = part(geometries.torus, darkSeamMat, [0, 0.14, -0.02], [0.26, 0.31, 0.075], [0, Math.PI * 0.5, 0]);
  shellPivot.add(sutureTop);

  // Expressive determined 3D eyes, brows & mouth
  buildEyes(shellPivot, {
    y: 0.08,
    z: 0.3,
    spread: 0.115,
    size: 0.064,
    angry: true,
    pupilColor: 0x1e130a,
  });
  const smileArc = part(
    geometries.torus,
    darkSeamMat,
    [0, -0.09, 0.315],
    [0.082, 0.048, 0.065],
    [0.12, 0, Math.PI],
  );
  const gritTooth = part(geometries.box, mat(0xfff6e0, { roughness: 0.25 }), [0, -0.1, 0.322], [0.095, 0.026, 0.02]);
  const blushL = part(geometries.lowSphere, mat(0xe87a48, { roughness: 0.5 }), [0.18, -0.02, 0.28], [0.045, 0.028, 0.02]);
  const blushR = part(geometries.lowSphere, mat(0xe87a48, { roughness: 0.5 }), [-0.18, -0.02, 0.28], [0.045, 0.028, 0.02]);
  shellPivot.add(smileArc, gritTooth, blushL, blushR);

  // Damage wear/cracks revealed progressively as ctx.hpRatio drops
  const wearMild = group();
  wearMild.add(
    part(geometries.box, crackMat, [-0.15, 0.25, 0.24], [0.022, 0.14, 0.03], [-0.3, 0.2, 0.42]),
    part(geometries.box, crackMat, [-0.19, 0.19, 0.26], [0.018, 0.09, 0.03], [-0.2, 0.2, -0.55]),
    part(geometries.box, crackMat, [0.24, -0.08, 0.19], [0.02, 0.13, 0.03], [0.1, -0.4, -0.35]),
  );
  wearMild.visible = false;

  const wearHeavy = group();
  wearHeavy.add(
    part(geometries.box, crackMat, [0.14, 0.27, 0.23], [0.028, 0.16, 0.036], [-0.28, -0.2, -0.46]),
    part(geometries.box, amberGlow, [0.14, 0.27, 0.225], [0.014, 0.14, 0.025], [-0.28, -0.2, -0.46]),
    part(geometries.box, crackMat, [-0.23, -0.12, 0.2], [0.026, 0.16, 0.034], [0.2, 0.4, 0.48]),
    part(geometries.box, amberGlow, [-0.23, -0.12, 0.195], [0.012, 0.13, 0.024], [0.2, 0.4, 0.48]),
    part(geometries.octa, darkSeamMat, [-0.17, 0.32, 0.17], [0.048, 0.035, 0.045], [0.3, 0.5, 0.2]),
  );
  wearHeavy.visible = false;
  shellPivot.add(wearMild, wearHeavy);

  // Golden amber trim & orbiting crystal shields at higher stars (compact at center when hidden)
  const starCrest = group();
  starCrest.add(
    part(geometries.octa, goldTrimMat, [0, 0.44, 0.08], [0.075, 0.1, 0.045], [0.2, 0, 0]),
    part(geometries.octa, amberGlow, [0, 0.44, 0.1], [0.04, 0.06, 0.03], [0.2, 0, 0]),
    part(geometries.box, goldTrimMat, [0.33, 0.04, 0.05], [0.05, 0.18, 0.14], [0, 0.15, -0.22]),
    part(geometries.box, goldTrimMat, [-0.33, 0.04, 0.05], [0.05, 0.18, 0.14], [0, -0.15, 0.22]),
  );
  const starShields = group();
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * TAU + Math.PI * 0.25;
    const plate = part(
      geometries.octa,
      amberGlass,
      [Math.cos(a) * 0.39, -0.04, Math.sin(a) * 0.39],
      [0.085, 0.14, 0.032],
      [0, -a + Math.PI * 0.5, 0],
    );
    starShields.add(plate);
  }
  shellPivot.add(starCrest, starShields);

  const syncStarAndWear = (star, hpRatio) => {
    wearMild.visible = hpRatio < 0.78;
    wearHeavy.visible = hpRatio < 0.45;
    const hasCrest = star >= 2;
    const hasShields = star >= 3;
    starCrest.visible = hasCrest;
    starCrest.scale.setScalar(hasCrest ? 1 : 0.001);
    starShields.visible = hasShields;
    starShields.scale.setScalar(hasShields ? 1 : 0.001);
  };
  syncStarAndWear(entity?.star ?? 1, 1);

  const anchors = makeAnchors(
    shellPivot,
    [0, -0.06, 0.35],
    shellPivot,
    [0, 0.44, 0],
    shellPivot,
    [0, 0, 0],
  );

  return {
    root,
    height: 0.94,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body, leaves }, ctx, {
        breathe: 0.032,
        sway: 0.04,
        attackPitch: 0.22,
      });
      syncStarAndWear(s.star, s.hpRatio);

      if (s.dying) return;
      if (s.active) {
        const wind = s.frame < 0.35 ? -smooth01(s.frame / 0.35) : Math.sin(((s.frame - 0.35) / 0.65) * Math.PI);
        shellPivot.position.z = wind * 0.16;
        shellPivot.position.y = 0.45 + Math.max(0, wind) * 0.04;
        shellPivot.rotation.x = wind * 0.24;
      } else if (s.moving) {
        const w = s.time * 7.5;
        shellPivot.position.z = 0;
        shellPivot.position.y = 0.45 + Math.abs(Math.sin(w)) * 0.055;
        shellPivot.rotation.z = Math.sin(w) * 0.09;
        shellPivot.rotation.x = 0.08;
      } else {
        shellPivot.position.set(0, 0.45, 0);
        shellPivot.rotation.set(0, Math.sin(s.time * 1.4) * 0.05, 0);
      }
      if (s.star >= 3) {
        starShields.rotation.y = s.time * (s.active ? 4.2 : 1.35);
      }
    },
  };
}

// 2. classic-tallnut — 高坚果 (~1.45m monolithic nut guardian)
function buildTallnut(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const stoneBaseMat = mat(0x5a534a, { roughness: 0.82, flatShading: true });
  const nutMat = mat(0xa87740, { roughness: 0.62 });
  const nutDarkMat = mat(0x7c5326, { roughness: 0.72 });
  const nutRidgeMat = mat(0x916331, { roughness: 0.66 });
  const crackMat = mat(0x3a230e, { roughness: 0.85 });

  const leaves = buildLeafRing(body, {
    count: 6,
    radius: 0.34,
    length: 0.28,
    width: 0.17,
    y: 0.025,
    color: 0x4f8231,
    tilt: 0.12,
  });

  // Bastion rock wedges anchoring the base
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU + 0.26;
    body.add(
      part(
        geometries.octa,
        stoneBaseMat,
        [Math.cos(a) * 0.35, 0.08, Math.sin(a) * 0.33],
        [0.095, 0.11, 0.085],
        [0.15, -a, 0.2],
      ),
    );
  }

  const monolith = group([0, 0.72, 0]);
  body.add(monolith);

  // Towering 1.45m monolithic stone-nut pillar (base y ~ 0.02 up to crown y ~ 1.45)
  const lowerTorso = part(geometries.sphere, nutMat, [0, -0.22, 0], [0.41, 0.5, 0.37]);
  const upperTorso = part(geometries.sphere, nutMat, [0, 0.22, 0], [0.39, 0.49, 0.35]);
  const crownPeak = part(geometries.lowSphere, nutRidgeMat, [0, 0.58, -0.01], [0.27, 0.16, 0.25]);
  const crownCragL = part(geometries.octa, nutDarkMat, [-0.11, 0.68, -0.02], [0.085, 0.065, 0.08], [0.2, 0.3, -0.25]);
  const crownCragR = part(geometries.octa, nutDarkMat, [0.1, 0.69, 0.01], [0.08, 0.06, 0.08], [-0.1, 0.4, 0.2]);
  monolith.add(lowerTorso, upperTorso, crownPeak, crownCragL, crownCragR);

  // Vertical monolithic shell ribs
  for (const xOff of [-0.28, -0.15, 0.15, 0.28]) {
    monolith.add(
      part(geometries.capsule, nutDarkMat, [xOff, 0.02, -0.26], [0.085, 0.52, 0.08]),
    );
  }
  for (const side of [-1, 1]) {
    monolith.add(
      part(geometries.capsule, nutRidgeMat, [side * 0.37, 0.02, 0.02], [0.075, 0.5, 0.12], [0, 0, side * -0.05]),
    );
  }

  // Heavy furrowed stone-nut brow shelf
  const browCenter = part(geometries.box, nutDarkMat, [0, 0.34, 0.33], [0.44, 0.085, 0.14], [0.16, 0, 0]);
  const browL = part(geometries.box, nutDarkMat, [0.14, 0.35, 0.34], [0.23, 0.085, 0.13], [0.18, -0.1, 0.22]);
  const browR = part(geometries.box, nutDarkMat, [-0.14, 0.35, 0.34], [0.23, 0.085, 0.13], [0.18, 0.1, -0.22]);
  monolith.add(browCenter, browL, browR);

  // Deep-set stoic gaze
  buildEyes(monolith, {
    y: 0.23,
    z: 0.31,
    spread: 0.125,
    size: 0.062,
    pupilColor: 0x16110b,
    scleraColor: 0xf7f2e6,
  });

  // Heavy jutting chin ridge & stoic stern mouth
  const chinRidge = part(geometries.box, nutRidgeMat, [0, -0.18, 0.33], [0.36, 0.12, 0.14], [-0.12, 0, 0]);
  const chinCleft = part(geometries.box, nutDarkMat, [0, -0.19, 0.395], [0.028, 0.095, 0.03]);
  const stoicMouth = part(geometries.box, crackMat, [0, -0.04, 0.355], [0.18, 0.028, 0.035]);
  const mouthDownL = part(geometries.box, crackMat, [0.095, -0.052, 0.35], [0.04, 0.024, 0.03], [0, 0, -0.38]);
  const mouthDownR = part(geometries.box, crackMat, [-0.095, -0.052, 0.35], [0.04, 0.024, 0.03], [0, 0, 0.38]);
  monolith.add(chinRidge, chinCleft, stoicMouth, mouthDownL, mouthDownR);

  // Battle wear cracks & high-star stone bastion shoulder plates
  const wearGroup = group();
  wearGroup.add(
    part(geometries.box, crackMat, [-0.19, 0.44, 0.26], [0.026, 0.18, 0.035], [-0.2, 0.2, 0.35]),
    part(geometries.box, crackMat, [0.22, -0.08, 0.28], [0.024, 0.2, 0.035], [0.1, -0.25, -0.32]),
  );
  wearGroup.visible = false;

  const bastionArmor = group();
  bastionArmor.add(
    part(geometries.octa, stoneBaseMat, [0.39, 0.16, 0.08], [0.09, 0.22, 0.15], [0, 0.15, -0.18]),
    part(geometries.octa, stoneBaseMat, [-0.39, 0.16, 0.08], [0.09, 0.22, 0.15], [0, -0.15, 0.18]),
  );
  monolith.add(wearGroup, bastionArmor);

  const syncState = (star, hpRatio) => {
    wearGroup.visible = hpRatio < 0.7;
    const armored = star >= 2;
    bastionArmor.visible = armored;
    bastionArmor.scale.setScalar(armored ? 1 : 0.001);
  };
  syncState(entity?.star ?? 1, 1);

  const anchors = makeAnchors(
    monolith,
    [0, -0.04, 0.39],
    monolith,
    [0, 0.71, 0],
    monolith,
    [0, 0.02, 0],
  );

  return {
    root,
    height: 1.45,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body, leaves }, ctx, {
        breathe: 0.022,
        sway: 0.025,
        speed: 1.9,
        attackPitch: 0.16,
      });
      syncState(s.star, s.hpRatio);

      if (s.dying) return;
      if (s.active) {
        // Monolithic seismic stomp: lift & slam
        const lift = s.frame < 0.42 ? smooth01(s.frame / 0.42) : 0;
        const slam = s.frame >= 0.42 ? Math.sin(((s.frame - 0.42) / 0.58) * Math.PI) : 0;
        monolith.position.y = 0.72 + lift * 0.12 - slam * 0.05;
        monolith.position.z = slam * 0.11;
        monolith.rotation.x = -lift * 0.1 + slam * 0.18;
      } else {
        monolith.position.set(0, 0.72, 0);
        monolith.rotation.set(0, Math.sin(s.time * 1.1) * 0.03, 0);
      }
    },
  };
}

// 3. classic-pumpkin — 南瓜头 (Hollow 3D ribbed orange jack-o'-lantern shell open at top & center!)
function buildPumpkin(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const shell = group([0, 0, 0]);
  body.add(shell);

  const orangeA = mat(0xf27b13, { roughness: 0.44, metalness: 0.05 });
  const orangeB = mat(0xdc6509, { roughness: 0.5, metalness: 0.05 });
  const rindInner = mat(0x5e2206, {
    roughness: 0.72,
    emissive: 0xff6a00,
    emissiveIntensity: 0.22,
    side: T.DoubleSide,
  });
  const carveBevel = mat(0x3d1403, { roughness: 0.75 });
  const lanternGlow = glowMat(0xffcf33, 1.65);
  const vineGreen = mat(0x479c2e, { roughness: 0.48 });

  // Open hollow base & top scalloped collars (central radius ~0.36 completely clear!)
  const bottomRim = part(
    geometries.torus,
    orangeB,
    [0, 0.06, 0],
    [0.42, 0.42, 0.19],
    [Math.PI * 0.5, 0, 0],
  );
  const topRim = part(
    geometries.torus,
    orangeA,
    [0, 0.49, 0],
    [0.41, 0.41, 0.18],
    [Math.PI * 0.5, 0, 0],
  );
  const innerLowerBand = part(
    geometries.torus,
    rindInner,
    [0, 0.16, 0],
    [0.385, 0.385, 0.17],
    [Math.PI * 0.5, 0, 0],
  );
  const innerUpperBand = part(
    geometries.torus,
    rindInner,
    [0, 0.39, 0],
    [0.385, 0.385, 0.17],
    [Math.PI * 0.5, 0, 0],
  );
  shell.add(bottomRim, topRim, innerLowerBand, innerUpperBand);

  // 11 plump curved 3D vertical ribs around sides & back (leaving front +Z open for carved face, center hollow!)
  const ribCount = 14;
  for (let i = 0; i < ribCount; i += 1) {
    const angle = (i / ribCount) * TAU; // 0 is +Z front
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    if (cosA > 0.74) continue; // Front face zone handled below with carved eyes & grin
    const r = 0.445;
    const ribMat = i % 2 === 0 ? orangeA : orangeB;
    const rib = part(
      geometries.lowSphere,
      ribMat,
      [sinA * r, 0.275, cosA * r],
      [0.095, 0.255, 0.082],
      [0, angle, 0],
    );
    shell.add(rib);
  }

  // Front +Z jack-o'-lantern rind frame (jaw bar, V-brow arch, cheek pillars, nasal bridge)
  const frontJaw = part(geometries.box, orangeA, [0, 0.08, 0.445], [0.42, 0.095, 0.095]);
  const frontBrowL = part(geometries.box, orangeA, [0.12, 0.465, 0.44], [0.24, 0.08, 0.095], [0, -0.14, 0.12]);
  const frontBrowR = part(geometries.box, orangeA, [-0.12, 0.465, 0.44], [0.24, 0.08, 0.095], [0, 0.14, -0.12]);
  const cheekPostL = part(geometries.capsule, orangeB, [0.265, 0.275, 0.39], [0.09, 0.22, 0.09], [0, 0.45, 0]);
  const cheekPostR = part(geometries.capsule, orangeB, [-0.265, 0.275, 0.39], [0.09, 0.22, 0.09], [0, -0.45, 0]);
  const noseBridge = part(geometries.box, orangeB, [0, 0.33, 0.455], [0.075, 0.15, 0.075]);
  shell.add(frontJaw, frontBrowL, frontBrowR, cheekPostL, cheekPostR, noseBridge);

  // Glowing carved triangular eyes + nose on front +Z shell wall
  const faceGlowGroup = group();
  for (const side of [-1, 1]) {
    const eyeSocket = part(
      CUSTOM_GEO.triPrism,
      carveBevel,
      [side * 0.145, 0.355, 0.445],
      [0.145, 0.13, 0.065],
      [0, side * 0.22, side * -0.14],
    );
    const eyeFlame = part(
      CUSTOM_GEO.triPrism,
      lanternGlow,
      [side * 0.145, 0.355, 0.452],
      [0.118, 0.105, 0.058],
      [0, side * 0.22, side * -0.14],
    );
    faceGlowGroup.add(eyeSocket, eyeFlame);
  }
  const noseCarve = part(CUSTOM_GEO.triPrism, lanternGlow, [0, 0.265, 0.472], [0.062, 0.056, 0.05]);
  faceGlowGroup.add(noseCarve);

  // Wide jagged carved grin with glowing golden-amber interior & interlocking 3D pumpkin fangs
  const grinBack = part(geometries.box, carveBevel, [0, 0.175, 0.435], [0.36, 0.105, 0.055]);
  const grinGlow = part(geometries.box, lanternGlow, [0, 0.175, 0.445], [0.335, 0.085, 0.05]);
  faceGlowGroup.add(grinBack, grinGlow);

  for (const fx of [-0.12, 0, 0.12]) {
    shell.add(
      part(CUSTOM_GEO.triPrism, orangeA, [fx, 0.205, 0.47], [0.052, 0.044, 0.04], [0, 0, Math.PI]),
    );
  }
  for (const fx of [-0.065, 0.065]) {
    shell.add(
      part(CUSTOM_GEO.triPrism, orangeB, [fx, 0.142, 0.47], [0.05, 0.042, 0.04]),
    );
  }
  shell.add(faceGlowGroup);

  // Back-rim pumpkin stem stub & curled vine tendril (-Z so companion plant in center is unobstructed!)
  const backStem = part(geometries.cyl, vineGreen, [0, 0.555, -0.41], [0.04, 0.1, 0.04], [-0.36, 0, 0.12]);
  const backLeaf = part(geometries.lowSphere, vineGreen, [0.08, 0.52, -0.42], [0.075, 0.02, 0.045], [0.2, 0.4, -0.25]);
  const vineCurl = part(geometries.torus, vineGreen, [-0.08, 0.53, -0.41], [0.045, 0.045, 0.08], [0.4, 0.5, 0]);
  shell.add(backStem, backLeaf, vineCurl);

  const anchors = makeAnchors(
    shell,
    [0, 0.18, 0.5],
    shell,
    [0, 0.54, 0.42],
    shell,
    [0, 0.27, 0],
  );

  return {
    root,
    height: 0.6,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body }, ctx, {
        breathe: 0.028,
        sway: 0.025,
        hideScale: 0.72,
        attackPitch: 0.1,
      });
      if (s.dying) return;

      const flicker = 1 + Math.sin(s.time * 8.3) * 0.06 + Math.sin(s.time * 17.1) * 0.03;
      faceGlowGroup.scale.set(1, flicker, 1);

      if (s.active) {
        const pulse = Math.sin(s.frame * Math.PI);
        shell.scale.set(1 + pulse * 0.13, 1 + pulse * 0.08, 1 + pulse * 0.13);
      } else {
        shell.scale.set(1, 1, 1);
      }
    },
  };
}

// 4. woodland-mushroom — 林地红菇 (Sleek crimson-spotted assassin mushroom + twin 3D blade-fins)
function buildWoodlandMushroom(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const leaves = buildLeafRing(body, {
    count: 5,
    radius: 0.24,
    length: 0.25,
    width: 0.13,
    y: 0.022,
    color: 0x264d2b,
    tilt: 0.14,
  });

  const stalkMat = mat(0xe8dac6, { roughness: 0.5 });
  const ninjaCloth = mat(0x2d1e24, { roughness: 0.64 });
  const capCrimson = mat(0xc71d27, { roughness: 0.36, metalness: 0.1 });
  const capUnderMat = mat(0x6e141c, { roughness: 0.58, side: T.DoubleSide });
  const spotMat = mat(0xfad7ad, { roughness: 0.38 });
  const bladeMetal = mat(0xe4ebf2, { roughness: 0.22, metalness: 0.32, emissive: 0x2a3440, emissiveIntensity: 0.35 });
  const bladeEdgeGlow = glowMat(0xff4733, 1.35);
  const hiltMat = mat(0x3a1a20, { roughness: 0.6 });
  const guardMat = metalMat(0xd9a640, 0.28, 0.8);

  const torso = group([0, 0.04, 0], [0.08, 0, 0]);
  body.add(torso);

  // Sleek assassin stalk + dark ninja shin wrap & collar scarf
  const lowerWrap = part(geometries.cyl, ninjaCloth, [0, 0.14, 0], [0.115, 0.24, 0.11]);
  const upperStalk = part(geometries.cyl, stalkMat, [0, 0.36, 0.01], [0.105, 0.28, 0.1]);
  const faceMask = part(geometries.cyl, ninjaCloth, [0, 0.31, 0.02], [0.116, 0.11, 0.112]);
  const scarfTailL = part(geometries.box, capCrimson, [0.06, 0.26, -0.14], [0.055, 0.18, 0.02], [0.45, 0.15, 0.2]);
  const scarfTailR = part(geometries.box, capCrimson, [-0.05, 0.24, -0.15], [0.048, 0.21, 0.02], [0.52, -0.15, -0.18]);
  torso.add(lowerWrap, upperStalk, faceMask, scarfTailL, scarfTailR);

  // Sharp narrowed assassin eyes glowing above mask
  buildEyes(torso, {
    y: 0.41,
    z: 0.095,
    spread: 0.058,
    size: 0.042,
    angry: true,
    glowColor: 0xffb340,
    pupilColor: 0xff2919,
  });

  // Swept aerodynamic crimson-spotted assassin cap
  const headCap = group([0, 0.51, 0.01], [0.08, 0, 0]);
  torso.add(headCap);

  const capDome = part(geometries.dome, capCrimson, [0, 0, 0], [0.43, 0.31, 0.45]);
  const capTip = part(geometries.cone, capCrimson, [0, 0.32, -0.03], [0.19, 0.18, 0.2], [-0.18, 0, 0]);
  const capGills = part(geometries.disc, capUnderMat, [0, 0.005, 0], [0.41, 0.43, 1], [Math.PI * 0.5, 0, 0]);
  headCap.add(capDome, capTip, capGills);

  const spots = [
    [0, 0.21, 0.27, 0.062],
    [0.21, 0.15, 0.2, 0.058],
    [-0.21, 0.15, 0.2, 0.058],
    [0.29, 0.11, -0.06, 0.064],
    [-0.29, 0.11, -0.06, 0.064],
    [0.14, 0.2, -0.24, 0.055],
    [-0.14, 0.2, -0.24, 0.055],
  ];
  for (const [sx, sy, sz, sr] of spots) {
    headCap.add(part(geometries.lowSphere, spotMat, [sx, sy, sz], [sr, sr * 0.55, sr]));
  }

  // Twin articulated sweeping 3D blade-fins (双刃): bright steel blades with crimson edge,
  // held in each fist and angled up/out so the flat faces read from the front & side cameras.
  const makeBladeArm = (side) => {
    const shoulder = group([side * 0.14, 0.36, 0.02]);
    const sleeve = part(geometries.capsule, ninjaCloth, [side * 0.06, -0.04, 0.03], [0.05, 0.1, 0.05], [0.6, 0, side * 0.9]);
    const fist = group([side * 0.13, -0.09, 0.08], [0.5, 0, side * -0.55]);
    const knuckle = part(geometries.lowSphere, stalkMat, [0, 0, 0], [0.045, 0.045, 0.045]);
    const hilt = part(geometries.cyl, hiltMat, [0, 0.0, 0], [0.022, 0.13, 0.022]);
    const crossGuard = part(geometries.box, guardMat, [0, 0.07, 0], [0.13, 0.025, 0.04]);
    const blade = part(CUSTOM_GEO.bladeFin, bladeMetal, [0, 0.08, 0], [side * 0.36, 0.44, 0.9]);
    const edge = part(CUSTOM_GEO.bladeFin, bladeEdgeGlow, [side * 0.012, 0.09, 0], [side * 0.3, 0.43, 0.5]);
    const pommel = part(geometries.octa, guardMat, [0, -0.075, 0], [0.03, 0.03, 0.03]);
    fist.add(knuckle, hilt, crossGuard, blade, edge, pommel);
    shoulder.add(sleeve, fist);
    torso.add(shoulder);
    shoulder.userData.fist = fist;
    return shoulder;
  };

  const leftArm = makeBladeArm(1);
  const rightArm = makeBladeArm(-1);
  const hand = group([0, 0.3, 0]);
  rightArm.userData.fist.add(hand);

  const anchors = makeAnchors(
    torso,
    [0, 0.39, 0.22],
    headCap,
    [0, 0.38, 0],
    torso,
    [0, 0.36, 0],
  );
  anchors.hand = hand;

  return {
    root,
    height: 0.98,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body, leaves }, ctx, {
        breathe: 0.032,
        sway: 0.04,
        attackPitch: 0.24,
      });
      if (s.dying) return;

      if (s.active) {
        // High-speed criss-cross twin blade-fin flurry!
        const slash = s.frame * TAU * 2 + s.time * 16;
        const lunge = Math.sin(s.frame * Math.PI);
        torso.position.z = lunge * 0.16;
        torso.rotation.x = 0.1 + lunge * 0.12;
        torso.rotation.y = Math.sin(slash) * 0.28;
        leftArm.rotation.set(-0.55 + Math.sin(slash) * 0.95, -0.3 + Math.cos(slash) * 0.5, -0.2);
        rightArm.rotation.set(-0.55 - Math.sin(slash) * 0.95, 0.3 - Math.cos(slash) * 0.5, 0.2);
      } else if (s.moving) {
        // Low ninja dash with swept-back blade fins + rapid blade flicker
        const run = s.time * 14;
        torso.position.z = 0.08;
        torso.position.y = 0.04 + Math.abs(Math.sin(run)) * 0.045;
        torso.rotation.set(0.32, Math.sin(run) * 0.14, 0);
        leftArm.rotation.set(-0.95 + Math.sin(run * 1.5) * 0.35, 0.55, 0.4);
        rightArm.rotation.set(-0.95 - Math.sin(run * 1.5) * 0.35, -0.55, -0.4);
      } else {
        torso.position.set(0, 0.04, 0);
        torso.rotation.set(0.08, Math.sin(s.time * 1.7) * 0.06, 0);
        const ready = Math.sin(s.time * 3.1) * 0.08;
        leftArm.rotation.set(-0.18 + ready, 0.25, 0.22);
        rightArm.rotation.set(-0.18 - ready, -0.25, -0.22);
      }
    },
  };
}

// 5. umber-mushroom — 褐伞菇 (Hooded umber-brown rogue mushroom + grappling claw-arms)
function buildUmberMushroom(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const leaves = buildLeafRing(body, {
    count: 5,
    radius: 0.25,
    length: 0.25,
    width: 0.14,
    y: 0.022,
    color: 0x4d5e28,
    tilt: 0.16,
  });

  const umberCapMat = mat(0x85562e, { roughness: 0.58 });
  const umberDarkMat = mat(0x4a2e18, { roughness: 0.7, side: T.DoubleSide });
  const stalkTanMat = mat(0xc49c6c, { roughness: 0.55 });
  const cloakMat = mat(0x382415, { roughness: 0.74 });
  const speckleMat = mat(0xdfb988, { roughness: 0.46 });
  const clawBoneMat = mat(0xf0dec0, { roughness: 0.3, metalness: 0.12 });

  const torso = group([0, 0.03, 0], [0.12, 0, 0]);
  body.add(torso);

  const stalk = part(geometries.cyl, stalkTanMat, [0, 0.24, 0], [0.13, 0.44, 0.12]);
  const cloakMantle = part(geometries.cone, cloakMat, [0, 0.34, -0.01], [0.22, 0.28, 0.2]);
  const sash = part(geometries.torus, umberCapMat, [0, 0.2, 0], [0.135, 0.125, 0.12], [Math.PI * 0.5, 0, 0]);
  torso.add(stalk, cloakMantle, sash);

  // Cunning glowing ochre rogue eyes inside hood shadow
  buildEyes(torso, {
    y: 0.42,
    z: 0.105,
    spread: 0.062,
    size: 0.044,
    angry: true,
    glowColor: 0xffc84d,
    pupilColor: 0x261507,
  });

  // Hooded umber-brown rogue cowl cap with forward hood peak
  const hood = group([0, 0.49, 0]);
  torso.add(hood);

  const mainHood = part(geometries.dome, umberCapMat, [0, 0, -0.01], [0.41, 0.36, 0.42]);
  const hoodPeak = part(geometries.cone, umberCapMat, [0, 0.09, 0.33], [0.18, 0.22, 0.14], [1.18, 0, 0]);
  const hoodCrown = part(geometries.cone, umberDarkMat, [0, 0.35, -0.08], [0.16, 0.2, 0.18], [-0.45, 0, 0]);
  const hoodInner = part(geometries.torus, umberDarkMat, [0, 0.02, 0.03], [0.36, 0.37, 0.14], [1.45, 0, 0]);
  hood.add(mainHood, hoodPeak, hoodCrown, hoodInner);

  for (const [sx, sy, sz] of [[-0.22, 0.18, 0.16], [0.23, 0.17, 0.15], [0, 0.26, 0.18], [-0.25, 0.15, -0.16], [0.25, 0.15, -0.16]]) {
    hood.add(part(geometries.lowSphere, speckleMat, [sx, sy, sz], [0.048, 0.03, 0.048]));
  }

  // Articulated grappling claw-arms (shoulder -> forearm -> 3 hooked talons)
  const makeClawArm = (side) => {
    const shoulder = group([side * 0.19, 0.35, 0.03]);
    const pauldron = part(geometries.lowSphere, umberCapMat, [side * 0.03, 0.01, 0], [0.075, 0.065, 0.075]);
    const upper = part(geometries.capsule, cloakMat, [side * 0.05, -0.04, 0.09], [0.048, 0.11, 0.048], [1.15, 0, side * -0.25]);
    const forearm = group([side * 0.07, -0.07, 0.19]);
    const bracer = part(geometries.cyl, umberDarkMat, [0, 0, 0.08], [0.052, 0.16, 0.052], [Math.PI * 0.5, 0, 0]);
    const clawPivot = group([0, 0, 0.16]);

    for (const [ty, tzRot] of [[-0.032, -0.22], [0, 0], [0.032, 0.22]]) {
      const talon = part(
        geometries.cone,
        clawBoneMat,
        [side * -0.02, ty, 0.075],
        [0.022, 0.15, 0.024],
        [Math.PI * 0.52, side * -0.32, tzRot],
      );
      clawPivot.add(talon);
    }
    const thumbTalon = part(
      geometries.cone,
      clawBoneMat,
      [side * -0.045, -0.04, 0.045],
      [0.02, 0.11, 0.02],
      [Math.PI * 0.35, side * -0.55, 0],
    );
    clawPivot.add(thumbTalon);

    forearm.add(bracer, clawPivot);
    shoulder.add(pauldron, upper, forearm);
    torso.add(shoulder);
    return { shoulder, forearm, clawPivot };
  };

  const leftClaw = makeClawArm(1);
  const rightClaw = makeClawArm(-1);

  const anchors = makeAnchors(
    torso,
    [0, 0.35, 0.34],
    hood,
    [0, 0.38, 0],
    torso,
    [0, 0.35, 0],
  );
  anchors.hand = group([0, 0, 0.12]);
  rightClaw.clawPivot.add(anchors.hand);

  return {
    root,
    height: 0.96,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body, leaves }, ctx, {
        breathe: 0.032,
        sway: 0.042,
        attackPitch: 0.15,
      });
      if (s.dying) return;

      if (s.active) {
        // Phase 1 (<0.48): grappling lunge & clamp; Phase 2 (>=0.48): heave up & throw behind!
        if (s.frame < 0.48) {
          const grab = smooth01(s.frame / 0.48);
          torso.position.z = grab * 0.24;
          torso.rotation.set(0.28 * grab, 0, 0);
          leftClaw.shoulder.rotation.set(-0.25 * grab, -0.36 * grab, 0);
          rightClaw.shoulder.rotation.set(-0.25 * grab, 0.36 * grab, 0);
          leftClaw.clawPivot.rotation.y = -0.55 * grab;
          rightClaw.clawPivot.rotation.y = 0.55 * grab;
        } else {
          const toss = smooth01((s.frame - 0.48) / 0.52);
          const arc = Math.sin(toss * Math.PI);
          torso.position.z = 0.24 * (1 - toss);
          torso.rotation.set(0.28 - arc * 0.68, toss * 0.32, 0);
          leftClaw.shoulder.rotation.set(-1.35 * arc, 0.2 * arc, 0.25 * arc);
          rightClaw.shoulder.rotation.set(-1.35 * arc, -0.2 * arc, -0.25 * arc);
          leftClaw.clawPivot.rotation.y = -0.2;
          rightClaw.clawPivot.rotation.y = 0.2;
        }
      } else if (s.moving) {
        const prowl = s.time * 8.5;
        torso.position.z = 0.04;
        torso.rotation.set(0.22, Math.sin(prowl) * 0.12, 0);
        leftClaw.shoulder.rotation.set(Math.sin(prowl) * 0.32, -0.1, 0);
        rightClaw.shoulder.rotation.set(-Math.sin(prowl) * 0.32, 0.1, 0);
        leftClaw.clawPivot.rotation.y = 0;
        rightClaw.clawPivot.rotation.y = 0;
      } else {
        torso.position.set(0, 0.03, 0);
        torso.rotation.set(0.12, Math.sin(s.time * 1.6) * 0.07, 0);
        const flex = Math.sin(s.time * 3.4) * 0.18;
        leftClaw.shoulder.rotation.set(0.06, -0.12, 0);
        rightClaw.shoulder.rotation.set(0.06, 0.12, 0);
        leftClaw.clawPivot.rotation.y = -0.15 + flex;
        rightClaw.clawPivot.rotation.y = 0.15 - flex;
      }
    },
  };
}

// 6. snapping-vine — 咬合藤 (Coiled thorny green vine body + venus-trap jaws with white 3D fangs)
function buildSnappingVine(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const vineMat = mat(0x4ca832, { roughness: 0.44 });
  const limeMat = mat(0x9be24b, { roughness: 0.42 });
  const thornMat = mat(0xd8edb4, { roughness: 0.34 });
  const throatMat = mat(0xc4214e, { roughness: 0.38, side: T.DoubleSide });
  const fangMat = mat(0xfbf9f0, { roughness: 0.22 });

  const leaves = buildLeafRing(body, {
    count: 6,
    radius: 0.3,
    length: 0.3,
    width: 0.15,
    y: 0.025,
    color: 0x3f9629,
    tilt: 0.15,
  });

  const coilGroup = group();
  body.add(coilGroup);

  // Coiled thorny 3D vine body + sharp protruding thorns
  const coilMesh = part(CUSTOM_GEO.vineCoil, vineMat);
  coilGroup.add(coilMesh);

  const thornCoords = [
    [0.29, 0.09, 0.18, 0.8],
    [0.05, 0.16, 0.31, 0.1],
    [-0.28, 0.21, 0.09, -1.3],
    [-0.17, 0.28, -0.26, -2.5],
    [0.22, 0.35, -0.19, 2.3],
    [0.23, 0.43, 0.14, 1.0],
    [-0.1, 0.52, 0.11, -0.8],
    [-0.08, 0.61, -0.09, -2.2],
  ];
  for (const [tx, ty, tz, ry] of thornCoords) {
    coilGroup.add(
      part(geometries.cone, thornMat, [tx, ty, tz], [0.026, 0.085, 0.026], [Math.PI * 0.48, ry, 0]),
    );
  }

  // Head & articulated venus-trap jaws at top of vine neck
  const headPivot = group([0, 0.7, 0.04]);
  coilGroup.add(headPivot);

  // Spiky green calyx collar behind jaw hinge
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * TAU;
    headPivot.add(
      part(
        geometries.cone,
        limeMat,
        [Math.sin(a) * 0.11, -0.03, -0.06 + Math.cos(a) * 0.06],
        [0.045, 0.18, 0.02],
        [-0.85, a, 0],
      ),
    );
  }

  const upperJaw = group([0, 0.02, 0]);
  const lowerJaw = group([0, -0.02, 0]);
  headPivot.add(upperJaw, lowerJaw);

  // Upper venus-trap lobe + throat + predatory eyes + 7 sharp upper fangs
  upperJaw.add(
    part(geometries.dome, limeMat, [0, 0, 0.12], [0.2, 0.16, 0.26], [0.08, 0, 0]),
    part(geometries.disc, throatMat, [0, 0.005, 0.12], [0.185, 0.245, 1], [Math.PI * 0.5, 0, 0]),
  );
  buildEyes(upperJaw, {
    y: 0.11,
    z: 0.15,
    spread: 0.11,
    size: 0.046,
    angry: true,
    pupilColor: 0x16240c,
    scleraColor: 0xf5ff9e,
  });

  // Lower venus-trap lobe + throat + tongue + 6 interlocking lower fangs
  lowerJaw.add(
    part(geometries.dome, vineMat, [0, 0, 0.12], [0.19, 0.14, 0.25], [Math.PI - 0.08, 0, 0]),
    part(geometries.disc, throatMat, [0, -0.005, 0.12], [0.175, 0.235, 1], [-Math.PI * 0.5, 0, 0]),
    part(geometries.capsule, mat(0xf04d78, { roughness: 0.35 }), [0, 0.015, 0.14], [0.045, 0.12, 0.025], [1.42, 0, 0]),
  );

  for (let i = 0; i < 7; i += 1) {
    const t = (i / 6) * 2 - 1; // -1..1 around U-lip
    const ang = t * 1.25;
    const fx = Math.sin(ang) * 0.175;
    const fz = 0.12 + Math.cos(ang) * 0.235;
    upperJaw.add(
      part(geometries.cone, fangMat, [fx, -0.028, fz], [0.02, 0.075, 0.02], [Math.PI, 0, 0]),
    );
  }
  for (let i = 0; i < 6; i += 1) {
    const t = ((i + 0.5) / 6) * 2 - 1;
    const ang = t * 1.2;
    const fx = Math.sin(ang) * 0.165;
    const fz = 0.12 + Math.cos(ang) * 0.225;
    lowerJaw.add(
      part(geometries.cone, fangMat, [fx, 0.026, fz], [0.019, 0.07, 0.019]),
    );
  }

  const anchors = makeAnchors(
    headPivot,
    [0, 0, 0.34],
    upperJaw,
    [0, 0.18, 0.1],
    coilGroup,
    [0, 0.42, 0],
  );

  return {
    root,
    height: 0.96,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body, leaves }, ctx, {
        breathe: 0.038,
        sway: 0.05,
        attackPitch: 0.2,
      });
      if (s.dying) return;

      if (s.active) {
        // Wind back wide open (<0.42), then snap fangs shut with forward lunge!
        const open = s.frame < 0.42
          ? smooth01(s.frame / 0.42)
          : Math.max(0, 1 - smooth01((s.frame - 0.42) / 0.16));
        const lunge = s.frame >= 0.36 ? Math.sin(((s.frame - 0.36) / 0.64) * Math.PI) : -open * 0.35;
        headPivot.position.set(0, 0.7 + lunge * 0.04, 0.04 + lunge * 0.24);
        headPivot.rotation.z = s.frame > 0.52 ? Math.sin(s.time * 28) * 0.1 : 0;
        upperJaw.rotation.x = -0.78 * open;
        lowerJaw.rotation.x = 0.66 * open;
      } else {
        const gape = 0.24 + Math.sin(s.time * 3.2) * 0.1;
        headPivot.position.set(0, 0.7, 0.04);
        headPivot.rotation.set(0, Math.sin(s.time * 1.8) * 0.09, 0);
        upperJaw.rotation.x = -gape;
        lowerJaw.rotation.x = gape * 0.85;
      }
    },
  };
}

// 7. classic-chomper — 大嘴花 (Iconic purple bulbous flytrap head on curved leafy stalk)
function buildChomper(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const stalkGreen = mat(0x46ab32, { roughness: 0.46 });
  const lipGreen = mat(0x6ad145, { roughness: 0.4 });
  const purpleHead = mat(0x7c37c2, { roughness: 0.42, metalness: 0.06 });
  const purpleSpot = mat(0x441678, { roughness: 0.5 });
  const palateRed = mat(0x9e194d, { roughness: 0.42, side: T.DoubleSide });
  const tonguePink = mat(0xee5584, { roughness: 0.34 });
  const toothWhite = mat(0xfbf9ef, { roughness: 0.2 });

  // Broad 6-leaf ground rosette
  const leaves = buildLeafRing(body, {
    count: 6,
    radius: 0.32,
    length: 0.33,
    width: 0.19,
    y: 0.036,
    color: 0x48b034,
    tilt: 0.09,
  });

  const stalkGroup = group();
  body.add(stalkGroup);

  const stalkMesh = part(CUSTOM_GEO.chomperStalk, stalkGreen);
  stalkGroup.add(stalkMesh);

  // Dorsal spine leaves along curved S-stalk
  for (const [sy, sz, rotX] of [[0.24, -0.17, -0.9], [0.42, -0.22, -1.05], [0.59, -0.15, -0.8]]) {
    stalkGroup.add(part(geometries.cone, lipGreen, [0, sy, sz], [0.04, 0.14, 0.02], [rotX, 0, 0]));
  }

  const headGroup = group([0, 0.74, 0.05]);
  stalkGroup.add(headGroup);

  // Green calyx ruff framing base of purple bulb head
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU;
    headGroup.add(
      part(
        geometries.cone,
        lipGreen,
        [Math.sin(a) * 0.13, -0.05, -0.04 + Math.cos(a) * 0.09],
        [0.058, 0.22, 0.024],
        [-1.05, a, 0],
      ),
    );
  }

  const upperJaw = group([0, 0.03, -0.02]);
  const lowerJaw = group([0, -0.03, -0.02]);
  headGroup.add(upperJaw, lowerJaw);

  // Upper bulbous purple cranium + spots + sculpted green/magenta lip rim + 9 big white fangs
  upperJaw.add(
    part(geometries.dome, purpleHead, [0, 0, 0.11], [0.27, 0.27, 0.33]),
    part(geometries.lowSphere, purpleHead, [0, 0.11, -0.06], [0.24, 0.2, 0.21]),
    part(geometries.torus, lipGreen, [0, 0.01, 0.12], [0.255, 0.31, 0.13], [Math.PI * 0.5, 0, 0]),
    part(geometries.disc, palateRed, [0, 0.005, 0.11], [0.25, 0.31, 1], [Math.PI * 0.5, 0, 0]),
    // Dorsal spiky crest on back of purple head
    part(geometries.cone, purpleSpot, [0, 0.27, -0.08], [0.038, 0.12, 0.045], [-0.45, 0, 0]),
    part(geometries.cone, purpleSpot, [0, 0.2, -0.22], [0.035, 0.11, 0.04], [-0.95, 0, 0]),
  );

  for (const [sx, sy, sz, sr] of [
    [0.16, 0.17, 0.08, 0.052],
    [-0.16, 0.17, 0.08, 0.052],
    [0, 0.23, 0.14, 0.048],
    [0.19, 0.12, -0.07, 0.055],
    [-0.19, 0.12, -0.07, 0.055],
  ]) {
    upperJaw.add(part(geometries.lowSphere, purpleSpot, [sx, sy, sz], [sr, sr * 0.65, sr]));
  }

  for (let i = 0; i < 9; i += 1) {
    const t = (i / 8) * 2 - 1;
    const ang = t * 1.32;
    const fx = Math.sin(ang) * 0.235;
    const fz = 0.12 + Math.cos(ang) * 0.295;
    const big = i === 2 || i === 6 ? 1.24 : 1;
    upperJaw.add(
      part(geometries.cone, toothWhite, [fx, -0.038 * big, fz], [0.026 * big, 0.095 * big, 0.026 * big], [Math.PI - 0.1, 0, 0]),
    );
  }

  // Lower underslung purple jaw + lip + wiggly tongue + 8 interlocking fangs
  const tongue = part(geometries.capsule, tonguePink, [0, 0.03, 0.18], [0.062, 0.17, 0.032], [1.38, 0, 0]);
  lowerJaw.add(
    part(geometries.dome, purpleHead, [0, 0, 0.12], [0.26, 0.22, 0.32], [Math.PI, 0, 0]),
    part(geometries.torus, lipGreen, [0, -0.01, 0.12], [0.245, 0.3, 0.13], [Math.PI * 0.5, 0, 0]),
    part(geometries.disc, palateRed, [0, -0.005, 0.12], [0.24, 0.295, 1], [-Math.PI * 0.5, 0, 0]),
    part(geometries.lowSphere, purpleSpot, [0.15, -0.12, 0.11], [0.048, 0.035, 0.048]),
    part(geometries.lowSphere, purpleSpot, [-0.15, -0.12, 0.11], [0.048, 0.035, 0.048]),
    tongue,
  );

  for (let i = 0; i < 8; i += 1) {
    const t = ((i + 0.5) / 8) * 2 - 1;
    const ang = t * 1.28;
    const fx = Math.sin(ang) * 0.225;
    const fz = 0.12 + Math.cos(ang) * 0.285;
    lowerJaw.add(
      part(geometries.cone, toothWhite, [fx, 0.036, fz], [0.025, 0.09, 0.025], [0.1, 0, 0]),
    );
  }

  const anchors = makeAnchors(
    headGroup,
    [0, 0, 0.42],
    upperJaw,
    [0, 0.28, 0.08],
    stalkGroup,
    [0, 0.52, 0],
  );

  return {
    root,
    height: 1.14,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body, leaves }, ctx, {
        breathe: 0.036,
        sway: 0.05,
        attackPitch: 0.22,
      });
      if (s.dying) return;

      if (s.active) {
        // Wide S-stalk windup (<0.44), thunderous forward lunge & clamp (0.44..0.64), chewing (0.64..1)
        let jawOpen = 0;
        let lungeZ = 0;
        if (s.frame < 0.44) {
          const w = smooth01(s.frame / 0.44);
          jawOpen = 0.92 * w;
          lungeZ = -0.12 * w;
        } else if (s.frame < 0.64) {
          const snap = smooth01((s.frame - 0.44) / 0.2);
          jawOpen = 0.92 * (1 - snap);
          lungeZ = -0.12 + 0.42 * snap;
        } else {
          const chewPhase = (s.frame - 0.64) / 0.36;
          jawOpen = Math.abs(Math.sin(chewPhase * Math.PI * 2)) * 0.22;
          lungeZ = 0.3 * (1 - smooth01(chewPhase));
        }
        headGroup.position.set(0, 0.74 - Math.max(0, lungeZ) * 0.08, 0.05 + lungeZ);
        upperJaw.rotation.x = -jawOpen;
        lowerJaw.rotation.x = jawOpen * 0.78;
        tongue.rotation.z = Math.sin(s.time * 18) * 0.22;
      } else {
        const pant = 0.26 + Math.sin(s.time * 2.7) * 0.1;
        headGroup.position.set(0, 0.74, 0.05);
        headGroup.rotation.y = Math.sin(s.time * 1.5) * 0.08;
        upperJaw.rotation.x = -pant;
        lowerJaw.rotation.x = pant * 0.82;
        tongue.rotation.z = Math.sin(s.time * 3.6) * 0.14;
      }
    },
  };
}

// 8. glassjaw-flower — 玻璃颚花 (Translucent emerald/cyan glassMat crystalline scissor-jaw blossom)
function buildGlassjawFlower(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const emeraldGlass = glassMat(0x34e8a6, 0.56);
  const cyanGlass = glassMat(0x63f2ff, 0.5);
  const prismCoreGlow = glowMat(0x7ef9ff, 1.45);
  const hingeMetal = metalMat(0x9be8cf, 0.2, 0.84);
  const jadeStemMat = mat(0x2d8f58, { roughness: 0.32, metalness: 0.22, flatShading: true });

  const leaves = buildLeafRing(body, {
    count: 5,
    radius: 0.28,
    length: 0.29,
    width: 0.14,
    y: 0.025,
    color: 0x2f995c,
    tilt: 0.16,
  });

  // Crystalline basal shards
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * TAU + 0.4;
    body.add(
      part(
        geometries.octa,
        emeraldGlass,
        [Math.cos(a) * 0.19, 0.11, Math.sin(a) * 0.19],
        [0.055, 0.14, 0.055],
        [0.25, -a, 0.2],
      ),
    );
  }

  // Faceted crystal stem + precision mechanical scissor hinge hub
  const { stemGroup, top } = buildStem(body, {
    height: 0.62,
    rBottom: 0.075,
    rTop: 0.058,
    color: 0x31995e,
    lean: 0.05,
  });
  stemGroup.add(part(geometries.octa, hingeMetal, [0, 0.32, 0], [0.09, 0.07, 0.09]));

  const blossom = group([0, 0.03, 0.02]);
  top.add(blossom);

  // Scissor hinge axle + glowing cyan refraction core
  const hingeAxle = part(geometries.cyl, hingeMetal, [0, 0, 0], [0.075, 0.22, 0.075], [0, 0, Math.PI * 0.5]);
  const hingeGem = part(geometries.octa, prismCoreGlow, [0, 0, 0.04], [0.08, 0.08, 0.08]);
  blossom.add(hingeAxle, hingeGem);

  // Faceted crystal jaw shell: semi-opaque so the silhouette stays readable in the arena.
  const crystalShell = mat(0x2fd59a, {
    roughness: 0.12,
    metalness: 0.28,
    flatShading: true,
    emissive: 0x0b5a44,
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.88,
    depthWrite: true,
  });
  const crystalShellDeep = mat(0x1d9f86, {
    roughness: 0.14,
    metalness: 0.3,
    flatShading: true,
    emissive: 0x0a4a52,
    emissiveIntensity: 0.5,
    transparent: true,
    opacity: 0.9,
    depthWrite: true,
  });
  const mouthInner = mat(0x0d3a3f, { roughness: 0.5, emissive: 0x135d66, emissiveIntensity: 0.7, side: T.DoubleSide });
  const crystalTooth = glowMat(0xdcffff, 0.85);

  // Crystal petal crown fanning behind the jaws (晶棱 petals)
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU + Math.PI / 6;
    blossom.add(
      part(
        CUSTOM_GEO.triPrism,
        i % 2 ? emeraldGlass : cyanGlass,
        [Math.cos(a) * 0.23, Math.sin(a) * 0.21, -0.1],
        [0.13, 0.24, 0.035],
        [-0.3, 0, a - Math.PI / 2],
      ),
    );
  }

  // Articulated upper & lower crystal jaws hinged at the back (shear open / snap shut)
  const upperShear = group([0, 0.01, -0.1]);
  const lowerShear = group([0, -0.01, -0.1]);
  blossom.add(upperShear, lowerShear);

  upperShear.add(
    part(CUSTOM_GEO.gemDome, crystalShell, [0, 0, 0.17], [0.25, 0.21, 0.27]),
    part(CUSTOM_GEO.gemDome, mouthInner, [0, -0.002, 0.17], [0.235, 0.17, 0.255]),
    part(geometries.torus, hingeMetal, [0, 0.004, 0.17], [0.25, 0.27, 0.12], [Math.PI * 0.5, 0, 0]),
    part(geometries.octa, prismCoreGlow, [0, 0.215, 0.13], [0.05, 0.07, 0.05]),
  );
  lowerShear.add(
    part(CUSTOM_GEO.gemDome, crystalShellDeep, [0, 0, 0.16], [0.23, 0.15, 0.25], [Math.PI, 0, 0]),
    part(geometries.disc, mouthInner, [0, 0.004, 0.16], [0.21, 0.23, 1], [-Math.PI * 0.5, 0, 0]),
    part(geometries.torus, hingeMetal, [0, -0.004, 0.16], [0.23, 0.25, 0.1], [Math.PI * 0.5, 0, 0]),
  );
  // Shard teeth along the front rim of both jaws
  for (let i = 0; i < 7; i += 1) {
    const a = (-0.42 + (i / 6) * 0.84) * Math.PI; // front arc
    const ux = Math.sin(a);
    const uz = Math.cos(a);
    upperShear.add(
      part(geometries.cone, crystalTooth, [ux * 0.215, -0.04, 0.17 + uz * 0.235], [0.026, 0.085, 0.026], [Math.PI, 0, 0]),
    );
    if (i % 2 === 0) {
      lowerShear.add(
        part(geometries.cone, crystalTooth, [ux * 0.195, 0.035, 0.16 + uz * 0.215], [0.022, 0.07, 0.022]),
      );
    }
  }
  buildEyes(upperShear, {
    y: 0.17,
    z: 0.32,
    spread: 0.085,
    size: 0.045,
    angry: true,
    glowColor: 0x70f8ff,
    pupilColor: 0x0a3d38,
  });

  const anchors = makeAnchors(
    blossom,
    [0, 0, 0.36],
    upperShear,
    [0, 0.26, 0.2],
    stemGroup,
    [0, 0.5, 0],
  );

  return {
    root,
    height: 1.04,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body, leaves }, ctx, {
        breathe: 0.032,
        sway: 0.042,
        attackPitch: 0.24,
      });
      if (s.dying) return;

      if (s.active) {
        // Double scissor-shear snap: vertical bite + lateral scissor cross-shear!
        const shearCycle = Math.sin(s.frame * Math.PI * 2);
        const open = s.frame < 0.36
          ? smooth01(s.frame / 0.36)
          : Math.abs(Math.sin((s.frame - 0.36) * Math.PI * 2.5)) * 0.55;
        blossom.position.z = 0.02 + Math.sin(s.frame * Math.PI) * 0.2;
        upperShear.rotation.set(-0.68 * open, shearCycle * 0.22, shearCycle * 0.12);
        lowerShear.rotation.set(0.62 * open, -shearCycle * 0.22, -shearCycle * 0.12);
        hingeGem.scale.setScalar(0.08 * (1 + Math.sin(s.frame * Math.PI) * 0.35));
      } else {
        const click = 0.16 + Math.max(0, Math.sin(s.time * 3.8)) * 0.14;
        blossom.position.z = 0.02;
        upperShear.rotation.set(-click, Math.sin(s.time * 1.9) * 0.05, 0);
        lowerShear.rotation.set(click * 0.9, -Math.sin(s.time * 1.9) * 0.05, 0);
        hingeGem.scale.setScalar(0.08);
      }
    },
  };
}

// 9. classic-spikeweed — 地刺 (Low ground-hugging woven thorny bramble ring + gleaming ivory/steel spikes)
function buildSpikeweed(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const brambleBrown = mat(0x634c29, { roughness: 0.74 });
  const brambleOlive = mat(0x4b6b29, { roughness: 0.64 });
  const ivorySpikeMat = mat(0xf5eedc, { roughness: 0.26, metalness: 0.12 });
  const steelTipMat = metalMat(0xdce4ee, 0.22, 0.82);

  // Low ground-hugging woven thorny bramble mat & concentric vine rings
  const outerBramble = part(
    geometries.torus,
    brambleBrown,
    [0, 0.038, 0],
    [0.45, 0.45, 0.16],
    [Math.PI * 0.5, 0, 0],
  );
  const innerBramble = part(
    geometries.torus,
    brambleOlive,
    [0, 0.045, 0],
    [0.27, 0.27, 0.15],
    [Math.PI * 0.5, 0, 0],
  );
  const soilMatPad = part(geometries.cyl, mat(0x3d2e1b, { roughness: 0.88 }), [0, 0.016, 0], [0.43, 0.03, 0.43]);
  body.add(soilMatPad, outerBramble, innerBramble);

  // Criss-crossing woven thorny bramble ribs & low barbed leaves
  buildLeafRing(body, {
    count: 7,
    radius: 0.36,
    length: 0.2,
    width: 0.11,
    y: 0.02,
    color: 0x4f752b,
    tilt: 0.06,
  });

  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI;
    body.add(
      part(geometries.cyl, brambleBrown, [0, 0.042, 0], [0.024, 0.88, 0.024], [Math.PI * 0.5, a, 0]),
    );
  }

  // Sneaky low-profile glowing amber eyes nestled in front +Z bramble weave
  buildEyes(body, {
    y: 0.082,
    z: 0.34,
    spread: 0.095,
    size: 0.038,
    angry: true,
    glowColor: 0xffe066,
    pupilColor: 0x241706,
  });

  // 11 gleaming ivory/steel 3D spikes on animated vertical thrust mounts
  const spikes = [];
  const spikeLayout = [
    [0, 0, 1.25],
    [0.19, 0.12, 1.05],
    [-0.19, 0.12, 1.05],
    [0.18, -0.14, 1.02],
    [-0.18, -0.14, 1.02],
    [0, -0.24, 0.98],
    [0.37, 0.04, 0.88],
    [-0.37, 0.04, 0.88],
    [0.26, 0.28, 0.84],
    [-0.26, 0.28, 0.84],
    [0, -0.4, 0.85],
  ];
  for (const [sx, sz, sScale] of spikeLayout) {
    const spikeNode = group([sx, 0.03, sz]);
    const ivoryBase = part(geometries.cone, ivorySpikeMat, [0, 0.08 * sScale, 0], [0.044 * sScale, 0.16 * sScale, 0.044 * sScale]);
    const steelPoint = part(geometries.cone, steelTipMat, [0, 0.155 * sScale, 0], [0.024 * sScale, 0.09 * sScale, 0.024 * sScale]);
    spikeNode.add(ivoryBase, steelPoint);
    body.add(spikeNode);
    spikes.push(spikeNode);
  }

  const anchors = makeAnchors(
    body,
    [0, 0.16, 0.22],
    body,
    [0, 0.24, 0],
    body,
    [0, 0.1, 0],
  );

  return {
    root,
    height: 0.26,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body }, ctx, {
        breathe: 0.025,
        sway: 0.015,
        hideScale: 0.6,
        attackPitch: 0.03,
      });
      if (s.dying) return;

      for (let i = 0; i < spikes.length; i += 1) {
        const sp = spikes[i];
        if (s.active) {
          // Rapid staggered upward spike thrust!
          const jab = Math.max(0, Math.sin(s.frame * Math.PI * 3 - i * 0.35));
          sp.scale.set(1 + jab * 0.14, 1 + jab * 1.15, 1 + jab * 0.14);
          sp.position.y = 0.03 + jab * 0.045;
        } else {
          const idleWave = 1 + Math.sin(s.time * 3.4 + i * 0.7) * 0.09;
          sp.scale.set(1, idleWave, 1);
          sp.position.y = 0.03;
        }
      }
    },
  };
}

// 10. classic-spikerock — 地刺王 (Dark-granite & quartz crystal spike fortress)
function buildSpikerock(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const graniteDark = mat(0x3a3c45, { roughness: 0.8, metalness: 0.15, flatShading: true });
  const graniteLight = mat(0x5c606e, { roughness: 0.72, metalness: 0.18, flatShading: true });
  const ironHornMat = metalMat(0x98a2b3, 0.26, 0.84);
  const quartzGlass = glassMat(0xcceeff, 0.72);
  const mineralGlow = glowMat(0x7ae4ff, 1.35);

  // Heavy interlocking dark-granite bedrock fortress ring
  const bedrockBase = part(geometries.cyl, graniteDark, [0, 0.035, 0], [0.51, 0.07, 0.51]);
  body.add(bedrockBase);

  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * TAU;
    const slabMat = i % 2 === 0 ? graniteDark : graniteLight;
    body.add(
      part(
        geometries.octa,
        slabMat,
        [Math.sin(a) * 0.44, 0.07, Math.cos(a) * 0.44],
        [0.125, 0.08, 0.11],
        [0.12, a, 0.15],
      ),
    );
  }

  // Armored granite brow visor & glowing mineral eyes + steel fang grille at +Z
  const visor = part(geometries.box, graniteLight, [0, 0.135, 0.39], [0.28, 0.042, 0.09], [0.22, 0, 0]);
  body.add(visor);
  buildEyes(body, {
    y: 0.105,
    z: 0.395,
    spread: 0.095,
    size: 0.04,
    angry: true,
    glowColor: 0x8ef0ff,
    pupilColor: 0x112a38,
  });
  for (const gx of [-0.075, -0.025, 0.025, 0.075]) {
    body.add(part(geometries.cone, ironHornMat, [gx, 0.06, 0.435], [0.016, 0.055, 0.016]));
  }

  // Multi-tier jagged mineral & quartz crystal horns
  const hornTiers = [];

  // Tier 1: Central trio of massive faceted quartz + steel-core mega-horns
  const centerSpecs = [
    [0, -0.02, 1.25, 0],
    [0.14, 0.06, 1.02, -0.16],
    [-0.14, 0.06, 1.02, 0.16],
  ];
  for (const [hx, hz, hs, tiltZ] of centerSpecs) {
    const horn = group([hx, 0.05, hz], [0, 0, tiltZ]);
    horn.add(
      part(CUSTOM_GEO.triPrism, ironHornMat, [0, 0.11 * hs, 0], [0.08 * hs, 0.22 * hs, 0.08 * hs], [-Math.PI * 0.5, 0, 0]),
      part(geometries.cone, quartzGlass, [0, 0.15 * hs, 0], [0.082 * hs, 0.29 * hs, 0.072 * hs]),
      part(geometries.octa, mineralGlow, [0, 0.09 * hs, 0], [0.036 * hs, 0.12 * hs, 0.036 * hs]),
    );
    body.add(horn);
    hornTiers.push({ node: horn, tier: 0 });
  }

  // Tier 2: Middle ring of 6 heavy iron-granite war spikes
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU + 0.35;
    const horn = group([Math.sin(a) * 0.27, 0.045, Math.cos(a) * 0.26], [Math.cos(a) * 0.14, 0, -Math.sin(a) * 0.14]);
    horn.add(
      part(geometries.cone, ironHornMat, [0, 0.12, 0], [0.058, 0.24, 0.052]),
      part(geometries.octa, graniteDark, [0, 0.04, 0], [0.068, 0.06, 0.068]),
    );
    body.add(horn);
    hornTiers.push({ node: horn, tier: 1 });
  }

  // Tier 3: Outer perimeter of 8 angled jagged mineral shards
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU + 0.2;
    if (Math.cos(a) > 0.82) continue; // Keep visor eyes clear
    const horn = group([Math.sin(a) * 0.43, 0.05, Math.cos(a) * 0.42], [Math.cos(a) * 0.32, 0, -Math.sin(a) * 0.32]);
    horn.add(
      part(geometries.cone, i % 2 === 0 ? quartzGlass : graniteLight, [0, 0.095, 0], [0.046, 0.19, 0.042]),
    );
    body.add(horn);
    hornTiers.push({ node: horn, tier: 2 });
  }

  const anchors = makeAnchors(
    body,
    [0, 0.2, 0.28],
    body,
    [0, 0.37, 0],
    body,
    [0, 0.14, 0],
  );

  return {
    root,
    height: 0.38,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body }, ctx, {
        breathe: 0.02,
        sway: 0.012,
        hideScale: 0.65,
        attackPitch: 0.04,
      });
      if (s.dying) return;

      for (let i = 0; i < hornTiers.length; i += 1) {
        const { node, tier } = hornTiers[i];
        if (s.active) {
          const wave = Math.max(0, Math.sin(s.frame * Math.PI * 2.5 - tier * 0.45));
          node.scale.set(1 + wave * 0.18, 1 + wave * 1.1, 1 + wave * 0.18);
          node.position.y = 0.05 + wave * 0.055;
        } else {
          node.scale.set(1, 1 + Math.sin(s.time * 2.6 + tier) * 0.06, 1);
          node.position.y = 0.05;
        }
      }
    },
  };
}

// 11. classic-doom-shroom — 毁灭菇 (Menacing obsidian nuclear mushroom cap with glowing crimson magma cracks)
function buildDoomShroom(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const obsidianMat = mat(0x211d24, { roughness: 0.68, metalness: 0.12 });
  const charcoalMat = mat(0x2f2933, { roughness: 0.62 });
  const gillDarkRed = mat(0x42151a, { roughness: 0.58, side: T.DoubleSide });
  const magmaCrimson = glowMat(0xff2614, 1.65);
  const magmaAmber = glowMat(0xff7b1c, 1.4);

  // Scorched volcanic basalt ring base with glowing magma vents
  const ashBase = part(geometries.cyl, obsidianMat, [0, 0.025, 0], [0.34, 0.05, 0.34]);
  body.add(ashBase);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU;
    body.add(
      part(geometries.octa, charcoalMat, [Math.cos(a) * 0.31, 0.05, Math.sin(a) * 0.31], [0.075, 0.05, 0.065], [0, -a, 0.2]),
      part(geometries.box, magmaCrimson, [Math.cos(a + 0.5) * 0.26, 0.032, Math.sin(a + 0.5) * 0.26], [0.08, 0.018, 0.022], [0, -(a + 0.5), 0]),
    );
  }

  const nuclearBody = group([0, 0.04, 0]);
  body.add(nuclearBody);

  // Thick charcoal nuclear stalk
  const stalk = part(geometries.cyl, charcoalMat, [0, 0.25, 0], [0.195, 0.48, 0.185]);
  const atomicCollar = part(geometries.torus, obsidianMat, [0, 0.38, 0], [0.22, 0.21, 0.18], [Math.PI * 0.5, 0, 0]);
  nuclearBody.add(stalk, atomicCollar);

  // Heavy scowling brow & angry glowing crimson-red nuclear eyes + fissure grimace
  buildEyes(nuclearBody, {
    y: 0.28,
    z: 0.175,
    spread: 0.088,
    size: 0.056,
    angry: true,
    glowColor: 0xff1e1e,
    pupilColor: 0xfff0a6,
  });
  const grimace = part(geometries.box, magmaCrimson, [0, 0.16, 0.185], [0.13, 0.024, 0.025]);
  nuclearBody.add(grimace);

  // Menacing bulbous atomic-cloud obsidian mushroom cap + glowing crimson magma cracks
  const capGroup = group([0, 0.47, 0]);
  nuclearBody.add(capGroup);

  const mainCap = part(geometries.dome, obsidianMat, [0, 0, 0], [0.49, 0.44, 0.47]);
  const upperCloud = part(geometries.lowSphere, charcoalMat, [0, 0.35, 0], [0.33, 0.2, 0.32]);
  const capUnderside = part(geometries.disc, gillDarkRed, [0, 0.006, 0], [0.47, 0.45, 1], [Math.PI * 0.5, 0, 0]);
  capGroup.add(mainCap, upperCloud, capUnderside);

  const magmaGroup = group();
  capGroup.add(magmaGroup);

  // Sculpted jagged magma cracks & volcanic crater rings across obsidian cap
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU + 0.22;
    const crackColor = i % 2 === 0 ? magmaCrimson : magmaAmber;
    magmaGroup.add(
      part(
        geometries.box,
        crackColor,
        [Math.sin(a) * 0.36, 0.19, Math.cos(a) * 0.35],
        [0.026, 0.24, 0.04],
        [-Math.cos(a) * 0.55, a, Math.sin(a) * 0.55],
      ),
    );
  }
  for (const [cx, cy, cz, cr] of [
    [0, 0.49, 0.06, 0.09],
    [0.24, 0.31, 0.19, 0.07],
    [-0.25, 0.29, 0.17, 0.072],
    [0.19, 0.34, -0.22, 0.068],
    [-0.18, 0.33, -0.21, 0.068],
  ]) {
    magmaGroup.add(
      part(geometries.torus, obsidianMat, [cx, cy, cz], [cr, cr, 0.28], [Math.PI * 0.42, 0, 0]),
      part(geometries.lowSphere, magmaAmber, [cx, cy - 0.01, cz], [cr * 0.72, cr * 0.32, cr * 0.72]),
    );
  }

  const anchors = makeAnchors(
    nuclearBody,
    [0, 0.24, 0.24],
    capGroup,
    [0, 0.52, 0],
    nuclearBody,
    [0, 0.46, 0],
  );

  return {
    root,
    height: 1.04,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body }, ctx, {
        breathe: 0.032,
        sway: 0.03,
        speed: 2.1,
        attackPitch: 0.08,
      });
      if (s.dying) return;

      if (s.active) {
        // Violent pre-detonation nuclear swelling & critical high-frequency tremor!
        const charge = smooth01(s.frame);
        const beat = Math.sin(s.frame * Math.PI * 5) * 0.08;
        const swell = 1 + charge * 0.38 + beat;
        const jitterX = Math.sin(s.time * 52) * 0.028 * (0.3 + charge);
        const jitterZ = Math.cos(s.time * 47) * 0.028 * (0.3 + charge);
        nuclearBody.position.set(jitterX, 0.04, jitterZ);
        nuclearBody.scale.set(swell, 1 + charge * 0.32 - beat * 0.4, swell);
        magmaGroup.scale.setScalar(1 + charge * 0.06);
      } else {
        // Ominous slow atomic double-heartbeat pulse
        const heart = Math.pow(Math.max(0, Math.sin(s.time * 3.2)), 6) * 0.055;
        nuclearBody.position.set(0, 0.04, 0);
        nuclearBody.scale.set(1 + heart, 1 + heart * 0.8, 1 + heart);
        magmaGroup.scale.setScalar(1 + heart * 0.5);
      }
    },
  };
}

// 12. classic-potato-mine — 土豆地雷 (Chunky half-buried spud + dirt collar + buck-tooth grin + pulsing red beacon)
function buildPotatoMine(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const soilDark = mat(0x4d331d, { roughness: 0.88, flatShading: true });
  const soilMid = mat(0x6b4728, { roughness: 0.84, flatShading: true });
  const pebbleMat = mat(0x83807a, { roughness: 0.76, flatShading: true });
  const potatoMat = mat(0xc99546, { roughness: 0.62 });
  const dimpleMat = mat(0x8f6324, { roughness: 0.7 });
  const toothMat = mat(0xfcf9ef, { roughness: 0.22 });
  const mouthDark = mat(0x361e0c, { roughness: 0.78 });
  const rodMetal = metalMat(0xb4bec9, 0.24, 0.86);
  const beaconGlow = glowMat(0xff2020, 1.85);
  const beaconHalo = glassMat(0xff4242, 0.36);

  // Chunky dirt & pebble collar around buried base
  const dirtCollar = group();
  body.add(dirtCollar);
  for (let i = 0; i < 11; i += 1) {
    const a = (i / 11) * TAU;
    const r = 0.35 + (i % 2) * 0.035;
    dirtCollar.add(
      part(
        geometries.lowSphere,
        i % 2 === 0 ? soilDark : soilMid,
        [Math.sin(a) * r, 0.055, Math.cos(a) * r],
        [0.115, 0.068, 0.1],
        [0, a, 0],
      ),
    );
  }
  for (const [px, pz] of [[0.39, 0.16], [-0.36, 0.2], [0.14, -0.39]]) {
    dirtCollar.add(part(geometries.octa, pebbleMat, [px, 0.045, pz], [0.048, 0.036, 0.045], [0.3, 0.5, 0.2]));
  }
  // Tiny cute green sprout leaves on side of dirt mound
  dirtCollar.add(
    part(geometries.lowSphere, mat(0x5ab836), [0.34, 0.095, -0.1], [0.055, 0.018, 0.03], [0, 0.4, 0.35]),
    part(geometries.lowSphere, mat(0x5ab836), [0.37, 0.085, -0.04], [0.045, 0.016, 0.026], [0, -0.3, 0.2]),
  );

  // Chunky half-buried spud dome
  const spud = group([0, 0.17, 0]);
  body.add(spud);

  const spudMain = part(geometries.sphere, potatoMat, [0, 0.05, 0], [0.32, 0.22, 0.3]);
  const spudLumpL = part(geometries.lowSphere, potatoMat, [0.15, 0.06, -0.05], [0.17, 0.18, 0.17]);
  const spudLumpR = part(geometries.lowSphere, potatoMat, [-0.14, 0.04, -0.06], [0.18, 0.17, 0.16]);
  spud.add(spudMain, spudLumpL, spudLumpR);

  for (const [dx, dy, dz] of [[0.23, 0.11, 0.12], [-0.24, 0.09, 0.1], [0.16, 0.16, -0.18], [-0.15, 0.14, -0.19]]) {
    spud.add(part(geometries.lowSphere, dimpleMat, [dx, dy, dz], [0.03, 0.022, 0.03]));
  }

  // Eager wide eyes & goofy-fierce buck-tooth grin
  buildEyes(spud, {
    y: 0.08,
    z: 0.27,
    spread: 0.105,
    size: 0.058,
    pupilColor: 0x17120c,
  });
  const grinSlot = part(geometries.box, mouthDark, [0, -0.035, 0.282], [0.17, 0.058, 0.035]);
  const buckToothL = part(geometries.box, toothMat, [0.032, -0.038, 0.298], [0.048, 0.058, 0.026]);
  const buckToothR = part(geometries.box, toothMat, [-0.032, -0.038, 0.298], [0.048, 0.058, 0.026]);
  spud.add(grinSlot, buckToothL, buckToothR);

  // Metal rod antenna + pulsing glowing red beacon sphere
  const antennaPivot = group([0, 0.27, 0]);
  spud.add(antennaPivot);

  const grommet = part(geometries.cyl, metalMat(0x6d7680), [0, 0.01, 0], [0.055, 0.035, 0.055]);
  const rod = part(geometries.cyl, rodMetal, [0, 0.11, 0], [0.016, 0.19, 0.016]);
  const beaconGroup = group([0, 0.22, 0]);
  const beaconCore = part(geometries.sphere, beaconGlow, [0, 0, 0], [0.062, 0.062, 0.062]);
  const beaconShell = part(geometries.sphere, beaconHalo, [0, 0, 0], [0.088, 0.088, 0.088]);
  beaconGroup.add(beaconCore, beaconShell);
  antennaPivot.add(grommet, rod, beaconGroup);

  const anchors = makeAnchors(
    spud,
    [0, -0.02, 0.32],
    beaconGroup,
    [0, 0.06, 0],
    spud,
    [0, 0.06, 0],
  );

  return {
    root,
    height: 0.68,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body }, ctx, {
        breathe: 0.03,
        sway: 0.025,
        hideScale: 0.42,
        attackPitch: 0.08,
      });
      if (s.dying) return;

      if (s.active) {
        // Armed frantic countdown strobe & spud puff!
        const flash = 1 + Math.abs(Math.sin(s.time * 28)) * 0.48;
        beaconGroup.scale.setScalar(flash);
        antennaPivot.rotation.z = Math.sin(s.time * 36) * 0.18;
        const swell = 1 + smooth01(s.frame) * 0.22;
        spud.scale.set(swell, 1 + smooth01(s.frame) * 0.16, swell);
        spud.position.y = 0.17 + smooth01(s.frame) * 0.05;
      } else if (s.moving) {
        // 3★ tracking mine burrowing scurry
        const hop = Math.abs(Math.sin(s.time * 12));
        spud.position.y = 0.17 + hop * 0.06;
        spud.scale.set(1, 1, 1);
        antennaPivot.rotation.z = Math.sin(s.time * 12) * 0.22;
        beaconGroup.scale.setScalar(1 + hop * 0.25);
      } else {
        // Steady armed radar blink
        const blink = 0.92 + Math.pow(Math.max(0, Math.sin(s.time * 4.2)), 4) * 0.36;
        beaconGroup.scale.setScalar(blink);
        antennaPivot.rotation.z = Math.sin(s.time * 2.5) * 0.08;
        spud.scale.set(1, 1, 1);
        spud.position.y = 0.17;
      }
    },
  };
}

// 13. classic-squash — 窝瓜 (Heavy ridged pear-shaped green/gold squash + thick angry eyebrows)
function buildSquash(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const squashGreen = mat(0x88ab41, { roughness: 0.48 });
  const squashGold = mat(0xc7b854, { roughness: 0.46 });
  const browDark = mat(0x334d14, { roughness: 0.62 });
  const stemWood = mat(0x6e5429, { roughness: 0.72 });

  const gourd = group([0, 0, 0]);
  body.add(gourd);

  // Heavy pear-shaped lathe body + 8 vertical sculpted gourd ribs + curled stem peduncle
  const pearCore = part(CUSTOM_GEO.pearSquash, squashGreen, [0, 0, 0], [0.98, 0.96, 0.95]);
  const bellyGlow = part(geometries.lowSphere, squashGold, [0, 0.28, 0.06], [0.35, 0.25, 0.34]);
  gourd.add(pearCore, bellyGlow);

  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU + Math.PI / 8;
    const ribMat = i % 2 === 0 ? squashGreen : squashGold;
    gourd.add(
      part(
        geometries.lowSphere,
        ribMat,
        [Math.sin(a) * 0.22, 0.34, Math.cos(a) * 0.21],
        [0.18, 0.34, 0.22],
        [0, a, 0],
      ),
      part(
        geometries.lowSphere,
         squashGreen,
        [Math.sin(a) * 0.14, 0.67, Math.cos(a) * 0.14],
        [0.13, 0.25, 0.15],
        [0, a, 0],
      ),
    );
  }

  const topStem = part(geometries.cyl, stemWood, [0, 0.98, -0.01], [0.042, 0.11, 0.042], [-0.24, 0, 0.18]);
  const stemCap = part(geometries.torus, browDark, [0, 0.935, 0], [0.085, 0.085, 0.22], [Math.PI * 0.5, 0, 0]);
  gourd.add(topStem, stemCap);

  // Dramatic thick angry overhanging eyebrows + glaring eyes + jutting grumpy underbite jaw
  const heavyBrowL = part(geometries.box, browDark, [0.125, 0.645, 0.285], [0.23, 0.078, 0.12], [0.2, -0.14, 0.34]);
  const heavyBrowR = part(geometries.box, browDark, [-0.125, 0.645, 0.285], [0.23, 0.078, 0.12], [0.2, 0.14, -0.34]);
  const browKnot = part(geometries.lowSphere, squashGreen, [0, 0.62, 0.31], [0.065, 0.055, 0.05]);
  gourd.add(heavyBrowL, heavyBrowR, browKnot);

  buildEyes(gourd, {
    y: 0.56,
    z: 0.275,
    spread: 0.11,
    size: 0.056,
    scleraColor: 0xfff8cc,
    pupilColor: 0x1a1c0e,
  });

  const grumpyJaw = part(geometries.lowSphere, squashGold, [0, 0.34, 0.34], [0.25, 0.11, 0.14]);
  const frownLine = part(
    geometries.torus,
    browDark,
    [0, 0.355, 0.425],
    [0.12, 0.055, 0.07],
    [-0.18, 0, 0],
  );
  gourd.add(grumpyJaw, frownLine);

  const anchors = makeAnchors(
    gourd,
    [0, 0.38, 0.44],
    gourd,
    [0, 0.96, 0],
    gourd,
    [0, 0.45, 0],
  );

  return {
    root,
    height: 1.04,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      if (s.dying) {
        applyCommonPlantMotion({ root: body }, ctx);
        return;
      }

      if (s.active) {
        // Crouch pancake flat (<0.26) -> leap high into air (0.26..0.72) -> heavy smash impact (0.72..1)!
        body.rotation.set(0, 0, 0);
        body.scale.set(1, 1, 1);
        if (s.frame < 0.26) {
          const c = smooth01(s.frame / 0.26);
          const sy = 1 - c * 0.38;
          const sxz = 1 / Math.sqrt(sy);
          gourd.position.set(0, 0, 0);
          gourd.scale.set(sxz, sy, sxz);
          gourd.rotation.x = -0.1 * c;
        } else if (s.frame < 0.74) {
          const u = (s.frame - 0.26) / 0.48;
          const arc = Math.sin(u * Math.PI);
          const sy = 0.62 + arc * 0.62;
          const sxz = 1 / Math.sqrt(sy);
          gourd.position.set(0, arc * 0.56, Math.sin(u * Math.PI * 0.5) * 0.16);
          gourd.scale.set(sxz, sy, sxz);
          gourd.rotation.x = 0.22 * arc;
        } else {
          const land = (s.frame - 0.74) / 0.26;
          const impact = Math.sin((1 - land) * Math.PI * 0.5);
          const sy = 1 - impact * 0.36;
          const sxz = 1 / Math.sqrt(sy);
          gourd.position.set(0, 0, 0.16 * (1 - smooth01(land)));
          gourd.scale.set(sxz, sy, sxz);
          gourd.rotation.x = 0;
        }
      } else {
        gourd.position.set(0, 0, 0);
        gourd.scale.set(1, 1, 1);
        gourd.rotation.y = Math.sin(s.time * 1.6) * 0.08;
        gourd.rotation.x = 0;
        applyCommonPlantMotion({ root: body }, ctx, {
          breathe: 0.036,
          sway: 0.04,
          speed: 2.2,
        });
      }
    },
  };
}

// 14. classic-cherry-bomb — 樱桃炸弹 (Twin glossy ruby-red cherries + arched V-stems + sparking fuse)
function buildCherryBomb(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const rubyGloss = mat(0xd8192a, { roughness: 0.15, metalness: 0.12 });
  const rubyHot = mat(0xf02b3a, { roughness: 0.16, metalness: 0.1, emissive: 0x5c060c, emissiveIntensity: 0.25 });
  const stemGreen = mat(0x4ba832, { roughness: 0.44 });
  const leafGreen = mat(0x5ec73c, { roughness: 0.42 });
  const darkMouth = mat(0x2b080d, { roughness: 0.72 });
  const toothWhite = mat(0xfcfaf2, { roughness: 0.2 });
  const fuseCordMat = mat(0xc7a875, { roughness: 0.74 });
  const sparkCore = glowMat(0xffe14d, 2.1);
  const sparkRay = glowMat(0xff6b1a, 1.7);

  // Left Cherry (fierce big brother)
  const cherryL = group([-0.24, 0.27, 0.02], [0, 0.14, -0.14]);
  cherryL.add(
    part(geometries.sphere, rubyGloss, [0, 0, 0], [0.255, 0.245, 0.25]),
    part(geometries.torus, rubyHot, [0, 0.22, 0], [0.055, 0.055, 0.25], [Math.PI * 0.5, 0, 0]),
  );
  buildEyes(cherryL, {
    y: 0.06,
    z: 0.225,
    spread: 0.088,
    size: 0.05,
    angry: true,
    scleraColor: 0xfff5c0,
    pupilColor: 0x1a0808,
  });
  cherryL.add(
    part(geometries.box, darkMouth, [0, -0.065, 0.232], [0.165, 0.058, 0.03]),
    part(geometries.box, toothWhite, [0, -0.052, 0.244], [0.145, 0.022, 0.02]),
    part(geometries.box, toothWhite, [0, -0.078, 0.244], [0.135, 0.02, 0.02]),
  );

  // Right Cherry (manic grinning brother)
  const cherryR = group([0.25, 0.24, -0.02], [0, -0.18, 0.16]);
  cherryR.add(
    part(geometries.sphere, rubyHot, [0, 0, 0], [0.235, 0.228, 0.23]),
    part(geometries.torus, rubyGloss, [0, 0.2, 0], [0.05, 0.05, 0.25], [Math.PI * 0.5, 0, 0]),
  );
  buildEyes(cherryR, {
    y: 0.055,
    z: 0.205,
    spread: 0.082,
    size: 0.048,
    angry: true,
    scleraColor: 0xfff5c0,
    pupilColor: 0x1a0808,
  });
  cherryR.add(
    part(geometries.torus, darkMouth, [0, -0.045, 0.21], [0.08, 0.052, 0.22], [0.1, 0, Math.PI]),
    part(geometries.box, toothWhite, [-0.035, -0.065, 0.224], [0.028, 0.026, 0.02]),
    part(geometries.box, toothWhite, [0.035, -0.065, 0.224], [0.028, 0.026, 0.02]),
  );
  body.add(cherryL, cherryR);

  // Arched green V-stems + twin cherry leaves + sparking fuse tip at apex
  const stemRig = group();
  body.add(stemRig);

  stemRig.add(
    part(CUSTOM_GEO.cherryStemL, stemGreen),
    part(CUSTOM_GEO.cherryStemR, stemGreen),
    part(geometries.lowSphere, stemGreen, [0, 0.845, 0], [0.045, 0.04, 0.045]),
    part(geometries.lowSphere, leafGreen, [-0.12, 0.85, 0.04], [0.11, 0.024, 0.055], [0.2, -0.25, 0.28]),
    part(geometries.lowSphere, leafGreen, [0.11, 0.86, -0.03], [0.095, 0.022, 0.048], [-0.15, 0.3, -0.32]),
    part(geometries.cyl, fuseCordMat, [0, 0.88, 0.01], [0.016, 0.075, 0.016], [0.18, 0, -0.1]),
  );

  const sparkGroup = group([-0.005, 0.915, 0.02]);
  sparkGroup.add(part(geometries.octa, sparkCore, [0, 0, 0], [0.048, 0.048, 0.048]));
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * TAU;
    sparkGroup.add(
      part(
        geometries.cone,
        sparkRay,
        [Math.cos(a) * 0.055, Math.sin(a) * 0.055, 0],
        [0.018, 0.065, 0.018],
        [0, 0, a - Math.PI * 0.5],
      ),
    );
  }
  stemRig.add(sparkGroup);

  const anchors = makeAnchors(
    body,
    [0, 0.26, 0.28],
    sparkGroup,
    [0, 0.03, 0],
    body,
    [0, 0.38, 0],
  );

  return {
    root,
    height: 0.92,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body }, ctx, {
        breathe: 0.034,
        sway: 0.042,
        attackPitch: 0.1,
      });
      if (s.dying) return;

      sparkGroup.rotation.z = s.time * 14;
      sparkGroup.rotation.y = s.time * 11;

      if (s.active) {
        // Twin cherries puff up massively & tremble under explosive pressure!
        const charge = smooth01(s.frame);
        const swell = 1 + charge * 0.38 + Math.sin(s.time * 42) * 0.04;
        cherryL.scale.setScalar(swell);
        cherryR.scale.setScalar(swell * 1.03);
        cherryL.position.x = -0.24 - charge * 0.05 + Math.sin(s.time * 50) * 0.016;
        cherryR.position.x = 0.25 + charge * 0.05 - Math.sin(s.time * 50) * 0.016;
        sparkGroup.scale.setScalar(1.35 + Math.sin(s.time * 35) * 0.35);
      } else {
        const b1 = 1 + Math.sin(s.time * 5.2) * 0.045;
        const b2 = 1 + Math.sin(s.time * 5.2 + 1.4) * 0.045;
        cherryL.scale.setScalar(b1);
        cherryR.scale.setScalar(b2);
        cherryL.position.x = -0.24;
        cherryR.position.x = 0.25;
        sparkGroup.scale.setScalar(0.95 + Math.sin(s.time * 18) * 0.2);
      }
    },
  };
}

// 15. classic-jalapeno — 火爆辣椒 (Curved glossy crimson chili pepper standing upright + blazing ember glow)
function buildJalapeno(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const chiliRed = mat(0xd91c16, {
    roughness: 0.16,
    metalness: 0.1,
    emissive: 0x4f0700,
    emissiveIntensity: 0.28,
  });
  const calyxGreen = mat(0x3f9e29, { roughness: 0.44 });
  const mouthEmber = glowMat(0xff7b19, 1.65);
  const flameGold = glowMat(0xffbe2e, 1.55);
  const toothWhite = mat(0xfcfaf0, { roughness: 0.2 });

  const pepper = group();
  body.add(pepper);

  // Curved glossy ribbed crimson chili body standing upright + curled green calyx cap & stem
  const chiliMesh = part(CUSTOM_GEO.chiliBody, chiliRed);
  const stemMesh = part(CUSTOM_GEO.chiliStem, calyxGreen);
  const topCap = part(geometries.dome, calyxGreen, [0, 0.91, 0], [0.165, 0.08, 0.165]);
  pepper.add(chiliMesh, topCap, stemMesh);

  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU;
    pepper.add(
      part(
        geometries.cone,
        calyxGreen,
        [Math.sin(a) * 0.15, 0.9, Math.cos(a) * 0.15],
        [0.048, 0.13, 0.025],
        [Math.PI - 0.65, a, 0],
      ),
    );
  }

  // Fiery angry bulging eyes + furrowed crimson brow + clenched 3D teeth & blazing mouth ember glow
  buildEyes(pepper, {
    y: 0.69,
    z: 0.195,
    spread: 0.082,
    size: 0.056,
    angry: true,
    scleraColor: 0xfff0a8,
    pupilColor: 0x260600,
  });

  const mouthGroup = group([0, 0.52, 0.205]);
  mouthGroup.add(
    part(geometries.box, mouthEmber, [0, 0, 0], [0.18, 0.082, 0.036]),
    part(geometries.box, chiliRed, [0, 0.05, 0.01], [0.2, 0.024, 0.03]),
    part(geometries.box, chiliRed, [0, -0.05, 0.01], [0.19, 0.024, 0.03]),
  );
  for (let i = -2; i <= 2; i += 1) {
    mouthGroup.add(
      part(geometries.box, toothWhite, [i * 0.033, 0.02, 0.018], [0.027, 0.032, 0.02]),
      part(geometries.box, toothWhite, [i * 0.033, -0.02, 0.018], [0.027, 0.032, 0.02]),
    );
  }
  pepper.add(mouthGroup);

  // Blazing 3D ember flame wisps around base & shoulders
  const flames = [];
  const flameSpecs = [
    [0.2, 0.44, 0.04, 0.9],
    [-0.21, 0.52, 0.02, 1.0],
    [0.16, 0.14, 0.1, 0.75],
    [-0.17, 0.18, 0.08, 0.8],
  ];
  for (const [fx, fy, fz, fs] of flameSpecs) {
    const wisp = part(
      geometries.cone,
      fs > 0.85 ? flameGold : mouthEmber,
      [fx, fy, fz],
      [0.038 * fs, 0.15 * fs, 0.032 * fs],
      [0.1, 0, fx > 0 ? -0.22 : 0.22],
    );
    pepper.add(wisp);
    flames.push({ wisp, baseY: fy, fs });
  }

  const anchors = makeAnchors(
    pepper,
    [0, 0.52, 0.24],
    pepper,
    [0, 1.06, -0.04],
    pepper,
    [0, 0.54, 0.02],
  );

  return {
    root,
    height: 1.12,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body }, ctx, {
        breathe: 0.038,
        sway: 0.045,
        speed: 3.4,
        attackPitch: 0.14,
      });
      if (s.dying) return;

      for (let i = 0; i < flames.length; i += 1) {
        const f = flames[i];
        const flick = 0.85 + Math.sin(s.time * 16 + i * 1.7) * 0.28;
        f.wisp.scale.y = 0.15 * f.fs * flick * (s.active ? 1.55 : 1);
        f.wisp.position.y = f.baseY + Math.sin(s.time * 12 + i) * 0.02;
      }

      if (s.active) {
        // Whole-lane inferno swell & seething high-frequency clench!
        const surge = smooth01(s.frame);
        pepper.position.x = Math.sin(s.time * 54) * 0.024;
        pepper.scale.set(1 + surge * 0.26, 1 + surge * 0.18, 1 + surge * 0.26);
      } else {
        pepper.position.x = Math.sin(s.time * 22) * 0.006;
        pepper.scale.set(1, 1, 1);
      }
    },
  };
}

// 16. classic-tangle-kelp — 缠绕水草 (Dark sea-green twisting kelp tentacles + water-ripple base + eerie yellow eyes)
function buildTangleKelp(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const abyssKelp = mat(0x143b30, { roughness: 0.56 });
  const seaKelp = mat(0x1f614c, { roughness: 0.46 });
  const tipKelp = mat(0x3ba67d, { roughness: 0.4 });
  const waterGlass = glassMat(0x36bfb8, 0.44);
  const foamGlow = glowMat(0x7af0e8, 0.85, 0.72);
  const eyeYellow = glowMat(0xffe02e, 1.85);

  // Translucent water-ripple base rings
  const waterBase = group([0, 0.02, 0]);
  const outerRipple = part(geometries.torus, waterGlass, [0, 0.01, 0], [0.45, 0.45, 0.11], [Math.PI * 0.5, 0, 0]);
  const innerRipple = part(geometries.torus, foamGlow, [0, 0.02, 0], [0.31, 0.31, 0.1], [Math.PI * 0.5, 0, 0]);
  const poolDisc = part(geometries.cyl, waterGlass, [0, 0, 0], [0.43, 0.022, 0.43]);
  waterBase.add(poolDisc, outerRipple, innerRipple);
  body.add(waterBase);

  // Dense shadowed tangled kelp core mound
  const coreMound = group([0, 0.04, 0]);
  body.add(coreMound);

  coreMound.add(
    part(geometries.dome, abyssKelp, [0, 0, 0], [0.27, 0.44, 0.26]),
    part(geometries.lowSphere, seaKelp, [-0.1, 0.24, -0.04], [0.19, 0.22, 0.18]),
    part(geometries.lowSphere, seaKelp, [0.11, 0.22, -0.03], [0.18, 0.21, 0.17]),
  );

  // Eerie glowing yellow eyes with vertical dark slit pupils peering out of the dark tangle
  for (const side of [-1, 1]) {
    coreMound.add(
      part(geometries.lowSphere, eyeYellow, [side * 0.088, 0.28, 0.215], [0.052, 0.042, 0.032], [0, side * 0.15, side * -0.18]),
      part(geometries.box, mat(0x111a12), [side * 0.09, 0.28, 0.242], [0.012, 0.046, 0.015]),
    );
  }

  // 8 articulated twisting 3D kelp tentacles rising around & above core
  const tentacles = [];
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU + 0.22;
    const radius = i % 2 === 0 ? 0.18 : 0.25;
    const pivot = group([Math.sin(a) * radius, 0.06, Math.cos(a) * radius], [0, a, 0]);
    const tScale = 0.78 + (i % 3) * 0.14;
    const strand = part(
      CUSTOM_GEO.kelpTentacle,
      i % 2 === 0 ? seaKelp : tipKelp,
      [0, 0, 0],
      [tScale, tScale, tScale],
    );
    const bladder = part(geometries.lowSphere, tipKelp, [0.03 * tScale, 0.42 * tScale, 0.06 * tScale], [0.038, 0.05, 0.038]);
    pivot.add(strand, bladder);
    coreMound.add(pivot);
    tentacles.push({ pivot, baseAngle: a, phase: i * 0.85 });
  }

  const anchors = makeAnchors(
    coreMound,
    [0, 0.28, 0.3],
    coreMound,
    [0, 0.78, 0],
    coreMound,
    [0, 0.34, 0],
  );

  return {
    root,
    height: 0.88,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body }, ctx, {
        breathe: 0.03,
        sway: 0.035,
        hideScale: 0.38,
        attackPitch: 0.18,
      });
      if (s.dying) return;

      const ripplePulse = 1 + Math.sin(s.time * 3.2) * 0.055;
      outerRipple.scale.set(0.45 * ripplePulse, 0.45 * ripplePulse, 0.11);
      innerRipple.scale.set(0.31 * (2 - ripplePulse), 0.31 * (2 - ripplePulse), 0.1);

      for (let i = 0; i < tentacles.length; i += 1) {
        const ten = tentacles[i];
        if (s.active) {
          // Whipping forward drag & constricting vortex!
          const lash = Math.sin(s.frame * Math.PI);
          ten.pivot.rotation.x = 0.48 * lash + Math.sin(s.time * 16 + ten.phase) * 0.22;
          ten.pivot.rotation.z = Math.cos(s.time * 14 + ten.phase) * 0.28;
          ten.pivot.rotation.y = ten.baseAngle + lash * 0.65;
        } else {
          ten.pivot.rotation.x = Math.sin(s.time * 2.6 + ten.phase) * 0.16;
          ten.pivot.rotation.z = Math.cos(s.time * 2.2 + ten.phase) * 0.14;
          ten.pivot.rotation.y = ten.baseAngle + Math.sin(s.time * 1.8 + ten.phase) * 0.12;
        }
      }
    },
  };
}

// 17. classic-hypno-shroom — 魅惑菇 (Psychedelic pink/magenta/cyan layered ring mushroom cap that rotates & pulses)
function buildHypnoShroom(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const lilacStem = mat(0xf0ccf7, { roughness: 0.44 });
  const gillMagenta = mat(0xd534f2, { roughness: 0.48, side: T.DoubleSide });
  const neonPink = mat(0xff299c, { roughness: 0.3, emissive: 0x610638, emissiveIntensity: 0.32 });
  const ultraViolet = mat(0x8829e0, { roughness: 0.34, emissive: 0x2a0754, emissiveIntensity: 0.3 });
  const cyanGlow = glowMat(0x2ef2ff, 1.35);
  const goldGlow = glowMat(0xffe44d, 1.25);
  const crownGlow = glowMat(0xff7af6, 1.55);

  const leaves = buildLeafRing(body, {
    count: 5,
    radius: 0.24,
    length: 0.24,
    width: 0.14,
    y: 0.022,
    color: 0x8f4bd9,
    tilt: 0.14,
  });

  const stalkGroup = group([0, 0.03, 0]);
  body.add(stalkGroup);

  const stem = part(geometries.cyl, lilacStem, [0, 0.23, 0], [0.135, 0.45, 0.13]);
  const stemBase = part(geometries.lowSphere, lilacStem, [0, 0.07, 0], [0.165, 0.09, 0.16]);
  const gillRuff = part(geometries.torus, gillMagenta, [0, 0.43, 0], [0.16, 0.16, 0.18], [Math.PI * 0.5, 0, 0]);
  stalkGroup.add(stemBase, stem, gillRuff);

  // Hypnotic dreamy half-lidded cyan-glowing eyes + serene smile
  buildEyes(stalkGroup, {
    y: 0.28,
    z: 0.125,
    spread: 0.064,
    size: 0.048,
    sleepy: true,
    glowColor: 0x45f3ff,
    pupilColor: 0xd91eff,
  });
  stalkGroup.add(
    part(geometries.torus, gillMagenta, [0, 0.19, 0.135], [0.045, 0.03, 0.12], [0.1, 0, Math.PI]),
  );

  // Psychedelic layered ring mushroom cap (tilts & counter-rotates hypnotically!)
  const capTilt = group([0, 0.46, 0]);
  stalkGroup.add(capTilt);

  const capUnderside = part(geometries.disc, gillMagenta, [0, 0.008, 0], [0.38, 0.38, 1], [Math.PI * 0.5, 0, 0]);
  capTilt.add(capUnderside);

  // Outer rotating tier (hot pink + cyan spiral pods + ultraviolet band)
  const tierOuter = group();
  tierOuter.add(
    part(geometries.dome, neonPink, [0, 0, 0], [0.39, 0.26, 0.39]),
    part(geometries.torus, ultraViolet, [0, 0.11, 0], [0.32, 0.32, 0.15], [Math.PI * 0.5, 0, 0]),
  );
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU;
    tierOuter.add(
      part(
        geometries.lowSphere,
        i % 2 === 0 ? cyanGlow : goldGlow,
        [Math.sin(a) * 0.35, 0.055, Math.cos(a) * 0.35],
        [0.044, 0.034, 0.06],
        [0, a + 0.4, 0],
      ),
    );
  }

  // Middle counter-rotating tier (ultraviolet dome + glowing cyan torus + lemon-gold pods)
  const tierMid = group([0, 0.15, 0]);
  tierMid.add(
    part(geometries.dome, ultraViolet, [0, 0, 0], [0.29, 0.24, 0.29]),
    part(geometries.torus, cyanGlow, [0, 0.07, 0], [0.24, 0.24, 0.14], [Math.PI * 0.5, 0, 0]),
  );
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU;
    tierMid.add(
      part(
        geometries.lowSphere,
        i % 2 === 0 ? goldGlow : crownGlow,
        [Math.sin(a) * 0.24, 0.14, Math.cos(a) * 0.24],
        [0.042, 0.03, 0.042],
      ),
    );
  }

  // Crown jewel hypnosis tip
  const tierCrown = group([0, 0.34, 0]);
  tierCrown.add(
    part(geometries.dome, neonPink, [0, 0, 0], [0.17, 0.12, 0.17]),
    part(geometries.octa, crownGlow, [0, 0.12, 0], [0.065, 0.075, 0.065]),
  );

  capTilt.add(tierOuter, tierMid, tierCrown);

  const anchors = makeAnchors(
    stalkGroup,
    [0, 0.27, 0.18],
    capTilt,
    [0, 0.48, 0],
    stalkGroup,
    [0, 0.44, 0],
  );

  return {
    root,
    height: 0.96,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body, leaves }, ctx, {
        breathe: 0.036,
        sway: 0.055,
        speed: 2.3,
        attackPitch: 0.16,
      });
      if (s.dying) return;

      const spinRate = s.active ? 7.2 : 1.85;
      tierOuter.rotation.y = s.time * spinRate;
      tierMid.rotation.y = -s.time * spinRate * 1.25;
      tierCrown.rotation.y = s.time * spinRate * 1.6;

      // Traveling psychedelic pulse wave across the concentric cap tiers
      const w1 = 1 + Math.sin(s.time * 4.5) * (s.active ? 0.12 : 0.05);
      const w2 = 1 + Math.sin(s.time * 4.5 - 1.1) * (s.active ? 0.14 : 0.06);
      const w3 = 1 + Math.sin(s.time * 4.5 - 2.2) * (s.active ? 0.18 : 0.08);
      tierOuter.scale.set(w1, 1, w1);
      tierMid.scale.set(w2, 1, w2);
      tierCrown.scale.setScalar(w3);

      // On attack/cast, tilt the spinning rings forward toward +Z to hypnotize target!
      capTilt.rotation.x = s.active ? 0.42 * Math.sin(s.frame * Math.PI) : 0.08 + Math.sin(s.time * 2) * 0.04;
    },
  };
}

// 18. classic-ice-shroom — 寒冰菇 (Translucent glacial ice-crystal mushroom cap + icicle fringe + stoic blue brow)
function buildIceShroom(entity = {}) {
  const root = group();
  const body = group();
  root.add(body);

  const frostStalkMat = mat(0xb6e8ff, { roughness: 0.3, metalness: 0.12 });
  const deepIceBlue = mat(0x3a89c9, { roughness: 0.36, metalness: 0.15 });
  const snowFacetMat = mat(0xeafaff, { roughness: 0.16, metalness: 0.1, flatShading: true });
  const glacialCapGlass = glassMat(0x6ad6ff, 0.58);
  const icicleGlass = glassMat(0xa3eeff, 0.68);
  const arcticCoreGlow = glowMat(0xc4f7ff, 1.45);

  // Frozen snowflake crystal star base
  const frostBase = group([0, 0.02, 0]);
  body.add(frostBase);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU;
    frostBase.add(
      part(
        geometries.octa,
        icicleGlass,
        [Math.sin(a) * 0.33, 0.03, Math.cos(a) * 0.33],
        [0.075, 0.055, 0.16],
        [-0.2, a, 0],
      ),
    );
  }

  const stalkGroup = group([0, 0.03, 0]);
  body.add(stalkGroup);

  // Stout frozen glacier stalk
  const stalk = part(geometries.cyl, frostStalkMat, [0, 0.22, 0], [0.19, 0.43, 0.18]);
  stalkGroup.add(stalk);

  // Stoic stooped blue brow, glowing arctic-white eyes, and famous stoic downturned frown!
  const stoopedBrowL = part(geometries.box, deepIceBlue, [0.095, 0.33, 0.175], [0.145, 0.045, 0.06], [0.12, -0.12, -0.2]);
  const stoopedBrowR = part(geometries.box, deepIceBlue, [-0.095, 0.33, 0.175], [0.145, 0.045, 0.06], [0.12, 0.12, 0.2]);
  const stoopedCenter = part(geometries.box, deepIceBlue, [0, 0.342, 0.182], [0.08, 0.042, 0.055]);
  stalkGroup.add(stoopedBrowL, stoopedBrowR, stoopedCenter);

  buildEyes(stalkGroup, {
    y: 0.265,
    z: 0.17,
    spread: 0.085,
    size: 0.048,
    glowColor: 0xe3fcff,
    pupilColor: 0x1b5e94,
  });

  const stoicFrown = part(
    geometries.torus,
    deepIceBlue,
    [0, 0.145, 0.182],
    [0.078, 0.048, 0.14],
    [-0.1, 0, 0],
  );
  stalkGroup.add(stoicFrown);

  // Translucent glacial ice-crystal mushroom cap + internal frost core + 12 hanging icicle fringe!
  const capGroup = group([0, 0.44, 0]);
  stalkGroup.add(capGroup);

  const innerCrystalCore = part(geometries.icosa, arcticCoreGlow, [0, 0.18, 0], [0.24, 0.19, 0.24]);
  const capUnderside = part(geometries.disc, mat(0x7ccbf2, { roughness: 0.3, side: T.DoubleSide }), [0, 0.005, 0], [0.44, 0.43, 1], [Math.PI * 0.5, 0, 0]);
  const outerIceDome = part(geometries.dome, glacialCapGlass, [0, 0, 0], [0.47, 0.41, 0.45]);
  const crownFacet = part(geometries.octa, snowFacetMat, [0, 0.41, 0], [0.14, 0.1, 0.14]);
  capGroup.add(innerCrystalCore, capUnderside, outerIceDome, crownFacet);

  // Faceted frost-crystal plates embedded around translucent cap
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU + 0.3;
    capGroup.add(
      part(
        geometries.octa,
        snowFacetMat,
        [Math.sin(a) * 0.32, 0.21, Math.cos(a) * 0.31],
        [0.085, 0.045, 0.085],
        [Math.cos(a) * 0.5, a, -Math.sin(a) * 0.5],
      ),
    );
  }

  // 12 hanging 3D translucent icicles fringing the cap rim
  const icicles = [];
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * TAU;
    const len = i % 2 === 0 ? 0.16 : 0.11;
    const icicle = part(
      geometries.cone,
      icicleGlass,
      [Math.sin(a) * 0.445, -len * 0.45 + 0.02, Math.cos(a) * 0.428],
      [0.028, len, 0.028],
      [Math.PI, 0, 0],
    );
    capGroup.add(icicle);
    icicles.push(icicle);
  }

  const anchors = makeAnchors(
    stalkGroup,
    [0, 0.21, 0.22],
    capGroup,
    [0, 0.48, 0],
    stalkGroup,
    [0, 0.42, 0],
  );

  return {
    root,
    height: 0.95,
    anchors,
    update(ctx = {}) {
      const s = parseCtx(ctx, entity);
      applyCommonPlantMotion({ root: body }, ctx, {
        breathe: 0.024,
        sway: 0.022,
        speed: 1.8,
        attackPitch: 0.08,
      });
      if (s.dying) return;

      innerCrystalCore.rotation.y = s.time * (s.active ? 5.5 : 0.95);
      innerCrystalCore.rotation.x = Math.sin(s.time * 1.4) * 0.25;

      if (s.active) {
        // Sub-zero flash-freeze crystal burst!
        const burst = Math.sin(s.frame * Math.PI);
        capGroup.scale.set(1 + burst * 0.22, 1 + burst * 0.18, 1 + burst * 0.22);
        innerCrystalCore.scale.set(0.24 * (1 + burst * 0.45), 0.19 * (1 + burst * 0.45), 0.24 * (1 + burst * 0.45));
        frostBase.scale.set(1 + burst * 0.4, 1 + burst * 0.3, 1 + burst * 0.4);
      } else {
        capGroup.scale.set(1, 1, 1);
        innerCrystalCore.scale.set(0.24, 0.19, 0.24);
        frostBase.scale.set(1, 1, 1);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Shared combat hooks layered over every builder:
//  * hit flinch — detected from ctx.hpRatio drops (or ctx.action === 'hit'),
//  * explosive death — instant plants swell then pop instead of wilting,
//  * ground-hugging plants sink flat on death instead of tipping through the lawn.
// The builder root is wrapped in an outer group so these never fight per-model rigs.
// ---------------------------------------------------------------------------
const EXPLOSIVE_IDS = new Set(['classic-cherry-bomb', 'classic-jalapeno', 'classic-doom-shroom', 'classic-potato-mine']);
const GROUNDED_IDS = new Set(['classic-spikeweed', 'classic-spikerock', 'classic-pumpkin', 'classic-tangle-kelp', 'classic-potato-mine']);
const HIT_DURATION = 0.28;

function findMotionNode(root) {
  let found = null;
  root.traverse((o) => {
    if (!found && o.userData?._plantBase) found = o;
  });
  return found;
}

export function withCombatHooks(id, builder) {
  const explosive = EXPLOSIVE_IDS.has(id);
  const grounded = GROUNDED_IDS.has(id);
  return (entity = {}) => {
    const raw = builder(entity);
    const outer = group();
    outer.name = `combat3d:${id}`;
    outer.add(raw.root);
    const state = { lastHp: null, hitAt: -Infinity, motionNode: null };
    const rawUpdate = typeof raw.update === 'function' ? raw.update : () => {};
    return {
      ...raw,
      root: outer,
      inner: raw.root,
      update(ctx = {}) {
        rawUpdate.call(raw, ctx);
        const t = Number.isFinite(ctx.visualTime) ? ctx.visualTime : Number.isFinite(ctx.time) ? ctx.time : 0;
        const dying = Boolean(ctx.dead || ctx.action === 'death');
        const hp = Number.isFinite(ctx.hpRatio) ? ctx.hpRatio : 1;

        if (dying) {
          const p = clamp01(Number.isFinite(ctx.frame) ? ctx.frame : 0.85);
          outer.rotation.x = 0;
          outer.position.set(0, 0, 0);
          if (grounded) {
            state.motionNode ??= findMotionNode(raw.root);
            if (state.motionNode) state.motionNode.rotation.set(0, 0, 0);
            outer.position.y = -smooth01(p) * 0.06;
          }
          if (explosive) {
            const swell = p < 0.55 ? 1 + smooth01(p / 0.55) * 0.32 + Math.sin(t * 40) * 0.025 * p : 1.32 * (1 - smooth01((p - 0.55) / 0.45)) + 0.001;
            outer.scale.setScalar(swell);
          } else {
            outer.scale.set(1, 1, 1);
          }
          state.lastHp = hp;
          return;
        }

        if (state.lastHp != null && hp < state.lastHp - 0.004) state.hitAt = t;
        if (ctx.action === 'hit') state.hitAt = t - clamp01(Number.isFinite(ctx.frame) ? ctx.frame : 0) * HIT_DURATION;
        state.lastHp = hp;
        const age = t - state.hitAt;
        const k = age >= 0 && age < HIT_DURATION ? Math.sin((age / HIT_DURATION) * Math.PI) * (1 - age / HIT_DURATION * 0.5) : 0;
        outer.rotation.x = -k * 0.2;
        outer.position.set(0, 0, -k * 0.05);
        outer.scale.set(1 + k * 0.07, 1 - k * 0.1, 1 + k * 0.07);
      },
    };
  };
}

const BUILDERS = {
  nut: buildNut,
  'classic-tallnut': buildTallnut,
  'classic-pumpkin': buildPumpkin,
  'woodland-mushroom': buildWoodlandMushroom,
  'umber-mushroom': buildUmberMushroom,
  'snapping-vine': buildSnappingVine,
  'classic-chomper': buildChomper,
  'glassjaw-flower': buildGlassjawFlower,
  'classic-spikeweed': buildSpikeweed,
  'classic-spikerock': buildSpikerock,
  'classic-doom-shroom': buildDoomShroom,
  'classic-potato-mine': buildPotatoMine,
  'classic-squash': buildSquash,
  'classic-cherry-bomb': buildCherryBomb,
  'classic-jalapeno': buildJalapeno,
  'classic-tangle-kelp': buildTangleKelp,
  'classic-hypno-shroom': buildHypnoShroom,
  'classic-ice-shroom': buildIceShroom,
};

export const COMBAT_PLANT_IDS = Object.freeze(Object.keys(BUILDERS));

export const MODELS = Object.fromEntries(
  COMBAT_PLANT_IDS.map((id) => [id, withCombatHooks(id, BUILDERS[id])]),
);

registerCharacterModels(MODELS);

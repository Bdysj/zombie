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

// Cached custom sculpted geometries shared across instances
let _lilyPadGeo = null;
function getLilyPadGeo() {
  if (_lilyPadGeo) return _lilyPadGeo;
  const shape = new T.Shape();
  const radius = 0.5;
  const notchCenter = -Math.PI * 0.28; // front-right notch in XZ after -PI/2 X rotation
  const notchHalf = 0.24;
  const steps = 40;
  const startA = notchCenter + notchHalf;
  const endA = notchCenter + TAU - notchHalf;

  shape.moveTo(0.05 * Math.cos(notchCenter), 0.05 * Math.sin(notchCenter));
  for (let i = 0; i <= steps; i += 1) {
    const a = startA + (i / steps) * (endA - startA);
    const wave = 1 + Math.sin(a * 7) * 0.018;
    shape.lineTo(Math.cos(a) * radius * wave, Math.sin(a) * radius * wave);
  }
  shape.closePath();

  _lilyPadGeo = new T.ExtrudeGeometry(shape, {
    depth: 0.046,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.018,
    bevelSegments: 3,
    curveSegments: 24,
  });
  _lilyPadGeo.rotateX(-Math.PI * 0.5);
  // After rotateX(-PI/2), extrude Z [ -0.014 .. 0.060 ] maps to +Y; lift to y>=0 and thicken so the
  // flat top sits at ~0.111m, matching PLANT_MOUNTS.main.lilyHeight (0.12) for mounted plants.
  _lilyPadGeo.translate(0, 0.014, 0);
  _lilyPadGeo.scale(1, 1.5, 1);
  _lilyPadGeo.computeVertexNormals();
  return _lilyPadGeo;
}

let _flowerPotGeo = null;
function getFlowerPotGeo() {
  if (_flowerPotGeo) return _flowerPotGeo;
  // Bottom-to-top Lathe profile produces outward normals; soil top sits at y ~ 0.18m
  const pts = [
    new T.Vector2(0.0, 0.0),
    new T.Vector2(0.32, 0.0),
    new T.Vector2(0.34, 0.022),
    new T.Vector2(0.33, 0.028),
    new T.Vector2(0.415, 0.145),
    new T.Vector2(0.468, 0.15),
    new T.Vector2(0.474, 0.19),
    new T.Vector2(0.456, 0.198),
    new T.Vector2(0.405, 0.194),
    new T.Vector2(0.395, 0.168),
    new T.Vector2(0.0, 0.168),
  ];
  _flowerPotGeo = new T.LatheGeometry(pts, 28);
  _flowerPotGeo.computeVertexNormals();
  return _flowerPotGeo;
}

let _horseshoeArchGeo = null;
function getHorseshoeArchGeo() {
  if (_horseshoeArchGeo) return _horseshoeArchGeo;
  _horseshoeArchGeo = new T.TorusGeometry(0.165, 0.058, 14, 26, Math.PI);
  return _horseshoeArchGeo;
}

function actionState(ctx = {}) {
  const t = ctx.visualTime ?? ctx.time ?? 0;
  const dt = ctx.dt ?? 0.016;
  const action = ctx.action ?? 'idle';
  const frame = T.MathUtils.clamp(ctx.frame ?? ((t * 1.8) % 1), 0, 1);
  const attacking = Boolean(ctx.attacking || action === 'attack' || action === 'battle-attack');
  const casting = Boolean(ctx.casting || action === 'cast' || action === 'skill');
  const active = attacking || casting;
  const dying = Boolean(action === 'death' || ctx.dead);
  const star = ctx.star ?? ctx.entity?.star ?? 1;
  const pulse = active ? Math.sin(frame * Math.PI) : 0;
  return { t, dt, action, frame, attacking, casting, active, dying, star, pulse };
}

// Helper to build a rich 3D sunflower blossom disc + layered petals + cheerful face
function buildSunflowerHead({
  petalCount = 16,
  petalColorA = 0xffcf30,
  petalColorB = 0xffb319,
  discColor = 0x613619,
  ringColor = 0x884f25,
  scale = 1,
} = {}) {
  const head = group();
  if (scale !== 1) head.scale.setScalar(scale);

  const calyxMat = mat(0x3f9630, { roughness: 0.5 });
  const discMat = mat(discColor, { roughness: 0.62 });
  const seedRingMat = mat(ringColor, { roughness: 0.55 });
  const petalMatA = mat(petalColorA, { roughness: 0.36, emissive: 0xffa600, emissiveIntensity: 0.1 });
  const petalMatB = mat(petalColorB, { roughness: 0.4, emissive: 0xff9500, emissiveIntensity: 0.08 });
  const cheekMat = mat(0xf2845c, { roughness: 0.45 });
  const smileMat = mat(0x261308, { roughness: 0.4 });
  const sunHaloMat = glowMat(0xffdf66, 1.35, 0.34);

  // Green sepal cup behind head
  const calyx = part(
    geometries.cone,
    calyxMat,
    [0, 0, -0.09],
    [0.18, 0.14, 0.18],
    [-Math.PI * 0.5, 0, 0],
  );
  head.add(calyx);

  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * TAU;
    const sepal = part(
      geometries.lowSphere,
      calyxMat,
      [Math.cos(a) * 0.17, Math.sin(a) * 0.17, -0.045],
      [0.055, 0.11, 0.025],
      [0, 0, a - Math.PI * 0.5],
    );
    head.add(sepal);
  }

  // Radiant golden sun-aura ring behind petals
  const halo = part(geometries.ring, sunHaloMat, [0, 0, -0.03], [0.42, 0.42, 1]);
  halo.material = mat(0xffdf66, {
    roughness: 0.2,
    emissive: 0xffd24c,
    emissiveIntensity: 1.25,
    transparent: true,
    opacity: 0.24,
    side: T.DoubleSide,
    depthWrite: false,
    unique: true,
  });
  head.add(halo);

  // Ring of 14+ sculpted 3D golden petals
  const petals = [];
  for (let i = 0; i < petalCount; i += 1) {
    const a = (i / petalCount) * TAU;
    const isOuter = i % 2 === 0;
    const pivot = group([0, 0, isOuter ? -0.012 : 0.004], [0, 0, a]);
    const pMat = isOuter ? petalMatA : petalMatB;
    // Single elongated pointed blade per petal (one draw call each)
    const blade = part(
      geometries.lowSphere,
      pMat,
      [0, 0.28, 0],
      [0.062, 0.16, 0.024],
      [isOuter ? -0.1 : 0.06, 0, 0],
    );
    pivot.add(blade);
    head.add(pivot);
    petals.push(pivot);
  }

  // Warm brown cushioned seed disc + inner seed texture ring
  const disc = part(geometries.sphere, discMat, [0, 0, 0.02], [0.215, 0.215, 0.095]);
  const seedRim = part(geometries.torus, seedRingMat, [0, 0, 0.048], [0.165, 0.165, 0.07]);
  head.add(disc, seedRim);

  // Cheerful eyes, rosy cheeks & curved smile
  buildEyes(head, {
    y: 0.042,
    z: 0.098,
    spread: 0.078,
    size: 0.044,
    pupilColor: 0x16120e,
    scleraColor: 0xffffff,
  });
  const cheekL = part(geometries.lowSphere, cheekMat, [0.115, -0.012, 0.092], [0.036, 0.024, 0.018]);
  const cheekR = part(geometries.lowSphere, cheekMat, [-0.115, -0.012, 0.092], [0.036, 0.024, 0.018]);
  head.add(cheekL, cheekR);

  // Happy upward-curved smile built from 5 small segments
  for (let i = -2; i <= 2; i += 1) {
    const sx = i * 0.026;
    const sy = -0.056 + (i * i) * 0.0065;
    head.add(part(geometries.lowSphere, smileMat, [sx, sy, 0.105], [0.017, 0.013, 0.014]));
  }

  return { head, petals, halo, disc };
}

// 1. classic-garlic (大蒜)
function buildGarlic() {
  const root = group();
  const body = group();
  root.add(body);

  const creamMat = mat(0xf6eed8, { roughness: 0.46 });
  const ribMat = mat(0xfcf7e8, { roughness: 0.44 });
  const skinSeamMat = mat(0xd8c39a, { roughness: 0.58 });
  const sproutDryMat = mat(0xcbb382, { roughness: 0.65 });
  const sproutGreenMat = mat(0x88b64c, { roughness: 0.48 });
  const rootHairMat = mat(0xb59b6d, { roughness: 0.75 });
  const browMat = mat(0x5c4631, { roughness: 0.58 });
  const mouthMat = mat(0x4b2b20, { roughness: 0.5 });
  const toothMat = mat(0xfffbe8, { roughness: 0.3 });
  const puffMat = glowMat(0xc9e858, 1.25, 0.55);

  // Fibrous garlic rootlets at y = 0
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU;
    body.add(
      part(
        geometries.cone,
        rootHairMat,
        [Math.cos(a) * 0.16, 0.022, Math.sin(a) * 0.16],
        [0.022, 0.07, 0.022],
        [Math.sin(a) * 0.85, 0, -Math.cos(a) * 0.85],
      ),
    );
  }

  // Plump garlic bulb core + 8 vertical clove ribs
  const bulb = group([0, 0.27, 0]);
  body.add(bulb);
  bulb.add(part(geometries.sphere, creamMat, [0, 0, 0], [0.27, 0.255, 0.265]));

  const cloves = [];
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU + Math.PI * 0.125;
    const cloveMat = i % 2 === 0 ? ribMat : creamMat;
    const clove = part(
      geometries.sphere,
      cloveMat,
      [Math.cos(a) * 0.095, -0.01, Math.sin(a) * 0.095],
      [0.185, 0.245, 0.185],
    );
    const seam = part(
      geometries.torus,
      skinSeamMat,
      [0, 0.01, 0],
      [0.255, 0.24, 0.04],
      [0, a, 0],
    );
    bulb.add(clove, seam);
    cloves.push(clove);
  }

  // Papery top neck & twisted sprout
  const sprout = group([0, 0.23, -0.01]);
  bulb.add(sprout);
  sprout.add(
    part(geometries.cone, sproutDryMat, [0, 0.08, 0], [0.11, 0.18, 0.11]),
    part(geometries.cone, sproutDryMat, [0.02, 0.19, -0.015], [0.055, 0.16, 0.048], [-0.18, 0, -0.26]),
    part(geometries.cone, sproutGreenMat, [0.055, 0.28, -0.03], [0.028, 0.12, 0.026], [-0.3, 0, -0.48]),
    part(geometries.cone, sproutDryMat, [-0.03, 0.16, 0.01], [0.036, 0.11, 0.03], [0.15, 0, 0.38]),
  );

  // Squinting disgusted PvZ Garlic face on +Z
  const face = group([0, 0.01, 0.265]);
  bulb.add(face);
  for (const side of [-1, 1]) {
    // Squinted half-shut eye slits + heavy disgusted brows + under-eye bags
    const eyeGroup = group([side * 0.092, 0.045, 0]);
    eyeGroup.add(
      part(geometries.lowSphere, mat(0xffffff, { roughness: 0.2 }), [0, 0, 0], [0.046, 0.024, 0.026]),
      part(geometries.lowSphere, mat(0x1b1712, { roughness: 0.15 }), [-side * 0.006, 0, 0.018], [0.02, 0.018, 0.014]),
      part(geometries.box, browMat, [0, 0.032, 0.01], [0.095, 0.018, 0.026], [0.1, 0, side * 0.28]),
      part(geometries.torus, skinSeamMat, [0, -0.018, 0.004], [0.036, 0.018, 0.03], [0.2, 0, Math.PI]),
    );
    face.add(eyeGroup);
  }
  // Wrinkled nose bridge & disgusted grimacing mouth with buck tooth
  face.add(
    part(geometries.lowSphere, skinSeamMat, [0, 0.015, 0.016], [0.028, 0.018, 0.02]),
    part(geometries.lowSphere, mat(0xe3cf98, { roughness: 0.5 }), [0.13, -0.025, -0.02], [0.048, 0.038, 0.032]),
    part(geometries.lowSphere, mat(0xe3cf98, { roughness: 0.5 }), [-0.13, -0.025, -0.02], [0.048, 0.038, 0.032]),
  );
  const mouthGroup = group([0, -0.058, 0.008]);
  mouthGroup.add(
    part(geometries.box, mouthMat, [0, 0, 0], [0.11, 0.042, 0.028], [0, 0, -0.08]),
    part(geometries.box, toothMat, [-0.022, 0.011, 0.01], [0.026, 0.022, 0.014]),
    part(geometries.box, toothMat, [0.018, -0.01, 0.01], [0.024, 0.018, 0.014]),
  );
  face.add(mouthGroup);

  // Orbiting 3D pungent gas puffs that swell & burst on attack/cast
  const puffs = [];
  for (let i = 0; i < 4; i += 1) {
    const puff = part(geometries.lowSphere, puffMat, [0, 0.34, 0.18], [0.045, 0.04, 0.045]);
    root.add(puff);
    puffs.push(puff);
  }

  const mouth = group([0, 0.24, 0.31]);
  const head = group([0, 0.68, 0]);
  const center = group([0, 0.3, 0]);
  body.add(mouth, head, center);

  return {
    root,
    height: 0.74,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      applyCommonPlantMotion({ root: body }, ctx, { breathe: 0.048, sway: 0.05, speed: 2.8, attackPitch: 0.16 });
      const puffExpand = s.active ? 1 + s.pulse * 0.24 : 1 + Math.sin(s.t * 3.1) * 0.03;
      bulb.scale.set(puffExpand, 1 / Math.sqrt(puffExpand), puffExpand);
      mouthGroup.scale.set(1 + s.pulse * 0.45, 1 + s.pulse * 0.65, 1);
      sprout.rotation.z = Math.sin(s.t * 3.6) * 0.08 + (s.active ? Math.sin(s.t * 22) * 0.14 : 0);

      for (let i = 0; i < puffs.length; i += 1) {
        const p = puffs[i];
        const a = s.t * (s.active ? 4.8 : 1.6) + (i / puffs.length) * TAU;
        const rad = (s.active ? 0.28 + s.frame * 0.34 : 0.27) + Math.sin(s.t * 2.4 + i) * 0.03;
        const py = 0.26 + ((s.t * 0.35 + i * 0.25) % 1) * (s.active ? 0.42 : 0.24);
        const sc = (s.active ? 0.075 : 0.036) * (1 - ((py - 0.26) / 0.5) * 0.45);
        p.visible = !s.dying;
        p.position.set(Math.cos(a) * rad, py, Math.sin(a) * rad + (s.active ? 0.1 : 0));
        p.scale.setScalar(Math.max(0.01, sc));
      }
    },
  };
}

// 2. classic-blover (三叶草)
function buildBlover() {
  const root = group();
  const body = group();
  root.add(body);

  const leaves = buildLeafRing(body, { count: 4, radius: 0.23, length: 0.25, width: 0.14, color: 0x46a235, tilt: 0.2 });
  const { stemGroup, top } = buildStem(body, { height: 0.44, rBottom: 0.064, rTop: 0.05, color: 0x52b03d, lean: 0.1 });

  const hubMat = mat(0x63c248, { roughness: 0.42 });
  const bladeMat = mat(0x78d852, { roughness: 0.38 });
  const bladeDarkMat = mat(0x4ca636, { roughness: 0.46 });
  const veinMat = mat(0xb9f285, { roughness: 0.38 });
  const mouthMat = mat(0x214219, { roughness: 0.4 });
  const windMat = glassMat(0xd6f7ff, 0.32);

  // Clover hub with cute determined eyes & wind-blowing O-mouth
  const hub = group([0, 0.06, 0.04]);
  top.add(hub);
  hub.add(part(geometries.sphere, hubMat, [0, 0, 0], [0.135, 0.125, 0.13]));
  buildEyes(hub, { y: 0.035, z: 0.11, spread: 0.058, size: 0.036, angry: true });
  const oMouth = part(geometries.torus, mouthMat, [0, -0.032, 0.125], [0.024, 0.024, 0.03]);
  hub.add(oMouth);

  // Angled 3-leaf clover turbine rotor tilted toward +Z!
  const rotorMount = group([0, 0.05, 0.08], [1.05, 0, 0]);
  hub.add(rotorMount);
  const rotor = group();
  rotorMount.add(rotor);

  // Rotor nose spinner cap
  rotor.add(part(geometries.cone, veinMat, [0, 0.045, 0], [0.052, 0.075, 0.052]));

  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * TAU;
    const bladePivot = group([0, 0.01, 0], [0, a, 0]);
    // Pitched aerodynamic heart-shaped clover blade
    const pitchGroup = group([0, 0, 0], [0, 0, 0.34]);
    const stalk = part(geometries.box, bladeDarkMat, [0, 0, 0.12], [0.032, 0.016, 0.18]);
    const lobeL = part(geometries.lowSphere, bladeMat, [0.058, 0.004, 0.25], [0.085, 0.02, 0.125], [0, 0.22, 0]);
    const lobeR = part(geometries.lowSphere, bladeMat, [-0.058, 0.004, 0.25], [0.085, 0.02, 0.125], [0, -0.22, 0]);
    const vein = part(geometries.box, veinMat, [0, 0.014, 0.2], [0.016, 0.012, 0.22]);
    pitchGroup.add(stalk, lobeL, lobeR, vein);
    bladePivot.add(pitchGroup);
    rotor.add(bladePivot);
  }

  // Turbine wind vortex rings visible on attack/cast
  const windRings = [
    part(geometries.torus, windMat, [0, 0.14, 0], [0.26, 0.26, 0.08], [Math.PI * 0.5, 0, 0]),
    part(geometries.torus, windMat, [0, 0.28, 0], [0.36, 0.36, 0.07], [Math.PI * 0.5, 0, 0]),
  ];
  windRings.forEach((r) => {
    r.visible = false;
    rotorMount.add(r);
  });

  const mouth = group([0, 0.05, 0.24]);
  const head = group([0, 0.32, 0]);
  hub.add(mouth, head);
  const center = group([0, 0.44, 0]);
  body.add(center);

  let spinAngle = 0;
  return {
    root,
    height: 0.88,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      applyCommonPlantMotion({ root: body, leaves }, ctx, { breathe: 0.035, sway: 0.05, attackPitch: 0.24 });
      const rpm = s.active ? 34 : 2.6;
      spinAngle = (spinAngle + s.dt * rpm) % TAU;
      rotor.rotation.y = spinAngle + (s.active ? s.t * 14 : 0);
      stemGroup.rotation.x = 0.1 + (s.active ? 0.22 * s.pulse : Math.sin(s.t * 2.2) * 0.04);
      const mouthK = s.active ? 1.35 : 0.95;
      oMouth.scale.set(0.024 * mouthK, 0.024 * mouthK, 0.03);

      for (let i = 0; i < windRings.length; i += 1) {
        const ring = windRings[i];
        ring.visible = s.active && !s.dying;
        if (ring.visible) {
          const cycle = ((s.t * 4 + i * 0.5) % 1);
          const rad = 0.22 + cycle * 0.28;
          ring.position.y = 0.08 + cycle * 0.38;
          ring.scale.set(rad, rad, 0.06);
        }
      }
    },
  };
}

// 3. classic-sunflower (向日葵)
function buildSunflower() {
  const root = group();
  const body = group();
  root.add(body);

  const leaves = buildLeafRing(body, { count: 5, radius: 0.26, length: 0.29, width: 0.16, color: 0x4ca838, tilt: 0.18 });
  const { stemGroup, top } = buildStem(body, { height: 0.5, rBottom: 0.066, rTop: 0.052, color: 0x52ad3c, lean: -0.04 });

  // Mid-stem dancing side leaves
  const sideLeafMat = mat(0x55b63e, { roughness: 0.45 });
  const midLeafL = part(geometries.lowSphere, sideLeafMat, [0.13, 0.27, 0.02], [0.11, 0.022, 0.058], [0, 0, 0.35]);
  const midLeafR = part(geometries.lowSphere, sideLeafMat, [-0.13, 0.23, 0.02], [0.11, 0.022, 0.058], [0, 0, -0.35]);
  stemGroup.add(midLeafL, midLeafR);

  const flower = buildSunflowerHead({ petalCount: 16, scale: 1 });
  flower.head.position.set(0, 0.11, 0.04);
  flower.head.rotation.x = -0.12;
  top.add(flower.head);

  const mouth = group([0, -0.02, 0.14]);
  const head = group([0, 0.34, 0]);
  flower.head.add(mouth, head);
  const center = group([0, 0.52, 0]);
  body.add(center);

  return {
    root,
    height: 0.96,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      applyCommonPlantMotion({ root: body, leaves }, ctx, { breathe: 0.04, sway: 0.075, speed: 3.1, attackPitch: -0.14 });
      // Signature PvZ rhythmic side-to-side sunny dance
      const beat = Math.sin(s.t * 3.4);
      flower.head.rotation.z = beat * 0.13;
      flower.head.rotation.y = Math.cos(s.t * 1.7) * 0.1;
      flower.head.rotation.x = -0.12 - (s.active ? s.pulse * 0.22 : 0);
      midLeafL.rotation.z = 0.35 + beat * 0.22;
      midLeafR.rotation.z = -0.35 + beat * 0.22;

      // Warm gold pulse on sun cast / attack
      const glowBoost = s.active ? 0.55 + s.pulse * 0.75 : 0.18 + Math.max(0, beat) * 0.1;
      flower.halo.material.opacity = T.MathUtils.clamp(glowBoost * 0.75, 0.14, 0.85);
      const haloScale = 0.42 * (1 + (s.active ? s.pulse * 0.35 : Math.sin(s.t * 3.4) * 0.05));
      flower.halo.scale.set(haloScale, haloScale, 1);
      flower.halo.rotation.z = s.t * 0.8;
    },
  };
}

// 4. classic-twin-sunflower (双子向日葵)
function buildTwinSunflower() {
  const root = group();
  const body = group();
  root.add(body);

  const leaves = buildLeafRing(body, { count: 6, radius: 0.29, length: 0.31, width: 0.16, color: 0x49a637, tilt: 0.18 });
  const stemMat = mat(0x4ead3a, { roughness: 0.48 });
  const leafMat = mat(0x58ba42, { roughness: 0.45 });

  // Lower main trunk splitting into bifurcated Y-stems
  const trunk = part(geometries.cyl, stemMat, [0, 0.14, 0], [0.078, 0.28, 0.078]);
  const forkNode = part(geometries.lowSphere, stemMat, [0, 0.26, 0], [0.095, 0.075, 0.085]);
  body.add(trunk, forkNode);

  const branchL = group([0.04, 0.24, 0], [0, 0, -0.34]);
  const branchR = group([-0.04, 0.24, 0], [0, 0, 0.34]);
  body.add(branchL, branchR);

  const stemL = buildStem(branchL, { height: 0.38, rBottom: 0.056, rTop: 0.045, color: 0x52b03d, lean: -0.04 });
  const stemR = buildStem(branchR, { height: 0.36, rBottom: 0.056, rTop: 0.045, color: 0x52b03d, lean: -0.02 });
  branchL.add(part(geometries.lowSphere, leafMat, [0.11, 0.19, 0.02], [0.095, 0.02, 0.05], [0, 0, 0.3]));
  branchR.add(part(geometries.lowSphere, leafMat, [-0.11, 0.18, 0.02], [0.095, 0.02, 0.05], [0, 0, -0.3]));

  const flowerL = buildSunflowerHead({ petalCount: 14, scale: 0.86 });
  const flowerR = buildSunflowerHead({
    petalCount: 14,
    petalColorA: 0xffd84a,
    petalColorB: 0xffbc26,
    scale: 0.84,
  });

  // Counter-rotate heads so they stand upright and angle slightly outward cleanly
  flowerL.head.position.set(0.02, 0.09, 0.05);
  flowerL.head.rotation.set(-0.1, 0.16, 0.3);
  stemL.top.add(flowerL.head);

  flowerR.head.position.set(-0.02, 0.09, 0.05);
  flowerR.head.rotation.set(-0.1, -0.16, -0.3);
  stemR.top.add(flowerR.head);

  const mouth = group([0, 0.68, 0.2]);
  const head = group([0, 0.98, 0]);
  const center = group([0, 0.54, 0]);
  body.add(mouth, head, center);

  return {
    root,
    height: 1.04,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      applyCommonPlantMotion({ root: body, leaves }, ctx, { breathe: 0.04, sway: 0.055, speed: 3.0, attackPitch: -0.14 });

      // Counter-harmony twin swaying!
      const waveA = Math.sin(s.t * 3.5);
      const waveB = Math.sin(s.t * 3.5 + Math.PI * 0.88);
      branchL.rotation.z = -0.34 + waveA * 0.08;
      branchR.rotation.z = 0.34 + waveB * 0.08;

      flowerL.head.rotation.z = 0.3 + waveA * 0.12;
      flowerR.head.rotation.z = -0.3 + waveB * 0.12;
      flowerL.head.rotation.x = -0.1 - (s.active ? s.pulse * 0.22 : Math.cos(s.t * 3.5) * 0.05);
      flowerR.head.rotation.x = -0.1 - (s.active ? s.pulse * 0.22 : -Math.cos(s.t * 3.5) * 0.05);

      const opacity = s.active ? 0.35 + s.pulse * 0.5 : 0.22;
      flowerL.halo.material.opacity = opacity;
      flowerR.halo.material.opacity = opacity;
      const sc = 0.42 * (1 + (s.active ? s.pulse * 0.32 : 0));
      flowerL.halo.scale.set(sc, sc, 1);
      flowerR.halo.scale.set(sc, sc, 1);
    },
  };
}

// 5. classic-sun-shroom (阳光菇)
function buildSunShroom() {
  const root = group();
  const growthGroup = group();
  const body = group();
  growthGroup.add(body);
  root.add(growthGroup);

  const stemMat = mat(0xf6e6b8, { roughness: 0.48 });
  const gillMat = mat(0xd8962e, { roughness: 0.55 });
  const innerGlowMat = glowMat(0xffcf48, 1.45, 0.92);
  const outerCapMat = mat(0xf7aa24, {
    roughness: 0.2,
    metalness: 0.05,
    emissive: 0xffa619,
    emissiveIntensity: 0.52,
    transparent: true,
    opacity: 0.82,
    unique: true,
  });
  const spotMat = mat(0xfff8dc, { roughness: 0.32, emissive: 0xffe699, emissiveIntensity: 0.22 });
  const myceliumMat = glowMat(0xffe17d, 0.9, 0.55);

  // Glowing mycelium base ring + tiny baby side spore bud
  body.add(
    part(geometries.torus, myceliumMat, [0, 0.02, 0], [0.19, 0.19, 0.05], [Math.PI * 0.5, 0, 0]),
    part(geometries.lowSphere, stemMat, [0.16, 0.045, 0.05], [0.04, 0.05, 0.04]),
    part(geometries.dome, outerCapMat, [0.16, 0.075, 0.05], [0.06, 0.048, 0.06]),
  );

  // Plump cute cream mushroom stalk with cheerful face
  const stalk = part(geometries.sphere, stemMat, [0, 0.16, 0], [0.155, 0.175, 0.15]);
  body.add(stalk);
  buildEyes(body, { y: 0.17, z: 0.135, spread: 0.062, size: 0.036 });
  body.add(
    part(geometries.lowSphere, mat(0xf4976c, { roughness: 0.45 }), [0.095, 0.14, 0.125], [0.026, 0.018, 0.015]),
    part(geometries.lowSphere, mat(0xf4976c, { roughness: 0.45 }), [-0.095, 0.14, 0.125], [0.026, 0.018, 0.015]),
    part(geometries.torus, mat(0x4a2c14, { roughness: 0.45 }), [0, 0.132, 0.142], [0.026, 0.018, 0.025], [0.1, 0, Math.PI]),
  );

  // Translucent warm-amber glowing cap with inner sun-core & cream spots
  const capGroup = group([0, 0.28, 0]);
  body.add(capGroup);

  const gills = part(geometries.cyl, gillMat, [0, 0.015, 0], [0.27, 0.03, 0.27]);
  const innerCore = part(geometries.dome, innerGlowMat, [0, 0.02, 0], [0.23, 0.2, 0.23]);
  const outerCap = part(geometries.dome, outerCapMat, [0, 0.01, 0], [0.31, 0.27, 0.31]);
  const rimSkirt = part(geometries.torus, outerCapMat, [0, 0.02, 0], [0.285, 0.285, 0.12], [Math.PI * 0.5, 0, 0]);
  capGroup.add(gills, innerCore, outerCap, rimSkirt);

  const spotCoords = [
    [0, 0.255, 0.04, 0.055],
    [0.14, 0.18, 0.15, 0.048],
    [-0.15, 0.17, 0.14, 0.046],
    [0.21, 0.12, -0.06, 0.045],
    [-0.2, 0.13, -0.08, 0.045],
    [0.05, 0.19, -0.18, 0.05],
    [-0.08, 0.11, 0.23, 0.038],
  ];
  for (const [sx, sy, sz, sr] of spotCoords) {
    capGroup.add(part(geometries.lowSphere, spotMat, [sx, sy, sz], [sr, sr * 0.55, sr]));
  }

  const mouth = group([0, 0.16, 0.18]);
  const head = group([0, 0.58, 0]);
  const center = group([0, 0.3, 0]);
  body.add(mouth, head, center);

  return {
    root,
    height: 0.66,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      applyCommonPlantMotion({ root: body }, ctx, { breathe: 0.05, sway: 0.05, speed: 2.9 });

      // Size growth is applied by actors.js (sunShroomSize); here growth only brightens the cap.
      const entity = ctx.entity ?? {};
      const growthAge = entity.classicGrowthAt != null ? Math.max(0, (ctx.time ?? s.t) - entity.classicGrowthAt) : 0;
      const grown = Boolean(entity.sunGrown || growthAge >= 24 || s.star >= 3);

      const capPulse = 1 + (s.active ? s.pulse * 0.16 : Math.sin(s.t * 3.4) * 0.035);
      capGroup.scale.set(capPulse, 1 / Math.sqrt(capPulse), capPulse);
      outerCapMat.emissiveIntensity = (grown ? 0.72 : 0.46) + (s.active ? s.pulse * 0.65 : Math.sin(s.t * 3.4) * 0.1);
    },
  };
}

// 6. classic-lily-pad (睡莲 — low flat ~0.08m notched green disc + rim pink lotus bud for clean mounting!)
function buildLilyPad() {
  const root = group();
  const body = group();
  root.add(body);

  const padMat = mat(0x52b83e, { roughness: 0.42 });
  const rimMat = mat(0x6ad152, { roughness: 0.4 });
  const veinMat = mat(0x8be268, { roughness: 0.42 });
  const rippleMat = glassMat(0x8be8ff, 0.28);
  const petalOuterMat = mat(0xf56ca4, { roughness: 0.35, emissive: 0xd9387c, emissiveIntensity: 0.14 });
  const petalInnerMat = mat(0xffb5d4, { roughness: 0.32 });
  const stamenMat = glowMat(0xffe169, 1.15);

  // Subtle translucent water ripple ring at y = 0.008
  const ripple = part(geometries.ring, rippleMat, [0, 0.008, 0], [0.58, 0.58, 1], [-Math.PI * 0.5, 0, 0]);
  root.add(ripple);

  // Notched 3D lily pad disc ~0.076m (~0.08m) high with completely flat central standing platform
  const padMesh = new T.Mesh(getLilyPadGeo(), padMat);
  padMesh.castShadow = true;
  padMesh.receiveShadow = true;
  body.add(padMesh);

  // Flush radial leaf veins (only 0.005m proud so mounted plants stand completely flat!)
  for (let i = 0; i < 7; i += 1) {
    const a = 0.25 + (i / 7) * (TAU - 0.85);
    const veinPivot = group([0, 0.112, 0], [0, a, 0]);
    veinPivot.add(part(geometries.box, veinMat, [0.22, 0, 0], [0.34, 0.005, 0.018]));
    body.add(veinPivot);
  }

  // Cute low-profile eyes near the +Z front rim
  buildEyes(body, { y: 0.112, z: 0.36, spread: 0.085, size: 0.028 });
  body.add(part(geometries.lowSphere, rimMat, [0, 0.106, 0.4], [0.036, 0.01, 0.016]));

  // Tiny pink 3D lotus bud on outer back-left rim (clear of center standing area!)
  const lotus = group([-0.34, 0.11, -0.22]);
  body.add(lotus);
  const lotusPetals = [];
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU;
    const pGroup = group([0, 0, 0], [0, a, 0]);
    const petal = part(
      geometries.cone,
      i % 2 === 0 ? petalOuterMat : petalInnerMat,
      [0, 0.042, 0.026],
      [0.028, 0.082, 0.018],
      [0.36, 0, 0],
    );
    pGroup.add(petal);
    lotus.add(pGroup);
    lotusPetals.push(petal);
  }
  const lotusCore = part(geometries.lowSphere, stamenMat, [0, 0.032, 0], [0.024, 0.028, 0.024]);
  lotus.add(lotusCore);

  const mouth = group([0, 0.11, 0.42]);
  const head = group([0, 0.2, 0]);
  const center = group([0, 0.07, 0]);
  body.add(mouth, head, center);

  return {
    root,
    // Nominal height (bars / hit-body); the pad itself is ~0.11m tall with a flat mount top.
    height: 0.32,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      if (s.dying) {
        const p = T.MathUtils.clamp(ctx.frame ?? 0.85, 0, 1);
        body.scale.set(1 - p * 0.25, Math.max(0.3, 1 - p * 0.5), 1 - p * 0.25);
        body.position.y = -p * 0.03;
        return;
      }
      // Gentle buoyant water bob & tilt (kept subtle so mounted plants look rock-solid!)
      body.position.y = Math.sin(s.t * 2.2) * 0.008;
      body.rotation.x = Math.sin(s.t * 1.8) * 0.025;
      body.rotation.z = Math.cos(s.t * 1.6) * 0.025;
      body.scale.set(1 + s.pulse * 0.05, 1, 1 + s.pulse * 0.05);

      // Lotus bud blooms open during heal pulse (attack/cast)
      const bloomTilt = 0.36 + (s.active ? s.pulse * 0.42 : Math.sin(s.t * 2.4) * 0.05);
      for (const petal of lotusPetals) petal.rotation.x = bloomTilt;
      const ripScale = 0.56 + Math.sin(s.t * 2.4) * 0.035 + (s.active ? s.pulse * 0.14 : 0);
      ripple.scale.set(ripScale, ripScale, 1);
    },
  };
}

// 7. classic-flower-pot (花盆 — wide terracotta clay pot with soil top at ~0.33m = PLANT_MOUNTS.main.potHeight)
function buildFlowerPot() {
  const root = group();
  const body = group();
  root.add(body);

  const clayMat = mat(0xc96a38, { roughness: 0.58, metalness: 0.04 });
  const rimClayMat = mat(0xd87a46, { roughness: 0.54 });
  const soilMat = mat(0x3b2314, { roughness: 0.88, metalness: 0.02 });
  const soilClodMat = mat(0x52321e, { roughness: 0.85 });
  const sproutMat = mat(0x6bcf45, { roughness: 0.42 });
  const soilAuraMat = glowMat(0x8ef069, 1.1, 0.35);

  // Sculpted terracotta clay pot with rolled rim. The lathe profile is authored ~0.2m tall and
  // stretched so the soil top lands at ~0.33m = PLANT_MOUNTS.main.potHeight (mounted plant feet).
  const POT_Y = 1.72;
  const shell = group();
  shell.scale.set(1, POT_Y, 1);
  body.add(shell);
  const potMesh = new T.Mesh(getFlowerPotGeo(), clayMat);
  potMesh.castShadow = true;
  potMesh.receiveShadow = true;
  shell.add(potMesh);

  // Decorative terracotta collar band + darker foot band
  body.add(
    part(geometries.torus, rimClayMat, [0, 0.174 * POT_Y, 0], [0.455, 0.455, 0.1], [Math.PI * 0.5, 0, 0]),
    part(geometries.torus, rimClayMat, [0, 0.05, 0], [0.355, 0.355, 0.06], [Math.PI * 0.5, 0, 0]),
  );

  // Rich dark soil bed whose top sits right at y ~ 0.33m!
  const SOIL_Y = 0.328;
  const soilDisc = part(geometries.cyl, soilMat, [0, SOIL_Y - 0.012, 0], [0.4, 0.024, 0.4]);
  body.add(soilDisc);

  // Soil granules around outer perimeter (leaving center clean for mounted plant!)
  for (let i = 0; i < 7; i += 1) {
    const a = 0.4 + (i / 7) * TAU;
    const r = 0.29 + (i % 2) * 0.045;
    body.add(
      part(
        geometries.lowSphere,
        soilClodMat,
        [Math.cos(a) * r, SOIL_Y + 0.002, Math.sin(a) * r],
        [0.036, 0.014, 0.03],
      ),
    );
  }

  // Tiny tender twin-leaf sprout on back-right soil rim
  const sprout = group([0.29, SOIL_Y, -0.2]);
  sprout.add(
    part(geometries.cyl, sproutMat, [0, 0.024, 0], [0.008, 0.048, 0.008]),
    part(geometries.lowSphere, sproutMat, [0.024, 0.05, 0], [0.026, 0.008, 0.014], [0, 0, 0.38]),
    part(geometries.lowSphere, sproutMat, [-0.024, 0.05, 0], [0.026, 0.008, 0.014], [0, 0, -0.38]),
  );
  body.add(sprout);

  // Friendly sculpted eyes & smile embossed on front terracotta wall (+Z)
  buildEyes(body, { y: 0.17, z: 0.385, spread: 0.1, size: 0.034, scleraColor: 0xfff6e8 });
  body.add(part(geometries.torus, mat(0x6e3216, { roughness: 0.6 }), [0, 0.105, 0.372], [0.038, 0.024, 0.03], [0.15, 0, Math.PI]));

  // Subtle emerald fertility glow ring around soil top on support cast
  const aura = part(geometries.ring, soilAuraMat, [0, SOIL_Y + 0.006, 0], [0.39, 0.39, 1], [-Math.PI * 0.5, 0, 0]);
  aura.visible = false;
  body.add(aura);

  const mouth = group([0, 0.2, 0.42]);
  const head = group([0, 0.42, 0]);
  const center = group([0, 0.18, 0]);
  body.add(mouth, head, center);

  return {
    root,
    height: 0.36,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      if (s.dying) {
        const p = T.MathUtils.clamp(ctx.frame ?? 0.85, 0, 1);
        body.rotation.z = p * 0.25;
        body.scale.set(1 + p * 0.08, Math.max(0.45, 1 - p * 0.35), 1 + p * 0.08);
        return;
      }
      // Subtle grounded breathing so mounted plant stays steady at y ~ 0.33m
      const breathe = 1 + Math.sin(s.t * 2.4) * 0.015 + s.pulse * 0.045;
      body.scale.set(breathe, 1 - (breathe - 1) * 0.4, breathe);
      body.rotation.z = Math.sin(s.t * 2.0) * 0.018;
      sprout.rotation.z = Math.sin(s.t * 3.6) * 0.12;
      aura.visible = s.active;
      if (s.active) {
        const sc = 0.36 + s.pulse * 0.12;
        aura.scale.set(sc, sc, 1);
      }
    },
  };
}

// 8. classic-plantern (路灯花)
function buildPlantern() {
  const root = group();
  const body = group();
  root.add(body);

  const woodMat = mat(0x6e4726, { roughness: 0.66 });
  const darkWoodMat = mat(0x4f3118, { roughness: 0.72 });
  const leafMat = mat(0x4ca838, { roughness: 0.45 });
  const coreMat = glowMat(0xffe26a, 1.85);
  const paneMat = glassMat(0xffe896, 0.36);
  const haloMat = glowMat(0xffdf73, 1.35, 0.48);

  // 4 gnarled wooden root legs + leafy base collar
  const leaves = buildLeafRing(body, { count: 4, radius: 0.24, length: 0.24, width: 0.13, y: 0.06, color: 0x4aa636, tilt: 0.24 });
  for (let i = 0; i < 4; i += 1) {
    const a = Math.PI * 0.25 + (i / 4) * TAU;
    const leg = group([0, 0, 0], [0, a, 0]);
    leg.add(
      part(geometries.cyl, woodMat, [0, 0.09, 0.14], [0.042, 0.2, 0.042], [-0.55, 0, 0]),
      part(geometries.lowSphere, darkWoodMat, [0, 0.022, 0.23], [0.048, 0.024, 0.068]),
    );
    body.add(leg);
  }

  // Lantern wooden base plate
  const lantern = group([0, 0.17, 0]);
  body.add(lantern);
  lantern.add(
    part(geometries.cyl, darkWoodMat, [0, 0.02, 0], [0.21, 0.05, 0.21]),
    part(geometries.box, woodMat, [0, 0.05, 0], [0.34, 0.036, 0.34]),
  );

  // 4 sculpted wooden corner ribs framing the lantern cage
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      lantern.add(
        part(
          geometries.cyl,
          woodMat,
          [sx * 0.155, 0.27, sz * 0.155],
          [0.032, 0.44, 0.032],
          [-sz * 0.05, 0, sx * 0.05],
        ),
      );
    }
  }
  // Translucent warm lantern glass panes
  lantern.add(part(geometries.box, paneMat, [0, 0.27, 0], [0.27, 0.39, 0.27]));

  // Radiant warm-gold 3D glowing sun-core + orbiting point halo rings inside!
  const coreGroup = group([0, 0.27, 0]);
  lantern.add(coreGroup);
  const bulbCore = part(geometries.sphere, coreMat, [0, 0, 0], [0.115, 0.14, 0.115]);
  const haloRingA = part(geometries.torus, haloMat, [0, 0, 0], [0.17, 0.17, 0.045]);
  const haloRingB = part(geometries.torus, haloMat, [0, 0, 0], [0.23, 0.23, 0.035], [Math.PI * 0.35, 0.4, 0]);
  coreGroup.add(bulbCore, haloRingA, haloRingB);

  // Glowing golden eyes on the front (+Z) of the lantern frame
  buildEyes(lantern, {
    y: 0.28,
    z: 0.165,
    spread: 0.075,
    size: 0.042,
    pupilColor: 0xfff8cc,
    glowColor: 0xffd24d,
  });

  // Pagoda-style wooden top frame + layered leafy canopy roof + stem handle hook
  const roof = group([0, 0.49, 0]);
  lantern.add(roof);
  roof.add(part(geometries.box, darkWoodMat, [0, 0, 0], [0.38, 0.04, 0.38]));
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU;
    const eave = group([0, 0.03, 0], [0, a, 0]);
    eave.add(part(geometries.lowSphere, leafMat, [0, 0.02, 0.16], [0.11, 0.028, 0.16], [0.26, 0, 0]));
    roof.add(eave);
  }
  roof.add(
    part(geometries.cone, leafMat, [0, 0.1, 0], [0.22, 0.14, 0.22]),
    part(geometries.torus, mat(0x3f912f), [0, 0.2, 0], [0.055, 0.055, 0.08]),
  );

  const mouth = group([0, 0.44, 0.22]);
  const head = group([0, 0.88, 0]);
  const center = group([0, 0.46, 0]);
  body.add(mouth, head, center);

  return {
    root,
    height: 0.94,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      applyCommonPlantMotion({ root: body, leaves }, ctx, { breathe: 0.032, sway: 0.045, speed: 2.4 });
      const flare = 1 + (s.active ? s.pulse * 0.36 : Math.sin(s.t * 3.8) * 0.07);
      bulbCore.scale.set(0.115 * flare, 0.14 * flare, 0.115 * flare);
      haloRingA.rotation.y = s.t * (s.active ? 4.2 : 1.4);
      haloRingA.rotation.x = Math.sin(s.t * 1.9) * 0.4;
      haloRingB.rotation.z = -s.t * (s.active ? 5.0 : 1.7);
      const haloScale = 1 + (s.active ? s.pulse * 0.45 : Math.sin(s.t * 3.8) * 0.06);
      haloRingA.scale.set(0.17 * haloScale, 0.17 * haloScale, 0.045);
      haloRingB.scale.set(0.23 * haloScale, 0.23 * haloScale, 0.035);
    },
  };
}

// 9. classic-torchwood (火炬树桩)
function buildTorchwood() {
  const root = group();
  const body = group();
  root.add(body);

  const barkMat = mat(0x6d4224, { roughness: 0.76 });
  const darkBarkMat = mat(0x4c2c16, { roughness: 0.82 });
  const charMat = mat(0x26150c, { roughness: 0.85, emissive: 0x661a00, emissiveIntensity: 0.35 });
  const emberMat = glowMat(0xff6b1a, 1.65);
  const outerFlameMat = glowMat(0xff4f12, 1.4, 0.92);
  const midFlameMat = glowMat(0xff9a18, 1.65, 0.95);
  const coreFlameMat = glowMat(0xffe96b, 1.95);
  const blueFlameMat = glowMat(0x52d7ff, 1.85);

  // 5 gnarled root buttresses gripping y = 0
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * TAU + 0.3;
    const rootPivot = group([0, 0, 0], [0, a, 0]);
    rootPivot.add(
      part(geometries.cone, darkBarkMat, [0, 0.115, 0.25], [0.08, 0.19, 0.11], [0.52, 0, 0]),
    );
    body.add(rootPivot);
  }

  // Gnarled bark cylindrical stump + vertical bark ridges
  const stump = group();
  body.add(stump);
  stump.add(part(geometries.cyl, barkMat, [0, 0.29, 0], [0.27, 0.56, 0.26]));

  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU + 0.18;
    // Leave +Z face clear for carved glowing eyes & mouth
    if (Math.cos(a - Math.PI * 0.5) > 0.72) continue;
    stump.add(
      part(
        geometries.box,
        i % 2 === 0 ? darkBarkMat : barkMat,
        [Math.cos(a) * 0.255, 0.28, Math.sin(a) * 0.25],
        [0.065, 0.52, 0.055],
        [0, -a, 0],
      ),
    );
  }

  // Side bark knot branch stub
  stump.add(part(geometries.cyl, darkBarkMat, [0.27, 0.34, -0.04], [0.05, 0.12, 0.05], [0, 0, -1.1]));

  // Glowing amber angry eyes & jagged roaring mouth carved into +Z bark!
  for (const side of [-1, 1]) {
    stump.add(
      part(geometries.cone, emberMat, [side * 0.1, 0.36, 0.245], [0.055, 0.085, 0.035], [0, 0, side * 1.15]),
      part(geometries.box, darkBarkMat, [side * 0.105, 0.415, 0.255], [0.12, 0.032, 0.045], [0.15, 0, side * 0.36]),
    );
  }
  // Carved jagged fiery mouth
  const mouthGlow = group([0, 0.21, 0.248]);
  stump.add(mouthGlow);
  mouthGlow.add(
    part(geometries.box, emberMat, [0, 0, 0], [0.18, 0.068, 0.03]),
    part(geometries.cone, darkBarkMat, [-0.05, 0.025, 0.012], [0.024, 0.036, 0.02], [Math.PI, 0, 0]),
    part(geometries.cone, darkBarkMat, [0.05, 0.025, 0.012], [0.024, 0.036, 0.02], [Math.PI, 0, 0]),
    part(geometries.cone, darkBarkMat, [0, -0.025, 0.012], [0.026, 0.036, 0.02]),
  );

  // Charred top crater rim & glowing coal bed
  stump.add(
    part(geometries.torus, charMat, [0, 0.56, 0], [0.24, 0.24, 0.11], [Math.PI * 0.5, 0, 0]),
    part(geometries.lowSphere, emberMat, [0, 0.555, 0], [0.22, 0.05, 0.22]),
  );

  // Multi-layered animated 3D flame crown!
  const flameCrown = group([0, 0.56, 0]);
  body.add(flameCrown);

  const flames = [];
  // Outer ring of 7 orange-red flame tongues
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * TAU;
    const tongue = part(
      geometries.cone,
      outerFlameMat,
      [Math.cos(a) * 0.13, 0.18, Math.sin(a) * 0.13],
      [0.095, 0.36, 0.085],
      [Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18],
    );
    flameCrown.add(tongue);
    flames.push({ mesh: tongue, baseY: 0.18, baseH: 0.36, phase: i * 1.1, speed: 11 + (i % 3) * 2 });
  }
  // Mid ring of 5 bright gold-orange flames
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * TAU + 0.4;
    const tongue = part(
      geometries.cone,
      midFlameMat,
      [Math.cos(a) * 0.065, 0.24, Math.sin(a) * 0.065],
      [0.09, 0.46, 0.09],
    );
    flameCrown.add(tongue);
    flames.push({ mesh: tongue, baseY: 0.24, baseH: 0.46, phase: i * 1.7 + 0.5, speed: 14 + i });
  }
  // Central white-hot golden flame spire + rising ember sparks
  const centerSpire = part(geometries.cone, coreFlameMat, [0, 0.27, 0], [0.11, 0.52, 0.11]);
  flameCrown.add(centerSpire);
  flames.push({ mesh: centerSpire, baseY: 0.27, baseH: 0.52, phase: 0.2, speed: 16, isCore: true });

  const sparks = [
    part(geometries.octa, coreFlameMat, [0.08, 0.48, 0.04], [0.025, 0.035, 0.025]),
    part(geometries.octa, midFlameMat, [-0.09, 0.52, -0.05], [0.022, 0.03, 0.022]),
    part(geometries.octa, coreFlameMat, [0.02, 0.56, -0.08], [0.02, 0.028, 0.02]),
  ];
  sparks.forEach((sp) => flameCrown.add(sp));

  const mouth = group([0, 0.42, 0.3]);
  const head = group([0, 0.98, 0]);
  const center = group([0, 0.5, 0]);
  body.add(mouth, head, center);

  return {
    root,
    height: 1.08,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      applyCommonPlantMotion({ root: body }, ctx, { breathe: 0.028, sway: 0.035, speed: 2.5, attackPitch: 0.12 });

      const blueFire = s.star >= 4;
      centerSpire.material = blueFire ? blueFlameMat : coreFlameMat;

      const surge = s.active ? 1 + s.pulse * 0.42 : 1;
      mouthGlow.scale.set(1 + s.pulse * 0.18, 1 + s.pulse * 0.45, 1);

      for (const f of flames) {
        const flicker = 0.86 + Math.sin(s.t * f.speed + f.phase) * 0.16 + Math.cos(s.t * (f.speed * 0.63) + f.phase) * 0.08;
        const h = f.baseH * flicker * surge;
        f.mesh.scale.y = h;
        f.mesh.position.y = h * 0.5;
        f.mesh.rotation.z = Math.sin(s.t * (f.speed * 0.7) + f.phase) * 0.14;
      }

      for (let i = 0; i < sparks.length; i += 1) {
        const sp = sparks[i];
        sp.visible = !s.dying;
        const cycle = (s.t * 1.9 + i * 0.33) % 1;
        const ang = s.t * 3.5 + i * 2.1;
        sp.position.set(Math.cos(ang) * (0.1 + cycle * 0.08), 0.32 + cycle * 0.38, Math.sin(ang) * (0.1 + cycle * 0.08));
        sp.scale.setScalar(0.028 * (1 - cycle * 0.7));
      }
    },
  };
}

// 10. classic-coffee-bean (咖啡豆)
function buildCoffeeBean() {
  const root = group();
  const hoverGroup = group([0, 0.36, 0]);
  root.add(hoverGroup);

  const roastMat = mat(0x522b17, { roughness: 0.34, metalness: 0.08 });
  const roastHighlightMat = mat(0x6d3b21, { roughness: 0.32 });
  const creaseMat = mat(0x210e06, { roughness: 0.7 });
  const wingMat = glassMat(0xfff6e5, 0.56);
  const wingRimMat = glowMat(0xffe7b3, 0.95, 0.72);
  const aromaMat = glowMat(0xd9a066, 0.9, 0.32);

  // Subtle ground espresso aroma ring at y = 0.02
  const groundHalo = part(geometries.ring, aromaMat, [0, 0.02, 0], [0.18, 0.18, 1], [-Math.PI * 0.5, 0, 0]);
  root.add(groundHalo);

  // Sculpted roasted dark-brown coffee bean halves + signature S-curved central groove!
  const bean = group([0, 0, 0], [0.12, 0, 0]);
  hoverGroup.add(bean);

  bean.add(
    part(geometries.sphere, roastMat, [-0.042, 0, 0], [0.145, 0.22, 0.145], [0, 0, 0.08]),
    part(geometries.sphere, roastMat, [0.042, 0, 0], [0.145, 0.22, 0.145], [0, 0, -0.08]),
    part(geometries.lowSphere, roastHighlightMat, [-0.075, 0.08, 0.06], [0.055, 0.09, 0.05]),
    // Deep dark roasted coffee groove down center
    part(geometries.capsule, creaseMat, [0, 0, 0.118], [0.036, 0.23, 0.032], [0, 0, 0.1]),
    part(geometries.capsule, creaseMat, [0, 0, -0.118], [0.03, 0.21, 0.028], [0, 0, -0.08]),
  );

  // Cute hyperactive wide caffeinated eyes & ecstatic grin!
  const eyes = buildEyes(bean, {
    y: 0.048,
    z: 0.135,
    spread: 0.075,
    size: 0.056,
    pupilColor: 0x120a06,
    scleraColor: 0xffffff,
  });
  // Hyperactive raised eyebrows & tiny happy open mouth
  for (const side of [-1, 1]) {
    bean.add(part(geometries.box, creaseMat, [side * 0.078, 0.125, 0.135], [0.065, 0.014, 0.02], [-0.1, 0, -side * 0.24]));
  }
  bean.add(
    part(geometries.dome, mat(0x2b1008), [0, -0.048, 0.142], [0.045, 0.036, 0.024], [Math.PI, 0, 0]),
    part(geometries.lowSphere, mat(0xe86f68), [0, -0.062, 0.148], [0.025, 0.012, 0.014]),
  );

  // Fluttering translucent 3D angel/fairy wings on back (-Z)!
  const makeWing = (side) => {
    const pivot = group([side * 0.085, 0.05, -0.11], [0.1, -side * 0.35, 0]);
    const upper = part(
      geometries.lowSphere,
      wingMat,
      [side * 0.14, 0.07, -0.02],
      [0.16, 0.075, 0.02],
      [0, 0, side * 0.38],
    );
    const mid = part(
      geometries.lowSphere,
      wingMat,
      [side * 0.12, -0.01, -0.02],
      [0.13, 0.055, 0.018],
      [0, 0, side * 0.08],
    );
    const lower = part(
      geometries.lowSphere,
      wingRimMat,
      [side * 0.08, -0.075, -0.02],
      [0.09, 0.042, 0.016],
      [0, 0, -side * 0.24],
    );
    pivot.add(upper, mid, lower);
    bean.add(pivot);
    return pivot;
  };
  const wingL = makeWing(1);
  const wingR = makeWing(-1);

  const mouth = group([0, -0.04, 0.18]);
  const head = group([0, 0.26, 0]);
  const center = group([0, 0, 0]);
  bean.add(mouth, head, center);

  return {
    root,
    height: 0.72,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      if (s.dying) {
        const p = T.MathUtils.clamp(ctx.frame ?? 0.85, 0, 1);
        hoverGroup.position.y = 0.36 * (1 - p * 0.7);
        hoverGroup.scale.setScalar(Math.max(0.2, 1 - p * 0.6));
        return;
      }

      // Hyperactive caffeinated hover + rapid wing flutter!
      const jitterX = Math.sin(s.t * 26) * 0.012;
      const bobY = Math.sin(s.t * 8.5) * 0.048 + (s.active ? s.pulse * 0.16 : 0);
      hoverGroup.position.set(jitterX, 0.36 + bobY, 0);
      hoverGroup.scale.setScalar(1 + s.pulse * 0.14);

      bean.rotation.z = Math.sin(s.t * 9.5) * 0.09;
      bean.rotation.y = s.active ? Math.sin(s.frame * TAU) * 0.45 : Math.sin(s.t * 4.2) * 0.14;

      const flap = Math.sin(s.t * (s.active ? 54 : 36)) * (s.active ? 0.68 : 0.46);
      wingL.rotation.y = -0.35 - flap;
      wingR.rotation.y = 0.35 + flap;

      const eyeJitter = 1 + Math.sin(s.t * 22) * 0.06 + s.pulse * 0.15;
      eyes.left.scale.setScalar(eyeJitter);
      eyes.right.scale.setScalar(eyeJitter);

      const haloSc = 0.18 - bobY * 0.35;
      groundHalo.scale.set(haloSc, haloSc, 1);
    },
  };
}

// 11. classic-grave-buster (墓碑吞噬者)
function buildGraveBuster() {
  const root = group();
  const body = group();
  root.add(body);

  const barkMat = mat(0x47392b, { roughness: 0.82 });
  const darkWoodMat = mat(0x2e241b, { roughness: 0.88 });
  const mossVineMat = mat(0x5d7239, { roughness: 0.72 });
  const fangMat = mat(0xcbb994, { roughness: 0.55 });
  const eyeGlowMat = glowMat(0xd6ff42, 1.75);

  // Hunched gnarled dark-wood & creeping vine monster arch!
  const arch = group([0, 0.38, -0.02], [0.22, 0, 0]);
  body.add(arch);

  // Broad hunched deadwood shoulders & upper cranium arch
  arch.add(
    part(geometries.sphere, barkMat, [0, 0.16, 0], [0.34, 0.28, 0.28]),
    part(geometries.sphere, darkWoodMat, [0, 0.26, -0.05], [0.26, 0.22, 0.24]),
    // Hollow dark devouring maw cavity underneath
    part(geometries.dome, mat(0x16100b, { roughness: 0.95 }), [0, -0.08, 0.07], [0.23, 0.22, 0.2], [Math.PI, 0, 0]),
  );

  // Gnarled wooden spine horns & creeping mossy vines wrapping the back
  for (let i = -2; i <= 2; i += 1) {
    arch.add(
      part(
        geometries.cone,
        i % 2 === 0 ? darkWoodMat : barkMat,
        [i * 0.11, 0.38 - Math.abs(i) * 0.04, -0.06],
        [0.048, 0.14, 0.055],
        [-0.35, 0, -i * 0.22],
      ),
    );
  }
  arch.add(
    part(geometries.torus, mossVineMat, [0, 0.18, 0.01], [0.3, 0.25, 0.12], [0.4, 0.35, 0.2]),
    part(geometries.torus, mossVineMat, [0, 0.12, -0.02], [0.28, 0.24, 0.11], [-0.35, -0.3, -0.25]),
  );

  // Heavy gnarled brow ridge & menacing glowing yellow-green eyes!
  arch.add(part(geometries.box, darkWoodMat, [0, 0.23, 0.22], [0.38, 0.065, 0.1], [0.22, 0, 0]));
  for (const side of [-1, 1]) {
    arch.add(
      part(geometries.lowSphere, eyeGlowMat, [side * 0.115, 0.175, 0.235], [0.058, 0.036, 0.032], [0, 0, side * 0.28]),
      part(geometries.lowSphere, glowMat(0xffffff, 1.8), [side * 0.11, 0.175, 0.262], [0.018, 0.018, 0.012]),
    );
  }

  // Jagged wooden fangs lining upper maw arch
  for (let i = -2; i <= 2; i += 1) {
    arch.add(
      part(
        geometries.cone,
        fangMat,
        [i * 0.072, 0.02, 0.21 - Math.abs(i) * 0.02],
        [0.026, 0.085, 0.026],
        [Math.PI - 0.15, 0, 0],
      ),
    );
  }

  // 6 articulated gripping root tendrils reaching down to y = 0
  const tendrils = [];
  const tendrilSpecs = [
    [-0.27, 0.14, 0.18],
    [0.27, 0.14, -0.18],
    [-0.31, -0.02, 0.25],
    [0.31, -0.02, -0.25],
    [-0.2, -0.16, 0.15],
    [0.2, -0.16, -0.15],
  ];
  for (const [tx, tz, rz] of tendrilSpecs) {
    const leg = group([tx, 0.34, tz], [0, 0, rz]);
    const upper = part(geometries.cyl, barkMat, [0, -0.14, 0], [0.055, 0.26, 0.055]);
    const vineWrap = part(geometries.cyl, mossVineMat, [0, -0.15, 0.015], [0.035, 0.2, 0.035], [0.15, 0, 0.2]);
    const claw = part(geometries.cone, darkWoodMat, [-Math.sign(tx) * 0.025, -0.255, 0.025], [0.046, 0.14, 0.046], [Math.PI - 0.22, 0, Math.sign(tx) * 0.28]);
    leg.add(upper, vineWrap, claw);
    body.add(leg);
    tendrils.push({ leg, baseRz: rz, side: Math.sign(tx) });
  }

  const mouth = group([0, 0.28, 0.25]);
  const head = group([0, 0.84, 0]);
  const center = group([0, 0.44, 0]);
  body.add(mouth, head, center);

  return {
    root,
    height: 0.92,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      applyCommonPlantMotion({ root: body }, ctx, { breathe: 0.04, sway: 0.04, speed: 2.3, attackPitch: 0.2 });

      // Gnawing downward crunch & gripping root constriction on attack/cast!
      const gnaw = s.active ? Math.abs(Math.sin(s.t * 11)) : Math.sin(s.t * 2.5) * 0.15;
      arch.position.y = 0.38 - (s.active ? gnaw * 0.09 : 0);
      arch.rotation.x = 0.22 + (s.active ? gnaw * 0.22 : Math.sin(s.t * 2.2) * 0.04);

      for (let i = 0; i < tendrils.length; i += 1) {
        const td = tendrils[i];
        const grip = s.active ? Math.sin(s.t * 11 + i) * 0.22 - td.side * 0.18 : Math.sin(s.t * 2.6 + i) * 0.06;
        td.leg.rotation.z = td.baseRz + grip;
        td.leg.rotation.x = Math.cos(s.t * (s.active ? 10 : 2.2) + i) * (s.active ? 0.16 : 0.04);
      }
    },
  };
}

// Shared helper for 3D tilted U-shaped Horseshoe Magnet assembly (used by Magnet-shroom & Gold Magnet)
function buildHorseshoeMagnet({
  archMaterial,
  poleMaterial,
  tilt = 1.0,
} = {}) {
  const magnetMount = group([0, 0, 0], [tilt, 0, 0]);
  // Torus arch rotated PI around Z so rounded U sits at bottom-back and two arms extend along +Y (which tilts forward +Z!)
  const arch = part(getHorseshoeArchGeo(), archMaterial, [0, 0.165, 0], [1, 1, 1], [0, 0, Math.PI]);
  magnetMount.add(arch);

  const poles = [];
  for (const side of [-1, 1]) {
    const arm = part(geometries.cyl, archMaterial, [side * 0.165, 0.265, 0], [0.058, 0.2, 0.058]);
    // Polished metallic pole tip with crisp rectangular block & beveled cap
    const poleTip = part(geometries.box, poleMaterial, [side * 0.165, 0.415, 0], [0.118, 0.105, 0.118]);
    magnetMount.add(arm, poleTip);
    poles.push(poleTip);
  }
  return { magnetMount, poles };
}

// 12. classic-magnet-shroom (磁力菇)
function buildMagnetShroom() {
  const root = group();
  const body = group();
  root.add(body);

  const stemMat = mat(0xe3ded3, { roughness: 0.5 });
  const ruffMat = mat(0x4f4359, { roughness: 0.58 });
  const redMagnetMat = mat(0xd92626, { roughness: 0.28, metalness: 0.22 });
  const silverPoleMat = metalMat(0xe6ecf5, 0.16, 0.92);
  const sparkMat = glowMat(0x63ebff, 1.8);

  // Mycelium base + slender mushroom stem with determined eyes
  const leaves = buildLeafRing(body, { count: 5, radius: 0.22, length: 0.22, width: 0.12, color: 0x6b5c7a, tilt: 0.16 });
  body.add(
    part(geometries.cyl, stemMat, [0, 0.22, 0], [0.078, 0.42, 0.078]),
    part(geometries.torus, ruffMat, [0, 0.41, 0], [0.098, 0.098, 0.1], [Math.PI * 0.5, 0, 0]),
  );
  buildEyes(body, { y: 0.29, z: 0.072, spread: 0.044, size: 0.03, angry: true });

  // Signature purple-gray mushroom cap the magnet is planted in
  const capMat = mat(0x7a5a9e, { roughness: 0.5 });
  const capSpotMat = mat(0xb79ad6, { roughness: 0.45 });
  const cap = group([0, 0.42, 0]);
  body.add(cap);
  cap.add(
    part(geometries.dome, capMat, [0, 0, 0], [0.26, 0.17, 0.25]),
    part(geometries.torus, mat(0x5b4078, { roughness: 0.55 }), [0, 0.005, 0], [0.24, 0.235, 0.09], [Math.PI * 0.5, 0, 0]),
    part(geometries.lowSphere, capSpotMat, [0.15, 0.1, 0.12], [0.045, 0.025, 0.04]),
    part(geometries.lowSphere, capSpotMat, [-0.14, 0.11, 0.1], [0.04, 0.022, 0.036]),
  );

  // Tilted U-shaped 3D red horseshoe magnet with polished silver pole tips!
  const headPivot = group([0, 0.5, -0.04]);
  body.add(headPivot);
  const { magnetMount } = buildHorseshoeMagnet({
    archMaterial: redMagnetMat,
    poleMaterial: silverPoleMat,
    tilt: 0.98,
  });
  headPivot.add(magnetMount);

  // 3D jagged electric spark segments & magnetic pulse ring between pole tips!
  const sparkGroup = group([0, 0.43, 0]);
  magnetMount.add(sparkGroup);
  const sparkSegments = [
    part(geometries.box, sparkMat, [-0.09, 0.015, 0], [0.11, 0.018, 0.018], [0, 0, 0.35]),
    part(geometries.box, sparkMat, [0, 0.015, 0.015], [0.11, 0.02, 0.02], [0, 0.25, -0.42]),
    part(geometries.box, sparkMat, [0.09, 0.015, 0], [0.11, 0.018, 0.018], [0, 0, 0.32]),
  ];
  const magWave = part(geometries.torus, glowMat(0x7af0ff, 1.4, 0.55), [0, 0.06, 0], [0.16, 0.1, 0.04], [Math.PI * 0.5, 0, 0]);
  sparkSegments.forEach((seg) => sparkGroup.add(seg));
  sparkGroup.add(magWave);

  const mouth = group([0, 0.46, 0]);
  magnetMount.add(mouth);
  const head = group([0, 0.94, 0]);
  const center = group([0, 0.4, 0]);
  body.add(head, center);

  return {
    root,
    height: 0.98,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      applyCommonPlantMotion({ root: body, leaves }, ctx, { breathe: 0.035, sway: 0.05, attackPitch: 0.2 });

      // Magnetic pull tremor & crackling electric arcs on attack/cast!
      const tremor = s.active ? Math.sin(s.t * 46) * 0.055 : 0;
      headPivot.rotation.y = Math.sin(s.t * 2.1) * 0.08 + tremor;
      magnetMount.rotation.x = 0.98 + (s.active ? s.pulse * 0.22 : Math.sin(s.t * 2.6) * 0.04);

      const showSpark = !s.dying && (s.active || Math.sin(s.t * 5.2) > 0.65);
      sparkGroup.visible = showSpark;
      if (showSpark) {
        const amp = s.active ? 1.55 : 0.75;
        for (let i = 0; i < sparkSegments.length; i += 1) {
          sparkSegments[i].position.y = 0.015 + Math.sin(s.t * 38 + i * 2.1) * 0.028 * amp;
          sparkSegments[i].position.z = Math.cos(s.t * 33 + i * 1.7) * 0.025 * amp;
          sparkSegments[i].scale.y = (0.016 + (s.active ? 0.014 : 0)) * (0.8 + Math.abs(Math.sin(s.t * 42 + i)));
        }
        magWave.visible = s.active;
        if (s.active) {
          const cycle = (s.t * 3.6) % 1;
          magWave.position.y = 0.34 - cycle * 0.32;
          const ws = 0.12 + (1 - cycle) * 0.16;
          magWave.scale.set(ws * 1.3, ws * 0.85, 0.04);
        }
      }
    },
  };
}

// 13. classic-umbrella-leaf (叶子保护伞)
function buildUmbrellaLeaf() {
  const root = group();
  const body = group();
  root.add(body);

  const leaves = buildLeafRing(body, { count: 5, radius: 0.24, length: 0.26, width: 0.14, color: 0x45a334, tilt: 0.2 });
  const stalkMat = mat(0x52b53c, { roughness: 0.44 });
  const ringNodeMat = mat(0x7be058, { roughness: 0.38 });
  const canopyMat = mat(0x69d147, { roughness: 0.38 });
  const canopyAltMat = mat(0x56bd39, { roughness: 0.42 });
  const ribSpineMat = mat(0xb6f573, { roughness: 0.35 });
  const finialMat = mat(0xf5cf4c, { roughness: 0.32, metalness: 0.25 });
  const shieldAuraMat = glassMat(0x9eff82, 0.28);

  // Sturdy spring-ribbed stalk with node collars & cheerful face on upper hub
  const stalkGroup = group();
  body.add(stalkGroup);
  stalkGroup.add(part(geometries.cyl, stalkMat, [0, 0.34, 0], [0.068, 0.68, 0.068]));
  for (const ny of [0.18, 0.34, 0.5]) {
    stalkGroup.add(part(geometries.torus, ringNodeMat, [0, ny, 0], [0.076, 0.076, 0.08], [Math.PI * 0.5, 0, 0]));
  }
  const hub = group([0, 0.68, 0]);
  stalkGroup.add(hub);
  hub.add(part(geometries.sphere, stalkMat, [0, 0, 0], [0.115, 0.105, 0.115]));
  buildEyes(hub, { y: 0.005, z: 0.098, spread: 0.048, size: 0.032 });

  // Ribbed tropical palm-umbrella canopy of 8 arched 3D leaves!
  const canopy = group([0, 0.78, 0]);
  stalkGroup.add(canopy);
  canopy.add(part(geometries.lowSphere, finialMat, [0, 0.07, 0], [0.055, 0.065, 0.055]));

  const ribs = [];
  const ribCount = 8;
  for (let i = 0; i < ribCount; i += 1) {
    const a = (i / ribCount) * TAU;
    const yaw = group([0, 0.03, 0], [0, a, 0]);
    const fold = group([0, 0, 0], [0.16, 0, 0]); // open umbrella; flares flatter & wider on attack
    const leafMat = i % 2 === 0 ? canopyMat : canopyAltMat;

    // Arched multi-segment tropical leaf blade + bright central rib spine
    const innerBlade = part(geometries.lowSphere, leafMat, [0, -0.01, 0.16], [0.095, 0.022, 0.17], [0.14, 0, 0]);
    const outerBlade = part(geometries.lowSphere, leafMat, [0, -0.075, 0.34], [0.115, 0.02, 0.16], [0.46, 0, 0]);
    const leafTip = part(geometries.cone, leafMat, [0, -0.155, 0.47], [0.065, 0.11, 0.018], [Math.PI * 0.5 + 0.62, 0, 0]);
    const spine = part(geometries.box, ribSpineMat, [0, 0.008, 0.22], [0.022, 0.016, 0.34], [0.26, 0, 0]);
    fold.add(innerBlade, outerBlade, leafTip, spine);
    yaw.add(fold);
    canopy.add(yaw);
    ribs.push(fold);
  }

  // Translucent emerald bounce-shield dome flashing when umbrella flares open!
  const shieldDome = part(geometries.dome, shieldAuraMat, [0, -0.08, 0], [0.54, 0.26, 0.54]);
  shieldDome.visible = false;
  canopy.add(shieldDome);

  const mouth = group([0, 0.67, 0.15]);
  const head = group([0, 0.94, 0]);
  const center = group([0, 0.52, 0]);
  stalkGroup.add(mouth, head, center);

  return {
    root,
    height: 1.0,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      applyCommonPlantMotion({ root: body, leaves }, ctx, { breathe: 0.038, sway: 0.05, speed: 2.7, attackPitch: -0.08 });

      // Spring compression & rapid canopy flare shield on attack/cast!
      const flare = s.active ? s.pulse : 0;
      const springY = s.active ? (s.frame < 0.28 ? 0.84 : 1 + flare * 0.14) : 1;
      stalkGroup.scale.set(1 / Math.sqrt(springY), springY, 1 / Math.sqrt(springY));

      canopy.rotation.y = Math.sin(s.t * 1.4) * 0.08 + (s.active ? s.pulse * 0.35 : 0);
      for (let i = 0; i < ribs.length; i += 1) {
        const idleFold = 0.16 + Math.sin(s.t * 2.7 + i * 0.6) * 0.04;
        // Smaller X angle lifts the arched ribs outward into a wide protective umbrella shield!
        ribs[i].rotation.x = idleFold - flare * 0.3;
      }
      shieldDome.visible = s.active && !s.dying;
      if (shieldDome.visible) {
        const dScale = 0.48 + flare * 0.14;
        shieldDome.scale.set(dScale, 0.22 + flare * 0.08, dScale);
      }
    },
  };
}

// 14. classic-marigold (金盏花)
function buildMarigold() {
  const root = group();
  const body = group();
  root.add(body);

  const leaves = buildLeafRing(body, { count: 5, radius: 0.25, length: 0.28, width: 0.15, color: 0x3f9c35, tilt: 0.18 });
  const { stemGroup, top } = buildStem(body, { height: 0.48, rBottom: 0.06, rTop: 0.046, color: 0x48a83b, lean: -0.03 });

  const leafMat = mat(0x4cb03d, { roughness: 0.45 });
  const midLeafL = part(geometries.lowSphere, leafMat, [0.12, 0.26, 0.02], [0.1, 0.02, 0.05], [0, 0, 0.32]);
  const midLeafR = part(geometries.lowSphere, leafMat, [-0.12, 0.21, 0.02], [0.1, 0.02, 0.05], [0, 0, -0.32]);
  stemGroup.add(midLeafL, midLeafR);

  const blossom = group([0, 0.11, 0.04], [-0.1, 0, 0]);
  top.add(blossom);

  const whitePetalMat = mat(0xfcfbf5, { roughness: 0.32 });
  const goldPetalMat = mat(0xffe184, { roughness: 0.3, emissive: 0xffba26, emissiveIntensity: 0.14 });
  const goldFaceMat = mat(0xf5be2e, { roughness: 0.28, metalness: 0.22, emissive: 0xe09600, emissiveIntensity: 0.16 });
  const goldRimMat = metalMat(0xffdd66, 0.24, 0.72);
  const calyxMat = mat(0x3b8f30, { roughness: 0.5 });

  blossom.add(part(geometries.cone, calyxMat, [0, 0, -0.085], [0.17, 0.13, 0.17], [-Math.PI * 0.5, 0, 0]));

  // Outer ruffled ring of 14 snow-white 3D petals
  const outerRing = group([0, 0, -0.012]);
  blossom.add(outerRing);
  for (let i = 0; i < 14; i += 1) {
    const a = (i / 14) * TAU;
    const p = group([0, 0, 0], [0, 0, a]);
    p.add(part(geometries.lowSphere, whitePetalMat, [0, 0.27, 0], [0.072, 0.14, 0.024], [-0.12, 0, 0]));
    outerRing.add(p);
  }

  // Inner ruffled ring of 12 champagne-gold 3D petals
  const innerRing = group([0, 0, 0.012]);
  blossom.add(innerRing);
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * TAU + Math.PI / 12;
    const p = group([0, 0, 0], [0, 0, a]);
    p.add(part(geometries.lowSphere, goldPetalMat, [0, 0.195, 0.008], [0.052, 0.088, 0.022], [0.14, 0, 0]));
    innerRing.add(p);
  }

  // Shimmering golden center coin-face with sweet eyes & smile
  blossom.add(
    part(geometries.sphere, goldFaceMat, [0, 0, 0.028], [0.175, 0.175, 0.082]),
    part(geometries.torus, goldRimMat, [0, 0, 0.052], [0.145, 0.145, 0.06]),
  );
  buildEyes(blossom, { y: 0.036, z: 0.095, spread: 0.066, size: 0.04 });
  blossom.add(
    part(geometries.lowSphere, mat(0xf48b72), [0.1, -0.01, 0.088], [0.03, 0.02, 0.015]),
    part(geometries.lowSphere, mat(0xf48b72), [-0.1, -0.01, 0.088], [0.03, 0.02, 0.015]),
  );
  for (let i = -2; i <= 2; i += 1) {
    blossom.add(
      part(
        geometries.lowSphere,
        mat(0x52310b),
        [i * 0.022, -0.048 + i * i * 0.005, 0.1],
        [0.014, 0.011, 0.012],
      ),
    );
  }

  const mouth = group([0, -0.02, 0.13]);
  const head = group([0, 0.34, 0]);
  blossom.add(mouth, head);
  const center = group([0, 0.5, 0]);
  body.add(center);

  return {
    root,
    height: 0.94,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      applyCommonPlantMotion({ root: body, leaves }, ctx, { breathe: 0.038, sway: 0.07, speed: 2.6, attackPitch: -0.14 });

      // Graceful figure-8 floral waltz & ruffled counter-rotation on coin minting!
      const waltz = Math.sin(s.t * 2.7);
      blossom.rotation.z = waltz * 0.14;
      blossom.rotation.y = Math.sin(s.t * 5.4) * 0.07;
      midLeafL.rotation.z = 0.32 - waltz * 0.18;
      midLeafR.rotation.z = -0.32 - waltz * 0.18;

      if (s.active) {
        outerRing.rotation.z = s.frame * 0.45;
        innerRing.rotation.z = -s.frame * 0.65;
        blossom.scale.setScalar(1 + s.pulse * 0.12);
      } else {
        outerRing.rotation.z = Math.sin(s.t * 1.8) * 0.03;
        innerRing.rotation.z = -Math.sin(s.t * 1.8) * 0.04;
        blossom.scale.setScalar(1);
      }
    },
  };
}

// 15. classic-gold-magnet (吸金磁)
function buildGoldMagnet() {
  const root = group();
  const body = group();
  root.add(body);

  const leaves = buildLeafRing(body, { count: 5, radius: 0.25, length: 0.26, width: 0.14, color: 0x3da84a, tilt: 0.18 });
  const stemMat = mat(0xf5edd6, { roughness: 0.42 });
  const goldMagnetMat = metalMat(0xf5c838, 0.2, 0.86);
  const platinumPoleMat = metalMat(0xf5f8ff, 0.14, 0.94);
  const crownGoldMat = metalMat(0xffdc5e, 0.18, 0.88);
  const gemOuterMat = glassMat(0x52f2ff, 0.72);
  const gemCoreMat = glowMat(0xb8ffff, 1.65);

  // Short regal pedestal stem with golden collar & proud eyes
  body.add(
    part(geometries.cyl, stemMat, [0, 0.2, 0], [0.085, 0.38, 0.085]),
    part(geometries.torus, crownGoldMat, [0, 0.37, 0], [0.11, 0.11, 0.1], [Math.PI * 0.5, 0, 0]),
  );
  buildEyes(body, { y: 0.26, z: 0.08, spread: 0.046, size: 0.032 });

  // Gleaming golden U-horseshoe magnet
  const headPivot = group([0, 0.39, -0.05]);
  body.add(headPivot);
  const { magnetMount } = buildHorseshoeMagnet({
    archMaterial: goldMagnetMat,
    poleMaterial: platinumPoleMat,
    tilt: 0.9,
  });
  headPivot.add(magnetMount);

  // Royal golden crown bezel + faceted cyan/gold diamond gem mounted proudly on top!
  const crownGroup = group([0, 0.2, -0.1]);
  headPivot.add(crownGroup);
  crownGroup.add(part(geometries.cyl, crownGoldMat, [0, 0, 0], [0.075, 0.035, 0.075]));
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * TAU + Math.PI * 0.25;
    crownGroup.add(
      part(
        geometries.cone,
        crownGoldMat,
        [Math.cos(a) * 0.068, 0.042, Math.sin(a) * 0.068],
        [0.02, 0.065, 0.02],
        [-Math.sin(a) * 0.25, 0, Math.cos(a) * 0.25],
      ),
    );
  }
  const diamond = group([0, 0.085, 0]);
  crownGroup.add(diamond);
  diamond.add(
    part(geometries.octa, gemCoreMat, [0, 0, 0], [0.055, 0.078, 0.055]),
    part(geometries.icosa, gemOuterMat, [0, 0, 0], [0.082, 0.105, 0.082]),
    part(geometries.torus, crownGoldMat, [0, 0, 0], [0.086, 0.086, 0.035], [Math.PI * 0.5, 0, 0]),
  );

  // Orbiting 3D gold coins attracted between the poles on attack/cast!
  const coins = [
    part(geometries.cyl, crownGoldMat, [-0.07, 0.44, 0], [0.042, 0.014, 0.042]),
    part(geometries.cyl, crownGoldMat, [0.07, 0.46, 0], [0.042, 0.014, 0.042]),
  ];
  coins.forEach((c) => {
    c.visible = false;
    magnetMount.add(c);
  });

  const mouth = group([0, 0.45, 0]);
  magnetMount.add(mouth);
  const head = group([0, 0.86, 0]);
  const center = group([0, 0.46, 0]);
  body.add(head, center);

  return {
    root,
    height: 0.92,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      applyCommonPlantMotion({ root: body, leaves }, ctx, { breathe: 0.035, sway: 0.048, attackPitch: 0.18 });

      diamond.rotation.y = s.t * (s.active ? 6.5 : 1.8);
      diamond.position.y = 0.085 + Math.sin(s.t * 3.5) * 0.014 + (s.active ? s.pulse * 0.03 : 0);
      diamond.scale.setScalar(1 + (s.active ? s.pulse * 0.25 : 0));

      headPivot.rotation.y = Math.sin(s.t * 2.0) * 0.08 + (s.active ? Math.sin(s.t * 34) * 0.045 : 0);
      for (let i = 0; i < coins.length; i += 1) {
        const coin = coins[i];
        coin.visible = s.active && !s.dying;
        if (coin.visible) {
          const a = s.t * 8 + i * Math.PI;
          coin.position.set(Math.cos(a) * 0.1, 0.46 + Math.sin(s.t * 10 + i) * 0.05, Math.sin(a) * 0.06);
          coin.rotation.set(s.t * 9, a, Math.PI * 0.4);
        }
      }
    },
  };
}

// 16. classic-imitater (模仿者 — sepia/monochrome grayscale 3D potato-artist with beret, scarf & mime gestures!)
function buildImitater() {
  const root = group();
  const body = group();
  root.add(body);

  // Vintage monochrome grayscale palette
  const spudMat = mat(0xc4c1ba, { roughness: 0.62, metalness: 0.02 });
  const spudShadeMat = mat(0x9e9b94, { roughness: 0.68 });
  const beretMat = mat(0x2b2a28, { roughness: 0.72 });
  const scarfDarkMat = mat(0x3a3936, { roughness: 0.64 });
  const scarfLightMat = mat(0xe3e1da, { roughness: 0.58 });
  const gloveMat = mat(0xf4f3ef, { roughness: 0.42 });
  const inkMat = mat(0x1b1a19, { roughness: 0.35 });
  const smokeMat = mat(0xd8d6cf, { roughness: 0.5, transparent: true, opacity: 0.52 });

  // Stubby grayscale potato feet at y = 0
  body.add(
    part(geometries.lowSphere, spudShadeMat, [0.1, 0.035, 0.04], [0.075, 0.038, 0.1]),
    part(geometries.lowSphere, spudShadeMat, [-0.1, 0.035, 0.04], [0.075, 0.038, 0.1]),
  );

  // Plump lumpy 3D potato torso + potato dimple bumps
  const potato = group([0, 0.36, 0]);
  body.add(potato);
  potato.add(
    part(geometries.sphere, spudMat, [0, -0.05, 0], [0.245, 0.28, 0.23]),
    part(geometries.sphere, spudMat, [0.015, 0.14, 0.01], [0.205, 0.21, 0.195]),
    part(geometries.lowSphere, spudShadeMat, [0.19, -0.06, -0.08], [0.038, 0.028, 0.032]),
    part(geometries.lowSphere, spudShadeMat, [-0.18, 0.05, -0.1], [0.035, 0.026, 0.03]),
    part(geometries.lowSphere, spudShadeMat, [0.15, -0.16, 0.11], [0.03, 0.022, 0.026]),
  );

  // Striped French neck scarf + fluttering side tail
  const scarf = group([0, -0.06, 0]);
  potato.add(scarf);
  scarf.add(
    part(geometries.torus, scarfDarkMat, [0, 0, 0.01], [0.215, 0.205, 0.15], [Math.PI * 0.5 + 0.08, 0, 0]),
    part(geometries.torus, scarfLightMat, [0, 0.018, 0.012], [0.208, 0.198, 0.07], [Math.PI * 0.5 + 0.08, 0, 0]),
  );
  const scarfTail = group([-0.18, -0.02, 0.12], [0.15, 0, -0.28]);
  scarfTail.add(
    part(geometries.box, scarfDarkMat, [0, -0.08, 0], [0.075, 0.16, 0.024]),
    part(geometries.box, scarfLightMat, [0, -0.06, 0.002], [0.077, 0.032, 0.026]),
    part(geometries.box, scarfLightMat, [0, -0.12, 0.002], [0.077, 0.032, 0.026]),
  );
  scarf.add(scarfTail);

  // Jaunty tilted French beret on top of potato head!
  const beret = group([0.03, 0.31, -0.01], [-0.12, 0.1, -0.26]);
  potato.add(beret);
  beret.add(
    part(geometries.cyl, inkMat, [0, 0, 0], [0.165, 0.04, 0.165]),
    part(geometries.sphere, beretMat, [0.02, 0.045, 0], [0.245, 0.078, 0.235]),
    part(geometries.cyl, beretMat, [0.02, 0.125, 0], [0.012, 0.048, 0.012], [0, 0, -0.25]),
  );

  // Expressive vintage silent-film face: wide white eyes, arched mime brows, potato nose & bemused mouth
  buildEyes(potato, {
    y: 0.14,
    z: 0.182,
    spread: 0.082,
    size: 0.052,
    pupilColor: 0x171716,
    scleraColor: 0xf7f6f2,
  });
  for (const side of [-1, 1]) {
    potato.add(
      part(geometries.torus, inkMat, [side * 0.085, 0.205, 0.18], [0.042, 0.022, 0.05], [0, 0, side * 0.12]),
    );
  }
  potato.add(
    part(geometries.lowSphere, spudShadeMat, [0, 0.095, 0.21], [0.032, 0.026, 0.032]),
    part(geometries.box, inkMat, [0.01, 0.038, 0.202], [0.085, 0.016, 0.018], [0, 0, 0.09]),
  );

  // Articulated spud arms with white mime gloves doing "invisible wall" & transformation gestures!
  const makeMimeArm = (side) => {
    const shoulder = group([side * 0.22, 0.01, 0.04]);
    const arm = part(geometries.capsule, spudShadeMat, [side * 0.05, 0, 0.08], [0.045, 0.11, 0.045], [Math.PI * 0.42, 0, -side * 0.35]);
    const glove = group([side * 0.08, 0.02, 0.17]);
    glove.add(
      part(geometries.lowSphere, gloveMat, [0, 0, 0], [0.048, 0.054, 0.026]),
      part(geometries.lowSphere, gloveMat, [-side * 0.042, 0.01, 0], [0.022, 0.018, 0.018], [0, 0, side * 0.5]),
    );
    shoulder.add(arm, glove);
    potato.add(shoulder);
    return { shoulder, glove };
  };
  const armL = makeMimeArm(1);
  const armR = makeMimeArm(-1);

  // Monochrome transformation poof clouds visible during Imitater spin cast!
  const poofs = [
    part(geometries.lowSphere, smokeMat, [0.22, 0.36, 0.12], [0.07, 0.06, 0.07]),
    part(geometries.lowSphere, smokeMat, [-0.22, 0.44, -0.1], [0.075, 0.065, 0.075]),
    part(geometries.lowSphere, smokeMat, [0, 0.56, 0.18], [0.065, 0.055, 0.065]),
  ];
  poofs.forEach((pf) => {
    pf.visible = false;
    root.add(pf);
  });

  const mouth = group([0, 0.05, 0.23]);
  const head = group([0, 0.44, 0]);
  potato.add(mouth, head);
  const center = group([0, 0.42, 0]);
  body.add(center);

  return {
    root,
    height: 0.9,
    anchors: { mouth, head, center },
    update(ctx = {}) {
      const s = actionState(ctx);
      applyCommonPlantMotion({ root: body }, ctx, { breathe: 0.036, sway: 0.055, speed: 2.5, attackPitch: 0.1 });

      if (s.active) {
        // Rapid mime pirouette spin & theatrical conjuring hands on transformation cast!
        potato.rotation.y = s.frame * TAU * 2;
        armL.shoulder.rotation.set(-0.55 - s.pulse * 0.4, 0, 0.35);
        armR.shoulder.rotation.set(-0.55 - s.pulse * 0.4, 0, -0.35);
      } else {
        potato.rotation.y = Math.sin(s.t * 1.6) * 0.14;
        // Classic mime "feeling an invisible glass wall" alternating palm slide!
        const mimeL = Math.sin(s.t * 2.8);
        const mimeR = Math.cos(s.t * 2.8);
        armL.shoulder.rotation.set(-0.2 + mimeL * 0.26, mimeR * 0.16, mimeL * 0.14);
        armR.shoulder.rotation.set(-0.2 - mimeL * 0.26, -mimeR * 0.16, mimeR * 0.14);
      }

      beret.rotation.z = -0.26 + Math.sin(s.t * 2.8) * 0.05;
      scarfTail.rotation.z = -0.28 + Math.sin(s.t * (s.active ? 16 : 3.4)) * (s.active ? 0.35 : 0.1);

      for (let i = 0; i < poofs.length; i += 1) {
        const pf = poofs[i];
        pf.visible = s.active && !s.dying;
        if (pf.visible) {
          const a = s.t * 9 + (i / poofs.length) * TAU;
          const r = 0.24 + s.pulse * 0.14;
          pf.position.set(Math.cos(a) * r, 0.3 + i * 0.14 + Math.sin(s.t * 12 + i) * 0.05, Math.sin(a) * r);
          pf.scale.setScalar(0.065 + s.pulse * 0.055);
        }
      }
    },
  };
}

// Shared lifecycle hooks: idle/attack/cast/hide/death are handled by each builder's update();
// this wrapper adds a "hit" hook — a short recoil flinch triggered automatically whenever
// ctx.hpRatio drops between frames (or manually via model.hit()). The flinch lives on an extra
// pivot between the outer root and the builder root, so it never fights the builder's own motion,
// and it allocates nothing per frame. Bases (lily pad / pot) flinch gently so mounts stay steady.
const HIT_DURATION = 0.3;
function withLifecycle(builder, { hitScale = 1 } = {}) {
  return (entity = {}) => {
    const raw = builder(entity);
    const outer = group();
    const flinch = group();
    outer.add(flinch);
    flinch.add(raw.root);
    const innerUpdate = raw.update;
    let lastHp = null;
    let hitAt = -Infinity;
    let pendingHit = false;
    const model = {
      ...raw,
      root: outer,
      hit() {
        pendingHit = true;
      },
      update(ctx = {}) {
        innerUpdate(ctx);
        const t = ctx.visualTime ?? ctx.time ?? 0;
        const dying = Boolean(ctx.action === 'death' || ctx.dead);
        const hp = ctx.hpRatio;
        if (Number.isFinite(hp)) {
          if (lastHp != null && hp < lastHp - 1e-4 && !dying) pendingHit = true;
          lastHp = hp;
        }
        if (pendingHit) {
          hitAt = t;
          pendingHit = false;
        }
        const age = t - hitAt;
        // dt === 0 means frozen or reduced-motion: hold the neutral pose.
        if (dying || !(ctx.dt > 0) || age < 0 || age >= HIT_DURATION) {
          flinch.rotation.set(0, 0, 0);
          flinch.position.set(0, 0, 0);
          flinch.scale.set(1, 1, 1);
          return;
        }
        const k = 1 - age / HIT_DURATION;
        const kick = Math.sin((age / HIT_DURATION) * Math.PI) * k * hitScale;
        flinch.rotation.set(-0.2 * kick, 0, Math.sin(age * 70) * 0.05 * k * hitScale);
        flinch.position.set(0, 0, -0.05 * kick);
        const sq = 1 - 0.1 * kick;
        const wide = 1 + 0.06 * kick;
        flinch.scale.set(wide, sq, wide);
      },
    };
    return model;
  };
}

export const MODELS = {
  'classic-garlic': withLifecycle(buildGarlic),
  'classic-blover': withLifecycle(buildBlover),
  'classic-sunflower': withLifecycle(buildSunflower),
  'classic-twin-sunflower': withLifecycle(buildTwinSunflower),
  'classic-sun-shroom': withLifecycle(buildSunShroom),
  'classic-lily-pad': withLifecycle(buildLilyPad, { hitScale: 0.25 }),
  'classic-flower-pot': withLifecycle(buildFlowerPot, { hitScale: 0.25 }),
  'classic-plantern': withLifecycle(buildPlantern),
  'classic-torchwood': withLifecycle(buildTorchwood),
  'classic-coffee-bean': withLifecycle(buildCoffeeBean),
  'classic-grave-buster': withLifecycle(buildGraveBuster),
  'classic-magnet-shroom': withLifecycle(buildMagnetShroom),
  'classic-umbrella-leaf': withLifecycle(buildUmbrellaLeaf),
  'classic-marigold': withLifecycle(buildMarigold),
  'classic-gold-magnet': withLifecycle(buildGoldMagnet),
  'classic-imitater': withLifecycle(buildImitater),
};

registerCharacterModels(MODELS);

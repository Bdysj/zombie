import * as T from './three.js';
import {batchCharacter3D,registerRigidSurfaceMaterial,verifyCharacter3D} from './perf-batch.js';

export { T };

const MATERIAL_CACHE = new Map();

function colorHex(color, fallback = 0xffffff) {
  if (color == null) return fallback;
  if (typeof color === 'number') return color >>> 0;
  return new T.Color(color).getHex();
}

export function mat(color, opts = {}) {
  const c = colorHex(color, 0xffffff);
  const roughness = opts.roughness ?? 0.52;
  const metalness = opts.metalness ?? 0.08;
  const emissive = opts.emissive != null ? colorHex(opts.emissive, 0x000000) : 0x000000;
  const emissiveIntensity = opts.emissiveIntensity ?? (opts.emissive != null ? 1 : 0);
  const opacity = opts.opacity ?? 1;
  const transparent = opts.transparent ?? opacity < 1;
  const flatShading = Boolean(opts.flatShading);
  const side = opts.side ?? T.FrontSide;
  const depthWrite = opts.depthWrite ?? (!transparent || opacity >= 0.95);

  const key = opts.unique
    ? null
    : `std|${c}|${roughness}|${metalness}|${emissive}|${emissiveIntensity}|${transparent ? 1 : 0}|${opacity}|${flatShading ? 1 : 0}|${side}|${depthWrite ? 1 : 0}`;
  if (key && MATERIAL_CACHE.has(key)) return MATERIAL_CACHE.get(key);

  const material = new T.MeshStandardMaterial({
    color: c,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
    transparent,
    opacity,
    flatShading,
    side,
    depthWrite,
    forceSinglePass:transparent&&side===T.DoubleSide&&!depthWrite,
  });
  if (key) {
    material.userData.shared3D = true;
    registerRigidSurfaceMaterial(material);
    MATERIAL_CACHE.set(key, material);
  }
  return material;
}

export function glowMat(color, intensity = 1.2, opacity = 1) {
  const c = colorHex(color, 0xffffff);
  return mat(c, {
    roughness: 0.22,
    metalness: 0.04,
    emissive: c,
    emissiveIntensity: intensity,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity >= 0.95,
  });
}

export function glassMat(color, opacity = 0.48) {
  const c = colorHex(color, 0xa8ecff);
  return mat(c, {
    roughness: 0.12,
    metalness: 0.18,
    emissive: c,
    emissiveIntensity: 0.16,
    transparent: true,
    opacity,
    depthWrite: false,
    side: T.DoubleSide,
  });
}

export function metalMat(color, roughness = 0.3, metalness = 0.78) {
  return mat(color, { roughness, metalness });
}

export const geometries = Object.freeze({
  sphere: new T.SphereGeometry(1, 20, 16),
  lowSphere: new T.SphereGeometry(1, 12, 9),
  box: new T.BoxGeometry(1, 1, 1),
  cyl: new T.CylinderGeometry(1, 1, 1, 16),
  cone: new T.ConeGeometry(1, 1, 16),
  torus: new T.TorusGeometry(1, 0.28, 12, 24),
  ring: new T.RingGeometry(0.62, 1, 24),
  dome: new T.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
  capsule: new T.CapsuleGeometry(0.5, 1, 6, 12),
  octa: new T.OctahedronGeometry(1, 0),
  icosa: new T.IcosahedronGeometry(1, 0),
  disc: new T.CircleGeometry(1, 20),
});

for (const geo of Object.values(geometries)) {
  geo.userData.shared3D = true;
}

function applyVec3(target, value, fallback = 0) {
  if (value == null) {
    target.set(fallback, fallback, fallback);
  } else if (typeof value === 'number') {
    target.set(value, value, value);
  } else if (Array.isArray(value)) {
    target.set(value[0] ?? fallback, value[1] ?? fallback, value[2] ?? fallback);
  } else if (typeof value.x === 'number') {
    target.set(value.x, value.y ?? fallback, value.z ?? fallback);
  }
}

export function part(geo, material, pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0]) {
  const mesh = new T.Mesh(geo, material);
  applyVec3(mesh.position, pos, 0);
  applyVec3(mesh.scale, scale, 1);
  if (Array.isArray(rot)) {
    mesh.rotation.set(rot[0] ?? 0, rot[1] ?? 0, rot[2] ?? 0);
  } else if (rot && typeof rot.x === 'number') {
    mesh.rotation.set(rot.x, rot.y ?? 0, rot.z ?? 0);
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function group(pos = [0, 0, 0], rot = [0, 0, 0]) {
  const g = new T.Group();
  applyVec3(g.position, pos, 0);
  if (Array.isArray(rot)) {
    g.rotation.set(rot[0] ?? 0, rot[1] ?? 0, rot[2] ?? 0);
  } else if (rot && typeof rot.x === 'number') {
    g.rotation.set(rot.x, rot.y ?? 0, rot.z ?? 0);
  }
  return g;
}

export function buildEyes(
  parent,
  {
    y = 0.06,
    z = 0.22,
    spread = 0.1,
    size = 0.052,
    pupilColor = 0x111111,
    scleraColor = 0xffffff,
    angry = false,
    sleepy = false,
    glowColor = null,
  } = {},
) {
  const scleraMat = glowColor != null
    ? glowMat(glowColor, 1.35)
    : mat(scleraColor, { roughness: 0.2, metalness: 0.02 });
  const pupilMat = glowColor != null
    ? glowMat(pupilColor, 1.55)
    : mat(pupilColor, { roughness: 0.14, metalness: 0.05 });
  const shineMat = mat(0xffffff, { roughness: 0.1, emissive: 0xffffff, emissiveIntensity: 0.45 });
  const browMat = mat(0x23301e, { roughness: 0.62 });

  const makeEye = (side) => {
    const eyeGroup = group([side * spread, y, z]);
    const sy = sleepy ? size * 0.76 : size * 1.08;
    const sclera = part(geometries.lowSphere, scleraMat, [0, 0, 0], [size, sy, size * 0.72]);
    const pupil = part(
      geometries.lowSphere,
      pupilMat,
      [0, sleepy ? -size * 0.06 : 0, size * 0.52],
      [size * 0.54, size * 0.58, size * 0.34],
    );
    const shine = part(
      geometries.lowSphere,
      shineMat,
      [side * size * 0.16, size * 0.22, size * 0.77],
      [size * 0.19, size * 0.19, size * 0.12],
    );
    eyeGroup.add(sclera, pupil, shine);

    if (sleepy) {
      const lid = part(
        geometries.dome,
        mat(0x557548, { roughness: 0.58 }),
        [0, size * 0.05, size * 0.04],
        [size * 1.08, size * 0.85, size * 0.8],
        [0.18, 0, 0],
      );
      eyeGroup.add(lid);
    }
    if (parent) parent.add(eyeGroup);
    return eyeGroup;
  };

  // Looking at +Z face: -X is character's right side, +X is character's left side.
  const right = makeEye(-1);
  const left = makeEye(1);
  const brows = [];

  if (angry || sleepy) {
    for (const side of [-1, 1]) {
      const tilt = angry ? side * 0.36 : side * -0.14;
      const brow = part(
        geometries.box,
        browMat,
        [side * spread, y + size * (angry ? 0.82 : 0.74), z + size * 0.38],
        [size * 1.85, size * 0.36, size * 0.44],
        [0.12, 0, tilt],
      );
      if (parent) parent.add(brow);
      brows.push(brow);
    }
  }

  return { left, right, brows };
}

export function buildLeafRing(
  parent,
  {
    count = 5,
    radius = 0.26,
    length = 0.3,
    width = 0.15,
    y = 0.03,
    color = 0x4da83b,
    tilt = 0.18,
  } = {},
) {
  const leafMat = mat(color, { roughness: 0.48 });
  const ribColor = new T.Color(color).offsetHSL(0.01, 0.04, 0.1).getHex();
  const ribMat = mat(ribColor, { roughness: 0.44 });
  const leaves = [];
  const angleOffset = count === 4 ? Math.PI * 0.25 : 0;

  for (let i = 0; i < count; i += 1) {
    const angle = angleOffset + (i / Math.max(1, count)) * Math.PI * 2;
    const pivot = group([0, y, 0], [0, angle, 0]);
    const blade = part(
      geometries.lowSphere,
      leafMat,
      [0, 0.018, radius * 0.28 + length * 0.36],
      [width * 0.54, 0.026, length * 0.52],
      [-tilt, 0, 0],
    );
    const tip = part(
      geometries.cone,
      leafMat,
      [0, 0.014 - Math.sin(tilt) * length * 0.36, radius * 0.28 + length * 0.82],
      [width * 0.3, length * 0.34, 0.024],
      [Math.PI * 0.5 + tilt * 0.7, 0, 0],
    );
    const midrib = part(
      geometries.box,
      ribMat,
      [0, 0.03, radius * 0.25 + length * 0.32],
      [width * 0.13, 0.016, length * 0.58],
      [-tilt, 0, 0],
    );
    pivot.add(blade, tip, midrib);
    pivot.userData.baseAngle = angle;
    pivot.userData.baseTilt = -tilt;
    if (parent) parent.add(pivot);
    leaves.push(pivot);
  }
  return leaves;
}

const STEM_GEO_CACHE = new Map();
function getTaperedCyl(rTop, rBottom) {
  const ratio = Math.round((rTop / Math.max(0.001, rBottom)) * 100) / 100;
  let geo = STEM_GEO_CACHE.get(ratio);
  if (!geo) {
    geo = new T.CylinderGeometry(ratio, 1, 1, 14);
    geo.userData.shared3D = true;
    STEM_GEO_CACHE.set(ratio, geo);
  }
  return geo;
}

export function buildStem(
  parent,
  {
    height = 0.42,
    rBottom = 0.07,
    rTop = 0.055,
    color = 0x4ca638,
    lean = 0,
  } = {},
) {
  const stemMat = mat(color, { roughness: 0.48 });
  const collarColor = new T.Color(color).offsetHSL(0, 0.04, -0.06).getHex();
  const collarMat = mat(collarColor, { roughness: 0.52 });

  const stemGroup = group([0, 0, 0], [lean, 0, 0]);
  const geo = getTaperedCyl(rTop, rBottom);
  const stalk = part(geo, stemMat, [0, height * 0.5, 0], [rBottom, height, rBottom]);
  const collar = part(
    geometries.torus,
    collarMat,
    [0, height * 0.96, 0],
    [rTop * 1.12, rTop * 1.12, rTop * 0.9],
    [Math.PI * 0.5, 0, 0],
  );
  const top = group([0, height, 0]);
  stemGroup.add(stalk, collar, top);
  if (parent) parent.add(stemGroup);
  return { stemGroup, top };
}

export function buildZombieHumanoid({
  skinColor = 0x7fa37c,
  coatColor = 0x4b3f35,
  pantsColor = 0x2f3c4f,
  shirtColor = 0xd8d0c0,
  tieColor = 0xa83232,
  hairColor = null,
  scale = 1,
  bulk = 1,
  hunched = 0,
} = {}) {
  const skinMat = mat(skinColor, { roughness: 0.58 });
  const darkSkinColor = new T.Color(skinColor).offsetHSL(0, 0.03, -0.1).getHex();
  const darkSkinMat = mat(darkSkinColor, { roughness: 0.65 });
  const coatMat = mat(coatColor, { roughness: 0.68 });
  const pantsMat = mat(pantsColor, { roughness: 0.66 });
  const shirtMat = mat(shirtColor, { roughness: 0.62 });
  const shoeMat = mat(0x251d18, { roughness: 0.72 });
  const toothMat = mat(0xf2e7b6, { roughness: 0.35 });

  const root = group();
  if (scale !== 1) root.scale.setScalar(scale);

  const pelvis = group([0, 0.43, 0]);
  root.add(pelvis);

  const hipBlock = part(
    geometries.box,
    pantsMat,
    [0, 0, 0],
    [0.27 * bulk, 0.11, 0.17 * bulk],
  );
  pelvis.add(hipBlock);

  const makeLeg = (side) => {
    const leg = group([side * 0.095 * bulk, -0.02, 0]);
    const thigh = part(
      geometries.cyl,
      pantsMat,
      [0, -0.16, 0],
      [0.062 * bulk, 0.3, 0.062 * bulk],
    );
    const knee = part(
      geometries.lowSphere,
      darkSkinMat,
      [0, -0.24, 0.035 * bulk],
      [0.046 * bulk, 0.042, 0.036 * bulk],
    );
    const shin = part(
      geometries.cyl,
      pantsMat,
      [0, -0.3, 0],
      [0.054 * bulk, 0.18, 0.054 * bulk],
    );
    const shoe = part(
      geometries.box,
      shoeMat,
      [0, -0.38, 0.038],
      [0.115 * bulk, 0.075, 0.19],
    );
    const toe = part(
      geometries.lowSphere,
      shoeMat,
      [0, -0.388, 0.11],
      [0.058 * bulk, 0.042, 0.055],
    );
    leg.add(thigh, knee, shin, shoe, toe);
    pelvis.add(leg);
    return leg;
  };

  // +X is character's left side, -X is character's right side
  const leftLeg = makeLeg(1);
  const rightLeg = makeLeg(-1);

  const torsoTilt = 0.12 + hunched;
  const torso = group([0, 0.04, 0], [torsoTilt, 0, 0]);
  pelvis.add(torso);

  const chest = part(
    geometries.box,
    coatMat,
    [0, 0.21, 0],
    [0.32 * bulk, 0.38, 0.21 * bulk],
  );
  const shoulders = part(
    geometries.lowSphere,
    coatMat,
    [0, 0.36, 0],
    [0.21 * bulk, 0.085, 0.125 * bulk],
  );
  const shirtFront = part(
    geometries.box,
    shirtMat,
    [0, 0.24, 0.095 * bulk],
    [0.15 * bulk, 0.28, 0.035],
  );
  const coatTailL = part(
    geometries.box,
    coatMat,
    [0.1 * bulk, 0.01, -0.02],
    [0.12 * bulk, 0.11, 0.19 * bulk],
    [0.06, 0, 0.08],
  );
  const coatTailR = part(
    geometries.box,
    coatMat,
    [-0.1 * bulk, 0.01, -0.02],
    [0.12 * bulk, 0.11, 0.19 * bulk],
    [0.06, 0, -0.08],
  );
  torso.add(chest, shoulders, shirtFront, coatTailL, coatTailR);

  if (tieColor != null) {
    const tieMat = mat(tieColor, { roughness: 0.5 });
    const knot = part(geometries.box, tieMat, [0, 0.34, 0.12 * bulk], [0.048, 0.045, 0.032]);
    const blade = part(
      geometries.cone,
      tieMat,
      [0, 0.22, 0.126 * bulk],
      [0.038, 0.21, 0.018],
      [Math.PI, 0, 0.04],
    );
    torso.add(knot, blade);
  }

  const makeArm = (side) => {
    const arm = group([side * 0.205 * bulk, 0.34, 0.02], [-1.18, 0, side * 0.08]);
    const sleeve = part(
      geometries.cyl,
      coatMat,
      [0, -0.14, 0],
      [0.056 * bulk, 0.26, 0.056 * bulk],
    );
    const forearm = part(
      geometries.cyl,
      skinMat,
      [0, -0.28, 0],
      [0.044 * bulk, 0.14, 0.044 * bulk],
    );
    const hand = group([0, -0.36, 0]);
    const palm = part(
      geometries.lowSphere,
      skinMat,
      [0, -0.015, 0.012],
      [0.05 * bulk, 0.055, 0.04],
    );
    const fingers = part(
      geometries.box,
      darkSkinMat,
      [0, -0.052, 0.024],
      [0.064 * bulk, 0.045, 0.028],
      [0.32, 0, 0],
    );
    hand.add(palm, fingers);
    arm.add(sleeve, forearm, hand);
    torso.add(arm);
    return { arm, hand };
  };

  const leftArmRig = makeArm(1);
  const rightArmRig = makeArm(-1);

  const headTilt = -(0.08 + hunched * 0.55);
  const head = group([0, 0.42, 0.025], [headTilt, 0, 0]);
  torso.add(head);

  const neck = part(geometries.cyl, darkSkinMat, [0, 0.02, 0], [0.065, 0.07, 0.065]);
  const cranium = part(geometries.sphere, skinMat, [0, 0.165, 0.01], [0.168, 0.182, 0.165]);
  const browRidge = part(
    geometries.box,
    darkSkinMat,
    [0, 0.225, 0.145],
    [0.24, 0.042, 0.07],
    [0.12, 0, -0.04],
  );
  const earL = part(geometries.lowSphere, darkSkinMat, [0.168, 0.155, 0], [0.032, 0.052, 0.028]);
  const earR = part(geometries.lowSphere, darkSkinMat, [-0.168, 0.155, 0], [0.032, 0.052, 0.028]);
  head.add(neck, cranium, browRidge, earL, earR);

  // Expressive uneven PvZ zombie eyes
  const scleraYellow = mat(0xf6f2c4, { roughness: 0.2 });
  const pupilDark = mat(0x161816, { roughness: 0.12 });
  const bigEye = part(geometries.lowSphere, scleraYellow, [0.066, 0.178, 0.148], [0.054, 0.058, 0.038]);
  const bigPupil = part(geometries.lowSphere, pupilDark, [0.068, 0.178, 0.181], [0.022, 0.024, 0.015]);
  const smallEye = part(geometries.lowSphere, scleraYellow, [-0.066, 0.172, 0.148], [0.041, 0.043, 0.032]);
  const smallPupil = part(geometries.lowSphere, pupilDark, [-0.064, 0.174, 0.175], [0.019, 0.02, 0.014]);
  head.add(bigEye, bigPupil, smallEye, smallPupil);

  const jaw = group([0, 0.062, 0.05]);
  const chin = part(geometries.box, darkSkinMat, [0, -0.012, 0.065], [0.185, 0.068, 0.14]);
  const tooth1 = part(geometries.box, toothMat, [0.038, 0.032, 0.118], [0.028, 0.034, 0.018], [0, 0, 0.08]);
  const tooth2 = part(geometries.box, toothMat, [-0.044, 0.028, 0.116], [0.024, 0.028, 0.018], [0, 0, -0.06]);
  jaw.add(chin, tooth1, tooth2);
  head.add(jaw);

  const headTop = group([0, 0.315, 0.01]);
  head.add(headTop);

  if (hairColor != null) {
    const hairMat = mat(hairColor, { roughness: 0.72 });
    for (const [hx, hz, rz] of [[-0.04, 0.02, -0.35], [0.01, -0.01, 0.12], [0.055, 0.03, 0.42]]) {
      headTop.add(part(geometries.cone, hairMat, [hx, 0.045, hz], [0.016, 0.09, 0.016], [0.18, 0, rz]));
    }
  }

  const rig = {
    root,
    pelvis,
    torso,
    head,
    jaw,
    headTop,
    leftArm: leftArmRig.arm,
    rightArm: rightArmRig.arm,
    leftLeg,
    rightLeg,
    handLeft: leftArmRig.hand,
    handRight: rightArmRig.hand,
    baseScale: scale,
    hunched,
    bulk,
  };
  return rig;
}

export function animateHumanoid(rig, ctx = {}, opts = {}) {
  if (!rig?.root) return;
  if (!rig._base) {
    rig._base = {
      pelvisY: rig.pelvis?.position.y ?? 0.43,
      torsoX: rig.torso?.rotation.x ?? (0.12 + (rig.hunched ?? 0)),
      headX: rig.head?.rotation.x ?? -(0.08 + (rig.hunched ?? 0) * 0.55),
      armRaise: opts.armRaise ?? -1.18,
    };
  }
  const base = rig._base;
  const t = (ctx.visualTime ?? ctx.time ?? 0) + (opts.phase ?? 0);
  const action = ctx.action ?? 'idle';
  const frame = ctx.frame ?? ((t * 1.4) % 1);
  const attacking = Boolean(ctx.attacking || action === 'attack' || action === 'battle-attack' || action === 'rage-attack');
  const casting = Boolean(ctx.casting || action === 'cast' || action === 'skill');
  const moving = Boolean(ctx.moving || action === 'walk' || action === 'run' || action === 'rage-walk');
  const dying = Boolean(action === 'death' || ctx.dead);

  if (dying) {
    const p = T.MathUtils.clamp(ctx.frame ?? 0.85, 0, 1);
    const ease = p * p * (3 - 2 * p);
    rig.root.rotation.x = -ease * 1.38;
    rig.root.rotation.z = ease * 0.22;
    rig.root.position.y = -ease * 0.08;
    if (rig.leftArm) rig.leftArm.rotation.x = -1.18 * (1 - ease * 0.7);
    if (rig.rightArm) rig.rightArm.rotation.x = -1.18 * (1 - ease * 0.85);
    if (rig.jaw) rig.jaw.rotation.x = 0.28 * ease;
    return;
  }

  rig.root.rotation.x = 0;
  rig.root.rotation.z = 0;
  rig.root.position.y = 0;

  const walkFreq = (opts.walkSpeed ?? 5.4) * (action === 'rage-walk' ? 1.55 : 1);
  const cycle = moving ? t * walkFreq : t * 2.1;
  const stride = moving ? (opts.stride ?? 0.52) : 0;
  const limp = opts.limp ?? 0.055;
  const armRaise = opts.armRaise ?? base.armRaise;

  if (rig.pelvis) {
    const bob = moving
      ? Math.abs(Math.sin(cycle)) * (opts.bounce ?? 0.042)
      : Math.sin(cycle) * 0.014;
    rig.pelvis.position.y = base.pelvisY + bob;
    rig.pelvis.rotation.z = moving ? Math.sin(cycle) * limp : Math.sin(cycle * 0.7) * 0.025;
    rig.pelvis.rotation.y = moving ? Math.sin(cycle) * 0.08 : 0;
  }

  if (rig.leftLeg && rig.rightLeg) {
    // Limping asymmetrical zombie shamble
    rig.leftLeg.rotation.x = moving ? Math.sin(cycle) * stride : 0;
    rig.rightLeg.rotation.x = moving ? -Math.sin(cycle + 0.18) * (stride * 0.86) : 0.04;
  }

  if (attacking || casting) {
    const swing = Math.sin(frame * Math.PI * 2);
    const lunge = Math.sin(frame * Math.PI);
    if (rig.torso) {
      rig.torso.rotation.x = base.torsoX + lunge * 0.22;
      rig.torso.rotation.y = opts.melee ? swing * 0.24 : Math.sin(t * 7) * 0.08;
    }
    if (rig.leftArm) {
      rig.leftArm.rotation.x = opts.melee
        ? armRaise * 0.55 - lunge * 0.45
        : armRaise - Math.sin(frame * Math.PI * 2) * 0.42;
      rig.leftArm.rotation.z = 0.1 + lunge * 0.12;
    }
    if (rig.rightArm) {
      rig.rightArm.rotation.x = opts.melee
        ? -2.15 + frame * 1.65
        : armRaise + Math.sin(frame * Math.PI * 2) * 0.46;
      rig.rightArm.rotation.z = -0.1 - lunge * 0.12;
    }
    if (rig.head) {
      rig.head.rotation.x = base.headX + lunge * 0.18;
      rig.head.rotation.z = Math.sin(t * 9) * 0.07;
    }
    if (rig.jaw) {
      rig.jaw.rotation.x = 0.14 + Math.abs(Math.sin(frame * Math.PI * 2)) * (opts.jawBite ?? 0.34);
    }
  } else {
    if (rig.torso) {
      rig.torso.rotation.x = base.torsoX + Math.sin(cycle) * (moving ? 0.06 : 0.03);
      rig.torso.rotation.y = Math.sin(cycle * 0.8) * 0.05;
      rig.torso.rotation.z = Math.cos(cycle) * (moving ? 0.06 : 0.025);
    }
    if (rig.leftArm) {
      rig.leftArm.rotation.x = armRaise + Math.sin(cycle + 0.5) * (moving ? 0.16 : 0.06);
      rig.leftArm.rotation.z = 0.08 + Math.sin(cycle * 0.7) * 0.04;
    }
    if (rig.rightArm) {
      rig.rightArm.rotation.x = armRaise - Math.sin(cycle + 0.2) * (moving ? 0.18 : 0.06);
      rig.rightArm.rotation.z = -0.08 - Math.cos(cycle * 0.7) * 0.04;
    }
    if (rig.head) {
      rig.head.rotation.x = base.headX + Math.sin(cycle * 1.1) * 0.05;
      rig.head.rotation.z = 0.06 + Math.sin(cycle * 0.65) * 0.06;
      rig.head.rotation.y = Math.sin(cycle * 0.5) * 0.07;
    }
    if (rig.jaw) {
      rig.jaw.rotation.x = 0.06 + Math.max(0, Math.sin(t * 2.8)) * 0.11;
    }
  }
}

export function applyCommonPlantMotion(rig, ctx = {}, opts = {}) {
  const root = rig?.isObject3D ? rig : rig?.root;
  if (!root) return;
  if (!root.userData._plantBase) {
    root.userData._plantBase = {
      y: root.position.y,
      sx: root.scale.x,
      sy: root.scale.y,
      sz: root.scale.z,
    };
  }
  const base = root.userData._plantBase;
  const t = (ctx.visualTime ?? ctx.time ?? 0) + (opts.phase ?? 0);
  const action = ctx.action ?? 'idle';
  const frame = ctx.frame ?? ((t * 1.8) % 1);
  const attacking = Boolean(ctx.attacking || action === 'attack' || action === 'battle-attack');
  const casting = Boolean(ctx.casting || action === 'cast' || action === 'skill');
  const hiding = Boolean(ctx.hiding || action === 'hide');
  const dying = Boolean(action === 'death' || ctx.dead);

  const breatheAmp = opts.breathe ?? 0.038;
  const swayAmp = opts.sway ?? 0.055;
  const speed = opts.speed ?? 2.6;

  if (dying) {
    const p = T.MathUtils.clamp(ctx.frame ?? 0.85, 0, 1);
    const sy = 1 - p * 0.45;
    const sxz = 1 + p * 0.18;
    root.scale.set(base.sx * sxz, base.sy * Math.max(0.25, sy), base.sz * sxz);
    root.rotation.z = p * 0.42;
    root.rotation.x = p * 0.35;
    root.position.y = base.y - p * 0.04;
    return;
  }

  if (hiding) {
    const duck = opts.hideScale ?? 0.46;
    const widen = 1 + (1 - duck) * 0.32;
    const shiver = Math.sin(t * 18) * 0.025;
    root.scale.set(base.sx * widen, base.sy * duck, base.sz * widen);
    root.rotation.set(0.14, 0, shiver);
    root.position.y = base.y;
    return;
  }

  let squashY = 1 + Math.sin(t * speed) * breatheAmp;
  let pitchX = Math.cos(t * speed * 0.8) * (swayAmp * 0.45);
  let rollZ = Math.sin(t * speed * 0.7) * swayAmp;

  if (attacking || casting) {
    // Windup (<0.38) leans back & compresses; release (>=0.38) lunges forward & stretches
    const f = T.MathUtils.clamp(frame, 0, 1);
    const pulse = f < 0.36
      ? -Math.sin((f / 0.36) * Math.PI * 0.5)
      : Math.sin(((f - 0.36) / 0.64) * Math.PI);
    const power = casting ? 1.35 : 1;
    squashY += pulse * 0.09 * power;
    pitchX += pulse * (opts.attackPitch ?? 0.18) * power;
  }

  const invXZ = 1 / Math.sqrt(Math.max(0.5, squashY));
  root.scale.set(base.sx * invXZ, base.sy * squashY, base.sz * invXZ);
  root.rotation.x = pitchX;
  root.rotation.z = rollZ;
  root.position.y = base.y;

  const leaves = rig?.leaves;
  if (Array.isArray(leaves)) {
    for (let i = 0; i < leaves.length; i += 1) {
      const leaf = leaves[i];
      if (!leaf?.isObject3D) continue;
      const baseTilt = leaf.userData?.baseTilt ?? -0.18;
      leaf.rotation.x = baseTilt + Math.sin(t * speed + i * 1.25) * 0.055;
    }
  }
}

const CHARACTER_REGISTRY = new Map();

/**
 * 3D character registry contract (used by game/models3d-*.js roster files).
 *
 *   registerCharacterModels({ [id]: (entity) => model })   // or registerModel(id, factory)
 *
 * id: PLANTS key (entity.kind) or ZOMBIES key (entity.type).
 * model: {
 *   root: THREE.Object3D,  // feet at y=0, facing +Z (actors.js yaws toward the enemy)
 *   height: number,        // visual height in world units (bars/labels sit above it)
 *   anchors: {             // Object3D children inside the animated hierarchy
 *     muzzle?, mouth, hand?, head, center,
 *   },
 *   update(ctx),           // ctx: {time, visualTime, dt, action, frame, star, hpRatio,
 *                          //       shieldRatio, entity, moving, attacking, casting, hiding, dead}
 *   setArmorVisible?(bool),
 * }
 * Launch-anchor lookup order (resolveAnchor): muzzle → mouth → head → center.
 */
export const ANCHOR_NAMES = Object.freeze(['muzzle', 'mouth', 'hand', 'head', 'center']);
const ANCHOR_FALLBACKS = Object.freeze({
  muzzle: ['muzzle', 'mouth', 'hand', 'head', 'center'],
  mouth: ['mouth', 'muzzle', 'head', 'center'],
  hand: ['hand', 'muzzle', 'mouth', 'center'],
  head: ['head', 'mouth', 'center'],
  center: ['center', 'head', 'mouth'],
});

export function resolveAnchor(model, name = 'muzzle') {
  const anchors = model?.anchors;
  if (!anchors) return null;
  for (const key of ANCHOR_FALLBACKS[name] ?? [name, 'mouth', 'head', 'center']) {
    const obj = anchors[key];
    if (obj?.isObject3D) return obj;
  }
  return null;
}

export function registerCharacterModels(map) {
  if (!map || typeof map !== 'object') return CHARACTER_REGISTRY;
  for (const [id, builder] of Object.entries(map)) {
    if (typeof builder === 'function') {
      CHARACTER_REGISTRY.set(id, builder);
    }
  }
  return CHARACTER_REGISTRY;
}

export function registerModel(id, factory) {
  if (typeof factory === 'function' && id) CHARACTER_REGISTRY.set(String(id), factory);
  return CHARACTER_REGISTRY;
}

export function hasCharacter3D(id) {
  return CHARACTER_REGISTRY.has(id);
}

export function listRegistered3DIds() {
  return [...CHARACTER_REGISTRY.keys()];
}

const VALIDATE_ACTIONS = ['idle', 'walk', 'attack', 'cast', 'hide', 'death'];

/** Node/browser self-check for a registered model. Returns an array of problem strings. */
export function validateCharacter3D(id) {
  const problems = [];
  if (!CHARACTER_REGISTRY.has(id)) return [`${id}: not registered`];
  let model;
  try {
    model = createCharacter3D(id, { kind: id, type: id, star: 1, team: 'plants', direction: 1 });
  } catch (err) {
    return [`${id}: factory threw ${err?.message ?? err}`];
  }
  if (model.isFallback) problems.push(`${id}: fallback model`);
  let meshes = 0;
  model.root.traverse((o) => {
    if (o.isSprite) problems.push(`${id}: contains Sprite`);
    if (o.isMesh) {
      meshes += 1;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.some((m) => m?.map?.image)) problems.push(`${id}: textured mesh ${o.name || o.uuid}`);
    }
  });
  if (meshes < 6) problems.push(`${id}: only ${meshes} meshes (expected multi-part model)`);
  if (!(model.height > 0.12 && model.height < 4)) problems.push(`${id}: odd height ${model.height}`);
  for (const name of ['mouth', 'head', 'center']) {
    let attached = false;
    let p = model.anchors[name];
    while (p) { if (p === model.root) { attached = true; break; } p = p.parent; }
    if (!attached) problems.push(`${id}: anchor ${name} not under root`);
  }
  for (const [i, action] of VALIDATE_ACTIONS.entries()) {
    for (const star of [1, 5]) {
      try {
        model.update({
          time: i + 0.3, visualTime: i + 0.3, dt: 0.016, action, frame: 0.5, star,
          hpRatio: 0.5, shieldRatio: 0.5, entity: { kind: id, type: id, star },
          moving: action === 'walk', attacking: action === 'attack', casting: action === 'cast',
          hiding: action === 'hide', dead: action === 'death',
        });
      } catch (err) {
        problems.push(`${id}: update(${action},★${star}) threw ${err?.message ?? err}`);
      }
    }
  }
  model.root.updateMatrixWorld(true);
  const v = new T.Vector3();
  for (const name of ANCHOR_NAMES) {
    const a = model.anchors[name];
    if (!a) continue;
    a.getWorldPosition(v);
    if (![v.x, v.y, v.z].every(Number.isFinite)) problems.push(`${id}: anchor ${name} NaN`);
    else if (v.y < -0.3 || v.y > model.height * 2.2 + 0.5) problems.push(`${id}: anchor ${name} y=${v.y.toFixed(2)} off-model`);
  }
  try { model.setArmorVisible?.(false); model.setArmorVisible?.(true); } catch (err) {
    problems.push(`${id}: setArmorVisible threw ${err?.message ?? err}`);
  }
  return problems;
}

function hashColor(id = '') {
  let h = 2166136261;
  const s = String(id);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hue = ((h >>> 0) % 360) / 360;
  return new T.Color().setHSL(hue, 0.62, 0.52).getHex();
}

function buildFallbackTotem(id) {
  const root = group();
  const bodyColor = hashColor(id);
  const leaves = buildLeafRing(root, { count: 4, radius: 0.22, length: 0.24, color: 0x4ca638 });
  const { top } = buildStem(root, { height: 0.36, color: 0x4ca638 });
  const head = part(geometries.sphere, mat(bodyColor), [0, 0.2, 0], [0.22, 0.21, 0.22]);
  const snout = part(geometries.cyl, mat(bodyColor), [0, 0.18, 0.23], [0.075, 0.16, 0.075], [Math.PI * 0.5, 0, 0]);
  top.add(head, snout);
  buildEyes(top, { y: 0.23, z: 0.18, spread: 0.085, size: 0.045 });
  const mouth = group([0, 0.54, 0.32]);
  const headAnchor = group([0, 0.8, 0]);
  const center = group([0, 0.45, 0]);
  root.add(mouth, headAnchor, center);
  return {
    root,
    height: 0.92,
    isFallback: true,
    anchors: { mouth, head: headAnchor, center },
    update(ctx) {
      applyCommonPlantMotion({ root, leaves }, ctx);
    },
  };
}

function ensureAnchorObject(root, candidate, fallbackPos) {
  if (candidate?.isObject3D) return candidate;
  const anchor = group(Array.isArray(candidate) ? candidate : fallbackPos);
  root.add(anchor);
  return anchor;
}

export function createCharacter3D(id, entity = {}) {
  const builder = CHARACTER_REGISTRY.get(id);
  const raw = builder ? builder(entity) : buildFallbackTotem(id, entity);
  const root = raw?.root?.isObject3D ? raw.root : group();
  root.userData.isCharacter3D = true;
  const height = typeof raw?.height === 'number' && Number.isFinite(raw.height) ? raw.height : 1.0;
  const rawAnchors = raw?.anchors ?? {};
  const anchors = {
    mouth: ensureAnchorObject(root, rawAnchors.mouth, [0, height * 0.62, 0.26]),
    head: ensureAnchorObject(root, rawAnchors.head, [0, height * 0.88, 0]),
    center: ensureAnchorObject(root, rawAnchors.center, [0, height * 0.5, 0]),
  };
  // Pass through every extra Object3D anchor (muzzle, hand, handLeft, pole, ...).
  for (const [name, obj] of Object.entries(rawAnchors)) {
    if (!(name in anchors) && obj?.isObject3D) anchors[name] = obj;
  }
  for (const [name, obj] of Object.entries(anchors)) obj.userData.anchor3D ??= name;

  const rawUpdate = typeof raw?.update === 'function' ? raw.update.bind(raw) : () => {};
  const model = {
    ...raw,
    id,
    isFallback: Boolean(raw?.isFallback || !builder),
    root,
    height,
    anchors,
    setArmorVisible: typeof raw?.setArmorVisible === 'function' ? raw.setArmorVisible.bind(raw) : undefined,
    update: rawUpdate,
  };
  // Merge articulated parts per material, with fallback when a part changes geometry or material.
  if (batchCharacter3D(model)) {
    model.update = (ctx) => {
      rawUpdate(ctx);
      verifyCharacter3D(model);
    };
  }
  return model;
}

const PORTRAIT_CACHE = new Map();
let portraitStage = null;

function ensurePortraitStage() {
  if (portraitStage !== null) return portraitStage;
  if (typeof document === 'undefined') {
    portraitStage = false;
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 160;
    const renderer = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(160, 160, false);
    renderer.setPixelRatio(1);
    if ('outputColorSpace' in renderer && T.SRGBColorSpace) {
      renderer.outputColorSpace = T.SRGBColorSpace;
    }

    const scene = new T.Scene();
    const hemi = new T.HemisphereLight(0xf6fff2, 0x26382b, 1.15);
    const key = new T.DirectionalLight(0xfff6e3, 1.75);
    key.position.set(2.4, 3.6, 3.2);
    const rim = new T.DirectionalLight(0x7be0ff, 0.95);
    rim.position.set(-2.6, 2.0, -2.2);
    const fill = new T.DirectionalLight(0xd9ffd0, 0.55);
    fill.position.set(-1.5, 0.8, 2.5);
    scene.add(hemi, key, rim, fill);

    const camera = new T.PerspectiveCamera(30, 1, 0.05, 50);
    const mount = new T.Group();
    scene.add(mount);

    portraitStage = { canvas, renderer, scene, camera, mount };
    return portraitStage;
  } catch {
    portraitStage = false;
    return false;
  }
}

export function getPortrait3D(id) {
  if (!id || typeof document === 'undefined') return '';
  const registered = hasCharacter3D(id);
  if (registered && PORTRAIT_CACHE.has(id)) return PORTRAIT_CACHE.get(id);

  const stage = ensurePortraitStage();
  if (!stage) return '';

  try {
    const model = createCharacter3D(id, { kind: id, type: id, star: 1 });
    model.update?.({
      time: 0.35,
      visualTime: 0.35,
      dt: 0.016,
      action: 'idle',
      frame: 0.25,
      star: 1,
      hpRatio: 1,
      shieldRatio: 1,
      entity: { kind: id, type: id, star: 1 },
    });
    model.root.rotation.set(0, -0.46, 0);
    stage.mount.add(model.root);
    stage.scene.updateMatrixWorld(true);

    const box = new T.Box3().setFromObject(model.root);
    const size = new T.Vector3();
    const center = new T.Vector3();
    if (box.isEmpty()) {
      center.set(0, 0.5, 0);
      size.set(0.8, 1.0, 0.8);
    } else {
      box.getSize(size);
      box.getCenter(center);
    }

    const maxDim = Math.max(0.32, size.x, size.y, size.z * 0.85);
    const halfFov = T.MathUtils.degToRad(stage.camera.fov * 0.5);
    const dist = (maxDim * 0.6) / Math.tan(halfFov);
    stage.camera.position.set(center.x + dist * 0.24, center.y + maxDim * 0.16, center.z + dist * 1.04);
    stage.camera.lookAt(center.x, center.y + size.y * 0.02, center.z);
    stage.camera.updateProjectionMatrix();

    stage.renderer.clear();
    stage.renderer.render(stage.scene, stage.camera);
    const url = stage.canvas.toDataURL('image/png');
    stage.mount.remove(model.root);

    if (registered && url) PORTRAIT_CACHE.set(id, url);
    return url;
  } catch {
    stage.mount.clear();
    return '';
  }
}

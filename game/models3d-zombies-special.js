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
  buildZombieHumanoid,
  animateHumanoid,
  registerCharacterModels,
} from './models3d-shared.js';

const TAU = Math.PI * 2;
const HALF_PI = Math.PI * 0.5;

// Reused scratch result: update() calls are synchronous and never nested, so one
// shared object avoids a per-frame allocation for every special zombie.
const CTX_SCRATCH = {
  time: 0, action: 'idle', frame: 0, entity: null, star: 1,
  dying: false, hiding: false, attacking: false, casting: false, moving: false,
};

// setArmorVisible(false) only means "armor broke" when the unit actually owns a
// shield pool; duel/autochess units with initialShield 0 would otherwise lose
// their balloon / dolphin / pickaxe / pogo / ladder props permanently.
function hasShieldPool(entity) {
  if (!entity) return false;
  return (entity.initialShield ?? entity.maxShield ?? 0) > 0;
}

function armorLost(flagVisible, entity) {
  return flagVisible === false && hasShieldPool(entity);
}

function parseCtx(ctx = {}, fallbackEntity = null) {
  const time = Number.isFinite(ctx.visualTime)
    ? ctx.visualTime
    : Number.isFinite(ctx.time)
      ? ctx.time
      : 0;
  const action = ctx.action || 'idle';
  const frame = Number.isFinite(ctx.frame) ? ctx.frame : (time * 1.4) % 1;
  const entity = ctx.entity || fallbackEntity || null;
  const star = ctx.star ?? entity?.star ?? 1;
  const dying = Boolean(action === 'death' || ctx.dead);
  const hiding = Boolean(ctx.hiding || action === 'hide');
  const attacking = Boolean(
    ctx.attacking ||
      action === 'attack' ||
      action === 'bite' ||
      action === 'battle-attack' ||
      action === 'rage-attack',
  );
  const casting = Boolean(
    ctx.casting ||
      action === 'cast' ||
      action === 'skill' ||
      action === 'summon' ||
      action === 'show-dance' ||
      action === 'mount-lift',
  );
  const moving = Boolean(
    ctx.moving ||
      action === 'walk' ||
      action === 'run' ||
      action === 'moonwalk' ||
      action === 'mount-walk' ||
      action === 'mount-swim' ||
      action === 'mount-land',
  );
  const out = CTX_SCRATCH;
  out.time = time;
  out.action = action;
  out.frame = frame;
  out.entity = entity;
  out.star = star;
  out.dying = dying;
  out.hiding = hiding;
  out.attacking = attacking;
  out.casting = casting;
  out.moving = moving;
  return out;
}

/*
 * Common hooks applied to every special-zombie model:
 *  - inserts a `flinch` group between root and content so hit reactions never
 *    fight with actors.js (which only drives modelWrap) or with builder poses;
 *  - hit hook: triggered when hpRatio drops, ctx.action === 'hit', ctx.hit, or
 *    model.onHit(); short recoil + shake, no allocations;
 *  - guarantees `hand` / `muzzle` anchors (fall back to mouth) for skill VFX.
 */
const HIT_DURATION = 0.26;

function withCommonHooks(build) {
  return (entity) => {
    const model = build(entity);
    const root = model.root;
    const flinch = group();
    flinch.name = 'flinch';
    while (root.children.length) flinch.add(root.children[0]);
    root.add(flinch);
    root.name = root.name || 'special-zombie';

    const anchors = model.anchors;
    if (!anchors.hand) anchors.hand = anchors.mouth;
    if (!anchors.muzzle) anchors.muzzle = anchors.mouth;

    const heavy = (model.height ?? 1.3) > 1.9;
    let lastHp = null;
    let lastTime = 0;
    let hitAt = -1e9;
    const baseUpdate = model.update;

    model.onHit = () => {
      hitAt = lastTime;
    };
    model.update = (ctx = {}) => {
      baseUpdate(ctx);
      const t = Number.isFinite(ctx.visualTime) ? ctx.visualTime : Number.isFinite(ctx.time) ? ctx.time : 0;
      lastTime = t;
      const dead = ctx.action === 'death' || ctx.dead;
      const hp = Number.isFinite(ctx.hpRatio) ? ctx.hpRatio : null;
      if (!dead && (ctx.hit || ctx.action === 'hit' || (hp !== null && lastHp !== null && hp < lastHp - 0.002))) {
        hitAt = t;
      }
      if (hp !== null) lastHp = hp;
      const age = t - hitAt;
      if (dead || age < 0 || age > HIT_DURATION) {
        flinch.rotation.x = 0;
        flinch.rotation.z = 0;
        flinch.position.z = 0;
        return;
      }
      const k = 1 - age / HIT_DURATION;
      const amp = heavy ? 0.45 : 1;
      flinch.rotation.x = -0.16 * k * k * amp;
      flinch.rotation.z = Math.sin(age * 70) * 0.04 * k * amp;
      flinch.position.z = -0.05 * k * amp;
    };
    return model;
  };
}

function makeAnchors(root, { mouthParent, mouthPos, headParent, headPos, centerParent, centerPos }) {
  const mouth = group(mouthPos);
  (mouthParent || root).add(mouth);
  const head = group(headPos);
  (headParent || root).add(head);
  const center = group(centerPos);
  (centerParent || root).add(center);
  return { mouth, head, center };
}

function anchorAt(parent, pos) {
  const a = group(pos);
  parent.add(a);
  return a;
}

function addAfro(headTop, radius = 0.29, color = 0x221720) {
  const afroGroup = group([0, 0.04, -0.02]);
  const mainMat = mat(color, { roughness: 0.86 });
  const sheenMat = mat(new T.Color(color).offsetHSL(0, 0.05, 0.06).getHex(), { roughness: 0.78 });
  afroGroup.add(part(geometries.sphere, mainMat, [0, 0.05, 0], [radius * 1.08, radius * 0.96, radius * 1.04]));
  const puffs = [
    [0, 0.21, 0.04, 0.44],
    [0.19, 0.12, 0.08, 0.42],
    [-0.19, 0.12, 0.08, 0.42],
    [0.22, 0.02, -0.06, 0.45],
    [-0.22, 0.02, -0.06, 0.45],
    [0, 0.12, -0.19, 0.46],
    [0.14, 0.17, -0.13, 0.4],
    [-0.14, 0.17, -0.13, 0.4],
    [0.13, -0.04, -0.16, 0.38],
    [-0.13, -0.04, -0.16, 0.38],
  ];
  for (let i = 0; i < puffs.length; i += 1) {
    const [px, py, pz, s] = puffs[i];
    const r = radius * s;
    afroGroup.add(
      part(
        geometries.lowSphere,
        i % 2 === 0 ? mainMat : sheenMat,
        [px * (radius / 0.29), py * (radius / 0.29), pz * (radius / 0.29)],
        [r, r * 0.94, r],
      ),
    );
  }
  headTop.add(afroGroup);
  return afroGroup;
}

function addDiscoGlasses(head, frameColor = 0xffcc33, lensColor = 0x24113d) {
  const glasses = group([0, 0.18, 0.162]);
  const frameM = metalMat(frameColor, 0.22, 0.88);
  const lensM = mat(lensColor, { roughness: 0.08, metalness: 0.38, emissive: lensColor, emissiveIntensity: 0.22 });
  glasses.add(part(geometries.box, frameM, [0, 0.008, 0.01], [0.07, 0.018, 0.02]));
  for (const side of [-1, 1]) {
    glasses.add(
      part(geometries.torus, frameM, [side * 0.072, 0, 0.006], [0.052, 0.042, 0.036]),
      part(geometries.lowSphere, lensM, [side * 0.072, 0, 0.008], [0.048, 0.038, 0.016]),
      part(geometries.box, frameM, [side * 0.145, 0.006, -0.06], [0.014, 0.016, 0.13]),
    );
  }
  head.add(glasses);
  return glasses;
}

function addMustache(head, color = 0x241818, scale = 1) {
  const stache = group([0, 0.098, 0.168]);
  const m = mat(color, { roughness: 0.75 });
  stache.add(part(geometries.box, m, [0, 0, 0], [0.09 * scale, 0.032 * scale, 0.032 * scale]));
  for (const side of [-1, 1]) {
    stache.add(
      part(
        geometries.cone,
        m,
        [side * 0.078 * scale, -0.006 * scale, -0.004],
        [0.022 * scale, 0.085 * scale, 0.024 * scale],
        [0, 0, side * -1.25],
      ),
      part(
        geometries.lowSphere,
        m,
        [side * 0.116 * scale, 0.008 * scale, 0.002],
        [0.016 * scale, 0.016 * scale, 0.014 * scale],
      ),
    );
  }
  head.add(stache);
  return stache;
}

function buildRubberWheel(radius = 0.165, width = 0.095, rimColor = 0xd6e0ea) {
  const wheel = group();
  const tireMat = mat(0x1f2328, { roughness: 0.78, metalness: 0.08 });
  const rimM = metalMat(rimColor, 0.24, 0.85);
  const darkRim = metalMat(0x4a5562, 0.35, 0.72);
  wheel.add(
    part(geometries.cyl, tireMat, [0, 0, 0], [radius, width, radius], [0, 0, HALF_PI]),
    part(geometries.torus, tireMat, [0, 0, 0], [radius * 0.86, radius * 0.86, width * 1.15], [0, HALF_PI, 0]),
    part(geometries.cyl, rimM, [0, 0, 0], [radius * 0.58, width * 1.06, radius * 0.58], [0, 0, HALF_PI]),
    part(geometries.box, darkRim, [0, 0, 0], [width * 1.12, radius * 0.92, radius * 0.18]),
    part(geometries.box, darkRim, [0, 0, 0], [width * 1.12, radius * 0.18, radius * 0.92]),
  );
  return wheel;
}

/* ============================================================================
 * 1. classic-bucket-ducky (铁桶救生圈僵尸)
 * ========================================================================== */
function buildBucketDucky(initEntity) {
  const root = group();
  const rig = buildZombieHumanoid({
    skinColor: 0x7ba477,
    coatColor: 0x4b4035,
    pantsColor: 0x284763,
    shirtColor: 0xe2dac7,
    tieColor: 0xc83232,
  });
  root.add(rig.root);

  // Yellow 3D rubber-ducky swim ring around waist
  const duckyRing = group([0, 0.02, 0.02]);
  const yellowRubber = mat(0xffd426, { roughness: 0.22, metalness: 0.06 });
  const orangeBill = mat(0xff7b1c, { roughness: 0.28, metalness: 0.05 });
  const redStripe = mat(0xe03a2e, { roughness: 0.34 });
  const eyeBlack = mat(0x141619, { roughness: 0.12 });
  const eyeGlint = mat(0xffffff, { roughness: 0.08, emissive: 0xffffff, emissiveIntensity: 0.4 });

  duckyRing.add(
    part(geometries.torus, yellowRubber, [0, 0, 0], [0.27, 0.27, 0.34], [HALF_PI, 0, 0]),
    part(geometries.torus, redStripe, [0.26, 0, 0], [0.082, 0.082, 0.06], [0, 0, 0]),
    part(geometries.torus, redStripe, [-0.26, 0, 0], [0.082, 0.082, 0.06], [0, 0, 0]),
  );

  // Ducky head at front (+Z) & tail feathers at rear (-Z)
  const duckHead = group([0, 0.09, 0.28]);
  duckHead.add(
    part(geometries.cyl, yellowRubber, [0, -0.02, -0.01], [0.068, 0.1, 0.068], [-0.2, 0, 0]),
    part(geometries.sphere, yellowRubber, [0, 0.065, 0.02], [0.105, 0.098, 0.11]),
    part(geometries.cone, yellowRubber, [0, 0.165, -0.01], [0.026, 0.055, 0.03], [-0.35, 0, 0]),
    part(geometries.box, orangeBill, [0, 0.042, 0.12], [0.092, 0.032, 0.075], [0.08, 0, 0]),
    part(geometries.lowSphere, orangeBill, [0, 0.042, 0.152], [0.048, 0.02, 0.035]),
  );
  for (const side of [-1, 1]) {
    duckHead.add(
      part(geometries.lowSphere, eyeBlack, [side * 0.068, 0.082, 0.088], [0.018, 0.02, 0.016]),
      part(geometries.lowSphere, eyeGlint, [side * 0.072, 0.09, 0.1], [0.007, 0.007, 0.006]),
    );
  }
  const duckTail = part(
    geometries.cone,
    yellowRubber,
    [0, 0.08, -0.29],
    [0.068, 0.13, 0.052],
    [-0.78, 0, 0],
  );
  duckyRing.add(duckHead, duckTail);
  rig.pelvis.add(duckyRing);

  // Detachable metalMat tin bucket helmet
  const bucketGroup = group([0, -0.055, 0.01], [-0.14, 0, 0.08]);
  const steelBucket = metalMat(0xa7b4c0, 0.27, 0.84);
  const darkSteel = metalMat(0x6e7a86, 0.34, 0.8);
  const paintSplash = mat(0xc42b2b, { roughness: 0.42 });

  bucketGroup.add(
    part(geometries.cyl, steelBucket, [0, 0.13, 0], [0.188, 0.27, 0.188]),
    part(geometries.cyl, darkSteel, [0, 0.268, 0], [0.176, 0.018, 0.176]),
    part(geometries.torus, darkSteel, [0, 0.002, 0], [0.194, 0.194, 0.075], [HALF_PI, 0, 0]),
    part(geometries.torus, darkSteel, [0, 0.11, 0], [0.191, 0.191, 0.05], [HALF_PI, 0, 0]),
    part(geometries.torus, darkSteel, [0, 0.21, 0], [0.189, 0.189, 0.05], [HALF_PI, 0, 0]),
    part(geometries.box, paintSplash, [0.09, 0.14, 0.168], [0.062, 0.13, 0.018], [0, 0.42, -0.1]),
    part(geometries.lowSphere, paintSplash, [0.082, 0.058, 0.174], [0.022, 0.032, 0.012]),
  );
  for (const side of [-1, 1]) {
    bucketGroup.add(part(geometries.box, darkSteel, [side * 0.196, 0.06, 0], [0.026, 0.048, 0.042]));
  }
  const wireBail = part(
    geometries.torus,
    darkSteel,
    [0, 0.05, 0.05],
    [0.205, 0.17, 0.038],
    [1.08, 0, 0],
  );
  bucketGroup.add(wireBail);
  rig.headTop.add(bucketGroup);

  let armorFlag = !(hasShieldPool(initEntity) && (initEntity.shield ?? 1) <= 0);
  bucketGroup.visible = armorFlag;

  const anchors = makeAnchors(root, {
    mouthParent: rig.head,
    mouthPos: [0, 0.09, 0.18],
    headParent: rig.headTop,
    headPos: [0, 0.22, 0],
    centerParent: rig.torso,
    centerPos: [0, 0.2, 0],
  });
  anchors.hand = anchorAt(rig.handRight, [0, -0.06, 0.03]);

  return {
    root,
    height: 1.38,
    anchors,
    setArmorVisible(visible) {
      armorFlag = Boolean(visible);
    },
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      bucketGroup.visible = !armorLost(armorFlag, c.entity);
      animateHumanoid(rig, ctx, { bounce: 0.055, walkSpeed: 4.9, melee: false });
      if (c.dying) return;
      const floatWave = Math.sin(c.time * 3.4) * 0.028;
      rig.root.position.y = Math.max(0, floatWave + 0.015);
      duckyRing.rotation.x = Math.sin(c.time * 3.4 + 0.6) * 0.08 + (c.attacking ? 0.18 : 0);
      duckyRing.rotation.z = Math.cos(c.time * 2.7) * 0.07;
      duckHead.rotation.y = Math.sin(c.time * 4.2) * 0.14;
      if (c.attacking || c.casting) {
        const hit = Math.sin(c.frame * Math.PI);
        rig.head.rotation.x += hit * 0.26;
        bucketGroup.rotation.x = -0.14 + hit * 0.16;
      } else {
        bucketGroup.rotation.x = -0.14 + Math.sin(c.time * 3.8) * 0.03;
      }
    },
  };
}

/* ============================================================================
 * 2. classic-backup-dancer (伴舞僵尸)
 * ========================================================================== */
function buildBackupDancer(initEntity) {
  const root = group();
  const suitWhite = 0xf4f0fb;
  const discoPurple = 0x7e2be6;
  const rig = buildZombieHumanoid({
    skinColor: 0x7ba178,
    coatColor: suitWhite,
    pantsColor: suitWhite,
    shirtColor: discoPurple,
    tieColor: null,
    hunched: -0.04,
  });
  root.add(rig.root);

  const lapelMat = mat(discoPurple, { roughness: 0.35, metalness: 0.16 });
  const whiteGloss = mat(suitWhite, { roughness: 0.36, metalness: 0.12 });
  const goldM = metalMat(0xffcf38, 0.2, 0.88);

  // Flared disco lapels, belt & bell-bottoms
  for (const side of [-1, 1]) {
    rig.torso.add(
      part(
        geometries.box,
        lapelMat,
        [side * 0.088, 0.31, 0.114],
        [0.095, 0.19, 0.024],
        [-0.08, side * 0.18, side * -0.34],
      ),
      part(
        geometries.box,
        whiteGloss,
        [side * 0.115, 0.39, 0.075],
        [0.11, 0.08, 0.07],
        [-0.2, 0, side * -0.45],
      ),
    );
  }
  // Cummerbund & gold disco medallion
  rig.torso.add(
    part(geometries.box, lapelMat, [0, 0.07, 0.005], [0.335, 0.075, 0.225]),
    part(geometries.box, goldM, [0, 0.07, 0.12], [0.068, 0.058, 0.022]),
    part(geometries.torus, goldM, [0, 0.29, 0.115], [0.062, 0.085, 0.025], [0.12, 0, 0]),
    part(geometries.cyl, goldM, [0, 0.22, 0.128], [0.036, 0.016, 0.036], [HALF_PI, 0, 0]),
  );

  // Flared bell-bottom cuffs + purple platform soles
  for (const leg of [rig.leftLeg, rig.rightLeg]) {
    leg.add(
      part(geometries.cone, whiteGloss, [0, -0.31, 0.01], [0.095, 0.16, 0.105]),
      part(geometries.box, lapelMat, [0, -0.405, 0.038], [0.122, 0.038, 0.2]),
    );
  }

  addAfro(rig.headTop, 0.285, 0x231622);
  addDiscoGlasses(rig.head, 0xffd23f, 0x26103d);
  addMustache(rig.head, 0x20151c, 1.05);

  const anchors = makeAnchors(root, {
    mouthParent: rig.head,
    mouthPos: [0, 0.08, 0.18],
    headParent: rig.headTop,
    headPos: [0, 0.28, 0],
    centerParent: rig.torso,
    centerPos: [0, 0.2, 0],
  });
  anchors.hand = anchorAt(rig.handRight, [0, -0.06, 0.03]);

  return {
    root,
    height: 1.34,
    anchors,
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      if (c.dying) {
        animateHumanoid(rig, ctx);
        return;
      }
      rig.root.rotation.set(0, 0, 0);
      rig.root.position.set(0, 0, 0);
      const beat = c.time * 6.4;
      const groove = Math.sin(beat);
      const bounce = Math.abs(Math.cos(beat)) * 0.048;

      rig.pelvis.position.y = 0.43 + bounce;
      rig.pelvis.rotation.z = groove * 0.13;
      rig.pelvis.rotation.y = groove * 0.18;
      rig.torso.rotation.x = 0.06 + Math.cos(beat * 2) * 0.05;
      rig.torso.rotation.z = -groove * 0.1;
      rig.head.rotation.y = -groove * 0.15;
      rig.head.rotation.z = groove * 0.09;
      rig.jaw.rotation.x = 0.05 + Math.abs(groove) * 0.08;

      if (c.attacking || c.casting) {
        const spin = c.action === 'show-dance' ? c.frame * TAU : Math.sin(c.frame * Math.PI) * 0.55;
        rig.root.rotation.y = c.action === 'show-dance' ? spin : 0;
        const punch = Math.sin(c.frame * Math.PI);
        rig.rightArm.rotation.set(-2.35 * punch - 0.6, 0, -0.35);
        rig.leftArm.rotation.set(-0.65, 0, 0.55 + punch * 0.25);
        rig.leftLeg.rotation.x = 0.28 * punch;
        rig.rightLeg.rotation.x = -0.82 * punch;
      } else if (c.moving) {
        // Moonwalk sliding leg motion
        const slide = c.time * 7.2;
        const s = Math.sin(slide);
        rig.torso.rotation.x = -0.06;
        rig.leftLeg.rotation.x = s * 0.52;
        rig.rightLeg.rotation.x = -s * 0.52;
        rig.leftArm.rotation.set(-0.92 + s * 0.35, 0, 0.28);
        rig.rightArm.rotation.set(-1.35 - s * 0.35, 0, -0.26);
      } else {
        // Groovy disco idle bob
        rig.leftLeg.rotation.x = Math.max(0, groove) * 0.24;
        rig.rightLeg.rotation.x = Math.max(0, -groove) * 0.24;
        rig.leftArm.rotation.set(-1.05 + groove * 0.42, 0, 0.32 + groove * 0.12);
        rig.rightArm.rotation.set(-1.05 - groove * 0.42, 0, -0.32 + groove * 0.12);
      }
    },
  };
}

/* ============================================================================
 * 3. classic-dancing-zombie (舞王僵尸)
 * ========================================================================== */
function buildDancingZombie(initEntity) {
  const root = group();
  const crimson = 0xc91b3b;
  const silkDark = 0x1d102b;
  const rig = buildZombieHumanoid({
    skinColor: 0x7aa47b,
    coatColor: crimson,
    pantsColor: 0xb61834,
    shirtColor: silkDark,
    tieColor: null,
    scale: 1.05,
    hunched: -0.06,
  });
  root.add(rig.root);

  const crimsonGloss = mat(crimson, { roughness: 0.3, metalness: 0.2 });
  const goldM = metalMat(0xffd23c, 0.18, 0.9);
  const silverM = metalMat(0xe2ecf7, 0.16, 0.92);
  const gemMat = glowMat(0xff4bf2, 1.35);

  // Oversized popped disco king collar, gold lapels, epaulets & disco medallion
  rig.torso.add(
    part(geometries.box, crimsonGloss, [0, 0.41, -0.065], [0.29, 0.13, 0.032], [-0.28, 0, 0]),
    part(geometries.box, goldM, [0, 0.465, -0.075], [0.3, 0.024, 0.036], [-0.28, 0, 0]),
    part(geometries.box, goldM, [0, 0.065, 0.005], [0.34, 0.065, 0.228]),
    part(geometries.octa, gemMat, [0, 0.065, 0.125], [0.042, 0.042, 0.024]),
    part(geometries.torus, goldM, [0, 0.28, 0.114], [0.072, 0.095, 0.03], [0.1, 0, 0]),
    part(geometries.cyl, goldM, [0, 0.2, 0.13], [0.046, 0.018, 0.046], [HALF_PI, 0, 0]),
    part(geometries.octa, gemMat, [0, 0.2, 0.142], [0.024, 0.024, 0.016]),
  );
  for (const side of [-1, 1]) {
    rig.torso.add(
      part(
        geometries.box,
        goldM,
        [side * 0.095, 0.3, 0.115],
        [0.098, 0.22, 0.026],
        [-0.08, side * 0.2, side * -0.36],
      ),
      part(geometries.box, goldM, [side * 0.2, 0.385, 0.01], [0.11, 0.032, 0.12], [0, 0, side * -0.14]),
    );
  }
  for (const arm of [rig.leftArm, rig.rightArm]) {
    arm.add(part(geometries.cyl, goldM, [0, -0.24, 0], [0.062, 0.055, 0.062]));
  }
  // Dramatic pointing index finger on right hand
  const skinMat = mat(0x7aa47b, { roughness: 0.56 });
  rig.handRight.add(
    part(geometries.cyl, skinMat, [0.016, -0.09, 0.026], [0.014, 0.085, 0.014], [0.15, 0, 0]),
    part(geometries.lowSphere, goldM, [-0.015, -0.04, 0.032], [0.015, 0.012, 0.015]),
  );

  // Silver platform shoes + flared cuffs
  for (const leg of [rig.leftLeg, rig.rightLeg]) {
    leg.add(
      part(geometries.cone, crimsonGloss, [0, -0.3, 0.01], [0.102, 0.17, 0.112]),
      part(geometries.box, silverM, [0, -0.378, 0.04], [0.124, 0.086, 0.205]),
      part(geometries.box, goldM, [0, -0.412, 0.04], [0.128, 0.026, 0.212]),
    );
  }

  addAfro(rig.headTop, 0.33, 0x1c111d);
  addDiscoGlasses(rig.head, 0xffd74a, 0x3b0c4f);
  addMustache(rig.head, 0x1c111d, 1.0);

  const anchors = makeAnchors(root, {
    mouthParent: rig.head,
    mouthPos: [0, 0.08, 0.18],
    headParent: rig.headTop,
    headPos: [0, 0.33, 0],
    centerParent: rig.torso,
    centerPos: [0, 0.22, 0],
  });
  anchors.hand = anchorAt(rig.handRight, [0.016, -0.14, 0.03]);
  anchors.muzzle = anchorAt(rig.handRight, [0.016, -0.14, 0.03]);

  return {
    root,
    height: 1.44,
    anchors,
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      if (c.dying) {
        animateHumanoid(rig, ctx);
        return;
      }
      rig.root.position.set(0, 0, 0);
      rig.root.rotation.set(0, 0, 0);
      const beat = c.time * 5.8;
      const sway = Math.sin(beat);

      if (c.attacking || c.casting) {
        // Dramatic Saturday-Night-Fever sky-pointing disco pose & spin
        const spinPhase = c.frame;
        const spin = spinPhase < 0.55 ? (spinPhase / 0.55) * TAU : TAU;
        const pointHold = Math.sin(Math.min(1, spinPhase * 1.4) * HALF_PI);
        rig.root.rotation.y = spin;
        rig.pelvis.position.y = 0.44 + Math.abs(Math.sin(beat * 1.5)) * 0.04;
        rig.pelvis.rotation.z = -0.14 * pointHold;
        rig.torso.rotation.z = 0.16 * pointHold;
        rig.torso.rotation.x = -0.08 * pointHold;
        // Right arm points high diagonally; left hand rests on hip
        rig.rightArm.rotation.set(-2.72, 0, -0.46);
        rig.leftArm.rotation.set(-0.42, 0, 0.78);
        rig.leftLeg.rotation.z = 0.18 * pointHold;
        rig.rightLeg.rotation.z = -0.18 * pointHold;
        rig.leftLeg.rotation.x = 0.12;
        rig.rightLeg.rotation.x = -0.16;
        rig.head.rotation.y = -0.22 * pointHold;
        rig.jaw.rotation.x = 0.16;
      } else if (c.moving) {
        // Slick moonwalk glide + confident finger point rhythm
        const m = c.time * 6.6;
        const glide = Math.sin(m);
        rig.pelvis.position.y = 0.43 + Math.abs(Math.cos(m)) * 0.03;
        rig.pelvis.rotation.y = glide * 0.14;
        rig.torso.rotation.x = -0.08;
        rig.leftLeg.rotation.x = glide * 0.56;
        rig.rightLeg.rotation.x = -glide * 0.56;
        rig.rightArm.rotation.set(-1.95 + glide * 0.45, 0, -0.32);
        rig.leftArm.rotation.set(-0.55 - glide * 0.25, 0, 0.55);
        rig.head.rotation.x = 0.14;
      } else {
        // Charismatic Disco King idle pose
        rig.pelvis.position.y = 0.43 + Math.abs(Math.cos(beat)) * 0.042;
        rig.pelvis.rotation.z = sway * 0.14;
        rig.torso.rotation.z = -sway * 0.11;
        rig.torso.rotation.y = sway * 0.14;
        rig.rightArm.rotation.set(-2.35 + sway * 0.28, 0, -0.38);
        rig.leftArm.rotation.set(-0.45, 0, 0.72);
        rig.leftLeg.rotation.x = Math.max(0, sway) * 0.2;
        rig.rightLeg.rotation.x = Math.max(0, -sway) * 0.2;
        rig.head.rotation.z = sway * 0.08;
        rig.jaw.rotation.x = 0.06 + Math.abs(sway) * 0.08;
      }
    },
  };
}

/* ============================================================================
 * 4. classic-dolphin-rider (海豚骑士僵尸)
 * ========================================================================== */
function buildDolphinRider(initEntity) {
  const root = group();

  // Articulated 3D zombie-dolphin mount
  const dolphinGroup = group([0, 0.22, 0]);
  const dBodyMat = mat(0x557996, { roughness: 0.34, metalness: 0.12 });
  const dBellyMat = mat(0xb2cadb, { roughness: 0.38, metalness: 0.08 });
  const dScarMat = mat(0x374c5f, { roughness: 0.52 });
  const toothM = mat(0xf3ebd0, { roughness: 0.3 });
  root.add(dolphinGroup);

  const dolphinBody = group();
  dolphinGroup.add(dolphinBody);
  dolphinBody.add(
    part(geometries.sphere, dBodyMat, [0, 0.04, 0.06], [0.22, 0.2, 0.48]),
    part(geometries.sphere, dBellyMat, [0, -0.02, 0.07], [0.185, 0.145, 0.43]),
    // Forehead melon & bottle-nose snout (+Z)
    part(geometries.sphere, dBodyMat, [0, 0.08, 0.38], [0.165, 0.155, 0.2]),
    part(geometries.cyl, dBodyMat, [0, 0.015, 0.58], [0.055, 0.24, 0.068], [HALF_PI, 0, 0]),
    // Dorsal fin
    part(geometries.cone, dBodyMat, [0, 0.29, -0.02], [0.045, 0.24, 0.17], [-0.42, 0, 0]),
    // Zombie stitch marks on flank
    part(geometries.box, dScarMat, [0.205, 0.08, 0.12], [0.018, 0.016, 0.13], [0.2, 0, 0]),
    part(geometries.box, dScarMat, [0.208, 0.08, 0.09], [0.02, 0.06, 0.014]),
    part(geometries.box, dScarMat, [0.208, 0.08, 0.15], [0.02, 0.06, 0.014]),
  );

  const dolphinJaw = group([0, -0.03, 0.44]);
  dolphinJaw.add(
    part(geometries.cyl, dBellyMat, [0, 0, 0.12], [0.045, 0.21, 0.052], [HALF_PI, 0, 0]),
    part(geometries.cone, toothM, [0.026, 0.025, 0.16], [0.01, 0.028, 0.01]),
    part(geometries.cone, toothM, [-0.026, 0.025, 0.16], [0.01, 0.028, 0.01]),
  );
  dolphinBody.add(dolphinJaw);
  buildEyes(dolphinBody, {
    y: 0.09,
    z: 0.44,
    spread: 0.135,
    size: 0.042,
    scleraColor: 0xf4f0be,
    pupilColor: 0x16202a,
    angry: true,
  });

  // Left & right pectoral flippers
  const flippers = [-1, 1].map((side) => {
    const fPivot = group([side * 0.19, -0.04, 0.18]);
    fPivot.add(
      part(
        geometries.lowSphere,
        dBodyMat,
        [side * 0.11, -0.04, -0.04],
        [0.14, 0.026, 0.075],
        [0.16, side * -0.35, side * -0.32],
      ),
    );
    dolphinBody.add(fPivot);
    return fPivot;
  });

  // Articulated 2-stage tail + horizontal tail flukes (-Z)
  const tailMid = group([0, 0.03, -0.36]);
  tailMid.add(part(geometries.cyl, dBodyMat, [0, 0, -0.14], [0.12, 0.3, 0.13], [HALF_PI, 0, 0]));
  dolphinBody.add(tailMid);

  const tailFluke = group([0, 0, -0.28]);
  tailFluke.add(
    part(geometries.cyl, dBodyMat, [0, 0, -0.08], [0.068, 0.18, 0.075], [HALF_PI, 0, 0]),
    part(geometries.lowSphere, dBodyMat, [0.13, 0, -0.17], [0.16, 0.022, 0.085], [0, -0.38, 0.06]),
    part(geometries.lowSphere, dBodyMat, [-0.13, 0, -0.17], [0.16, 0.022, 0.085], [0, 0.38, -0.06]),
  );
  tailMid.add(tailFluke);

  // Athletic zombie rider
  const rig = buildZombieHumanoid({
    skinColor: 0x7da479,
    coatColor: 0xd63229,
    pantsColor: 0x1d4e89,
    shirtColor: 0xf5f2ea,
    tieColor: null,
    scale: 0.94,
  });
  // Headband & coach whistle around neck
  const whistleSilver = metalMat(0xd9e4ee, 0.2, 0.88);
  const strapBlue = mat(0x1b56a8, { roughness: 0.5 });
  rig.headTop.add(part(geometries.torus, mat(0xe6352b), [0, -0.08, 0.01], [0.162, 0.162, 0.07], [HALF_PI, 0, 0]));
  rig.torso.add(
    part(geometries.torus, strapBlue, [0, 0.31, 0.11], [0.055, 0.075, 0.022], [0.12, 0, 0]),
    part(geometries.cyl, whistleSilver, [0, 0.22, 0.126], [0.018, 0.042, 0.018], [HALF_PI, 0, 0]),
  );
  root.add(rig.root);

  let armorFlag = true;

  const anchors = makeAnchors(root, {
    mouthParent: rig.head,
    mouthPos: [0, 0.09, 0.22],
    headParent: rig.headTop,
    headPos: [0, 0.18, 0],
    centerParent: root,
    centerPos: [0, 0.62, 0],
  });
  anchors.hand = anchorAt(rig.handRight, [0, -0.06, 0.03]);
  anchors.muzzle = anchorAt(dolphinJaw, [0, 0, 0.24]);

  return {
    root,
    height: 1.36,
    anchors,
    setArmorVisible(visible) {
      armorFlag = Boolean(visible);
    },
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      const dismounted = Boolean(
        armorLost(armorFlag, c.entity) || c.entity?.dolphinDismounted || c.entity?.reserveVaulted,
      );
      dolphinGroup.visible = !dismounted;

      if (dismounted) {
        rig.root.position.set(0, 0, 0);
        rig.root.rotation.set(0, 0, 0);
        rig.leftLeg.rotation.z = 0;
        rig.rightLeg.rotation.z = 0;
        animateHumanoid(rig, ctx);
        return;
      }

      if (c.dying) {
        const p = T.MathUtils.clamp(c.frame ?? 0.85, 0, 1);
        dolphinGroup.rotation.z = p * 1.35;
        dolphinGroup.position.y = 0.16;
        rig.root.position.set(0, 0.14, -0.05);
        rig.root.rotation.z = p * 1.25;
        return;
      }

      const swimFreq = c.moving || c.attacking || c.casting ? 7.6 : 4.2;
      const wave = Math.sin(c.time * swimFreq);
      const wave2 = Math.sin(c.time * swimFreq - 0.9);
      const wave3 = Math.sin(c.time * swimFreq - 1.8);
      const leap = c.attacking || c.casting ? Math.sin(c.frame * Math.PI) : 0;

      dolphinGroup.rotation.z = 0;
      dolphinGroup.position.y = 0.23 + wave * 0.045 + leap * 0.24;
      dolphinBody.rotation.x = wave * 0.12 - leap * 0.34;
      tailMid.rotation.x = wave2 * 0.28 + leap * 0.22;
      tailFluke.rotation.x = wave3 * 0.36;
      dolphinJaw.rotation.x = 0.08 + (c.attacking ? Math.abs(Math.sin(c.frame * TAU)) * 0.28 : Math.max(0, wave) * 0.1);
      flippers[0].rotation.z = 0.16 + wave * 0.22;
      flippers[1].rotation.z = -0.16 - wave * 0.22;

      // Rider astride the dolphin
      rig.root.position.set(0, dolphinGroup.position.y - 0.03, -0.08);
      rig.root.rotation.set(dolphinBody.rotation.x * 0.75, 0, 0);
      rig.pelvis.position.y = 0.34;
      rig.torso.rotation.x = 0.24 + wave * 0.08;
      rig.leftLeg.rotation.set(-0.52, 0, 0.52);
      rig.rightLeg.rotation.set(-0.52, 0, -0.52);
      rig.leftArm.rotation.set(-1.12 + wave * 0.12 - leap * 0.45, 0, 0.18);
      rig.rightArm.rotation.set(-1.12 + wave * 0.12 - leap * 0.45, 0, -0.18);
      rig.head.rotation.x = -0.18 - dolphinBody.rotation.x * 0.4;
      rig.jaw.rotation.x = c.attacking ? 0.24 : 0.08;
    },
  };
}

/* ============================================================================
 * 5. classic-snorkel (潜水僵尸)
 * ========================================================================== */
function buildSnorkel(initEntity) {
  const root = group();
  const aquaSuit = 0x167f91;
  const darkAqua = 0x0f5766;
  const neonOrange = 0xff8c1a;
  const yellowFin = 0xf7ce2a;

  const rig = buildZombieHumanoid({
    skinColor: 0x759f79,
    coatColor: aquaSuit,
    pantsColor: darkAqua,
    shirtColor: 0x24aec2,
    tieColor: null,
    hunched: 0.15,
  });
  root.add(rig.root);

  const orangeM = mat(neonOrange, { roughness: 0.32 });
  const yellowM = mat(yellowFin, { roughness: 0.34 });
  const strapM = mat(0x1c2228, { roughness: 0.65 });
  const lensGlass = glassMat(0x7cf0ff, 0.52);

  // Diving weight belt
  rig.torso.add(
    part(geometries.box, strapM, [0, 0.06, 0.005], [0.335, 0.055, 0.225]),
    part(geometries.box, metalMat(0xc8d4df), [0, 0.06, 0.12], [0.064, 0.055, 0.022]),
    part(geometries.box, metalMat(0x6e7a85), [0.15, 0.06, 0.06], [0.045, 0.058, 0.045]),
    part(geometries.box, metalMat(0x6e7a85), [-0.15, 0.06, 0.06], [0.045, 0.058, 0.045]),
  );

  // 3D Diving goggles over eyes
  const goggles = group([0, 0.178, 0.152]);
  goggles.add(
    part(geometries.box, yellowM, [0, 0, 0.005], [0.255, 0.105, 0.055]),
    part(geometries.box, lensGlass, [0, 0, 0.035], [0.22, 0.076, 0.014]),
    part(geometries.torus, strapM, [0, 0, -0.14], [0.17, 0.168, 0.06], [HALF_PI, 0, 0]),
  );
  rig.head.add(goggles);

  // J-shaped yellow/orange snorkel breathing tube beside left side of head (+X)
  const snorkelTube = group([0.195, 0.08, 0.06]);
  snorkelTube.add(
    // Mouthpiece tube curving from jaw to side J-bend
    part(geometries.cyl, strapM, [-0.1, -0.02, 0.1], [0.022, 0.13, 0.022], [0, 0.55, HALF_PI]),
    part(geometries.torus, orangeM, [-0.03, 0.01, 0.03], [0.052, 0.052, 0.085], [0, 0.3, Math.PI]),
    // Tall vertical breathing pipe rising well above head
    part(geometries.cyl, yellowM, [0.02, 0.25, 0], [0.026, 0.48, 0.026]),
    part(geometries.torus, orangeM, [0.02, 0.16, 0], [0.03, 0.03, 0.09], [HALF_PI, 0, 0]),
    part(geometries.torus, orangeM, [0.02, 0.34, 0], [0.03, 0.03, 0.09], [HALF_PI, 0, 0]),
    // Orange splash-guard valve top
    part(geometries.cyl, orangeM, [0.02, 0.5, 0], [0.038, 0.065, 0.038]),
    part(geometries.dome, yellowM, [0.02, 0.532, 0], [0.04, 0.028, 0.04]),
  );
  rig.head.add(snorkelTube);

  // Long ribbed diving flippers on both feet (+Z)
  for (const leg of [rig.leftLeg, rig.rightLeg]) {
    leg.add(
      part(geometries.box, yellowM, [0, -0.398, 0.14], [0.135, 0.024, 0.28]),
      part(geometries.box, orangeM, [0.052, -0.39, 0.15], [0.018, 0.03, 0.25]),
      part(geometries.box, orangeM, [-0.052, -0.39, 0.15], [0.018, 0.03, 0.25]),
    );
  }

  const anchors = makeAnchors(root, {
    mouthParent: rig.head,
    mouthPos: [0, 0.09, 0.2],
    headParent: rig.headTop,
    headPos: [0, 0.25, 0],
    centerParent: rig.torso,
    centerPos: [0, 0.18, 0],
  });
  anchors.hand = anchorAt(rig.handRight, [0, -0.06, 0.03]);
  anchors.muzzle = anchorAt(snorkelTube, [0.02, 0.56, 0]);

  return {
    root,
    height: 1.28,
    anchors,
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      const submerged = Boolean(
        c.hiding || c.entity?.reserveSubmerged || c.entity?.snorkelSubmerged,
      );
      animateHumanoid(rig, ctx, { walkSpeed: 4.6, stride: 0.44 });
      if (c.dying) return;

      if (submerged && !c.attacking) {
        // Crouch low beneath waterline so goggles & tall J-snorkel peek upward
        const bob = Math.sin(c.time * 3.6) * 0.02;
        rig.pelvis.position.y = 0.21 + bob;
        rig.torso.rotation.x = 0.52;
        rig.head.rotation.x = -0.44;
        rig.leftLeg.rotation.x = -0.68 + Math.sin(c.time * 5.2) * 0.18;
        rig.rightLeg.rotation.x = -0.68 - Math.sin(c.time * 5.2) * 0.18;
        rig.leftArm.rotation.set(-1.35, 0, 0.38 + Math.sin(c.time * 4.5) * 0.18);
        rig.rightArm.rotation.set(-1.35, 0, -0.38 - Math.sin(c.time * 4.5) * 0.18);
      } else if (c.attacking || c.casting) {
        const surge = Math.sin(c.frame * Math.PI);
        rig.pelvis.position.y = 0.43 + surge * 0.12;
        rig.torso.rotation.x = 0.2 + surge * 0.22;
      }
    },
  };
}

/* ============================================================================
 * 6. classic-jack-in-the-box (玩偶匣僵尸)
 * ========================================================================== */
function buildJackInTheBox(initEntity) {
  const root = group();
  const straitWhite = 0xede9df;
  const strapTan = 0xc2b69d;
  const rig = buildZombieHumanoid({
    skinColor: 0x7ea382,
    coatColor: straitWhite,
    pantsColor: 0x485463,
    shirtColor: 0xf6f3eb,
    tieColor: null,
    hunched: 0.12,
  });
  root.add(rig.root);

  // Straitjacket cross straps, buckles & wild hair tufts
  const strapM = mat(strapTan, { roughness: 0.68 });
  const buckleM = metalMat(0x9aa5b1, 0.3, 0.8);
  const hairM = mat(0xd8dde2, { roughness: 0.8 });

  rig.torso.add(
    part(geometries.box, strapM, [0, 0.24, 0.112], [0.33, 0.048, 0.024], [0, 0, 0.42]),
    part(geometries.box, strapM, [0, 0.24, 0.114], [0.33, 0.048, 0.024], [0, 0, -0.42]),
    part(geometries.box, strapM, [0, 0.09, 0.005], [0.335, 0.052, 0.225]),
    part(geometries.box, buckleM, [0, 0.24, 0.128], [0.052, 0.052, 0.018]),
    // Dangling straitjacket strap tail
    part(geometries.box, strapM, [0.12, -0.04, 0.11], [0.04, 0.18, 0.016], [0.15, 0, 0.2]),
  );

  const hairSpikes = [
    [-0.14, 0.02, 0.02, 0.65],
    [-0.17, -0.05, -0.03, 0.98],
    [0.14, 0.02, 0.02, -0.65],
    [0.17, -0.05, -0.03, -0.98],
    [0, 0.08, -0.04, 0.05],
    [-0.07, 0.07, 0.05, 0.35],
    [0.07, 0.07, 0.05, -0.35],
    [0, 0.04, -0.14, 0],
  ];
  for (const [hx, hy, hz, rz] of hairSpikes) {
    rig.headTop.add(
      part(geometries.cone, hairM, [hx, hy, hz], [0.045, 0.14, 0.045], [hz < -0.08 ? -0.6 : 0.18, 0, rz]),
    );
  }

  // Colorful striped 3D clown-box clutched in front of torso
  const jackBox = group([0, 0.13, 0.25]);
  const crimsonM = mat(0xc41e3a, { roughness: 0.38 });
  const purpleM = mat(0x6c24a8, { roughness: 0.4 });
  const goldTrim = metalMat(0xf0b938, 0.24, 0.85);
  const clownWhite = mat(0xf7f5f0, { roughness: 0.38 });
  const noseRed = glowMat(0xff2a2a, 1.1);

  jackBox.add(
    part(geometries.box, purpleM, [0, 0, 0], [0.26, 0.24, 0.24]),
    part(geometries.box, crimsonM, [-0.085, 0, 0.002], [0.055, 0.242, 0.244]),
    part(geometries.box, crimsonM, [0.085, 0, 0.002], [0.055, 0.242, 0.244]),
    part(geometries.box, goldTrim, [0, 0.115, 0], [0.274, 0.024, 0.254]),
    part(geometries.box, goldTrim, [0, -0.115, 0], [0.274, 0.024, 0.254]),
    part(geometries.disc, goldTrim, [0, 0, 0.124], [0.072, 0.072, 1]),
  );

  // Hinged top lid
  const lidGroup = group([0, 0.122, -0.12]);
  lidGroup.add(
    part(geometries.box, crimsonM, [0, 0.015, 0.12], [0.278, 0.03, 0.258]),
    part(geometries.box, goldTrim, [0, 0.016, 0.244], [0.08, 0.028, 0.022]),
  );
  jackBox.add(lidGroup);

  // Spinning metal crank handle on the right side (-X) of the box
  const crankGroup = group([-0.138, 0, 0]);
  const steelCrank = metalMat(0xcfdbe6, 0.22, 0.88);
  crankGroup.add(
    part(geometries.cyl, steelCrank, [-0.028, 0, 0], [0.013, 0.056, 0.013], [0, 0, HALF_PI]),
    part(geometries.box, steelCrank, [-0.054, 0.042, 0], [0.016, 0.095, 0.018]),
    part(geometries.cyl, crimsonM, [-0.078, 0.08, 0], [0.02, 0.048, 0.02], [0, 0, HALF_PI]),
  );
  jackBox.add(crankGroup);

  // Pop-up spring + 3D jester clown inside box
  const popGroup = group([0, 0.06, 0]);
  for (let i = 0; i < 3; i += 1) {
    popGroup.add(
      part(geometries.torus, steelCrank, [0, 0.035 + i * 0.045, 0], [0.048, 0.048, 0.055], [HALF_PI, 0, 0]),
    );
  }
  const clownHead = group([0, 0.2, 0]);
  clownHead.add(
    part(geometries.sphere, clownWhite, [0, 0, 0], [0.078, 0.082, 0.076]),
    part(geometries.lowSphere, noseRed, [0, 0.005, 0.08], [0.022, 0.022, 0.022]),
    part(geometries.cone, crimsonM, [-0.05, 0.09, 0], [0.038, 0.11, 0.038], [0, 0, 0.42]),
    part(geometries.cone, purpleM, [0.05, 0.09, 0], [0.038, 0.11, 0.038], [0, 0, -0.42]),
    part(geometries.lowSphere, goldTrim, [-0.088, 0.14, 0], [0.018, 0.018, 0.018]),
    part(geometries.lowSphere, goldTrim, [0.088, 0.14, 0], [0.018, 0.018, 0.018]),
  );
  buildEyes(clownHead, { y: 0.022, z: 0.068, spread: 0.032, size: 0.02, glowColor: 0xffdd33, pupilColor: 0x220000 });
  popGroup.add(clownHead);
  popGroup.scale.set(0.85, 0.05, 0.85);
  popGroup.visible = false;
  jackBox.add(popGroup);

  rig.torso.add(jackBox);

  const anchors = makeAnchors(root, {
    mouthParent: jackBox,
    mouthPos: [0, 0.14, 0.16],
    headParent: rig.headTop,
    headPos: [0, 0.2, 0],
    centerParent: jackBox,
    centerPos: [0, 0, 0],
  });
  anchors.hand = anchorAt(rig.handRight, [0, -0.06, 0.03]);
  anchors.muzzle = anchorAt(popGroup, [0, 0.28, 0]);

  return {
    root,
    height: 1.32,
    anchors,
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      animateHumanoid(rig, ctx, { walkSpeed: 6.2, bounce: 0.05 });
      if (c.dying) return;

      // Left arm clutches box, right arm cranks the handle!
      const crankAngle = c.time * (c.attacking || c.casting ? 20 : 8.5);
      crankGroup.rotation.x = crankAngle;
      rig.leftArm.rotation.set(-1.12, -0.35, 0.34);
      rig.rightArm.rotation.set(-1.05 + Math.sin(crankAngle) * 0.18, 0.25, -0.28);
      rig.head.rotation.z = Math.sin(c.time * 7.5) * 0.12;

      if (c.attacking || c.casting) {
        const pop = Math.sin(c.frame * Math.PI);
        lidGroup.rotation.x = -pop * 1.95;
        popGroup.visible = pop > 0.08;
        popGroup.scale.set(1, Math.max(0.08, pop * 1.15), 1);
        clownHead.rotation.y = Math.sin(c.time * 18) * 0.35;
        jackBox.position.y = 0.13 + Math.sin(c.time * 28) * 0.018;
      } else {
        lidGroup.rotation.x = -Math.max(0, Math.sin(c.time * 5)) * 0.12;
        popGroup.visible = false;
        jackBox.position.y = 0.13 + Math.sin(c.time * 9) * 0.008;
      }
    },
  };
}

/* ============================================================================
 * 7. classic-zomboni (冰车僵尸)
 * ========================================================================== */
function buildZomboni(initEntity) {
  const root = group();
  const vehicle = group();
  root.add(vehicle);

  const redPaint = mat(0xc92127, { roughness: 0.28, metalness: 0.24 });
  const creamStripe = mat(0xf6f2e6, { roughness: 0.36 });
  const chrome = metalMat(0xdce6f0, 0.18, 0.9);
  const darkMetal = metalMat(0x3a424c, 0.4, 0.72);
  const goldZ = metalMat(0xffc938, 0.2, 0.88);
  const iceGlow = glowMat(0x9beeff, 1.1, 0.85);
  const headlightMat = glowMat(0xfff4b0, 1.45);
  const seatLeather = mat(0x272324, { roughness: 0.65 });

  // 4 spinning 3D rubber wheels resting at y = 0
  const wheelRadius = 0.165;
  const wheelCoords = [
    [-0.35, wheelRadius, 0.36],
    [0.35, wheelRadius, 0.36],
    [-0.35, wheelRadius, -0.28],
    [0.35, wheelRadius, -0.28],
  ];
  const wheels = wheelCoords.map(([wx, wy, wz]) => {
    const w = buildRubberWheel(wheelRadius, 0.095);
    w.position.set(wx, wy, wz);
    vehicle.add(w);
    return w;
  });

  // Chassis & sculpted red/chrome hood (+Z)
  const chassis = group();
  vehicle.add(chassis);
  chassis.add(
    // Lower frame & chrome front bumper
    part(geometries.box, darkMetal, [0, 0.2, 0.04], [0.62, 0.12, 1.04]),
    part(geometries.box, chrome, [0, 0.2, 0.61], [0.68, 0.1, 0.09]),
    part(geometries.cyl, chrome, [-0.31, 0.2, 0.61], [0.05, 0.1, 0.05]),
    part(geometries.cyl, chrome, [0.31, 0.2, 0.61], [0.05, 0.1, 0.05]),
    // Big boxy-rounded Zomboni front engine hood
    part(geometries.box, redPaint, [0, 0.46, 0.22], [0.64, 0.42, 0.7]),
    part(geometries.cyl, redPaint, [0, 0.67, 0.22], [0.32, 0.69, 0.11], [HALF_PI, 0, 0]),
    // White & gold side racing stripes
    part(geometries.box, creamStripe, [0, 0.45, 0.22], [0.652, 0.085, 0.68]),
    part(geometries.box, goldZ, [0, 0.4, 0.22], [0.656, 0.025, 0.68]),
    // Rear driver cockpit tub
    part(geometries.box, redPaint, [0, 0.36, -0.3], [0.62, 0.24, 0.38]),
    part(geometries.box, seatLeather, [0, 0.5, -0.37], [0.36, 0.28, 0.14]),
    part(geometries.box, seatLeather, [0, 0.42, -0.27], [0.36, 0.09, 0.24]),
  );

  // Chrome radiator grille + 'Z' emblem + twin headlights at +Z front
  const grille = group([0, 0.45, 0.575]);
  grille.add(
    part(geometries.box, chrome, [0, 0, 0], [0.38, 0.28, 0.03]),
    part(geometries.box, darkMetal, [0, 0, 0.01], [0.32, 0.22, 0.022]),
    // 'Z' emblem bars
    part(geometries.box, goldZ, [0, 0.075, 0.026], [0.16, 0.032, 0.02]),
    part(geometries.box, goldZ, [0, 0, 0.026], [0.2, 0.032, 0.02], [0, 0, 0.68]),
    part(geometries.box, goldZ, [0, -0.075, 0.026], [0.16, 0.032, 0.02]),
  );
  for (const side of [-1, 1]) {
    grille.add(
      part(geometries.cyl, chrome, [side * 0.245, 0.03, 0.005], [0.056, 0.04, 0.056], [HALF_PI, 0, 0]),
      part(geometries.lowSphere, headlightMat, [side * 0.245, 0.03, 0.022], [0.044, 0.044, 0.024]),
    );
  }
  chassis.add(grille);

  // Rear ice-smoothing conditioner sled (-Z)
  const conditioner = group([0, 0.08, -0.64]);
  conditioner.add(
    part(geometries.box, darkMetal, [0, 0.08, 0.12], [0.46, 0.05, 0.18]),
    part(geometries.box, chrome, [0, 0.06, -0.03], [0.66, 0.1, 0.24]),
    part(geometries.cyl, mat(0x3a89c9, { roughness: 0.32 }), [0, 0.15, -0.02], [0.075, 0.54, 0.075], [0, 0, HALF_PI]),
    part(geometries.box, iceGlow, [0, -0.035, -0.05], [0.64, 0.03, 0.2]),
  );
  chassis.add(conditioner);

  // Vertical exhaust pipe + hinged flapper + animated 3D smoke puffs
  const exhaust = group([-0.26, 0.68, 0.16]);
  exhaust.add(
    part(geometries.cyl, chrome, [0, 0.18, 0], [0.036, 0.36, 0.036]),
    part(geometries.cyl, darkMetal, [0, 0.08, 0], [0.046, 0.14, 0.046]),
  );
  const flapper = part(geometries.cyl, chrome, [0, 0.37, 0], [0.042, 0.014, 0.042]);
  exhaust.add(flapper);
  const puffs = [0, 1, 2].map(() => {
    const puff = part(
      geometries.lowSphere,
      mat(0xdce3ea, { roughness: 0.9, transparent: true, opacity: 0.68 }),
      [0, 0.44, 0],
      [0.05, 0.05, 0.05],
    );
    exhaust.add(puff);
    return puff;
  });
  chassis.add(exhaust);

  // Steering column & steering wheel
  const steeringPivot = group([0, 0.69, -0.06], [0.58, 0, 0]);
  chassis.add(
    part(geometries.cyl, darkMetal, [0, 0.58, -0.02], [0.024, 0.26, 0.024], [-0.45, 0, 0]),
    steeringPivot,
  );
  steeringPivot.add(
    part(geometries.torus, seatLeather, [0, 0, 0], [0.105, 0.105, 0.085]),
    part(geometries.box, chrome, [0, 0, 0], [0.2, 0.02, 0.02]),
    part(geometries.cyl, chrome, [0, 0, 0], [0.026, 0.025, 0.026], [HALF_PI, 0, 0]),
  );

  // Beanie-wearing zombie driver seated at steering wheel
  const driver = buildZombieHumanoid({
    skinColor: 0x7ca27a,
    coatColor: 0x2b4b7e,
    pantsColor: 0x243040,
    shirtColor: 0xc93b2b,
    tieColor: null,
    scale: 0.84,
  });
  driver.root.position.set(0, 0.23, -0.25);
  driver.leftLeg.rotation.x = -1.25;
  driver.rightLeg.rotation.x = -1.25;

  // Knit winter beanie + pom-pom
  const beanieRed = mat(0xd12c2c, { roughness: 0.82 });
  const beanieBlue = mat(0x27569c, { roughness: 0.82 });
  const beanieWhite = mat(0xf2efe6, { roughness: 0.85 });
  driver.headTop.add(
    part(geometries.dome, beanieBlue, [0, -0.06, 0.005], [0.18, 0.17, 0.178]),
    part(geometries.torus, beanieRed, [0, -0.055, 0.005], [0.168, 0.168, 0.095], [HALF_PI, 0, 0]),
    part(geometries.lowSphere, beanieWhite, [0, 0.125, -0.01], [0.048, 0.048, 0.048]),
  );
  chassis.add(driver.root);

  const anchors = makeAnchors(root, {
    mouthParent: grille,
    mouthPos: [0, 0.02, 0.08],
    headParent: driver.headTop,
    headPos: [0, 0.18, 0],
    centerParent: chassis,
    centerPos: [0, 0.48, 0.08],
  });
  anchors.hand = anchorAt(driver.handRight, [0, -0.06, 0.03]);
  anchors.muzzle = anchorAt(conditioner, [0, -0.03, -0.12]);

  return {
    root,
    height: 1.46,
    anchors,
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      if (c.dying) {
        const p = T.MathUtils.clamp(c.frame ?? 0.85, 0, 1);
        vehicle.rotation.z = p * 0.34;
        vehicle.rotation.x = p * 0.16;
        chassis.position.y = -p * 0.06;
        driver.head.rotation.x = 0.45 * p;
        return;
      }
      vehicle.rotation.set(0, 0, 0);

      // Engine rumble & wheel spin
      const speedFactor = c.attacking || c.casting ? 15 : c.moving ? 8.5 : 1.2;
      const rumble = Math.sin(c.time * 26) * 0.007;
      chassis.position.y = rumble;
      chassis.rotation.z = Math.sin(c.time * 9) * 0.014;

      if (c.moving || c.attacking || c.casting) {
        const spin = c.time * speedFactor;
        for (const w of wheels) w.rotation.x = spin;
      }

      // Puffing exhaust smoke & clattering flapper
      flapper.rotation.z = 0.2 + Math.abs(Math.sin(c.time * 16)) * 0.45;
      for (let i = 0; i < puffs.length; i += 1) {
        const cycle = (c.time * 1.9 + i / puffs.length) % 1;
        const s = 0.032 + cycle * 0.062;
        puffs[i].position.set(Math.sin(cycle * 5 + i) * 0.025, 0.39 + cycle * 0.28, -cycle * 0.12);
        puffs[i].scale.set(s * (1 - cycle * 0.35), s * (1 - cycle * 0.35), s * (1 - cycle * 0.35));
      }

      // Driver steering & leaning forward on crush attack
      const steer = Math.sin(c.time * (c.attacking ? 11 : 3.4)) * (c.attacking ? 0.55 : 0.26);
      steeringPivot.rotation.z = steer;
      const crushLean = c.attacking || c.casting ? Math.sin(c.frame * Math.PI) * 0.24 : 0;
      chassis.rotation.x = crushLean * 0.35;
      driver.torso.rotation.x = 0.18 + crushLean;
      driver.leftArm.rotation.set(-0.98 + steer * 0.22, -0.18, 0.12);
      driver.rightArm.rotation.set(-0.98 - steer * 0.22, 0.18, -0.12);
      driver.head.rotation.y = -steer * 0.45;
      driver.jaw.rotation.x = c.attacking ? 0.26 : 0.08 + Math.max(0, Math.sin(c.time * 3.5)) * 0.08;
    },
  };
}

/* ============================================================================
 * 8. classic-bobsled-team (雪橇僵尸小队)
 * ========================================================================== */
function buildBobsledTeam(initEntity) {
  const root = group();
  const sledGroup = group();
  root.add(sledGroup);

  const sledRed = mat(0xd42232, { roughness: 0.26, metalness: 0.28 });
  const stripeWhite = mat(0xf2f7fc, { roughness: 0.32 });
  const sledNavy = mat(0x1b3358, { roughness: 0.38 });
  const goldTrim = metalMat(0xf4bc3c, 0.22, 0.86);
  const runnerSteel = metalMat(0xcde0ef, 0.18, 0.9);
  const visorGlass = glassMat(0x52d4ff, 0.56);

  // Twin steel runners at y = 0 along Z + upturned front ski tips (+Z)
  for (const side of [-1, 1]) {
    const rx = side * 0.24;
    sledGroup.add(
      part(geometries.box, runnerSteel, [rx, 0.022, -0.02], [0.036, 0.044, 1.24]),
      part(geometries.box, runnerSteel, [rx, 0.08, 0.64], [0.036, 0.04, 0.18], [-0.62, 0, 0]),
      part(geometries.cyl, runnerSteel, [rx, 0.09, 0.34], [0.022, 0.12, 0.022]),
      part(geometries.cyl, runnerSteel, [rx, 0.09, -0.34], [0.022, 0.12, 0.022]),
    );
  }

  // Aerodynamic striped bobsled hull
  const hull = group([0, 0.14, 0]);
  sledGroup.add(hull);
  hull.add(
    // Floor tub & side cowlings
    part(geometries.box, sledNavy, [0, 0.03, -0.06], [0.46, 0.07, 1.12]),
    part(geometries.box, sledRed, [0.23, 0.13, -0.06], [0.065, 0.2, 1.08]),
    part(geometries.box, sledRed, [-0.23, 0.13, -0.06], [0.065, 0.2, 1.08]),
    part(geometries.box, stripeWhite, [0.238, 0.13, -0.06], [0.056, 0.058, 1.06]),
    part(geometries.box, stripeWhite, [-0.238, 0.13, -0.06], [0.056, 0.058, 1.06]),
    part(geometries.box, goldTrim, [0.232, 0.232, -0.06], [0.072, 0.022, 1.09]),
    part(geometries.box, goldTrim, [-0.232, 0.232, -0.06], [0.072, 0.022, 1.09]),
    // Bullet nose fairing (+Z) & rear tail cowling (-Z)
    part(geometries.sphere, sledRed, [0, 0.13, 0.5], [0.255, 0.175, 0.34]),
    part(geometries.box, stripeWhite, [0, 0.21, 0.54], [0.09, 0.07, 0.34], [0.22, 0, 0]),
    part(geometries.octa, goldTrim, [0, 0.14, 0.83], [0.045, 0.045, 0.06]),
    part(geometries.box, sledRed, [0, 0.15, -0.62], [0.44, 0.22, 0.1]),
    part(geometries.cone, sledRed, [0.22, 0.28, -0.6], [0.03, 0.16, 0.14], [-0.35, 0, -0.12]),
    part(geometries.cone, sledRed, [-0.22, 0.28, -0.6], [0.03, 0.16, 0.14], [-0.35, 0, 0.12]),
  );

  // 4 helmeted zombie crew seated tandem inside the bobsled
  const helmetColors = [0xe02838, 0x2268c8, 0xf2b629, 0x28a468];
  const seatZ = [0.3, 0.07, -0.16, -0.39];
  const skinM = mat(0x82a778, { roughness: 0.58 });
  const suitM = mat(0x213a62, { roughness: 0.52 });

  const crew = seatZ.map((sz, idx) => {
    const member = group([0, 0.11, sz]);
    const hMat = mat(helmetColors[idx], { roughness: 0.22, metalness: 0.22 });
    member.add(
      // Compact racing torso & shoulders
      part(geometries.box, suitM, [0, 0.12, 0], [0.27, 0.22, 0.15], [0.2, 0, 0]),
      part(geometries.box, stripeWhite, [0, 0.15, 0.078], [0.22, 0.05, 0.02], [0.2, 0, 0]),
      part(geometries.cyl, suitM, [0.16, 0.14, 0.08], [0.036, 0.18, 0.036], [-1.15, 0, 0.14]),
      part(geometries.cyl, suitM, [-0.16, 0.14, 0.08], [0.036, 0.18, 0.036], [-1.15, 0, -0.14]),
    );
    const head = group([0, 0.27, 0.03]);
    head.add(
      part(geometries.sphere, skinM, [0, 0.07, 0.01], [0.115, 0.118, 0.112]),
      // Racing bobsled helmet + center stripe + tinted visor
      part(geometries.sphere, hMat, [0, 0.1, -0.01], [0.132, 0.128, 0.142]),
      part(geometries.box, stripeWhite, [0, 0.175, 0], [0.04, 0.06, 0.24]),
      part(geometries.box, visorGlass, [0, 0.095, 0.118], [0.19, 0.064, 0.035], [0.12, 0, 0]),
    );
    member.add(head);
    hull.add(member);
    return { member, head };
  });

  const anchors = makeAnchors(root, {
    mouthParent: hull,
    mouthPos: [0, 0.16, 0.82],
    headParent: crew[0].head,
    headPos: [0, 0.22, 0],
    centerParent: hull,
    centerPos: [0, 0.22, 0],
  });
  anchors.hand = anchorAt(crew[0].member, [0.16, 0.06, 0.2]);
  anchors.muzzle = anchorAt(hull, [0, 0.14, 0.86]);

  return {
    root,
    height: 1.12,
    anchors,
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      const survivors = Math.max(1, Math.min(4, c.entity?.sledMembers ?? 4));
      for (let i = 0; i < crew.length; i += 1) {
        crew[i].member.visible = i < survivors;
      }

      if (c.dying) {
        const p = T.MathUtils.clamp(c.frame ?? 0.85, 0, 1);
        sledGroup.rotation.z = p * 0.95;
        sledGroup.position.y = p * 0.08;
        return;
      }

      const speed = c.attacking || c.casting ? 9.5 : c.moving ? 6.2 : 2.8;
      const bank = Math.sin(c.time * speed * 0.7) * (c.moving || c.attacking ? 0.22 : 0.08);
      const surge = c.attacking || c.casting ? Math.sin(c.frame * Math.PI) : 0;

      sledGroup.position.y = Math.abs(Math.sin(c.time * speed * 1.4)) * 0.016 + surge * 0.06;
      sledGroup.rotation.z = bank;
      sledGroup.rotation.x = -surge * 0.14;
      sledGroup.rotation.y = bank * 0.35;

      for (let i = 0; i < crew.length; i += 1) {
        const phase = c.time * speed * 1.6 - i * 0.45;
        crew[i].member.rotation.x = 0.12 + Math.sin(phase) * 0.09 + surge * 0.25;
        crew[i].member.rotation.z = bank * 0.75;
        crew[i].head.rotation.z = bank * 0.5;
        crew[i].head.rotation.y = -bank * 0.6;
      }
    },
  };
}

/* ============================================================================
 * 9. classic-balloon-zombie (气球僵尸)
 * ========================================================================== */
function buildBalloonZombie(initEntity) {
  const root = group();
  const hoverGroup = group([0, 0.14, 0]);
  root.add(hoverGroup);

  const rig = buildZombieHumanoid({
    skinColor: 0x7fa37c,
    coatColor: 0xc93535,
    pantsColor: 0x2d507d,
    shirtColor: 0xf4e8c8,
    tieColor: null,
    scale: 0.86,
  });
  hoverGroup.add(rig.root);

  // Striped sweater bands & waist harness loop
  const stripeYellow = mat(0xf6c93b, { roughness: 0.55 });
  const cordMat = mat(0xf3e7cf, { roughness: 0.65 });
  const silverM = metalMat(0xd4dfe8, 0.22, 0.86);
  rig.torso.add(
    part(geometries.box, stripeYellow, [0, 0.23, 0], [0.33, 0.055, 0.22]),
    part(geometries.box, stripeYellow, [0, 0.13, 0], [0.33, 0.045, 0.22]),
    part(geometries.torus, mat(0x523928), [0, 0.26, 0], [0.19, 0.14, 0.09], [HALF_PI, 0, 0]),
  );

  // Colorful propeller beanie cap on headTop
  const beanie = group([0, -0.055, 0.005]);
  beanie.add(
    part(geometries.dome, mat(0xe6352b, { roughness: 0.48 }), [0, 0, 0], [0.172, 0.135, 0.17]),
    part(geometries.box, mat(0x2874d8, { roughness: 0.48 }), [0, 0.068, 0], [0.065, 0.136, 0.33]),
    part(geometries.torus, stripeYellow, [0, 0.005, 0], [0.17, 0.17, 0.065], [HALF_PI, 0, 0]),
    part(geometries.cyl, silverM, [0, 0.155, 0], [0.014, 0.055, 0.014]),
  );
  const propeller = group([0, 0.18, 0]);
  propeller.add(
    part(geometries.box, stripeYellow, [0, 0, 0], [0.26, 0.012, 0.032], [0.18, 0, 0]),
    part(geometries.box, mat(0x32c5ff), [0, 0, 0], [0.032, 0.012, 0.26], [0, 0, 0.18]),
    part(geometries.lowSphere, mat(0xe6352b), [0, 0.01, 0], [0.022, 0.02, 0.022]),
  );
  beanie.add(propeller);
  rig.headTop.add(beanie);

  // Taut string rising to large glossy 3D red balloon overhead
  const balloonAssembly = group([0, 0.72, -0.03]);
  hoverGroup.add(balloonAssembly);

  const balloonRed = mat(0xe81928, { roughness: 0.11, metalness: 0.06 });
  const balloonSheen = mat(0xff8a96, { roughness: 0.08, transparent: true, opacity: 0.55 });
  balloonAssembly.add(
    // Taut string
    part(geometries.cyl, cordMat, [0, 0.22, 0], [0.008, 0.46, 0.008]),
    // Knot at bottom of balloon
    part(geometries.torus, balloonRed, [0, 0.455, 0], [0.026, 0.026, 0.08], [HALF_PI, 0, 0]),
    part(geometries.cone, balloonRed, [0, 0.435, 0], [0.032, 0.042, 0.032]),
    // Lower neck taper + large glossy ovoid balloon envelope
    part(geometries.cone, balloonRed, [0, 0.55, 0], [0.17, 0.22, 0.17], [Math.PI, 0, 0]),
    part(geometries.sphere, balloonRed, [0, 0.72, 0], [0.24, 0.285, 0.24]),
    part(geometries.lowSphere, balloonSheen, [0.085, 0.81, 0.155], [0.045, 0.075, 0.025], [-0.3, 0.35, -0.25]),
  );

  let armorFlag = true;

  const anchors = makeAnchors(root, {
    mouthParent: rig.head,
    mouthPos: [0, 0.09, 0.18],
    headParent: rig.headTop,
    headPos: [0, 0.19, 0],
    centerParent: rig.torso,
    centerPos: [0, 0.2, 0],
  });
  anchors.hand = anchorAt(rig.handRight, [0, -0.06, 0.03]);
  anchors.muzzle = anchorAt(balloonAssembly, [0, 0.72, 0]);

  return {
    root,
    height: 1.72,
    anchors,
    setArmorVisible(visible) {
      armorFlag = Boolean(visible);
    },
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      const popped = Boolean(armorLost(armorFlag, c.entity) || c.entity?.balloonPopped);
      balloonAssembly.visible = !popped;
      propeller.rotation.y = c.time * (c.attacking ? 26 : 15);

      if (popped) {
        hoverGroup.position.set(0, 0, 0);
        hoverGroup.rotation.set(0, 0, 0);
        animateHumanoid(rig, ctx);
        return;
      }

      if (c.dying) {
        const p = T.MathUtils.clamp(c.frame ?? 0.85, 0, 1);
        hoverGroup.position.y = 0.14 * (1 - p);
        hoverGroup.rotation.x = -p * 1.25;
        balloonAssembly.scale.setScalar(Math.max(0.05, 1 - p));
        return;
      }
      balloonAssembly.scale.setScalar(1 + (c.attacking || c.casting ? Math.sin(c.frame * Math.PI) * 0.16 : 0));

      const bob = Math.sin(c.time * 2.8);
      const sway = Math.sin(c.time * 2.1 + 0.7);
      hoverGroup.position.y = 0.14 + bob * 0.045;
      hoverGroup.rotation.z = sway * 0.07;
      balloonAssembly.rotation.z = -sway * 0.11;
      balloonAssembly.rotation.x = Math.cos(c.time * 2.4) * 0.06;

      // Dangling midair zombie legs & reaching arms
      const kick = Math.sin(c.time * 4.6);
      rig.leftLeg.rotation.x = 0.22 + kick * 0.24;
      rig.rightLeg.rotation.x = 0.18 - kick * 0.24;
      rig.torso.rotation.x = 0.08 + (c.attacking ? Math.sin(c.frame * Math.PI) * 0.25 : 0);
      rig.leftArm.rotation.set(-1.1 + kick * 0.12, 0, 0.16);
      rig.rightArm.rotation.set(-1.1 - kick * 0.12, 0, -0.16);
      rig.jaw.rotation.x = c.attacking ? 0.28 : 0.08;
    },
  };
}

/* ============================================================================
 * 10. classic-digger-zombie (矿工僵尸)
 * ========================================================================== */
function buildDiggerZombie(initEntity) {
  const root = group();
  const denimBlue = 0x315482;
  const flannelRed = 0xa83830;
  const rig = buildZombieHumanoid({
    skinColor: 0x7ea179,
    coatColor: flannelRed,
    pantsColor: denimBlue,
    shirtColor: denimBlue,
    tieColor: null,
    scale: 0.96,
    bulk: 1.26,
    hunched: 0.16,
  });
  root.add(rig.root);

  const denimM = mat(denimBlue, { roughness: 0.66 });
  const brassM = metalMat(0xe6ba42, 0.25, 0.85);
  const beardM = mat(0x98a1ab, { roughness: 0.82 });
  const hatYellow = mat(0xf5c31e, { roughness: 0.3, metalness: 0.12 });
  const steelM = metalMat(0x9aa8b6, 0.26, 0.86);
  const woodShaft = mat(0x7a4c28, { roughness: 0.68 });

  // Stout barrel belly & denim overall straps + brass buttons
  rig.torso.add(
    part(geometries.sphere, denimM, [0, 0.15, 0.055], [0.21, 0.17, 0.16]),
    part(geometries.box, denimM, [0.1, 0.31, 0.115], [0.055, 0.2, 0.032]),
    part(geometries.box, denimM, [-0.1, 0.31, 0.115], [0.055, 0.2, 0.032]),
    part(geometries.cyl, brassM, [0.1, 0.24, 0.132], [0.018, 0.012, 0.018], [HALF_PI, 0, 0]),
    part(geometries.cyl, brassM, [-0.1, 0.24, 0.132], [0.018, 0.012, 0.018], [HALF_PI, 0, 0]),
  );

  // Bushy gray 3D beard & mustache
  const beard = group([0, 0.045, 0.13]);
  beard.add(
    part(geometries.lowSphere, beardM, [0, -0.02, 0.03], [0.12, 0.095, 0.075]),
    part(geometries.lowSphere, beardM, [0.095, 0.02, 0], [0.065, 0.075, 0.055]),
    part(geometries.lowSphere, beardM, [-0.095, 0.02, 0], [0.065, 0.075, 0.055]),
    part(geometries.lowSphere, beardM, [0, -0.075, 0.035], [0.085, 0.065, 0.055]),
  );
  rig.head.add(beard);
  addMustache(rig.head, 0xaab3bd, 1.15);

  // Yellow 3D miner hard-hat with glowing headlamp + light cone
  const hardHat = group([0, -0.055, 0.01]);
  hardHat.add(
    part(geometries.dome, hatYellow, [0, 0.01, 0], [0.195, 0.165, 0.205]),
    part(geometries.cyl, hatYellow, [0, 0.01, 0.015], [0.228, 0.022, 0.242]),
    part(geometries.box, hatYellow, [0, 0.14, 0], [0.052, 0.055, 0.26]),
    // Headlamp housing, glowing bulb & translucent light cone
    part(geometries.cyl, steelM, [0, 0.085, 0.195], [0.046, 0.052, 0.046], [HALF_PI, 0, 0]),
    part(geometries.lowSphere, glowMat(0xfff59e, 1.85), [0, 0.085, 0.22], [0.036, 0.036, 0.022]),
    part(
      geometries.cone,
      glowMat(0xfff2a6, 1.0, 0.22),
      [0, 0.065, 0.41],
      [0.12, 0.34, 0.12],
      [-HALF_PI + 0.12, 0, 0],
    ),
  );
  rig.headTop.add(hardHat);

  // Two-handed steel pickaxe attached to right hand
  const pickaxeGroup = group([0.04, -0.04, 0.04], [0.25, 0, 0.22]);
  pickaxeGroup.add(
    part(geometries.cyl, woodShaft, [0, 0.06, 0.2], [0.022, 0.62, 0.022], [HALF_PI - 0.18, 0, 0]),
    part(geometries.box, steelM, [0, 0.11, 0.46], [0.072, 0.068, 0.068]),
    // Twin curved forged steel pick tips
    part(geometries.cone, steelM, [0.17, 0.09, 0.45], [0.032, 0.28, 0.026], [0, -0.15, -HALF_PI + 0.16]),
    part(geometries.cone, steelM, [-0.17, 0.09, 0.45], [0.032, 0.28, 0.026], [0, 0.15, HALF_PI - 0.16]),
  );
  rig.handRight.add(pickaxeGroup);

  let armorFlag = true;

  const anchors = makeAnchors(root, {
    mouthParent: rig.head,
    mouthPos: [0, 0.08, 0.2],
    headParent: rig.headTop,
    headPos: [0, 0.2, 0],
    centerParent: rig.torso,
    centerPos: [0, 0.18, 0],
  });
  anchors.hand = anchorAt(pickaxeGroup, [0, 0.11, 0.46]);

  return {
    root,
    height: 1.2,
    anchors,
    setArmorVisible(visible) {
      armorFlag = Boolean(visible);
    },
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      const hasPick = !armorLost(armorFlag, c.entity) && !c.entity?.diggerPickLost;
      pickaxeGroup.visible = hasPick;

      const tunneling = Boolean(c.hiding || c.entity?.knockFlight?.kind === 'almanacTunnel');
      animateHumanoid(rig, ctx, { walkSpeed: 5.2, bounce: 0.048, melee: true });
      if (c.dying) return;

      if (tunneling) {
        rig.pelvis.position.y = 0.22 + Math.sin(c.time * 24) * 0.02;
        rig.torso.rotation.x = 0.58;
        rig.rightArm.rotation.set(-1.5 + Math.sin(c.time * 22) * 0.55, 0, -0.2);
        rig.leftArm.rotation.set(-1.45 - Math.sin(c.time * 22) * 0.55, 0, 0.2);
        return;
      }

      if (hasPick) {
        if (c.attacking || c.casting) {
          // Two-handed overhead pickaxe swing
          const swing = c.frame < 0.38
            ? -T.MathUtils.smoothstep(c.frame, 0, 0.38)
            : 1 - 2 * (1 - T.MathUtils.smoothstep(c.frame, 0.38, 0.85));
          const arcAngle = -1.35 + swing * 1.15;
          rig.rightArm.rotation.set(arcAngle, 0.22, -0.18);
          rig.leftArm.rotation.set(arcAngle - 0.08, -0.34, 0.26);
          rig.torso.rotation.x = 0.22 + Math.max(0, swing) * 0.28;
        } else {
          // Two-handed miner carry grip
          const bob = Math.sin(c.time * 4.5) * 0.08;
          rig.rightArm.rotation.set(-1.12 + bob, 0.22, -0.18);
          rig.leftArm.rotation.set(-1.2 + bob, -0.36, 0.28);
        }
      }
    },
  };
}

/* ============================================================================
 * 11. classic-pogo-zombie (跳跳僵尸)
 * ========================================================================== */
function buildPogoZombie(initEntity) {
  const root = group();
  const bounceGroup = group();
  root.add(bounceGroup);

  // 3D T-bar pogo stick with visible compressing metal coil spring at y = 0
  const pogoStick = group([0, 0, 0.19]);
  const steelChrome = metalMat(0xd4e0ec, 0.2, 0.88);
  const redFrame = mat(0xd92b2b, { roughness: 0.3, metalness: 0.2 });
  const rubberBlack = mat(0x1f2328, { roughness: 0.8 });
  const goldStar = metalMat(0xffcc33, 0.22, 0.86);

  // Stationary rubber tip & lower plunger rod
  pogoStick.add(
    part(geometries.lowSphere, rubberBlack, [0, 0.025, 0], [0.036, 0.026, 0.036]),
    part(geometries.cyl, steelChrome, [0, 0.14, 0], [0.018, 0.24, 0.018]),
  );

  // Visible compressing metal coil spring (5 stacked torus coils)
  const springGroup = group([0, 0.045, 0]);
  for (let i = 0; i < 5; i += 1) {
    springGroup.add(
      part(
        geometries.torus,
        steelChrome,
        [0, 0.024 + i * 0.044, 0],
        [0.042, 0.042, 0.055],
        [HALF_PI + 0.14, 0, 0],
      ),
    );
  }
  pogoStick.add(springGroup);

  // Upper sliding pogo frame (footpegs + main red cylinder + T-bar handles)
  const upperPogo = group([0, 0.27, 0]);
  upperPogo.add(
    // Footpeg bracket
    part(geometries.box, steelChrome, [0, 0, 0], [0.3, 0.032, 0.075]),
    part(geometries.box, rubberBlack, [0.115, 0.016, 0], [0.085, 0.018, 0.085]),
    part(geometries.box, rubberBlack, [-0.115, 0.016, 0], [0.085, 0.018, 0.085]),
    // Main red housing shaft & upper chrome T-bar
    part(geometries.cyl, redFrame, [0, 0.28, 0], [0.032, 0.52, 0.032]),
    part(geometries.cyl, steelChrome, [0, 0.62, 0], [0.022, 0.24, 0.022]),
    part(geometries.cyl, steelChrome, [0, 0.74, 0], [0.02, 0.34, 0.02], [0, 0, HALF_PI]),
    part(geometries.cyl, rubberBlack, [0.135, 0.74, 0], [0.026, 0.095, 0.026], [0, 0, HALF_PI]),
    part(geometries.cyl, rubberBlack, [-0.135, 0.74, 0], [0.026, 0.095, 0.026], [0, 0, HALF_PI]),
  );
  pogoStick.add(upperPogo);
  bounceGroup.add(pogoStick);

  // Crash-helmet & daredevil jumpsuit zombie standing on footpegs
  const rig = buildZombieHumanoid({
    skinColor: 0x7ca27a,
    coatColor: 0xd93326,
    pantsColor: 0xf2eee4,
    shirtColor: 0xf8f6f0,
    tieColor: null,
    scale: 0.92,
  });
  rig.torso.add(
    part(geometries.box, mat(0xf6f3ea), [0.11, 0.21, 0.005], [0.04, 0.37, 0.218]),
    part(geometries.box, mat(0xf6f3ea), [-0.11, 0.21, 0.005], [0.04, 0.37, 0.218]),
    part(geometries.octa, goldStar, [0, 0.25, 0.115], [0.045, 0.045, 0.02]),
  );

  // Daredevil crash helmet & safety visor goggles
  const helmetWhite = mat(0xf5f3ed, { roughness: 0.24, metalness: 0.14 });
  rig.headTop.add(
    part(geometries.sphere, helmetWhite, [0, -0.1, -0.005], [0.188, 0.19, 0.192]),
    part(geometries.box, redFrame, [0, -0.01, -0.005], [0.052, 0.18, 0.37]),
    part(geometries.box, rubberBlack, [0, -0.03, 0.175], [0.22, 0.025, 0.045]),
  );
  rig.head.add(
    part(geometries.box, glassMat(0xffb732, 0.56), [0, 0.178, 0.17], [0.21, 0.068, 0.03]),
  );
  bounceGroup.add(rig.root);

  let armorFlag = true;

  const anchors = makeAnchors(root, {
    mouthParent: rig.head,
    mouthPos: [0, 0.09, 0.18],
    headParent: rig.headTop,
    headPos: [0, 0.18, 0],
    centerParent: rig.torso,
    centerPos: [0, 0.2, 0],
  });
  anchors.hand = anchorAt(rig.handRight, [0, -0.06, 0.03]);
  anchors.muzzle = anchorAt(pogoStick, [0, 0.02, 0]);

  return {
    root,
    height: 1.44,
    anchors,
    setArmorVisible(visible) {
      armorFlag = Boolean(visible);
    },
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      const hasPogo = !armorLost(armorFlag, c.entity) && !c.entity?.pogoDisarmed;
      pogoStick.visible = hasPogo;

      if (!hasPogo) {
        bounceGroup.position.set(0, 0, 0);
        bounceGroup.rotation.set(0, 0, 0);
        rig.root.position.set(0, 0, 0);
        animateHumanoid(rig, ctx);
        return;
      }

      if (c.dying) {
        const p = T.MathUtils.clamp(c.frame ?? 0.85, 0, 1);
        bounceGroup.position.y = 0;
        bounceGroup.rotation.x = -p * 1.32;
        bounceGroup.rotation.z = p * 0.25;
        return;
      }

      // Rhythmic elastic pogo hop + visible spring compression
      const hopRate = c.attacking || c.casting ? 6.8 : c.moving ? 5.6 : 4.2;
      const phase = (c.time * hopRate) % Math.PI;
      const sinHop = Math.sin(phase);
      const grounded = sinHop < 0.34;
      const compress = grounded ? 1 - sinHop / 0.34 : 0;
      const airLift = grounded ? 0 : (sinHop - 0.34) * (c.attacking || c.casting ? 0.42 : 0.22);

      bounceGroup.rotation.set(c.moving ? 0.1 : 0.03, 0, Math.sin(c.time * 2.7) * 0.04);
      bounceGroup.position.y = airLift;

      const springScale = 1 - compress * 0.56;
      springGroup.scale.set(1 + compress * 0.14, springScale, 1 + compress * 0.14);
      upperPogo.position.y = 0.06 + 0.21 * springScale;

      // Zombie stands on footpegs & grips T-bar handles
      rig.root.position.set(0, upperPogo.position.y + 0.02, -0.02);
      rig.pelvis.position.y = 0.41 - compress * 0.05;
      rig.torso.rotation.x = 0.16 + compress * 0.12;
      rig.leftLeg.rotation.set(-0.22 - compress * 0.2, 0, 0.06);
      rig.rightLeg.rotation.set(-0.22 - compress * 0.2, 0, -0.06);
      rig.leftArm.rotation.set(-1.02 + compress * 0.12, -0.18, 0.08);
      rig.rightArm.rotation.set(-1.02 + compress * 0.12, 0.18, -0.08);
      rig.head.rotation.x = -0.1;
      rig.jaw.rotation.x = c.attacking ? 0.26 : 0.08;
    },
  };
}

/* ============================================================================
 * 12. classic-zombie-yeti (雪人僵尸)
 * ========================================================================== */
function buildZombieYeti(initEntity) {
  const root = group();
  const body = group();
  root.add(body);

  const whiteFur = mat(0xeef6fd, { roughness: 0.78, metalness: 0.04 });
  const iceBlueFur = mat(0xb2d8f4, { roughness: 0.74, metalness: 0.06 });
  const frostSkin = mat(0x5d82a3, { roughness: 0.56 });
  const cyanEye = glowMat(0x2cf2ff, 1.75);
  const iceClaw = glassMat(0x98f2ff, 0.76);
  const metalRing = metalMat(0x7c92a8, 0.28, 0.84);
  const fangWhite = mat(0xf7fbff, { roughness: 0.28 });

  // Broad pelvis & heavy arctic legs (feet at y = 0)
  const pelvis = group([0, 0.54, 0]);
  body.add(pelvis);
  pelvis.add(part(geometries.sphere, iceBlueFur, [0, 0.02, 0], [0.29, 0.2, 0.23]));

  const legs = [-1, 1].map((side) => {
    const leg = group([side * 0.18, -0.02, 0]);
    leg.add(
      part(geometries.cyl, whiteFur, [0, -0.2, 0], [0.125, 0.36, 0.13]),
      part(geometries.cone, iceBlueFur, [side * 0.06, -0.26, -0.03], [0.075, 0.18, 0.075], [Math.PI, 0, side * -0.25]),
      part(geometries.cyl, iceBlueFur, [0, -0.38, 0.01], [0.115, 0.24, 0.12]),
      part(geometries.box, frostSkin, [0, -0.47, 0.06], [0.18, 0.1, 0.27]),
    );
    for (let k = -1; k <= 1; k += 1) {
      leg.add(part(geometries.cone, iceClaw, [k * 0.05, -0.49, 0.21], [0.022, 0.07, 0.022], [HALF_PI, 0, 0]));
    }
    pelvis.add(leg);
    return leg;
  });

  // Broad-shouldered towering yeti torso (~1.54m) covered in layered 3D fur tufts
  const torso = group([0, 0.08, 0], [0.18, 0, 0]);
  pelvis.add(torso);
  torso.add(
    part(geometries.sphere, whiteFur, [0, 0.28, 0.02], [0.34, 0.34, 0.27]),
    part(geometries.sphere, whiteFur, [0, 0.52, 0.03], [0.43, 0.28, 0.31]),
    part(geometries.sphere, iceBlueFur, [0, 0.56, -0.08], [0.38, 0.26, 0.26]),
  );

  // Layered shaggy white & ice-blue 3D fur tufts across shoulders, chest & back
  const tuftSpecs = [
    [0, 0.44, 0.28, 0.11, 0.22, 0.3, 0, whiteFur],
    [0.18, 0.48, 0.24, 0.1, 0.2, 0.28, -0.25, iceBlueFur],
    [-0.18, 0.48, 0.24, 0.1, 0.2, 0.28, 0.25, iceBlueFur],
    [0.39, 0.58, 0.04, 0.13, 0.26, 0.1, -0.68, whiteFur],
    [-0.39, 0.58, 0.04, 0.13, 0.26, 0.1, 0.68, whiteFur],
    [0, 0.68, -0.22, 0.13, 0.28, -0.55, 0, iceBlueFur],
    [0.2, 0.64, -0.2, 0.11, 0.24, -0.5, -0.32, whiteFur],
    [-0.2, 0.64, -0.2, 0.11, 0.24, -0.5, 0.32, whiteFur],
  ];
  for (const [tx, ty, tz, r, h, rx, rz, m] of tuftSpecs) {
    torso.add(part(geometries.cone, m, [tx, ty, tz], [r, h, r * 0.85], [Math.PI + rx, 0, rz]));
  }

  // Yeti head with frost snout, fangs & glowing cyan robotic/frost eyes
  const head = group([0, 0.72, 0.12], [-0.14, 0, 0]);
  torso.add(head);
  head.add(
    part(geometries.sphere, whiteFur, [0, 0.14, 0], [0.235, 0.23, 0.225]),
    part(geometries.box, frostSkin, [0, 0.12, 0.14], [0.27, 0.15, 0.14]),
    part(geometries.box, iceBlueFur, [0, 0.22, 0.17], [0.31, 0.068, 0.12], [0.18, 0, 0]),
    // Swept frost horns / cheek tufts
    part(geometries.cone, whiteFur, [0.23, 0.08, 0.04], [0.075, 0.19, 0.075], [Math.PI, 0, -0.78]),
    part(geometries.cone, whiteFur, [-0.23, 0.08, 0.04], [0.075, 0.19, 0.075], [Math.PI, 0, 0.78]),
    part(geometries.cone, iceClaw, [0.18, 0.31, -0.02], [0.045, 0.16, 0.045], [-0.35, 0, -0.4]),
    part(geometries.cone, iceClaw, [-0.18, 0.31, -0.02], [0.045, 0.16, 0.045], [-0.35, 0, 0.4]),
  );

  // Glowing cyan robotic/frost lens eyes
  for (const side of [-1, 1]) {
    head.add(
      part(geometries.cyl, metalRing, [side * 0.088, 0.155, 0.205], [0.046, 0.03, 0.046], [HALF_PI, 0, 0]),
      part(geometries.lowSphere, cyanEye, [side * 0.088, 0.155, 0.218], [0.035, 0.035, 0.022]),
    );
  }

  const jaw = group([0, 0.035, 0.11]);
  jaw.add(
    part(geometries.box, frostSkin, [0, -0.015, 0.075], [0.23, 0.072, 0.14]),
    part(geometries.cone, fangWhite, [0.075, 0.042, 0.125], [0.02, 0.068, 0.02]),
    part(geometries.cone, fangWhite, [-0.075, 0.042, 0.125], [0.02, 0.068, 0.02]),
    part(geometries.cone, iceBlueFur, [0, -0.085, 0.08], [0.09, 0.14, 0.07], [Math.PI, 0, 0]),
  );
  head.add(jaw);

  // Massive clawed arms
  const arms = [-1, 1].map((side) => {
    const shoulder = group([side * 0.44, 0.56, 0.04], [-0.82, 0, side * -0.18]);
    shoulder.add(
      part(geometries.sphere, whiteFur, [0, 0, 0], [0.15, 0.15, 0.15]),
      part(geometries.cyl, whiteFur, [0, -0.2, 0], [0.115, 0.36, 0.115]),
      part(geometries.cone, iceBlueFur, [side * 0.07, -0.24, -0.03], [0.068, 0.18, 0.068], [Math.PI, 0, side * -0.35]),
    );
    const forearm = group([0, -0.36, 0], [-0.45, 0, 0]);
    forearm.add(
      part(geometries.cyl, iceBlueFur, [0, -0.17, 0], [0.13, 0.34, 0.13]),
      part(geometries.sphere, frostSkin, [0, -0.35, 0.02], [0.115, 0.095, 0.11]),
    );
    for (let k = 0; k < 4; k += 1) {
      const cx = (k - 1.5) * 0.048;
      forearm.add(
        part(geometries.cone, iceClaw, [cx, -0.45, 0.055], [0.022, 0.14, 0.026], [Math.PI - 0.35, 0, 0]),
      );
    }
    shoulder.add(forearm);
    torso.add(shoulder);
    return { shoulder, forearm, side };
  });

  const anchors = makeAnchors(root, {
    mouthParent: head,
    mouthPos: [0, 0.08, 0.25],
    headParent: head,
    headPos: [0, 0.34, 0],
    centerParent: torso,
    centerPos: [0, 0.42, 0.06],
  });
  anchors.hand = anchorAt(arms[1].forearm, [0, -0.48, 0.06]);
  anchors.muzzle = anchorAt(jaw, [0, 0, 0.16]);

  return {
    root,
    height: 1.56,
    anchors,
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      if (c.dying) {
        const p = T.MathUtils.clamp(c.frame ?? 0.85, 0, 1);
        body.rotation.x = -p * 1.28;
        body.position.y = -p * 0.08;
        jaw.rotation.x = 0.35 * p;
        return;
      }
      body.rotation.set(0, 0, 0);
      body.position.set(0, 0, 0);

      const walkCycle = c.moving ? c.time * 4.8 : c.time * 2.0;
      const stride = c.moving ? 0.48 : 0;
      pelvis.position.y = 0.54 + (c.moving ? Math.abs(Math.sin(walkCycle)) * 0.055 : Math.sin(walkCycle) * 0.02);
      pelvis.rotation.z = c.moving ? Math.sin(walkCycle) * 0.07 : 0;
      legs[0].rotation.x = -Math.sin(walkCycle) * stride;
      legs[1].rotation.x = Math.sin(walkCycle) * stride;

      if (c.attacking || c.casting) {
        // Ferocious double-claw arctic swipe & roar
        const slash = Math.sin(c.frame * Math.PI);
        const alt = Math.sin(c.frame * TAU);
        torso.rotation.x = 0.14 + slash * 0.32;
        torso.rotation.y = alt * 0.28;
        arms[0].shoulder.rotation.set(-2.15 + c.frame * 1.75, 0.2 * slash, 0.32);
        arms[1].shoulder.rotation.set(-1.95 + c.frame * 1.55, -0.2 * slash, -0.32);
        arms[0].forearm.rotation.x = -0.3 - slash * 0.35;
        arms[1].forearm.rotation.x = -0.3 - slash * 0.35;
        head.rotation.x = -0.24 + slash * 0.2;
        jaw.rotation.x = 0.18 + slash * 0.38;
      } else {
        torso.rotation.x = 0.18 + Math.sin(walkCycle) * 0.05;
        torso.rotation.y = Math.sin(walkCycle * 0.8) * 0.08;
        arms[0].shoulder.rotation.set(-0.78 + Math.sin(walkCycle) * (c.moving ? 0.34 : 0.08), 0, 0.2);
        arms[1].shoulder.rotation.set(-0.78 - Math.sin(walkCycle) * (c.moving ? 0.34 : 0.08), 0, -0.2);
        arms[0].forearm.rotation.x = -0.45;
        arms[1].forearm.rotation.x = -0.45;
        head.rotation.x = -0.14 + Math.sin(walkCycle * 1.1) * 0.05;
        jaw.rotation.x = 0.08 + Math.max(0, Math.sin(c.time * 2.6)) * 0.14;
      }
    },
  };
}

/* ============================================================================
 * 13. classic-bungee-zombie (蹦极僵尸)
 * ========================================================================== */
function buildBungeeZombie(initEntity) {
  const root = group();

  // Vertical elastic bungee cord suspended from top anchor down to waist harness
  const cordTopY = 1.74;
  const cordMat = mat(0xe85a24, { roughness: 0.48 });
  const cordStripe = mat(0x232830, { roughness: 0.55 });
  const carabinerM = metalMat(0xd4dfe8, 0.22, 0.88);
  const harnessM = mat(0x20252c, { roughness: 0.6 });

  const topAnchor = group([0, cordTopY, -0.05]);
  topAnchor.add(
    part(geometries.torus, carabinerM, [0, 0, 0], [0.058, 0.058, 0.1], [HALF_PI, 0, 0]),
    part(geometries.torus, cordMat, [0, -0.05, 0], [0.042, 0.042, 0.12], [HALF_PI, 0, 0]),
  );
  root.add(topAnchor);

  const elasticCord = part(geometries.cyl, cordMat, [0, 1.25, -0.05], [0.02, 1.0, 0.02]);
  root.add(elasticCord);

  // Suspended extreme-sports harness zombie leaning steeply downward
  const DIVE_Y = 0.86;
  const diverPivot = group([0, DIVE_Y, -0.02]);
  root.add(diverPivot);

  const rig = buildZombieHumanoid({
    skinColor: 0x7ea47a,
    coatColor: 0xd83228,
    pantsColor: 0x2a4570,
    shirtColor: 0xf4c838,
    tieColor: null,
    scale: 0.9,
  });
  // Classic PvZ bungee: hangs upside-down from the cord by the waist harness
  // (pivot = harness), head and grabbing hands reaching down toward the lawn.
  // Flip about Z (not X) so the face keeps looking toward +Z.
  rig.root.position.set(0, 0.43 * 0.9, 0);
  rig.root.rotation.set(-0.22, 0, Math.PI);
  diverPivot.add(rig.root);

  // Extreme-sports harness straps + back D-ring carabiner + red bandana
  rig.pelvis.add(
    part(geometries.box, harnessM, [0, 0.03, 0], [0.31, 0.08, 0.21]),
    part(geometries.torus, carabinerM, [0, 0.06, -0.14], [0.046, 0.046, 0.09]),
  );
  rig.torso.add(
    part(geometries.box, harnessM, [0.09, 0.21, 0], [0.052, 0.37, 0.23]),
    part(geometries.box, harnessM, [-0.09, 0.21, 0], [0.052, 0.37, 0.23]),
    part(geometries.box, cordStripe, [0, 0.23, 0], [0.33, 0.05, 0.228]),
  );
  rig.headTop.add(
    part(geometries.torus, mat(0xd82828), [0, -0.08, 0.01], [0.165, 0.165, 0.085], [HALF_PI, 0, 0]),
    part(geometries.cone, mat(0xd82828), [0.04, -0.08, -0.19], [0.035, 0.14, 0.02], [-1.1, 0, 0.25]),
    part(geometries.cone, mat(0xd82828), [-0.04, -0.08, -0.19], [0.035, 0.14, 0.02], [-1.1, 0, -0.25]),
  );

  // Oversized grabbing hands reaching downward
  const handSkin = mat(0x7ea47a, { roughness: 0.56 });
  const grabHands = [rig.handLeft, rig.handRight].map((hand, idx) => {
    const side = idx === 0 ? 1 : -1;
    hand.scale.setScalar(1.68);
    const fingers = group([0, -0.04, 0.02]);
    for (let f = -1; f <= 1; f += 1) {
      fingers.add(
        part(geometries.cyl, handSkin, [f * 0.024, -0.035, 0.015], [0.011, 0.058, 0.011], [0.42, 0, f * -0.16]),
      );
    }
    fingers.add(
      part(geometries.cyl, handSkin, [side * -0.036, -0.02, 0.02], [0.011, 0.048, 0.011], [0.3, 0, side * 0.48]),
    );
    hand.add(fingers);
    return fingers;
  });

  const anchors = makeAnchors(root, {
    mouthParent: rig.head,
    mouthPos: [0, 0.09, 0.18],
    headParent: diverPivot,
    headPos: [0, 0.62, 0],
    centerParent: diverPivot,
    centerPos: [0, 0, 0.12],
  });
  anchors.hand = anchorAt(rig.handLeft, [0, -0.08, 0.03]);
  anchors.muzzle = anchorAt(topAnchor, [0, 0, 0]);

  return {
    root,
    height: 1.76,
    anchors,
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      if (c.dying) {
        const p = T.MathUtils.clamp(c.frame ?? 0.85, 0, 1);
        // Elastic snap retraction upward on finish/death
        const y = T.MathUtils.lerp(DIVE_Y, 1.5, p * p);
        diverPivot.position.y = y;
        diverPivot.rotation.z = p * 0.5;
        const len = Math.max(0.08, cordTopY - y);
        elasticCord.position.y = y + len * 0.5;
        elasticCord.scale.y = len;
        return;
      }

      const dive = c.attacking || c.casting ? Math.sin(c.frame * Math.PI) : 0;
      const bounce = Math.sin(c.time * 4.8) * 0.075;
      const y = Math.max(0.66, DIVE_Y + bounce - dive * 0.18);

      diverPivot.position.y = y;
      diverPivot.rotation.z = Math.sin(c.time * 2.6) * 0.08;
      diverPivot.rotation.y = Math.cos(c.time * 2.1) * 0.1;

      // Dynamically stretch elastic bungee cord between topAnchor and harness
      const cordLen = Math.max(0.1, cordTopY - (y + 0.04));
      elasticCord.position.y = y + 0.04 + cordLen * 0.5;
      elasticCord.scale.set(0.02 * (1 - dive * 0.18), cordLen, 0.02 * (1 - dive * 0.18));

      // Reaching downward arms + snapping grab fingers + splayed legs
      rig.leftArm.rotation.set(-2.85 + dive * 0.2, 0, 0.2 - dive * 0.14);
      rig.rightArm.rotation.set(-2.85 + dive * 0.2, 0, -0.2 + dive * 0.14);
      grabHands[0].rotation.x = dive * 0.75 + Math.sin(c.time * 6) * 0.15;
      grabHands[1].rotation.x = dive * 0.75 + Math.sin(c.time * 6 + 0.5) * 0.15;
      rig.leftLeg.rotation.set(0.12 + Math.sin(c.time * 5) * 0.14, 0, 0.16);
      rig.rightLeg.rotation.set(-0.18 - Math.sin(c.time * 5) * 0.14, 0, -0.16);
      rig.head.rotation.x = -0.28 - dive * 0.2;
      rig.jaw.rotation.x = 0.2 + dive * 0.22;
    },
  };
}

/* ============================================================================
 * 14. classic-ladder-zombie (扶梯僵尸)
 * ========================================================================== */
function buildLadderZombie(initEntity) {
  const root = group();
  const plaidBase = 0xc2382b;
  const plaidCheck = 0x6e1a18;
  const plaidTan = 0xe4a86b;

  const rig = buildZombieHumanoid({
    skinColor: 0x7ca278,
    coatColor: plaidBase,
    pantsColor: 0x2f4d73,
    shirtColor: plaidTan,
    tieColor: null,
    bulk: 1.08,
  });
  root.add(rig.root);

  // Plaid workman shirt stripes & tool belt
  const checkM = mat(plaidCheck, { roughness: 0.66 });
  const tanM = mat(plaidTan, { roughness: 0.64 });
  const beltM = mat(0x4b3220, { roughness: 0.65 });
  const buckleM = metalMat(0xdcb448, 0.25, 0.84);

  rig.torso.add(
    part(geometries.box, checkM, [0, 0.28, 0], [0.352, 0.045, 0.232]),
    part(geometries.box, checkM, [0, 0.16, 0], [0.352, 0.045, 0.232]),
    part(geometries.box, tanM, [0.095, 0.21, 0], [0.036, 0.382, 0.234]),
    part(geometries.box, tanM, [-0.095, 0.21, 0], [0.036, 0.382, 0.234]),
    part(geometries.box, beltM, [0, 0.05, 0.005], [0.36, 0.058, 0.238]),
    part(geometries.box, buckleM, [0, 0.05, 0.128], [0.065, 0.052, 0.018]),
  );

  // Backwards workman cap (visor pointing -Z!) & thick mustache
  const capRed = mat(0xc82b28, { roughness: 0.52 });
  const capWhite = mat(0xf2efe6, { roughness: 0.55 });
  const capGroup = group([0, -0.055, 0]);
  capGroup.add(
    part(geometries.dome, capRed, [0, 0, 0], [0.176, 0.145, 0.178]),
    part(geometries.box, capWhite, [0, 0.055, 0.135], [0.15, 0.075, 0.08], [-0.25, 0, 0]),
    part(geometries.box, capRed, [0, 0.012, -0.2], [0.17, 0.022, 0.12], [0.1, 0, 0]),
    part(geometries.lowSphere, capWhite, [0, 0.148, 0], [0.02, 0.016, 0.02]),
  );
  rig.headTop.add(capGroup);
  addMustache(rig.head, 0x3b261b, 1.12);

  // Tall 3D metalMat two-rail multi-rung aluminum ladder carried in front
  const ladderGroup = group([0, 0.72, 0.31], [-0.14, 0, 0]);
  const alumMat = metalMat(0xd2dde6, 0.22, 0.88);
  const footRubber = mat(0xd83228, { roughness: 0.65 });

  for (const side of [-1, 1]) {
    ladderGroup.add(
      part(geometries.box, alumMat, [side * 0.19, 0, 0], [0.036, 1.32, 0.056]),
      part(geometries.box, footRubber, [side * 0.19, -0.665, 0], [0.046, 0.045, 0.066]),
      part(geometries.box, footRubber, [side * 0.19, 0.665, 0], [0.046, 0.045, 0.066]),
    );
  }
  for (let r = 0; r < 6; r += 1) {
    const ry = -0.5 + r * 0.2;
    ladderGroup.add(
      part(geometries.cyl, alumMat, [0, ry, 0], [0.016, 0.36, 0.016], [0, 0, HALF_PI]),
    );
  }
  root.add(ladderGroup);

  let armorFlag = !(hasShieldPool(initEntity) && (initEntity.shield ?? 1) <= 0);
  ladderGroup.visible = armorFlag;

  const anchors = makeAnchors(root, {
    mouthParent: rig.head,
    mouthPos: [0, 0.09, 0.18],
    headParent: rig.headTop,
    headPos: [0, 0.19, 0],
    centerParent: rig.torso,
    centerPos: [0, 0.2, 0.08],
  });
  anchors.hand = anchorAt(rig.handRight, [0, -0.06, 0.03]);
  anchors.muzzle = anchorAt(ladderGroup, [0, 0.66, 0]);

  return {
    root,
    height: 1.4,
    anchors,
    setArmorVisible(visible) {
      armorFlag = Boolean(visible);
    },
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      ladderGroup.visible = !armorLost(armorFlag, c.entity);
      animateHumanoid(rig, ctx, { walkSpeed: 5.0 });
      if (c.dying) {
        const p = T.MathUtils.clamp(c.frame ?? 0.85, 0, 1);
        ladderGroup.rotation.x = -0.14 - p * 1.35;
        ladderGroup.position.y = 0.72 * (1 - p * 0.82);
        return;
      }

      if (ladderGroup.visible) {
        const bob = c.moving ? Math.abs(Math.sin(c.time * 5.0)) * 0.04 : Math.sin(c.time * 2.1) * 0.014;
        if (c.attacking || c.casting) {
          // Slamming / placing the aluminum ladder forward
          const slam = Math.sin(c.frame * Math.PI);
          ladderGroup.position.set(0, 0.72 + slam * 0.14, 0.31 + slam * 0.14);
          ladderGroup.rotation.set(-0.14 + slam * 0.65, 0, 0);
          rig.leftArm.rotation.set(-1.35 + slam * 0.45, 0, 0.08);
          rig.rightArm.rotation.set(-1.35 + slam * 0.45, 0, -0.08);
        } else {
          ladderGroup.position.set(0, 0.72 + bob, 0.31);
          ladderGroup.rotation.set(-0.14 + Math.sin(c.time * 3.2) * 0.03, 0, Math.sin(c.time * 2.5) * 0.03);
          // Hands grip the left & right ladder rails
          rig.leftArm.rotation.set(-1.14, 0, 0.04);
          rig.rightArm.rotation.set(-1.14, 0, -0.04);
        }
      }
    },
  };
}

/* ============================================================================
 * 15. classic-catapult-zombie (投石车僵尸)
 * ========================================================================== */
function makeBasketball(radius = 0.105) {
  const ball = group();
  const orangeM = mat(0xe86418, { roughness: 0.44, metalness: 0.04 });
  const seamM = mat(0x1f1d1b, { roughness: 0.7 });
  ball.add(
    part(geometries.sphere, orangeM, [0, 0, 0], [radius, radius, radius]),
    part(geometries.torus, seamM, [0, 0, 0], [radius * 0.99, radius * 0.99, radius * 0.08]),
    part(geometries.torus, seamM, [0, 0, 0], [radius * 0.99, radius * 0.99, radius * 0.08], [HALF_PI, 0, 0]),
    part(geometries.torus, seamM, [0, 0, 0], [radius * 0.99, radius * 0.99, radius * 0.08], [0, HALF_PI, 0]),
  );
  return ball;
}

function buildCatapultZombie(initEntity) {
  const root = group();
  const vehicle = group();
  root.add(vehicle);

  const timberM = mat(0x6e4b2c, { roughness: 0.72 });
  const darkIron = metalMat(0x46505c, 0.36, 0.78);
  const brightSteel = metalMat(0xb6c3cf, 0.24, 0.86);
  const cabMetal = mat(0x566473, { roughness: 0.45, metalness: 0.35 });

  // 4 spinning wheels at y = 0
  const wheelR = 0.155;
  const wheelPositions = [
    [-0.36, wheelR, 0.38],
    [0.36, wheelR, 0.38],
    [-0.36, wheelR, -0.36],
    [0.36, wheelR, -0.36],
  ];
  const wheels = wheelPositions.map(([wx, wy, wz]) => {
    const w = buildRubberWheel(wheelR, 0.088, 0xa8b5c2);
    w.position.set(wx, wy, wz);
    vehicle.add(w);
    return w;
  });

  // Heavy timber & steel siege chassis frame
  const chassis = group();
  vehicle.add(chassis);
  chassis.add(
    part(geometries.box, timberM, [-0.24, 0.2, 0.02], [0.1, 0.11, 1.12]),
    part(geometries.box, timberM, [0.24, 0.2, 0.02], [0.1, 0.11, 1.12]),
    part(geometries.box, timberM, [0, 0.2, 0.52], [0.62, 0.11, 0.1]),
    part(geometries.box, timberM, [0, 0.2, -0.48], [0.62, 0.11, 0.1]),
    part(geometries.box, darkIron, [0, 0.17, 0.02], [0.46, 0.05, 0.94]),
    part(geometries.box, darkIron, [0, 0.21, 0.6], [0.66, 0.08, 0.06]),
  );

  // Front-right cockpit cab with operator zombie (+Z, offset slightly -X so arm clears cleanly)
  const cab = group([-0.13, 0.23, 0.16]);
  cab.add(
    part(geometries.box, cabMetal, [0, 0.14, 0], [0.34, 0.24, 0.42]),
    part(geometries.box, darkIron, [-0.15, 0.42, 0.15], [0.035, 0.34, 0.035]),
    part(geometries.box, darkIron, [0.15, 0.42, 0.15], [0.035, 0.34, 0.035]),
    part(geometries.box, cabMetal, [0, 0.6, 0.02], [0.38, 0.045, 0.44], [0.1, 0, 0]),
  );
  const leverPivot = group([0.12, 0.26, 0.12]);
  leverPivot.add(
    part(geometries.cyl, brightSteel, [0, 0.11, 0], [0.014, 0.22, 0.014]),
    part(geometries.lowSphere, mat(0xd62b2b), [0, 0.22, 0], [0.028, 0.028, 0.028]),
  );
  cab.add(leverPivot);
  chassis.add(cab);

  const operator = buildZombieHumanoid({
    skinColor: 0x7ba177,
    coatColor: 0x455364,
    pantsColor: 0x2c3746,
    shirtColor: 0xd4ccba,
    tieColor: 0xb83030,
    scale: 0.72,
  });
  operator.root.position.set(-0.13, 0.19, 0.12);
  operator.leftLeg.rotation.x = -1.25;
  operator.rightLeg.rotation.x = -1.25;
  operator.headTop.add(
    part(geometries.dome, mat(0x2e6b3e), [0, -0.06, 0.01], [0.175, 0.13, 0.18]),
    part(geometries.box, mat(0x2e6b3e), [0, -0.05, 0.17], [0.16, 0.022, 0.09]),
  );
  chassis.add(operator.root);

  // Side ammo tray loaded with spare orange 3D basketballs (+X side)
  const ammoTray = group([0.22, 0.3, 0.14]);
  ammoTray.add(part(geometries.box, darkIron, [0, -0.02, 0], [0.22, 0.06, 0.48]));
  const spare1 = makeBasketball(0.088);
  spare1.position.set(0, 0.075, 0.11);
  const spare2 = makeBasketball(0.088);
  spare2.position.set(0, 0.075, -0.11);
  ammoTray.add(spare1, spare2);
  chassis.add(ammoTray);

  // Rear A-frame stanchions + articulated overhead throwing arm + basket + basketball
  const stanchionX = 0.16;
  chassis.add(
    part(geometries.box, timberM, [stanchionX - 0.14, 0.48, -0.26], [0.075, 0.56, 0.1], [0.16, 0, 0]),
    part(geometries.box, timberM, [stanchionX + 0.14, 0.48, -0.26], [0.075, 0.56, 0.1], [0.16, 0, 0]),
    part(geometries.cyl, darkIron, [stanchionX, 0.72, -0.3], [0.045, 0.38, 0.045], [0, 0, HALF_PI]),
  );

  // Throwing arm pivot: rotation.x = 0 holds arm coiled up-and-back; +rotation.x hurls forward (+Z)!
  const armPivot = group([stanchionX, 0.72, -0.3]);
  chassis.add(armPivot);

  armPivot.add(
    part(geometries.box, timberM, [0, 0.38, -0.08], [0.075, 0.82, 0.085], [-0.22, 0, 0]),
    part(geometries.box, darkIron, [0, 0.05, 0.04], [0.11, 0.12, 0.14]),
  );
  const basketGroup = group([0, 0.78, -0.18]);
  basketGroup.add(
    part(geometries.cyl, darkIron, [0, 0, 0], [0.14, 0.09, 0.14]),
    part(geometries.torus, brightSteel, [0, 0.042, 0], [0.138, 0.138, 0.07], [HALF_PI, 0, 0]),
  );
  const loadedBall = makeBasketball(0.105);
  loadedBall.position.set(0, 0.075, 0);
  basketGroup.add(loadedBall);
  armPivot.add(basketGroup);

  const anchors = makeAnchors(root, {
    mouthParent: basketGroup,
    mouthPos: [0, 0.12, 0.06],
    headParent: operator.headTop,
    headPos: [0, 0.18, 0],
    centerParent: chassis,
    centerPos: [0, 0.55, 0],
  });
  anchors.hand = anchorAt(operator.handRight, [0, -0.06, 0.03]);
  anchors.muzzle = anchorAt(basketGroup, [0, 0.075, 0]);

  return {
    root,
    height: 1.56,
    anchors,
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      if (c.dying) {
        const p = T.MathUtils.clamp(c.frame ?? 0.85, 0, 1);
        vehicle.rotation.z = -p * 0.32;
        armPivot.rotation.x = p * 1.45;
        chassis.position.y = -p * 0.06;
        return;
      }
      vehicle.rotation.set(0, 0, 0);
      chassis.position.y = Math.sin(c.time * 18) * 0.005;

      if (c.moving) {
        const spin = c.time * 6.5;
        for (const w of wheels) w.rotation.x = spin;
      }

      if (c.attacking || c.casting) {
        // Wind back (<0.32), violently hurl forward (0.32..0.58), spring recoil & reload (>0.58)
        const f = T.MathUtils.clamp(c.frame, 0, 1);
        let armAngle = 0;
        if (f < 0.32) {
          armAngle = -0.38 * T.MathUtils.smoothstep(f, 0, 0.32);
          loadedBall.visible = true;
          loadedBall.scale.setScalar(1);
        } else if (f < 0.58) {
          const hurl = T.MathUtils.smoothstep(f, 0.32, 0.56);
          armAngle = T.MathUtils.lerp(-0.38, 1.48, hurl);
          loadedBall.visible = f < 0.5;
        } else {
          const rec = T.MathUtils.smoothstep(f, 0.58, 1);
          armAngle = T.MathUtils.lerp(1.48, 0, rec);
          loadedBall.visible = f > 0.78;
          loadedBall.scale.setScalar(T.MathUtils.clamp((f - 0.78) / 0.2, 0.1, 1));
        }
        armPivot.rotation.x = armAngle;
        leverPivot.rotation.x = Math.sin(f * Math.PI) * 0.65;
        chassis.rotation.x = f >= 0.32 && f < 0.65 ? -0.07 * Math.sin(((f - 0.32) / 0.33) * Math.PI) : 0;
        operator.rightArm.rotation.set(-1.1 + Math.sin(f * Math.PI) * 0.5, -0.2, -0.1);
      } else {
        armPivot.rotation.x = Math.sin(c.time * 2.4) * 0.05;
        loadedBall.visible = true;
        loadedBall.scale.setScalar(1);
        leverPivot.rotation.x = 0;
        chassis.rotation.x = 0;
        operator.rightArm.rotation.set(-0.95, -0.2, -0.1);
        operator.leftArm.rotation.set(-0.95, 0.15, 0.1);
        operator.head.rotation.y = Math.sin(c.time * 2.0) * 0.12;
      }
    },
  };
}

/* ============================================================================
 * 16. classic-gargantuar (巨人僵尸)
 * ========================================================================== */
function buildGargantuar(initEntity) {
  const root = group();
  const titan = group();
  root.add(titan);

  const skinM = mat(0x729669, { roughness: 0.58 });
  const darkSkinM = mat(0x516e4a, { roughness: 0.66 });
  const pantsM = mat(0x2e3b4e, { roughness: 0.7 });
  const leatherM = mat(0x4a3121, { roughness: 0.62 });
  const ironM = metalMat(0x737f8c, 0.32, 0.82);
  const fierceEye = glowMat(0xffd028, 1.55);
  const toothM = mat(0xf0e5b8, { roughness: 0.32 });
  const wrapM = mat(0xd8d0be, { roughness: 0.76 });

  // Heavy titan pelvis & stomping legs (feet at y = 0)
  const pelvis = group([0, 0.66, 0]);
  titan.add(pelvis);
  pelvis.add(
    part(geometries.box, pantsM, [0, 0.02, 0], [0.54, 0.22, 0.36]),
    part(geometries.box, leatherM, [0, 0.11, 0.01], [0.56, 0.085, 0.38]),
    part(geometries.box, ironM, [0, 0.11, 0.2], [0.12, 0.1, 0.035]),
  );

  const legs = [-1, 1].map((side) => {
    const leg = group([side * 0.21, -0.03, 0]);
    leg.add(
      part(geometries.cyl, pantsM, [0, -0.22, 0], [0.145, 0.38, 0.145]),
      part(geometries.cyl, skinM, [0, -0.45, 0], [0.12, 0.28, 0.12]),
      // Shredded pant cuff & heavy giant boot/foot
      part(geometries.torus, pantsM, [0, -0.37, 0], [0.132, 0.132, 0.09], [HALF_PI, 0, 0]),
      part(geometries.box, leatherM, [0, -0.57, 0.06], [0.22, 0.12, 0.34]),
    );
    pelvis.add(leg);
    return leg;
  });

  // Colossal ~1.95m hunched muscular torso + tattered X-harness
  const torso = group([0, 0.12, 0], [0.28, 0, 0]);
  pelvis.add(torso);
  torso.add(
    part(geometries.sphere, skinM, [0, 0.34, 0.02], [0.38, 0.36, 0.29]),
    part(geometries.sphere, skinM, [0, 0.66, 0.04], [0.52, 0.36, 0.37]),
    // Massive hunchback trapezius muscle mound
    part(geometries.sphere, darkSkinM, [0, 0.82, -0.09], [0.42, 0.26, 0.32]),
    // Tattered dark shirt remnants & leather X-harness with iron ring
    part(geometries.box, leatherM, [0, 0.56, 0.34], [0.66, 0.075, 0.04], [0, 0, 0.54]),
    part(geometries.box, leatherM, [0, 0.56, 0.34], [0.66, 0.075, 0.04], [0, 0, -0.54]),
    part(geometries.torus, ironM, [0, 0.56, 0.365], [0.085, 0.085, 0.085]),
    part(geometries.box, leatherM, [0.2, 0.58, -0.34], [0.075, 0.54, 0.04], [0, 0, -0.22]),
    part(geometries.box, leatherM, [-0.2, 0.58, -0.34], [0.075, 0.54, 0.04], [0, 0, 0.22]),
  );

  // Fierce head recessed forward into massive hunched shoulders
  const head = group([0, 0.88, 0.26], [-0.22, 0, 0]);
  torso.add(head);
  head.add(
    part(geometries.sphere, skinM, [0, 0.14, 0], [0.21, 0.22, 0.21]),
    part(geometries.box, darkSkinM, [0, 0.2, 0.17], [0.3, 0.068, 0.1], [0.16, 0, 0]),
    part(geometries.lowSphere, fierceEye, [0.078, 0.165, 0.185], [0.042, 0.036, 0.025]),
    part(geometries.lowSphere, fierceEye, [-0.078, 0.165, 0.185], [0.038, 0.032, 0.025]),
    part(geometries.torus, leatherM, [0, 0.23, 0], [0.2, 0.2, 0.07], [HALF_PI, 0, 0]),
  );
  const jaw = group([0, 0.03, 0.09]);
  jaw.add(
    part(geometries.box, darkSkinM, [0, -0.02, 0.08], [0.25, 0.095, 0.17]),
    part(geometries.cone, toothM, [0.082, 0.048, 0.15], [0.022, 0.068, 0.022]),
    part(geometries.cone, toothM, [-0.082, 0.048, 0.15], [0.022, 0.068, 0.022]),
  );
  head.add(jaw);

  // Mini 3D Imp in wicker basket strapped to Gargantuar's back!
  const basket = group([0, 0.64, -0.44], [-0.24, 0, 0]);
  const wickerM = mat(0x916336, { roughness: 0.78 });
  const wickerBand = mat(0x63401f, { roughness: 0.75 });
  basket.add(
    part(geometries.cyl, wickerM, [0, 0, 0], [0.19, 0.36, 0.17]),
    part(geometries.torus, wickerBand, [0, 0.17, 0], [0.192, 0.192, 0.075], [HALF_PI, 0, 0]),
    part(geometries.torus, wickerBand, [0, -0.05, 0], [0.185, 0.185, 0.065], [HALF_PI, 0, 0]),
  );
  const miniImp = group([0, 0.2, 0]);
  miniImp.add(
    part(geometries.sphere, mat(0x88b37e), [0, 0.08, 0], [0.115, 0.12, 0.11]),
    part(geometries.box, mat(0x526e4c), [0, 0.015, 0.06], [0.12, 0.045, 0.08]),
    part(geometries.box, toothM, [0.02, 0.035, 0.1], [0.02, 0.024, 0.014]),
    // Tiny Imp hands gripping basket rim
    part(geometries.lowSphere, mat(0x88b37e), [0.13, -0.02, 0.11], [0.034, 0.03, 0.034]),
    part(geometries.lowSphere, mat(0x88b37e), [-0.13, -0.02, 0.11], [0.034, 0.03, 0.034]),
  );
  buildEyes(miniImp, { y: 0.1, z: 0.098, spread: 0.048, size: 0.03, scleraColor: 0xf9f5c8 });
  basket.add(miniImp);
  torso.add(basket);

  // Massive muscular arms (Left: +X, Right: -X holding utility-pole club)
  const makeTitanArm = (side) => {
    const arm = group([side * 0.56, 0.68, 0.06], [-0.88, 0, side * 0.14]);
    arm.add(
      part(geometries.sphere, skinM, [0, 0, 0], [0.19, 0.19, 0.19]),
      part(geometries.cyl, skinM, [0, -0.24, 0], [0.145, 0.42, 0.145]),
      part(geometries.cyl, darkSkinM, [0, -0.54, 0.03], [0.155, 0.38, 0.155], [-0.25, 0, 0]),
      part(geometries.cyl, wrapM, [0, -0.62, 0.05], [0.162, 0.16, 0.162], [-0.25, 0, 0]),
    );
    const hand = group([0, -0.74, 0.08]);
    hand.add(part(geometries.sphere, skinM, [0, 0, 0], [0.13, 0.12, 0.12]));
    arm.add(hand);
    torso.add(arm);
    return { arm, hand };
  };
  const leftArm = makeTitanArm(1);
  const rightArm = makeTitanArm(-1);

  // Huge wooden utility-pole club with transformer drum, crossarm, glass insulators & dangling wires
  const poleClub = group([0, -0.02, 0.04], [HALF_PI - 0.25, 0, 0.12]);
  const poleWood = mat(0x6e4727, { roughness: 0.78 });
  const transMetal = metalMat(0x6c7a86, 0.34, 0.8);
  const insulatorGlass = glassMat(0x7beeff, 0.72);
  const wireDark = mat(0x1b1e22, { roughness: 0.6 });

  poleClub.add(
    // Main heavy telephone pole timber
    part(geometries.cyl, poleWood, [0, 0.48, 0], [0.095, 1.48, 0.095]),
    part(geometries.torus, ironM, [0, 0.2, 0], [0.1, 0.1, 0.08], [HALF_PI, 0, 0]),
    part(geometries.torus, ironM, [0, 0.92, 0], [0.1, 0.1, 0.08], [HALF_PI, 0, 0]),
    // Wooden crossarm + 4 glowing cyan glass insulators
    part(geometries.box, poleWood, [0, 1.04, 0.09], [0.58, 0.075, 0.075]),
    part(geometries.cyl, insulatorGlass, [-0.22, 1.1, 0.09], [0.024, 0.07, 0.024]),
    part(geometries.cyl, insulatorGlass, [-0.09, 1.1, 0.09], [0.024, 0.07, 0.024]),
    part(geometries.cyl, insulatorGlass, [0.09, 1.1, 0.09], [0.024, 0.07, 0.024]),
    part(geometries.cyl, insulatorGlass, [0.22, 1.1, 0.09], [0.024, 0.07, 0.024]),
    // High-voltage cylindrical transformer drum + hazard band + broken wires
    part(geometries.cyl, transMetal, [-0.16, 0.76, -0.11], [0.115, 0.3, 0.115]),
    part(geometries.torus, mat(0xf5c324), [-0.16, 0.76, -0.11], [0.118, 0.118, 0.07], [HALF_PI, 0, 0]),
    part(geometries.cyl, wireDark, [0.23, 0.98, 0.16], [0.01, 0.28, 0.01], [0.55, 0, 0.35]),
    part(geometries.cyl, wireDark, [-0.23, 0.96, 0.15], [0.01, 0.25, 0.01], [0.45, 0, -0.4]),
  );
  rightArm.hand.add(poleClub);

  const anchors = makeAnchors(root, {
    mouthParent: head,
    mouthPos: [0, 0.08, 0.24],
    headParent: head,
    headPos: [0, 0.34, 0],
    centerParent: torso,
    centerPos: [0, 0.54, 0.08],
  });
  anchors.hand = anchorAt(poleClub, [0, 1.12, 0]);
  anchors.muzzle = anchorAt(miniImp, [0, 0.08, 0]);

  return {
    root,
    height: 1.98,
    anchors,
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      if (c.dying) {
        const p = T.MathUtils.clamp(c.frame ?? 0.85, 0, 1);
        titan.rotation.x = -p * 1.24;
        titan.position.y = -p * 0.12;
        return;
      }
      titan.rotation.set(0, 0, 0);
      titan.position.set(0, 0, 0);

      const stomp = c.moving ? c.time * 3.8 : c.time * 1.7;
      const stride = c.moving ? 0.42 : 0;
      pelvis.position.y = 0.66 + (c.moving ? Math.abs(Math.sin(stomp)) * 0.065 : Math.sin(stomp) * 0.02);
      pelvis.rotation.z = c.moving ? Math.sin(stomp) * 0.075 : 0;
      legs[0].rotation.x = -Math.sin(stomp) * stride;
      legs[1].rotation.x = Math.sin(stomp) * stride;

      // Imp bouncing excitedly in back basket
      miniImp.position.y = 0.2 + Math.abs(Math.sin(c.time * 5.8)) * 0.045;
      miniImp.rotation.y = Math.sin(c.time * 3.1) * 0.28;

      if (c.attacking || c.casting) {
        // Colossal overhead utility-pole smash!
        const f = T.MathUtils.clamp(c.frame, 0, 1);
        let armX = -0.95;
        let torsoLean = 0.28;
        if (f < 0.42) {
          const wind = T.MathUtils.smoothstep(f, 0, 0.42);
          armX = T.MathUtils.lerp(-0.95, -2.55, wind);
          torsoLean = 0.28 - wind * 0.22;
        } else {
          const smash = T.MathUtils.smoothstep(f, 0.42, 0.72);
          const recover = T.MathUtils.smoothstep(f, 0.78, 1);
          armX = T.MathUtils.lerp(-2.55, -0.32, smash) * (1 - recover) + -0.95 * recover;
          torsoLean = T.MathUtils.lerp(0.06, 0.56, smash) * (1 - recover) + 0.28 * recover;
        }
        torso.rotation.x = torsoLean;
        torso.rotation.y = Math.sin(f * Math.PI) * 0.18;
        rightArm.arm.rotation.set(armX, 0.12, -0.16);
        leftArm.arm.rotation.set(-0.75 + Math.sin(f * Math.PI) * 0.35, 0, 0.28);
        jaw.rotation.x = 0.28;
      } else {
        torso.rotation.x = 0.28 + Math.sin(stomp) * 0.04;
        torso.rotation.y = Math.sin(stomp * 0.8) * 0.06;
        rightArm.arm.rotation.set(-0.95 + Math.sin(stomp) * (c.moving ? 0.18 : 0.05), 0.1, -0.18);
        leftArm.arm.rotation.set(-0.82 - Math.sin(stomp) * (c.moving ? 0.24 : 0.06), 0, 0.22);
        jaw.rotation.x = 0.08 + Math.max(0, Math.sin(c.time * 2.4)) * 0.12;
      }
    },
  };
}

/* ============================================================================
 * 17. classic-dr-zomboss (僵王博士及僵王机甲)
 * ========================================================================== */
function buildDrZomboss(initEntity) {
  const root = group();
  const mech = group();
  root.add(mech);

  const darkSteel = metalMat(0x3b4351, 0.32, 0.84);
  const armorPlate = metalMat(0x566273, 0.28, 0.82);
  const chromePiston = metalMat(0xd6e2ee, 0.18, 0.92);
  const zombossPurple = mat(0x6e2ca8, { roughness: 0.34, metalness: 0.28 });
  const hazardYellow = mat(0xf4c124, { roughness: 0.38 });
  const hydraulicEye = glowMat(0xffd426, 1.75);
  const furnaceCore = glowMat(0xff591c, 1.9);
  const domeGlass = glassMat(0x9cecff, 0.36);

  // Heavy bipedal mech hip chassis & stomping walker legs (feet at y = 0)
  const pelvis = group([0, 0.72, 0]);
  mech.add(pelvis);
  pelvis.add(
    part(geometries.box, darkSteel, [0, 0.02, 0], [0.64, 0.22, 0.42]),
    part(geometries.box, zombossPurple, [0, 0.04, 0.22], [0.34, 0.16, 0.06]),
    part(geometries.cyl, chromePiston, [0, 0.02, 0], [0.11, 0.72, 0.11], [0, 0, HALF_PI]),
  );

  const mechLegs = [-1, 1].map((side) => {
    const leg = group([side * 0.28, -0.02, 0]);
    leg.add(
      // Hydraulic hip joint & armored thigh
      part(geometries.sphere, armorPlate, [0, 0, 0], [0.14, 0.14, 0.14]),
      part(geometries.box, darkSteel, [0, -0.2, 0], [0.2, 0.34, 0.24]),
      part(geometries.cyl, chromePiston, [side * 0.08, -0.2, 0.11], [0.028, 0.3, 0.028]),
      // Knee shield & heavy crusher shin
      part(geometries.box, zombossPurple, [0, -0.36, 0.11], [0.22, 0.14, 0.1]),
      part(geometries.box, armorPlate, [0, -0.5, -0.01], [0.23, 0.28, 0.27]),
      // 3-toed industrial stomping mech foot resting at y = 0
      part(geometries.box, darkSteel, [0, -0.65, 0.05], [0.28, 0.1, 0.38]),
      part(geometries.box, hazardYellow, [0.09, -0.66, 0.25], [0.07, 0.08, 0.09]),
      part(geometries.box, hazardYellow, [0, -0.66, 0.26], [0.07, 0.08, 0.1]),
      part(geometries.box, hazardYellow, [-0.09, -0.66, 0.25], [0.07, 0.08, 0.09]),
    );
    pelvis.add(leg);
    return leg;
  });

  // Colossal ~2.20m Zombot skull-mech torso + glowing yellow hydraulic eyes + furnace jaw
  const torso = group([0, 0.14, 0], [0.08, 0, 0]);
  pelvis.add(torso);
  torso.add(
    part(geometries.box, darkSteel, [0, 0.44, -0.02], [0.84, 0.78, 0.62]),
    part(geometries.sphere, armorPlate, [0, 0.56, 0.02], [0.46, 0.44, 0.38]),
    part(geometries.box, zombossPurple, [0, 0.78, -0.02], [0.76, 0.14, 0.56]),
    // Rear twin exhaust reactor stacks
    part(geometries.cyl, darkSteel, [0.24, 0.78, -0.34], [0.07, 0.46, 0.07], [-0.22, 0, 0]),
    part(geometries.cyl, darkSteel, [-0.24, 0.78, -0.34], [0.07, 0.46, 0.07], [-0.22, 0, 0]),
    // Glowing yellow hydraulic mech eyes + angry steel brow shutters
    part(geometries.cyl, chromePiston, [0.19, 0.6, 0.3], [0.095, 0.06, 0.095], [HALF_PI, 0, 0]),
    part(geometries.cyl, chromePiston, [-0.19, 0.6, 0.3], [0.095, 0.06, 0.095], [HALF_PI, 0, 0]),
    part(geometries.lowSphere, hydraulicEye, [0.19, 0.6, 0.325], [0.076, 0.076, 0.036]),
    part(geometries.lowSphere, hydraulicEye, [-0.19, 0.6, 0.325], [0.076, 0.076, 0.036]),
    part(geometries.box, darkSteel, [0.19, 0.68, 0.34], [0.21, 0.055, 0.08], [0.1, 0, 0.28]),
    part(geometries.box, darkSteel, [-0.19, 0.68, 0.34], [0.21, 0.055, 0.08], [0.1, 0, -0.28]),
    // Recessed molten fireball reactor core inside chest/mouth
    part(geometries.sphere, furnaceCore, [0, 0.3, 0.24], [0.16, 0.14, 0.12]),
  );

  // Articulated steel mech jaw / furnace hatch
  const mechJaw = group([0, 0.22, 0.24]);
  mechJaw.add(
    part(geometries.box, armorPlate, [0, -0.02, 0.08], [0.54, 0.16, 0.2]),
    part(geometries.box, hazardYellow, [0, -0.07, 0.182], [0.5, 0.04, 0.02]),
  );
  for (let t = -2; t <= 2; t += 1) {
    mechJaw.add(part(geometries.box, chromePiston, [t * 0.095, 0.08, 0.16], [0.055, 0.055, 0.03]));
  }
  torso.add(mechJaw);

  // Articulated heavy hydraulic mech arms
  const mechArms = [-1, 1].map((side) => {
    const arm = group([side * 0.56, 0.66, 0.02], [-0.58, 0, side * -0.14]);
    arm.add(
      // Purple & steel shoulder pauldron
      part(geometries.dome, zombossPurple, [side * 0.04, 0.02, 0], [0.22, 0.2, 0.22], [0, 0, side * -0.35]),
      part(geometries.torus, chromePiston, [side * 0.04, 0.02, 0], [0.21, 0.21, 0.07], [HALF_PI, 0, side * -0.35]),
      part(geometries.cyl, darkSteel, [0, -0.22, 0], [0.11, 0.38, 0.11]),
      part(geometries.cyl, chromePiston, [side * 0.08, -0.22, 0.06], [0.028, 0.34, 0.028]),
    );
    const forearm = group([0, -0.4, 0], [-0.52, 0, 0]);
    forearm.add(
      part(geometries.box, armorPlate, [0, -0.18, 0], [0.22, 0.34, 0.24]),
      part(geometries.box, zombossPurple, [side * 0.115, -0.18, 0], [0.03, 0.26, 0.18]),
      // 3-clawed mechanical pincer hand
      part(geometries.cone, chromePiston, [0.06, -0.42, 0.05], [0.03, 0.15, 0.035], [Math.PI - 0.25, 0, 0]),
      part(geometries.cone, chromePiston, [-0.06, -0.42, 0.05], [0.03, 0.15, 0.035], [Math.PI - 0.25, 0, 0]),
      part(geometries.cone, chromePiston, [0, -0.42, -0.06], [0.032, 0.14, 0.035], [Math.PI + 0.25, 0, 0]),
    );
    arm.add(forearm);
    torso.add(arm);
    return { arm, forearm, side };
  });

  // Transparent glassMat dome cockpit on top with big-brained Dr. Zomboss piloting inside!
  const cockpit = group([0, 0.86, 0.02]);
  torso.add(cockpit);
  cockpit.add(
    part(geometries.cyl, darkSteel, [0, 0.02, 0], [0.34, 0.07, 0.34]),
    part(geometries.torus, chromePiston, [0, 0.055, 0], [0.335, 0.335, 0.085], [HALF_PI, 0, 0]),
    // Glowing cockpit control console & twin joysticks
    part(geometries.box, darkSteel, [0, 0.11, 0.18], [0.28, 0.12, 0.1], [-0.35, 0, 0]),
    part(geometries.box, glowMat(0x38ff9c, 1.3), [-0.06, 0.14, 0.16], [0.08, 0.05, 0.02], [-0.35, 0, 0]),
    part(geometries.box, glowMat(0xff425c, 1.3), [0.06, 0.14, 0.16], [0.08, 0.05, 0.02], [-0.35, 0, 0]),
  );

  // Dr. Zomboss pilot inside dome (white lab coat + zombie head + huge pink-violet brain!)
  const pilot = group([0, 0.05, -0.03]);
  const labCoat = mat(0xf2f0eb, { roughness: 0.52 });
  const zSkin = mat(0x88ab82, { roughness: 0.55 });
  const brainMat = mat(0xd87ca8, { roughness: 0.42, emissive: 0x3b1029, emissiveIntensity: 0.22 });
  const brainLobe = mat(0xc56795, { roughness: 0.46 });

  pilot.add(
    part(geometries.box, labCoat, [0, 0.1, 0], [0.19, 0.18, 0.13]),
    part(geometries.box, mat(0xb8242c), [0, 0.11, 0.07], [0.032, 0.12, 0.015]),
    part(geometries.cyl, labCoat, [0.11, 0.12, 0.08], [0.026, 0.14, 0.026], [-1.1, 0, -0.15]),
    part(geometries.cyl, labCoat, [-0.11, 0.12, 0.08], [0.026, 0.14, 0.026], [-1.1, 0, 0.15]),
  );
  const pilotHead = group([0, 0.22, 0.02]);
  pilotHead.add(
    part(geometries.sphere, zSkin, [0, 0.05, 0.02], [0.086, 0.088, 0.085]),
    // Signature huge wrinkled 3D Dr. Zomboss brain!
    part(geometries.sphere, brainMat, [0.045, 0.145, -0.01], [0.098, 0.105, 0.125]),
    part(geometries.sphere, brainMat, [-0.045, 0.145, -0.01], [0.098, 0.105, 0.125]),
    part(geometries.lowSphere, brainLobe, [0.06, 0.18, 0.04], [0.065, 0.055, 0.07]),
    part(geometries.lowSphere, brainLobe, [-0.06, 0.18, 0.04], [0.065, 0.055, 0.07]),
    part(geometries.lowSphere, brainLobe, [0, 0.16, -0.09], [0.09, 0.07, 0.065]),
  );
  buildEyes(pilotHead, { y: 0.055, z: 0.095, spread: 0.036, size: 0.024, scleraColor: 0xf7f2b8, angry: true });
  pilot.add(pilotHead);
  cockpit.add(pilot);

  // Transparent glassMat dome enclosing cockpit
  cockpit.add(part(geometries.dome, domeGlass, [0, 0.055, 0], [0.335, 0.44, 0.335]));

  const anchors = makeAnchors(root, {
    mouthParent: torso,
    mouthPos: [0, 0.3, 0.38],
    headParent: cockpit,
    headPos: [0, 0.46, 0],
    centerParent: torso,
    centerPos: [0, 0.46, 0.06],
  });
  anchors.hand = anchorAt(mechArms[1].forearm, [0, -0.46, 0]);
  anchors.muzzle = anchorAt(torso, [0, 0.3, 0.38]);

  return {
    root,
    height: 2.22,
    anchors,
    update(ctx = {}) {
      const c = parseCtx(ctx, initEntity);
      if (c.dying) {
        const p = T.MathUtils.clamp(c.frame ?? 0.85, 0, 1);
        mech.rotation.x = p * 0.42;
        mech.rotation.z = -p * 0.25;
        pelvis.position.y = 0.72 - p * 0.26;
        mechJaw.rotation.x = 0.45 * p;
        return;
      }
      mech.rotation.set(0, 0, 0);

      const stomp = c.moving ? c.time * 3.4 : c.time * 1.8;
      const stride = c.moving ? 0.36 : 0;
      pelvis.position.y = 0.72 + (c.moving ? Math.abs(Math.sin(stomp)) * 0.055 : Math.sin(stomp) * 0.022);
      pelvis.rotation.z = c.moving ? Math.sin(stomp) * 0.065 : 0;
      mechLegs[0].rotation.x = -Math.sin(stomp) * stride;
      mechLegs[1].rotation.x = Math.sin(stomp) * stride;

      // Dr. Zomboss piloting inside glass dome
      pilotHead.rotation.y = Math.sin(c.time * 2.5) * 0.26;
      pilot.rotation.z = Math.sin(c.time * 3.2) * 0.07;

      if (c.attacking || c.casting) {
        // Furnace jaw drops wide open to fire burning fireball + hydraulic arms slam!
        const blast = Math.sin(c.frame * Math.PI);
        mechJaw.rotation.x = 0.1 + blast * 0.56;
        torso.rotation.x = 0.08 + blast * 0.18;
        mechArms[0].arm.rotation.set(-0.58 - blast * 0.95, 0, 0.22);
        mechArms[1].arm.rotation.set(-0.58 - blast * 0.95, 0, -0.22);
        mechArms[0].forearm.rotation.x = -0.52 + blast * 0.28;
        mechArms[1].forearm.rotation.x = -0.52 + blast * 0.28;
      } else {
        mechJaw.rotation.x = 0.04 + Math.max(0, Math.sin(c.time * 2.4)) * 0.08;
        torso.rotation.x = 0.08 + Math.sin(stomp) * 0.035;
        torso.rotation.y = Math.sin(stomp * 0.7) * 0.05;
        mechArms[0].arm.rotation.set(-0.58 + Math.sin(stomp) * (c.moving ? 0.22 : 0.06), 0, 0.14);
        mechArms[1].arm.rotation.set(-0.58 - Math.sin(stomp) * (c.moving ? 0.22 : 0.06), 0, -0.14);
        mechArms[0].forearm.rotation.x = -0.52;
        mechArms[1].forearm.rotation.x = -0.52;
      }
    },
  };
}

export const MODELS = {
  'classic-bucket-ducky': withCommonHooks(buildBucketDucky),
  'classic-backup-dancer': withCommonHooks(buildBackupDancer),
  'classic-dancing-zombie': withCommonHooks(buildDancingZombie),
  'classic-dolphin-rider': withCommonHooks(buildDolphinRider),
  'classic-snorkel': withCommonHooks(buildSnorkel),
  'classic-jack-in-the-box': withCommonHooks(buildJackInTheBox),
  'classic-zomboni': withCommonHooks(buildZomboni),
  'classic-bobsled-team': withCommonHooks(buildBobsledTeam),
  'classic-balloon-zombie': withCommonHooks(buildBalloonZombie),
  'classic-digger-zombie': withCommonHooks(buildDiggerZombie),
  'classic-pogo-zombie': withCommonHooks(buildPogoZombie),
  'classic-zombie-yeti': withCommonHooks(buildZombieYeti),
  'classic-bungee-zombie': withCommonHooks(buildBungeeZombie),
  'classic-ladder-zombie': withCommonHooks(buildLadderZombie),
  'classic-catapult-zombie': withCommonHooks(buildCatapultZombie),
  'classic-gargantuar': withCommonHooks(buildGargantuar),
  'classic-dr-zomboss': withCommonHooks(buildDrZomboss),
};

registerCharacterModels(MODELS);

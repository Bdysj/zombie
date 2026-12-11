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

// Module-cached custom geometries for specialized 3D armor, helmets, and tubes
const INFANTRY_GEOS = Object.freeze({
  coneBody: new T.CylinderGeometry(0.036, 0.132, 0.31, 16),
  coneStripe: new T.CylinderGeometry(0.066, 0.096, 0.086, 16),
  bucketBody: new T.CylinderGeometry(0.118, 0.148, 0.275, 16),
  bucketBail: new T.TorusGeometry(0.156, 0.011, 8, 20, Math.PI),
  duckyRing: new T.TorusGeometry(0.235, 0.092, 14, 26),
  helmetArch: new T.TorusGeometry(0.178, 0.014, 8, 18, Math.PI),
  faceBar: new T.TorusGeometry(0.146, 0.011, 8, 16, Math.PI * 0.86),
  glassesRim: new T.TorusGeometry(0.044, 0.0065, 8, 18),
  pigtailArc: new T.TorusGeometry(0.08, 0.024, 8, 14, Math.PI * 0.65),
});

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

// Per-model runtime metadata consumed by finalizeZombie (keyed by outer root)
const RIG_META = new WeakMap();
function setRigMeta(outer, meta) {
  const prev = RIG_META.get(outer) ?? {};
  RIG_META.set(outer, Object.assign(prev, meta));
  return RIG_META.get(outer);
}
// Lazily creates the debris + hooks pair for a model and returns an armor set.
function attachArmor(outer, pieces, entity) {
  const meta = setRigMeta(outer, {});
  meta.debris ??= createDebrisSystem(outer);
  meta.hooks ??= { onArmorDrop: null };
  meta.armor = createArmorSet(outer, meta.debris, meta.hooks, pieces, entity);
  return meta.armor;
}
function attachDebris(outer) {
  const meta = setRigMeta(outer, {});
  meta.debris ??= createDebrisSystem(outer);
  return meta.debris;
}

function wrapHumanoidRig(rig, { mouthPos = [0, 0.085, 0.185], headPos = [0, 0.045, 0], centerPos = [0, 0.2, 0.04] } = {}) {
  const outer = group();
  outer.add(rig.root);

  const mouth = group(mouthPos);
  rig.head.add(mouth);

  const head = group(headPos);
  rig.headTop.add(head);

  const center = group(centerPos);
  rig.torso.add(center);

  const hand = group([0, -0.06, 0.03]);
  rig.handRight.add(hand);

  setRigMeta(outer, { inner: rig.root, torso: rig.torso, hand });

  return {
    outer,
    inner: rig.root,
    anchors: { mouth, head, center },
  };
}

function resetRigExtras(rig) {
  rig.root.position.set(0, 0, 0);
  rig.root.rotation.set(0, 0, 0);
  rig.root.scale.setScalar(rig.baseScale ?? 1);
  if (rig.pelvis) rig.pelvis.rotation.x = 0;
  if (rig.torso) rig.torso.position.set(0, 0.04, 0);
  if (rig.leftArm) rig.leftArm.rotation.y = 0;
  if (rig.rightArm) rig.rightArm.rotation.y = 0;
  if (rig.handLeft) rig.handLeft.rotation.set(0, 0, 0);
  if (rig.handRight) rig.handRight.rotation.set(0, 0, 0);
  if (rig.leftLeg) rig.leftLeg.rotation.set(0, 0, 0);
  if (rig.rightLeg) rig.rightLeg.rotation.set(0, 0, 0);
}

function resolveCtxState(ctx = {}) {
  const t = ctx.visualTime ?? ctx.time ?? 0;
  const action = ctx.action ?? 'idle';
  const frame = ctx.frame ?? ((t * 1.45) % 1);
  const entity = ctx.entity ?? {};
  const dying = Boolean(action === 'death' || ctx.dead);
  const attacking = Boolean(
    ctx.attacking ||
      action === 'attack' ||
      action === 'battle-attack' ||
      action === 'rage-attack' ||
      entity.mode === 'bite',
  );
  const casting = Boolean(ctx.casting || action === 'cast' || action === 'skill' || entity.meleeCast);
  const moving = Boolean(
    ctx.moving ||
      action === 'walk' ||
      action === 'run' ||
      action === 'rage-walk' ||
      (!dying && !attacking && !casting && entity.mode === 'walk' && (ctx.speed ?? entity.speed ?? 0) > 0),
  );
  return { t, action, frame, entity, dying, attacking, casting, moving };
}

// ============================================================================
// Shared runtime hooks: knock-off armor debris, armor-drop events, hit flinch
// ============================================================================
const DEBRIS_GRAVITY = 5.6;
const DEBRIS_BOUNCE = 0.34;
const _spinEuler = new T.Euler();
const _spinQuat = new T.Quaternion();

// Detaches a live sub-part (cone/bucket/door/newspaper page) into the model's
// outer root at its current world pose and plays it as analytic ballistic debris
// (time-based → deterministic, freeze-safe, zero per-frame allocation). When the
// flight ends — or time rewinds (preview reuse) — the part is re-homed, hidden.
function createDebrisSystem(outer) {
  const flying = [];
  // Three serializes userData when copying the posed model for afterimages.
  const active = new WeakMap();

  function restoreRec(rec) {
    const { obj, home } = rec;
    home.parent.add(obj);
    obj.position.copy(home.pos);
    obj.quaternion.copy(home.quat);
    obj.scale.copy(home.scale);
    obj.visible = false;
    active.delete(obj);
  }

  return {
    launch(obj, time, { vel = [0, 1.25, -0.7], spin = [-5, 1.6, 2.4], rest = 0.05, life = 1.6 } = {}) {
      if (!obj?.parent || active.has(obj)) return false;
      const home = {
        parent: obj.parent,
        pos: obj.position.clone(),
        quat: obj.quaternion.clone(),
        scale: obj.scale.clone(),
      };
      obj.updateWorldMatrix(true, false);
      outer.updateWorldMatrix(true, false);
      outer.attach(obj);
      obj.visible = true;
      const vy = vel[1];
      const drop = Math.max(0, obj.position.y - rest);
      const t1 = (vy + Math.sqrt(vy * vy + 2 * DEBRIS_GRAVITY * drop)) / DEBRIS_GRAVITY;
      const vb = DEBRIS_BOUNCE * Math.max(0, DEBRIS_GRAVITY * t1 - vy);
      const rec = {
        obj,
        home,
        t0: time,
        life,
        rest,
        t1,
        vb,
        t2: (2 * vb) / DEBRIS_GRAVITY,
        p0: obj.position.clone(),
        q0: obj.quaternion.clone(),
        s0: obj.scale.clone(),
        vel: new T.Vector3(vel[0], vel[1], vel[2]),
        spin: new T.Vector3(spin[0], spin[1], spin[2]),
      };
      active.set(obj, rec);
      flying.push(rec);
      return true;
    },
    isFlying(obj) {
      return active.has(obj);
    },
    restore(obj) {
      const rec = active.get(obj);
      if (!rec) return;
      const i = flying.indexOf(rec);
      if (i >= 0) flying.splice(i, 1);
      restoreRec(rec);
    },
    get count() {
      return flying.length;
    },
    tick(time) {
      for (let i = flying.length - 1; i >= 0; i -= 1) {
        const r = flying[i];
        const age = time - r.t0;
        if (!(age >= 0) || age > r.life) {
          flying.splice(i, 1);
          restoreRec(r);
          continue;
        }
        let y;
        let travel;
        if (age < r.t1) {
          y = r.p0.y + r.vel.y * age - 0.5 * DEBRIS_GRAVITY * age * age;
          travel = age;
        } else {
          const a = Math.min(age - r.t1, r.t2);
          y = r.rest + r.vb * a - 0.5 * DEBRIS_GRAVITY * a * a;
          travel = r.t1 + a * 0.35;
        }
        const o = r.obj;
        o.position.set(r.p0.x + r.vel.x * travel, Math.max(r.rest, y), r.p0.z + r.vel.z * travel);
        _spinEuler.set(r.spin.x * travel, r.spin.y * travel, r.spin.z * travel);
        o.quaternion.copy(r.q0).multiply(_spinQuat.setFromEuler(_spinEuler));
        const fade = clamp01((r.life - age) / 0.3);
        o.scale.copy(r.s0).multiplyScalar(fade);
      }
    },
  };
}

function initialArmorVisible(entity) {
  if (!entity) return true;
  const max = entity.initialShield ?? entity.maxShield ?? 0;
  return !(max > 0 && (entity.shield ?? 1) <= 0);
}

// Knock-off-able armor set. setArmorVisible(false) after the first update
// launches every piece as tumbling debris and fires an 'armor-drop' event:
//   model.root.addEventListener('armor-drop', (e) => e.kind / e.reason / e.time)
//   model.hooks.onArmorDrop = (info) => {...}
// Dying while still armored knocks the armor off too (reason: 'death').
function createArmorSet(outer, debris, hooks, pieces, entity) {
  let visible = initialArmorVisible(entity);
  let pending = null;
  let primed = false;
  let deathDropped = false;

  const emit = (reason, time) => {
    for (const p of pieces) {
      const info = { type: 'armor-drop', kind: p.kind, reason, time, object: p.obj };
      outer.userData.armorDrops = (outer.userData.armorDrops ?? 0) + 1;
      outer.dispatchEvent(info);
      if (typeof hooks.onArmorDrop === 'function') hooks.onArmorDrop(info);
    }
  };

  return {
    get visible() {
      return visible;
    },
    // armor still mounted & shown (safe for the builder to animate it)
    worn(obj = pieces[0].obj) {
      return visible && !deathDropped && !debris.isFlying(obj);
    },
    attached(obj = pieces[0].obj) {
      return !debris.isFlying(obj);
    },
    set(v) {
      const next = Boolean(v);
      if (!next && visible && primed) pending = 'knockoff';
      if (next && !visible) {
        pending = null;
        for (const p of pieces) debris.restore(p.obj);
      }
      visible = next;
    },
    pre(ctx, dying) {
      const time = ctx.time ?? ctx.visualTime ?? 0;
      if (!dying && deathDropped) {
        deathDropped = false;
        for (const p of pieces) debris.restore(p.obj);
      }
      if (dying && visible && !deathDropped && primed && !pending) {
        pending = 'death';
        deathDropped = true;
      }
      if (pending) {
        let launched = false;
        for (const p of pieces) launched = debris.launch(p.obj, time, p.fly) || launched;
        if (launched) emit(pending, time);
        pending = null;
      }
      for (const p of pieces) {
        if (!debris.isFlying(p.obj)) p.obj.visible = visible && !deathDropped;
      }
      primed = true;
    },
  };
}

// Wraps a builder result with shared hooks: armor pre/post, hit flinch on hp
// loss, debris ticking, `hand` anchor and the public `hooks` object.
function finalizeZombie(model, { outer, inner, torso = null, debris = null, armor = null, hooks = null, hand = null }) {
  const baseUpdate = model.update;
  const hit = { last: null, at: -Infinity };
  model.hooks = hooks ?? { onArmorDrop: null };
  if (hand && !model.anchors.hand) model.anchors.hand = hand;
  if (armor) model.setArmorVisible = (v) => armor.set(v);
  model.update = function update(ctx = {}) {
    const time = ctx.time ?? ctx.visualTime ?? 0;
    const dying = Boolean(ctx.action === 'death' || ctx.dead);
    if (armor) armor.pre(ctx, dying);
    baseUpdate.call(this, ctx);

    // Hit reaction: brief recoil whenever hpRatio drops
    const hp = ctx.hpRatio;
    if (Number.isFinite(hp)) {
      if (hit.last != null && hp < hit.last - 0.0005 && !dying) hit.at = time;
      if (hit.last == null || hp > hit.last + 0.25) hit.at = -Infinity;
      hit.last = hp;
    }
    const age = time - hit.at;
    if (!dying && age >= 0 && age < 0.24) {
      const k = Math.sin((age / 0.24) * Math.PI);
      inner.rotation.x -= 0.15 * k;
      inner.position.z -= 0.04 * k;
      if (torso) torso.rotation.x -= 0.18 * k;
    }
    outer.userData.hitFlinch = !dying && age >= 0 && age < 0.24;
    if (debris) debris.tick(time);
  };
  return model;
}

function decorateClassicCoatZombie(
  rig,
  {
    coatColor = 0x524234,
    lapelColor = 0x3f3227,
    pocketColor = 0x3b2e24,
    tongueColor = 0xb8525c,
    boneColor = 0xe8dfc8,
    addTongue = true,
    addTatters = true,
    addBrowScar = true,
  } = {},
) {
  const coatMat = mat(coatColor, { roughness: 0.68 });
  const lapelMat = mat(lapelColor, { roughness: 0.7 });
  const pocketMat = mat(pocketColor, { roughness: 0.72 });
  const buttonMat = mat(0x211a14, { roughness: 0.45 });
  const boneMat = mat(boneColor, { roughness: 0.42 });

  // Notched suit lapels & buttons
  for (const side of [-1, 1]) {
    rig.torso.add(
      part(
        geometries.box,
        lapelMat,
        [side * 0.088 * rig.bulk, 0.28, 0.112 * rig.bulk],
        [0.052, 0.19, 0.022],
        [0, 0, side * -0.22],
      ),
    );
  }
  rig.torso.add(
    part(geometries.lowSphere, buttonMat, [-0.055 * rig.bulk, 0.16, 0.114 * rig.bulk], [0.015, 0.015, 0.01]),
    part(geometries.lowSphere, buttonMat, [-0.055 * rig.bulk, 0.1, 0.114 * rig.bulk], [0.015, 0.015, 0.01]),
    part(geometries.box, pocketMat, [0.095 * rig.bulk, 0.13, 0.112 * rig.bulk], [0.072, 0.055, 0.018], [0, 0, -0.06]),
    part(
      geometries.cone,
      mat(0xdad1be, { roughness: 0.6 }),
      [0.096 * rig.bulk, 0.168, 0.116 * rig.bulk],
      [0.022, 0.036, 0.012],
      [0.12, 0, 0.22],
    ),
  );

  if (addTatters) {
    // Ragged triangular coat hem tatters & torn sleeve patch
    for (const [tx, tz, rz] of [
      [-0.12, 0.08, -0.14],
      [0.12, 0.08, 0.15],
      [-0.08, -0.1, -0.08],
      [0.09, -0.1, 0.1],
    ]) {
      rig.torso.add(
        part(
          geometries.cone,
          coatMat,
          [tx * rig.bulk, -0.02, tz * rig.bulk],
          [0.038, 0.085, 0.024],
          [Math.PI, 0, rz],
        ),
      );
    }
    // Torn trouser leg showing pale shin bone
    rig.leftLeg.add(
      part(geometries.cyl, boneMat, [0, -0.245, 0.022], [0.022, 0.075, 0.022]),
      part(geometries.box, lapelMat, [-0.085, 0.21, 0.02], [0.03, 0.05, 0.05], [0, 0, 0.18]),
    );
  }

  if (addTongue) {
    rig.jaw.add(
      part(
        geometries.lowSphere,
        mat(tongueColor, { roughness: 0.42 }),
        [-0.01, 0.018, 0.096],
        [0.044, 0.018, 0.056],
        [0.2, 0, -0.08],
      ),
    );
  }

  if (addBrowScar) {
    const stitchMat = mat(0x3a4a38, { roughness: 0.65 });
    rig.head.add(
      part(geometries.box, stitchMat, [-0.095, 0.255, 0.118], [0.055, 0.008, 0.012], [0, -0.35, 0.28]),
      part(geometries.box, stitchMat, [-0.105, 0.258, 0.116], [0.008, 0.024, 0.012], [0, -0.35, 0.28]),
      part(geometries.box, stitchMat, [-0.085, 0.252, 0.12], [0.008, 0.024, 0.012], [0, -0.35, 0.28]),
    );
  }
}

function buildTrafficConeHelmet() {
  const coneGroup = group([0, -0.025, 0.005], [-0.09, 0.05, 0.06]);
  const orangeMat = mat(0xf46416, { roughness: 0.36, metalness: 0.05 });
  const baseOrangeMat = mat(0xd94f09, { roughness: 0.44 });
  const stripeMat = mat(0xf5f7fa, {
    roughness: 0.26,
    metalness: 0.06,
    emissive: 0xffffff,
    emissiveIntensity: 0.08,
  });
  const darkHoleMat = mat(0x2a180d, { roughness: 0.8 });

  // Square flanged road-cone base + 4 corner rubber pads
  const basePlate = part(geometries.box, baseOrangeMat, [0, 0.016, 0], [0.305, 0.032, 0.305]);
  coneGroup.add(basePlate);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      coneGroup.add(
        part(geometries.cyl, baseOrangeMat, [sx * 0.128, 0.017, sz * 0.128], [0.026, 0.034, 0.026]),
      );
    }
  }

  // Tapered cone body + reflective white collar band + hollow tip rim
  const coneBody = part(INFANTRY_GEOS.coneBody, orangeMat, [0, 0.175, 0]);
  const stripe = part(INFANTRY_GEOS.coneStripe, stripeMat, [0, 0.185, 0]);
  const topRim = part(geometries.torus, orangeMat, [0, 0.328, 0], [0.034, 0.034, 0.03], [Math.PI * 0.5, 0, 0]);
  const topHole = part(geometries.cyl, darkHoleMat, [0, 0.326, 0], [0.024, 0.012, 0.024]);
  // Scuff mark for PvZ battle wear
  const scuff = part(
    geometries.box,
    mat(0x4a3b31, { roughness: 0.75 }),
    [0.068, 0.11, 0.072],
    [0.038, 0.022, 0.012],
    [-0.25, 0.65, 0.18],
  );

  coneGroup.add(coneBody, stripe, topRim, topHole, scuff);
  return coneGroup;
}

function buildGalvanizedBucketHelmet() {
  const bucketGroup = group([0, -0.055, 0.008], [-0.11, -0.06, -0.05]);
  const steelMat = metalMat(0xa3adb8, 0.27, 0.82);
  const darkSteelMat = metalMat(0x6e7782, 0.36, 0.8);
  const paintRedMat = mat(0xc92626, { roughness: 0.42, metalness: 0.06 });

  // Inverted galvanized bucket body (wider open mouth at bottom, narrower top)
  const shell = part(INFANTRY_GEOS.bucketBody, steelMat, [0, 0.132, 0]);
  const openRim = part(
    geometries.torus,
    darkSteelMat,
    [0, 0.002, 0],
    [0.148, 0.148, 0.055],
    [Math.PI * 0.5, 0, 0],
  );
  const midRib = part(
    geometries.torus,
    darkSteelMat,
    [0, 0.145, 0],
    [0.134, 0.134, 0.032],
    [Math.PI * 0.5, 0, 0],
  );
  const topSeam = part(
    geometries.torus,
    darkSteelMat,
    [0, 0.268, 0],
    [0.118, 0.118, 0.042],
    [Math.PI * 0.5, 0, 0],
  );
  const topCap = part(geometries.cyl, steelMat, [0, 0.264, 0], [0.116, 0.014, 0.116]);

  // Dented side plate
  const dent = part(
    geometries.lowSphere,
    darkSteelMat,
    [-0.095, 0.19, 0.072],
    [0.042, 0.036, 0.018],
    [0.2, -0.7, 0.3],
  );

  // Iconic red paint smudge & drips on front-right
  const smudgeMain = part(
    geometries.lowSphere,
    paintRedMat,
    [0.065, 0.155, 0.116],
    [0.052, 0.044, 0.014],
    [0, 0.46, -0.22],
  );
  const drip1 = part(
    geometries.capsule,
    paintRedMat,
    [0.052, 0.105, 0.125],
    [0.018, 0.048, 0.012],
    [0.08, 0.38, 0.04],
  );
  const drip2 = part(
    geometries.capsule,
    paintRedMat,
    [0.085, 0.118, 0.112],
    [0.014, 0.035, 0.012],
    [0.08, 0.58, -0.05],
  );

  // Side lug ears + curved wire bail handle hanging down in front
  for (const side of [-1, 1]) {
    bucketGroup.add(
      part(geometries.box, darkSteelMat, [side * 0.148, 0.045, 0.01], [0.022, 0.042, 0.032]),
      part(geometries.lowSphere, steelMat, [side * 0.16, 0.045, 0.01], [0.012, 0.012, 0.012]),
    );
  }
  const bail = part(INFANTRY_GEOS.bucketBail, darkSteelMat, [0, 0.045, 0.01], [1, 1, 1], [-2.12, 0, 0]);
  const bailGrip = part(
    geometries.cyl,
    mat(0x2d2a27, { roughness: 0.6 }),
    [0, -0.088, 0.142],
    [0.018, 0.075, 0.018],
    [0, 0, Math.PI * 0.5],
  );

  bucketGroup.add(shell, openRim, midRib, topSeam, topCap, dent, smudgeMain, drip1, drip2, bail, bailGrip);
  return bucketGroup;
}

function buildDuckySwimTube() {
  const tubeGroup = group([0, 0.055, 0.01]);
  const yellowMat = mat(0xffd21f, { roughness: 0.25, metalness: 0.04 });
  const warmYellowMat = mat(0xffb814, { roughness: 0.32, metalness: 0.04 });
  const billMat = mat(0xff7417, { roughness: 0.3, metalness: 0.03 });
  const whiteStripeMat = mat(0xfff9e6, { roughness: 0.32 });
  const eyeMat = mat(0x141414, { roughness: 0.12 });
  const shineMat = mat(0xffffff, { roughness: 0.1, emissive: 0xffffff, emissiveIntensity: 0.45 });

  // Main inflated swim torus around waist
  const ring = part(INFANTRY_GEOS.duckyRing, yellowMat, [0, 0, 0], [1.02, 1.06, 0.92], [Math.PI * 0.5, 0, 0]);
  tubeGroup.add(ring);

  // Decorative embossed wing bumps on left & right sides + air valve
  for (const side of [-1, 1]) {
    tubeGroup.add(
      part(
        geometries.lowSphere,
        warmYellowMat,
        [side * 0.285, 0.02, -0.01],
        [0.042, 0.062, 0.125],
        [-0.18, side * 0.15, side * -0.2],
      ),
      part(
        geometries.torus,
        whiteStripeMat,
        [side * 0.19, 0, -0.145],
        [0.088, 0.088, 0.045],
        [0, side * 0.65, 0],
      ),
    );
  }
  const valve = part(
    geometries.cyl,
    mat(0xe0ecff, { roughness: 0.25 }),
    [-0.25, 0.065, 0.12],
    [0.016, 0.034, 0.016],
    [0.3, 0, 0.45],
  );
  tubeGroup.add(valve);

  // Sculpted 3D Rubber Ducky Head at +Z
  const duckHead = group([0, 0.085, 0.265]);
  const neck = part(geometries.cyl, yellowMat, [0, -0.015, -0.02], [0.068, 0.095, 0.068], [-0.22, 0, 0]);
  const skull = part(geometries.sphere, yellowMat, [0, 0.065, 0.01], [0.102, 0.098, 0.105]);
  const cheekL = part(geometries.lowSphere, yellowMat, [0.055, 0.04, 0.048], [0.046, 0.036, 0.042]);
  const cheekR = part(geometries.lowSphere, yellowMat, [-0.055, 0.04, 0.048], [0.046, 0.036, 0.042]);
  const tuft1 = part(geometries.cone, warmYellowMat, [0, 0.168, -0.01], [0.022, 0.055, 0.028], [-0.45, 0, 0]);
  const tuft2 = part(geometries.cone, yellowMat, [0.022, 0.16, -0.018], [0.016, 0.045, 0.022], [-0.55, 0, -0.28]);

  // Orange sculpted upper & lower duck bill
  const upperBill = part(geometries.lowSphere, billMat, [0, 0.046, 0.112], [0.066, 0.028, 0.065], [0.08, 0, 0]);
  const lowerBill = part(geometries.lowSphere, billMat, [0, 0.028, 0.102], [0.054, 0.02, 0.052], [0.22, 0, 0]);

  for (const side of [-1, 1]) {
    duckHead.add(
      part(geometries.lowSphere, eyeMat, [side * 0.066, 0.082, 0.072], [0.021, 0.024, 0.018]),
      part(geometries.lowSphere, shineMat, [side * 0.072, 0.09, 0.086], [0.008, 0.008, 0.006]),
      part(geometries.lowSphere, mat(0xb84606), [side * 0.018, 0.058, 0.145], [0.006, 0.005, 0.006]),
    );
  }
  duckHead.add(neck, skull, cheekL, cheekR, tuft1, tuft2, upperBill, lowerBill);
  tubeGroup.add(duckHead);

  // Upturned 3D yellow ducky tail feather at -Z
  const tailGroup = group([0, 0.055, -0.275], [-0.55, 0, 0]);
  tailGroup.add(
    part(geometries.cone, yellowMat, [0, 0.055, 0], [0.048, 0.12, 0.032]),
    part(geometries.cone, warmYellowMat, [0.035, 0.042, 0.005], [0.03, 0.09, 0.024], [0, 0, -0.35]),
    part(geometries.cone, warmYellowMat, [-0.035, 0.042, 0.005], [0.03, 0.09, 0.024], [0, 0, 0.35]),
  );
  tubeGroup.add(tailGroup);

  tubeGroup.userData.duckHead = duckHead;
  return tubeGroup;
}

// ============================================================================
// 1. normal — 普通僵尸 (Classic PvZ Brown-Coat Zombie)
// ============================================================================
function buildNormalZombie() {
  const rig = buildZombieHumanoid({
    skinColor: 0x7fa37c,
    coatColor: 0x534234,
    pantsColor: 0x2f3e52,
    shirtColor: 0xded6c4,
    tieColor: 0xb82929,
    hairColor: 0x25201b,
    scale: 1,
    bulk: 1,
    hunched: 0.04,
  });
  decorateClassicCoatZombie(rig);
  const { outer, inner, anchors } = wrapHumanoidRig(rig);

  return {
    root: outer,
    height: 1.12,
    anchors,
    update(ctx = {}) {
      resetRigExtras(rig);
      const { t, frame, entity, dying, attacking, casting } = resolveCtxState(ctx);
      const cast = entity.meleeCast;
      const isMeleeSkill = cast?.kind === 'normal';

      animateHumanoid(rig, ctx, {
        armRaise: -1.24,
        walkSpeed: 5.2,
        stride: 0.54,
        limp: 0.075,
        melee: Boolean(isMeleeSkill && (entity.star === 2 || entity.star >= 4)),
        jawBite: 0.38,
      });
      if (dying) return;

      if (isMeleeSkill && cast) {
        const age = Math.max(0, (ctx.time ?? t) - (cast.started ?? 0));
        if (cast.star === 2) {
          // Windup turn & heavy undead haymaker punch
          const wind = clamp01(age / 0.67);
          inner.rotation.y = wind < 0.72 ? -wind * 1.1 : (1 - wind) * 1.4;
          rig.rightArm.rotation.x = wind < 0.72 ? -0.45 : -1.85;
          rig.torso.rotation.x += wind >= 0.72 ? 0.32 : -0.14;
        } else if (cast.star >= 3) {
          // Frenzied multi-claw/bite lunge flurry
          const flurry = Math.sin(age * 18);
          rig.leftArm.rotation.x = -1.35 + flurry * 0.62;
          rig.rightArm.rotation.x = -1.35 - flurry * 0.62;
          rig.torso.rotation.x += 0.22;
          rig.jaw.rotation.x = 0.22 + Math.abs(flurry) * 0.28;
          if (cast.star === 5) {
            inner.scale.setScalar(1.08 + Math.sin(age * 6) * 0.04);
          }
        }
      } else if (attacking || casting) {
        const chomp = Math.sin(frame * Math.PI);
        rig.torso.rotation.x += chomp * 0.14;
      }
    },
  };
}

// ============================================================================
// 2. charger — 冲锋僵尸 (Crimson All-Star Horned Football Rusher)
// ============================================================================
function buildChargerZombie() {
  const crimson = 0xb81d24;
  const darkPants = 0x252730;
  const rig = buildZombieHumanoid({
    skinColor: 0x769972,
    coatColor: crimson,
    pantsColor: darkPants,
    shirtColor: 0xf2eee6,
    tieColor: null,
    hairColor: null,
    scale: 1.05,
    bulk: 1.24,
    hunched: 0.1,
  });

  const jerseyMat = mat(crimson, { roughness: 0.44 });
  const darkRedMat = mat(0x7d1117, { roughness: 0.5 });
  const whiteMat = mat(0xf4f4f0, { roughness: 0.38 });
  const cageSteel = metalMat(0xc4ccd6, 0.24, 0.86);
  const hornMat = mat(0xe8dcc2, { roughness: 0.34, metalness: 0.1 });

  // Jersey #88 block stripes & side athletic pant stripes
  rig.torso.add(
    part(geometries.box, jerseyMat, [0, 0.24, 0.115], [0.24, 0.3, 0.03]),
    part(geometries.box, whiteMat, [-0.042, 0.24, 0.134], [0.052, 0.13, 0.012]),
    part(geometries.box, whiteMat, [0.042, 0.24, 0.134], [0.052, 0.13, 0.012]),
    part(geometries.box, jerseyMat, [-0.042, 0.268, 0.14], [0.024, 0.032, 0.012]),
    part(geometries.box, jerseyMat, [-0.042, 0.212, 0.14], [0.024, 0.032, 0.012]),
    part(geometries.box, jerseyMat, [0.042, 0.268, 0.14], [0.024, 0.032, 0.012]),
    part(geometries.box, jerseyMat, [0.042, 0.212, 0.14], [0.024, 0.032, 0.012]),
    part(geometries.box, mat(0x1f1f26), [0, 0.06, 0], [0.41, 0.055, 0.28]),
  );

  for (const [leg, side] of [
    [rig.leftLeg, 1],
    [rig.rightLeg, -1],
  ]) {
    leg.add(
      part(geometries.box, whiteMat, [side * 0.072, -0.2, 0], [0.016, 0.28, 0.042]),
      part(geometries.box, whiteMat, [0, -0.365, 0.08], [0.11, 0.022, 0.08]),
    );
  }

  // Heavy 3D Spiked Football Shoulder Pads
  for (const side of [-1, 1]) {
    const pad = group([side * 0.235, 0.365, 0.01], [0, 0, side * -0.18]);
    pad.add(
      part(geometries.dome, jerseyMat, [0, 0, 0], [0.145, 0.115, 0.155]),
      part(geometries.torus, whiteMat, [0, 0.01, 0], [0.132, 0.142, 0.04], [Math.PI * 0.5, 0, 0]),
      part(geometries.box, darkRedMat, [side * -0.05, -0.015, 0], [0.1, 0.04, 0.24]),
      part(geometries.cone, cageSteel, [side * 0.03, 0.13, 0], [0.026, 0.085, 0.026], [0, 0, side * -0.22]),
      part(geometries.cone, cageSteel, [side * 0.085, 0.095, 0.05], [0.022, 0.072, 0.022], [0.25, 0, side * -0.58]),
      part(geometries.cone, cageSteel, [side * 0.085, 0.095, -0.05], [0.022, 0.072, 0.022], [-0.25, 0, side * -0.58]),
    );
    rig.torso.add(pad);
  }

  // Heavy 3D Horned & Caged Crimson Football Helmet
  const helmet = group([0, 0.175, 0.008]);
  const shellDome = part(geometries.sphere, mat(0xc91e28, { roughness: 0.24, metalness: 0.16 }), [0, 0.02, -0.01], [0.195, 0.2, 0.205]);
  const centerStripe = part(INFANTRY_GEOS.helmetArch, whiteMat, [0, 0.022, -0.008], [1.08, 1.1, 1.3], [0, Math.PI * 0.5, 0]);
  helmet.add(shellDome, centerStripe);

  for (const side of [-1, 1]) {
    // Ear guards + curved 3D bull horns
    helmet.add(
      part(geometries.box, darkRedMat, [side * 0.182, -0.04, 0.04], [0.036, 0.12, 0.12]),
      part(geometries.cyl, hornMat, [side * 0.21, 0.04, 0.02], [0.036, 0.11, 0.036], [0.28, 0, side * -1.18]),
      part(geometries.cone, hornMat, [side * 0.285, 0.11, 0.075], [0.03, 0.14, 0.03], [0.58, 0, side * -0.52]),
    );
  }

  // Steel multi-bar faceguard cage
  const cage = group([0, -0.045, 0.055]);
  cage.add(
    part(INFANTRY_GEOS.faceBar, cageSteel, [0, 0.045, 0.02], [1.02, 1, 1.05], [Math.PI * 0.5, 0, -Math.PI * 0.93]),
    part(INFANTRY_GEOS.faceBar, cageSteel, [0, 0.0, 0.025], [1.04, 1, 1.08], [Math.PI * 0.5, 0, -Math.PI * 0.93]),
    part(INFANTRY_GEOS.faceBar, cageSteel, [0, -0.045, 0.018], [0.98, 1, 1.02], [Math.PI * 0.5, 0, -Math.PI * 0.93]),
    part(geometries.cyl, cageSteel, [0, 0.005, 0.168], [0.011, 0.12, 0.011]),
    part(geometries.cyl, cageSteel, [0.068, 0.0, 0.15], [0.01, 0.11, 0.01]),
    part(geometries.cyl, cageSteel, [-0.068, 0.0, 0.15], [0.01, 0.11, 0.01]),
  );
  helmet.add(cage);
  rig.head.add(helmet);

  const { outer, inner, anchors } = wrapHumanoidRig(rig, { headPos: [0, 0.08, 0] });

  return {
    root: outer,
    height: 1.2,
    anchors,
    update(ctx = {}) {
      resetRigExtras(rig);
      const { t, frame, entity, dying, attacking, casting, moving } = resolveCtxState(ctx);
      const isWindup = entity.mode === 'chargeWindup' || Boolean(entity.manaWindup);
      const isCharging = entity.mode === 'charge' || Boolean(entity.charge && !isWindup);

      animateHumanoid(rig, ctx, {
        armRaise: -0.82,
        walkSpeed: isCharging ? 11.5 : 7.2,
        stride: isCharging ? 0.82 : 0.64,
        bounce: isCharging ? 0.065 : 0.048,
        limp: 0.025,
        melee: true,
      });
      if (dying) return;

      if (isWindup) {
        // Three-point football rusher crouch windup
        const pulse = Math.sin(t * 16) * 0.025;
        rig.pelvis.position.y = 0.31 + pulse;
        rig.torso.rotation.x = 0.78;
        rig.head.rotation.x = -0.38;
        rig.rightArm.rotation.set(-1.12, 0, -0.18);
        rig.leftArm.rotation.set(-0.42, 0, 0.36);
        rig.leftLeg.rotation.x = -0.52;
        rig.rightLeg.rotation.x = 0.58;
      } else if (isCharging || attacking || casting) {
        // Low horned tackle sprint ram!
        const pump = Math.sin(t * 14);
        const slam = attacking && !isCharging ? Math.sin(frame * Math.PI) : 1;
        rig.pelvis.position.y -= 0.085 * slam;
        rig.torso.rotation.x = 0.64 * slam + 0.14;
        rig.head.rotation.x = -0.22;
        // Forearms braced forward in heavy shoulder-ram tackle
        rig.leftArm.rotation.set(-1.35 + pump * 0.25, -0.38, 0.32);
        rig.rightArm.rotation.set(-1.42 - pump * 0.25, 0.38, -0.32);
        inner.position.z = 0.07 * slam;
      } else if (moving) {
        // Athletic rusher arm pump instead of stiff zombie arms
        const cyc = t * 7.2;
        rig.leftArm.rotation.x = -0.58 - Math.sin(cyc) * 0.55;
        rig.rightArm.rotation.x = -0.58 + Math.sin(cyc) * 0.55;
        rig.torso.rotation.x = 0.32;
      }
    },
  };
}

// ============================================================================
// 3. shield — 护盾僵尸 (Screen-Door Shield Zombie)
// ============================================================================
function buildShieldZombie(entity) {
  const rig = buildZombieHumanoid({
    skinColor: 0x7ea17b,
    coatColor: 0x4b3d32,
    pantsColor: 0x2d3b4d,
    shirtColor: 0xd9d1bf,
    tieColor: 0xa62c2c,
    hairColor: 0x241f1a,
    scale: 1,
    bulk: 1.04,
    hunched: 0.06,
  });
  decorateClassicCoatZombie(rig, { coatColor: 0x4b3d32 });

  // Large framed 3D metallic screen-door shield at +Z
  const doorPivot = group([0, 0.14, 0.33]);
  const frameSteel = metalMat(0x98a2ae, 0.28, 0.82);
  const darkMetal = metalMat(0x555e68, 0.38, 0.78);
  const wireMat = metalMat(0x6d7782, 0.35, 0.75);
  const screenGlass = glassMat(0x2d3842, 0.24);
  const brassMat = metalMat(0xd4a843, 0.28, 0.85);

  const doorW = 0.54;
  const doorH = 0.86;
  const railT = 0.048;
  const depth = 0.036;

  // Outer metallic door rails
  doorPivot.add(
    part(geometries.box, frameSteel, [0, doorH * 0.5 - railT * 0.5, 0], [doorW, railT, depth]),
    part(geometries.box, frameSteel, [0, -doorH * 0.5 + railT * 0.65, 0], [doorW, railT * 1.3, depth]),
    part(geometries.box, frameSteel, [-doorW * 0.5 + railT * 0.5, 0, 0], [railT, doorH, depth]),
    part(geometries.box, frameSteel, [doorW * 0.5 - railT * 0.5, 0, 0], [railT, doorH, depth]),
    // Middle cross-rail & kick-plate detail
    part(geometries.box, frameSteel, [0, -0.06, 0], [doorW - railT, 0.044, depth * 0.96]),
    part(geometries.box, darkMetal, [0, -doorH * 0.5 + 0.095, 0], [doorW - railT * 1.6, 0.11, depth * 0.72]),
    // Translucent screen backing
    part(geometries.box, screenGlass, [0, 0.04, 0], [doorW - railT * 1.8, doorH - railT * 2.4, 0.006]),
  );

  // Corner L-brackets & rivets
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      doorPivot.add(
        part(
          geometries.box,
          darkMetal,
          [sx * (doorW * 0.5 - 0.042), sy * (doorH * 0.5 - 0.045), 0.003],
          [0.082, 0.082, depth + 0.008],
        ),
        part(
          geometries.lowSphere,
          frameSteel,
          [sx * (doorW * 0.5 - 0.03), sy * (doorH * 0.5 - 0.03), depth * 0.56],
          [0.011, 0.011, 0.008],
        ),
      );
    }
  }

  // True 3D criss-cross metallic wire-mesh grid bars inside the screen door!
  const innerW = doorW - railT * 2;
  const innerH = doorH - railT * 2.4;
  for (let i = -3; i <= 3; i += 1) {
    doorPivot.add(
      part(geometries.cyl, wireMat, [(i / 3.5) * (innerW * 0.5), 0.035, 0], [0.0055, innerH, 0.0055]),
    );
  }
  for (let j = -4; j <= 4; j += 1) {
    if (j === -1) continue; // middle cross-rail sits here
    doorPivot.add(
      part(
        geometries.cyl,
        wireMat,
        [0, 0.035 + (j / 4.4) * (innerH * 0.5), 0],
        [0.0055, innerW, 0.0055],
        [0, 0, Math.PI * 0.5],
      ),
    );
  }

  // Brass latch plate & curved door handle + battle dent
  doorPivot.add(
    part(geometries.box, brassMat, [-doorW * 0.5 + 0.036, -0.06, 0.022], [0.032, 0.11, 0.014]),
    part(geometries.cyl, brassMat, [-doorW * 0.5 + 0.036, -0.06, 0.044], [0.009, 0.078, 0.009]),
    part(geometries.box, darkMetal, [0.11, 0.21, 0.008], [0.09, 0.014, 0.014], [0, 0, -0.42]),
  );

  rig.torso.add(doorPivot);
  const { outer, inner, anchors } = wrapHumanoidRig(rig);
  const armor = attachArmor(outer, [
    { obj: doorPivot, kind: 'screen-door', fly: { vel: [0.12, 0.7, 0.55], spin: [2.6, 0.9, 0.5], rest: 0.03, life: 1.9 } },
  ], entity);

  return {
    root: outer,
    height: 1.14,
    anchors,
    update(ctx = {}) {
      resetRigExtras(rig);
      const { t, frame, entity, dying, attacking, casting } = resolveCtxState(ctx);
      const cast = entity.meleeCast;
      const age = cast?.kind === 'shield' ? Math.max(0, (ctx.time ?? t) - (cast.started ?? 0)) : -1;
      const isThrown = cast?.kind === 'shield' && cast.star === 2 && age >= 0.34 && age < 1.81;
      const doorMounted = armor.attached();
      const holdingDoor = armor.worn() && !isThrown;
      if (doorMounted) doorPivot.visible = holdingDoor;

      animateHumanoid(rig, ctx, {
        armRaise: holdingDoor ? -1.08 : -1.22,
        walkSpeed: 4.4,
        stride: 0.44,
        limp: 0.06,
      });
      if (dying) return;

      if (doorMounted) {
        doorPivot.position.set(0, 0.14, 0.33);
        doorPivot.rotation.set(-rig.torso.rotation.x * 0.65, 0, 0);
      }

      if (holdingDoor) {
        // Hands grip the left & right edges of the screen-door frame
        rig.leftArm.rotation.set(-1.12, -0.18, -0.14);
        rig.rightArm.rotation.set(-1.12, 0.18, 0.14);

        if (cast?.kind === 'shield') {
          if (cast.star === 3) {
            // Reflective fortress brace stance
            rig.pelvis.position.y -= 0.05;
            doorPivot.position.z = 0.39 + Math.sin(age * 16) * 0.015;
          } else if (cast.star >= 4) {
            const bash = Math.sin(age * 10);
            doorPivot.position.z = 0.36 + Math.max(0, bash) * 0.14;
            inner.rotation.y = Math.sin(age * 4) * 0.25;
          } else {
            const slam = Math.sin(clamp01(age) * Math.PI);
            doorPivot.position.z = 0.33 + slam * 0.18;
            rig.torso.rotation.x += slam * 0.22;
          }
        } else if (attacking || casting) {
          // Swing shield slightly aside to bite OR bash forward!
          const swing = Math.sin(frame * Math.PI);
          doorPivot.rotation.y = 0.52 * swing;
          doorPivot.position.x = 0.11 * swing;
          rig.leftArm.rotation.y = 0.35 * swing;
          rig.rightArm.rotation.x = -1.38 - 0.32 * swing;
        }
      } else if (isThrown) {
        // Spinning throw follow-through
        inner.rotation.y = (age - 0.34) * 5.2;
      }
    },
  };
}

// ============================================================================
// 4. shell — 驮壳僵尸 (Heavy Domed Tortoise-Shell Carrier Zombie)
// ============================================================================
function buildShellZombie() {
  const rig = buildZombieHumanoid({
    skinColor: 0x71946b,
    coatColor: 0x453a2d,
    pantsColor: 0x2b352d,
    shirtColor: 0xc2b8a3,
    tieColor: null,
    hairColor: 0x231f1a,
    scale: 1.02,
    bulk: 1.22,
    hunched: 0.34,
  });

  const strapMat = mat(0x5c3e26, { roughness: 0.65 });
  const buckleMat = metalMat(0xc79c4e, 0.32, 0.76);
  // Crossed heavy leather harness straps across chest
  rig.torso.add(
    part(geometries.box, strapMat, [0, 0.22, 0.125], [0.055, 0.42, 0.024], [0, 0, 0.68]),
    part(geometries.box, strapMat, [0, 0.22, 0.125], [0.055, 0.42, 0.024], [0, 0, -0.68]),
    part(geometries.box, buckleMat, [0, 0.22, 0.14], [0.072, 0.072, 0.02]),
  );

  // Massive Domed Segmented Tortoise / Armored Carapace Shell on back/shoulders
  const shellPivot = group([0, 0.26, -0.15], [0.24, 0, 0]);
  const carapaceDark = mat(0x4f3f29, { roughness: 0.56, flatShading: true });
  const scuteAmber = mat(0x8c6d3f, { roughness: 0.46, flatShading: true });
  const scuteGold = mat(0xb89254, { roughness: 0.4, metalness: 0.12, flatShading: true });
  const rimBone = mat(0xd2b785, { roughness: 0.44 });

  // Main domed carapace + inner plastron underside + thick segmented rim torus
  const mainDome = part(
    geometries.dome,
    carapaceDark,
    [0, 0, 0],
    [0.37, 0.32, 0.44],
    [-Math.PI * 0.5, 0, 0],
  );
  const underPlate = part(geometries.cyl, mat(0x6e5939, { roughness: 0.62 }), [0, 0, -0.01], [0.35, 0.04, 0.42], [Math.PI * 0.5, 0, 0]);
  const rim = part(geometries.torus, rimBone, [0, 0, -0.01], [0.36, 0.43, 0.22]);
  shellPivot.add(mainDome, underPlate, rim);

  // Sculpted polygonal scute plates & dorsal ridge spikes across the shell dome
  for (const [sy, sz, sc] of [
    [0.18, -0.14, 1.0],
    [0, -0.22, 1.18],
    [-0.18, -0.14, 0.96],
  ]) {
    shellPivot.add(
      part(geometries.octa, scuteAmber, [0, sy, sz], [0.125 * sc, 0.115 * sc, 0.085 * sc]),
      part(geometries.cone, scuteGold, [0, sy, sz - 0.09], [0.042 * sc, 0.1 * sc, 0.045 * sc], [-Math.PI * 0.5, 0, 0]),
    );
  }
  for (const side of [-1, 1]) {
    for (const [sy, sz] of [
      [0.15, -0.11],
      [-0.02, -0.15],
      [-0.17, -0.1],
    ]) {
      shellPivot.add(
        part(
          geometries.octa,
          scuteAmber,
          [side * 0.19, sy, sz],
          [0.105, 0.098, 0.075],
          [0, side * 0.38, 0],
        ),
      );
    }
    // Rim studs
    for (let k = -2; k <= 2; k += 1) {
      shellPivot.add(
        part(
          geometries.cone,
          rimBone,
          [side * 0.35, k * 0.13, -0.02],
          [0.032, 0.068, 0.032],
          [0, 0, side * -Math.PI * 0.5],
        ),
      );
    }
  }

  rig.torso.add(shellPivot);
  const { outer, inner, anchors } = wrapHumanoidRig(rig);

  return {
    root: outer,
    height: 1.16,
    anchors,
    update(ctx = {}) {
      resetRigExtras(rig);
      const { t, frame, entity, dying, attacking, casting } = resolveCtxState(ctx);
      const cast = entity.meleeCast;
      const isShellCast = cast?.kind === 'shell';

      animateHumanoid(rig, ctx, {
        armRaise: -0.96,
        walkSpeed: 3.9,
        stride: 0.42,
        bounce: 0.052,
        limp: 0.08,
        melee: true,
      });
      if (dying) return;

      shellPivot.visible = true;
      shellPivot.position.set(0, 0.26, -0.15);
      shellPivot.rotation.set(0.24, 0, 0);
      shellPivot.scale.setScalar(1);

      if (isShellCast && cast) {
        const age = Math.max(0, (ctx.time ?? t) - (cast.started ?? 0));
        if (cast.star === 1) {
          // Heave massive shell overhead and slam forward!
          const slam = Math.sin(clamp01(age / 0.95) * Math.PI);
          shellPivot.position.set(0, 0.28 + Math.sin(slam * Math.PI) * 0.26, -0.15 + slam * 0.52);
          shellPivot.rotation.x = 0.24 + slam * 1.45;
          rig.leftArm.rotation.x = -1.65 - slam * 0.45;
          rig.rightArm.rotation.x = -1.65 - slam * 0.45;
          rig.torso.rotation.x += slam * 0.28;
        } else if (cast.star === 2) {
          // Spin throw & roll
          const rolling = age >= 0.43 && age < 1.83;
          inner.rotation.y = clamp01(age / 0.55) * Math.PI * 2;
          shellPivot.visible = !rolling;
        } else if (cast.star === 3) {
          // Retract inside glowing armored shell dome!
          const hunkered = age < 2.1;
          if (hunkered) {
            rig.pelvis.position.y = 0.2;
            rig.torso.rotation.x = 1.15;
            shellPivot.position.set(0, 0.16, -0.06);
            shellPivot.scale.setScalar(1.18 + Math.sin(age * 16) * 0.03);
          } else {
            const burst = Math.sin(clamp01((age - 2.1) / 0.6) * Math.PI);
            shellPivot.scale.setScalar(1 + burst * 0.22);
          }
        } else {
          // 4★ / 5★ Cyclone Giant Shell Storm spin!
          inner.rotation.y = age * 11.5;
          rig.leftArm.rotation.z = 0.75;
          rig.rightArm.rotation.z = -0.75;
          shellPivot.scale.setScalar(1.14);
        }
      } else if (attacking || casting) {
        // Overhead shell smash / shoulder bash
        const slam = Math.sin(frame * Math.PI);
        rig.torso.rotation.x += slam * 0.34;
        shellPivot.position.z = -0.15 + slam * 0.24;
        shellPivot.position.y = 0.26 + slam * 0.12;
        shellPivot.rotation.x = 0.24 + slam * 0.65;
        rig.leftArm.rotation.set(-1.55, 0.22, 0.2);
        rig.rightArm.rotation.set(-1.55, -0.22, -0.2);
      } else {
        // Hands hooked back gripping the heavy shell straps
        rig.leftArm.rotation.set(-0.62, 0.22, 0.24);
        rig.rightArm.rotation.set(-0.62, -0.22, -0.24);
      }
    },
  };
}

// ============================================================================
// 5. mire-zombie — 沼地僵尸 (Bog Swamp Kelp & Dripping Mud Zombie)
// ============================================================================
function buildMireZombie() {
  const rig = buildZombieHumanoid({
    skinColor: 0x4b7448,
    coatColor: 0x2b422a,
    pantsColor: 0x1f3022,
    shirtColor: 0x526348,
    tieColor: null,
    hairColor: null,
    scale: 1,
    bulk: 1.06,
    hunched: 0.18,
  });

  const mossMat = mat(0x3f6b32, { roughness: 0.72 });
  const kelpMat = mat(0x284d26, { roughness: 0.56 });
  const mudMat = mat(0x2b2117, { roughness: 0.32, metalness: 0.08 });
  const mudBubbleMat = mat(0x473824, { roughness: 0.22, emissive: 0x283814, emissiveIntensity: 0.25 });
  const swampGlow = glowMat(0xc8ff47, 1.75);

  // Glowing swamp eyes over the zombie sockets
  rig.head.add(
    part(geometries.lowSphere, swampGlow, [0.068, 0.178, 0.165], [0.048, 0.05, 0.032]),
    part(geometries.lowSphere, swampGlow, [-0.066, 0.173, 0.162], [0.039, 0.041, 0.028]),
  );

  // Swamp moss crown & cattail marsh reeds on headTop
  rig.headTop.add(
    part(geometries.lowSphere, mossMat, [0, 0.01, -0.01], [0.165, 0.055, 0.16]),
    part(geometries.cyl, kelpMat, [0.06, 0.09, -0.03], [0.008, 0.16, 0.008], [-0.15, 0, -0.22]),
    part(geometries.capsule, mudMat, [0.078, 0.14, -0.04], [0.02, 0.045, 0.02], [-0.15, 0, -0.22]),
    part(geometries.cone, kelpMat, [-0.05, 0.07, 0.01], [0.018, 0.12, 0.014], [0.22, 0, 0.35]),
  );

  // Draped 3D moss shoulder pads & hanging animated kelp ribbons
  const kelpStrands = [];
  for (const side of [-1, 1]) {
    rig.torso.add(
      part(geometries.lowSphere, mossMat, [side * 0.19, 0.365, 0.01], [0.115, 0.058, 0.125], [0, 0, side * -0.22]),
      part(geometries.lowSphere, kelpMat, [side * 0.12, 0.28, -0.09], [0.085, 0.09, 0.055]),
    );
    for (let i = 0; i < 3; i += 1) {
      const strand = group([side * (0.16 - i * 0.045), 0.31 - i * 0.03, i === 1 ? 0.115 : -0.105]);
      strand.add(
        part(geometries.box, i % 2 === 0 ? kelpMat : mossMat, [0, -0.12, 0], [0.036, 0.24, 0.012], [0, 0, side * 0.08]),
        part(geometries.cone, kelpMat, [0, -0.26, 0], [0.022, 0.09, 0.01], [Math.PI, 0, 0]),
      );
      strand.userData.phase = i * 1.4 + (side > 0 ? 0.7 : 0);
      rig.torso.add(strand);
      kelpStrands.push(strand);
    }
  }
  // Arm kelp wraps
  for (const arm of [rig.leftArm, rig.rightArm]) {
    const frond = group([0, -0.21, -0.03]);
    frond.add(part(geometries.cone, kelpMat, [0, -0.09, 0], [0.028, 0.18, 0.012], [Math.PI * 0.85, 0, 0]));
    frond.userData.phase = arm === rig.leftArm ? 0.3 : 2.1;
    arm.add(frond);
    kelpStrands.push(frond);
  }

  // Dripping 3D Swamp Mud Puddle Base + bubbling bog globules at y = 0
  const { outer, anchors } = wrapHumanoidRig(rig);
  const mudBase = group([0, 0.016, 0]);
  mudBase.add(
    part(geometries.cyl, mudMat, [0, 0, 0], [0.34, 0.026, 0.28]),
    part(geometries.cyl, mudMat, [0.16, -0.003, -0.09], [0.16, 0.02, 0.14]),
    part(geometries.cyl, kelpMat, [-0.14, 0.008, 0.1], [0.11, 0.014, 0.09]),
  );
  const bubbles = [];
  for (const [bx, bz, br] of [
    [0.18, 0.12, 0.036],
    [-0.19, -0.06, 0.03],
    [0.04, -0.18, 0.042],
  ]) {
    const bMesh = part(geometries.lowSphere, mudBubbleMat, [bx, 0.02, bz], [br, br * 0.85, br]);
    mudBase.add(bMesh);
    bubbles.push({ mesh: bMesh, baseR: br });
  }
  outer.add(mudBase);

  return {
    root: outer,
    height: 1.12,
    anchors,
    update(ctx = {}) {
      resetRigExtras(rig);
      const { t, entity, dying, attacking, casting } = resolveCtxState(ctx);
      const mireCast = entity.mireCast;

      animateHumanoid(rig, ctx, {
        armRaise: -1.14,
        walkSpeed: 4.1,
        stride: 0.44,
        limp: 0.09,
        jawBite: 0.36,
      });

      // Sway hanging kelp fronds & pulse mud bubbles
      for (let i = 0; i < kelpStrands.length; i += 1) {
        const s = kelpStrands[i];
        const ph = s.userData.phase ?? i;
        s.rotation.z = Math.sin(t * 2.8 + ph) * 0.16;
        s.rotation.x = Math.cos(t * 2.2 + ph) * 0.12;
      }
      for (let i = 0; i < bubbles.length; i += 1) {
        const { mesh, baseR } = bubbles[i];
        const pop = 0.72 + 0.45 * Math.abs(Math.sin(t * 2.4 + i * 1.9));
        mesh.scale.set(baseR * pop, baseR * 0.9 * pop, baseR * pop);
      }
      mudBase.visible = !dying;
      if (dying) return;

      if (mireCast || casting) {
        // Raising swamp hands to summon bog mire!
        const wave = Math.sin(t * 6) * 0.12;
        rig.leftArm.rotation.set(-2.25 + wave, 0, 0.24);
        rig.rightArm.rotation.set(-2.25 - wave, 0, -0.24);
        rig.head.rotation.x = -0.32;
      } else if (attacking) {
        rig.torso.rotation.x += 0.16;
      }
    },
  };
}

// ============================================================================
// 6. classic-newspaper — 读报僵尸 (Newspaper Zombie with Rage State!)
// ============================================================================
function buildNewspaperZombie() {
  const skinColor = 0x82a37e;
  const rig = buildZombieHumanoid({
    skinColor,
    coatColor: 0x6e3037, // burgundy cardigan sweater
    pantsColor: 0xebe6dc, // white boxer shorts
    shirtColor: 0xe6dfd0,
    tieColor: 0x3b495e,
    hairColor: null,
    scale: 1,
    bulk: 1.02,
    hunched: 0.08,
  });

  // Replace lower shins visually with exposed zombie calves + white socks & brown loafers, plus red polka/heart spots on boxers
  const skinMat = mat(skinColor, { roughness: 0.58 });
  const sockMat = mat(0xdedbd2, { roughness: 0.62 });
  const redDotMat = mat(0xd13038, { roughness: 0.5 });
  for (const [leg, side] of [
    [rig.leftLeg, 1],
    [rig.rightLeg, -1],
  ]) {
    leg.add(
      part(geometries.cyl, skinMat, [0, -0.27, 0], [0.057, 0.17, 0.057]),
      part(geometries.cyl, sockMat, [0, -0.335, 0], [0.059, 0.055, 0.059]),
      part(geometries.lowSphere, redDotMat, [side * 0.056, -0.11, 0.036], [0.016, 0.016, 0.01]),
      part(geometries.lowSphere, redDotMat, [-side * 0.02, -0.15, 0.058], [0.015, 0.015, 0.01]),
    );
  }
  // Cardigan collar & pockets
  const trimMat = mat(0x4f2026, { roughness: 0.68 });
  rig.torso.add(
    part(geometries.box, trimMat, [-0.08, 0.23, 0.112], [0.032, 0.32, 0.02]),
    part(geometries.box, trimMat, [0.08, 0.23, 0.112], [0.032, 0.32, 0.02]),
    part(geometries.box, trimMat, [-0.11, 0.09, 0.112], [0.068, 0.065, 0.02]),
    part(geometries.box, trimMat, [0.11, 0.09, 0.112], [0.068, 0.065, 0.02]),
  );

  // Balding side-tuft fluffy gray-white hair fringes around temples & back
  const tuftMat = mat(0xc4c9ce, { roughness: 0.75 });
  for (const side of [-1, 1]) {
    rig.head.add(
      part(geometries.lowSphere, tuftMat, [side * 0.168, 0.2, -0.01], [0.048, 0.052, 0.095]),
      part(geometries.cone, tuftMat, [side * 0.195, 0.215, 0.02], [0.032, 0.068, 0.035], [0, 0, side * -1.1]),
    );
  }
  rig.head.add(part(geometries.lowSphere, tuftMat, [0, 0.185, -0.15], [0.135, 0.048, 0.046]));

  // 3D Wire-rimmed reading glasses perched on nose
  const glasses = group([0, 0.158, 0.172], [0.12, 0, 0]);
  const wireFrame = metalMat(0xcfd6de, 0.25, 0.85);
  const lensGlass = glassMat(0xd6f2ff, 0.36);
  for (const side of [-1, 1]) {
    glasses.add(
      part(INFANTRY_GEOS.glassesRim, wireFrame, [side * 0.064, 0, 0]),
      part(geometries.disc, lensGlass, [side * 0.064, 0, 0.002], [0.041, 0.041, 1]),
      part(geometries.cyl, wireFrame, [side * 0.11, 0.006, -0.065], [0.005, 0.13, 0.005], [Math.PI * 0.5, 0, 0]),
    );
  }
  glasses.add(part(geometries.cyl, wireFrame, [0, 0.008, 0], [0.005, 0.044, 0.005], [0, 0, Math.PI * 0.5]));
  rig.head.add(glasses);

  // Glowing Rage-Red eye overlays (hidden until newsTorn!)
  const rageEyes = group();
  const rageGlow = glowMat(0xff1a1a, 2.25);
  rageEyes.add(
    part(geometries.lowSphere, rageGlow, [0.066, 0.178, 0.156], [0.058, 0.062, 0.042]),
    part(geometries.lowSphere, rageGlow, [-0.066, 0.172, 0.155], [0.046, 0.048, 0.036]),
  );
  rageEyes.visible = false;
  rig.head.add(rageEyes);

  // Folded 3D Two-Page White Newspaper held in both hands
  const newspaper = group([0, 0.23, 0.31], [-0.28, 0, 0]);
  const paperMat = mat(0xf4f1e6, { roughness: 0.62 });
  const inkMat = mat(0x2d3033, { roughness: 0.7 });
  const photoMat = mat(0x6e8572, { roughness: 0.6 });

  const pages = [];
  for (const side of [-1, 1]) {
    const page = group([side * 0.108, 0, 0], [0, side * -0.34, 0]);
    page.add(
      part(geometries.box, paperMat, [0, 0, 0], [0.22, 0.31, 0.014]),
      // Headline & newsprint columns on front/back visible face (-Z & +Z)
      part(geometries.box, inkMat, [0, 0.105, 0.009], [0.17, 0.026, 0.004]),
      part(geometries.box, inkMat, [0, 0.105, -0.009], [0.17, 0.026, 0.004]),
      part(geometries.box, photoMat, [side * 0.038, 0.025, 0.009], [0.085, 0.075, 0.004]),
      part(geometries.box, inkMat, [-side * 0.05, 0.04, 0.009], [0.065, 0.014, 0.004]),
      part(geometries.box, inkMat, [-side * 0.05, 0.01, 0.009], [0.065, 0.014, 0.004]),
      part(geometries.box, inkMat, [0, -0.055, 0.009], [0.17, 0.014, 0.004]),
      part(geometries.box, inkMat, [0, -0.085, 0.009], [0.16, 0.014, 0.004]),
      part(geometries.box, inkMat, [0, -0.115, 0.009], [0.14, 0.014, 0.004]),
    );
    // Jagged torn edge along the spine (revealed as the paper rips apart)
    for (let k = 0; k < 4; k += 1) {
      page.add(
        part(
          geometries.cone,
          paperMat,
          [-side * 0.112, 0.12 - k * 0.08, 0],
          [0.016, 0.034, 0.008],
          [0, 0, side * (k % 2 === 0 ? 1.2 : 1.9)],
        ),
      );
    }
    page.userData.side = side;
    newspaper.add(page);
    pages.push(page);
  }
  const spine = part(geometries.cyl, mat(0xd8d3c3), [0, 0, 0.036], [0.01, 0.312, 0.01]);
  newspaper.add(spine);
  // Loose paper shreds that burst out when the paper is torn in half
  const shreds = [];
  for (let k = 0; k < 5; k += 1) {
    const shred = part(
      geometries.box,
      k % 2 ? paperMat : inkMat,
      [((k % 3) - 1) * 0.03, 0.12 - k * 0.055, 0.02],
      [0.05 + (k % 2) * 0.02, 0.035, 0.006],
      [0.3 * k, 0.5 * k, 0.7 * k],
    );
    shred.visible = false;
    newspaper.add(shred);
    shreds.push(shred);
  }
  rig.torso.add(newspaper);

  const { outer, anchors } = wrapHumanoidRig(rig);
  const debris = attachDebris(outer);
  let primed = false;
  let wasTorn = false;
  const resetPages = () => {
    for (const page of pages) {
      debris.restore(page);
      const side = page.userData.side;
      page.position.set(side * 0.108, 0, 0);
      page.rotation.set(0, side * -0.34, 0);
      page.visible = true;
    }
    for (const s of shreds) {
      debris.restore(s);
      s.visible = false;
    }
    spine.visible = true;
  };

  return {
    root: outer,
    height: 1.13,
    anchors,
    update(ctx = {}) {
      resetRigExtras(rig);
      const { t, action, frame, entity, dying, attacking, casting } = resolveCtxState(ctx);
      const torn = Boolean(entity.newsTorn || action === 'rage-walk' || action === 'rage-attack');
      const tearing = Boolean(entity.newsTear || action === 'tear');
      const now = ctx.time ?? t;
      const tearP = entity.newsTear
        ? clamp01((now - (entity.newsTear.start ?? now)) / Math.max(0.05, (entity.newsTear.end ?? now + 1) - (entity.newsTear.start ?? now)))
        : tearing ? frame : 0;

      if (torn && !wasTorn && primed && !dying) {
        // Rip! Both halves + shreds fly off as tumbling 3D paper debris
        for (const page of pages) {
          const side = page.userData.side;
          debris.launch(page, now, { vel: [side * 0.75, 1.1, 0.35], spin: [3.2, side * 4.5, side * 5.5], rest: 0.02, life: 1.5 });
        }
        shreds.forEach((s, k) => {
          debris.launch(s, now, {
            vel: [((k % 3) - 1) * 0.6, 1.4 + k * 0.12, 0.25 + (k % 2) * 0.3],
            spin: [6 + k, 4 - k, 7],
            rest: 0.01,
            life: 1.25,
          });
        });
        outer.dispatchEvent({ type: 'armor-drop', kind: 'newspaper', reason: 'torn', time: now, object: newspaper });
      } else if (!torn && wasTorn) {
        resetPages();
      }
      wasTorn = torn;
      primed = true;

      newspaper.visible = !torn;
      rageEyes.visible = torn && !dying;
      glasses.rotation.z = torn ? 0.24 : 0;

      animateHumanoid(rig, ctx, {
        armRaise: torn ? -1.32 : -0.95,
        walkSpeed: torn ? 9.8 : 4.2,
        stride: torn ? 0.74 : 0.44,
        bounce: torn ? 0.062 : 0.032,
        limp: torn ? 0.03 : 0.06,
        jawBite: torn ? 0.48 : 0.32,
      });
      if (dying) return;

      if (tearing) {
        // Shocked quiver & ripping newspaper apart down the spine!
        const shake = Math.sin(t * 42) * 0.06;
        const rip = clamp01((tearP - 0.15) / 0.85);
        newspaper.position.set(shake * 0.5, 0.24, 0.31);
        newspaper.rotation.set(-0.2, 0, shake * 1.6);
        for (const page of pages) {
          const side = page.userData.side;
          page.position.set(side * (0.108 + rip * 0.16), rip * side * 0.03, rip * 0.04);
          page.rotation.set(rip * 0.3, side * (-0.34 + rip * 0.5), side * rip * 0.55);
        }
        spine.visible = rip < 0.35;
        rig.head.rotation.x = 0.16;
        rig.jaw.rotation.x = 0.42;
        rig.leftArm.rotation.set(-1.05, -0.25 - rip * 0.3, -0.12 + shake + rip * 0.5);
        rig.rightArm.rotation.set(-1.05, 0.25 + rip * 0.3, 0.12 - shake - rip * 0.5);
      } else if (torn) {
        // Enraged red-eyed berserker claw swings!
        const slashRate = attacking || casting ? frame * Math.PI * 4 : t * 14;
        if (attacking || casting) {
          const claw = Math.sin(slashRate);
          rig.leftArm.rotation.set(-1.45 + claw * 0.78, -0.15, 0.22);
          rig.rightArm.rotation.set(-1.45 - claw * 0.78, 0.15, -0.22);
          rig.torso.rotation.x += 0.26;
          rig.torso.rotation.y = claw * 0.28;
          rig.jaw.rotation.x = 0.36 + Math.abs(claw) * 0.18;
        } else {
          rig.jaw.rotation.x = 0.26 + Math.abs(Math.sin(t * 8)) * 0.14;
        }
      } else {
        // Holding newspaper comfortably in both hands while peering down over glasses
        newspaper.position.set(0, 0.23 + Math.sin(t * 2.5) * 0.008, 0.31);
        newspaper.rotation.set(-0.28, 0, 0);
        spine.visible = true;
        for (const page of pages) {
          const side = page.userData.side;
          page.position.set(side * 0.108, 0, 0);
          page.rotation.set(0, side * -0.34, 0);
        }
        if (!attacking && !casting) {
          rig.leftArm.rotation.set(-0.98, -0.32, -0.16);
          rig.rightArm.rotation.set(-0.98, 0.32, 0.16);
          rig.head.rotation.x = 0.12;
        } else {
          // Lower newspaper briefly to bite!
          const bite = Math.sin(frame * Math.PI);
          newspaper.position.y = 0.23 - bite * 0.11;
          newspaper.rotation.x = -0.28 - bite * 0.45;
        }
      }
    },
  };
}

// ============================================================================
// 7. classic-pole-vaulting — 撑杆僵尸 (Athletic Red Tracksuit & Vaulting Pole)
// ============================================================================
function buildPoleVaultingZombie() {
  const trackRed = 0xc92525;
  const rig = buildZombieHumanoid({
    skinColor: 0x80a47d,
    coatColor: trackRed,
    pantsColor: 0x9e1b1b,
    shirtColor: 0xf4f4f0,
    tieColor: null,
    hairColor: null,
    scale: 1.03,
    bulk: 0.95,
    hunched: 0.04,
  });

  const whiteMat = mat(0xf5f5f2, { roughness: 0.4 });
  const redShoeMat = mat(0xd62828, { roughness: 0.46 });
  const hairBrown = mat(0x6e4320, { roughness: 0.56 });

  // White athletic racing stripes on sleeves, chest & track shorts + running sneakers
  rig.torso.add(
    part(geometries.box, whiteMat, [0, 0.25, 0.105], [0.31, 0.04, 0.018]),
    part(geometries.box, mat(0x1f2430), [0, 0.38, 0.08], [0.16, 0.045, 0.08]),
  );
  for (const [arm, side] of [
    [rig.leftArm, 1],
    [rig.rightArm, -1],
  ]) {
    arm.add(part(geometries.box, whiteMat, [side * 0.052, -0.14, 0], [0.014, 0.24, 0.028]));
  }
  for (const [leg, side] of [
    [rig.leftLeg, 1],
    [rig.rightLeg, -1],
  ]) {
    leg.add(
      part(geometries.box, whiteMat, [side * 0.058, -0.18, 0], [0.014, 0.24, 0.03]),
      part(geometries.cyl, whiteMat, [0, -0.33, 0], [0.056, 0.07, 0.056]),
      part(geometries.box, redShoeMat, [0, -0.376, 0.04], [0.118, 0.076, 0.195]),
      part(geometries.box, whiteMat, [0, -0.405, 0.04], [0.122, 0.02, 0.2]),
    );
  }

  // Athletic headband + swept 3D pompadour hair!
  rig.head.add(
    part(geometries.cyl, whiteMat, [0, 0.258, 0.01], [0.172, 0.036, 0.17]),
    part(geometries.cyl, redShoeMat, [0, 0.258, 0.012], [0.174, 0.014, 0.172]),
    // Headband tails fluttering behind
    part(geometries.box, whiteMat, [-0.04, 0.24, -0.175], [0.026, 0.09, 0.012], [0.45, 0, -0.25]),
    part(geometries.box, whiteMat, [0.03, 0.245, -0.175], [0.024, 0.08, 0.012], [0.52, 0, 0.22]),
  );
  rig.headTop.add(
    part(geometries.lowSphere, hairBrown, [0, 0.03, 0.055], [0.145, 0.082, 0.185], [-0.24, 0, 0]),
    part(geometries.cone, hairBrown, [0, 0.07, 0.18], [0.088, 0.14, 0.075], [1.18, 0, 0]),
    part(geometries.lowSphere, hairBrown, [0, -0.02, -0.05], [0.148, 0.09, 0.12]),
  );

  // Long flexible 3D fiberglass vaulting pole gripped in right hand!
  // In handRight local space: +Z points UP when rightArm.rotation.x ~ -PI/2, -Y points FORWARD
  const polePivot = group([-0.02, -0.02, 0], [0.55, 0, 0]);
  const poleFiberglass = mat(0xf2ebd4, { roughness: 0.26, metalness: 0.12 });
  const gripTapeMat = mat(0x22252a, { roughness: 0.65 });
  const swordGlowMat = glowMat(0xffd24d, 1.45);

  const poleShaft = part(geometries.cyl, poleFiberglass, [0, 0.32, 0], [0.02, 1.52, 0.02]);
  const grip1 = part(geometries.cyl, gripTapeMat, [0, 0.04, 0], [0.024, 0.2, 0.024]);
  const grip2 = part(geometries.cyl, gripTapeMat, [0, 0.34, 0], [0.023, 0.14, 0.023]);
  const tipCap = part(geometries.capsule, redShoeMat, [0, 1.08, 0], [0.026, 0.055, 0.026]);
  const tailCap = part(geometries.lowSphere, gripTapeMat, [0, -0.44, 0], [0.026, 0.032, 0.026]);
  const swordBlade = part(geometries.cone, swordGlowMat, [0, 0.68, 0], [0.055, 0.85, 0.016]);
  swordBlade.visible = false;

  polePivot.add(poleShaft, grip1, grip2, tipCap, tailCap, swordBlade);
  rig.handRight.add(polePivot);
  const poleMuzzle = group([0, 1.08, 0]);
  polePivot.add(poleMuzzle);

  const { outer, inner, anchors } = wrapHumanoidRig(rig);
  anchors.muzzle = poleMuzzle;

  return {
    root: outer,
    height: 1.18,
    anchors,
    update(ctx = {}) {
      resetRigExtras(rig);
      const { t, frame, entity, dying, attacking, casting, moving } = resolveCtxState(ctx);
      const poleCast = entity.poleCast;

      animateHumanoid(rig, ctx, {
        armRaise: -0.78,
        walkSpeed: 7.4,
        stride: 0.68,
        bounce: 0.055,
        limp: 0.02,
      });
      if (dying) return;

      const poleFlying = Boolean(poleCast?.launched);
      polePivot.visible = !poleFlying;
      swordBlade.visible = Boolean(poleCast?.mode === 5 && !poleFlying);
      polePivot.rotation.set(0.75, 0, 0.06);

      if (poleCast) {
        const now = ctx.time ?? t;
        const p = clamp01((now - (poleCast.start ?? 0)) / Math.max(0.2, (poleCast.launchAt ?? 0.6) - (poleCast.start ?? 0)));
        if (!poleFlying) {
          // Draw back javelin/sword-pole overhead to hurl!
          rig.torso.rotation.x = -0.22 * p + 0.1;
          rig.rightArm.rotation.set(-2.35 - p * 0.45, -0.2, -0.18);
          rig.leftArm.rotation.set(-1.15, 0.25, 0.28);
          polePivot.rotation.set(1.42, 0, 0);
        } else {
          // Follow-through throw lunge
          rig.torso.rotation.x = 0.36;
          rig.rightArm.rotation.set(-1.1, 0.15, -0.1);
        }
      } else if (attacking || casting) {
        // Dynamic pole thrust / vault sweep!
        const thrust = Math.sin(frame * Math.PI);
        rig.rightArm.rotation.set(-1.35 - thrust * 0.38, 0.12, -0.12);
        rig.leftArm.rotation.set(-1.18, -0.35, -0.15);
        polePivot.rotation.set(1.28 + thrust * 0.24, 0, 0);
        inner.position.y = Math.sin(frame * Math.PI) * 0.11;
      } else {
        // Carrying the long vaulting pole angled along right side with both hands
        const bob = moving ? Math.sin(t * 7.4) * 0.08 : Math.sin(t * 2.2) * 0.03;
        rig.rightArm.rotation.set(-0.72 + bob, 0.08, -0.14);
        rig.leftArm.rotation.set(-0.98 - bob * 0.6, -0.46, -0.22);
        polePivot.rotation.set(0.92 - bob * 0.4, 0, 0.04);
      }
    },
  };
}

// ============================================================================
// 8. male-cartoon-zombie — 红衫僵尸 (Crimson Martial-Arts Fighter Zombie)
// ============================================================================
function buildMaleCartoonZombie() {
  const skinColor = 0x82a886;
  const crimsonJacket = 0xc71c2b;
  const darkGiPants = 0x1e2029;
  const rig = buildZombieHumanoid({
    skinColor,
    coatColor: crimsonJacket,
    pantsColor: darkGiPants,
    shirtColor: 0x261d24,
    tieColor: null,
    hairColor: null,
    scale: 1.05,
    bulk: 1.05,
    hunched: 0.02,
  });

  const goldTrim = mat(0xf2be42, { roughness: 0.32, metalness: 0.45 });
  const beltBlack = mat(0x15151c, { roughness: 0.55 });
  const hairDark = mat(0x1a1722, { roughness: 0.52 });
  const wrapWhite = mat(0xeae6dc, { roughness: 0.6 });
  const fistChiGlow = glowMat(0xff4824, 1.65, 0.78);

  // Upturned crimson kung-fu collar, gold frog clasps & tied black martial belt with sash tails
  rig.torso.add(
    part(geometries.cyl, mat(crimsonJacket, { roughness: 0.48 }), [0, 0.39, 0.01], [0.095, 0.055, 0.095]),
    part(geometries.box, goldTrim, [0, 0.31, 0.114], [0.09, 0.016, 0.016]),
    part(geometries.box, goldTrim, [0, 0.24, 0.114], [0.09, 0.016, 0.016]),
    part(geometries.box, goldTrim, [0, 0.17, 0.114], [0.09, 0.016, 0.016]),
    part(geometries.box, beltBlack, [0, 0.065, 0], [0.355, 0.058, 0.235]),
    part(geometries.lowSphere, beltBlack, [0.03, 0.06, 0.125], [0.036, 0.034, 0.028]),
    part(geometries.box, beltBlack, [0.055, -0.02, 0.128], [0.036, 0.15, 0.014], [-0.12, 0, 0.22]),
    part(geometries.box, beltBlack, [0.01, -0.025, 0.13], [0.034, 0.16, 0.014], [-0.08, 0, -0.14]),
  );

  // Taped martial forearm wraps & glowing crimson chi fists!
  const fistAuras = [];
  for (const [arm, hand] of [
    [rig.leftArm, rig.handLeft],
    [rig.rightArm, rig.handRight],
  ]) {
    arm.add(part(geometries.cyl, wrapWhite, [0, -0.29, 0], [0.049, 0.11, 0.049]));
    const aura = part(geometries.lowSphere, fistChiGlow, [0, -0.03, 0.015], [0.078, 0.082, 0.078]);
    const ring = part(
      geometries.torus,
      glowMat(0xffaa33, 1.5),
      [0, -0.03, 0.015],
      [0.072, 0.072, 0.045],
      [Math.PI * 0.5, 0, 0],
    );
    hand.add(aura, ring);
    fistAuras.push(aura, ring);
  }

  // Dynamic spiky martial-arts anime hair + fierce crimson headband & brow!
  rig.head.add(
    part(geometries.cyl, mat(crimsonJacket), [0, 0.245, 0.01], [0.173, 0.03, 0.171]),
    part(geometries.box, hairDark, [0.07, 0.225, 0.155], [0.085, 0.024, 0.03], [0.1, 0, -0.32]),
    part(geometries.box, hairDark, [-0.07, 0.225, 0.155], [0.085, 0.024, 0.03], [0.1, 0, 0.32]),
  );
  for (const [sx, sy, sz, rx, rz, h] of [
    [0, 0.07, 0.03, 0.35, 0, 0.16],
    [0.08, 0.055, 0.01, 0.15, -0.58, 0.15],
    [-0.08, 0.055, 0.01, 0.15, 0.58, 0.15],
    [0.12, 0.02, -0.04, -0.32, -0.88, 0.14],
    [-0.12, 0.02, -0.04, -0.32, 0.88, 0.14],
    [0, 0.05, -0.08, -0.65, 0, 0.17],
    [0.05, 0.065, -0.03, -0.2, -0.32, 0.15],
  ]) {
    rig.headTop.add(part(geometries.cone, hairDark, [sx, sy, sz], [0.052, h, 0.052], [rx, 0, rz]));
  }

  const { outer, inner, anchors } = wrapHumanoidRig(rig);

  return {
    root: outer,
    height: 1.22,
    anchors,
    update(ctx = {}) {
      resetRigExtras(rig);
      const { t, frame, entity, dying, attacking, casting, moving } = resolveCtxState(ctx);
      const ascending = Boolean(entity.redAscend);
      const flashing = Boolean(entity.redFlash || entity.redPunch);

      animateHumanoid(rig, ctx, {
        armRaise: -0.92,
        walkSpeed: 7.0,
        stride: 0.62,
        limp: 0.01,
        melee: true,
      });
      if (dying) return;

      // Pulse glowing chi fists
      const chiScale = attacking || casting || flashing || ascending ? 1.28 + Math.sin(t * 20) * 0.15 : 0.92 + Math.sin(t * 5) * 0.08;
      for (let i = 0; i < fistAuras.length; i += 2) {
        fistAuras[i].scale.set(0.078 * chiScale, 0.082 * chiScale, 0.078 * chiScale);
        fistAuras[i + 1].rotation.z = t * 5;
      }

      if (ascending) {
        // 5★ 阳光普照 — levitating open-armed martial ascension pose!
        rig.pelvis.position.y = 0.52 + Math.sin(t * 5) * 0.04;
        rig.torso.rotation.set(-0.22, 0, 0);
        rig.head.rotation.x = -0.28;
        rig.leftArm.rotation.set(-0.85, 0, 1.15);
        rig.rightArm.rotation.set(-0.85, 0, -1.15);
        rig.leftLeg.rotation.x = 0.18;
        rig.rightLeg.rotation.x = 0.35;
      } else if (attacking || casting || flashing) {
        // Dynamic two-stage martial combo: blazing straight-punch -> high roundhouse kick!
        const f = clamp01(frame);
        if (f < 0.54) {
          const p = Math.sin((f / 0.54) * Math.PI);
          rig.torso.rotation.set(0.24, -0.48 * p, 0);
          rig.rightArm.rotation.set(-1.58, 0.12, -0.05);
          rig.leftArm.rotation.set(-0.52, -0.35, 0.36);
          inner.position.z = 0.11 * p;
        } else {
          // High martial roundhouse kick!
          const k = Math.sin(((f - 0.54) / 0.46) * Math.PI);
          rig.torso.rotation.set(-0.24 * k, 0.42 * k, 0.22 * k);
          rig.rightLeg.rotation.set(-1.48 * k, 0, -0.38 * k);
          rig.leftArm.rotation.set(-1.35, -0.2, 0.35);
          rig.rightArm.rotation.set(-0.85, 0.25, -0.45);
          inner.position.y = 0.06 * k;
        }
      } else if (!moving) {
        // Poised kung-fu guard stance in idle!
        const breath = Math.sin(t * 3.4);
        rig.pelvis.position.y = 0.425 + breath * 0.012;
        rig.torso.rotation.y = -0.28;
        rig.head.rotation.y = 0.26;
        rig.rightArm.rotation.set(-1.32 + breath * 0.05, 0.24, -0.18);
        rig.leftArm.rotation.set(-0.88 - breath * 0.05, -0.28, 0.25);
        rig.leftLeg.rotation.set(-0.14, 0, 0.07);
        rig.rightLeg.rotation.set(0.16, 0, -0.07);
      }
    },
  };
}

// ============================================================================
// 9. classic-imp — 小鬼僵尸 (Compact ~0.72m Mischievous Big-Headed Imp)
// ============================================================================
function buildClassicImp() {
  const skinColor = 0x86ab78;
  const darkSkin = 0x618255;
  const skinMat = mat(skinColor, { roughness: 0.54 });
  const darkSkinMat = mat(darkSkin, { roughness: 0.62 });
  const vestMat = mat(0x524634, { roughness: 0.68 });
  const pantsMat = mat(0x364454, { roughness: 0.65 });
  const bootMat = mat(0x261e18, { roughness: 0.72 });
  const toothMat = mat(0xf5ecc6, { roughness: 0.32 });
  const ropeMat = mat(0xb89b67, { roughness: 0.7 });

  const outer = group();
  const inner = group();
  outer.add(inner);

  // Stubby pelvis at y = 0.23
  const pelvis = group([0, 0.23, 0]);
  inner.add(pelvis);
  pelvis.add(
    part(geometries.box, pantsMat, [0, 0, 0], [0.21, 0.09, 0.15]),
    part(geometries.torus, ropeMat, [0, 0.038, 0], [0.105, 0.082, 0.08], [Math.PI * 0.5, 0, 0]),
  );

  const makeStubbyLeg = (side) => {
    const leg = group([side * 0.072, -0.02, 0]);
    leg.add(
      part(geometries.cyl, pantsMat, [0, -0.075, 0], [0.048, 0.13, 0.048]),
      part(geometries.cyl, skinMat, [0, -0.145, 0], [0.038, 0.06, 0.038]),
      part(geometries.box, bootMat, [0, -0.185, 0.028], [0.092, 0.056, 0.145]),
      part(geometries.lowSphere, bootMat, [0, -0.19, 0.085], [0.048, 0.034, 0.045]),
    );
    pelvis.add(leg);
    return leg;
  };
  const leftLeg = makeStubbyLeg(1);
  const rightLeg = makeStubbyLeg(-1);

  // Compact plump torso (y = 0.03 .. 0.25 above pelvis)
  const torso = group([0, 0.03, 0], [0.18, 0, 0]);
  pelvis.add(torso);
  torso.add(
    part(geometries.lowSphere, skinMat, [0, 0.105, 0.01], [0.125, 0.115, 0.105]),
    part(geometries.box, vestMat, [0, 0.115, -0.005], [0.235, 0.2, 0.165]),
    part(geometries.box, skinMat, [0, 0.11, 0.062], [0.095, 0.17, 0.045]),
    part(geometries.box, ropeMat, [0, 0.12, 0.084], [0.032, 0.22, 0.018], [0, 0, 0.62]),
  );

  // Frantic scrabbling clawed arms
  const makeImpArm = (side) => {
    const arm = group([side * 0.145, 0.185, 0.02], [-1.25, 0, side * 0.16]);
    const hand = group([0, -0.22, 0]);
    arm.add(
      part(geometries.cyl, vestMat, [0, -0.055, 0], [0.042, 0.09, 0.042]),
      part(geometries.cyl, skinMat, [0, -0.145, 0], [0.034, 0.13, 0.034]),
      hand,
    );
    hand.add(
      part(geometries.lowSphere, skinMat, [0, -0.01, 0.01], [0.042, 0.044, 0.034]),
      part(geometries.cone, toothMat, [-0.022, -0.052, 0.026], [0.011, 0.045, 0.011], [Math.PI * 0.85, 0, -0.15]),
      part(geometries.cone, toothMat, [0, -0.056, 0.03], [0.012, 0.05, 0.012], [Math.PI * 0.85, 0, 0]),
      part(geometries.cone, toothMat, [0.022, -0.052, 0.026], [0.011, 0.045, 0.011], [Math.PI * 0.85, 0, 0.15]),
    );
    torso.add(arm);
    return { arm, hand };
  };
  const leftArmRig = makeImpArm(1);
  const rightArmRig = makeImpArm(-1);

  // Oversized mischievous grinning imp zombie head! (tops out around ~0.73m)
  const head = group([0, 0.22, 0.025], [-0.1, 0, 0]);
  torso.add(head);
  head.add(
    part(geometries.sphere, skinMat, [0, 0.145, 0.01], [0.168, 0.162, 0.158]),
    // Pointed goblin-imp ears
    part(geometries.cone, darkSkinMat, [0.185, 0.155, -0.01], [0.034, 0.095, 0.024], [0, 0, -1.25]),
    part(geometries.cone, darkSkinMat, [-0.185, 0.155, -0.01], [0.034, 0.095, 0.024], [0, 0, 1.25]),
  );

  // Big asymmetric bug-eyes
  const scleraMat = mat(0xfaf3b8, { roughness: 0.18 });
  const pupilMat = mat(0x141614, { roughness: 0.1 });
  head.add(
    part(geometries.lowSphere, scleraMat, [0.072, 0.162, 0.138], [0.058, 0.062, 0.042]),
    part(geometries.lowSphere, pupilMat, [0.074, 0.162, 0.175], [0.024, 0.026, 0.016]),
    part(geometries.lowSphere, scleraMat, [-0.07, 0.154, 0.14], [0.045, 0.048, 0.035]),
    part(geometries.lowSphere, pupilMat, [-0.068, 0.156, 0.17], [0.02, 0.022, 0.014]),
  );

  // Huge grinning jaw packed with jagged teeth
  const jaw = group([0, 0.055, 0.045]);
  jaw.add(part(geometries.box, darkSkinMat, [0, -0.012, 0.065], [0.195, 0.058, 0.135]));
  for (const tx of [-0.062, -0.022, 0.018, 0.058]) {
    jaw.add(part(geometries.cone, toothMat, [tx, 0.028, 0.118], [0.014, 0.034, 0.014]));
  }
  head.add(jaw);

  const headTop = group([0, 0.295, 0.01]);
  const hairMat = mat(0x2b241d, { roughness: 0.72 });
  headTop.add(
    part(geometries.cone, hairMat, [0, 0.03, 0], [0.015, 0.065, 0.015], [0.15, 0, 0.12]),
    part(geometries.cone, hairMat, [-0.03, 0.026, 0.01], [0.013, 0.055, 0.013], [0.2, 0, -0.35]),
  );
  head.add(headTop);

  const mouth = group([0, 0.075, 0.175]);
  head.add(mouth);
  const headAnchor = group([0, 0.03, 0]);
  headTop.add(headAnchor);
  const center = group([0, 0.12, 0.03]);
  torso.add(center);
  setRigMeta(outer, { inner, torso, hand: rightArmRig.hand });

  return {
    root: outer,
    height: 0.73,
    anchors: { mouth, head: headAnchor, center },
    update(ctx = {}) {
      const { t, frame, entity, dying, attacking, casting, moving } = resolveCtxState(ctx);
      inner.position.set(0, 0, 0);
      inner.rotation.set(0, 0, 0);

      if (dying) {
        const p = clamp01(ctx.frame ?? 0.85);
        inner.rotation.x = -p * 1.42;
        inner.rotation.z = p * 0.28;
        inner.position.y = -p * 0.04;
        jaw.rotation.x = 0.36 * p;
        return;
      }

      const impAct = entity.impAction;
      const frantic = Boolean(impAct || attacking || casting);
      const cyc = t * (moving || impAct?.kind === 'dash' ? 13.5 : 4.6);

      pelvis.position.y = 0.23 + (moving ? Math.abs(Math.sin(cyc)) * 0.045 : Math.sin(cyc) * 0.016);
      pelvis.rotation.z = Math.sin(cyc) * (moving ? 0.09 : 0.04);
      leftLeg.rotation.x = moving ? Math.sin(cyc) * 0.75 : 0;
      rightLeg.rotation.x = moving ? -Math.sin(cyc) * 0.75 : 0.05;

      if (frantic) {
        // Hyperactive pouncing double-claw scrabble & chattering bite!
        const scrabble = Math.sin((attacking ? frame * Math.PI * 4 : t * 22));
        const hop = Math.sin(frame * Math.PI);
        inner.position.y = (impAct?.kind === 'leap' ? 0.18 : 0.07) * hop;
        torso.rotation.x = 0.34;
        torso.rotation.y = scrabble * 0.24;
        leftArmRig.arm.rotation.set(-1.55 + scrabble * 0.72, 0, 0.22);
        rightArmRig.arm.rotation.set(-1.55 - scrabble * 0.72, 0, -0.22);
        head.rotation.x = -0.05 + Math.abs(scrabble) * 0.12;
        jaw.rotation.x = 0.18 + Math.abs(scrabble) * 0.34;
      } else {
        torso.rotation.x = 0.18 + Math.sin(cyc) * 0.05;
        torso.rotation.y = Math.sin(cyc * 0.7) * 0.08;
        leftArmRig.arm.rotation.set(-1.22 + Math.sin(cyc * 1.3) * 0.28, 0, 0.18);
        rightArmRig.arm.rotation.set(-1.22 - Math.sin(cyc * 1.3) * 0.28, 0, -0.18);
        head.rotation.set(-0.1 + Math.sin(cyc) * 0.06, Math.sin(cyc * 0.5) * 0.12, Math.cos(cyc * 0.8) * 0.08);
        jaw.rotation.x = 0.12 + Math.abs(Math.sin(t * 6.5)) * 0.16;
      }
    },
  };
}

// Helper for crisp grid-snapped 3D BoxGeometry voxel sculptures
function addVoxelBlocks(parent, unit, blocks) {
  for (const [gx, gy, gz, gw, gh, gd, material] of blocks) {
    parent.add(
      part(
        geometries.box,
        material,
        [gx * unit, gy * unit, gz * unit],
        [gw * unit, gh * unit, gd * unit],
      ),
    );
  }
}

// ============================================================================
// 10. chibi-zombie — 绿衣像素僵尸 (True 3D Voxel-Art Blocky Green-Tunic Zombie)
// ============================================================================
function buildChibiVoxelZombie() {
  const u = 0.052; // crisp 5.2cm 3D voxel unit
  const vMat = (c) => mat(c, { roughness: 0.44, metalness: 0.06, flatShading: true });

  const skinLight = vMat(0x7cc470);
  const skinMid = vMat(0x5fa455);
  const skinShadow = vMat(0x437a3c);
  const hairVox = vMat(0x244024);
  const tunicBright = vMat(0x2eb84e);
  const tunicShade = vMat(0x1f8737);
  const collarCream = vMat(0xdff5d8);
  const beltBrown = vMat(0x4a3525);
  const buckleGold = vMat(0xf5c842);
  const pantsBlue = vMat(0x2c4268);
  const bootDark = vMat(0x1c222b);
  const eyeWhite = vMat(0xf6fff5);
  const pupilBlack = vMat(0x101820);
  const frostPixel = glowMat(0x66f0ff, 1.35);

  const outer = group();
  const inner = group();
  outer.add(inner);

  // Voxel Pelvis at y = 6.15 * u (boots flush at y = 0)
  const pelvis = group([0, 6.15 * u, 0]);
  inner.add(pelvis);
  addVoxelBlocks(pelvis, u, [
    [0, 0, 0, 5, 1.6, 3.2, pantsBlue],
    [0, 0.9, 0, 5.2, 0.9, 3.4, beltBrown],
    [0, 0.9, 1.6, 1.4, 1.0, 0.5, buckleGold],
  ]);

  const makeVoxelLeg = (side) => {
    const leg = group([side * 1.45 * u, -0.6 * u, 0]);
    addVoxelBlocks(leg, u, [
      [0, -1.6, 0, 2.0, 3.0, 2.2, pantsBlue],
      [0, -3.5, 0, 1.9, 1.4, 2.1, tunicShade],
      [0, -4.9, 0.45, 2.2, 1.8, 3.1, bootDark],
      [0, -5.3, 1.6, 2.0, 1.0, 1.0, bootDark],
    ]);
    pelvis.add(leg);
    return leg;
  };
  const leftLeg = makeVoxelLeg(1);
  const rightLeg = makeVoxelLeg(-1);

  // Blocky Green Voxel Tunic Torso
  const torso = group([0, 1.3 * u, 0]);
  pelvis.add(torso);
  addVoxelBlocks(torso, u, [
    [0, 2.6, 0, 5.6, 5.0, 3.4, tunicBright],
    [0, 1.0, -0.05, 5.8, 1.6, 3.5, tunicShade],
    [-2.4, 4.3, 0, 1.4, 1.8, 3.6, tunicShade],
    [2.4, 4.3, 0, 1.4, 1.8, 3.6, tunicShade],
    [0, 4.7, 1.5, 2.4, 1.0, 0.7, collarCream],
    [0, 3.1, 1.65, 1.4, 1.4, 0.5, frostPixel],
  ]);

  // Segmented 3D Voxel Arms with Frost-Pixel Knuckles
  const makeVoxelArm = (side) => {
    const arm = group([side * 3.5 * u, 4.5 * u, 0.2 * u], [-1.2, 0, 0]);
    const hand = group([0, -5.2 * u, 0]);
    addVoxelBlocks(arm, u, [
      [0, -0.9, 0, 1.9, 2.2, 2.0, tunicBright],
      [0, -2.9, 0, 1.6, 2.4, 1.6, skinLight],
      [0, -4.4, 0, 1.5, 1.2, 1.5, skinMid],
    ]);
    addVoxelBlocks(hand, u, [
      [0, -0.4, 0.2, 1.9, 1.6, 1.9, skinMid],
      [0, -1.1, 0.6, 1.7, 0.8, 0.9, frostPixel],
    ]);
    arm.add(hand);
    torso.add(arm);
    return { arm, hand };
  };
  const leftArm = makeVoxelArm(1);
  const rightArm = makeVoxelArm(-1);

  // Chunky Chibi 3D Voxel Zombie Head + Articulated Voxel Jaw
  const head = group([0, 5.2 * u, 0.1 * u]);
  torso.add(head);
  addVoxelBlocks(head, u, [
    [0, 0.4, 0, 2.4, 1.0, 2.4, skinShadow],
    [0, 3.6, 0, 6.8, 5.6, 6.0, skinLight],
    [0, 5.4, 2.9, 6.6, 1.1, 0.8, skinShadow], // stepped voxel brow
    [0, 6.5, 0, 7.0, 1.0, 6.2, hairVox],
    [-2.2, 7.2, 0.8, 1.6, 0.9, 1.8, hairVox],
    [1.6, 7.3, -0.6, 2.0, 1.0, 2.0, hairVox],
    [0, 6.0, 3.1, 1.6, 0.9, 0.6, hairVox], // blocky bangs pixel
    // Protruding 3D voxel ears & nose
    [3.7, 3.4, -0.2, 0.8, 1.8, 1.4, skinMid],
    [-3.7, 3.4, -0.2, 0.8, 1.8, 1.4, skinMid],
    [0, 2.9, 3.2, 1.1, 1.1, 0.8, skinShadow],
    // Crisp 3D protruding pixel eyes
    [1.7, 3.9, 3.05, 1.7, 1.7, 0.5, eyeWhite],
    [1.8, 3.8, 3.35, 0.9, 0.9, 0.4, pupilBlack],
    [-1.7, 3.8, 3.05, 1.4, 1.4, 0.5, eyeWhite],
    [-1.6, 3.8, 3.35, 0.8, 0.8, 0.4, pupilBlack],
  ]);

  const jaw = group([0, 1.2 * u, 0.8 * u]);
  addVoxelBlocks(jaw, u, [
    [0, -0.2, 1.2, 5.4, 1.3, 3.4, skinMid],
    [-1.2, 0.65, 2.4, 0.9, 0.7, 0.6, eyeWhite],
    [1.1, 0.65, 2.4, 0.9, 0.7, 0.6, eyeWhite],
  ]);
  head.add(jaw);

  const mouth = group([0, 1.8 * u, 3.3 * u]);
  head.add(mouth);
  const headAnchor = group([0, 7.8 * u, 0]);
  head.add(headAnchor);
  const center = group([0, 2.8 * u, 0.5 * u]);
  torso.add(center);
  setRigMeta(outer, { inner, torso, hand: rightArm.hand });

  return {
    root: outer,
    height: 1.03,
    anchors: { mouth, head: headAnchor, center },
    update(ctx = {}) {
      const { t, frame, entity, dying, attacking, casting, moving } = resolveCtxState(ctx);
      inner.position.set(0, 0, 0);
      inner.rotation.set(0, 0, 0);

      if (dying) {
        const p = clamp01(ctx.frame ?? 0.85);
        inner.rotation.x = -p * 1.45;
        inner.position.y = -p * 0.05;
        jaw.rotation.x = 0.35 * p;
        return;
      }

      const pixelCast = entity.pixelCast;
      const cyc = t * (moving ? 6.8 : 2.6);
      pelvis.position.y = 6.15 * u + (moving ? Math.abs(Math.sin(cyc)) * 0.045 : Math.sin(cyc) * 0.012);
      leftLeg.rotation.x = moving ? Math.sin(cyc) * 0.62 : 0;
      rightLeg.rotation.x = moving ? -Math.sin(cyc) * 0.62 : 0;

      if (pixelCast || attacking || casting) {
        // Snappy frost-pixel punch / jump strike!
        const punch = Math.sin(frame * Math.PI);
        if (pixelCast?.kind === 'jump') {
          inner.position.y = punch * 0.22;
        }
        torso.rotation.y = -0.35 * punch;
        torso.rotation.x = 0.18 * punch;
        rightArm.arm.rotation.set(-1.58, 0.1, -0.05);
        rightArm.arm.position.z = (0.2 + punch * 1.4) * u;
        leftArm.arm.rotation.set(-0.75, 0, 0.18);
        jaw.rotation.x = 0.28 * punch;
      } else {
        rightArm.arm.position.z = 0.2 * u;
        torso.rotation.set(0.06, Math.sin(cyc * 0.6) * 0.06, 0);
        leftArm.arm.rotation.set(-1.22 + Math.sin(cyc) * 0.18, 0, 0.08);
        rightArm.arm.rotation.set(-1.22 - Math.sin(cyc) * 0.18, 0, -0.08);
        head.rotation.set(Math.sin(cyc) * 0.05, Math.sin(cyc * 0.5) * 0.08, 0);
        jaw.rotation.x = 0.08 + Math.max(0, Math.sin(t * 3.5)) * 0.12;
      }
    },
  };
}

// ============================================================================
// 11. nes-zombie — 复古像素僵尸 (Retro 8-Bit NES Palette Voxel Zombie, Stepped Anim!)
// ============================================================================
function buildNesVoxelZombie() {
  const u = 0.054;
  // Classic 8-bit NES Famicom palette: Teal/Cyan skin, Royal Purple & Dark Violet coat, Hot Magenta accents!
  const nesMat = (c) => mat(c, { roughness: 0.38, metalness: 0.08, flatShading: true });
  const tealSkin = nesMat(0x00a8a8);
  const cyanHi = nesMat(0x54fcfc);
  const darkTeal = nesMat(0x005868);
  const purpleCoat = nesMat(0x6828b8);
  const deepViolet = nesMat(0x3c1078);
  const navyPants = nesMat(0x201888);
  const magentaTrim = nesMat(0xf838b0);
  const eyeGlow = glowMat(0xff4cd8, 1.65);
  const pixelYellow = glowMat(0xfce044, 1.3);

  const outer = group();
  const inner = group();
  outer.add(inner);

  const pelvis = group([0, 5.55 * u, 0]);
  inner.add(pelvis);
  addVoxelBlocks(pelvis, u, [
    [0, 0, 0, 5.0, 1.6, 3.0, navyPants],
    [0, 0.9, 0, 5.2, 0.8, 3.2, magentaTrim],
    [0, 0.9, 1.6, 1.2, 0.9, 0.5, cyanHi],
  ]);

  const makeNesLeg = (side) => {
    const leg = group([side * 1.45 * u, -0.6 * u, 0]);
    addVoxelBlocks(leg, u, [
      [0, -1.8, 0, 1.9, 3.4, 2.1, navyPants],
      [0, -4.4, 0.5, 2.2, 1.8, 3.2, deepViolet],
      [0, -4.9, 1.7, 2.0, 0.8, 1.0, magentaTrim],
    ]);
    pelvis.add(leg);
    return leg;
  };
  const leftLeg = makeNesLeg(1);
  const rightLeg = makeNesLeg(-1);

  const torso = group([0, 1.2 * u, 0]);
  pelvis.add(torso);
  addVoxelBlocks(torso, u, [
    [0, 2.7, 0, 5.8, 5.2, 3.3, purpleCoat],
    [-2.7, 4.4, 0, 1.6, 2.0, 3.6, deepViolet],
    [2.7, 4.4, 0, 1.6, 2.0, 3.6, deepViolet],
    [-3.1, 5.3, 0, 1.0, 0.8, 3.6, magentaTrim], // stepped 8-bit shoulder pixels
    [3.1, 5.3, 0, 1.0, 0.8, 3.6, magentaTrim],
    [0, 3.0, 1.6, 1.2, 3.6, 0.5, magentaTrim], // 8-bit pixel tie
    [0, 4.7, 1.65, 1.6, 0.9, 0.6, cyanHi],
  ]);

  const makeNesArm = (side) => {
    const arm = group([side * 3.7 * u, 4.4 * u, 0.2 * u], [-1.3, 0, 0]);
    addVoxelBlocks(arm, u, [
      [0, -1.1, 0, 1.8, 2.6, 1.9, purpleCoat],
      [0, -3.2, 0, 1.6, 2.2, 1.6, tealSkin],
      [0, -4.8, 0.3, 1.8, 1.6, 2.0, cyanHi],
      [0, -5.6, 0.7, 1.6, 0.9, 0.8, magentaTrim],
    ]);
    torso.add(arm);
    return arm;
  };
  const leftArm = makeNesArm(1);
  const rightArm = makeNesArm(-1);

  // Chunky Stepped 8-Bit Retro Head
  const head = group([0, 5.4 * u, 0.1 * u]);
  torso.add(head);
  addVoxelBlocks(head, u, [
    [0, 0.4, 0, 2.4, 1.0, 2.4, darkTeal],
    [0, 3.4, 0, 6.2, 5.2, 5.4, tealSkin],
    [0, 5.4, 0, 4.8, 1.4, 4.4, cyanHi], // stepped 8-bit dome crown
    [0, 6.4, 0.2, 3.0, 0.9, 3.0, deepViolet],
    [-2.4, 6.2, 0.4, 1.0, 1.2, 1.0, magentaTrim],
    [2.2, 6.3, -0.3, 1.0, 1.4, 1.0, magentaTrim],
    // Glowing 8-bit NES pixel eyes & brow
    [0, 4.7, 2.7, 6.0, 0.9, 0.6, deepViolet],
    [1.6, 3.7, 2.75, 1.5, 1.3, 0.5, eyeGlow],
    [1.7, 3.7, 3.0, 0.7, 0.7, 0.3, pixelYellow],
    [-1.6, 3.7, 2.75, 1.5, 1.3, 0.5, eyeGlow],
    [-1.7, 3.7, 3.0, 0.7, 0.7, 0.3, pixelYellow],
  ]);

  const jaw = group([0, 1.1 * u, 0.7 * u]);
  addVoxelBlocks(jaw, u, [
    [0, -0.2, 1.1, 5.0, 1.2, 3.2, darkTeal],
    [-1.4, 0.6, 2.2, 0.8, 0.7, 0.5, cyanHi],
    [0, 0.6, 2.2, 0.8, 0.7, 0.5, cyanHi],
    [1.4, 0.6, 2.2, 0.8, 0.7, 0.5, cyanHi],
  ]);
  head.add(jaw);

  const mouth = group([0, 1.8 * u, 3.0 * u]);
  head.add(mouth);
  const headAnchor = group([0, 7.2 * u, 0]);
  head.add(headAnchor);
  const center = group([0, 2.8 * u, 0.5 * u]);
  torso.add(center);
  const nesHand = group([0, -5.6 * u, 0.7 * u]);
  rightArm.add(nesHand);
  setRigMeta(outer, { inner, torso, hand: nesHand });

  return {
    root: outer,
    height: 1.02,
    anchors: { mouth, head: headAnchor, center },
    update(ctx = {}) {
      const { t, frame, dying, attacking, casting, moving } = resolveCtxState(ctx);
      inner.position.set(0, 0, 0);
      inner.rotation.set(0, 0, 0);

      // Authentic 8-bit NES discrete frame quantization (9 FPS stepped motion!)
      const stepT = Math.floor(t * 9) / 9;
      const stepF = Math.floor(clamp01(frame) * 5) / 5;

      if (dying) {
        const dp = Math.floor(clamp01(ctx.frame ?? 0.85) * 4) / 4;
        inner.rotation.x = -dp * 1.5;
        inner.position.y = -dp * 0.05;
        return;
      }

      const tick = Math.floor(stepT * (moving ? 9 : 4)) % 4;
      const legPose = moving ? [0.65, 0, -0.65, 0][tick] : 0;
      const bobSteps = moving ? [0, 0.045, 0, 0.045][tick] : [0, 0.02, 0, -0.01][tick];

      pelvis.position.y = 5.55 * u + bobSteps;
      leftLeg.rotation.x = legPose;
      rightLeg.rotation.x = -legPose;

      if (attacking || casting) {
        // Rapid 8-bit karate chop / claw strike!
        const chop = stepF < 0.4 ? -2.25 : -0.75;
        const alt = stepF < 0.4 ? -0.85 : -1.95;
        rightArm.rotation.set(chop, 0, -0.08);
        leftArm.rotation.set(alt, 0, 0.08);
        torso.rotation.x = stepF >= 0.4 ? 0.24 : -0.1;
        jaw.rotation.x = stepF >= 0.4 ? 0.34 : 0.05;
      } else {
        torso.rotation.x = 0.08;
        leftArm.rotation.set(-1.32 + legPose * 0.45, 0, 0.05);
        rightArm.rotation.set(-1.32 - legPose * 0.45, 0, -0.05);
        head.rotation.y = [0, 0.09, 0, -0.09][tick];
        jaw.rotation.x = tick % 2 === 0 ? 0.22 : 0.04;
      }
    },
  };
}

// ============================================================================
// 12. female-cartoon-zombie — 粉发僵尸 (Twin Bouncing Pink Pigtails & Glowing Claws)
// ============================================================================
function buildFemaleCartoonZombie() {
  const skinColor = 0x8cb392;
  const dressDark = 0x241c30;
  const ribbonPink = 0xe03a7c;
  const hairPink = 0xff5ca8;
  const hairLightPink = 0xff8ac2;

  const rig = buildZombieHumanoid({
    skinColor,
    coatColor: dressDark,
    pantsColor: 0x2a2038,
    shirtColor: ribbonPink,
    tieColor: null,
    hairColor: null,
    scale: 1,
    bulk: 0.86,
    hunched: 0.02,
  });

  const dressMat = mat(dressDark, { roughness: 0.52 });
  const ribbonMat = mat(ribbonPink, { roughness: 0.42 });
  const pinkHairMat = mat(hairPink, { roughness: 0.38 });
  const pinkTipMat = mat(hairLightPink, { roughness: 0.36 });
  const clawGlow = glowMat(0xff42a1, 1.7);

  // Tattered dark gothic dress skirt flares & crimson-pink corset waist bow
  const skirt = group([0, 0.01, 0]);
  skirt.add(
    part(geometries.cone, dressMat, [0, -0.08, 0], [0.22, 0.24, 0.17]),
    part(geometries.torus, ribbonMat, [0, 0.035, 0], [0.138, 0.1, 0.08], [Math.PI * 0.5, 0, 0]),
    // Back bow loops
    part(geometries.lowSphere, ribbonMat, [0.055, 0.04, -0.11], [0.048, 0.032, 0.022], [0, 0, 0.35]),
    part(geometries.lowSphere, ribbonMat, [-0.055, 0.04, -0.11], [0.048, 0.032, 0.022], [0, 0, -0.35]),
  );
  // Jagged tattered dress hem petals
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    skirt.add(
      part(
        geometries.cone,
        i % 2 === 0 ? dressMat : ribbonMat,
        [Math.cos(a) * 0.175, -0.19, Math.sin(a) * 0.135],
        [0.045, 0.095, 0.026],
        [Math.PI + Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25],
      ),
    );
  }
  rig.pelvis.add(skirt);

  // Puffed gothic shoulders & striped stockings
  for (const [arm, side] of [
    [rig.leftArm, 1],
    [rig.rightArm, -1],
  ]) {
    arm.add(part(geometries.lowSphere, dressMat, [side * 0.01, -0.03, 0], [0.068, 0.072, 0.068]));
  }
  for (const leg of [rig.leftLeg, rig.rightLeg]) {
    leg.add(
      part(geometries.cyl, ribbonMat, [0, -0.22, 0], [0.052, 0.03, 0.052]),
      part(geometries.cyl, ribbonMat, [0, -0.29, 0], [0.049, 0.03, 0.049]),
    );
  }

  // Sharp Glowing Neon-Pink Claw Hands!
  for (const hand of [rig.handLeft, rig.handRight]) {
    for (const [cx, rz, len] of [
      [-0.026, -0.18, 0.105],
      [0, 0, 0.12],
      [0.026, 0.18, 0.105],
    ]) {
      hand.add(
        part(
          geometries.cone,
          clawGlow,
          [cx, -0.095, 0.036],
          [0.013, len, 0.015],
          [Math.PI * 0.88, 0, rz],
        ),
      );
    }
  }

  // Pink hair dome, swept bangs, side locks & Twin Bouncing 3D Pink Pigtails!
  rig.head.add(
    // Glowing stylish magenta-gold eyes
    part(geometries.lowSphere, glowMat(0xff66c4, 1.35), [0.066, 0.178, 0.162], [0.042, 0.046, 0.028]),
    part(geometries.lowSphere, glowMat(0xff66c4, 1.35), [-0.066, 0.174, 0.16], [0.038, 0.042, 0.026]),
    // Hair cap & swept pink bangs
    part(geometries.dome, pinkHairMat, [0, 0.185, -0.005], [0.178, 0.168, 0.178]),
    part(geometries.lowSphere, pinkHairMat, [0.04, 0.255, 0.125], [0.11, 0.048, 0.062], [0.22, 0, -0.22]),
    part(geometries.cone, pinkTipMat, [-0.08, 0.23, 0.145], [0.042, 0.1, 0.028], [Math.PI * 0.88, 0, 0.28]),
    // Cute cheek side-locks
    part(geometries.cone, pinkHairMat, [0.155, 0.105, 0.095], [0.028, 0.13, 0.026], [Math.PI * 0.96, 0, -0.1]),
    part(geometries.cone, pinkHairMat, [-0.155, 0.105, 0.095], [0.028, 0.13, 0.026], [Math.PI * 0.96, 0, 0.1]),
  );

  const pigtails = [];
  for (const side of [-1, 1]) {
    const tailPivot = group([side * 0.168, 0.265, -0.02], [0, 0, side * -0.35]);
    // Dark gothic hair-tie ring + arched plume + sculpted multi-cone bouncing pigtail
    tailPivot.add(
      part(geometries.torus, dressMat, [0, 0, 0], [0.038, 0.038, 0.055], [0, Math.PI * 0.5, 0]),
      part(geometries.lowSphere, ribbonMat, [side * 0.015, 0.032, 0.02], [0.024, 0.024, 0.02]),
      part(geometries.lowSphere, pinkHairMat, [side * 0.095, 0.035, -0.01], [0.085, 0.068, 0.068], [0, 0, side * -0.45]),
      part(geometries.capsule, pinkHairMat, [side * 0.165, -0.065, -0.02], [0.068, 0.14, 0.068], [0.12, 0, side * 0.22]),
      part(geometries.cone, pinkTipMat, [side * 0.195, -0.22, -0.03], [0.062, 0.18, 0.058], [Math.PI - 0.15, 0, side * -0.25]),
    );
    tailPivot.userData.side = side;
    rig.head.add(tailPivot);
    pigtails.push(tailPivot);
  }

  const { outer, anchors } = wrapHumanoidRig(rig);

  return {
    root: outer,
    height: 1.16,
    anchors,
    update(ctx = {}) {
      resetRigExtras(rig);
      const { t, frame, dying, attacking, casting, moving } = resolveCtxState(ctx);

      animateHumanoid(rig, ctx, {
        armRaise: -1.16,
        walkSpeed: 6.2,
        stride: 0.56,
        bounce: 0.05,
        limp: 0.03,
        melee: true,
      });

      // Secondary bounce & swing on twin pink pigtails!
      const bounceFreq = attacking || casting ? 16 : moving ? 6.2 : 2.8;
      const bounceAmp = attacking || casting ? 0.28 : moving ? 0.2 : 0.08;
      for (const tail of pigtails) {
        const s = tail.userData.side;
        tail.rotation.z = s * -0.35 + Math.sin(t * bounceFreq + (s > 0 ? 0.4 : 0)) * bounceAmp * s;
        tail.rotation.x = Math.cos(t * bounceFreq * 0.8) * (bounceAmp * 0.65);
      }
      if (dying) return;

      if (attacking || casting) {
        // Fierce twin glowing claw X-slash combo!
        const slash = Math.sin(frame * Math.PI * 2);
        const lunge = Math.sin(frame * Math.PI);
        rig.torso.rotation.x = 0.26 * lunge + 0.08;
        rig.torso.rotation.y = slash * 0.34;
        rig.leftArm.rotation.set(-1.55 + slash * 0.72, -0.22 * slash, 0.25);
        rig.rightArm.rotation.set(-1.55 - slash * 0.72, -0.22 * slash, -0.25);
      } else {
        // Poised claw-ready sway
        rig.leftArm.rotation.z = 0.2;
        rig.rightArm.rotation.z = -0.2;
      }
    },
  };
}

// ============================================================================
// 13. classic-flag-zombie — 旗帜僵尸 (Coat Zombie with Sinusoidal 3D Brain Flag)
// ============================================================================
function buildFlagZombie() {
  const rig = buildZombieHumanoid({
    skinColor: 0x7fa37c,
    coatColor: 0x524234,
    pantsColor: 0x2f3e52,
    shirtColor: 0xded6c4,
    tieColor: 0xb82929,
    hairColor: 0x25201b,
    scale: 1,
    bulk: 1,
    hunched: 0.03,
  });
  decorateClassicCoatZombie(rig);

  // Tall 3D Wooden Flagpole held upright in right hand (handRight)
  // When rightArm.rotation.x = -1.32, rotating poleGroup.x by +1.32 aligns flagpole +Y straight UP!
  const poleGroup = group([0, -0.02, 0.02], [1.32, 0, 0]);
  const woodMat = mat(0x7c522b, { roughness: 0.62 });
  const brassMat = metalMat(0xe8be4a, 0.25, 0.84);
  const crimsonCloth = mat(0xc21d2b, { roughness: 0.54, side: T.DoubleSide });
  const darkCloth = mat(0x961420, { roughness: 0.58, side: T.DoubleSide });
  const brainPink = mat(0xf490ab, { roughness: 0.42 });
  const brainGroove = mat(0xc75b78, { roughness: 0.5 });

  // Shaft rises from -0.22m up to +1.08m above handRight (~1.58m world top)
  poleGroup.add(
    part(geometries.cyl, woodMat, [0, 0.43, 0], [0.02, 1.3, 0.02]),
    part(geometries.torus, brassMat, [0, 0.64, 0], [0.025, 0.025, 0.04], [Math.PI * 0.5, 0, 0]),
    part(geometries.torus, brassMat, [0, 1.0, 0], [0.025, 0.025, 0.04], [Math.PI * 0.5, 0, 0]),
    part(geometries.sphere, brassMat, [0, 1.11, 0], [0.042, 0.042, 0.042]),
    part(geometries.cone, brassMat, [0, 1.16, 0], [0.018, 0.048, 0.018]),
  );

  // 6 Articulated 3D Flag Cloth Segments extending back (-Z) so flag trails behind advancing zombie!
  const segCount = 6;
  const segW = 0.092;
  const flagH = 0.34;
  const flagSegments = [];
  let parentSeg = group([0, 0.82, -0.02]);
  poleGroup.add(parentSeg);

  for (let i = 0; i < segCount; i += 1) {
    const seg = group([0, 0, i === 0 ? 0 : -segW]);
    const clothMat = i % 2 === 0 ? crimsonCloth : darkCloth;
    if (i < segCount - 1) {
      seg.add(part(geometries.box, clothMat, [0, 0, -segW * 0.5], [0.014, flagH, segW * 1.04]));
    } else {
      // Tattered swallowtail battle-flag trailing tips!
      seg.add(
        part(geometries.cone, clothMat, [0, 0.085, -segW * 0.55], [0.085, segW * 1.15, 0.014], [-Math.PI * 0.5, 0, 0]),
        part(geometries.cone, clothMat, [0, -0.085, -segW * 0.55], [0.085, segW * 1.15, 0.014], [-Math.PI * 0.5, 0, 0]),
      );
    }

    // Sculpted 3D Pink Brain Emblem mounted on middle cloth segments (visible from both ±X sides!)
    if (i === 2) {
      for (const side of [-1, 1]) {
        const bx = side * 0.013;
        seg.add(
          part(geometries.lowSphere, brainPink, [bx, 0.032, -0.02], [0.012, 0.056, 0.072]),
          part(geometries.lowSphere, brainPink, [bx, 0.048, -0.055], [0.013, 0.044, 0.048]),
          part(geometries.lowSphere, brainPink, [bx, -0.005, -0.01], [0.011, 0.038, 0.052]),
          part(geometries.box, brainGroove, [bx + side * 0.004, 0.03, -0.03], [0.005, 0.01, 0.075], [0.22, 0, 0]),
          part(geometries.cyl, brainPink, [bx, -0.052, -0.035], [0.01, 0.048, 0.014], [-0.35, 0, 0]),
        );
      }
    }

    parentSeg.add(seg);
    flagSegments.push(seg);
    parentSeg = seg;
  }

  rig.handRight.add(poleGroup);
  const { outer, anchors } = wrapHumanoidRig(rig);

  return {
    root: outer,
    height: 1.15,
    anchors,
    update(ctx = {}) {
      resetRigExtras(rig);
      const { t, frame, entity, dying, attacking, casting, moving } = resolveCtxState(ctx);
      const flagCast = entity.flagCast;

      animateHumanoid(rig, ctx, {
        armRaise: -1.2,
        walkSpeed: 5.8,
        stride: 0.56,
        limp: 0.05,
      });

      // Sinusoidal travelling cloth wave across all 6 3D flag segments!
      const waveSpeed = flagCast ? 14 : moving || attacking ? 9.5 : 5.2;
      const waveAmp = flagCast ? 0.3 : moving || attacking ? 0.22 : 0.14;
      for (let i = 0; i < flagSegments.length; i += 1) {
        const phase = t * waveSpeed - i * 0.72;
        flagSegments[i].rotation.y = Math.sin(phase) * waveAmp * (0.55 + i * 0.14);
        flagSegments[i].rotation.z = Math.cos(phase * 0.7) * 0.035;
      }
      if (dying) return;

      if (flagCast || casting) {
        // Heroic war-banner rally charge / plant!
        const surge = Math.sin(t * 7) * 0.15;
        rig.rightArm.rotation.set(-1.78 + surge, 0, -0.1);
        poleGroup.rotation.set(1.62, 0, 0);
        rig.jaw.rotation.x = 0.34;
      } else if (attacking) {
        const sweep = Math.sin(frame * Math.PI);
        rig.rightArm.rotation.set(-1.52 + sweep * 0.48, 0, -0.12);
        poleGroup.rotation.set(1.42 + sweep * 0.35, 0, 0);
      } else {
        // Hold flagpole proudly upright in right hand while left arm reaches forward
        const armPitch = -1.32 + (moving ? Math.sin(t * 5.8) * 0.08 : Math.sin(t * 2.1) * 0.03);
        rig.rightArm.rotation.set(armPitch, 0, -0.08);
        poleGroup.rotation.set(-armPitch - rig.torso.rotation.x * 0.85, 0, 0);
      }
    },
  };
}

// ============================================================================
// 14. classic-conehead — 路障僵尸 (Road Traffic Cone Helmet Zombie)
// ============================================================================
function buildConeheadZombie(entity) {
  const rig = buildZombieHumanoid({
    skinColor: 0x7fa37c,
    coatColor: 0x524234,
    pantsColor: 0x2f3e52,
    shirtColor: 0xded6c4,
    tieColor: 0xb82929,
    hairColor: 0x25201b,
    scale: 1,
    bulk: 1,
    hunched: 0.04,
  });
  decorateClassicCoatZombie(rig);

  const coneHelmet = buildTrafficConeHelmet();
  rig.headTop.add(coneHelmet);
  const { outer, anchors } = wrapHumanoidRig(rig, { headPos: [0, 0.28, 0] });
  const armor = attachArmor(outer, [
    { obj: coneHelmet, kind: 'cone', fly: { vel: [0.18, 1.35, -0.75], spin: [-6.5, 2.2, 3.1], rest: 0.08 } },
  ], entity);

  return {
    root: outer,
    height: 1.24,
    anchors,
    update(ctx = {}) {
      resetRigExtras(rig);
      const { t, frame, entity, dying, attacking, casting } = resolveCtxState(ctx);
      const cast = entity.meleeCast;
      const armorVisible = armor.worn();

      animateHumanoid(rig, ctx, {
        armRaise: -1.22,
        walkSpeed: 5.0,
        stride: 0.52,
        limp: 0.065,
      });
      if (dying) return;

      if (armorVisible) coneHelmet.rotation.set(-0.09, 0.05, 0.06);
      if (cast?.kind === 'classic-conehead' || (armorVisible && casting)) {
        // Road-cone headbutt windup & slam!
        const butt = Math.sin(frame * Math.PI);
        rig.torso.rotation.x += butt * 0.42;
        rig.head.rotation.x += butt * 0.35;
        if (armorVisible) {
          rig.leftArm.rotation.set(-1.75, -0.25, -0.15);
          rig.rightArm.rotation.set(-1.75, 0.25, 0.15);
        }
      } else if (armorVisible && attacking) {
        coneHelmet.rotation.x = -0.09 + Math.sin(frame * Math.PI * 2) * 0.06;
      } else if (armorVisible) {
        coneHelmet.rotation.z = 0.06 + Math.sin(t * 2.5) * 0.025;
      }
    },
  };
}

// ============================================================================
// 15. classic-buckethead — 铁桶僵尸 (Galvanized Dented Metal Bucket Zombie)
// ============================================================================
function buildBucketheadZombie(entity) {
  const rig = buildZombieHumanoid({
    skinColor: 0x7fa37c,
    coatColor: 0x4e3f32,
    pantsColor: 0x2d3b4f,
    shirtColor: 0xdbd3c1,
    tieColor: 0xb52828,
    hairColor: 0x25201b,
    scale: 1,
    bulk: 1.03,
    hunched: 0.05,
  });
  decorateClassicCoatZombie(rig);

  const bucketHelmet = buildGalvanizedBucketHelmet();
  rig.headTop.add(bucketHelmet);
  const { outer, anchors } = wrapHumanoidRig(rig, { headPos: [0, 0.24, 0] });
  const armor = attachArmor(outer, [
    { obj: bucketHelmet, kind: 'bucket', fly: { vel: [-0.2, 1.05, -0.6], spin: [-4.2, -1.8, -3.6], rest: 0.12, life: 1.8 } },
  ], entity);

  return {
    root: outer,
    height: 1.22,
    anchors,
    update(ctx = {}) {
      resetRigExtras(rig);
      const { t, frame, entity, dying, attacking, casting } = resolveCtxState(ctx);
      const cast = entity.meleeCast;
      const armorVisible = armor.worn();

      animateHumanoid(rig, ctx, {
        armRaise: -1.2,
        walkSpeed: 4.5,
        stride: 0.48,
        limp: 0.075,
      });
      if (dying) return;

      if (armorVisible) bucketHelmet.rotation.set(-0.11, -0.06, -0.05);
      if (cast?.kind === 'classic-buckethead' || (armorVisible && casting)) {
        // Heavy steel bucket headbutt / magnetic levitation tremor
        const slam = Math.sin(frame * Math.PI);
        rig.torso.rotation.x += slam * 0.44;
        rig.head.rotation.x += slam * 0.32;
        if (armorVisible) bucketHelmet.rotation.z = -0.05 + Math.sin(t * 22) * 0.04;
      } else if (armorVisible && attacking) {
        bucketHelmet.rotation.x = -0.11 + Math.sin(frame * Math.PI * 2) * 0.07;
      }
    },
  };
}

// ============================================================================
// 16. classic-ducky-tube — 普通鸭子救生圈僵尸 (Rubber-Ducky Waist Swim-Ring Zombie)
// ============================================================================
function buildDuckyTubeZombie() {
  const rig = buildZombieHumanoid({
    skinColor: 0x7fa37c,
    coatColor: 0x524234,
    pantsColor: 0x2f3e52,
    shirtColor: 0xded6c4,
    tieColor: 0xb82929,
    hairColor: 0x25201b,
    scale: 1,
    bulk: 1,
    hunched: 0.04,
  });
  decorateClassicCoatZombie(rig, { addTatters: false });

  const duckyTube = buildDuckySwimTube();
  rig.pelvis.add(duckyTube);
  const { outer, inner, anchors } = wrapHumanoidRig(rig);

  return {
    root: outer,
    height: 1.12,
    anchors,
    update(ctx = {}) {
      resetRigExtras(rig);
      const { t, frame, entity, dying, attacking, casting, moving } = resolveCtxState(ctx);
      const cast = entity.meleeCast;
      const submerged = Boolean(entity.reserveSubmerged);

      animateHumanoid(rig, ctx, {
        armRaise: -1.2,
        walkSpeed: 5.4,
        stride: submerged ? 0.32 : 0.5,
        bounce: 0.05,
      });
      if (dying) return;

      const duckHead = duckyTube.userData.duckHead;
      duckyTube.scale.setScalar(1);
      duckyTube.rotation.set(0, 0, 0);
      if (duckHead) {
        duckHead.rotation.set(Math.sin(t * 4.5) * 0.08, Math.sin(t * 2.8) * 0.12, 0);
      }

      if (submerged) {
        // Buoyant bobbing in water lane
        inner.position.y = -0.12 + Math.sin(t * 4.2) * 0.035;
      }

      if (cast?.kind === 'classic-ducky-tube') {
        const age = Math.max(0, (ctx.time ?? t) - (cast.started ?? 0));
        if (cast.star === 1) {
          // Elastic 1.5x swim-ring inflation bounce!
          const inflate = 1 + Math.sin(clamp01(age) * Math.PI) * 0.38;
          duckyTube.scale.set(inflate, 1 + (inflate - 1) * 0.5, inflate);
        } else if (cast.star === 2 || cast.star === 3) {
          inner.rotation.y = age * 9.5;
        }
      } else if (attacking || casting) {
        const boing = Math.sin(frame * Math.PI);
        duckyTube.scale.set(1 + boing * 0.16, 1 - boing * 0.06, 1 + boing * 0.2);
        if (duckHead) duckHead.rotation.x = -0.22 * boing;
      } else if (moving) {
        duckyTube.rotation.z = Math.sin(t * 5.4) * 0.06;
      }
    },
  };
}

// ============================================================================
// 17. classic-cone-ducky — 路障救生圈僵尸 (Ducky Swim-Tube + Detachable Road Cone!)
// ============================================================================
function buildConeDuckyZombie(entity) {
  const rig = buildZombieHumanoid({
    skinColor: 0x7fa37c,
    coatColor: 0x524234,
    pantsColor: 0x2f3e52,
    shirtColor: 0xded6c4,
    tieColor: 0xb82929,
    hairColor: 0x25201b,
    scale: 1,
    bulk: 1,
    hunched: 0.04,
  });
  decorateClassicCoatZombie(rig, { addTatters: false });

  const duckyTube = buildDuckySwimTube();
  rig.pelvis.add(duckyTube);

  const coneHelmet = buildTrafficConeHelmet();
  rig.headTop.add(coneHelmet);

  const { outer, inner, anchors } = wrapHumanoidRig(rig, { headPos: [0, 0.28, 0] });
  const armor = attachArmor(outer, [
    { obj: coneHelmet, kind: 'cone', fly: { vel: [-0.16, 1.35, -0.75], spin: [-6.2, -2.0, -2.8], rest: 0.08 } },
  ], entity);

  return {
    root: outer,
    height: 1.24,
    anchors,
    update(ctx = {}) {
      resetRigExtras(rig);
      const { t, frame, entity, dying, attacking, casting, moving } = resolveCtxState(ctx);
      const cast = entity.meleeCast;
      const submerged = Boolean(entity.reserveSubmerged);
      const armorVisible = armor.worn();

      animateHumanoid(rig, ctx, {
        armRaise: -1.2,
        walkSpeed: 5.1,
        stride: submerged ? 0.32 : 0.48,
        bounce: 0.048,
      });
      if (dying) return;

      const duckHead = duckyTube.userData.duckHead;
      duckyTube.scale.setScalar(1);
      duckyTube.rotation.set(0, 0, 0);
      if (armorVisible) coneHelmet.rotation.set(-0.09, 0.05, 0.06);
      if (duckHead) {
        duckHead.rotation.set(Math.sin(t * 4.4) * 0.08, Math.sin(t * 2.6) * 0.11, 0);
      }

      if (submerged) {
        inner.position.y = -0.12 + Math.sin(t * 4.2) * 0.035;
      }

      if (cast?.kind === 'classic-cone-ducky' || casting) {
        // Buoyant cone-headbutt ram!
        const ram = Math.sin(frame * Math.PI);
        duckyTube.scale.set(1 + ram * 0.22, 1 - ram * 0.08, 1 + ram * 0.24);
        rig.torso.rotation.x += ram * 0.38;
        rig.head.rotation.x += ram * 0.28;
      } else if (attacking) {
        const boing = Math.sin(frame * Math.PI);
        duckyTube.scale.set(1 + boing * 0.14, 1, 1 + boing * 0.16);
        if (armorVisible) coneHelmet.rotation.x = -0.09 + boing * 0.1;
      } else if (moving) {
        duckyTube.rotation.z = Math.sin(t * 5.1) * 0.06;
      }
    },
  };
}

const BUILDERS = {
  normal: buildNormalZombie,
  charger: buildChargerZombie,
  shield: buildShieldZombie,
  shell: buildShellZombie,
  'mire-zombie': buildMireZombie,
  'classic-newspaper': buildNewspaperZombie,
  'classic-pole-vaulting': buildPoleVaultingZombie,
  'male-cartoon-zombie': buildMaleCartoonZombie,
  'classic-imp': buildClassicImp,
  'chibi-zombie': buildChibiVoxelZombie,
  'nes-zombie': buildNesVoxelZombie,
  'female-cartoon-zombie': buildFemaleCartoonZombie,
  'classic-flag-zombie': buildFlagZombie,
  'classic-conehead': buildConeheadZombie,
  'classic-buckethead': buildBucketheadZombie,
  'classic-ducky-tube': buildDuckyTubeZombie,
  'classic-cone-ducky': buildConeDuckyZombie,
};

function buildInfantry(id, entity) {
  const model = BUILDERS[id](entity ?? {});
  const meta = RIG_META.get(model.root) ?? {};
  model.kind = id;
  return finalizeZombie(model, {
    outer: model.root,
    inner: meta.inner ?? model.root,
    torso: meta.torso ?? null,
    hand: meta.hand ?? null,
    debris: meta.debris ?? null,
    armor: meta.armor ?? null,
    hooks: meta.hooks ?? null,
  });
}

export const INFANTRY_IDS = Object.freeze(Object.keys(BUILDERS));
export const MODELS = Object.fromEntries(INFANTRY_IDS.map((id) => [id, (entity) => buildInfantry(id, entity)]));

registerCharacterModels(MODELS);

import {PUMPKIN_ARMOR} from './pumpkin-skill.js';
import * as T from './three.js';
import {canMove, statusOf} from './statuses.js';
import {spriteSilhouetteBounds,syncIceSurface} from './freeze-vfx.js';
import {waterGlobe} from './water-vfx.js';
import {AdditiveParticles} from './additive-particles.js';

const TAU = 2 * Math.PI;

// Flat badge shapes are shared per outline and drawn through one instanced batch per outline
// (see BadgeBatch); the per-node mesh only carries transform/colour/opacity state.
const shapeGeometries = new Map();
function shapeMesh(points, color) {
  const key = points.join(';');
  let geometry = shapeGeometries.get(key);
  if (!geometry) {
    geometry = new T.ShapeGeometry(new T.Shape(points.map(([x, y]) => new T.Vector2(x, y))));
    geometry.userData.sharedVfx = true;
    shapeGeometries.set(key, geometry);
  }
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({
    color, transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false
  }));
  mesh.userData.borrowedGeometry = true;
  mesh.userData.statusBadge = true;
  mesh.layers.disableAll();
  return mesh;
}

/**
 * Draws every status badge shape (stun stars, slow/wet/shock shards, flames …) of every unit with one
 * InstancedMesh per outline instead of one draw call per shard. Runs from scene.onBeforeRender, i.e. after
 * three has updated world matrices and before it projects/sorts the scene, so badges stay frame-exact.
 */
export class BadgeBatch {
  constructor(scene) {
    this.scene = scene;
    this.nodes = new Set();
    this.batches = new Map();
    this.detached = new Map();
    const previous = scene.onBeforeRender;
    this.previous = previous;
    this.hook = function(...args) { previous.apply(this, args); batch.flush(); };
    const batch = this;
    scene.onBeforeRender = this.hook;
  }
  register(root) { root.traverse(node => { if (node.userData.statusBadge) { this.nodes.add(node); this.detached.delete(node); } }); }
  unregister(root) { root.traverse(node => { this.nodes.delete(node); this.detached.delete(node); }); }
  batchFor(geometry) {
    let batch = this.batches.get(geometry);
    if (!batch) {
      batch = new AdditiveParticles(this.scene, geometry, {side: T.DoubleSide, toneMapped: false, particleOpacity: true,
        blending: T.NormalBlending});
      batch.items = [];
      this.batches.set(geometry, batch);
    }
    return batch;
  }
  shown(node) {
    let object = node;
    while (object) {
      if (!object.visible) return false;
      if (object === this.scene) return true;
      object = object.parent;
    }
    return null;
  }
  flush() {
    for (const batch of this.batches.values()) batch.items.length = 0;
    for (const node of this.nodes) {
      const shown = this.shown(node);
      if (shown === null) {
        // Not in the scene (pooled spare or unit removed). Forget it after a while; reuse re-registers.
        const misses = (this.detached.get(node) ?? 0) + 1;
        if (misses > 600) { this.nodes.delete(node); this.detached.delete(node); }
        else this.detached.set(node, misses);
        continue;
      }
      this.detached.delete(node);
      if (!shown || !node.material.visible || node.material.opacity <= 0) continue;
      this.batchFor(node.geometry).items.push(node);
    }
    for (const batch of this.batches.values()) {
      const items = batch.items;
      if (!items.length) { batch.clear(); continue; }
      batch.begin(items.length);
      let order = -Infinity;
      for (const node of items) {
        batch.add(node.matrixWorld, node.material.color, node.material.opacity);
        if (node.renderOrder > order) order = node.renderOrder;
      }
      batch.cloud.renderOrder = order;
      batch.commit();
    }
  }
  dispose() {
    if (this.scene.onBeforeRender === this.hook) this.scene.onBeforeRender = this.previous;
    for (const batch of this.batches.values()) batch.dispose();
    this.batches.clear();
    this.nodes.clear();
  }
}

function star() {
  return shapeMesh(Array.from({length: 10}, (_, i) => {
    const angle = i * Math.PI / 5 + Math.PI / 2, radius = i % 2 ? .053 : .121;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  }), 0xffdf72);
}

function smokeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  for (const [x, y, radius] of [[21, 36, 18], [34, 23, 21], [45, 37, 17], [34, 43, 18]]) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, 'rgba(255,255,255,.65)');
    gradient.addColorStop(.55, 'rgba(255,255,255,.4)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new T.CanvasTexture(canvas);
}

function bindings(group,height,steel=false,thorn=false) {
  for (let strand = 0; strand < 3; strand++) {
    const radius=(steel?.35:.43)+height*.14;
    const points = Array.from({length: 45}, (_, i) => {
      const turns=strand+i/44,angle=turns*TAU+.62;
      return new T.Vector3(Math.cos(angle)*radius,height*(.16+.71*turns/3),Math.sin(angle)*radius*.84);
    });
    const curve = new T.CatmullRomCurve3(points);
    const loop=new T.Group();
    const glow=new T.Mesh(new T.TubeGeometry(curve,44,steel?.048:.077,6),
      new T.MeshBasicMaterial({color:thorn?0x4d7e28:0x2285ff,transparent:true,opacity:thorn?.22:steel?.23:.40,depthWrite:false,depthTest:steel||thorn,
        toneMapped:false,blending:T.AdditiveBlending}));
    const tube=new T.Mesh(new T.TubeGeometry(curve,44,steel?.023:.038,7),
      new T.MeshBasicMaterial({color:thorn?(strand===1?0x8bd042:0x5f9a38):strand===1?0xa5f2ff:0x69cfff,transparent:true,
        opacity:steel?.69:.98,depthWrite:false,depthTest:steel||thorn,toneMapped:false}));
    glow.renderOrder=8;tube.renderOrder=9;
    loop.add(glow,tube);group.add(loop);
  }
}

function flames() {
  const group = new T.Group();
  const outer = shapeMesh([[0, 0], [-.08, .06], [-.07, .15], [-.025, .12], [.015, .29], [.055, .16], [.09, .07], [.05, .015]], 0xff682b);
  const inner = shapeMesh([[0, .019], [-.038, .064], [.005, .171], [.042, .071], [.025, .02]], 0xffd163);
  inner.position.z = .003;
  group.add(outer, inner);
  return group;
}

const flowingShard = color => shapeMesh([[-.15, 0], [.025, .037], [.15, 0], [-.025, -.032]], color);

// Kinds whose make() does not depend on the entry and whose animate() rewrites all per-frame state.
const POOLED_STATUS = new Set(['attackSlow','fear','yetiLock','balloonLock','warMark','moveHaste','daze','wet','slow',
  'corrosion','weakness','shock','timeStop','stun','blind','poison','burn','bleed','frenzy','lastStand','afterimage']);

export class StatusVFX {
  constructor(world) {
    this.world = world;
    this.smoke = smokeTexture();
    // Status badges toggle constantly in big fights; recycle entry-independent groups instead of rebuilding them.
    this.spare = new Map();
    this.badges = new BadgeBatch(world.scene);
  }

  prepare(entry) {
    const tint = {value: 0};
    const stageRim = {value: 0};
    const contactPulse = {value: 0};
    const kingSalute = {value: 0};
    const cactusTint = {value: 0};
    const meleeCrystal = {value: 0};
    const duckClip = {value: 0};
    const metalSkin = {value: new T.Vector2()};
    const mireCut = {value: 0};
    const mireWaterline = {value: 0};
    const lostParts = {value: new T.Vector4()};
    entry.frenzyTint = tint;
    entry.stageRim = stageRim;
    entry.contactPulse = contactPulse;
    entry.kingSalute = kingSalute;
    entry.cactusTint = cactusTint;
    entry.meleeCrystal = meleeCrystal;
    entry.duckClip = duckClip;
    entry.metalSkin = metalSkin;
    entry.mireCut = mireCut;
    entry.mireWaterline = mireWaterline;
    entry.lostParts = lostParts;
    entry.sprite.material.onBeforeCompile = shader => {
      shader.uniforms.frenzyTint = tint;
      shader.uniforms.stageRim = stageRim;
      shader.uniforms.contactPulse = contactPulse;
      shader.uniforms.kingSalute = kingSalute;
      shader.uniforms.cactusTint = cactusTint;
      shader.uniforms.meleeCrystal = meleeCrystal;
      shader.uniforms.duckClip = duckClip;
      shader.uniforms.metalSkin = metalSkin;
      shader.uniforms.mireCut = mireCut;
      shader.uniforms.mireWaterline = mireWaterline;
      shader.uniforms.lostParts = lostParts;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float bodyHeight;\nvarying float bodyX;\nvarying float mireWorldY;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nbodyHeight = position.y;\nbodyX = position.x;\nmireWorldY = (modelMatrix * vec4(position, 1.0)).y;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float frenzyTint;\nuniform float stageRim;\nuniform float contactPulse;\nuniform float kingSalute;\nuniform float cactusTint;\nuniform float meleeCrystal;\nuniform float duckClip;uniform vec2 metalSkin;\nuniform float mireCut;\nuniform float mireWaterline;\nuniform vec4 lostParts;\nvarying float bodyX;\nvarying float bodyHeight;\nvarying float mireWorldY;')
        .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
          if (mireWaterline > 0.0 ? mireWorldY < mireWaterline : bodyHeight < mireCut) discard;
          if (duckClip > 0.5 && (bodyHeight < .295 || (bodyHeight < .66 &&
              diffuseColor.r > diffuseColor.b*2.1 && diffuseColor.g > diffuseColor.b*1.46 && diffuseColor.r > .24))) discard;
          if (kingSalute > 0.77 && bodyHeight > 0.775 && bodyX < -0.32) discard;
          if (bodyHeight < 0.25 && (bodyX < 0.015 ? lostParts.z : lostParts.w) > 0.5) discard;
          if (bodyHeight >= 0.25 && bodyHeight < 0.61 &&
              ((bodyX < -0.16 && lostParts.x > 0.5) || (bodyX > 0.16 && lostParts.y > 0.5))) discard;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          if (kingSalute > 0.14 && diffuseColor.r < diffuseColor.g * 1.55) {
            // Cut the lowered wrist and glove from the gesture frame while preserving the red coat.
            vec2 body = vec2(bodyX, bodyHeight);
            vec2 wrist = (body - vec2(.226,.390)) / vec2(.055,.069);
            vec2 glove = (body - vec2(.305,.295)) / vec2(.148,.082);
            if (dot(wrist,wrist) < 1.0 || dot(glove,glove) < 1.0) discard;
          }
          float luminance = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          vec3 rose = vec3(1.0, 0.35, 0.40) * (0.32 + luminance * 0.91);
          diffuseColor.rgb = mix(diffuseColor.rgb, rose, frenzyTint * (1.0 - kingSalute * 0.89));
          #ifdef USE_MAP
            if (stageRim > 0.5 || contactPulse > .001) {
              vec2 gap = max(vec2(.00008), fwidth(vMapUv)*1.60);
              float edge = min(min(texture2D(map,vMapUv+vec2(gap.x,0.)).a,texture2D(map,vMapUv-vec2(gap.x,0.)).a),
                               min(texture2D(map,vMapUv+vec2(0.,gap.y)).a,texture2D(map,vMapUv-vec2(0.,gap.y)).a));
              vec3 amber = mix(vec3(1.,.20,.12),vec3(1.,.82,.38),smoothstep(.25,.91,bodyHeight));
              vec3 purple = mix(vec3(.46,.15,1.),vec3(.94,.54,1.),smoothstep(.25,.91,bodyHeight));
              vec3 hue = stageRim < 1.5 ? amber : stageRim < 2.5 ? purple : mix(purple,amber,bodyHeight*.72);
              if (stageRim > 3.5) {
                hue = vec3(1.,.20,.12);
                float eyeLine = smoothstep(.54,.64,bodyHeight) * (1.-smoothstep(.86,.99,bodyHeight));
                float eyes = smoothstep(.55,.78,luminance)*eyeLine;
                diffuseColor.rgb = mix(diffuseColor.rgb,vec3(1.18,.12,.035),eyes*.88);
              }
              float outline = smoothstep(.12,.83,diffuseColor.a-edge);
              if (stageRim > 0.5)
                diffuseColor.rgb = mix(diffuseColor.rgb, hue, outline*.86*(1.0-kingSalute*.57));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95,.66,.37), outline*contactPulse);
            }
          #endif
          vec3 bruise = vec3(0.36, 0.012, 0.024) * (0.20 + luminance * 1.22);
          diffuseColor.rgb = mix(diffuseColor.rgb, bruise, cactusTint);
          if (abs(metalSkin.x)>.001) {
            float flow=bodyHeight*15.+sin(bodyX*23.+metalSkin.y*5.)*1.4-metalSkin.y*5.7;
            float glaze=pow(.5+.5*sin(flow),5.);
            float scratch=exp(-abs(sin(bodyX*34.+bodyHeight*18.+sin(bodyHeight*48.)*.45))*16.);
            vec3 colder=vec3(.34,.53,.72)*(.48+luminance*.84)+vec3(.78,.93,1.)*(glaze*.78+scratch*.25);
            vec3 warmer=vec3(.48,.18,.105)*(.47+luminance*.74)+vec3(1.18,.48,.098)*(glaze*.58+scratch*.45);
            float coat=smoothstep(bodyHeight-.16,bodyHeight+.09,abs(metalSkin.x)*1.27);
            diffuseColor.rgb=mix(diffuseColor.rgb,metalSkin.x<0.?warmer:colder,coat*.97);
          }
          if (abs(meleeCrystal) > .01) {
            float notch=sin(bodyX*29.+sin(bodyHeight*22.)*1.8)*.26;
            float vein=exp(-abs(sin(bodyHeight*24.-bodyX*22.+notch*3.7))*16.);
            float facet=.18+.55*luminance+.17*sin(bodyHeight*46.+bodyX*31.);
            vec3 metal=vec3(1.10,.66,.22)*facet+vec3(1.10,.80,.40)*vein*.86;
            vec3 undead=vec3(.39,.13,.11)*facet+vec3(.93,.16,.15)*vein*.51;
            vec3 stone=vec3(.61,.54,.40)*facet+vec3(.98,.69,.36)*vein;
            vec3 violet=vec3(.58,.26,.84)*facet+vec3(.83,.56,1.)*vein*.73;
            if(meleeCrystal>=2.) {
              vec3 toxin=vec3(.49,1.09,.15)*facet+vec3(.76,.24,1.33)*vein;
              vec3 sculpture=meleeCrystal<3.?stone:meleeCrystal<4.?violet:meleeCrystal<5.?metal:toxin;
              float charge=fract(meleeCrystal);
              diffuseColor.rgb=mix(diffuseColor.rgb,sculpture,charge);
            } else {
              diffuseColor.rgb=mix(diffuseColor.rgb,meleeCrystal>0.?metal:undead,abs(meleeCrystal));
            }
          }`);
    };
  }

  make(kind, entry) {
    const group = new T.Group();
    group.name = kind;
    switch (kind) {
      case 'buoyancy':
      case 'suffocation':
        group.add(waterGlobe(0x70dfff,{shell:true}));
        break;
      case 'attackSlow':
        for(let i=0;i<2;i++)group.add(shapeMesh([[-.115,.035],[0,-.068],[.115,.035],[.115,-.015],[0,-.116],[-.115,-.015]],0xc6a8ff));
        break;
      case 'fear':
        for(let i=0;i<3;i++)group.add(shapeMesh([[-.13,.07],[-.04,.11],[.006,.02],[.13,.08],[.074,-.07],
          [.003,-.04],[-.072,-.10],[-.062,-.004]],i===0?0xffbb6d:0xaf70ed));
        break;
      case 'yetiLock':
        group.add(
          shapeMesh([[0,.14],[.09,0],[0,-.14],[-.09,0]],0xaef6ff),
          shapeMesh([[-.18,.04],[-.11,.08],[-.08,-.04],[-.16,-.06]],0x78dcff),
          shapeMesh([[.18,.04],[.16,-.06],[.08,-.04],[.11,.08]],0x78dcff)
        );
        break;
      case 'balloonLock':
      case 'warMark':
        group.add(shapeMesh([[-.18,.09],[0,-.12],[.18,.09],[.125,.09],[0,-.041],[-.125,.09]],kind==='balloonLock'?0x87dcff:0xff5347));
        group.add(shapeMesh([[-.12,.15],[0,.022],[.12,.15],[.077,.15],[0,.069],[-.077,.15]],kind==='balloonLock'?0xc6a3ff:0xffa058));
        break;
      case 'moveHaste':
        for(let i=0;i<5;i++)group.add(shapeMesh([[-.18,-.05],[.18,0],[-.18,.05],[-.07,0]],0x8effeb));
        break;
      case 'daze':{
        const halo=new T.Mesh(new T.TorusGeometry(.42,.019,5,32),new T.MeshBasicMaterial({color:0xcaa5ff,transparent:true,depthWrite:false,toneMapped:false}));
        group.add(halo);
        for(let i=0;i<3;i++)group.add(shapeMesh([[-.11,-.04],[-.071,-.11],[.025,-.086],[.039,-.032],[.025,.115],
          [.108,.045],[.088,.11],[-.013,.166],[-.011,-.018],[-.045,-.005]],i%2?0x84c5ff:0xf6a1ff));
        break;
      }
      case 'damageReduction':
      case 'projectileGuard':
      case 'barrier':{
        const glacier=entry.data?.statuses?.some(status=>status.kind==='barrier'&&status.feedback==='yetiArmor');
        const steel=kind==='damageReduction'||entry.data?.type==='shield'&&entry.data.star===5||
          entry.data?.statuses?.some(status=>status.kind==='barrier'&&status.feedback==='spikeArmor');
        const ward=new T.Mesh(glacier?new T.IcosahedronGeometry(1,1):new T.SphereGeometry(1,20,12),new T.MeshBasicMaterial({color:glacier?0x71dcfa:steel?0xffc971:0xa05eff,
          transparent:true,opacity:.19,depthWrite:false,toneMapped:false,side:T.DoubleSide}));
        const edge=new T.Mesh(new T.TorusGeometry(.52,.014,5,glacier?6:36),new T.MeshBasicMaterial({color:glacier?0xb2f6ff:steel?0xffe6a5:0xd99eff,
          transparent:true,opacity:.94,depthWrite:false,toneMapped:false}));
        group.add(ward,edge);break;
      }
      case 'wet':
        for(let i=0;i<6;i++)group.add(shapeMesh([[0,.102],[.052,-.018],[.029,-.061],[-.027,-.063],[-.049,-.021]],i%3===0?0xe0fbff:0x60ddff));
        break;
      case 'slow':
        for(let i=0;i<5;i++)group.add(shapeMesh([[0,.12],[.06,.02],[.03,-.075],[-.045,-.045],[-.035,.05]],0x99e8ff));
        break;
      case 'corrosion':
        for(let i=0;i<5;i++)group.add(shapeMesh([[0,.08],[.06,0],[.024,-.07],[-.036,-.063],[-.068,0]],0xc6ec4f));
        break;
      case 'weakness':
        for(let i=0;i<3;i++)group.add(shapeMesh([[-.067,.035],[0,-.073],[.067,.035],[.028,.027],[0,-.02],[-.028,.027]],0xcda7ec));
        break;
      case 'shock':
        for(let i=0;i<3;i++)group.add(shapeMesh([[-.045,.11],[.040,.11],[.012,.026],[.073,.026],[-.037,-.118],[-.019,-.026],[-.068,-.026]],0x78bfff));
        break;
      case 'timeStop':{
        const material=new T.MeshBasicMaterial({color:0x9fffe8,transparent:true,opacity:.81,depthWrite:false,toneMapped:false});
        group.add(new T.Mesh(new T.TorusGeometry(.40,.014,5,36,Math.PI*1.86),material));
        group.add(shapeMesh([[0,.28],[.027,.027],[.18,-.075],[.158,-.103],[-.029,-.035],[-.028,.28]],0xc0fff5));
        break;
      }
      case 'steelBind':
      case 'bind': bindings(group,entry.height,kind==='steelBind',
        entry.data?.statuses?.some(status=>status.kind==='bind'&&status.feedback==='thornBind')); break;
      case 'stun':
        for (let i = 0; i < 3; i++) group.add(star());
        break;
      case 'blind':
      case 'poison':
        for (let i = 0; i < (kind === 'blind' ? 5 : 9); i++) {
          const color = kind === 'blind' ? 0x15121d : i % 3 === 0 ? 0xd98aff : 0x9943cc;
          group.add(new T.Sprite(new T.SpriteMaterial({
            map: this.smoke, color, transparent: true, depthWrite: false, toneMapped: false
          })));
        }
        break;
      case 'burn':
        for (let i = 0; i < 8; i++) group.add(flames());
        break;
      case 'bleed':
        for (let i = 0; i < 6; i++) {
          group.add(shapeMesh([[0,.13],[.048,.026],[.04,-.043],[0,-.063],[-.04,-.043],[-.048,.026]],
            i%2?0xda5265:0x94283e));
        }
        break;
      case 'frenzy':
      case 'lastStand':
        for (let i = 0; i < 12; i++) {
          group.add(flowingShard(kind === 'lastStand' && i % 2 === 0 ? 0xffce5f : i % 2 ? 0xff4e60 : 0xff8e91));
        }
        break;
      case 'afterimage':
        for (let i = 0; i < 2; i++) {
          const clone = new T.Mesh(
            new T.CapsuleGeometry(.22, .52, 5, 10),
            new T.MeshBasicMaterial({
              color: 0x9fb8ff,
              transparent: true,
              opacity: .34,
              depthWrite: false,
              toneMapped: false,
            }),
          );
          group.add(clone);
        }
        break;
    }
    entry.root.add(group);
    return group;
  }

  update(entry, unit, battleTime, visualTime, reduced, fieldKinds=[]) {
    const contactAge=battleTime-(entry.zombieContactAt??-Infinity);
    entry.contactPulse.value=(reduced?.36:.72)*this.world.flashScale*Math.max(0,1-contactAge/.14);
    const time = reduced ? 0 : visualTime;
    const kinds = new Set([...fieldKinds,...(unit.statuses ?? []).filter(status => status.until > battleTime + 1e-8&&status.feedback!==PUMPKIN_ARMOR).map(status => status.kind)]);
    if(unit.frozenUntil>battleTime)kinds.add('freeze');
    if(unit.finaleLock?.mark==='sledVerdict'){
      kinds.add('freeze');
      kinds.add('warMark');
    }
    if(unit.finaleLock?.mark==='balloonVerdict')kinds.delete('balloonLock');
    const wound=unit.cactusWound;
    const draining=wound&&battleTime>=wound.drainAt&&battleTime<wound.restoreAt;
    if(draining)kinds.add('bleed');
    if (unit.knockFlight?.airborne) kinds.delete('stun');
    entry.statusEffects ??= new Map();
    for (const [kind, group] of entry.statusEffects) if (!kinds.has(kind)) this.remove(entry, kind, group);
    for (const kind of kinds) {
      if (kind === 'weightless') continue;
      let group = entry.statusEffects.get(kind);
      if (!group) {
        group = this.spare.get(kind)?.pop();
        if (group) entry.root.add(group);
        else group = this.make(kind, entry);
        this.badges.register(group);
        entry.statusEffects.set(kind, group);
      }
      group.visible=!unit.pixelCollapse;
      if(kind==='freeze')continue;
      const effectTime=kind==='bleed'&&draining&&!reduced?time+(battleTime-wound.drainAt)*2.8:time;
      this.animate(kind, group, entry, unit, effectTime, battleTime);
    }

    if (unit.knockFlight?.airborne || kinds.has('weightless')) {
      const flight = unit.knockFlight?.airborne && unit.knockFlight;
      const progress = flight && T.MathUtils.clamp((battleTime - flight.started) / (flight.until - flight.started), 0, 1);
      const lift = flight ? Math.sin(progress * Math.PI) * (reduced ? .48 : 1.8)
        : .92 + Math.sin(time * 4.1 + unit.id * .43) * .19;
      entry.statusLift = lift;
      entry.root.position.y += lift;
      entry.shadow.position.y = .035 - lift;
      entry.shadow.material.opacity = .19;
    } else {
      entry.statusLift = 0;
      entry.shadow.position.y = .035;
      entry.shadow.material.opacity = .3;
    }
    entry.frenzyTint.value = kinds.has('frenzy')&&statusOf(unit,'frenzy',battleTime)?.feedback!=='thornHaste' ? .74 : 0;
    const style=unit.statuses?.find(effect=>effect.kind==='frenzy'&&effect.frenzyStyle&&effect.until>battleTime)?.frenzyStyle;
    const vanguard=unit.statuses?.some(effect=>effect.kind==='moveHaste'&&effect.frenzyStyle==='war'&&effect.until>battleTime);
    entry.stageRim.value=vanguard?4:style==='command'||style==='war'?1:style==='encore'?2:style==='concert'?3:0;
    const lost=unit.vineLostParts;
    entry.lostParts.value.set(lost?.includes('leftArm')?1:0,lost?.includes('rightArm')?1:0,lost?.includes('leftLeg')?1:0,lost?.includes('rightLeg')?1:0);
    const tint = kinds.has('poison') ? [.79, .62, 1] : [1, 1, 1];
    const flash = entry.flash > 0 ? 1.36 : 1;
    entry.sprite.material.color.setRGB(...tint.map(channel => channel * flash), T.SRGBColorSpace);
  }

  fitFreeze(entry,unit){
    const group=entry.statusEffects?.get('freeze');
    if(group?.visible&&entry.root.visible)syncIceSurface(group,entry,unit.frostPrison?1.36:1);
  }

  animate(kind, group, entry, unit, time, battleTime) {
    const camera = this.world.camera;
    const count = group.children.length;
    for (const [i, node] of group.children.entries()) {
      const orbit = i / count * TAU;
      const angle = orbit + time * (kind === 'blind' ? 3.5 : 4.8);
      const flow = (i * .173 + time * (kind === 'burn' ? .9 : .58)) % 1;
      if (kind === 'suffocation'||kind==='buoyancy') {
        const status=statusOf(unit,kind,battleTime);
        node.visible=kind!=='buoyancy'||unit.finaleLock?.waterAt===undefined&&status.feedback!=='balloonBuoyancy';
        const grow=.30+.70*T.MathUtils.smoothstep(battleTime-status.started,0,.21);
        const sprite=entry.sprite,bounds=spriteSilhouetteBounds(sprite);
        const width=bounds?Math.abs(sprite.scale.x)*(bounds.right-bounds.left)*.65:entry.height*.43;
        const height=bounds?Math.abs(sprite.scale.y)*(bounds.top-bounds.bottom)*.62:entry.height*.57;
        if(bounds)node.position.set((bounds.left+bounds.right)/2-.5,(bounds.bottom+bounds.top)/2,0)
          .multiply(sprite.scale).applyQuaternion(sprite.quaternion).add(sprite.position);
        else node.position.set(sprite.position.x,sprite.position.y+height*.89,.08);
        node.scale.set(width*grow,height*grow,Math.min(width,height)*.78*grow+.07);
        node.rotation.y=time*.71;node.renderOrder=8;
        node.material.uniforms.t.value=4*time;
        node.material.uniforms.alpha.value=.80+.10*Math.sin(time*6);
      } else if (kind === 'stun' || kind === 'blind') {
        const blind = kind === 'blind';
        const level=blind?entry.height*.69:entry.height+.38;
        node.position.set(Math.cos(angle) * (blind?.29:.39),level+Math.sin(angle)*.075,Math.sin(angle)*.24);
        node.quaternion.copy(camera.quaternion);
        node.scale.setScalar(blind ? .52 : 1 + Math.sin(angle) * .16);
        node.material.opacity = blind ? .77 : .97;
        node.renderOrder = 6;
      } else if (kind === 'wet') {
        const lift=unit.finaleLock?.waterAt===undefined?0:Math.max(0,entry.sprite.position.y);
        node.position.set(Math.cos(angle)*entry.height*.36,.10+(1-flow)*entry.height*.74+lift,Math.sin(angle)*.34);
        node.quaternion.copy(camera.quaternion);
        node.scale.setScalar(.6+flow*.36);node.material.opacity=Math.sin(flow*Math.PI)*.82;
        node.renderOrder=8;
      } else if (kind === 'slow'||kind==='corrosion'||kind==='weakness'||kind==='shock') {
        const height=kind==='corrosion'||kind==='shock'?entry.height*(.70-flow*.51):.09+flow*.23;
        node.position.set(Math.cos(angle)*.41,height,Math.sin(angle)*.30);
        node.quaternion.copy(camera.quaternion);
        node.rotateZ(orbit);
        node.material.opacity=.35+Math.sin(flow*Math.PI)*.45;
      } else if (kind === 'timeStop') {
        const scale=Math.max(.68,entry.height*.83);
        node.position.set(0,entry.height*.58,i*.023+.16);
        node.quaternion.copy(camera.quaternion);
        node.rotateZ(-.41);
        node.scale.setScalar(scale);
        node.renderOrder=7;
      } else if(kind==='daze'){
        node.position.set(i?Math.cos(angle)*.40:0,entry.height+.22+(i?Math.sin(angle)*.13:0),i?Math.sin(angle)*.30:.06);
        node.quaternion.copy(camera.quaternion);
        if(i)node.rotateZ(Math.sin(angle)*.38);else node.rotateX(-.81);
        node.material.opacity=i?.97:.76;
        node.renderOrder=8;
      } else if(kind==='barrier'||kind==='damageReduction'||kind==='projectileGuard'){
        node.position.set(0,entry.height*.48,.02);
        if(i){node.scale.setScalar(entry.height*.96);node.rotation.set(.42,angle*.29,.18);}
        else{node.scale.set(entry.height*.46,entry.height*.59,entry.height*.34);node.material.opacity=.15+.05*Math.sin(time*5);}
      } else if(kind==='moveHaste'){
        node.position.set(-unit.direction*(.27+flow*.58),.13+(i%3)*.105,Math.sin(angle)*.14);
        node.quaternion.copy(camera.quaternion);node.scale.x=unit.direction;
        node.material.opacity=Math.sin(flow*Math.PI)*.87;
      } else if (kind === 'yetiLock') {
        const pulse=.84+.16*Math.sin(time*4.5);
        node.position.set(0,entry.height+.12+Math.sin(time*3.2)*.03,0);
        node.quaternion.copy(camera.quaternion);
        if(i>0)node.rotateZ((i===1?1:-1)*(.12*Math.sin(time*3.8)));
        node.scale.setScalar((i===0?.78:.72)*pulse);
        node.material.opacity=(i===0?.72:.52)+.18*Math.sin(time*4.5-i);
        node.renderOrder=10;
      } else if (kind === 'warMark'||kind==='balloonLock') {
        node.position.set(0,entry.height+.10+i*.095,0);
        node.quaternion.copy(camera.quaternion);
        node.scale.setScalar(.91);
        if(kind==='warMark'){
          node.userData.warColor??=node.material.color.getHex();
          const mark=unit.finaleLock?.mark;
          node.material.color.setHex(mark==='sledVerdict'?(i?0xff4661:0x91e4ff):
            mark==='diggerVerdict'?(i?0xff9043:0xffdb84):mark==='yetiVerdict'?(i?0x7ecbff:0xc7b7ff):node.userData.warColor);
        }
        node.material.opacity=.57+.24*Math.sin(time*4-i);
        node.renderOrder=10;
      } else if (kind === 'fear') {
        node.position.set(Math.cos(angle)*.32,entry.height+.12+flow*.20,Math.sin(angle)*.16);
        node.scale.setScalar(.76+flow*.37);node.quaternion.copy(camera.quaternion);
        node.rotateZ(Math.sin(time*13+i)*.28);
        node.material.opacity=.36+.52*Math.sin(flow*Math.PI);
        node.renderOrder=7;
      } else if (kind === 'attackSlow') {
        node.position.set(.29,entry.height+.12-i*.096-Math.sin(time*6-i*.7)*.023,.17);
        node.quaternion.copy(camera.quaternion);
        node.material.opacity=.63+.20*Math.sin(time*5-i);
        node.renderOrder=7;
      } else if (kind === 'burn' || kind === 'poison') {
        node.position.set(Math.cos(angle) * .4, .12 + flow * entry.height, Math.sin(angle) * .28);
        node.quaternion.copy(camera.quaternion);
        node.scale.setScalar(kind === 'poison' ? .32 + flow * .53 : .65 + Math.sin(flow * Math.PI) * .65);
        if (kind === 'poison') node.material.opacity = Math.sin(flow * Math.PI) * .65;
        else node.children.forEach(mesh => { mesh.material.opacity = Math.sin(flow * Math.PI) * .92; });
      } else if (kind === 'bleed') {
        node.position.set(Math.cos(orbit)*.38,.15+(1-flow*flow)*entry.height*.76,Math.sin(orbit)*.28);
        node.quaternion.copy(camera.quaternion);
        node.rotateZ(Math.cos(orbit)*.3);
        node.scale.setScalar(.61+Math.sin(flow*Math.PI)*.32);
        node.material.opacity=Math.sin(flow*Math.PI)*.95;
        node.renderOrder=6;
      } else if (kind === 'frenzy' || kind === 'lastStand') {
        const style=kind==='frenzy'&&unit.statuses?.find(effect=>effect.kind==='frenzy'&&effect.frenzyStyle&&effect.until>battleTime)?.frenzyStyle;
        if(kind==='frenzy')node.material.color.setHex(style==='glacier'?(i%3?0x98fce7:0xff315d):style==='concert'?(i%3?0xcc7aff:0xffd975):style==='encore'?
          (i%2?0x9142ff:0xe1aaff):style==='command'||style==='war'?(i%2?0xff5a56:0xffc562):(i%2?0xff4e60:0xff8e91));
        node.position.set(Math.cos(angle) * .6, .09 + flow * (entry.height + .13), Math.sin(angle) * .37);
        node.quaternion.copy(camera.quaternion);
        node.rotateZ(Math.sin(angle) * .5 + .22);
        node.scale.set(.8 + Math.sin(flow * Math.PI) * .55, style==='concert'?1.25:.72, 1);
        node.material.opacity = Math.sin(flow * Math.PI) * .86;
      } else if (kind === 'afterimage') {
        const side = i === 0 ? -1 : 1;
        const age = battleTime - (entry.echoAt ?? -Infinity);
        const strike = age < .24 ? Math.sin(age / .24 * Math.PI) : 0;
        const h = Math.max(.55, entry.height || 1);
        node.material.opacity = .28 + strike * .24;
        node.rotation.set(0, 0, -side * .12);
        node.scale.set(h * .72, h * .86, h * .72);
        node.position.set(
          side * .58 + strike * (unit.direction ?? 1) * .19,
          h * .46 + Math.sin(time * 4 + i) * .055,
          side * .64,
        );
        if (entry.mount !== entry.root) node.position.add(entry.mount.position);
        node.renderOrder = 2;
      }
    }
  }

  remove(entry, kind, group) {
    entry.root.remove(group);
    entry.statusEffects.delete(kind);
    if (POOLED_STATUS.has(kind)) {
      let spare = this.spare.get(kind);
      if (!spare) this.spare.set(kind, spare = []);
      if (spare.length < 16) { spare.push(group); return; }
    }
    this.badges.unregister(group);
    group.traverse(node => {
      if(!node.userData.borrowedGeometry)node.geometry?.dispose();
      node.material?.dispose();
    });
    entry.statusEffects.delete(kind);
  }

  dispose() {
    for (const groups of this.spare.values()) for (const group of groups) group.traverse(node => {
      if(!node.userData.borrowedGeometry)node.geometry?.dispose();
      node.material?.dispose();
    });
    this.spare.clear();
    this.badges.dispose();
    this.smoke.dispose();
  }
}

export const showsMeteorJump = (unit, time) => canMove(unit, time) && !statusOf(unit, 'blind', time);

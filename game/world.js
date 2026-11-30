import {BLOOM,BLOOM_STARS} from './bloom-skill.js';
import {BloomBioVFX} from './bloom-bio-vfx.js';
import {SHELL_STARS} from './shell-zombie-skill.js';
import {SHIELD_STARS} from './shield-zombie-skill.js';
import {ZombieMeleeVFX} from './zombie-melee-vfx.js';
import {ToxicVFX} from './toxic-vfx.js';
import {ZombieVFX} from './zombie-vfx.js';
import {SkillVFX} from './skill-vfx.js';
import {FrostVFX} from './frost-vfx.js';
import {VineVFX} from './vine-vfx.js';
import {DoomVFX} from './doom-vfx.js';
import {WoodlandAssassinVFX} from './woodland-assassin-vfx.js';
import {WOODLAND_STARS} from './woodland-mushroom-skill.js';
import {DOOM_STARS} from './doom-skill.js';
import {PotatoVFX} from './potato-vfx.js';
import {RepeaterVFX} from './repeater-vfx.js';
import {GatlingVFX} from './gatling-vfx.js';
import {ThreepeaterVFX} from './threepeater-vfx.js';
import {PlantSkillVFX} from './plant-skill-vfx.js';
import {SeaShroomVFX} from './sea-shroom-vfx.js';
import {SEA_STARS} from './sea-shroom-skill.js';
import {StarfruitVFX} from './starfruit-vfx.js';
import {STAR_STARS} from './starfruit-skill.js';
import {ChomperVFX} from './chomper-vfx.js';
import {CHOMP_STARS} from './chomper-skill.js';
import {GloomVFX} from './gloom-shroom-vfx.js';
import {GLOOM_STARS} from './gloom-shroom-skill.js';
import {FortressVFX} from './nut-fortress-vfx.js';
import {FORTRESS_STARS} from './nut-fortress-skill.js';
import {MELON_STARS} from './melon-skill.js';
import {MelonVFX} from './melon-vfx.js';
import {BackupDancerVFX} from './backup-dancer-vfx.js';
import {SkillBloom} from './skill-bloom.js';
import {DolphinVFX} from './dolphin-vfx.js';
import {DanceKingVFX} from './dance-king-vfx.js';
import {SnorkelVFX} from './snorkel-vfx.js';
import {JackVFX} from './jack-vfx.js';
import {FlagVFX} from './flag-vfx.js';
import {ConeVFX} from './cone-vfx.js';
import {BucketVFX} from './bucket-vfx.js';
import {DuckyVFX} from './ducky-vfx.js';
import {ArmoredDuckyVFX} from './armored-ducky-vfx.js';
import {MireVFX} from './mire-vfx.js';
import {NewspaperVFX} from './newspaper-vfx.js';
import {PoleVFX} from './pole-vfx.js';
import {RedVFX} from './red-vfx.js';
import {ImpVFX} from './imp-vfx.js';
import {ZomboniVFX} from './zomboni-vfx.js';
import {StatusFieldVFX} from './status-field-vfx.js';
import {PixelVFX} from './pixel-vfx.js';
import * as T from './three.js';
import {RULES,cellX,laneZ,seededRandom} from './config.js';
import {glowTexture,makeGlow,mesh,ring} from './visuals.js';
import {Actors} from './actors.js';
import {Effects} from './effects.js';
import {DamageNumbers} from './damage-numbers.js';
import {UnitDrag} from './unit-drag.js';
export class GardenRenderer{
 constructor(host){
  this.host=host;this.scene=new T.Scene();this.scene.background=new T.Color(0x102922);this.scene.fog=new T.FogExp2(0x112c25,.022);this.camera=new T.OrthographicCamera(-9,9,3.5,-3.5,.1,90);this.camera.position.set(0,20,30);this.camera.lookAt(0,0,0);this.baseCamera=this.camera.position.clone();
  this.renderer=new T.WebGLRenderer({antialias:true,powerPreference:'low-power'});this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));this.renderer.outputColorSpace=T.SRGBColorSpace;this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.12;this.renderer.domElement.setAttribute('aria-label','异变花园九路战斗场景');host.append(this.renderer.domElement);
  this.scene.add(new T.HemisphereLight(0xd8ffe0,0x122b23,2.5));const key=new T.DirectionalLight(0xffe9b4,3);key.position.set(-6,10,5);this.scene.add(key);const fill=new T.DirectionalLight(0x77c5d6,1.4);fill.position.set(5,3,-6);this.scene.add(fill);
  this.glow=glowTexture();this.bloom=new SkillBloom();this.buildBoard();this.actors=new Actors(this);this.effects=new Effects(this);this.skills=new SkillVFX(this);this.frost=new FrostVFX(this);this.vine=new VineVFX(this);this.doom=new DoomVFX(this);this.assassin=new WoodlandAssassinVFX(this);this.potato=new PotatoVFX(this);this.repeater=new RepeaterVFX(this);this.gatling=new GatlingVFX(this);this.dancer=new BackupDancerVFX(this);this.dolphin=new DolphinVFX(this);this.king=new DanceKingVFX(this);this.toxic=new ToxicVFX(this);this.bioBloom=new BloomBioVFX(this);this.zombieSkills=new ZombieVFX(this);this.zombieMelee=new ZombieMeleeVFX(this);this.mire=new MireVFX(this);this.newspaper=new NewspaperVFX(this);this.pole=new PoleVFX(this);this.red=new RedVFX(this);this.imp=new ImpVFX(this);this.zomboni=new ZomboniVFX(this);this.statusTerrain=new StatusFieldVFX(this);this.pixel=new PixelVFX(this);this.visualTime=0;this.quality='full';this.reduced=false;this.selected=null;this.mirrored=false;
  this.damageNumbers=new DamageNumbers(this);
  this.unitDrag=new UnitDrag();
  this.snorkel=new SnorkelVFX(this);
  this.jack=new JackVFX(this);
  this.flag=new FlagVFX(this);
  this.cone=new ConeVFX(this);
  this.bucket=new BucketVFX(this);
  this.ducky=new DuckyVFX(this);
  this.armoredDucky=new ArmoredDuckyVFX(this);
  this.threepeater=new ThreepeaterVFX(this);
  this.plantSkillVfx=new PlantSkillVFX(this);
  this.seaShroom=new SeaShroomVFX(this);
  this.starfruit=new StarfruitVFX(this);
  this.chomper=new ChomperVFX(this);
  this.gloom=new GloomVFX(this);
  this.fortress=new FortressVFX(this);
  this.melons=new MelonVFX(this);
  this.pointer=new T.Vector2();this.ray=new T.Raycaster();this.boardPlane=new T.Plane(new T.Vector3(0,1,0),-.1);this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(host);this.resize();
 }
 async load(){await this.actors.load();}
 buildBoard(){
  const rng=seededRandom(91),board=new T.Group();this.scene.add(board);this.board=board;
  this.ground=mesh(new T.PlaneGeometry(200,200),0x102c25,this.scene,[0,-1.1,0]);this.ground.rotation.x=-Math.PI/2;
  this.foundation=new T.Group();board.add(this.foundation);
  mesh(new T.BoxGeometry(14.15,.7,11.25),0x38382b,this.foundation,[0,-.48,0]);mesh(new T.BoxGeometry(14.28,.08,11.33),0xa28d52,this.foundation,[0,-.09,0]);this.fieldSurface=mesh(new T.BoxGeometry(14.1,.1,11.18),0x294b2c,this.foundation,[0,-.01,0]);
  const tileGeo=new T.BoxGeometry(RULES.cell-.07,.055,RULES.laneGap-.12);this.tiles=[];
  const turf=new T.Group();board.add(turf);this.turf=turf;
  for(let lane=0;lane<RULES.lanes;lane++)for(let col=0;col<RULES.cols;col++){
   const color=(lane+col)%2?0x47723c:0x507d40;const tile=mesh(tileGeo,color,turf,[cellX(col),.055,laneZ(lane)]);this.tiles.push(tile);
   const edge=new T.LineSegments(new T.EdgesGeometry(tileGeo),new T.LineBasicMaterial({color:0x97b86a,transparent:true,opacity:.16}));tile.add(edge);
   if(col<6){const dot=new T.Mesh(new T.CircleGeometry(.026,6),new T.MeshBasicMaterial({color:0xb9cd83}));dot.rotation.x=-Math.PI/2;dot.position.set(cellX(col)+RULES.cell/2,.09,laneZ(lane));turf.add(dot);}
  }
  for(let i=0;i<24;i++){const x=-6.8+rng()*13.6,z=(i%2?1:-1)*(5.8+rng()*.7);const rock=mesh(new T.DodecahedronGeometry(.15+rng()*.25,0),0x53634a,board,[x,-.15,z],[1,.6+rng()*.6,1]);rock.rotation.set(rng(),rng(),rng());}
  for(let i=0;i<46;i++){const x=-6.6+rng()*13.2,z=(i%2?1:-1)*(5.5+rng()*.42);const leaf=mesh(new T.ConeGeometry(.14,.6,4),i%3?0x457a3d:0x749c4b,board,[x,.16,z],[1,.6+rng(),.6]);leaf.rotation.z=(rng()-.5)*.8;}
  for(let lane=0;lane<RULES.lanes;lane++){
   const z=laneZ(lane);mesh(new T.BoxGeometry(.45,.2,.9),0x92916d,board,[-6.55,.13,z]);mesh(new T.BoxGeometry(.16,.65,.2),0xc1c49b,board,[-6.6,.43,z-.4]);mesh(new T.BoxGeometry(.16,.65,.2),0xc1c49b,board,[-6.6,.43,z+.4]);
   const protection=ring(0xc5e9a2,.36,.028);protection.rotation.x=0;protection.position.set(-6.66,.7,z);board.add(protection);
  }
  this.portals=[];
  for(let lane=0;lane<RULES.lanes;lane++){const g=new T.Group();g.position.set(6.45,.12,laneZ(lane));g.scale.setScalar(.72);board.add(g);const rim=ring(0xc092ff,.58,.055);rim.rotation.x=0;rim.position.y=.72;g.add(rim);const inner=makeGlow(this.glow,0x8a64e8,1.85,.7);inner.position.y=.74;g.add(inner);const outer=ring(0x4cbbbc,.72,.018);outer.rotation.x=0;outer.position.y=.72;g.add(outer);this.portals.push({g,rim,inner,outer});
   mesh(new T.CylinderGeometry(.6,.8,.16,8),0x455050,g,[0,0,0]);
  }
  for(const z of [-1.5,1.5].map(v=>v*RULES.laneGap)){const line=mesh(new T.BoxGeometry(13,.025,.045),0xa7db8e,turf,[0,.12,z]);line.material.emissive.setHex(0x345e30);}
  this.hover=mesh(new T.BoxGeometry(RULES.cell-.05,.035,RULES.laneGap-.1),0xd5f784,board,[0,.11,0]);this.hover.material.transparent=true;this.hover.material.opacity=.2;this.hover.material.emissive.set(0xa9e66b);this.hover.visible=false;
  this.selectRing=ring(0xffe7a6,.6,.027);this.selectRing.position.y=.15;board.add(this.selectRing);this.selectRing.visible=false;
  const motes=[];for(let i=0;i<65;i++)motes.push(-8+rng()*16,.25+rng()*3.2,-5+rng()*10);const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(motes,3));this.motes=new T.Points(geo,new T.PointsMaterial({color:0xe2e6a1,size:.065,map:this.glow,transparent:true,opacity:.5,depthWrite:false,blending:T.AdditiveBlending}));this.scene.add(this.motes);
 }
 setPerspective(team){const mirrored=team==='zombies';if(this.mirrored!==mirrored){this.mirrored=mirrored;this.scene.scale.x=mirrored?-1:1;this.scene.updateMatrixWorld(true);}}
 resize(){const w=Math.max(1,this.host.clientWidth),h=Math.max(1,this.host.clientHeight),aspect=w/h;const height=Math.max(7.9,15/aspect);this.camera.left=-height*aspect/2;this.camera.right=height*aspect/2;this.camera.top=height/2;this.camera.bottom=-height/2;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h,false);}
 pointerRay(clientX,clientY,clamp=false){
  const r=this.renderer.domElement.getBoundingClientRect();
  if(!r.width||!r.height)return null;
  this.pointer.set((clientX-r.left)/r.width*2-1,1-(clientY-r.top)/r.height*2);
  if(clamp)this.pointer.clampScalar(-1,1);
  else if(Math.abs(this.pointer.x)>1||Math.abs(this.pointer.y)>1)return null;
  this.ray.setFromCamera(this.pointer,this.camera);
  return this.ray;
 }
 boardPoint(clientX,clientY,clamp=false){
  const point=this.pointerRay(clientX,clientY,clamp)?.ray.intersectPlane(this.boardPlane,new T.Vector3());
  return point?this.scene.worldToLocal(point):null;
 }
 pick(clientX,clientY){
  const point=this.boardPoint(clientX,clientY);
  if(!point)return null;
  const col=Math.round((point.x-RULES.firstX)/RULES.cell),lane=Math.round(point.z/RULES.laneGap+(RULES.lanes-1)/2);
  if(col<0||col>=RULES.cols||lane<0||lane>=RULES.lanes||Math.abs(point.z-laneZ(lane))>RULES.laneGap*.47)return null;
  return {lane,col};
 }
 pickUnit(units,clientX,clientY){
  const ray=this.pointerRay(clientX,clientY);
  if(!ray)return null;
  const sprites=new Map();
  for(const unit of units){
   if(unit.jackRetreat)continue;
   const actor=this.actors.entries.get(unit.id);
   if(actor?.root.visible&&actor.sprite.visible&&actor.sprite.material.opacity>.25)sprites.set(actor.sprite,unit);
  }
  const [hit]=ray.intersectObjects([...sprites.keys()],false);
  return hit?sprites.get(hit.object):null;
 }
 hoverCell(cell,color=0xd5f784){this.hover.visible=!!cell;if(cell){this.hover.position.set(cellX(cell.col),.12,laneZ(cell.lane));this.hover.material.color.setHex(color);this.hover.material.emissive.setHex(color);}}
 setQuality(q,reduced){this.quality=q;this.reduced=reduced||q==='still';this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,q==='full'?1.5:1));this.effects.setQuality(q,this.reduced);this.resize();}
 clear(){this.unitDrag.clear();this.hoverCell(null);this.fortress.clear();this.melons.clear();this.gloom.clear();this.chomper.clear();this.starfruit.clear();this.seaShroom.clear();this.plantSkillVfx.clear();this.threepeater.clear();this.frost.clear();this.vine.clear();this.doom.clear();this.assassin.clear();this.potato.clear();this.repeater.clear();this.gatling.clear();this.dancer.clear();this.dolphin.clear();this.king.clear();this.snorkel.clear();this.jack.clear();this.flag.clear();this.cone.clear();this.bucket.clear();this.ducky.clear();this.armoredDucky.clear();this.actors.clear();this.effects.clear();this.damageNumbers.clear();this.skills.clear();this.toxic.clear();this.bioBloom.clear();this.zombieSkills.clear();this.zombieMelee.clear();this.mire.clear();this.newspaper.clear();this.pole.clear();this.red.clear();this.imp.clear();this.zomboni.clear();this.statusTerrain.clear();this.pixel.clear();this.selectRing.visible=false;}
 update(b,events,dt,selected,interactionDt=dt){this.setPerspective(b.playerTeam);const visualDt=dt*(this.reduced?1:this.king.slowMotion(b));this.visualTime+=visualDt;
  const softJack=this.reduced||this.quality==='light';
  const seaHold=b.seaRites.some(rite=>!rite.cancelled&&!rite.resolved&&b.time-rite.start>=SEA_STARS[4].hold&&
   b.time-rite.start<SEA_STARS[4].judgment);
  const stars=STAR_STARS[4];
  const starHold=b.starRites.some(rite=>!rite.cancelled&&!rite.resolved&&b.time-rite.start>=stars.hold&&
   b.time-rite.start<stars.blastAt);
  const chomp=CHOMP_STARS[4];
  const chompHold=b.chompRites?.some(rite=>!rite.cancelled&&!rite.resolved&&b.time-rite.start>=chomp.hold&&
   b.time-rite.start<chomp.close);
  const gloom=GLOOM_STARS[4],gloomHold=b.gloomRites?.some(rite=>!rite.cancelled&&!rite.resolved&&
   b.time-rite.start>=gloom.hold&&b.time-rite.start<gloom.release);
  const fortressHold=b.fortressRites?.some(rite=>{
   const stars=FORTRESS_STARS[rite.kind][4],age=b.time-rite.start;
   return !rite.cancelled&&!rite.resolved&&age>=stars.hold&&age<stars.fall;
  });
  const melonHold=b.melonRites?.some(rite=>{
   const stars=MELON_STARS[rite.kind][4],age=b.time-rite.start;
   return !rite.cancelled&&!rite.resolved&&age>=stars.hold-1e-8&&age<stars.release-1e-8;
  });
  const steel=SHIELD_STARS[4];
  const steelHold=b.units.some(unit=>unit.meleeCast?.kind==='shield'&&unit.meleeCast.star===5&&
   b.time-unit.meleeCast.started>=steel.compress&&b.time-unit.meleeCast.started<steel.impact);
  const earth=SHELL_STARS[4];
  const earthSilence=b.units.reduce((peak,unit)=>{
   const cast=unit.meleeCast;
   if(cast?.kind!=='shell'||cast.star!==5)return peak;
   const age=b.time-cast.started;
   return age<earth.impact?Math.max(peak,T.MathUtils.smoothstep(age,earth.compress,earth.hold)):peak;
  },0);
  const bio=BLOOM_STARS[4],bioHold=b.units.some(u=>{
   const cast=u.skill,age=b.time-(cast?.start??b.time);
   return cast?.kind===BLOOM&&cast.star===5&&age>=bio.hold&&age<bio.release;
  });
  const muted=bioHold||this.jack.suppressSound(b)||this.flag.quiet(b)||seaHold||starHold||chompHold||gloomHold||fortressHold||melonHold||steelHold;
  const coneHold=this.cone.quiet(b);
  const bucketHold=this.bucket.quiet(b);
  const duckHold=this.ducky.quiet(b)||this.armoredDucky.quiet(b);
  const shadows=WOODLAND_STARS[4],assassinHold=b.units.some(u=>u.skill?.kind==='woodland-mushroom'&&u.skill.star===5&&b.time-u.skill.start>=shadows.hold&&b.time-u.skill.start<shadows.release);
  const doomSpec=DOOM_STARS[3],doomHold=(b.doomCasts??[]).some(c=>c.star===4&&b.time-c.start>=doomSpec.hold&&b.time-c.start<doomSpec.consume);
  this.effects.quiet(muted||earthSilence>0||coneHold||bucketHold||duckHold||doomHold||assassinHold,steelHold||coneHold||bucketHold||duckHold||bioHold?0:Math.min(muted?.035:doomHold||assassinHold?.12:1,1-earthSilence));
  for(const event of events){this.cone.event(event,softJack);this.bucket.event(event);this.ducky.event(event);this.armoredDucky.event(event);}
  for(const e of events){this.frost.captureShatter(e);this.doom.captureShatter(e,b);this.assassin.capture(e);this.red.capture(e);this.imp.capture(e);this.seaShroom.capture(e,this.visualTime);this.starfruit.capture(e,this.visualTime);this.chomper.capture(e,this.visualTime);this.gloom.capture(e,this.reduced);this.fortress.capture(e,this.reduced);this.melons.capture(e);this.flag.capture(e,softJack);this.actors.event(e);this.zombieMelee.event(e,this.reduced);this.bioBloom.event(e);}this.actors.sync(b,visualDt,this.visualTime,this.reduced);for(const e of events){this.effects.event(e,b);this.toxic.event(e);this.vine.event(e);this.doom.event(e);this.assassin.event(e);this.potato.event(e);this.repeater.event(e);this.dancer.event(e,this.reduced);this.dolphin.event(e,this.reduced);this.king.event(e,this.reduced);}this.effects.update(visualDt,b);this.potato.update(b,dt);this.repeater.update(b);this.gatling.update(b,this.reduced);this.dancer.update(b,this.reduced);this.dolphin.update(b,this.reduced);this.king.update(b,this.reduced);this.skills.update(b,this.visualTime,this.reduced);this.frost.update(b);this.vine.update(b);this.toxic.update(b,dt,this.visualTime);this.bioBloom.update(b);this.zombieSkills.update(b);this.zombieMelee.update(b,this.reduced);const angle=this.reduced?0:Math.sin(this.visualTime*.8)*.03;this.motes.rotation.y=angle;this.motes.visible=this.quality==='full'&&!this.reduced;
  for(let i=0;i<this.portals.length;i++){const p=this.portals[i],warn=b.warnings().includes(i);p.rim.material.color.setHex(warn?0xff9069:0xb491ff);p.inner.material.color.setHex(warn?0xff6549:0x9164df);p.outer.rotation.z=this.reduced?0:this.visualTime*(i%2?-.35:.3);p.inner.material.opacity=warn?.7:.35+Math.sin(this.visualTime*1.5+i)*.12;}
  this.mire.update(b,this.reduced);
  this.newspaper.update(b,this.reduced);
  this.pole.update(b,this.reduced);
  this.red.update(b,this.reduced);
  this.imp.update(b,this.reduced);
  this.zomboni.update(b,this.reduced);this.statusTerrain.update(b);this.pixel.update(b,this.reduced);
  for(const event of events)this.threepeater.event(event);
  this.threepeater.update(b,this.reduced);
  for(const event of events)this.snorkel.event(event,this.reduced);
  this.snorkel.update(b,this.reduced);
  for(const event of events)this.jack.event(event,softJack);
  this.jack.update(b,softJack);
  for(const event of events)this.flag.event(event,softJack);
  this.flag.update(b,softJack);
  this.cone.update(b,softJack);
  this.bucket.update(b);
  this.ducky.update(b);
  this.armoredDucky.update(b);
  for(const event of events)this.plantSkillVfx.event(event);
  this.plantSkillVfx.update(b,this.reduced);
  for(const event of events)this.seaShroom.event(event,this.reduced);
  this.seaShroom.update(b,this.visualTime,this.reduced);
  for(const event of events)this.starfruit.event(event,this.reduced);
  this.starfruit.update(b,this.visualTime,this.reduced);
  for(const event of events)this.chomper.event(event,this.reduced);
  this.chomper.update(b,this.visualTime,this.reduced);
  for(const event of events)this.gloom.event(event,this.reduced);
  this.gloom.update(b,this.reduced);
  for(const event of events)this.fortress.event(event,this.reduced);
  this.fortress.update(b,this.reduced);
  for(const event of events)this.melons.event(event);
  this.melons.update(b);
  const chosen=(b.units||b.plants).find(p=>p.id===selected&&!p.jackRetreat&&!p.mireCast&&!p.mireSink&&!p.redAscend&&!p.impAction?.ground);this.selectRing.visible=!!chosen;if(chosen){this.selectRing.position.set(chosen.x,.14,laneZ(chosen.lane));this.selectRing.rotation.z=this.visualTime;}
  this.camera.position.copy(this.baseCamera);
  const jackScreen=this.jack.screen??this.flag.screen??this.cone.screen??this.bucket.screen??this.ducky.screen??this.armoredDucky.screen;
  const zoom=1+(softJack?0:(jackScreen?.pulse??0)*.053);
  if(this.camera.zoom!==zoom){this.camera.zoom=zoom;this.camera.updateProjectionMatrix();}
  if(!this.reduced&&!jackScreen?.hold){const amount=this.effects.shake+(softJack?0:(jackScreen?.pulse??0)*.105);this.camera.position.x+=Math.sin(this.visualTime*91)*amount;this.camera.position.y+=Math.cos(this.visualTime*113)*amount*.5;}
  this.camera.lookAt(0,0,0);this.doom.update(b);this.assassin.update(b);
  const restorePose=this.unitDrag.pose(b,this.actors,interactionDt,this.reduced);
  try{
   this.snorkel.capture(this.renderer,this.scene,this.camera,this.reduced);
   if(!this.jack.render(this.renderer,this.scene,this.camera,softJack,jackScreen)&&
    !this.bioBloom.screen.render(this.renderer,this.scene,this.camera,this.bioBloom.age,this.reduced)&&
    !this.zombieMelee.screen.render(this.renderer,this.scene,this.camera,this.zombieMelee.age,this.reduced,this.zombieMelee.shellScreen)&&
    !this.assassin.render(this.renderer,this.scene,this.camera)&&
    !this.doom.cataclysm.render(this.renderer,this.scene,this.camera))
    this.renderer.render(this.scene,this.camera);
   if(!this.reduced&&!(jackScreen?.gray>.5)&&(this.dancer.entries.size||this.dancer.bursts.length||this.gatling.fields.size||this.dolphin.lit||this.king.lit||this.snorkel.lit||this.jack.lit||this.flag.lit||this.cone.lit||this.bucket.lit||this.ducky.lit||this.armoredDucky.lit||this.threepeater.glowing||this.plantSkillVfx.glowing||this.seaShroom.glowing||this.starfruit.glowing||this.chomper.glowing||this.gloom.glowing||this.fortress.glowing||this.melons.glowing||this.zombieMelee.glowing||this.bioBloom.glowing||this.doom.cataclysm.glowing||this.assassin.glowing))this.bloom.render(this.renderer,this.scene,this.camera);
  }finally{restorePose?.();this.gloom.restoreTargetLayers();this.fortress.restoreTargetLayers();}
  this.threepeater.renderWave();
  this.seaShroom.renderScreen();
  this.starfruit.renderScreen();
  this.chomper.renderScreen();
  this.gloom.renderScreen();
  this.fortress.renderScreen();
  this.melons.renderScreen();
  for(const event of events)this.damageNumbers.event(event);
  const blackout=b.newsBlackout;
  const obscured=blackout?.landed&&b.time<blackout.revealAt+(blackout.endAt-blackout.revealAt)*.6;
  this.damageNumbers.layer.style.visibility=jackScreen?.hold||seaHold||starHold||chompHold||gloomHold||fortressHold||melonHold||steelHold||earthSilence>.995||bioHold||doomHold||assassinHold?'hidden':'';
  this.damageNumbers.update(obscured?0:dt,this.reduced,this.plantSkillVfx.puffSilhouettes);
 }
 dispose(){this.resizeObserver.disconnect();this.clear();this.fortress.dispose();this.melons.dispose();this.gloom.dispose();this.chomper.dispose();this.starfruit.dispose();this.seaShroom.dispose();this.plantSkillVfx.dispose();this.threepeater.dispose();this.damageNumbers.dispose();this.frost.dispose();this.vine.dispose();this.doom.dispose();this.assassin.dispose();this.potato.dispose();this.gatling.dispose();this.dancer.dispose();this.dolphin.dispose();this.king.dispose();this.snorkel.dispose();this.jack.dispose();this.flag.dispose();this.cone.dispose();this.bucket.dispose();this.ducky.dispose();this.armoredDucky.dispose();this.bloom.dispose();this.zombieSkills.dispose();this.zombieMelee.dispose();this.newspaper.dispose();this.pole.dispose();this.red.dispose();this.imp.dispose();this.zomboni.dispose();this.statusTerrain.dispose();this.pixel.dispose();const gs=new Set(),ms=new Set();this.scene.traverse(o=>{if(o.geometry)gs.add(o.geometry);if(o.material)ms.add(o.material);});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());this.glow.dispose();this.actors.dispose();this.effects.dispose();this.toxic.dispose();this.bioBloom.dispose();this.renderer.dispose();this.renderer.domElement.remove();}
}

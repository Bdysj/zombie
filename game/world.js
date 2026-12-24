import {PumpkinVFX} from './pumpkin-vfx.js';
import {KernelVFX} from './kernel-vfx.js';
import {CABBAGE,CABBAGE_STARS} from './cabbage-skill.js';
import {CabbageVFX} from './cabbage-vfx.js';
import {SpecialPlantVFX} from './plant-special-vfx.js';
import {specialHold} from './plant-special.js';
import {PlantOffenseVFX} from './plant-offense-vfx.js';
import {offenseOnHold} from './plant-offense.js';
import {economyOnHold} from './economy-plants.js';
import {EconomyPlantVFX} from './economy-plant-vfx.js';
import {SUPPORT_SPECS} from './support-plants.js';
import {SupportVFX} from './support-vfx.js';
import {SpikeVFX} from './spike-vfx.js';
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
import {GARLIC_STARS} from './garlic-skill.js';
import {GarlicVFX} from './garlic-vfx.js';
import {COB,cobCell} from './cob-skill.js';
import {CobVFX} from './cob-vfx.js';
import {MELON_STARS} from './melon-skill.js';
import {MelonVFX} from './melon-vfx.js';
import {BackupDancerVFX} from './backup-dancer-vfx.js';
import {SkillBloom} from './skill-bloom.js';
import {disposeStageFragments,disposeStageScenes} from './stage-effects.js';
import {isSharedGeometry} from './vfx-pool.js';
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
import {PogoVFX} from './pogo-vfx.js';
import {BungeeVFX} from './bungee-vfx.js';
import {BalloonVFX} from './balloon-vfx.js';
import {YetiVFX,yetiCinematic} from './yeti-vfx.js';
import {DiggerVFX} from './digger-vfx.js';
import {BobsledVFX} from './bobsled-vfx.js';
import {ZomboniVFX} from './zomboni-vfx.js';
import {StatusFieldVFX} from './status-field-vfx.js';
import {PixelVFX} from './pixel-vfx.js';
import * as T from './three.js';
import {mat as stdMat,glowMat,glassMat,metalMat,geometries as sharedGeo,part as part3d,group as group3d} from './models3d-index.js';
import {isAtlasTexture} from './atlas-cache.js';
import {FinalRosterVFX,finalRosterCinematic} from './final-roster-vfx.js';
import {RULES,PLANTS,cellX,laneZ,seededRandom} from './config.js';
import {ARENA_FLOOR,BOARD_MID_X,BOARD_MIN_X,BOARD_MAX_X,ROOM_ARENA,SOLO_ARENA,inArena,soloFormationCenter} from './arena-layout.js';
import {createArenaSurface,createFormationVeil} from './arena-surface.js';
import {glowTexture,makeGlow,mesh,ring,labelTexture} from './visuals.js';
import {Actors} from './actors.js';
import {Effects} from './effects.js';
import {DamageNumbers} from './damage-numbers.js';
import {UnitDrag} from './unit-drag.js';
import {MergeVFX} from './merge-vfx.js';
import {prepareOffscreenPrograms,retainShaderPrograms} from './perf-programs.js';
import {SOURCE_LAYER,mergeStaticGroup,batchCharacter3D} from './perf-batch.js';
retainShaderPrograms(T);
export class GardenRenderer{
 constructor(host){
  this.host=host;this.scene=new T.Scene();this.scene.background=new T.Color(0x102922);this.scene.fog=new T.FogExp2(0x112c25,.022);
  this.roomCamera=new T.OrthographicCamera(-9,9,3.5,-3.5,.1,90);
  this.soloCamera=new T.PerspectiveCamera(42,1,.1,110);
  this.camera=this.roomCamera;
  this.baseCamera=new T.Vector3(0,20,30);
  this.cameraTarget=new T.Vector3();
  this.arena=ROOM_ARENA;
  this.renderer=new T.WebGLRenderer({antialias:true,powerPreference:'low-power'});this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));this.renderer.outputColorSpace=T.SRGBColorSpace;this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.12;this.renderer.debug.checkShaderErrors=false;this.renderer.domElement.setAttribute('aria-label','异变花园九路战斗场景');host.append(this.renderer.domElement);
  this.scene.add(new T.HemisphereLight(0xe4fff0,0x19362c,2.2));const key=new T.DirectionalLight(0xfff1c8,3.15);key.position.set(-5.5,11.5,6.8);this.scene.add(key);const fill=new T.DirectionalLight(0x7ad8ff,1.55);fill.position.set(6.5,5.5,-7.2);this.scene.add(fill);const frontFill=new T.DirectionalLight(0xd4ffe8,.72);frontFill.position.set(0,4.2,9.5);this.scene.add(frontFill);
  this.glow=glowTexture();this.bloom=new SkillBloom();this.buildBoard();this.actors=new Actors(this);this.effects=new Effects(this);this.skills=new SkillVFX(this);this.frost=new FrostVFX(this);this.vine=new VineVFX(this);this.doom=new DoomVFX(this);this.assassin=new WoodlandAssassinVFX(this);this.potato=new PotatoVFX(this);this.repeater=new RepeaterVFX(this);this.gatling=new GatlingVFX(this);this.dancer=new BackupDancerVFX(this);this.dolphin=new DolphinVFX(this);this.king=new DanceKingVFX(this);this.toxic=new ToxicVFX(this);this.bioBloom=new BloomBioVFX(this);this.zombieSkills=new ZombieVFX(this);this.zombieMelee=new ZombieMeleeVFX(this);this.mire=new MireVFX(this);this.newspaper=new NewspaperVFX(this);this.pole=new PoleVFX(this);this.red=new RedVFX(this);this.imp=new ImpVFX(this);this.zomboni=new ZomboniVFX(this);this.statusTerrain=new StatusFieldVFX(this);this.pixel=new PixelVFX(this);this.visualTime=0;this.quality='full';this.reduced=false;this.selected=null;this.mirrored=false;
  this.bobsled=new BobsledVFX(this);
  this.digger=new DiggerVFX(this);
  this.yeti=new YetiVFX(this);
  this.finalRoster=new FinalRosterVFX(this);
  this.balloon=new BalloonVFX(this);
  this.pogo=new PogoVFX(this);
  this.bungee=new BungeeVFX(this);
  this.damageNumbers=new DamageNumbers(this);
  this.unitDrag=new UnitDrag();
  this.merges=new MergeVFX(this);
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
  this.garlic=new GarlicVFX(this);
  this.cob=new CobVFX(this);
  this.spikes=new SpikeVFX(this);
  this.pumpkins=new PumpkinVFX(this);
  this.kernel=new KernelVFX(this);
  this.cabbage=new CabbageVFX(this);
  this.plantOffense=new PlantOffenseVFX(this);
  this.specialPlant=new SpecialPlantVFX(this);
  this.economyPlant=new EconomyPlantVFX(this);
  this.supportVfx=new SupportVFX(this);
  this.stageLights=this.scene.children.filter(node=>node.isLight);
  this.pointer=new T.Vector2();this.ray=new T.Raycaster();this.boardPlane=new T.Plane(new T.Vector3(0,1,0),-ARENA_FLOOR);this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(host);this.resize();
 }
 async load(){await this.actors.load();}
 buildBoard(){
  const rng=seededRandom(91),board=new T.Group();this.scene.add(board);this.board=board;
  this.roomSurface=createArenaSurface();
  this.soloSurface=createArenaSurface(SOLO_ARENA,{raised:true});
  this.arenaSurface=this.roomSurface;
  this.roomSurface.root.visible=this.soloSurface.root.visible=false;
  board.add(this.roomSurface.root,this.soloSurface.root);
  this.formationVeil=createFormationVeil();
  board.add(this.formationVeil);
  this.ground=mesh(new T.PlaneGeometry(200,200),0x102c25,this.scene,[0,-1.1,0]);this.ground.rotation.x=-Math.PI/2;
  this.foundation=new T.Group();board.add(this.foundation);
  mesh(new T.BoxGeometry(14.15,.7,11.25),0x38382b,this.foundation,[0,-.48,0]);mesh(new T.BoxGeometry(14.28,.08,11.33),0xa28d52,this.foundation,[0,-.09,0]);this.fieldSurface=mesh(new T.BoxGeometry(14.1,.1,11.18),0x294b2c,this.foundation,[0,-.01,0]);
  const tileGeo=new T.BoxGeometry(RULES.cell-.07,.055,RULES.laneGap-.12);
  const turf=new T.Group();board.add(turf);this.turf=turf;
  for(let lane=0;lane<RULES.lanes;lane++)for(let col=0;col<RULES.cols;col++){
   const color=(lane+col)%2?0x47723c:0x507d40;const tile=mesh(tileGeo,color,turf,[cellX(col),.055,laneZ(lane)]);
   const edge=new T.LineSegments(new T.EdgesGeometry(tileGeo),new T.LineBasicMaterial({color:0x97b86a,transparent:true,opacity:.16}));tile.add(edge);
   if(col<6){const dot=new T.Mesh(new T.CircleGeometry(.026,6),new T.MeshBasicMaterial({color:0xb9cd83}));dot.rotation.x=-Math.PI/2;dot.position.set(cellX(col)+RULES.cell/2,.09,laneZ(lane));turf.add(dot);}
  }
  const scenery=this.scenery=new T.Group();board.add(scenery);
  for(let i=0;i<24;i++){const x=-6.8+rng()*13.6,z=(i%2?1:-1)*(5.8+rng()*.7);const rock=mesh(new T.DodecahedronGeometry(.15+rng()*.25,0),0x53634a,scenery,[x,-.15,z],[1,.6+rng()*.6,1]);rock.rotation.set(rng(),rng(),rng());}
  for(let i=0;i<46;i++){const x=-6.6+rng()*13.2,z=(i%2?1:-1)*(5.5+rng()*.42);const leaf=mesh(new T.ConeGeometry(.14,.6,4),i%3?0x457a3d:0x749c4b,scenery,[x,.16,z],[1,.6+rng(),.6]);leaf.rotation.z=(rng()-.5)*.8;}
  mergeStaticGroup(scenery); // 70 decorative rocks/leaves -> 3 draw calls
  this.factionMarkers=new T.Group();board.add(this.factionMarkers);
  for(let lane=0;lane<RULES.lanes;lane++){
   const z=laneZ(lane);mesh(new T.BoxGeometry(.45,.2,.9),0x92916d,this.factionMarkers,[-6.55,.13,z]);mesh(new T.BoxGeometry(.16,.65,.2),0xc1c49b,this.factionMarkers,[-6.6,.43,z-.4]);mesh(new T.BoxGeometry(.16,.65,.2),0xc1c49b,this.factionMarkers,[-6.6,.43,z+.4]);
   const protection=ring(0xc5e9a2,.36,.028);protection.rotation.x=0;protection.position.set(-6.66,.7,z);this.factionMarkers.add(protection);
  }
  this.portals=[];
  for(let lane=0;lane<RULES.lanes;lane++){const g=new T.Group();g.position.set(6.45,.12,laneZ(lane));g.scale.setScalar(.72);this.factionMarkers.add(g);const rim=ring(0xc092ff,.58,.055);rim.rotation.x=0;rim.position.y=.72;g.add(rim);const inner=makeGlow(this.glow,0x8a64e8,1.85,.7);inner.position.y=.74;g.add(inner);const outer=ring(0x4cbbbc,.72,.018);outer.rotation.x=0;outer.position.y=.72;g.add(outer);this.portals.push({g,rim,inner,outer});
   mesh(new T.CylinderGeometry(.6,.8,.16,8),0x455050,g,[0,0,0]);
  }
  for(const z of [-1.5,1.5].map(v=>v*RULES.laneGap)){const line=mesh(new T.BoxGeometry(13,.025,.045),0xa7db8e,turf,[0,.12,z]);line.material.emissive.setHex(0x345e30);}
  this.hover=mesh(new T.BoxGeometry(RULES.cell-.05,.035,RULES.laneGap-.1),0xd5f784,board,[0,.11,0]);this.hover.material.transparent=true;this.hover.material.opacity=.2;this.hover.material.emissive.set(0xa9e66b);this.hover.visible=false;
  this.selectRing=ring(0xffe7a6,.6,.027);this.selectRing.position.y=.15;board.add(this.selectRing);this.selectRing.visible=false;
  // Previous-round Opponent Ghost Silhouettes (shown during Prep so players can counter-position!)
  this.ghostGroup=new T.Group();
  board.add(this.ghostGroup);
  this.ghostEntries=new Map();

  // 3D Card Targeting Preview (deploy / evolve / spell)
  this.targetPreview=this.buildTargetPreview3D();
  board.add(this.targetPreview.root);
  this.previewSpec=null;

  // 3D Fortress Structures (3 Sector Towers + 1 Main Commander Core per team)
  this.fortress3d=this.buildFortressArena3D();
  board.add(this.fortress3d.root);

  const motes=[];for(let i=0;i<65;i++)motes.push(-8+rng()*16,.25+rng()*3.2,-5+rng()*10);const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(motes,3));this.motes=new T.Points(geo,new T.PointsMaterial({color:0xe2e6a1,size:.065,map:this.glow,transparent:true,opacity:.5,depthWrite:false,blending:T.AdditiveBlending}));this.scene.add(this.motes);
 }
 setPerspective(team){
  const mirrored=team==='zombies';
  if(this.mirrored===mirrored)return;
  this.mirrored=mirrored;
  this.scene.scale.x=mirrored?-1:1;
  this.scene.updateMatrixWorld(true);
  if(this.arena===SOLO_ARENA||this.clashView)this.resize();
 }
 useArena(solo,clash){
  const arena=solo?SOLO_ARENA:ROOM_ARENA;
  if(this.arena===arena&&this.clashView===clash)return;
  this.clashView=clash;
  this.arena=arena;
  this.arenaSurface.root.visible=false;
  this.arenaSurface=solo?this.soloSurface:this.roomSurface;
  this.camera=solo?this.soloCamera:this.roomCamera;
  this.camera.zoom=1;
  this.scenery.scale.set(solo?1.18:1,1,solo?1.23:1);
  this.scenery.position.set(solo?BOARD_MID_X:0,solo?-.3:0,0);
  this.updateBloomStyle();
  this.resize();
 }
 frameSoloCamera(aspect){
  const camera=this.soloCamera;
  camera.aspect=aspect;
  this.cameraTarget.set(BOARD_MID_X*(this.mirrored?-1:1),.12,.85);
  const pitch=T.MathUtils.degToRad(34),sin=Math.sin(pitch),cos=Math.cos(pitch);
  const tangent=Math.tan(T.MathUtils.degToRad(camera.fov/2));
  const {halfWidth,halfDepth}=SOLO_ARENA;
  let distance=0;
  // Fit the slab, plus space for units standing on the far edge and the HUD above them.
  for(const edge of [-1,1]){
   const z=edge*(halfDepth+.28)-this.cameraTarget.z;
   for(const height of [-.5,edge<0?2.35:ARENA_FLOOR]){
    const y=height-this.cameraTarget.y;
    const depth=y*sin+z*cos,vertical=y*cos-z*sin;
    const fitWidth=(halfWidth+.28)/(tangent*aspect*.955);
    const fitHeight=Math.abs(vertical)/(tangent*(vertical>0?.83:.91));
    distance=Math.max(distance,depth+Math.max(fitWidth,fitHeight));
   }
  }
  this.baseCamera.copy(this.cameraTarget).add(new T.Vector3(0,distance*sin,distance*cos));
 }
 resize(){
  const w=Math.max(1,this.host.clientWidth),h=Math.max(1,this.host.clientHeight),aspect=w/h;
  let modelScaleX=1;
  if(this.arena===SOLO_ARENA)this.frameSoloCamera(aspect);
  else{
   const height=Math.max(8.25,15.6/aspect);
   // Fit the nine lanes vertically. In card battles use ~70% of the canvas
   // for the floor, leaving the cores and side controls outside the drop area.
   const naturalWidth=height*aspect;
   const width=this.clashView?Math.max(naturalWidth/2.45,Math.min(naturalWidth,17.6)):naturalWidth;
   modelScaleX=width/naturalWidth;
   Object.assign(this.camera,{left:-width/2,right:width/2,top:height/2,bottom:-height/2});
   const center=this.clashView?BOARD_MID_X*(this.mirrored?-1:1):0;
   this.cameraTarget.set(center,this.clashView ? .45 : .12,0);
   this.baseCamera.set(center,this.cameraTarget.y+20.38,29.5);
  }
  // Foot positions, floor ranges and raycasts share the camera projection.
  // Cancel its horizontal expansion on standing models and their HUDs only.
  this.modelScaleX=modelScaleX;
  for(const team of ['plants','zombies']){
   const side=this.fortress3d[team];
   for(const view of [...side.towers,side.core])view.root.scale.x=modelScaleX;
  }
  for(const {root} of this.actors.entries.values())root.scale.x=modelScaleX;
  for(const {root} of this.actors.shots.values())root.scale.x=modelScaleX;
  this.camera.position.copy(this.baseCamera);
  this.camera.lookAt(this.cameraTarget);
  this.camera.updateMatrixWorld();
  this.camera.updateProjectionMatrix();
  this.renderer.setSize(w,h,false);
 }
 pointerRay(clientX,clientY,clamp=false){
  const r=this.renderer.domElement.getBoundingClientRect();
  if(!r.width||!r.height)return null;
  this.pointer.set((clientX-r.left)/r.width*2-1,1-(clientY-r.top)/r.height*2);
  if(clamp)this.pointer.clampScalar(-1,1);
  else if(Math.abs(this.pointer.x)>1||Math.abs(this.pointer.y)>1)return null;
  this.ray.setFromCamera(this.pointer,this.camera);
  this.ray.layers.enable(SOURCE_LAYER); // batched model parts (perf-batch.js) stay pickable
  return this.ray;
 }
 boardPoint(clientX,clientY,clamp=false){
  const point=this.pointerRay(clientX,clientY,clamp)?.ray.intersectPlane(this.boardPlane,new T.Vector3());
  return point?this.scene.worldToLocal(point):null;
 }
 arenaPoint(clientX,clientY){
  const point=this.boardPoint(clientX,clientY);
  return point&&inArena(point.x,point.z,0,this.arena)?point:null;
 }
 pick(clientX,clientY){
  const point=this.boardPoint(clientX,clientY);
  if(!point)return null;
  const col=Math.round((point.x-RULES.firstX)/RULES.cell),lane=Math.round(point.z/RULES.laneGap+(RULES.lanes-1)/2);
  if(col<0||col>=RULES.cols||lane<0||lane>=RULES.lanes||Math.abs(point.z-laneZ(lane))>RULES.laneGap*.47)return null;
  return {lane,col};
 }
 pickCob(clientX,clientY){const p=this.boardPoint(clientX,clientY);return p?cobCell(p.x,p.z):null;}
 pickCobUnit(units,clientX,clientY){
  return this.pickUnit(units,clientX,clientY);
 }
 pickUnit(units,clientX,clientY,accept){
  const ray=this.pointerRay(clientX,clientY);
  if(!ray)return null;
  const targets=[];
  const owner=new Map();
  for(const unit of units){
   if(unit.jackRetreat)continue;
   const actor=this.actors.entries.get(unit.id);
   const sled=this.bobsled.collider(unit.id);
   if(sled){
    targets.push(sled);
    owner.set(sled,unit);
   }else if(actor?.root.visible){
    if(actor.hitBody){
     targets.push(actor.hitBody);
     owner.set(actor.hitBody,unit);
    }
    if(actor.modelWrap?.visible){
     targets.push(actor.modelWrap);
     owner.set(actor.modelWrap,unit);
    }
   }
  }
  const resolveUnit=obj=>{
   let cur=obj;
   while(cur){
    if(owner.has(cur))return owner.get(cur);
    cur=cur.parent;
   }
   return null;
  };
  const hit=ray.intersectObjects(targets,true).find(hit=>resolveUnit(hit.object)&&(!accept||accept(hit)));
  return hit?resolveUnit(hit.object):null;
 }
 hoverCell(cell,color=0xd5f784){this.hover.visible=!!cell;if(cell){this.hover.position.set(cellX(cell.col),.12,laneZ(cell.lane));this.hover.material.color.setHex(color);this.hover.material.emissive.setHex(color);}}
 buildTargetPreview3D(){
  const root=group3d();
  root.visible=false;
  const padMat=new T.MeshBasicMaterial({color:0xc8ff75,transparent:true,opacity:.22,depthWrite:false,side:T.DoubleSide,toneMapped:false});
  const pad=new T.Mesh(new T.CircleGeometry(1,36),padMat);
  pad.rotation.x=-Math.PI/2;
  pad.position.y=ARENA_FLOOR+.032;
  const outerMat=new T.MeshBasicMaterial({color:0xc8ff75,transparent:true,opacity:.86,depthWrite:false,side:T.DoubleSide,toneMapped:false});
  const outerRing=new T.Mesh(new T.RingGeometry(.88,1,40),outerMat);
  outerRing.rotation.x=-Math.PI/2;
  outerRing.position.y=ARENA_FLOOR+.038;
  const waveMat=new T.MeshBasicMaterial({color:0x7cf6ff,transparent:true,opacity:.65,depthWrite:false,side:T.DoubleSide,toneMapped:false});
  const waveRing=new T.Mesh(new T.RingGeometry(.82,1,36),waveMat);
  waveRing.rotation.x=-Math.PI/2;
  waveRing.position.y=ARENA_FLOOR+.044;
  const beaconMat=new T.MeshBasicMaterial({color:0xffe47a,transparent:true,opacity:.26,depthWrite:false,side:T.DoubleSide,toneMapped:false,blending:T.AdditiveBlending});
  const beacon=new T.Mesh(new T.CylinderGeometry(.72,1,1.35,24,1,true),beaconMat);
  beacon.position.y=ARENA_FLOOR+.68;
  const crownTorusMat=glowMat(0xffdf66,1.45,.88);
  const crownTorus=part3d(sharedGeo.torus,crownTorusMat,[0,ARENA_FLOOR+.24,0],[.72,.72,.22],[Math.PI*.5,0,0]);
  crownTorus.castShadow=false;
  const fins=group3d([0,ARENA_FLOOR+.05,0]);
  const finMat=new T.MeshBasicMaterial({color:0x7cf6ff,transparent:true,opacity:.82,depthWrite:false,side:T.DoubleSide,toneMapped:false});
  for(let i=0;i<4;i++){
   const a=i*Math.PI*.5;
   const fin=new T.Mesh(new T.BoxGeometry(.08,.04,.34),finMat);
   fin.position.set(Math.sin(a)*.92,0,Math.cos(a)*.92);
   fin.rotation.y=a;
   fins.add(fin);
  }
  root.add(pad,outerRing,waveRing,beacon,crownTorus,fins);
  return {root,pad,outerRing,waveRing,beacon,crownTorus,fins,padMat,outerMat,waveMat,beaconMat,finMat};
 }
 setRangePreview(spec){
  const {guide}=this.arenaSurface;
  this.previewSpec=spec??null;
  guide.visible=Boolean(spec);
  if(this.targetPreview)this.targetPreview.root.visible=Boolean(spec);
  if(!spec)return;
  const mode=spec.mode??(spec.spell?'spell':spec.merge||spec.evolve?'evolve':'deploy');
  const ok=spec.ok!==false;
  let {x=0,z=0}=spec;
  if(mode==='evolve'&&spec.targetUnitId!==undefined){
   const targetActor=this.actors?.entries.get(spec.targetUnitId);
   if(targetActor){x=targetActor.root.position.x;z=targetActor.root.position.z;}
  }
  const bodyRadius=mode==='spell'?Math.max(.65,spec.radius??spec.spellRadius??spec.bodyRadius??1.45):
   mode==='evolve'?Math.max(.62,spec.bodyRadius??spec.radius??.78):
   (spec.bodyRadius??spec.radius??.56);
  const rangeRadius=mode==='spell'?bodyRadius*1.12:
   Math.max(bodyRadius,spec.rangeRadius??spec.range??4.2);
  const footColor=mode==='evolve'?0xffdf66:mode==='spell'?(ok?0x6ef2ff:0xff7b66):(ok?0xc8ff75:0xff7b66);
  const rangeColor=mode==='evolve'?0xffe999:mode==='spell'?(ok?0x9ef7ff:0xff8570):(ok?0x8cf4cf:0xff8070);
  const uniforms=guide.material.uniforms;
  uniforms.cursor.value.set(x-BOARD_MID_X,z);
  uniforms.tint.value.setHex(rangeColor);
  uniforms.bodyTint.value.setHex(footColor);
  uniforms.bodyRadius.value=bodyRadius;
  uniforms.rangeRadius.value=rangeRadius;
  this.animateTargetPreview(this.visualTime,mode,x,z,bodyRadius, footColor, rangeColor);
 }
 animateTargetPreview(t=0,forcedMode,fx,fz,fRadius,fColor,rColor){
  const p=this.targetPreview,spec=this.previewSpec;
  if(!p||!spec||!p.root.visible)return;
  const mode=forcedMode??spec.mode??(spec.spell?'spell':spec.merge||spec.evolve?'evolve':'deploy');
  const ok=spec.ok!==false;
  let x=fx??spec.x??0,z=fz??spec.z??0;
  if(mode==='evolve'&&spec.targetUnitId!==undefined){
   const targetActor=this.actors?.entries.get(spec.targetUnitId);
   if(targetActor){x=targetActor.root.position.x;z=targetActor.root.position.z;}
  }
  const radius=fRadius??(mode==='spell'?Math.max(.65,spec.radius??spec.spellRadius??spec.bodyRadius??1.45):
   mode==='evolve'?Math.max(.62,spec.bodyRadius??spec.radius??.78):(spec.bodyRadius??spec.radius??.56));
  const primary=fColor??(mode==='evolve'?0xffdf66:mode==='spell'?(ok?0x6ef2ff:0xff7b66):(ok?0xc8ff75:0xff7b66));
  const secondary=rColor??(mode==='evolve'?0xfff1a8:mode==='spell'?(ok?0xb4fbff:0xff9482):(ok?0x8cf4cf:0xff8070));
  p.root.position.set(x,0,z);
  p.padMat.color.setHex(primary);
  p.outerMat.color.setHex(primary);
  p.waveMat.color.setHex(secondary);
  p.beaconMat.color.setHex(primary);
  p.finMat.color.setHex(secondary);
  const pulse=1+Math.sin(t*7)*.06;
  p.pad.scale.setScalar(radius*pulse);
  p.padMat.opacity=mode==='spell'?.24:mode==='evolve'?.28:.17;
  p.outerRing.scale.setScalar(radius*pulse);
  if(mode==='spell'){
   const shock=(t*1.45)%1;
   p.waveRing.visible=true;
   p.waveRing.scale.setScalar(radius*(.25+shock*.95));
   p.waveMat.opacity=(1-shock)*.72;
   p.fins.visible=true;
   p.fins.scale.setScalar(radius);
   p.fins.rotation.y=t*1.2;
   p.beacon.visible=true;
   p.beacon.scale.set(radius*.92,1.15,radius*.92);
   p.beaconMat.opacity=.18+Math.sin(t*6)*.05;
   p.crownTorus.visible=false;
  }else if(mode==='evolve'){
   const lift=(t*1.6)%1;
   p.waveRing.visible=true;
   p.waveRing.scale.setScalar(radius*(.75+lift*.45));
   p.waveMat.opacity=(1-lift)*.8;
   p.crownTorus.visible=true;
   p.crownTorus.position.y=ARENA_FLOOR+.18+Math.sin(t*6)*.08;
   p.crownTorus.scale.set(radius*.88*pulse,radius*.88*pulse,.18);
   p.crownTorus.rotation.z=t*2.4;
   p.beacon.visible=true;
   p.beacon.scale.set(radius*.78,1.55,radius*.78);
   p.beaconMat.opacity=.28+Math.sin(t*8)*.08;
   p.fins.visible=false;
  }else{
   p.waveRing.visible=false;
   p.crownTorus.visible=false;
   p.beacon.visible=false;
   p.fins.visible=false;
  }
 }
 buildFortressHpBar(color){
  const barGroup=group3d([0,2.05,0]);
  const back=new T.Mesh(new T.PlaneGeometry(1.18,.095),new T.MeshBasicMaterial({color:0x102119,transparent:true,opacity:.88,depthWrite:false,depthTest:false,toneMapped:false}));
  const fillMat=new T.MeshBasicMaterial({color,transparent:true,opacity:.96,depthWrite:false,depthTest:false,toneMapped:false});
  const fill=new T.Mesh(new T.PlaneGeometry(1.12,.062),fillMat);
  fill.position.z=.006;
  back.renderOrder=24;
  fill.renderOrder=25;
  barGroup.add(back,fill);
  return {barGroup,fill,fillMat};
 }
 buildPlantTower3D(isCore=false){
  const root=group3d();
  const intact=group3d();
  const rubble=group3d();
  rubble.visible=false;
  const s=isCore?1.26:1;
  const stoneMat=stdMat(0x7c8568,{roughness:.76});
  const mossMat=stdMat(0x4b9441,{roughness:.58});
  const barkMat=stdMat(0x6b4a2b,{roughness:.72});
  const leafMat=stdMat(0x3f9c38,{roughness:.46});
  const goldMat=metalMat(0xf4c44e,.28,.72);
  const sunCoreMat=glowMat(0xffe066,1.65);

  // Pedestal & roots
  intact.add(
   part3d(sharedGeo.cyl,stoneMat,[0,.14*s,0],[.66*s,.28*s,.66*s]),
   part3d(sharedGeo.torus,mossMat,[0,.26*s,0],[.58*s,.58*s,.28*s],[Math.PI*.5,0,0]),
   part3d(sharedGeo.cyl,barkMat,[0,.78*s,0],[.42*s,1.08*s,.42*s]),
   part3d(sharedGeo.box,barkMat,[0,.74*s,.38*s],[.36*s,.52*s,.12*s]),
  );
  // Glowing spirit eyes carved into the Sun-Treant bastion
  intact.add(
   part3d(sharedGeo.lowSphere,sunCoreMat,[.39*s,.84*s,.14*s],[.065*s,.05*s,.05*s]),
   part3d(sharedGeo.lowSphere,sunCoreMat,[.39*s,.84*s,-.14*s],[.065*s,.05*s,.05*s]),
  );
  for(let i=0;i<4;i++){
   const a=i*Math.PI*.5+Math.PI*.25;
   intact.add(part3d(sharedGeo.cone,barkMat,[Math.cos(a)*.52*s,.22*s,Math.sin(a)*.52*s],[.16*s,.44*s,.16*s],[0,-a,Math.cos(a)*-.28]));
  }
  // Leaf canopy & levitating Sun-Crystal Core
  const canopy=group3d([0,1.34*s,0]);
  for(let i=0;i<6;i++){
   const a=i*Math.PI/3;
   canopy.add(part3d(sharedGeo.lowSphere,leafMat,[Math.cos(a)*.38*s,0,Math.sin(a)*.38*s],[.26*s,.15*s,.26*s]));
  }
  canopy.add(part3d(sharedGeo.dome,leafMat,[0,.05*s,0],[.46*s,.32*s,.46*s]));
  intact.add(canopy);

  const crystalPivot=group3d([0,1.76*s,0]);
  const orb=part3d(sharedGeo.octa,sunCoreMat,[0,0,0],[.24*s,.32*s,.24*s]);
  const ringA=part3d(sharedGeo.torus,goldMat,[0,0,0],[.38*s,.38*s,.14*s],[.45,0,.2]);
  crystalPivot.add(orb,ringA);
  if(isCore){
   const ringB=part3d(sharedGeo.torus,goldMat,[0,0,0],[.5*s,.5*s,.12*s],[-.5,.4,0]);
   crystalPivot.add(ringB);
   intact.add(
    part3d(sharedGeo.cyl,goldMat,[0,1.1*s,.54*s],[.09*s,1.15*s,.09*s],[-.18,0,0]),
    part3d(sharedGeo.cyl,goldMat,[0,1.1*s,-.54*s],[.09*s,1.15*s,.09*s],[.18,0,0]),
   );
  }
  intact.add(crystalPivot);

  // Collapsed Rubble state when !alive
  rubble.add(
   part3d(sharedGeo.cyl,stoneMat,[0,.1*s,0],[.64*s,.2*s,.64*s]),
   part3d(sharedGeo.cyl,barkMat,[0,.24*s,0],[.4*s,.28*s,.4*s],[.12,0,-.08]),
   part3d(sharedGeo.box,stoneMat,[.22*s,.16*s,.18*s],[.28*s,.18*s,.24*s],[.3,.5,-.24]),
   part3d(sharedGeo.box,barkMat,[-.2*s,.15*s,-.22*s],[.32*s,.16*s,.22*s],[-.22,.2,.35]),
   part3d(sharedGeo.lowSphere,mossMat,[.08*s,.18*s,-.14*s],[.22*s,.12*s,.2*s]),
  );

  const hpBar=this.buildFortressHpBar(isCore?0xffe066:0xb9f572);
  hpBar.barGroup.position.y=2.25*s;
  root.add(intact,rubble,hpBar.barGroup);
  return {root,intact,rubble,crystalPivot,hpBar,isCore,hitAt:-10};
 }
 buildZombieTower3D(isCore=false){
  const root=group3d();
  const intact=group3d();
  const rubble=group3d();
  rubble.visible=false;
  const s=isCore?1.28:1;
  const steelMat=metalMat(0x3a3f52,.34,.78);
  const darkObsidian=stdMat(0x231d33,{roughness:.48,metalness:.32});
  const brassMat=metalMat(0x9e7d43,.32,.72);
  const neonPurple=glowMat(0xc46bff,1.55);
  const brainMat=glowMat(0xff6fae,1.35);
  const domeGlass=glassMat(0x9be8ff,.42);

  // Armored hex-tech obelisk base & spire
  intact.add(
   part3d(sharedGeo.cyl,steelMat,[0,.15*s,0],[.68*s,.3*s,.68*s]),
   part3d(sharedGeo.box,darkObsidian,[0,.82*s,0],[.62*s,1.16*s,.62*s]),
   part3d(sharedGeo.box,neonPurple,[0,.82*s,0],[.65*s,.12*s,.65*s]),
   part3d(sharedGeo.box,brassMat,[-.33*s,.92*s,0],[.08*s,.44*s,.38*s]),
  );
  for(let i=0;i<4;i++){
   const a=i*Math.PI*.5+Math.PI*.25;
   intact.add(part3d(sharedGeo.box,steelMat,[Math.cos(a)*.52*s,.3*s,Math.sin(a)*.52*s],[.16*s,.52*s,.16*s],[0,-a,Math.cos(a)*.26]));
  }
  // Brain-Obelisk Apex Chamber
  const crystalPivot=group3d([0,1.68*s,0]);
  const brain=part3d(sharedGeo.lowSphere,brainMat,[0,0,0],[.24*s,.2*s,.27*s]);
  const brainLobe=part3d(sharedGeo.torus,brainMat,[0,.02*s,0],[.14*s,.14*s,.26*s],[Math.PI*.5,0,0]);
  const coil=part3d(sharedGeo.torus,neonPurple,[0,-.12*s,0],[.38*s,.38*s,.14*s],[Math.PI*.5,.22,0]);
  crystalPivot.add(brain,brainLobe,coil);
  const glassDome=part3d(sharedGeo.dome,domeGlass,[0,1.42*s,0],[.42*s,.52*s,.42*s]);
  intact.add(glassDome,crystalPivot);
  if(isCore){
   for(const side of [-1,1]){
    intact.add(part3d(sharedGeo.cyl,steelMat,[0,1.18*s,side*.58*s],[.09*s,1.25*s,.09*s],[side*.18,0,0]));
    intact.add(part3d(sharedGeo.lowSphere,neonPurple,[0,1.78*s,side*.68*s],[.11*s,.11*s,.11*s]));
   }
  }

  // Shattered Obelisk Rubble when !alive
  rubble.add(
   part3d(sharedGeo.cyl,steelMat,[0,.1*s,0],[.66*s,.2*s,.66*s]),
   part3d(sharedGeo.box,darkObsidian,[.08*s,.22*s,-.06*s],[.48*s,.24*s,.46*s],[.18,.3,-.14]),
   part3d(sharedGeo.box,steelMat,[-.24*s,.18*s,.22*s],[.32*s,.16*s,.22*s],[-.32,.4,.28]),
   part3d(sharedGeo.torus,brassMat,[.16*s,.14*s,.18*s],[.28*s,.28*s,.14*s],[1.3,.2,0]),
  );

  const hpBar=this.buildFortressHpBar(isCore?0xd98bff:0xff9d78);
  hpBar.barGroup.position.y=2.28*s;
  root.add(intact,rubble,hpBar.barGroup);
  return {root,intact,rubble,crystalPivot,hpBar,isCore,hitAt:-10};
 }
 buildFortressArena3D(){
  const root=group3d();
  root.visible=false;
  const sectorLanes=[1,4,7];
  const plants={
   towers:sectorLanes.map((lane,i)=>{
    const t=this.buildPlantTower3D(false);
    t.defaultPos=new T.Vector3(BOARD_MIN_X+(i===1?1.08:.86),ARENA_FLOOR,laneZ(lane));
    t.root.position.copy(t.defaultPos);
    root.add(t.root);
    return t;
   }),
   core:(()=>{
    const c=this.buildPlantTower3D(true);
    c.defaultPos=new T.Vector3(BOARD_MIN_X+.14,ARENA_FLOOR,laneZ(4));
    c.root.position.copy(c.defaultPos);
    root.add(c.root);
    return c;
   })(),
  };
  const zombies={
   towers:sectorLanes.map((lane,i)=>{
    const t=this.buildZombieTower3D(false);
    t.defaultPos=new T.Vector3(BOARD_MAX_X-(i===1?1.08:.86),ARENA_FLOOR,laneZ(lane));
    t.root.position.copy(t.defaultPos);
    root.add(t.root);
    return t;
   }),
   core:(()=>{
    const c=this.buildZombieTower3D(true);
    c.defaultPos=new T.Vector3(BOARD_MAX_X-.14,ARENA_FLOOR,laneZ(4));
    c.root.position.copy(c.defaultPos);
    root.add(c.root);
    return c;
   })(),
  };
  // towers are 50+ small meshes each: draw them as per-material rigid skins (perf-batch.js)
  for(const view of [...plants.towers,plants.core,...zombies.towers,zombies.core])batchCharacter3D({root:view.root,anchors:{},id:'fortress'});
  return {root,plants,zombies};
 }
 syncFortress3D(b,events=[]){
  const f3d=this.fortress3d;
  if(!f3d)return;
  // Rendered whenever the battle carries card-clash fortress state (battle.fortress set by initCardClash).
  const active=Boolean(b?.fortress?.plants&&b?.fortress?.zombies&&!b.training);
  f3d.root.visible=active;
  if(!active)return;
  for(const ev of events){
   if(!ev?.team||!f3d[ev.team])continue;
   if(ev.type!=='fortressHit'&&ev.type!=='towerDestroyed'&&ev.type!=='coreDestroyed')continue;
   const side=f3d[ev.team];
   const isCore=ev.type==='coreDestroyed'||ev.target==='core'||ev.core||ev.sector===undefined||ev.sector<0;
   const target=isCore?side.core:side.towers[ev.sector];
   if(!target)continue;
   if(ev.type==='fortressHit'){
    target.hitAt=this.visualTime;
    if(!this.reduced)this.effects.flash(0,0,ev.team==='plants'?0xfff0a0:0xe7a0ff,isCore?1.2:.8,this.fortressAnchor(ev.team,isCore?'core':ev.sector,'crystal'));
   }else{
    target.collapseAt=this.visualTime;
    const pos=this.fortressAnchor(ev.team,isCore?'core':ev.sector,'center');
    this.effects.flash(0,0,ev.team==='plants'?0xffe066:0xc46bff,isCore?4.2:2.6,pos);
    const lane=isCore?4:[1,4,7][ev.sector]??4;
    this.effects.burst(pos?.x??target.root.position.x,lane,ev.team==='plants'?0x9bd86a:0x8d6bff,isCore?60:34,isCore?1.8:1.3);
   }
  }
  const camQuat=this.camera.quaternion;
  const mirrorX=this.mirrored?-1:1;
  for(const team of ['plants','zombies']){
   const state=b.fortress[team];
   const views=f3d[team];
   if(!state||!views)continue;
   const towerList=state.towers??state.sectors??[];
   for(let i=0;i<3;i++){
    const data=towerList[i]??{};
    const view=views.towers[i];
    const maxHp=Math.max(1,data.maxHp??1400);
    const hp=Math.max(0,data.hp??maxHp);
    const alive=data.alive!==undefined?Boolean(data.alive):hp>0;
    if(Number.isFinite(data.x)&&Number.isFinite(data.z)){
     view.root.position.set(data.x,ARENA_FLOOR,data.z);
    }else{
     view.root.position.copy(view.defaultPos);
    }
    this.updateSingleFortressView(view,hp,maxHp,alive,camQuat,mirrorX,i);
   }
   const coreObj=state.core&&typeof state.core==='object'?state.core:null;
   const coreMax=Math.max(1,coreObj?(coreObj.maxHp??state.coreMaxHp??state.maxCoreHp??2600):(state.coreMaxHp??state.maxCoreHp??2600));
   const coreHp=Math.max(0,coreObj?(coreObj.hp??state.coreHp??coreMax):(state.coreHp??coreMax));
   const coreAlive=coreObj?.alive!==undefined?Boolean(coreObj.alive):coreHp>0;
   const coreX=coreObj?.x??state.coreX,coreZ=coreObj?.z??state.coreZ;
   if(Number.isFinite(coreX)&&Number.isFinite(coreZ)){
    views.core.root.position.set(coreX,ARENA_FLOOR,coreZ);
   }else{
    views.core.root.position.copy(views.core.defaultPos);
   }
   this.updateSingleFortressView(views.core,coreHp,coreMax,coreAlive,camQuat,mirrorX,3);
  }
 }
 updateSingleFortressView(view,hp,maxHp,alive,camQuat,mirrorX,seed){
  const collapseAge=view.collapseAt===undefined?Infinity:this.visualTime-view.collapseAt;
  if(!alive&&collapseAge>=0&&collapseAge<.6&&!this.reduced){
   // Brief collapse: the intact tower sinks & tilts while rubble rises in.
   const p=collapseAge/.6;
   view.intact.visible=true;view.rubble.visible=true;
   view.intact.position.y=-p*p*1.6;
   view.intact.rotation.z=p*.5*(seed%2?1:-1);
   view.rubble.scale.setScalar(.3+.7*p);
   view.hpBar.barGroup.visible=false;
   return;
  }
  view.intact.position.y=0;view.rubble.scale.setScalar(1);
  view.intact.visible=alive;
  view.rubble.visible=!alive;
  view.hpBar.barGroup.visible=alive;
  if(!alive)return;
  const ratio=T.MathUtils.clamp(hp/maxHp,0,1);
  view.hpBar.fill.scale.x=Math.max(.001,ratio);
  view.hpBar.fill.position.x=-(1-ratio)*.56;
  view.hpBar.barGroup.quaternion.copy(camQuat);
  view.hpBar.barGroup.scale.x=mirrorX;
  const hitAge=this.visualTime-view.hitAt;
  const shake=hitAge>=0&&hitAge<.22?Math.sin(hitAge*58)*(1-hitAge/.22)*.09:0;
  const wearTilt=ratio<.45?(1-ratio/.45)*.085:0;
  view.intact.rotation.z=wearTilt+shake;
  view.intact.scale.y=1-(1-ratio)*.08;
  if(!this.reduced&&view.crystalPivot){
   view.crystalPivot.rotation.y=this.visualTime*(view.isCore?1.35:.95)+seed;
   view.crystalPivot.position.y=(view.isCore?2.22:1.72)+Math.sin(this.visualTime*2.6+seed)*.055;
  }
 }
 /**
  * Scene-space position on a guard tower / main core (for VFX, projectiles & damage numbers).
  * team: 'plants'|'zombies'; target: sector index 0..2 or 'core'; point: 'crystal'|'center'|'base'|'bar'.
  * Returns a new THREE.Vector3 or null.
  */
 fortressAnchor(team,target='core',point='crystal'){
  const side=this.fortress3d?.[team];
  const view=target==='core'?side?.core:side?.towers?.[target];
  if(!view)return null;
  const ref=point==='crystal'?view.crystalPivot:point==='bar'?view.hpBar.barGroup:view.root;
  view.root.updateWorldMatrix(true,true);
  const pos=ref.getWorldPosition(new T.Vector3());
  if(point==='center')pos.y+=(view.isCore?1.1:.9);
  return this.scene.worldToLocal(pos);
 }
 /**
  * Debug/QA: lists every object that would currently draw a 2D character atlas texture
  * (visible chain, colorWrite on, opacity > 0). Expected to be [] in normal play.
  */
 audit2DSprites(){
  const out=[];
  const visibleChain=o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;};
  this.scene.traverse(o=>{
   if(!o.material)return;
   const mats=Array.isArray(o.material)?o.material:[o.material];
   for(const m of mats){
    const tex=m.map??m.uniforms?.map?.value;
    const src=String(tex?.image?.src??tex?.image?.currentSrc??'');
    if(!isAtlasTexture(tex)&&!/character-catalog\/|\/assets\/[^/]+\.png/.test(src))continue;
    if(m.visible===false||m.colorWrite===false||(m.opacity??1)<=.01||!visibleChain(o))continue;
    out.push({name:o.name||o.type,parent:o.parent?.name||o.parent?.type,opacity:m.opacity,src:tex.image?.src?.split('/').pop()});
   }
  });
  return out;
 }
 clearGhosts(){
  for(const g of this.ghostEntries.values()){
   this.ghostGroup.remove(g.root);
   g.root.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material?.map&&o.userData?.ownedMap)o.material.map.dispose();o.material?.dispose();});
  }
  this.ghostEntries.clear();
 }
 syncOpponentGhosts(b){
  const show=Boolean(b.autoChess&&!b.soloArena&&!b.training&&b.phase==='prep'&&b.playerTeam);
  const enemyTeam=b.playerTeam==='plants'?'zombies':'plants';
  const ghosts=show?(b.opponentGhosts?.length?b.opponentGhosts:(b.lastRoundFormation?.[enemyTeam]??[])):[];
  this.arenaSurface.divide.visible=show;
  if(show){
   this.arenaSurface.divide.material.uniforms.enemySide.value=b.playerTeam==='plants'?1:-1;
  }
  if(!ghosts.length){
   if(this.ghostEntries.size)this.clearGhosts();
   return;
  }
  const keep=new Set();
  for(const item of ghosts){
   const key=`${item.id}:${item.unit}:${item.star}:${Math.round(item.x*10)}:${Math.round(item.z*10)}`;
   keep.add(key);
   let entry=this.ghostEntries.get(key);
   if(!entry){
    const root=new T.Group();
    const r=unitBodyRadius(item.unit);
    const pad=new T.Mesh(new T.RingGeometry(r*.78,r,28),new T.MeshBasicMaterial({color:0xff9c8c,transparent:true,opacity:.55,side:T.DoubleSide,depthWrite:false,toneMapped:false}));
    pad.rotation.x=-Math.PI/2;pad.position.y=.134;
    root.add(pad);
    const fill=new T.Mesh(new T.CircleGeometry(r*.78,24),new T.MeshBasicMaterial({color:0xff7e6e,transparent:true,opacity:.14,depthWrite:false,toneMapped:false}));
    fill.rotation.x=-Math.PI/2;fill.position.y=.131;
    root.add(fill);
    const pillar=new T.Mesh(new T.CylinderGeometry(.16,.24,.88,12),new T.MeshBasicMaterial({color:0xffb8a8,transparent:true,opacity:.26,depthWrite:false,toneMapped:false}));
    pillar.position.y=.56;
    root.add(pillar);
    const name=(PLANTS[item.unit]?.name??b.source?.types?.[item.unit]?.name??item.unit)+' '+'★'.repeat(item.star);
    const map=labelTexture('上轮 '+name,'#ffd1c6',24);
    const tag=new T.Sprite(new T.SpriteMaterial({map,transparent:true,opacity:.82,depthWrite:false,toneMapped:false}));
    tag.userData.ownedMap=true;
    tag.position.y=1.22;tag.scale.set(1.55,.32,1);
    root.add(tag);
    this.ghostGroup.add(root);
    entry={root,pad};
    this.ghostEntries.set(key,entry);
   }
   entry.root.position.set(item.x,0,item.z??laneToZ(item.lane));
  }
  for(const [key,entry] of this.ghostEntries){
   if(keep.has(key))continue;
   this.ghostGroup.remove(entry.root);
   entry.root.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material?.map&&o.userData?.ownedMap)o.material.map.dispose();o.material?.dispose();});
   this.ghostEntries.delete(key);
  }
 }
 setQuality(q,reduced){this.quality=q;this.reduced=reduced||q==='still';this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,q==='full'?1.5:1));this.effects.setQuality(q,this.reduced);this.updateBloomStyle();this.resize();}
 get effectScale(){return this.arena===SOLO_ARENA?(this.quality==='full'?.72:.55):1;}
 get flashScale(){return this.effectScale*(this.reduceFlashes?.40:1);}
 updateBloomStyle(){
  const resolution=this.arena===SOLO_ARENA?(this.quality==='full'?.28:.22):.33;
  this.bloom.setStyle({strength:this.effectScale*(this.reduceFlashes?.24:.78),resolution});
 }
 setVisualComfort({reduceFlashes,reduceShake}){
  this.reduceFlashes=reduceFlashes;this.reduceShake=reduceShake;
  this.updateBloomStyle();
 }
 clear(keepAtlases){this.resultBoard=null;this.soloIntermission=null;this.formationVeil.visible=false;if(this.fortress3d)this.fortress3d.root.visible=false;this.effects.quiet(false);this.merges.clear();this.unitDrag.clear();this.hoverCell(null);this.setRangePreview(null);this.clearGhosts();this.arenaSurface.divide.visible=false;this.fortress.clear();this.spikes.clear();this.pumpkins.clear();this.kernel.clear();this.cabbage.clear();this.plantOffense.clear();this.specialPlant.clear();this.economyPlant.clear();this.supportVfx.clear();this.melons.clear();this.garlic.clear();this.cob.clear();this.gloom.clear();this.chomper.clear();this.starfruit.clear();this.seaShroom.clear();this.plantSkillVfx.clear();this.threepeater.clear();this.frost.clear();this.vine.clear();this.doom.clear();this.assassin.clear();this.potato.clear();this.repeater.clear();this.gatling.clear();this.dancer.clear();this.dolphin.clear();this.king.clear();this.snorkel.clear();this.jack.clear();this.flag.clear();this.cone.clear();this.bucket.clear();this.ducky.clear();this.armoredDucky.clear();this.actors.clear();this.effects.clear();this.damageNumbers.clear();this.skills.clear();this.toxic.clear();this.bioBloom.clear();this.zombieSkills.clear();this.zombieMelee.clear();this.mire.clear();this.newspaper.clear();this.pole.clear();this.red.clear();this.imp.clear();this.zomboni.clear();this.bobsled.clear();this.digger.clear();this.yeti.clear();this.finalRoster.clear();this.balloon.clear();this.pogo.clear();this.bungee.clear();this.statusTerrain.clear();this.pixel.clear();this.actors.trimCatalog(keepAtlases,true);this.selectRing.visible=false;}
 renderFinished(b){
  if(!this.resultBoard){
   const units=b.units.filter(u=>u.hp>0).map(({id,team,kind,type,nativeAbility,star,lane,col,x,hp,maxHp,shield,direction,interval,range})=>
    ({id,team,kind,type,nativeAbility,abilityId:nativeAbility,star,lane,col,x,hp,maxHp,shield,direction,interval,range,
     mode:'idle',statuses:[],rebirthLeft:0,slowUntil:0,frozenUntil:0}));
   this.clear(new Set(units.map(u=>u.kind??u.type)));
   this.camera.position.copy(this.baseCamera);this.camera.lookAt(this.cameraTarget);
   this.camera.zoom=1;this.camera.updateProjectionMatrix();
   this.damageNumbers.layer.style.visibility='';
   this.resultBoard={time:b.time,duel:true,cardClash:b.cardClash,fortress:b.fortress,autoChess:b.autoChess,soloArena:b.soloArena,units,plants:units.filter(u=>u.kind),zombies:units.filter(u=>u.type),
    projectiles:[],statuses:{fieldKinds:()=>[]}};
  }
  this.syncFortress3D(this.resultBoard);
  this.actors.sync(this.resultBoard,0,this.visualTime,true);
  const restoreActors=this.actors.poseBeforeRender();
  try{
   this.renderer.render(this.scene,this.camera);
  }finally{
   restoreActors();
  }
 }
 renderSoloIntermission(b,events,dt,selected,interactionDt){
  const prep=b.phase==='prep';
  const allies=b.units.filter(u=>u.team===b.playerTeam&&u.hp>0);
  if(this.soloIntermission!==b.phase||this.soloIntermissionRound!==b.round||events.some(e=>e.type==='roundPrepStart')){
   this.clear(new Set(allies.map(u=>u.kind??u.type)));
   this.soloIntermission=b.phase;
   this.soloIntermissionRound=b.round;
   this.camera.position.copy(this.baseCamera);
   this.camera.lookAt(this.cameraTarget);
   this.camera.zoom=1;
   this.camera.updateProjectionMatrix();
   this.damageNumbers.layer.style.visibility='';
  }
  this.formationVeil.visible=prep;
  this.motes.visible=false;
  this.selectRing.visible=false;
  if(!prep){this.actors.syncAtlasGhosts();this.renderer.render(this.scene,this.camera);return;}

  const enemy=b.playerTeam==='plants'?'zombies':'plants';
  const {x,z}=soloFormationCenter(enemy,b.playerTeam);
  this.visualTime+=dt;
  this.formationVeil.position.set(x,ARENA_FLOOR+.76,z);
  this.formationVeil.quaternion.copy(this.camera.quaternion);
  this.formationVeil.material.uniforms.time.value=this.reduced?0:this.visualTime;
  const allyIds=new Set(allies.map(u=>u.id));
  const latestPrep=events.findLastIndex(e=>e.type==='roundPrepStart');
  const placementEvents=events.slice(latestPrep+1).filter(e=>
   (e.type==='plant'||e.type==='merge'||e.type==='enchant'||e.type==='ascendFiveStar')&&allyIds.has(e.id));
  for(const event of placementEvents){this.merges.capture(event);this.actors.event(event);}
  this.merges.update(interactionDt);
  this.actors.sync(b,dt,this.visualTime,this.reduced);
  for(const event of placementEvents)this.effects.event(event,b);
  this.effects.update(interactionDt,b,placementEvents);
  const chosen=allies.find(u=>u.id===selected);
  if(chosen){
   this.selectRing.visible=true;
   this.selectRing.position.set(chosen.x,.14,laneZ(chosen.lane));
  }
  const restoreDrag=this.unitDrag.pose(b,this.actors,interactionDt,this.reduced);
  let restoreMerge,restoreActors;
  try{
   this.bobsled.update({phase:'prep',time:b.time,units:allies},[]);
   restoreMerge=this.merges.pose();
   restoreActors=this.actors.poseBeforeRender();
   this.animateTargetPreview(this.visualTime);
   this.renderer.render(this.scene,this.camera);
  }finally{
   restoreActors?.();
   restoreMerge?.();
   restoreDrag?.();
  }
 }
 update(b,events,dt,selected,interactionDt=dt){this.setPerspective(b.playerTeam);const hasFortress=Boolean(b.cardClash&&b.fortress&&!b.training);this.factionMarkers.visible=!b.fullBoard&&!hasFortress;
  const basicPreview=b.training&&b.lab?.action==='basic';
  const freeArena=Boolean((b.cardClash||b.autoChess)&&!b.training||basicPreview);
  this.useArena(basicPreview||freeArena&&Boolean(b.soloArena),hasFortress);
  this.arenaSurface.root.visible=freeArena;
  this.foundation.visible=this.turf.visible=!freeArena;
  if(basicPreview)this.factionMarkers.visible=false;
  if(!b.cardClash&&b.phase!=='prep')this.setRangePreview(null);
  if(b.soloArena&&(b.phase==='prep'||b.phase==='settlement')){
   this.renderSoloIntermission(b,events,dt,selected,interactionDt);
   return;
  }
  this.formationVeil.visible=false;
  this.soloIntermission=null;
  if(b.phase==='finished'){this.renderFinished(b);return;}
  if(this.resultBoard)this.clear();
  if(events.some(e=>e.type==='roundPrepStart'))this.clear(new Set((b.units??[]).map(u=>u.kind??u.type)));
  const visualDt=dt*(this.reduced?1:this.king.slowMotion(b));this.visualTime+=visualDt;
  for(const event of events)this.merges.capture(event);
  this.merges.update(interactionDt);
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
  const cabbageHold=b.units.some(u=>{
   const c=u.skill,s=CABBAGE_STARS[4];
   return c?.kind===CABBAGE&&c.star===5&&b.time-c.start>=s.hold-1e-8&&b.time-c.start<s.fall-1e-8;
  });
  const offenseHold=b.units.some(u=>u.skill?.offense&&offenseOnHold(u.skill,b.time-u.skill.start));
  const specialPause=b.units.some(u=>u.skill?.specialPlant&&specialHold(u.skill,b.time-u.skill.start));
  const economyHold=b.units.some(u=>u.skill?.economyPlant&&economyOnHold(u.skill,b.time-u.skill.start));
  const supportHold=b.units.some(u=>{
   const c=u.skill,s=SUPPORT_SPECS[c?.kind]?.[4];
   return s&&c.star===5&&b.time-c.start>=s.hold-1e-8&&b.time-c.start<s.release-1e-8;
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
  const balloonSky=this.balloon.cinematic(b),pogoSky=this.pogo.cinematic(b),bungeeSky=this.bungee.cinematic(b);
  const arenaSky=bungeeSky??pogoSky??balloonSky,skyQuiet=balloonSky?.quiet||pogoSky?.quiet||bungeeSky?.quiet;
  const sledHold=this.bobsled.quiet(b),mineStage=this.digger.director(b);
  const spikeSilence=this.spikes.quiet(b),pumpkinSilence=this.pumpkins.quiet(b);
  const polar=yetiCinematic(b,this.reduced);
  const rosterCinematic=finalRosterCinematic(b,this.reduced);
  const muted=polar?.quiet||mineStage?.hold||skyQuiet||pumpkinSilence||spikeSilence||sledHold||bioHold||this.jack.suppressSound(b)||this.flag.quiet(b)||seaHold||starHold||chompHold||gloomHold||fortressHold||melonHold||cabbageHold||supportHold||steelHold;
  const coneHold=this.cone.quiet(b);
  const bucketHold=this.bucket.quiet(b);
  const duckHold=this.ducky.quiet(b)||this.armoredDucky.quiet(b);
  const shadows=WOODLAND_STARS[4],assassinHold=b.units.some(u=>u.skill?.kind==='woodland-mushroom'&&u.skill.star===5&&b.time-u.skill.start>=shadows.hold&&b.time-u.skill.start<shadows.release);
  const doomSpec=DOOM_STARS[3],doomHold=(b.doomCasts??[]).some(c=>c.star===4&&b.time-c.start>=doomSpec.hold&&b.time-c.start<doomSpec.consume);
  const cobHold=b.units.some(u=>u.skill?.kind===COB&&u.skill.star===5&&b.time-u.skill.start>=5.5&&b.time-u.skill.start<5.8);
  const garlicHold=b.garlicCasts?.some(c=>c.star===5&&b.garlicTime-c.start>=GARLIC_STARS[4].hold&&b.garlicTime-c.start<GARLIC_STARS[4].release);
  this.effects.quiet(Boolean(garlicHold||cobHold||muted||earthSilence>0||coneHold||bucketHold||duckHold||doomHold||assassinHold||this.merges.quiet),skyQuiet||steelHold||coneHold||bucketHold||duckHold||bioHold?0:Math.min(garlicHold?.035:cobHold?.06:(spikeSilence||pumpkinSilence)?.01:muted?.035:doomHold||assassinHold?.12:this.merges.quiet?.28:1,1-earthSilence),offenseHold||economyHold||specialPause);
  for(const event of events){this.cone.event(event,softJack);this.bucket.event(event);this.ducky.event(event);this.armoredDucky.event(event);}
  for(const e of events){this.yeti.capture(e);this.digger.capture(e);this.bungee.capture(e);this.kernel.event(e);this.cabbage.event(e);this.plantOffense.event(e);this.economyPlant.event(e);this.specialPlant.event(e);this.supportVfx.event(e);this.pumpkins.capture(e);this.pumpkins.event(e);this.spikes.capture(e);this.spikes.event(e);this.frost.captureShatter(e);this.doom.captureShatter(e,b);this.assassin.capture(e);this.red.capture(e);this.imp.capture(e);this.seaShroom.capture(e,this.visualTime);this.starfruit.capture(e,this.visualTime);this.chomper.capture(e,this.visualTime);this.gloom.capture(e,this.reduced);this.fortress.capture(e,this.reduced);this.melons.capture(e);this.garlic.capture(e);this.cob.capture(e);this.flag.capture(e,softJack);this.actors.event(e);this.zombieMelee.event(e,this.reduced);this.bioBloom.event(e);}this.actors.sync(b,visualDt,this.visualTime,this.reduced);for(const e of events){this.effects.event(e,b);this.toxic.event(e);this.vine.event(e);this.doom.event(e);this.assassin.event(e);this.potato.event(e);this.repeater.event(e);this.dancer.event(e,this.reduced);this.dolphin.event(e,this.reduced);this.king.event(e,this.reduced);}this.effects.update(visualDt,b,events);this.potato.update(b,dt);this.repeater.update(b);this.gatling.update(b,this.reduced);this.dancer.update(b,this.reduced);this.dolphin.update(b,this.reduced);this.king.update(b,this.reduced);this.skills.update(b,this.visualTime,this.reduced);this.frost.update(b);this.vine.update(b);this.toxic.update(b,dt,this.visualTime);this.bioBloom.update(b);this.zombieSkills.update(b);this.zombieMelee.update(b,this.reduced);const angle=this.reduced?0:Math.sin(this.visualTime*.8)*.03;this.motes.rotation.y=angle;this.motes.visible=this.quality==='full'&&!this.reduced;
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
  this.garlic.update(b,events);
  this.spikes.update(b);
  this.pumpkins.update(b);
  this.kernel.update(b);
  this.cabbage.update(b);
  this.plantOffense.update(b);
  this.specialPlant.update(b);
  this.economyPlant.update(b);
  this.supportVfx.update(b);
  this.finalRoster.update(b,events);
  if(this.effects.sound)this.effects.rosterAudio?.update(b,events,this.mirrored,this.reduced?'still':this.quality,dt===0);
  this.cob.update(b,events);
  this.syncOpponentGhosts(b);
  this.syncFortress3D(b,events);
  this.animateTargetPreview(this.visualTime);
  const chosen=(b.units||b.plants).find(p=>p.id===selected&&!p.jackRetreat&&!p.mireCast&&!p.mireSink&&!p.redAscend&&!p.impAction?.ground&&(!b.autoChess||b.phase!=='prep'||p.team===b.playerTeam));
  this.selectRing.visible=Boolean(chosen);
  if(chosen){
   this.selectRing.position.set(chosen.x,.14,laneZ(chosen.lane));
   this.selectRing.rotation.z=this.visualTime;
  }
  this.camera.position.copy(this.baseCamera);
  const jackScreen=this.jack.screen??this.flag.screen??this.cone.screen??this.bucket.screen??this.ducky.screen??this.armoredDucky.screen;
  const orbitAge=this.cob.cinematic?.age??0;
  const aboard=orbitAge>1.8?T.MathUtils.smoothstep(orbitAge,1.8,3.7)*(1-T.MathUtils.smoothstep(orbitAge,7,8)):0;
  const pumpkinNight=this.pumpkins.dim(b),spikeDim=this.spikes.dim(b),lanternNight=this.supportVfx.night(b),watchNight=this.plantOffense.dim(b),dawnNight=this.economyPlant.dim(b);
  const dim=Math.max(spikeDim,pumpkinNight,mineStage?.dim??0,polar?.dim??0,lanternNight,watchNight,dawnNight,this.specialPlant.dim(),rosterCinematic.dim);
  const zoom=(1-(mineStage?.zoom??0)-(arenaSky?.zoom??0)-(polar?.zoom??0)-rosterCinematic.zoom+(softJack?0:(jackScreen?.pulse??0)*.053)-aboard*.18)*(1-Math.max(spikeDim,pumpkinNight)*.31);
  if(this.camera.zoom!==zoom){this.camera.zoom=zoom;this.camera.updateProjectionMatrix();}
  if(!this.reduced&&!jackScreen?.hold&&!polar?.quiet&&!pogoSky?.quiet){const shake=Math.max(this.effects.shake,this.merges.shake)+(softJack?0:(jackScreen?.pulse??0)*.105);const amount=(b.soloArena?Math.min(.07,shake):shake)*(this.reduceShake?.18:1);this.camera.position.x+=Math.sin(this.visualTime*91)*amount;this.camera.position.y+=Math.cos(this.visualTime*113)*amount*.5;}
  this.camera.position.y-=polar?.lower??0;
  const cameraLift=(polar?.rise??0)+aboard*.99+(arenaSky?.lookUp??0)+pumpkinNight*.85-(mineStage?.sink??0)*.27;
  this.camera.lookAt(this.cameraTarget.x,this.cameraTarget.y+cameraLift,this.cameraTarget.z);this.doom.update(b);this.assassin.update(b);
  const restorePose=this.unitDrag.pose(b,this.actors,interactionDt,this.reduced);
  const lightLevels=dim?this.stageLights.map(light=>light.intensity):null;
  const background=this.scene.background;
  if(dim&&background?.isColor)this.scene.background=background.clone().lerp(new T.Color(0x22112d),pumpkinNight).lerp(new T.Color(0x101428),(polar?.dim??0)*1.4)
   .lerp(new T.Color(0x132442),lanternNight).lerp(new T.Color(0x1a1031),watchNight).multiplyScalar(1-dim*.68);
  if(dim)this.stageLights.forEach(light=>{light.intensity*=1-dim;});
  let restoreMerge,restoreActors;
  try{
   this.bobsled.update(b,events);
   this.digger.update(b,events,mineStage);this.yeti.update(b,events);
   this.balloon.update(b,events);
   this.pogo.update(b,events);
   this.bungee.update(b,events);
   restoreMerge=this.merges.pose();
   restoreActors=this.actors.poseBeforeRender();
   this.merges.captureRefraction(this.renderer,this.scene,this.camera);
   this.snorkel.capture(this.renderer,this.scene,this.camera,this.reduced);
   if(!this.jack.render(this.renderer,this.scene,this.camera,softJack,jackScreen)&&
    !this.bioBloom.screen.render(this.renderer,this.scene,this.camera,this.bioBloom.age,this.reduced)&&
    !this.zombieMelee.screen.render(this.renderer,this.scene,this.camera,this.zombieMelee.age,this.reduced,this.zombieMelee.shellScreen,this.flashScale)&&
    !this.assassin.render(this.renderer,this.scene,this.camera)&&
    !this.doom.cataclysm.render(this.renderer,this.scene,this.camera)&&
    !this.cob.render(this.renderer,this.scene,this.camera)&&
    !this.garlic.render(this.renderer,this.scene,this.camera))
    this.renderer.render(this.scene,this.camera);
   if(!this.reduced&&!(jackScreen?.gray>.5)&&(this.merges.glowing||this.dancer.entries.size||this.dancer.bursts.length||this.gatling.fields.size||this.dolphin.lit||this.king.lit||this.snorkel.lit||this.jack.lit||this.flag.lit||this.cone.lit||this.bucket.lit||this.ducky.lit||this.armoredDucky.lit||this.threepeater.glowing||this.plantSkillVfx.glowing||this.seaShroom.glowing||this.starfruit.glowing||this.chomper.glowing||this.gloom.glowing||this.fortress.glowing||this.melons.glowing||this.garlic.glowing||this.cob.glowing||this.zombieMelee.glowing||this.bioBloom.glowing||this.doom.cataclysm.glowing||this.assassin.glowing||this.digger.glowing||this.yeti.glowing||this.finalRoster.glowing||this.bobsled.glowing||this.balloon.glowing||this.pogo.glowing||this.bungee.glowing||this.spikes.glowing||this.pumpkins.glowing||this.kernel.glowing||this.cabbage.glowing||this.supportVfx.glowing||this.plantOffense.glowing||this.specialPlant.glowing||this.economyPlant.glowing))this.bloom.render(this.renderer,this.scene,this.camera);
  }finally{
   this.scene.background=background;
   if(lightLevels)this.stageLights.forEach((light,i)=>{light.intensity=lightLevels[i];});
   restoreActors?.();restoreMerge?.();this.yeti.restore();this.digger.restore();this.bungee.restore();this.pogo.restore();this.balloon.restore();restorePose?.();this.gloom.restoreTargetLayers();this.fortress.restoreTargetLayers();
  }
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
  this.damageNumbers.layer.style.visibility=rosterCinematic.clearNumbers||jackScreen?.hold||mineStage?.hold||seaHold||starHold||chompHold||gloomHold||fortressHold||melonHold||cabbageHold||supportHold||offenseHold||economyHold||specialPause||spikeSilence||pumpkinSilence||steelHold||earthSilence>.995||bioHold||doomHold||assassinHold?'hidden':'';
  this.damageNumbers.update(obscured?0:dt,this.reduced,this.plantSkillVfx.puffSilhouettes);
  if(!this.offscreenProgramsQueued&&this.actors.entries.size){
   this.offscreenProgramsQueued=true;
   this.offscreenWarmup=requestAnimationFrame(()=>{
    if(!this.renderer.getContext().isContextLost())prepareOffscreenPrograms(this.renderer,this.scene,this.camera,this.bloom.target);
   });
  }
 }
 dispose(){cancelAnimationFrame(this.offscreenWarmup);this.resizeObserver.disconnect();this.clear();disposeStageScenes(this);disposeStageFragments(this);this.merges.dispose();this.fortress.dispose();this.spikes.dispose();this.pumpkins.dispose();this.kernel.dispose();this.cabbage.dispose();this.plantOffense.dispose();this.specialPlant.dispose();this.economyPlant.dispose();this.supportVfx.dispose();this.melons.dispose();this.garlic.dispose();this.cob.dispose();this.gloom.dispose();this.chomper.dispose();this.starfruit.dispose();this.seaShroom.dispose();this.plantSkillVfx.dispose();this.threepeater.dispose();this.damageNumbers.dispose();this.frost.dispose();this.vine.dispose();this.doom.dispose();this.assassin.dispose();this.potato.dispose();this.gatling.dispose();this.dancer.dispose();this.dolphin.dispose();this.king.dispose();this.snorkel.dispose();this.jack.dispose();this.flag.dispose();this.cone.dispose();this.bucket.dispose();this.ducky.dispose();this.armoredDucky.dispose();this.bloom.dispose();this.zombieSkills.dispose();this.zombieMelee.dispose();this.newspaper.dispose();this.pole.dispose();this.red.dispose();this.imp.dispose();this.zomboni.dispose();this.bobsled.dispose();this.digger.dispose();this.yeti.dispose();this.finalRoster.dispose();this.balloon.dispose();this.bungee.dispose();this.pogo.dispose();this.statusTerrain.dispose();this.pixel.dispose();const gs=new Set(),ms=new Set();this.scene.traverse(o=>{if(o.geometry&&!isSharedGeometry(o)&&!o.geometry.userData?.shared3D)gs.add(o.geometry);const mats=Array.isArray(o.material)?o.material:o.material?[o.material]:[];for(const m of mats)if(!m.userData?.shared3D)ms.add(m);});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());this.glow.dispose();this.actors.dispose();this.effects.dispose();this.toxic.dispose();this.bioBloom.dispose();this.renderer.dispose();this.renderer.domElement.remove();}
}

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
import {FinalRosterVFX,finalRosterCinematic} from './final-roster-vfx.js';
import {RULES,PLANTS,cellX,laneZ,seededRandom} from './config.js';
import {BOARD_MID_X,autoAttackRange,laneToZ,unitBodyRadius} from './autochess.js';
import {glowTexture,makeGlow,mesh,ring,labelTexture} from './visuals.js';
import {Actors} from './actors.js';
import {Effects} from './effects.js';
import {DamageNumbers} from './damage-numbers.js';
import {UnitDrag} from './unit-drag.js';
import {MergeVFX} from './merge-vfx.js';
export class GardenRenderer{
 constructor(host){
  this.host=host;this.scene=new T.Scene();this.scene.background=new T.Color(0x102922);this.scene.fog=new T.FogExp2(0x112c25,.022);this.camera=new T.OrthographicCamera(-9,9,3.5,-3.5,.1,90);this.camera.position.set(0,20,30);this.camera.lookAt(0,0,0);this.baseCamera=this.camera.position.clone();
  this.renderer=new T.WebGLRenderer({antialias:true,powerPreference:'low-power'});this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));this.renderer.outputColorSpace=T.SRGBColorSpace;this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.12;this.renderer.domElement.setAttribute('aria-label','异变花园九路战斗场景');host.append(this.renderer.domElement);
  this.scene.add(new T.HemisphereLight(0xd8ffe0,0x122b23,2.5));const key=new T.DirectionalLight(0xffe9b4,3);key.position.set(-6,10,5);this.scene.add(key);const fill=new T.DirectionalLight(0x77c5d6,1.4);fill.position.set(5,3,-6);this.scene.add(fill);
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
  // Auto-chess Prep Midline barrier (visible ONLY during prep, opens up on combat!)
  this.prepMidline=new T.Group();
  const midBar=new T.Mesh(new T.BoxGeometry(.09,.04,10.75),new T.MeshBasicMaterial({color:0xf3dc88,transparent:true,opacity:.72,depthWrite:false,toneMapped:false}));
  midBar.position.set(BOARD_MID_X,.135,0);
  this.prepMidline.add(midBar);
  this.enemyHalfShade=new T.Mesh(new T.PlaneGeometry(5.15,10.7),new T.MeshBasicMaterial({color:0x0b1620,transparent:true,opacity:.26,depthWrite:false}));
  this.enemyHalfShade.rotation.x=-Math.PI/2;
  this.enemyHalfShade.position.set(BOARD_MID_X+2.62,.115,0);
  this.prepMidline.add(this.enemyHalfShade);
  this.prepMidline.visible=false;
  board.add(this.prepMidline);

  // Drag-time & selection Footprint + Straight-Line Attack Range preview rings
  this.rangePreviewGroup=new T.Group();
  this.footprintFill=new T.Mesh(new T.CircleGeometry(1,36),new T.MeshBasicMaterial({color:0xc8ff75,transparent:true,opacity:.24,depthWrite:false,toneMapped:false}));
  this.footprintFill.rotation.x=-Math.PI/2;this.footprintFill.position.y=.132;
  this.footprintRim=new T.Mesh(new T.RingGeometry(.90,1.0,40),new T.MeshBasicMaterial({color:0xd8ff8a,transparent:true,opacity:.88,side:T.DoubleSide,depthWrite:false,toneMapped:false}));
  this.footprintRim.rotation.x=-Math.PI/2;this.footprintRim.position.y=.136;
  this.attackRangeFill=new T.Mesh(new T.CircleGeometry(1,56),new T.MeshBasicMaterial({color:0x8ff5d4,transparent:true,opacity:.075,depthWrite:false,toneMapped:false}));
  this.attackRangeFill.rotation.x=-Math.PI/2;this.attackRangeFill.position.y=.126;
  this.attackRangeRim=new T.Mesh(new T.RingGeometry(.982,1.0,64),new T.MeshBasicMaterial({color:0x9ff8d6,transparent:true,opacity:.68,side:T.DoubleSide,depthWrite:false,toneMapped:false}));
  this.attackRangeRim.rotation.x=-Math.PI/2;this.attackRangeRim.position.y=.130;
  this.rangePreviewGroup.add(this.attackRangeFill,this.attackRangeRim,this.footprintFill,this.footprintRim);
  this.rangePreviewGroup.visible=false;
  board.add(this.rangePreviewGroup);

  // Previous-round Opponent Ghost Silhouettes (shown during Prep so players can counter-position!)
  this.ghostGroup=new T.Group();
  board.add(this.ghostGroup);
  this.ghostEntries=new Map();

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
 pickCob(clientX,clientY){const p=this.boardPoint(clientX,clientY);return p?cobCell(p.x,p.z):null;}
 pickCobUnit(units,clientX,clientY){
  return this.pickUnit(units,clientX,clientY,hit=>{
   const at=hit.object.worldToLocal(hit.point.clone());
   return at.x>-.34&&at.x<.33&&at.y>.20&&at.y<.85;
  });
 }
 pickUnit(units,clientX,clientY,accept){
  const ray=this.pointerRay(clientX,clientY);
  if(!ray)return null;
  const sprites=new Map();
  for(const unit of units){
   if(unit.jackRetreat)continue;
   const actor=this.actors.entries.get(unit.id);
   const sled=this.bobsled.collider(unit.id);
   if(sled)sprites.set(sled,unit);
   else if(actor?.root.visible&&actor.sprite.visible&&actor.sprite.material.opacity>.25)sprites.set(actor.sprite,unit);
  }
  const hit=ray.intersectObjects([...sprites.keys()],false).find(hit=>!accept||accept(hit));
  return hit?sprites.get(hit.object):null;
 }
 hoverCell(cell,color=0xd5f784){this.hover.visible=!!cell;if(cell){this.hover.position.set(cellX(cell.col),.12,laneZ(cell.lane));this.hover.material.color.setHex(color);this.hover.material.emissive.setHex(color);}}
 setRangePreview(spec){
  if(!spec){this.rangePreviewGroup.visible=false;this.activeRangePreview=null;return;}
  this.activeRangePreview=spec;
  const {x,z,bodyRadius=.52,rangeRadius=5,ok=true,merge=false}=spec;
  const footColor=merge?0xffdf72:ok?0xc8ff75:0xff7b66;
  const rangeColor=merge?0xffe89e:ok?0x8cf4cf:0xff8070;
  this.rangePreviewGroup.visible=true;
  this.rangePreviewGroup.position.set(x,0,z);
  this.footprintFill.scale.setScalar(bodyRadius);
  this.footprintRim.scale.setScalar(bodyRadius);
  this.footprintFill.material.color.setHex(footColor);
  this.footprintRim.material.color.setHex(footColor);
  this.attackRangeFill.scale.setScalar(Math.max(bodyRadius,rangeRadius));
  this.attackRangeRim.scale.setScalar(Math.max(bodyRadius,rangeRadius));
  this.attackRangeFill.material.color.setHex(rangeColor);
  this.attackRangeRim.material.color.setHex(rangeColor);
 }
 clearGhosts(){
  for(const g of this.ghostEntries.values()){
   this.ghostGroup.remove(g.root);
   g.root.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material?.map&&o.userData?.ownedMap)o.material.map.dispose();o.material?.dispose();});
  }
  this.ghostEntries.clear();
 }
 syncOpponentGhosts(b){
  const show=Boolean(b.autoChess&&b.phase==='prep'&&b.playerTeam);
  const enemyTeam=b.playerTeam==='plants'?'zombies':'plants';
  const ghosts=show?(b.opponentGhosts?.length?b.opponentGhosts:(b.lastRoundFormation?.[enemyTeam]??[])):[];
  this.prepMidline.visible=show;
  if(show){
   this.enemyHalfShade.position.x=b.playerTeam==='plants'?BOARD_MID_X+2.62:BOARD_MID_X-2.62;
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
 setQuality(q,reduced){this.quality=q;this.reduced=reduced||q==='still';this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,q==='full'?1.5:1));this.effects.setQuality(q,this.reduced);this.resize();}
 get flashScale(){return this.reduceFlashes?.40:1;}
 setVisualComfort({reduceFlashes,reduceShake}){
  this.reduceFlashes=reduceFlashes;this.reduceShake=reduceShake;
  this.bloom.setReducedFlashes(reduceFlashes);
 }
 clear(keepAtlases){this.resultBoard=null;this.effects.quiet(false);this.merges.clear();this.unitDrag.clear();this.hoverCell(null);this.setRangePreview(null);this.clearGhosts();this.prepMidline.visible=false;this.fortress.clear();this.spikes.clear();this.pumpkins.clear();this.kernel.clear();this.cabbage.clear();this.plantOffense.clear();this.specialPlant.clear();this.economyPlant.clear();this.supportVfx.clear();this.melons.clear();this.garlic.clear();this.cob.clear();this.gloom.clear();this.chomper.clear();this.starfruit.clear();this.seaShroom.clear();this.plantSkillVfx.clear();this.threepeater.clear();this.frost.clear();this.vine.clear();this.doom.clear();this.assassin.clear();this.potato.clear();this.repeater.clear();this.gatling.clear();this.dancer.clear();this.dolphin.clear();this.king.clear();this.snorkel.clear();this.jack.clear();this.flag.clear();this.cone.clear();this.bucket.clear();this.ducky.clear();this.armoredDucky.clear();this.actors.clear();this.effects.clear();this.damageNumbers.clear();this.skills.clear();this.toxic.clear();this.bioBloom.clear();this.zombieSkills.clear();this.zombieMelee.clear();this.mire.clear();this.newspaper.clear();this.pole.clear();this.red.clear();this.imp.clear();this.zomboni.clear();this.bobsled.clear();this.digger.clear();this.yeti.clear();this.finalRoster.clear();this.balloon.clear();this.pogo.clear();this.bungee.clear();this.statusTerrain.clear();this.pixel.clear();this.actors.trimCatalog(keepAtlases,true);this.selectRing.visible=false;}
 renderFinished(b){
  if(!this.resultBoard){
   const units=b.units.filter(u=>u.hp>0).map(({id,team,kind,type,nativeAbility,star,lane,col,x,hp,maxHp,shield,direction,interval,range})=>
    ({id,team,kind,type,nativeAbility,abilityId:nativeAbility,star,lane,col,x,hp,maxHp,shield,direction,interval,range,
     mode:'idle',statuses:[],rebirthLeft:0,slowUntil:0,frozenUntil:0}));
   this.clear(new Set(units.map(u=>u.kind??u.type)));
   this.camera.position.copy(this.baseCamera);this.camera.lookAt(0,0,0);
   this.camera.zoom=1;this.camera.updateProjectionMatrix();
   this.damageNumbers.layer.style.visibility='';
   this.resultBoard={time:b.time,duel:true,units,plants:units.filter(u=>u.kind),zombies:units.filter(u=>u.type),
    projectiles:[],statuses:{fieldKinds:()=>[]}};
  }
  this.actors.sync(this.resultBoard,0,this.visualTime,true);
  this.renderer.render(this.scene,this.camera);
 }
 update(b,events,dt,selected,interactionDt=dt){this.setPerspective(b.playerTeam);this.factionMarkers.visible=!b.fullBoard;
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
  const chosen=(b.units||b.plants).find(p=>p.id===selected&&!p.jackRetreat&&!p.mireCast&&!p.mireSink&&!p.redAscend&&!p.impAction?.ground&&(!b.autoChess||b.phase!=='prep'||p.team===b.playerTeam));this.selectRing.visible=!!chosen;if(chosen){this.selectRing.position.set(chosen.x,.14,laneZ(chosen.lane));this.selectRing.rotation.z=this.visualTime;if(b.autoChess&&!this.activeRangePreview){this.rangePreviewGroup.visible=true;this.rangePreviewGroup.position.set(chosen.x,0,laneZ(chosen.lane));const r=unitBodyRadius(chosen),rng=autoAttackRange(chosen);this.footprintFill.scale.setScalar(r);this.footprintRim.scale.setScalar(r);this.footprintFill.material.color.setHex(0xffe79a);this.footprintRim.material.color.setHex(0xffe79a);this.attackRangeFill.scale.setScalar(Math.max(r,rng));this.attackRangeRim.scale.setScalar(Math.max(r,rng));this.attackRangeFill.material.color.setHex(0x9ff5d4);this.attackRangeRim.material.color.setHex(0x9ff5d4);}}else if(!this.activeRangePreview){this.rangePreviewGroup.visible=false;}
  this.camera.position.copy(this.baseCamera);
  const jackScreen=this.jack.screen??this.flag.screen??this.cone.screen??this.bucket.screen??this.ducky.screen??this.armoredDucky.screen;
  const orbitAge=this.cob.cinematic?.age??0;
  const aboard=orbitAge>1.8?T.MathUtils.smoothstep(orbitAge,1.8,3.7)*(1-T.MathUtils.smoothstep(orbitAge,7,8)):0;
  const pumpkinNight=this.pumpkins.dim(b),spikeDim=this.spikes.dim(b),lanternNight=this.supportVfx.night(b),watchNight=this.plantOffense.dim(b),dawnNight=this.economyPlant.dim(b);
  const dim=Math.max(spikeDim,pumpkinNight,mineStage?.dim??0,polar?.dim??0,lanternNight,watchNight,dawnNight,this.specialPlant.dim(),rosterCinematic.dim);
  const zoom=(1-(mineStage?.zoom??0)-(arenaSky?.zoom??0)-(polar?.zoom??0)-rosterCinematic.zoom+(softJack?0:(jackScreen?.pulse??0)*.053)-aboard*.18)*(1-Math.max(spikeDim,pumpkinNight)*.31);
  if(this.camera.zoom!==zoom){this.camera.zoom=zoom;this.camera.updateProjectionMatrix();}
  if(!this.reduced&&!jackScreen?.hold&&!polar?.quiet&&!pogoSky?.quiet){const amount=(Math.max(this.effects.shake,this.merges.shake)+(softJack?0:(jackScreen?.pulse??0)*.105))*(this.reduceShake?.18:1);this.camera.position.x+=Math.sin(this.visualTime*91)*amount;this.camera.position.y+=Math.cos(this.visualTime*113)*amount*.5;}
  this.camera.position.y-=polar?.lower??0;
  this.camera.lookAt(0,(polar?.rise??0)+aboard*.99+(arenaSky?.lookUp??0)+pumpkinNight*.85-(mineStage?.sink??0)*.27,0);this.doom.update(b);this.assassin.update(b);
  const restorePose=this.unitDrag.pose(b,this.actors,interactionDt,this.reduced);
  const lightLevels=dim?this.stageLights.map(light=>light.intensity):null;
  const background=this.scene.background;
  if(dim&&background?.isColor)this.scene.background=background.clone().lerp(new T.Color(0x22112d),pumpkinNight).lerp(new T.Color(0x101428),(polar?.dim??0)*1.4)
   .lerp(new T.Color(0x132442),lanternNight).lerp(new T.Color(0x1a1031),watchNight).multiplyScalar(1-dim*.68);
  if(dim)this.stageLights.forEach(light=>{light.intensity*=1-dim;});
  let restoreMerge;
  try{
   this.bobsled.update(b,events);
   this.digger.update(b,events,mineStage);this.yeti.update(b,events);
   this.balloon.update(b,events);
   this.pogo.update(b,events);
   this.bungee.update(b,events);
   restoreMerge=this.merges.pose();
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
   restoreMerge?.();this.yeti.restore();this.digger.restore();this.bungee.restore();this.pogo.restore();this.balloon.restore();restorePose?.();this.gloom.restoreTargetLayers();this.fortress.restoreTargetLayers();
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
 }
 dispose(){this.resizeObserver.disconnect();this.clear();this.merges.dispose();this.fortress.dispose();this.spikes.dispose();this.pumpkins.dispose();this.kernel.dispose();this.cabbage.dispose();this.plantOffense.dispose();this.specialPlant.dispose();this.economyPlant.dispose();this.supportVfx.dispose();this.melons.dispose();this.garlic.dispose();this.cob.dispose();this.gloom.dispose();this.chomper.dispose();this.starfruit.dispose();this.seaShroom.dispose();this.plantSkillVfx.dispose();this.threepeater.dispose();this.damageNumbers.dispose();this.frost.dispose();this.vine.dispose();this.doom.dispose();this.assassin.dispose();this.potato.dispose();this.gatling.dispose();this.dancer.dispose();this.dolphin.dispose();this.king.dispose();this.snorkel.dispose();this.jack.dispose();this.flag.dispose();this.cone.dispose();this.bucket.dispose();this.ducky.dispose();this.armoredDucky.dispose();this.bloom.dispose();this.zombieSkills.dispose();this.zombieMelee.dispose();this.newspaper.dispose();this.pole.dispose();this.red.dispose();this.imp.dispose();this.zomboni.dispose();this.bobsled.dispose();this.digger.dispose();this.yeti.dispose();this.finalRoster.dispose();this.balloon.dispose();this.bungee.dispose();this.pogo.dispose();this.statusTerrain.dispose();this.pixel.dispose();const gs=new Set(),ms=new Set();this.scene.traverse(o=>{if(o.geometry)gs.add(o.geometry);if(o.material)ms.add(o.material);});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());this.glow.dispose();this.actors.dispose();this.effects.dispose();this.toxic.dispose();this.bioBloom.dispose();this.renderer.dispose();this.renderer.domElement.remove();}
}

import {ToxicVFX} from './toxic-vfx.js';
import {ZombieVFX} from './zombie-vfx.js';
import {SkillVFX} from './skill-vfx.js';
import * as T from './three.js';
import {RULES,cellX,laneZ,seededRandom} from './config.js';
import {glowTexture,makeGlow,mesh,ring} from './visuals.js';
import {Actors} from './actors.js';
import {Effects} from './effects.js';
export class GardenRenderer{
 constructor(host){
  this.host=host;this.scene=new T.Scene();this.scene.background=new T.Color(0x102922);this.scene.fog=new T.FogExp2(0x112c25,.022);this.camera=new T.OrthographicCamera(-9,9,3.5,-3.5,.1,90);this.camera.position.set(0,20,30);this.camera.lookAt(0,0,0);this.baseCamera=this.camera.position.clone();
  this.renderer=new T.WebGLRenderer({antialias:true,powerPreference:'low-power'});this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));this.renderer.outputColorSpace=T.SRGBColorSpace;this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.12;this.renderer.domElement.setAttribute('aria-label','异变花园九路战斗场景');host.append(this.renderer.domElement);
  this.scene.add(new T.HemisphereLight(0xd8ffe0,0x122b23,2.5));const key=new T.DirectionalLight(0xffe9b4,3);key.position.set(-6,10,5);this.scene.add(key);const fill=new T.DirectionalLight(0x77c5d6,1.4);fill.position.set(5,3,-6);this.scene.add(fill);
  this.glow=glowTexture();this.buildBoard();this.actors=new Actors(this);this.effects=new Effects(this);this.skills=new SkillVFX(this);this.toxic=new ToxicVFX(this);this.zombieSkills=new ZombieVFX(this);this.visualTime=0;this.quality='full';this.reduced=false;this.selected=null;this.mirrored=false;
  this.pointer=new T.Vector2();this.ray=new T.Raycaster();this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(host);this.resize();
 }
 async load(){await this.actors.load();}
 buildBoard(){
  const rng=seededRandom(91),board=new T.Group();this.scene.add(board);this.board=board;
  mesh(new T.PlaneGeometry(200,200),0x102c25,this.scene,[0,-1.1,0]).rotation.x=-Math.PI/2;
  mesh(new T.BoxGeometry(14.15,.7,11.25),0x38382b,board,[0,-.48,0]);mesh(new T.BoxGeometry(14.28,.08,11.33),0xa28d52,board,[0,-.09,0]);mesh(new T.BoxGeometry(14.1,.1,11.18),0x294b2c,board,[0,-.01,0]);
  const tileGeo=new T.BoxGeometry(RULES.cell-.07,.055,RULES.laneGap-.12);this.tiles=[];
  for(let lane=0;lane<RULES.lanes;lane++)for(let col=0;col<RULES.cols;col++){
   const color=(lane+col)%2?0x47723c:0x507d40;const tile=mesh(tileGeo,color,board,[cellX(col),.055,laneZ(lane)]);this.tiles.push(tile);
   const edge=new T.LineSegments(new T.EdgesGeometry(tileGeo),new T.LineBasicMaterial({color:0x97b86a,transparent:true,opacity:.16}));tile.add(edge);
   if(col<6){const dot=new T.Mesh(new T.CircleGeometry(.026,6),new T.MeshBasicMaterial({color:0xb9cd83}));dot.rotation.x=-Math.PI/2;dot.position.set(cellX(col)+RULES.cell/2,.09,laneZ(lane));board.add(dot);}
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
  for(const z of [-1.5,1.5].map(v=>v*RULES.laneGap)){const line=mesh(new T.BoxGeometry(13,.025,.045),0xa7db8e,board,[0,.12,z]);line.material.emissive.setHex(0x345e30);}
  this.hover=mesh(new T.BoxGeometry(RULES.cell-.05,.035,RULES.laneGap-.1),0xd5f784,board,[0,.11,0]);this.hover.material.transparent=true;this.hover.material.opacity=.2;this.hover.material.emissive.set(0xa9e66b);this.hover.visible=false;
  this.selectRing=ring(0xffe7a6,.6,.027);this.selectRing.position.y=.15;board.add(this.selectRing);this.selectRing.visible=false;
  this.pickPlane=new T.Mesh(new T.PlaneGeometry(14.2,11.2),new T.MeshBasicMaterial({visible:false}));this.pickPlane.rotation.x=-Math.PI/2;this.pickPlane.position.y=.1;this.scene.add(this.pickPlane);
  const motes=[];for(let i=0;i<65;i++)motes.push(-8+rng()*16,.25+rng()*3.2,-5+rng()*10);const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(motes,3));this.motes=new T.Points(geo,new T.PointsMaterial({color:0xe2e6a1,size:.065,map:this.glow,transparent:true,opacity:.5,depthWrite:false,blending:T.AdditiveBlending}));this.scene.add(this.motes);
 }
 setPerspective(team){const mirrored=team==='zombies';if(this.mirrored!==mirrored){this.mirrored=mirrored;this.scene.scale.x=mirrored?-1:1;this.scene.updateMatrixWorld(true);}}
 resize(){const w=Math.max(1,this.host.clientWidth),h=Math.max(1,this.host.clientHeight),aspect=w/h;const height=Math.max(7.9,15/aspect);this.camera.left=-height*aspect/2;this.camera.right=height*aspect/2;this.camera.top=height/2;this.camera.bottom=-height/2;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h,false);}
 pick(clientX,clientY){const r=this.renderer.domElement.getBoundingClientRect();this.pointer.set((clientX-r.left)/r.width*2-1,-(clientY-r.top)/r.height*2+1);this.ray.setFromCamera(this.pointer,this.camera);const hit=this.ray.intersectObject(this.pickPlane)[0];if(!hit)return null;const point=this.scene.worldToLocal(hit.point.clone()),col=Math.round((point.x-RULES.firstX)/RULES.cell),lane=Math.round(point.z/RULES.laneGap+(RULES.lanes-1)/2);if(col<0||col>=RULES.cols||lane<0||lane>=RULES.lanes||Math.abs(point.z-laneZ(lane))>RULES.laneGap*.47)return null;return {lane,col};}
 hoverCell(cell,color=0xd5f784){this.hover.visible=!!cell;if(cell){this.hover.position.set(cellX(cell.col),.12,laneZ(cell.lane));this.hover.material.color.setHex(color);}}
 setQuality(q,reduced){this.quality=q;this.reduced=reduced||q==='still';this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,q==='full'?1.5:1));this.effects.setQuality(q,this.reduced);this.resize();}
 clear(){this.actors.clear();this.effects.clear();this.skills.clear();this.toxic.clear();this.zombieSkills.clear();this.selectRing.visible=false;}
 update(b,events,dt,selected){this.setPerspective(b.playerTeam);this.visualTime+=dt;for(const e of events)this.actors.event(e);this.actors.sync(b,dt,this.visualTime,this.reduced);for(const e of events){this.effects.event(e,b);this.toxic.event(e);if(e.type==='pullCollisionExecute'){this.effects.burst(e.x,e.lane,0xe6d196,this.reduced?0:18,.5);this.effects.number(e.x,e.lane,'磕碰阵亡','#f3d3a2');}}this.effects.update(dt,b);this.skills.update(b,this.visualTime,this.reduced);this.toxic.update(b,dt,this.visualTime);this.zombieSkills.update(b);const angle=this.reduced?0:Math.sin(this.visualTime*.8)*.03;this.motes.rotation.y=angle;this.motes.visible=this.quality==='full'&&!this.reduced;
  for(let i=0;i<this.portals.length;i++){const p=this.portals[i],warn=b.warnings().includes(i);p.rim.material.color.setHex(warn?0xff9069:0xb491ff);p.inner.material.color.setHex(warn?0xff6549:0x9164df);p.outer.rotation.z=this.reduced?0:this.visualTime*(i%2?-.35:.3);p.inner.material.opacity=warn?.7:.35+Math.sin(this.visualTime*1.5+i)*.12;}
  const chosen=(b.units||b.plants).find(p=>p.id===selected);this.selectRing.visible=!!chosen;if(chosen){this.selectRing.position.set(chosen.x,.14,laneZ(chosen.lane));this.selectRing.rotation.z=this.visualTime;}
  this.camera.position.copy(this.baseCamera);if(!this.reduced){const amount=this.effects.shake;this.camera.position.x+=Math.sin(this.visualTime*91)*amount;this.camera.position.y+=Math.cos(this.visualTime*113)*amount*.5;}this.camera.lookAt(0,0,0);this.renderer.render(this.scene,this.camera);
 }
 dispose(){this.resizeObserver.disconnect();this.clear();this.zombieSkills.dispose();const gs=new Set(),ms=new Set();this.scene.traverse(o=>{if(o.geometry)gs.add(o.geometry);if(o.material)ms.add(o.material);});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());this.glow.dispose();this.actors.dispose();this.effects.dispose();this.toxic.dispose();this.renderer.dispose();this.renderer.domElement.remove();}
}

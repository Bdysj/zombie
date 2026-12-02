import * as T from './three.js';
import {laneZ,seededRandom} from './config.js';
import {POGO_QUALITY} from './pogo-vfx.js';
import {AirInstances,AirRibbon} from './balloon-air.js';
import {StageBursts,captureStageFragments,releaseStage,updateStageFragments} from './stage-effects.js';
import {BUNGEE_STARS,BUNGEE_VERDICT,BUNGEE_HOLD,BUNGEE_RELEASE,BUNGEE} from './bungee-skill.js';

const TAU=Math.PI*2;
const RED=0xff3b5d,PURPLE=0x8f53c6,BLUE=0x6c9eff,SILVER=0xb9c6dc,GOLD=0xffc37b,WHITE=0xeaf2ff,INK=0x252538;
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const part=(t,a,b)=>Math.max(0,Math.min(1,(t-a)/(b-a)));
const ease=(t,a,b)=>{const p=part(t,a,b);return p*p*(3-2*p);};
const envelope=(t,a,b,c,d)=>ease(t,a,b)*(1-ease(t,c,d));
const holding=(star,t)=>star===5&&t>=BUNGEE_HOLD&&t<BUNGEE_RELEASE;

function machine(parent,kind,color=INK){
 const g=new T.Group();parent.add(g);
 if(kind==='winch'){
  const base=new T.Mesh(new T.CylinderGeometry(.44,.55,.18,12),new T.MeshStandardMaterial({color,metalness:.82,roughness:.29}));g.add(base);
  const ring=new T.Mesh(new T.TorusGeometry(.39,.045,7,28),new T.MeshStandardMaterial({color:RED,emissive:RED,emissiveIntensity:.75}));ring.rotation.x=Math.PI/2;ring.position.y=.12;g.add(ring);
  const reel=new T.Mesh(new T.TorusGeometry(.21,.075,8,28),new T.MeshStandardMaterial({color:SILVER,metalness:.9,roughness:.22}));reel.rotation.y=Math.PI/2;reel.position.y=.28;g.add(reel);
  return {root:g,reel,ring};
 }
 if(kind==='hook'){
  const hook=new T.Mesh(new T.TorusGeometry(.19,.045,7,18,Math.PI*1.55),new T.MeshStandardMaterial({color:GOLD,metalness:.85,roughness:.2,emissive:0x572019,emissiveIntensity:.45}));hook.rotation.z=Math.PI*.32;g.add(hook);
  const eye=new T.Mesh(new T.SphereGeometry(.08,8,6),new T.MeshStandardMaterial({color:RED,emissive:RED,emissiveIntensity:1}));eye.position.y=.12;g.add(eye);
  return {root:g,hook,eye};
 }
 if(kind==='cage'){
  const body=new T.Mesh(new T.BoxGeometry(.72,.58,.62),new T.MeshStandardMaterial({color:INK,metalness:.72,roughness:.32,transparent:true,opacity:.77}));g.add(body);
  for(const x of [-.30,0,.30])for(const z of [-.25,.25]){const bar=new T.Mesh(new T.CylinderGeometry(.022,.022,.56,5),new T.MeshStandardMaterial({color:SILVER,metalness:.9,roughness:.19}));bar.position.set(x,0,z);bar.rotation.z=Math.PI/2;g.add(bar);}
  return {root:g,body};
 }
}
function qualityFor(world){return POGO_QUALITY[world.reduced?'still':world.quality];}

export class BungeeVFX{
 constructor(world){this.world=world;this.casts=new Map();this.hidden=new Set();this.posed=new Map();this.bursts=new StageBursts(world);this.fragments=[];}
 get glowing(){return this.casts.size>0||this.bursts.live.length>0||this.fragments.length>0;}
 cinematic(b){
  let state=null;
  for(const u of b.units){const c=u.bungeeCast;if(!c)continue;const t=b.time-c.start,five=c.star===5;
   state={star:c.star,clock:t,style:five?.82:.20,amount:(five?.86:.56)*envelope(t,.04,1.2,five?6.92:4.52,five?7.8:4.9),
    horizon:(five?.68:.18)*envelope(t,.3,1.7,five?6.35:3.6,five?7.6:4.8),impact:this.world.reduced?0:part(t,five?6.55:3.95,five?7.17:4.75),
    compression:five?envelope(t,4.82,5.76,6.02,6.22):0,lookUp:(five?.72:.18)*envelope(t,.2,1.4,five?6.1:3.5,five?7.3:4.7),
    zoom:this.world.reduced?0:(five?.14:.07)*envelope(t,.2,1.4,five?6.9:4.5,five?7.8:4.8),resolution:this.world.reduced?.66:this.world.quality==='light'?.82:1,
    quiet:holding(c.star,t)};}
  return state;
 }
 remember(sprite){if(!this.posed.has(sprite))this.posed.set(sprite,[sprite.position.clone(),sprite.quaternion.clone(),sprite.scale.clone()]);}
 restore(){for(const [s,[p,q,sc]] of this.posed){s.position.copy(p);s.quaternion.copy(q);s.scale.copy(sc);}this.posed.clear();for(const s of this.hidden)s.visible=true;this.hidden.clear();}
 create(c){
  const q=qualityFor(this.world),root=new T.Group();this.world.scene.add(root);
  const ropes=Array.from({length:c.star===5?Math.min(q.ghostTrails+8,40):c.star>=4?12:c.star===3?8:c.star===2?4:1},(_,i)=>new AirRibbon(i%2?PURPLE:RED,c.star>=4?q.trail:32));
  ropes.forEach(r=>{root.add(r);this.world.bloom.mark(r);});
  const parts=new AirInstances(new T.PlaneGeometry(2,2),'bubble',c.star>=4?q.sparks:90);
  const steam=new AirInstances(new T.PlaneGeometry(2,2),'cloud',c.star>=4?q.steam:18);root.add(parts,steam);parts.renderOrder=8;steam.renderOrder=3;
  const random=seededRandom(c.id);
  const e={c,root,ropes,parts,steam,targets:new Map(),hooks:[],winches:[],cages:[],arms:[],
   random:Array.from({length:470},()=>Array.from({length:6},random)),portal:null,ship:null};
  const n=c.star>=4?(c.star===5?12:6):c.star===3?4:0;
  for(let i=0;i<n;i++){
   const winch=machine(root,'winch',i%2?INK:0x3e4056);
   winch.baseX=(i%3-1)*3.8;winch.root.position.set(winch.baseX,3.2+(i%2)*.75,(i%4-1.5)*1.55);
   e.winches.push(winch);
  }
  const hooks=Math.min(c.star===5?32:c.star>=4?12:c.star===3?8:c.star===2?4:1,q.ghostTrails+8);
  for(let i=0;i<hooks;i++){e.hooks.push(machine(root,'hook'));e.hooks.at(-1).root.scale.setScalar(c.star>=4?.8:1);}
  if(c.star>=4)for(let i=0;i<6;i++){e.cages.push(machine(root,'cage'));e.cages.at(-1).root.scale.setScalar(c.star===5?1.1:.82);}
  if(c.star===5){
   const ship=new T.Group();root.add(ship);
   const hull=new T.Mesh(new T.CapsuleGeometry(1.3,.9,8,18),new T.MeshStandardMaterial({color:INK,metalness:.78,roughness:.31,emissive:0x211035,emissiveIntensity:.4}));hull.rotation.z=Math.PI/2;ship.add(hull);
   const rim=new T.Mesh(new T.TorusGeometry(1.24,.08,8,36),new T.MeshStandardMaterial({color:RED,emissive:RED,emissiveIntensity:.72}));rim.rotation.y=Math.PI/2;ship.add(rim);
   e.ship=ship;this.world.bloom.mark(rim);
   e.portal=new T.Mesh(new T.TorusGeometry(1.12,.09,8,44),new T.MeshBasicMaterial({color:PURPLE,transparent:true,opacity:.9,blending:T.AdditiveBlending}));e.portal.position.y=1.2;root.add(e.portal);
   for(let i=0;i<6;i++){const hand=new T.Mesh(new T.SphereGeometry(.23,10,7),new T.MeshStandardMaterial({color:SILVER,metalness:.8,roughness:.25}));hand.position.set((i-2.5)*1.3,-.8,(i%3-1)*1.15);root.add(hand);e.arms.push(hand);}
  }
  this.casts.set(c.id,e);return e;
 }
 remove(id){const e=this.casts.get(id);if(!e)return;releaseStage(e.root);this.casts.delete(id);}
 clear(){
  this.restore();
  for(const id of this.casts.keys())this.remove(id);
  for(const {root} of this.fragments)releaseStage(root);
  this.fragments=[];this.bursts.clear();
 }
 dispose(){this.clear();this.bursts.dispose();}
 capture(event){
  if(event.type!=='bungeeVerdict')return;
  const entry=this.casts.get(event.castId);
  const victims=event.targets.map(mark=>{
   const point=entry?.targets.get(mark.id)?.root.position;
   return {...mark,x:point?.x??mark.x,y:point?.y??.08,z:point?.z??laneZ(mark.lane)};
  });
  captureStageFragments(this.world,{...event,victims},this.fragments,this.bursts,{
   base:0x5d397b,light:WHITE,color:PURPLE,reduced:this.world.reduced,poseFromMark:true,immediateShatter:true
  });
 }
 update(b,events){
  const live=new Set();
  for(const u of b.units){
   const c=u.bungeeCast;if(u.type!==BUNGEE||!c)continue;
   live.add(c.id);
   const e=this.casts.get(c.id)??this.create(c),actor=this.world.actors.entries.get(u.id);
   const age=Math.max(0,b.time-c.start);
   const time=c.star===5?age-(BUNGEE_RELEASE-BUNGEE_HOLD)*
    (part(age,BUNGEE_HOLD,BUNGEE_RELEASE)-ease(age,BUNGEE_RELEASE,BUNGEE_VERDICT)):age;
   this.pose(e,u,actor,time);this.stage(e,time);this.targets(e,b,time);this.particles(e,time);
  }
  for(const id of this.casts.keys())if(!live.has(id))this.remove(id);
  for(const event of events)if(event.type==='bungeeImpact')for(const target of event.targets)
   this.bursts.spawn({...event,...target},{color:RED,count:this.world.reduced?4:12,radius:1.14,life:.44,rings:true});
  this.fragments=updateStageFragments(this.fragments,b.time);
  this.bursts.update(b.time,this.world.reduced);
 }
 pose(e,u,actor,t){
  const c=e.c,star=c.star,five=star===5,stage=ease(t,0,.35),rise=five?ease(t,0,.86):ease(t,0,.3),returning=five?ease(t,7,8):0;
  const x=c.x+Math.sin(t*5.5)*.35*stage+returning*Math.sin(t*12)*.35,z=laneZ(c.lane)+returning*.22*Math.sin(t*8),y=(five?1.5:1.0)*rise+returning*.3;
  if(actor?.sprite.visible){this.remember(actor.sprite);actor.sprite.position.x+=x-c.x;actor.sprite.position.y+=y;actor.sprite.position.z+=z-laneZ(c.lane);actor.sprite.rotateZ(Math.sin(t*7)*.15*stage);}
  if(e.ship){e.ship.position.set(0,3.85+rise*.8-returning*1.7,z);e.ship.scale.setScalar(.7+1.4*rise);e.ship.rotation.y=t*.18;}
  if(e.portal){e.portal.scale.setScalar(.55+rise*1.9);e.portal.rotation.z=t*1.5;e.portal.material.opacity=.4+.55*rise;}
 }
 stage(e,t){
  const c=e.c,s=c.star,five=s===5,q=qualityFor(this.world),center=laneZ(c.center),compress=five?ease(t,4.8,BUNGEE_HOLD):0,release=five?part(t,BUNGEE_HOLD,7):part(t,s>=4?3.5:2.0,s>=4?4.8:3.0);
  for(const [i,w] of e.winches.entries()){w.root.visible=!five||i<q.platforms/3;w.root.position.x=w.baseX+Math.sin(t*2+i)*.03;w.reel.rotation.z=t*(i%2?-5:5);w.ring.material.opacity=.45+.4*Math.sin(t*6+i);w.root.scale.setScalar((.5+ease(t,0,.9))*(1-release*.4));}
  for(const [i,h] of e.hooks.entries()){const a=i*TAU/e.hooks.length+t*(s>=4?1.8:2.8)*(i%2?-1:1),r=s>=4?3.8+Math.sin(i)*1.4:1.2+(i%3)*.5,down=ease(t,.25+(i%5)*.03,1.05+(i%5)*.05),swing=Math.sin(t*4+i)*.4;h.root.visible=down>.001&&release<1.1;h.root.position.set(c.x+Math.cos(a)*r,3.6*(1-down)+.37+Math.sin(t*5+i)*.25+release*3.4,center+Math.sin(a)*r*.65+swing);h.root.rotation.z=a+.7;h.eye.material.emissiveIntensity=1+Math.sin(t*12+i)*.5;}
  if(s===1){
   const hook=e.hooks[0].root,mark=c.targets[0],actor=this.world.actors.entries.get(mark.id);
   const at=BUNGEE_STARS[0].hits[0][0],grabbing=envelope(t,.28,at,at+.08,1.15);
   const socket=actor?.sprite.visible?e.root.worldToLocal(actor.sprite.localToWorld(V(0,.60,0))):V(mark.x,.65,laneZ(mark.lane));
   hook.position.lerp(socket,grabbing);
   e.ropes[0].trace((p,out)=>{
    out.copy(hook.position).lerp(V(c.x,3.9,center),p);
    out.x+=Math.sin(Math.PI*p)*Math.sin(t*9)*.18*(1-grabbing);
   },.040,hook.visible?.82:0,t);
   return;
  }
  for(const [i,cage] of e.cages.entries()){const a=i*TAU/e.cages.length+t*.8,r=2.5+compress*.9; cage.root.position.set(Math.cos(a)*r,1.5+Math.sin(t*2+i)*.3+compress*1.7-release*2.8,center+Math.sin(a)*r*.65);cage.root.rotation.set(t*.7+i, t*.4, a);cage.root.visible=part(t,2,7.2)>0;}
  for(const [i,hand] of e.arms.entries()){hand.position.y=-.8+compress*1.3-release*1.8;hand.position.x=(i-2.5)*(1.3-compress*.19);hand.scale.setScalar(1+compress*.25);}
  for(const [i,r] of e.ropes.entries()){const a=i*TAU/e.ropes.length+t*(five?.54:1.2),rad=five?4.9*(1-compress*.52)+release*3.2:2.1;const down=part(t,0,.8);r.trace((p,out)=>{const yy=3.8*(1-p*down)+.2+Math.sin(p*TAU*1.5+t*5+i)*(.12+compress*.4)+release*2.7;out.set((five?0:c.x)+Math.cos(a+p*TAU*.26)*rad*(1-p*.12),yy,center+Math.sin(a+p*TAU*.26)*rad*.65);},.035+.055*compress,(.75+release*.45)*(1-(five?part(t,7.1,8):part(t,4.6,5.2))),t,.65);}
 }
 targets(e,b,t){
  const c=e.c;
  if(c.star!==5)return;
  const hold=ease(t,2.9,3.7),pull=part(t,BUNGEE_HOLD,BUNGEE_VERDICT);
  for(const [i,mark] of c.rite.targets.entries()){
   const unit=b.units.find(u=>u.id===mark.id),actor=this.world.actors.entries.get(mark.id);
   let view=e.targets.get(mark.id);
   if(unit?.finaleLock?.rite!==c.id||!actor||t+1e-8>=BUNGEE_VERDICT){
    if(view)view.root.visible=false;
    continue;
   }
   if(hold<=0)continue;
   if(!view){
    const root=new T.Group();e.root.add(root);
    const material=new T.MeshBasicMaterial({map:actor.sprite.material.map,color:0xd4c2ff,transparent:true,
     alphaTest:.05,depthWrite:false,side:T.DoubleSide,toneMapped:false});
    const body=new T.Mesh(actor.sprite.geometry.clone(),material);root.add(body);
    const line=new AirRibbon(i%2?PURPLE:RED,22);root.add(line);
    const grip=machine(root,'hook').root;grip.scale.setScalar(.65);grip.rotation.z=.65;
    view={root,body,line,grip};e.targets.set(mark.id,view);
   }
   const {root,body,line,grip}=view,source=actor.sprite;
   const lift=hold*(.49+.16*Math.sin(t*8+i)),sway=hold*Math.sin(t*7+i)*.10;
   root.visible=true;
   root.position.set(mark.x+sway+Math.cos(i)*pull*.68,actor.root.position.y+lift,laneZ(mark.lane)+Math.sin(i)*pull*.50);
   body.scale.copy(source.scale);body.quaternion.copy(source.quaternion);body.material.map=source.material.map;
   body.geometry.attributes.uv.copy(source.geometry.attributes.uv);body.geometry.attributes.uv.needsUpdate=true;
   grip.position.set(0,Math.abs(body.scale.y)*.62,.06);
   line.trace((p,out)=>{
    const sway=Math.sin(p*Math.PI);
    out.set(grip.position.x+Math.sin(p*TAU+t*3+i)*sway*.32,grip.position.y+p*(2.6+pull*.85),
     grip.position.z+Math.cos(p*TAU+t+i)*sway*.16);
   },.034,.65*hold,t,.7);
   if(source.visible){this.hidden.add(source);source.visible=false;}
  }
 }
 particles(e,t){
  const {c,random,parts,steam}=e,major=c.star>=4,five=c.star===5,q=qualityFor(this.world),center=laneZ(c.center);parts.count=0;steam.count=0;
  const n=Math.min(parts.limit,major?q.sparks:90);for(let i=0;i<n;i++){const [r,a,h,s,k,d]=random[i],angle=a*TAU+t*(i%2?-1.3:1.5),p=major?part(t,1.0+r*.8,5.95+k*.5):part(t,c.star===1?.48:1.0,2.7+k*.3);if(p<=0||p>=1)continue;const rad=(major?1.1+r*6: .3+r*1.8)*(1+p*.6),y=.15+Math.sin(p*Math.PI)*(h*(major?3.8:1.4))+p*(five?4:1);parts.put((major?0:c.x)+Math.cos(angle)*rad,y,center+Math.sin(angle)*rad*.68,.018+s*.08*(1-p),.04+d*.09,1,i%4?PURPLE:RED,(1-p)**.8,angle+t*6,a+p*8);}
  for(let i=0;i<Math.min(steam.limit,q.steam);i++){const [r,a,h,s]=random[(i+90)%random.length],p=major?part(t,1.1+r,6.2+s):0;steam.put((r-.5)*7,.2+p*3.7,center+(a-.5)*6,.45+h,.25+s*.3,1,WHITE,p*(1-p),-.58,0,t*2+i);}
  parts.flush(t);steam.flush(t);
 }
}

import * as T from './three.js';
import {laneZ} from './config.js';
import {POGO_QUALITY} from './pogo-vfx.js';
import {AirInstances,AirRibbon,PressureScreen,airMaterial} from './balloon-air.js';
import {BUNGEE_STARS,BUNGEE_VERDICT,BUNGEE} from './bungee-skill.js';

const TAU=Math.PI*2;
const RED=0xff3b5d,PURPLE=0x8f53c6,BLUE=0x6c9eff,SILVER=0xb9c6dc,GOLD=0xffc37b,WHITE=0xeaf2ff,INK=0x252538;
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const part=(t,a,b)=>Math.max(0,Math.min(1,(t-a)/(b-a)));
const ease=(t,a,b)=>{const p=part(t,a,b);return p*p*(3-2*p);};
const envelope=(t,a,b,c,d)=>ease(t,a,b)*(1-ease(t,c,d));

function tube(parent,points,radius,color){
 const curve=new T.CatmullRomCurve3(points),mesh=new T.Mesh(new T.TubeGeometry(curve,24,radius,6,false),new T.MeshStandardMaterial({color,metalness:.74,roughness:.30,emissive:0x29152f,emissiveIntensity:.45}));
 mesh.userData.disposeGeometry=true;mesh.userData.disposeMaterial=true;parent.add(mesh);return mesh;
}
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
 constructor(world){this.world=world;this.casts=new Map();this.hidden=new Set();this.posed=new Map();this.bursts=[];this.loose=[];this.screen=new PressureScreen();}
 get glowing(){return this.casts.size>0;}
 cinematic(b){
  let state=null;
  for(const u of b.units){const c=u.bungeeCast;if(!c)continue;const t=b.time-c.start,five=c.star===5;
   state={star:c.star,clock:t,style:five?.82:.20,amount:(five?.86:.56)*envelope(t,.04,1.2,five?6.92:4.52,five?7.8:4.9),
    horizon:(five?.68:.18)*envelope(t,.3,1.7,five?6.35:3.6,five?7.6:4.8),impact:this.world.reduced?0:part(t,five?6.55:3.95,five?7.17:4.75),
    compression:five?envelope(t,4.82,5.76,6.02,6.22):0,lookUp:(five?.72:.18)*envelope(t,.2,1.4,five?6.1:3.5,five?7.3:4.7),
    zoom:this.world.reduced?0:(five?.14:.07)*envelope(t,.2,1.4,five?6.9:4.5,five?7.8:4.8),resolution:this.world.reduced?.66:this.world.quality==='light'?.82:1,
    quiet:five&&t>=5.55&&t<5.95};}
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
  const e={c,root,ropes,parts,steam,targets:new Map(),hooks:[],winches:[],cages:[],arms:[],random:[],portal:null,ship:null};
  const n=c.star>=4?(c.star===5?12:6):c.star===3?4:0;
  for(let i=0;i<n;i++){e.winches.push(machine(root,'winch',i%2?INK:0x3e4056));e.winches.at(-1).root.position.set((i%3-1)*3.8,3.2+(i%2)*.75,(i%4-1.5)*1.55);}
  const hooks=Math.min(c.star===5?32:c.star>=4?12:c.star===3?8:c.star===2?4:1,q.ghostTrails+8);
  for(let i=0;i<hooks;i++){e.hooks.push(machine(root,'hook'));e.hooks.at(-1).root.scale.setScalar(c.star>=4?.8:1);}
  if(c.star>=4)for(let i=0;i<(c.star===5?6:6);i++){e.cages.push(machine(root,'cage'));e.cages.at(-1).root.scale.setScalar(c.star===5?1.1:.82);}
  if(c.star===5){
   const ship=new T.Group();root.add(ship);
   const hull=new T.Mesh(new T.CapsuleGeometry(1.3,.9,8,18),new T.MeshStandardMaterial({color:INK,metalness:.78,roughness:.31,emissive:0x211035,emissiveIntensity:.4}));hull.rotation.z=Math.PI/2;ship.add(hull);
   const rim=new T.Mesh(new T.TorusGeometry(1.24,.08,8,36),new T.MeshStandardMaterial({color:RED,emissive:RED,emissiveIntensity:.72}));rim.rotation.y=Math.PI/2;ship.add(rim);
   e.ship=ship;this.world.bloom.mark(rim);
   e.portal=new T.Mesh(new T.TorusGeometry(1.12,.09,8,44),new T.MeshBasicMaterial({color:PURPLE,transparent:true,opacity:.9,blending:T.AdditiveBlending}));e.portal.position.y=1.2;root.add(e.portal);
   for(let i=0;i<6;i++){const hand=new T.Mesh(new T.SphereGeometry(.23,10,7),new T.MeshStandardMaterial({color:SILVER,metalness:.8,roughness:.25}));hand.position.set((i-2.5)*1.3,-.8,(i%3-1)*1.15);root.add(hand);e.arms.push(hand);}
  }
  for(let i=0;i<470;i++){let row=[];for(let j=0;j<6;j++)row.push(Math.random());e.random.push(row);}
  e.silhouettes=[];
  this.casts.set(c.id,e);return e;
 }
 remove(id){const e=this.casts.get(id);if(!e)return;for(const batch of [e.parts,e.steam]){batch.dispose();batch.material.dispose();}for(const r of e.ropes){r.geometry.dispose();r.material.dispose();}e.root.traverse(o=>{if(o.userData.disposeGeometry)o.geometry.dispose();if(o.userData.disposeMaterial)o.material.dispose();});e.root.removeFromParent();this.casts.delete(id);}
 clear(){this.restore();for(const id of this.casts.keys())this.remove(id);for(const x of this.bursts)this.removeNode(x.mesh);this.bursts=[];for(const x of this.loose)this.removeNode(x);this.loose=[];}
 removeNode(x){x.removeFromParent?.();x.traverse?.(o=>{o.geometry?.dispose();o.material?.dispose();});}
 dispose(){this.clear();this.screen.dispose();}
 body(parent,source,ghost=false){const m=new T.MeshBasicMaterial({map:source.material.map,transparent:true,alphaTest:.05,depthWrite:false,side:T.DoubleSide,toneMapped:false,color:ghost?0xd4c2ff:0xffffff});const s=new T.Mesh(source.geometry.clone(),m);parent.add(s);s.userData.disposeGeometry=true;s.userData.disposeMaterial=true;return s;}
 update(b,events){
  const live=new Set();
  for(const u of b.units){if(u.type!==BUNGEE)continue;const c=u.bungeeCast;if(!c)continue;live.add(c.id);const e=this.casts.get(c.id)??this.create(c);const actor=this.world.actors.entries.get(u.id);const t=Math.max(0,b.time-c.start);this.pose(e,u,actor,t);this.stage(e,u,t);this.targets(e,b,t);this.particles(e,t);}
  for(const id of this.casts.keys())if(!live.has(id))this.remove(id);
  for(const event of events)if(['bungeeImpact','bungeeVerdict'].includes(event.type)){for(const target of event.targets??[event]){const m=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({color:event.type==='bungeeVerdict'?WHITE:RED,transparent:true,opacity:.65,blending:T.AdditiveBlending,depthWrite:false}));m.rotation.x=-Math.PI/2;m.position.set(target.x,.14,laneZ(target.lane));this.world.scene.add(m);this.bursts.push({mesh:m,at:event.at,final:event.type==='bungeeVerdict'});}}
  this.bursts=this.bursts.filter(x=>{const p=part(b.time,x.at,x.at+(x.final?.8:.42));if(p>=1){this.removeNode(x.mesh);return false;}x.mesh.scale.setScalar((.3+Math.sqrt(p)*(x.final?5.6:1.1)));x.mesh.material.opacity=(1-p)**1.4*(x.final?1.1:.8);return true;});
 }
 pose(e,u,actor,t){
  const c=e.c,star=c.star,five=star===5,stage=ease(t,0,.35),rise=five?ease(t,0,.86):ease(t,0,.3),returning=five?ease(t,7,8):0;
  const x=c.x+Math.sin(t*5.5)*.35*stage+returning*Math.sin(t*12)*.35,z=laneZ(c.lane)+returning*.22*Math.sin(t*8),y=(five?1.5:1.0)*rise+returning*.3;
  if(actor?.sprite.visible){this.remember(actor.sprite);actor.sprite.position.x+=x-c.x;actor.sprite.position.y+=y;actor.sprite.position.z+=z-laneZ(c.lane);actor.sprite.rotateZ(Math.sin(t*7)*.15*stage);}
  if(e.ship){e.ship.position.set(0,3.85+rise*.8-returning*1.7,z);e.ship.scale.setScalar(.7+1.4*rise);e.ship.rotation.y=t*.18;}
  if(e.portal){e.portal.scale.setScalar(.55+rise*1.9);e.portal.rotation.z=t*1.5;e.portal.material.opacity=.4+.55*rise;}
 }
 stage(e,u,t){
  const c=e.c,s=c.star,five=s===5,q=qualityFor(this.world),center=laneZ(c.center),compress=five?ease(t,4.8,5.8):0,release=five?part(t,5.8,7):part(t,s>=4?3.5:2.0,s>=4?4.8:3.0);
  for(const [i,w] of e.winches.entries()){w.root.visible=!five||i<q.platforms/3;w.root.position.x+=(Math.sin(t*2+i)*.03);w.reel.rotation.z=t*(i%2?-5:5);w.ring.material.opacity=.45+.4*Math.sin(t*6+i);w.root.scale.setScalar((.5+ease(t,0,.9))*(1-release*.4));}
  for(const [i,h] of e.hooks.entries()){const a=i*TAU/e.hooks.length+t*(s>=4?1.8:2.8)*(i%2?-1:1),r=s>=4?3.8+Math.sin(i)*1.4:1.2+(i%3)*.5,down=ease(t,.25+(i%5)*.03,1.05+(i%5)*.05),swing=Math.sin(t*4+i)*.4;h.root.visible=down>.001&&release<1.1;h.root.position.set(c.x+Math.cos(a)*r,3.6*(1-down)+.37+Math.sin(t*5+i)*.25+release*3.4,center+Math.sin(a)*r*.65+swing);h.root.rotation.z=a+.7;h.eye.material.emissiveIntensity=1+Math.sin(t*12+i)*.5;}
  for(const [i,cage] of e.cages.entries()){const a=i*TAU/e.cages.length+t*.8,r=2.5+compress*.9; cage.root.position.set(Math.cos(a)*r,1.5+Math.sin(t*2+i)*.3+compress*1.7-release*2.8,center+Math.sin(a)*r*.65);cage.root.rotation.set(t*.7+i, t*.4, a);cage.root.visible=part(t,2,7.2)>0;}
  if(e.arms)for(const [i,hand] of e.arms.entries()){hand.position.y=-.8+compress*1.3-release*1.8;hand.position.x+=(i-2.5)*.05;hand.scale.setScalar(1+compress*.25);}
  for(const [i,r] of e.ropes.entries()){const a=i*TAU/e.ropes.length+t*(five?.54:1.2),rad=five?4.9*(1-compress*.52)+release*3.2:2.1;const down=part(t,0,.8);r.trace((p,out)=>{const yy=3.8*(1-p*down)+.2+Math.sin(p*TAU*1.5+t*5+i)*(.12+compress*.4)+release*2.7;out.set((five?0:c.x)+Math.cos(a+p*TAU*.26)*rad*(1-p*.12),yy,center+Math.sin(a+p*TAU*.26)*rad*.65);},.035+.055*compress,(.75+release*.45)*(1-(five?part(t,7.1,8):part(t,4.6,5.2))),t,.65);}
 }
 targets(e,b,t){
  if(e.c.star!==5)return;
  const units=new Map(b.units.map(x=>[x.id,x]));
  for(const [i,mark] of e.c.rite.targets.entries()){const u=units.get(mark.id),actor=this.world.actors.entries.get(mark.id);if(!u||!actor)continue;let x=e.targets.get(mark.id);if(!x){const root=new T.Group();e.root.add(root);const body=this.body(root,actor.sprite,true);const line=new AirRibbon(i%2?PURPLE:RED,22);root.add(line);const lock=new T.Mesh(new T.CircleGeometry(.42,20),new T.MeshBasicMaterial({color:RED,transparent:true,opacity:.7,blending:T.AdditiveBlending,depthWrite:false}));lock.rotation.x=-Math.PI/2;lock.position.y=.15;e.root.add(lock);x={root,body,line,lock};e.targets.set(mark.id,x);}
   const hold=envelope(t,2.9,3.7,6.55,BUNGEE_VERDICT),lift=hold*(.55+.22*Math.sin(t*9+i)),pull=part(t,5.8,6.95),ash=part(t,BUNGEE_VERDICT,7.65);x.root.visible=(u.finaleLock?.rite===e.c.id&&hold>0)||ash>0&&ash<1;x.root.position.set(mark.x+Math.sin(t*7+i)*.1+Math.cos(i)*pull*.7,.12+lift+ash*1.7,laneZ(mark.lane)+Math.sin(i)*pull*.5);x.body.position.set(0,0,0);x.body.scale.copy(actor.sprite.scale);x.body.visible=ash<=0; x.body.material.opacity=1-ash;this.hidden.add(actor.sprite);actor.sprite.visible=false;x.lock.position.set(mark.x,.15,laneZ(mark.lane));x.lock.scale.setScalar(.75+hold*.4);x.lock.material.opacity=.38+hold*.42;x.line.trace((p,out)=>{out.set(mark.x+Math.sin(p*TAU*2+t*3+i)*(.12+pull*.75),.35+lift+p*(3.6+pull*1.8),laneZ(mark.lane)+Math.cos(p*TAU*1.3+t+i)*.2);},.034,.65*hold,t,.7);}
 }
 particles(e,t){
  const {c,random,parts,steam}=e,major=c.star>=4,five=c.star===5,q=qualityFor(this.world),center=laneZ(c.center);parts.count=0;steam.count=0;
  const n=Math.min(parts.limit,major?q.sparks:90);for(let i=0;i<n;i++){const [r,a,h,s,k,d]=random[i],angle=a*TAU+t*(i%2?-1.3:1.5),p=major?part(t,1.0+r*.8,5.95+k*.5):part(t,c.star===1?.48:1.0,2.7+k*.3);if(p<=0||p>=1)continue;const rad=(major?1.1+r*6: .3+r*1.8)*(1+p*.6),y=.15+Math.sin(p*Math.PI)*(h*(major?3.8:1.4))+p*(five?4:1);parts.put((major?0:c.x)+Math.cos(angle)*rad,y,center+Math.sin(angle)*rad*.68,.018+s*.08*(1-p),.04+d*.09,1,i%4?PURPLE:RED,(1-p)**.8,angle+t*6,a+p*8);}
  for(let i=0;i<Math.min(steam.limit,q.steam);i++){const [r,a,h,s]=random[(i+90)%random.length],p=major?part(t,1.1+r,6.2+s):0;steam.put((r-.5)*7,.2+p*3.7,center+(a-.5)*6,.45+h,.25+s*.3,1,WHITE,p*(1-p),-.58,0,t*2+i);}
  parts.flush(t);steam.flush(t);
 }
}

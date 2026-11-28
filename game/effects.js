import * as T from './three.js';
import {PLANTS,laneZ,seededRandom} from './config.js';
import {makeGlow,ring,labelTexture} from './visuals.js';
export class Effects{
 constructor(world){this.world=world;this.scene=world.scene;this.particles=[];this.active=[];this.shake=0;this.rng=seededRandom(183);this.dot=new T.IcosahedronGeometry(1,0);this.half=new T.SphereGeometry(1,20,12,0,Math.PI*2,0,Math.PI/2);this.ball=new T.SphereGeometry(1,16,12);this.tooth=new T.ConeGeometry(.075,.25,3);this.shared=new Set([this.dot,this.half,this.ball,this.tooth]);this.colors=new Map();this.quality='full';this.reduced=false;this.sound=false;this.lastTone=0;}
 setQuality(q,reduced){this.quality=q;this.reduced=reduced;if(reduced){for(const p of this.particles)this.scene.remove(p.mesh);this.particles=[];this.shake=0;this.clear();}}
 material(color){if(!this.colors.has(color))this.colors.set(color,new T.MeshBasicMaterial({color,blending:T.AdditiveBlending,transparent:true,depthWrite:false}));return this.colors.get(color);}
 burst(x,lane,color,count=18,power=1){if(this.reduced)return;count=Math.round(count*(this.quality==='light'?.3:1));const cap=this.quality==='light'?75:300;for(let i=0;i<count&&this.particles.length<cap;i++){const m=new T.Mesh(this.dot,this.material(color)),angle=this.rng()*Math.PI*2,speed=(.5+this.rng()*2)*power;m.position.set(x,.65,laneZ(lane));const size=.025+this.rng()*.045;m.scale.setScalar(size);this.scene.add(m);this.particles.push({mesh:m,v:new T.Vector3(Math.cos(angle)*speed,1+this.rng()*3,Math.sin(angle)*speed*.6),age:0,life:.4+this.rng()*.55,size});}}
 pulse(x,lane,color,size=1.4,duration=.5){const group=new T.Group();group.position.set(x,.13,laneZ(lane));const wave=ring(color,.32,.025);group.add(wave);const glow=makeGlow(this.world.glow,color,1,.65);glow.position.y=.2;group.add(glow);this.scene.add(group);this.active.push({kind:'pulse',group,wave,glow,size,life:this.reduced?.2:duration,age:0});}
 number(x,lane,text,color='#eff8ca'){if(this.active.filter(e=>e.kind==='number').length>(this.quality==='full'?30:10))return;const map=labelTexture(text,color,34),sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false,toneMapped:false}));sprite.scale.set(.9,.225,1);sprite.position.set(x,1.65,laneZ(lane)+.1);this.scene.add(sprite);this.active.push({kind:'number',group:sprite,age:0,life:.7,map});}
 flash(x,lane,color,size=2){const glow=makeGlow(this.world.glow,color,size,1);glow.position.set(x,.75,laneZ(lane));this.scene.add(glow);this.active.push({kind:'flash',group:glow,age:0,life:this.reduced?.12:.27,size});}
 whale(event){if(this.reduced){this.pulse(event.targetX,event.lane,0xd4ff80,.8,.3);return;}
  const group=new T.Group();this.scene.add(group);const color=event.kind==='rime'?0x85dfff:0xb3e36e;const mat=new T.MeshStandardMaterial({color,emissive:event.kind==='rime'?0x164a66:0x314b14,emissiveIntensity:.5,roughness:.55});const dark=new T.MeshStandardMaterial({color:0x172b13,roughness:.8});const ivory=new T.MeshStandardMaterial({color:0xfff1ce,roughness:.6});
  const upper=new T.Group(),lower=new T.Group();group.add(upper,lower);const top=new T.Mesh(this.half,mat);top.scale.set(1.12,.55,.72);upper.add(top);const bottom=new T.Mesh(this.half,mat);bottom.rotation.z=Math.PI;bottom.scale.set(1.13,.35,.73);lower.add(bottom);const mouth=new T.Mesh(this.ball,dark);mouth.scale.set(.95,.6,.64);mouth.position.y=.6;group.add(mouth);
  for(let i=-3;i<=3;i++){const a=new T.Mesh(this.tooth,ivory);a.rotation.z=Math.PI;a.position.set(i*.27,-.08,.53);upper.add(a);const c=new T.Mesh(this.tooth,ivory);c.position.set(i*.27,.07,.53);lower.add(c);}
  for(const x of [-.6,.6]){const eye=new T.Mesh(this.ball,dark);eye.position.set(x,.24,.63);eye.scale.set(.08,.11,.06);upper.add(eye);}
  const aura=makeGlow(this.world.glow,0xe0ff9d,3.4,.8);aura.position.y=.2;group.add(aura);const r=ring(0xc6fb7e,1.25,.025);r.position.y=.06;group.add(r);
  const points=Array.from({length:30},(_,i)=>new T.Vector3(event.startX+(event.targetX-event.startX)*i/29,.13,laneZ(event.lane)+Math.sin(i/29*Math.PI)*.1));const line=new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:0xd4ff87,transparent:true,opacity:.85}));this.scene.add(line);
  this.active.push({kind:'whale',group,upper,lower,mouth,aura,line,age:0,life:1,sourceX:event.startX,targetId:event.targetId,x:event.targetX,lane:event.lane});
 }
 crystals(x,lane,five){if(this.reduced)return;const group=new T.Group();group.position.set(x,.1,laneZ(lane));const material=new T.MeshStandardMaterial({color:0xa4ecff,emissive:0x278bc3,emissiveIntensity:.7,transparent:true,opacity:.8,roughness:.2});const count=five?9:4;for(let i=0;i<count;i++){const angle=i/count*Math.PI*2,crystal=new T.Mesh(new T.ConeGeometry(.14,five?.9:.4,4),material);crystal.position.set(Math.cos(angle)*(five?.9:.4),.3,Math.sin(angle)*(five?.65:.3));crystal.rotation.z=Math.cos(angle)*.4;group.add(crystal);}this.scene.add(group);this.active.push({kind:'crystals',group,age:0,life:five?.85:.45});}
 ascend(e){
  const group=new T.Group();group.position.set(e.x,.1,laneZ(e.lane));const color=e.star===5?0xffd67c:0xddfbb3;
  const pillar=new T.Mesh(new T.CylinderGeometry(.25,.7,6,20,1,true),new T.MeshBasicMaterial({color,transparent:true,opacity:.15,blending:T.AdditiveBlending,side:T.DoubleSide,depthWrite:false}));pillar.position.y=3;group.add(pillar);
  const rings=[];for(let i=0;i<3;i++){const r=ring(color,.5+i*.2,.035);r.position.y=.1+i*.12;group.add(r);rings.push(r);}const star=new T.Sprite(new T.SpriteMaterial({map:labelTexture('★'.repeat(e.star),'#fff0b1',48),transparent:true,depthWrite:false,toneMapped:false}));star.position.y=2;star.scale.set(2,.5,1);group.add(star);this.scene.add(group);
  this.active.push({kind:'ascend',group,pillar,rings,star,age:0,life:1.6,map:star.material.map});this.burst(e.fromX??e.x,e.fromLane??e.lane,color,30,1);this.pulse(e.x,e.lane,color,2.8,1.5);
 }
 meteor(e){
  const group=new T.Group();group.position.set(e.x,.14,laneZ(e.lane));const points=[];for(let i=0;i<14;i++){const a=i/14*Math.PI*2,len=1.2+this.rng()*1.3;let last=new T.Vector3(Math.cos(a)*.15,0,Math.sin(a)*.15);for(let j=1;j<=4;j++){const t=j/4,next=new T.Vector3(Math.cos(a)*len*t+Math.sin(j*2+i)*.09,.015,Math.sin(a)*len*t);points.push(last,next);last=next;}}
  const cracks=new T.LineSegments(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:0xffe9b1,transparent:true,opacity:.9,depthWrite:false,toneMapped:false}));group.add(cracks);const plume=new T.Mesh(new T.ConeGeometry(.65,3.3,12,1,true),new T.MeshBasicMaterial({color:0xffd497,transparent:true,opacity:.25,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}));plume.position.y=1.4;group.add(plume);this.scene.add(group);this.active.push({kind:'meteor',group,cracks,plume,age:0,life:.85});
 }
 event(e,b){
  switch(e.type){
   case 'fire':if(e.mode==='burrow')this.whale(e);else this.flash(e.startX,e.lane,PLANTS[e.kind].color,.55);this.tone('shot');break;
   case 'hit':this.number(e.x,e.lane,(e.shield?'◇ ':'−')+e.amount,e.shield?'#a5e7ff':'#f3f5c9');this.burst(e.x,e.lane,e.shield?0x98e4ff:0xc6ef86,9,.5);break;
   case 'plantHit':this.number(e.x,e.lane,'−'+e.amount,'#ffad91');break;
   case 'shieldBreak':this.burst(e.x,e.lane,0xacf0ff,55,1.5);this.pulse(e.x,e.lane,0xb3eaff,2,.55);this.flash(e.x,e.lane,0xc4f4ff,2.2);this.shake=Math.max(this.shake,.045);this.tone('break');break;
   case 'enchant':this.pulse(e.x,e.lane,0xc29aff,2,.8);this.burst(e.x,e.lane,0xd6b0ff,30,1);break;
   case 'toxicImpact':this.burst(e.x,e.lane,0xbd73f9,36,1.2);this.pulse(e.x,e.lane,0xce9aff,2,.6);break;
   case 'toxicZone':this.pulse(e.x,e.lane,0xb65cf0,2,.6);break;
   case 'toxicFirework':this.flash(e.x,e.lane,0xdba5ff,5);this.shake=Math.max(this.shake,.05);this.tone('boom');break;
   case 'explosion':this.burst(e.x,e.lane,0xffba6a,e.five?75:30,e.five?1.7:1);this.flash(e.x,e.lane,0xffd7a4,e.five?4:2);this.pulse(e.x,e.lane,0xffc27c,e.five?3.2:1.7,e.five?.8:.5);if(e.five)this.pulse(e.x,e.lane,0xfff4c9,2.4,.55);this.shake=Math.max(this.shake,e.five?.075:.025);this.tone('boom');break;
   case 'frost':this.burst(e.x,e.lane,0xa5eaff,e.five?45:12,1);this.pulse(e.x,e.lane,0x7ae5ff,e.five?2.6:.8,e.five?.8:.3);this.crystals(e.x,e.lane,e.five);if(e.five){this.flash(e.x,e.lane,0xc0f4ff,3);this.shake=Math.max(this.shake,.035);}this.tone('ice');break;
   case 'chomp':this.burst(e.x,e.lane,0xe1fca0,65,1.5);this.pulse(e.x,e.lane,e.ice?0x91e7ff:0xe5ffb4,3,.55);this.flash(e.x,e.lane,0xe8ffc2,3.3);this.shake=Math.max(this.shake,.09);this.tone('boom');break;
   case 'slam':this.burst(e.x,e.lane,0xf7d18d,e.five?45:12,1);this.pulse(e.x,e.lane,0xffd894,e.five?2.6:.7,e.five?.7:.3);this.shake=Math.max(this.shake,e.five?.065:.01);break;
   case 'skillStart':if(e.kind==='pea')this.pulse(e.x,e.lane,0xcaff69,1.5,.3);if(e.kind==='nut')this.burst(e.x,e.lane,0xffd48c,25,1);break;
   case 'radialPulse':if(e.tick%3===1)this.burst(e.x,e.lane,0xd3ff8d,5,.35);break;
   case 'iceTick':if(this.quality==='full')this.burst(e.x+.3,e.lane,0xb2edff,2,.3);break;
   case 'meteorImpact':if(!this.reduced)this.meteor(e);this.burst(e.x,e.lane,0xffbc6a,100,2.6);this.flash(e.x,e.lane,0xffedc5,5);this.pulse(e.x,e.lane,0xffcf83,4,1);this.pulse(e.x,e.lane,0xffffff,3,.6);this.shake=Math.max(this.shake,.2);this.tone('boom');break;
   case 'merge':this.ascend(e);this.burst(e.x,e.lane,0xffe6a5,e.star===5?80:35,1.3);this.pulse(e.x,e.lane,0xe0ffa0,2.6,.9);this.number(e.x,e.lane,e.star+' ★','#fff0b4');this.flash(e.x,e.lane,0xffedb7,3);this.tone('merge');break;
   case 'plant':this.pulse(e.x,e.lane,PLANTS[e.kind]?.color||0xd5f784,1,.5);this.burst(e.x,e.lane,0xc9f591,14,.5);break;
   case 'spawn':this.pulse(e.x,e.lane,0xcfa0ff,1,.4);break;
   case 'shellOpen':this.pulse(e.x+.6,e.lane,0xffd096,2.5,.6);this.number(e.x,e.lane,'开壳','#ffdda7');break;
   case 'shellShare':if(e.amount>0)this.burst(e.x,e.lane,0xffd78e,8,.3);break;
   case 'death':this.burst(e.x,e.lane,0xd0b990,15,.6);break;
   case 'plantDeath':this.burst(e.x,e.lane,0xb4dc83,20,.6);break;
   case 'level':this.pulse(e.x,e.lane,0xe3b2ff,1,.45);this.number(e.x,e.lane,'Lv.'+e.level,'#e2bfff');break;
   case 'escape':if(b.training)break;this.flash(-6.5,e.lane,0xff9770,2.5);this.shake=.1;break;
  }
 }
 update(dt,b){
  this.shake=Math.max(0,this.shake-dt*.45);
  for(const p of this.particles){p.age+=dt;p.v.y-=dt*5;p.mesh.position.addScaledVector(p.v,dt);p.mesh.rotation.x+=dt*3;p.mesh.rotation.z+=dt*2;p.mesh.scale.setScalar(p.size*Math.max(0,1-p.age/p.life));if(p.age>=p.life)this.scene.remove(p.mesh);}this.particles=this.particles.filter(p=>p.age<p.life);
  for(const e of this.active){e.age+=dt;const t=e.age/e.life;
   if(e.kind==='meteor'){e.cracks.material.opacity=(1-t)*.9;e.plume.scale.set(1+t*2,Math.max(.01,1-t*1.4),1+t*2);e.plume.material.opacity=(1-t)*.22;}
   if(e.kind==='ascend'){const reveal=Math.max(0,(e.age-.9)/.5);e.pillar.material.opacity=this.reduced?.12:e.age<.65?.08+e.age*.4:Math.max(0,(1-t)*.55);e.pillar.scale.x=e.pillar.scale.z=this.reduced?1:.7+Math.sin(t*Math.PI)*.7;e.rings.forEach((r,i)=>{r.rotation.z=this.reduced?0:e.age*(i+1)*2;r.scale.setScalar(this.reduced?1:e.age<.9?1-e.age*.7:.4+reveal*1.5);r.material.opacity=1-t;});e.star.visible=e.age>.9;e.star.material.opacity=Math.min(1,reveal*3)*(1-Math.max(0,t-.85)/.15);e.star.position.y=this.reduced?2:1.4+reveal*.8;}
   if(e.kind==='pulse'){e.wave.scale.setScalar(this.reduced?e.size:.4+t*e.size);e.wave.material.opacity=(1-t)*.8;e.glow.scale.setScalar(this.reduced?e.size:.3+e.size*t);e.glow.material.opacity=(1-t)*.45;}
   if(e.kind==='number'){e.group.material.side=T.DoubleSide;e.group.position.y+=this.reduced?0:dt*.65;e.group.material.opacity=Math.min(1,(1-t)*2);}
   if(e.kind==='ascend')e.star.material.side=T.DoubleSide;
   if(e.kind==='flash'){e.group.material.opacity=(1-t)*.8;e.group.scale.setScalar(e.size*(this.reduced?1:1+t*.5));}
   if(e.kind==='crystals'){e.group.scale.y=Math.min(1,e.age/.12);e.group.children[0].material.opacity=(1-t)*.8;}
   if(e.kind==='whale'){
    const target=(b.units||b.zombies).find(z=>z.id===e.targetId);if(target&&e.age<.56)e.x=target.x;const rise=e.age<.4?0:e.age<.5?(e.age-.4)/.1:e.age>.85?Math.max(0,(1-e.age)/.15):1;e.group.visible=e.age>=.38;e.group.position.set(e.x,.08,laneZ(e.lane));e.group.scale.set(1,Math.max(.001,rise),1);const open=e.age<.55?Math.min(1,(e.age-.4)/.1):Math.max(0,1-(e.age-.55)/.07);e.upper.position.y=.45+Math.max(0,open)*.9;e.lower.position.y=.15;e.mouth.scale.y=.06+Math.max(0,open)*.64;e.aura.material.opacity=(1-t)*.7;
    const positions=e.line.geometry.attributes.position;for(let i=0;i<30;i++)positions.setXYZ(i,e.sourceX+(e.x-e.sourceX)*i/29,.13,laneZ(e.lane));positions.needsUpdate=true;e.line.geometry.setDrawRange(0,Math.max(2,Math.round(30*Math.min(1,e.age/.25))));e.line.material.opacity=e.age<.4?.7:Math.max(0,.7-(e.age-.4)*2);
   }
   if(e.age>=e.life)this.remove(e);
  }this.active=this.active.filter(e=>e.age<e.life);
 }
 remove(e){this.scene.remove(e.group);const gs=new Set(),ms=new Set();e.group.traverse(o=>{if(o.geometry&&!this.shared.has(o.geometry))gs.add(o.geometry);if(o.material)ms.add(o.material);});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());if(e.map)e.map.dispose();if(e.line){this.scene.remove(e.line);e.line.geometry.dispose();e.line.material.dispose();}}
 setSound(enabled){this.sound=enabled;if(enabled){this.audio??=new (window.AudioContext||window.webkitAudioContext)();this.audio.resume();}}
 tone(kind){if(!this.sound||!this.audio)return;const t=this.audio.currentTime;if(kind==='shot'&&t-this.lastTone<.08)return;this.lastTone=t;const osc=this.audio.createOscillator(),gain=this.audio.createGain();osc.type=kind==='boom'?'triangle':'sine';const f=kind==='boom'?95:kind==='ice'?850:kind==='merge'?520:kind==='break'?230:430;osc.frequency.setValueAtTime(f,t);osc.frequency.exponentialRampToValueAtTime(Math.max(30,f*.35),t+.14);gain.gain.setValueAtTime(.035,t);gain.gain.exponentialRampToValueAtTime(.0001,t+.18);osc.connect(gain).connect(this.audio.destination);osc.start(t);osc.stop(t+.19);}
 dispose(){this.clear();this.shared.forEach(g=>g.dispose());this.colors.forEach(m=>m.dispose());if(this.audio)this.audio.close();}
 clear(){for(const p of this.particles)this.scene.remove(p.mesh);this.particles=[];for(const e of this.active)this.remove(e);this.active=[];this.shake=0;}
}

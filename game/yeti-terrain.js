import * as T from './three.js';
import {RULES,seededRandom} from './config.js';
import {AirRibbon} from './balloon-air.js';
import {TAU,fieldMesh,luminous} from './stage-effects.js';
import {CYAN,RED,WHITE,GOLD,V,clawTrails,coldFlame,crest,crystal,drawClaw,drawFlame,ease,glacialSlab,group,iceSkin,node,p,river,snowField,surface} from './yeti-glacier.js';

function rootsAt(mesh,seed){
 const rng=seededRandom(seed),mat=new T.MeshStandardMaterial({color:0x473843,roughness:.96});
 for(let i=0;i<5;i++){
  const x=(rng()-.5)*1.54,z=(rng()-.5)*1.25,a=rng()*TAU;
  const path=new T.CatmullRomCurve3([V(x,-.37,z),V(x+.19,-.61,z+.04),V(x+.40*Math.sin(a),-.96,z+.24),V(x-.12,-1.22,z-.18)]);
  node(mesh,new T.TubeGeometry(path,7,.026+rng()*.026,5),mat);
 }
}
const rockMaterial=()=>new T.MeshStandardMaterial({vertexColors:true,roughness:.91,emissive:0x1e3a64,emissiveIntensity:.3});
function floorStamp(root,seed){
 const g=group(root);
 const field=snowField(g,0xa1dae9);field.scale.set(1.05,.68,1);
 const pad=node(g,new T.DodecahedronGeometry(.26,0),luminous(0x305d7d,.58));pad.scale.set(1.16,.13,.70);pad.position.set(-.12,.015,0);
 for(let i=0;i<5;i++){
  const a=(i-2)*.39,r=.33+Math.abs(i-2)*.015;
  const toe=node(g,crystal(seed+i,5),luminous(0x80bfd4,.70));
  toe.position.set(Math.cos(a)*r,.038,Math.sin(a)*r);toe.rotation.z=-1.28;toe.scale.set(.043,.098,.051);
 }
 return {g,field};
}

export class GlacialGround{
 constructor(root,world,cast,q){
  const g=this.root=group(root);g.position.x=cast.stageX;
  this.cast=cast;this.q=q;const rng=seededRandom(cast.id*619+55),rock=rockMaterial(),ice=iceSkin(0x568fcf);
  this.cold=ice;this.river=river(g);this.river.position.y=.127;
  this.faultLines=clawTrails(g,q,6);
  this.snow=snowField(g);this.snow.position.y=.139;
  const remnantMat=new T.MeshStandardMaterial({color:0x275682,emissive:0x174786,emissiveIntensity:.52,metalness:.21,roughness:.52});
  this.banks=[-1,1].map(side=>{
   const bank=group(g),chunks=[];
   for(let i=0;i<7;i++){
    const seed=98+i+side*63;
    const segment=group(bank);const x=(i-3)*1.20;
    const base=node(segment,glacialSlab(seed),rock);base.scale.set(1.18,1.04,.96);
    rootsAt(base,seed*2);
    for(let i=0;i<3;i++){
     const shelf=node(segment,crystal(seed*100+i*4,6,{pointed:false}),ice.material);
     shelf.position.set((i-1)*.37,-.16-i*.06,-side*(.53+i*.11));
     shelf.scale.set(.44+i*.035,.25+i*.04,.38+i*.02);
     shelf.rotation.z=(i-1)*.40;shelf.rotation.y=.31;
    }
    const seam=node(segment,crystal(seed+7,5),luminous(i%2?0x6feecf:0xf63870,.68));seam.position.set(.028,-.17,-side*.80);
    seam.scale.set(.032,.34,.055);seam.rotation.z=.46;
    chunks.push({segment,x,i,k:rng()*TAU});
   }
   const holdPoint=group(bank);holdPoint.position.set(side*.85,.52,-side*.28);
   return {bank,side,chunks,holdPoint};
  });
  this.pebbles=Array.from({length:q.slabs},(_,i)=>{
   const shape=i%4===0?crystal(i+233,6):glacialSlab(i+523);
   return {m:node(g,shape,i%4===0?ice.material:rock),x:(rng()-.5)*8.65,z:(rng()-.5)*6.60,
    v:.55+rng(),y:.26+rng()*3.2,k:rng()*TAU,tilt:(rng()-.5)*3.7,d:rng(),s:.13+rng()*.62};
  });
  this.iceCrests=[-1,1].map(side=>Array.from({length:13},(_,i)=>{
   const spike=node(g,crystal(113+i*17+side*913,5+i%3),i%2?ice.material:remnantMat);
   return {spike,side,i};
  }));
  this.steps=Array.from({length:8},(_,i)=>floorStamp(g,i*11+47));
  this.vents=Array.from({length:4},()=>coldFlame(g,0x79cfff));
  this.sky=Array.from({length:5},(_,i)=>{const trail=new AirRibbon(i%2?0xb68fff:0x68eed5,q.ribbon);g.add(trail);return trail;});
  this.skyRips=clawTrails(g,q);
  this.pressure=fieldMesh(new T.PlaneGeometry(2,2),'void main(){vec2 v=q*2.-1.;float d=length(v);float mask=1.-smoothstep(.44,1.,d);float wave=exp(-pow((d-.74+.04*sin(atan(v.y,v.x)*8.))*28.,2.));gl_FragColor=vec4(tint,alpha*mask*wave);}',
   {color:GOLD});this.pressure.rotation.x=-Math.PI/2;this.pressure.position.y=.149;g.add(this.pressure);
  world.bloom.mark(this.pressure);
 }
 update(t,pose){
  const {cast:c}=this,five=c.star===5,direction=c.direction,locX=pose.x-c.stageX,locZ=pose.z;
  const opening=five?ease(t,1.80,2.72)*(1-ease(t,7.18,7.52)):crest(t,1.75,2.04,2.38);
  const rising=five?ease(t,6.07,6.66)*(1-ease(t,7.48,7.62)):crest(t,4.1,4.63,4.84);
  const flip=five?ease(t,6.88,7.40):crest(t,4.70,4.91,5.08);
  const after=five?ease(t,7.40,7.90):ease(t,4.84,5.19);
  const reveal=five?ease(t,6.55,7.04):0;
  const life=five?1-ease(t,8.15,8.8):1-ease(t,5.02,5.2);
  this.snow.scale.set(five?6.51:4.12,five?5.75:2.37,1);
  this.snow.position.x=five?0:locX;this.snow.position.z=five?0:locZ;
  surface(this.snow,t,(five?.61:.50)*ease(t,0,.62)*life);
  this.river.scale.set(5.81,.48+opening*1.55,1);
  surface(this.river,t,opening*.98);
  this.banks.forEach(({bank,side,chunks})=>{
   const foreground=side>0?reveal:0;
   bank.visible=(opening+rising+flip*(1-after))>.020;
   bank.position.set(direction*flip*1.31,opening*.49+rising*(five?1.47:2.18)-after*.81-reveal*(side>0?2.18:1.94),
    side*(.48+opening*1.16+rising*(five&&side<0?1.53:1.95)-flip*.78+reveal*(side>0?1.35:.54)));
   bank.rotation.set(side*(-opening*.34-rising*.62+flip*1.94),side*flip*.51,-direction*flip*.32);
   bank.scale.set(1,1-(side>0?.38:.24)*reveal,.91+rising*.52-.30*foreground);
   for(const {segment,x,i,k} of chunks){
    const fracture=(five?p(t,7.33+i*.025,8.24):p(t,4.84+i*.017,5.18))*life;
    segment.position.set(x+direction*fracture*(.42+i*.27),.11*Math.sin(k)+fracture*2.2*Math.abs(Math.sin(k+t)),Math.sin(k)*.16+side*fracture*.93);
    segment.rotation.set(fracture*Math.sin(k)*2.63,fracture*(i%3-1)*2.55,.08*Math.sin(k)+fracture*2.92);
    segment.scale.set(1-.68*fracture,1-.48*fracture,1-.63*fracture);
   }
  });
  const drift=five?ease(t,2.17,2.83)*(1-ease(t,7.32,7.8)):ease(t,1.75,2.1)*(1-ease(t,4.98,5.2));
  const spread=reveal*(1-ease(t,7.48,8.12));
  this.pebbles.forEach(({m,x,z,v,y,k,tilt,d,s},i)=>{
   const takeoff=five?2.04+d*.83:1.71+d*.47;
   const assembly=five?Math.max(crest(t,3.02,3.28,3.59),crest(t,4.13,4.39,4.64),crest(t,5.36,5.60,5.98)):crest(t,1.91,2.23,2.48);
   const force=five?Math.max(crest(t,3.29,3.44,3.7),crest(t,4.79,5,5.24),crest(t,6.60,7.05,7.40)):crest(t,2.58,2.86,3.22);
   const release=five?7.27+d*.35:4.68+d*.23;
   const fall=Math.max(0,t-release),raw=y*(.48+drift*.61)+force*1.15+fall*(2.86+d)-fall*fall*7.8;
   const bounced=raw<.13?Math.max(0,Math.sin(Math.min(1,(.13-raw)*.41)*Math.PI)*.79):0;
   const secondary=Math.sin(k+t*(1.13+d))*drift;
   const build=ease(t,takeoff,takeoff+.27),sink=1-ease(t,release+.47,release+.99);
   m.visible=build*sink*life>.022;
   m.position.set(x*(1-assembly*.82)+locX*.18+direction*(force*v+fall*(1.16+v))+Math.sign(x)*spread*1.46,
    Math.max(.09,raw)+bounced-(1-build)*1.43-spread*.39,
    z*(1-.63*assembly)+secondary*.58+fall*(i%2?1:-1)*v*.79+Math.sign(z)*spread*1.09);
   m.rotation.set(tilt+t*(.73+d*2.06)+fall*5, t*v+k+fall*2,d+force*2.84+fall*4.8);
   const scale=s*sink*(1-.49*spread);
   m.scale.set(scale*(.57+build*.62),scale*(.55+build*.83),scale*(.69+build*.79));
  });
  const periods=five?[[.97,1.60],[6.57,7.60]]:[[.78,1.78],[4.63,5.15]];
  for(const run of this.iceCrests)for(const {spike,side,i} of run){
   const u=i/12;
   const stage=t<periods[1][0]?periods[0]:periods[1];
   const born=stage[0]+u*(stage[1]-stage[0])*.82,grow=ease(t,born,born+.14),melt=ease(t,born+.24,born+.58);
   spike.visible=grow*(1-melt)>.012;
   spike.position.set(locX+(u-.36)*direction*6.5+direction*melt*.93,.08+grow*(.2+u*.64)+melt*.18,locZ+side*(.46+u*1.35+melt*.99));
   spike.rotation.set(side*(-.68-.53*melt),i*.65,-direction*(.46+.76*melt));
   spike.scale.set(.22+u*.31,(.30+u*.93)*grow*(1-melt*.87),.19+u*.19);
  }
  this.steps.forEach(({g,field},i)=>{
   const born=(five?1:.83)+i*(five?.071:.109),stamp=ease(t,born,born+.073)*(1-ease(t,born+1.0,born+2.3));
   const u=i/7;g.visible=stamp>.017;
   g.position.set(c.x-c.stageX+direction*u*RULES.cell*2,.156,locZ+(i%2?.49:-.49)+Math.sin(u*Math.PI)*.32);
   g.rotation.y=direction<0?Math.PI+.14:-.14;surface(field,t,stamp*.6);
  });
  this.vents.forEach((f,i)=>{
   f.group.position.set((i-1.5)*2.41,.11,(i%2?1:-1)*(.31+opening*.79));
   f.group.rotation.set(0,i*.79,(i%2?.94:1.36));
   drawFlame(f,t*1.42,opening*(.37+.28*Math.sin(t*6+i)**2),.46+opening*.35,.76);
  });
  this.faultLines.forEach((trail,i)=>{
   const side=i%2?1:-1,wave=(i-2.5)*.68;
   const strain=opening*.69+crest(t,4.72,4.91,5.2)*.69+crest(t,7.22,7.40,8.08)*.87;
   trail.trace((u,v)=>v.set(-5.91+u*11.81,.16+opening*.055,side*(.33+opening*.79)+Math.sin(u*15.2+i)*.22+wave*.16),
    .029+strain*.070,strain*life,t,i%3?.78:.29);
  });
  this.sky.forEach((trail,i)=>{
   const show=five?ease(t,.25,1.18)*life:0;
   const slash=crest(t,6.63,7.40,7.98);
   trail.trace((u,v)=>{
    const gap=ease(u,.44,.53)*slash;
    return v.set((u-.5)*14.25+(i-2)*.34,3.15+i*.32+Math.sin(u*8+t*1.45+i)*.37+gap*.59,-4.34+i*.22-gap*.62);
   },.17+show*.18,show*(.33+.22*slash),t,.94);
  });
  const tear=five?Math.max(crest(t,6.77,7.04,7.39)*.83,crest(t,7.33,7.41,7.81)):0;
  this.skyRips.forEach((r,i)=>drawClaw(r,t,tear*life,V(-direction*3.1,2.64+(i-2)*.16,-2.66+(i-2)*.60),direction,i,2.74,true));
  const impact=five?crest(t,7.25,7.40,8.18):crest(t,4.79,4.86,5.17);
  this.pressure.scale.set(1+impact*5.92,.4+impact*4.8,1);surface(this.pressure,t,impact*.78*life);
 }
}

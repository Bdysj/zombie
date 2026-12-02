import * as T from './three.js';
import {RULES,laneZ,seededRandom} from './config.js';
import {BALLOON_STARS,BALLOON_VERDICT} from './balloon-skill.js';
import {AIR_COLORS,AIR_QUALITY,AirInstances,AirRibbon,PressureScreen,airborneShatter} from './balloon-air.js';
import {BalloonModels} from './balloon-models.js';

const TAU=Math.PI*2;
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const ease=(t,a,b)=>T.MathUtils.smoothstep(t,a,b);
const clip=(t,a,b)=>T.MathUtils.clamp((t-a)/(b-a),0,1);
const lerp=T.MathUtils.lerp;
const dye=i=>AIR_COLORS[i%AIR_COLORS.length];
const ice=0xa6e7ff,white=0xfff1d9,red=0xff3149,gold=0xffc16b;
const peak=(t,a,b,c,d)=>ease(t,a,b)*(1-ease(t,c,d));
const fragments=[red,0xec5850,ice,gold,0xd9f7ff,0x86cd64,0x9b8277,0xd4b8ff,0xff86ad];

export class BalloonVFX{
 constructor(world){
  this.world=world;this.models=new BalloonModels();this.screen=new PressureScreen();
  this.active=new Map();this.bursts=[];this.hidden=new Set();this.point=V();this.position=V();
 }
 get quality(){return AIR_QUALITY[this.world.reduced?'still':this.world.quality];}
 create(cast){
  const root=new T.Group();this.world.scene.add(root);
  const q=this.quality,star=cast.star;
  const rng=seededRandom(293+cast.id*71);
  const random=Array.from({length:560},()=>Array.from({length:6},()=>rng()));
  const entry={cast,root,q,random,targets:new Map(),fleet:[],city:[],bridges:[],panels:[],ribbons:[],fields:[],jolts:new Map()};
  const latex=this.models.skin(root,red);
  const tether=new AirRibbon(gold,19);root.add(tether);
  const cloud=new AirInstances(new T.PlaneGeometry(2,2),'cloud',star>=4?q.clouds:18);
  const bubbles=new AirInstances(new T.PlaneGeometry(2,2),'bubble',star>=4?q.drift:54);
  const debris=new AirInstances(new T.PlaneGeometry(2,2),'shard',star>=4?q.debris:100);
  root.add(cloud,bubbles,debris);
  cloud.renderOrder=3;bubbles.renderOrder=5;debris.renderOrder=7;
  Object.assign(entry,{latex,tether,cloud,bubbles,debris});
  const n=[3,6,8,18,35][star-1];
  for(let i=0;i<n;i++){
   const cyclone=star===4&&i>=9;
   const tint=cyclone?[0x57ccff,0xffba73,0xeda5ff][(i-9)%3]:i>=27?0x8bcfff:i%3===0?gold:i%3===1?0x83d5ff:white;
   const trail=new AirRibbon(tint,q.segments);
   root.add(trail);this.world.bloom.mark(trail);entry.ribbons.push(trail);
  }
  for(let i=0;i<(star>=4?10:star===3?8:0);i++)entry.fields.push(this.models.field(root,i%3?ice:gold));
  if(star<=3){
   const count=[3,6,8][star-1];
   entry.shots=Array.from({length:count},(_,i)=>{
    const shot=this.models.skin(root,star===2?dye(i):ice,star===2?'latex':'bubble');
    shot.renderOrder=6;
    return shot;
   });
  }
  if(star===4){
   for(let i=0;i<12;i++)entry.fleet.push(this.models.hotAir(root,i));
   for(let i=0;i<6;i++)entry.fleet.push(this.models.ship(root,i));
   entry.bombs=Array.from({length:9},(_,i)=>this.models.skin(root,dye(i)));
  }
  if(star>=4){
   entry.gesture=new T.Group();root.add(entry.gesture);
   entry.arms=[-1,1].map(side=>{
    const arm=this.models.part(entry.gesture,'small',0x444948,0,0,0,.057,.2,.065);
    const hand=this.models.part(entry.gesture,'small',0x9aab77,0,0,0,.069,.089,.058);
    return {side,arm,hand};
   });
   const count=star===4?9:q.islands;
   entry.parachutes=Array.from({length:count},(_,i)=>this.models.parachute(root,i));
  }
  if(star===5){
   entry.capital=this.models.observatory(root);
   for(let i=0;i<q.islands;i++)entry.city.push(this.models.island(root,i));
   for(let i=0;i<q.ships;i++)entry.fleet.push(this.models.ship(root,i,true));
   for(const bridge of [[-4.5,2.8,-.4,-1.7],[1.7,2.83,-.38,4.05],[-3.6,2.96,1.81,-.24],[.46,2.92,1.92,3.40]]){
    const [x,y,z,to]=bridge;
    entry.bridges.push(this.models.bridge(root,V(x,y,z),V(to,y,z)));
   }
   const giant=entry.giant=this.models.skin(root,0xf51f3d);
   const dome=entry.dome=this.models.skin(root,0x83cafa,'bubble');
   dome.renderOrder=9;
   for(let i=0;i<9;i++)entry.panels.push(this.models.tornPanel(root,i,9));
   entry.glass=Array.from({length:q.fragments},(_,i)=>{
    const mesh=this.models.skin(root,dye(i),'bubble',this.models.geometries.flag);
    mesh.material.side=T.DoubleSide;mesh.renderOrder=8;
    return mesh;
   });
   this.world.bloom.mark(giant);
  }
  this.active.set(cast.id,entry);
  return entry;
 }
 drop(id){
  const e=this.active.get(id);
  for(const ribbon of [...e.ribbons,e.tether]){
   ribbon.geometry.dispose();ribbon.material.dispose();
  }
  for(const batch of [e.cloud,e.bubbles,e.debris]){
   batch.dispose();batch.geometry.dispose();batch.material.dispose();
  }
  this.models.clearGroup(e.root);this.active.delete(id);
 }
 clear(){
  this.restore();
  for(const id of this.active.keys())this.drop(id);
  for(const b of this.bursts){b.field.removeFromParent();b.field.material.dispose();}
  this.bursts=[];
 }
 dispose(){this.clear();this.models.dispose();this.screen.dispose();}
 restore(){for(const sprite of this.hidden)sprite.visible=true;this.hidden.clear();}
 cinematic(b){
  let state=null;
  for(const u of b.units){
   const c=u.balloonCast;
   if(!c||c.star<4)continue;
   const t=b.time-c.start;
   if(state&&c.star<state.star)continue;
   const five=c.star===5;
   state={star:c.star,clock:t,amount:five?peak(t,0,2.2,6.85,7.8):.53*peak(t,.1,1.1,3.8,4.5),
    horizon:five?.54*peak(t,.4,2.1,6.5,7.65):.25*peak(t,.1,.8,3.9,4.5),
    impact:this.world.reduced?0:clip(t,five?6.66:3.58,five?7.24:4.37),
    quiet:five&&t>=5.7&&t<6,
    zoom:this.world.reduced?0:(five?.17:.09)*peak(t,.18,1.1,five?7.0:4.03,five?7.95:4.5)};
  }
  if(state){
   state.lookUp=this.world.reduced?0:(state.star===5?.70:.25)*peak(state.clock,.55,1.82,state.star===5?6.21:3.44,state.star===5?7.78:4.45);
   state.resolution=this.world.reduced?.66:this.world.quality==='light'?.82:1;
  }
  return state;
 }
 get glowing(){return this.active.size>0;}
 update(b,events){
  const live=new Set(),jolts=events.filter(event=>event.type==='balloonJolt');
  for(const e of this.active.values()){
   for(const event of jolts)if(event.castId===e.cast.id)for(const target of event.targets)e.jolts.set(target.id,event.at);
  }
  for(const u of b.units){
   const cast=u.balloonCast;
   if(!cast)continue;
   live.add(cast.id);
   const e=this.active.get(cast.id)??this.create(cast);
   e.cast=cast;
   const t=Math.max(0,b.time-cast.start);
   this.pose(e,u,t);
   if(cast.star<=3)this.small(e,t);
   else if(cast.star===4)this.fleet(e,t);
   else this.sky(e,t);
   if(cast.star>=3)this.suspendPlants(e,b,t);
   if(cast.star>=4)this.parachutes(e,t);
   this.particles(e,t);
  }
  for(const id of this.active.keys())if(!live.has(id))this.drop(id);
  const activeBudget=this.world.reduced?35:75;
  for(const event of events){
   if(!['balloonImpact','balloonVerdict','balloonPop'].includes(event.type))continue;
   for(const target of event.targets??[event]){
    if(this.bursts.length>=activeBudget)break;
    const field=this.models.field(this.world.scene,event.index%2?gold:ice);
    field.position.set(target.x,.13,laneZ(target.lane));
    this.bursts.push({field,at:event.at,star:event.star??1,id:target.id});
   }
  }
  this.bursts=this.bursts.filter(({field,at,star})=>{
   const age=b.time-at,life=star===5?.76:.50;
   if(age>=life){field.removeFromParent();field.material.dispose();return false;}
   const p=clip(age,0,life),r=(star===5?2.1:star>=3?1.65:1.06)*(.26+.9*Math.sqrt(p));
   field.scale.set(r,r*.74,1);
   const uniforms=field.material.uniforms;
   uniforms.alpha.value=(1-p)**2*(star>=3?1.8:1.35);uniforms.clock.value=age*2;uniforms.stress.value=1-p;
   return true;
  });
 }
 pose(e,unit,t){
  const {cast,latex,tether}=e,actor=this.world.actors.entries.get(unit.id);
  const star=cast.star,z=laneZ(cast.lane),direction=cast.direction;
  const finish=BALLOON_STARS[star-1].duration;
  const lift=peak(t,0,star===1?.20:.48,finish-.47,finish);
  const returning=star===5?clip(t,7,8):0;
  const held=star===5?Math.min(t,5.7):t;
  const motion= this.world.reduced?.38:1;
  const altitude=lift*(star===5?2.25:star===4?1.56:star===3?1.2:.58);
  const corkscrew=returning?Math.sin(returning*TAU*2)*Math.sin(returning*Math.PI):0;
  const ring=star===4?peak(t,2.17,2.98,3.53,4.29):0;
  const sx=lerp(cast.x,Math.sin(t*6)*.49,ring)+direction*.34*Math.sin(held*4)*lift+corkscrew*.60*motion;
  const sz=z+ring*.78+returning*Math.sin(returning*TAU*2+.6)*.44*motion;
  const sy=(unit.almanacFlying?.32:0)+altitude+ring*.98+corkscrew*.31*motion;
  const alarm=star===5?peak(t,5.54,5.76,6.04,6.20):0;
  if(actor?.sprite.visible){
   actor.sprite.position.x+=sx-cast.x;actor.sprite.position.y+=sy-(unit.almanacFlying?.32:0);
   actor.sprite.position.z+=sz-z;
   actor.sprite.rotateZ((Math.sin(held*6)*lift*.16+returning*TAU*2)*motion);
   actor.sprite.scale.y*=1+lift*.08*Math.sin(held*8)-alarm*.14;
   actor.sprite.scale.x*=1+alarm*.10;
   actor.sprite.rotateZ(alarm*.08*Math.sin(t*38)*motion);
  }
  if(e.gesture){
   const open=star===4?peak(t,.08,.23,.64,.83):0,pose=open+alarm;
   e.gesture.visible=pose>.12;
   e.gesture.position.set(sx,sy+.045,sz+.10);
   e.gesture.scale.setScalar(.85+.15*pose);
   for(const {side,arm,hand} of e.arms){
    const reach=side*(.15+open*.29),height=.48+alarm*.30;
    hand.position.set(reach,height,.08);
    arm.position.set(lerp(side*.12,reach,.47),lerp(.35,height,.47),.02);
    arm.scale.y=Math.hypot(reach-side*.12,height-.35)*.64;
    arm.rotation.z=-Math.atan2(reach-side*.12,height-.35);
    hand.rotation.z=-side*(.15+open*.83);
   }
  }
  const inflation=peak(t,0,star>=4?.68:.24,star===5?5.67:finish-.42,star===5?6.13:finish);
  const radius=.21+inflation*[.23,.27,.35,.62,.78][star-1];
  const strain=inflation*(.70+.30*Math.sin(held*18));
  const x=sx-direction*(.12+.20*inflation), y=sy+.83+radius*1.27, bz=sz-.14;
  e.nozzle=V(x,y-radius*.94,bz);
  latex.position.set(x,y,bz);
  const deflate=star===5&&t>=6?lerp(1,.60,clip(t,6,6.8))+returning*.34:1;
  latex.scale.set(radius*(1+.12*strain)*deflate,radius*(1.24-.13*strain)*deflate,radius*deflate);
  latex.material.uniforms.clock.value=held;latex.material.uniforms.stress.value=inflation*1.28;
  latex.visible=!(star===5&&t>=6.14&&t<7);
  tether.trace((p,out)=>{
   const from=sy+.59,to=e.nozzle.y;
   out.set(lerp(sx+direction*.09,x,p)+Math.sin(p*Math.PI)*.12*Math.sin(held*11),
    lerp(from,to,p)-.07*Math.sin(p*Math.PI),lerp(sz+.04,bz,p));
  },.020,latex.visible?.93:0,held,.12);
 }
 small(e,t){
  const {cast,shots,nozzle,ribbons}=e,z=laneZ(cast.lane),d=cast.direction;
  const star=cast.star,s=BALLOON_STARS[star-1];
  for(const [i,shot] of shots.entries()){
   const target=cast.targets[i%cast.targets.length];
   const x=target?.x??cast.x+d*2.8,tz=laneZ(target?.lane??cast.lane);
   const hit=s.hits[star===3?0:i][0],start=star===1?hit-.28:star===2?.66+i*.12:.14+i*.026;
   const flight=p=>{
    const lerped=clip(p,start,hit),travel=lerped**1.45;
    const sway=Math.sin(travel*Math.PI);
    const angle=i/6*TAU+clip(p,0,.66)*TAU*2,radius=lerp(.17,1.29,ease(p,0,.51));
    const fromX=nozzle.x+(star===2?Math.cos(angle)*radius:0);
    const fromY=nozzle.y+(star===2?.33*Math.sin(angle*2)+.21:0);
    const fromZ=nozzle.z+(star===2?Math.sin(angle)*radius*.62:0);
    const rise=star===1?.83+i*.13:star===2?.88:1.05;
    return this.point.set(lerp(fromX,x,travel),lerp(fromY,.52,travel)+sway*rise,
     lerp(fromZ,tz,travel)+sway*Math.sin(travel*TAU+i)*(star===1?.12:.57));
   };
   const spawn=star===2?.025+i*.013:start,collapse=star===3?.19:.18;
   const fade=peak(t,spawn,spawn+.065,hit,hit+collapse);
   shot.visible=fade>.002;
   if(shot.visible){
    shot.position.copy(flight(Math.min(t,hit)));
    const contact=star===2?peak(t,hit-.15,hit-.05,hit-.024,hit+.06):0;
    shot.position.y+=star===2?Math.abs(Math.sin(clip(t,hit-.025,hit+.18)*TAU))*.38*(1-clip(t,hit,hit+.18)):0;
    const r=(star===1?.20:star===2?.24+i*.023:.40)*fade;
    shot.scale.set(r*(1+.34*contact),r*(1.18-.69*contact),r*(1+.29*contact));
    shot.material.uniforms.clock.value=t;shot.material.uniforms.stress.value=.52+contact;
   }
   ribbons[i].trace((p,out)=>{
    if(star===2&&t<start){
     const from=e.nozzle,tip=flight(t);
     out.copy(from).lerp(tip,p);
     out.y-=Math.sin(p*Math.PI)*.25*(1-ease(t,0,.66));
     out.z+=Math.sin(p*Math.PI*2+t*12)*.065;
    }else out.copy(flight(t-((1-p)*(star===1?.23:.29))));
   },star===1?.12:.075,fade*.97,t,star===2?.62:.20);
  }
  if(star===3)for(const [i,mesh] of e.fields.entries()){
   const target=cast.targets[i];mesh.visible=!!target;
   if(target)this.field(mesh,target.x,laneZ(target.lane),.93, .45*peak(t,.05,.6,2.56,2.9),t,clip(t,2.21,2.66));
  }
 }
 field(mesh,x,z,r,opacity,t,pressure=0){
  mesh.visible=opacity>.002;mesh.position.set(x,.135,z);mesh.scale.set(r,r*.8,1);
  const u=mesh.material.uniforms;u.alpha.value=opacity;u.clock.value=t;u.stress.value=pressure;
 }
 fleetPoint(e,i,t,out){
  const {cast}=e,z=laneZ(cast.center),d=cast.direction,index=i%6,angle=i/18*TAU;
  const along=(index-2.5)*2.1;
  const x0=along+(i%3-1)*.48,z0=z+((i%3)-1)*1.40+Math.cos(angle)*1.15;
  const fly=clip(t,.79+(i%6)*.051,1.79+(i%6)*.046),orbit=clip(t,2,3.5),crash=clip(t,3.5,4.46);
  const crossX=x0*Math.cos(fly*Math.PI)+Math.sin(fly*TAU+angle)*fly*2.45*d;
  const crossY=lerp(3.4+(i%4)*.53,.66+(i%4)*.19,Math.sin(fly*Math.PI)**2)+Math.sin(fly*TAU+angle)*fly*.48;
  const crossZ=z0+Math.sin(fly*TAU+angle)*fly*1.38;
  const a=angle+orbit*TAU*2.9,r=lerp(3.7,1.4,ease(t,2.72,3.5));
  const ty=lerp(.91+(i%5)*.71,1.73+(i%5)*.55,orbit);
  out.set(lerp(x0,crossX,ease(t,.76,.95)),lerp(-.8,crossY,ease(t,.02,.79)),lerp(z0*1.19,crossZ,ease(t,.02,.79)));
  out.lerp(this.position.set(Math.cos(a)*r,ty,z+Math.sin(a)*r*.62),ease(t,1.84,2.41));
  out.x+=Math.cos(a)*crash*(i%2?4.1:2.7);out.z+=Math.sin(a)*crash*3.4;
  out.y=lerp(out.y,.24,crash**1.22)+Math.sin(crash*Math.PI)*.37;
  return out;
 }
 fleet(e,t){
  const {cast}=e,z=laneZ(cast.center);
  const reveal=peak(t,0,.43,4.13,4.5),crash=clip(t,3.50,4.42);
  for(const [i,asset] of e.fleet.entries()){
   this.fleetPoint(e,i,t,asset.root.position);
   const squash=1-ease(t,3.5,3.85);
   asset.root.scale.setScalar(reveal*(i<12?1.05:1.14));
   asset.root.rotation.set(.17*Math.sin(t*8+i)+crash*i*.23,
    Math.sin(t*5+i)*.56+(i%2)*Math.PI,Math.sin(t*8+i)*.35+crash*i*.45);
   if(i<12){
    asset.bag.scale.set(.46*(.44+.56*squash),.55*(.24+.76*squash),.46*(.40+.60*squash));
    asset.flag.rotation.x=t*7+i;
   }
   asset.bag.material.uniforms.clock.value=t;
   asset.bag.material.uniforms.stress.value=.58+.56*(1-squash);
   this.spin(asset,t*(18+i%6));
   if(i<9)e.ribbons[i].trace((p,out)=>this.fleetPoint(e,i*2,t-.42*(1-p),out),
    i%3?.09:.15,peak(t,.63,1.10,4.02,4.48)*.79,t,.76);
  }
  for(const [i,bomb] of e.bombs.entries()){
   const drop=clip(t,1.03+i*.088,1.52+i*.088);
   bomb.visible=drop>0&&drop<1;
   const x=(i%3-1)*3.48+.34*Math.sin(i),height=lerp(3.6,.18,drop**2)+Math.max(0,Math.sin((drop-.65)*17))*.36*ease(drop,.65,.78);
   bomb.position.set(x,height,z+(Math.floor(i/3)-1)*1.04);
   const squeeze=ease(drop,.67,.82)*(1-ease(drop,.84,1));
   bomb.scale.set(.24*(1+.59*squeeze),.32*(1-.62*squeeze),.25);
  }
  const merge=ease(t,3.09,3.49);
  for(let i=9;i<e.ribbons.length;i++){
   const axis=(i-9)%3,k=Math.floor((i-9)/3);
   const exchange=ease(t,2.52,3.17)*Math.PI;
   const initial=(axis-1)*3.66;
   const x=(initial*Math.cos(exchange)+Math.sin(t*5+axis*TAU/3)*.56)*(1-merge);
   const fz=z+(initial*Math.sin(exchange)*.37+(axis-1)*.75)*(1-merge);
   this.funnel(e.ribbons[i],x,fz,t,3.9+merge*.52,lerp(1.49,2.79,merge),k/3+axis*.28,
    peak(t,1.80,2.23,3.54,4.06)*(merge>.90&&axis>0?.25:.82));
  }
  for(let i=0;i<e.fields.length;i++){
   const phase=clip(t,3.48+i*.043,4.46);
   this.field(e.fields[i],(i%3-1)*1.87,z+(i%3-1)*.7,.5+phase*(4.3+i*.40),
    Math.sin(phase*Math.PI)**1.08*(i<4?1.52:.33),t+i*.17,.72);
  }
 }
 spin(asset,t){for(const [i,prop] of asset.props.entries())prop.rotation.z=t*(i%2?-1:1)+i;}
 funnel(ribbon,x,z,t,height,radius,phase,opacity){
  ribbon.trace((p,out)=>{
   const a=p*TAU*2.27+phase*TAU-t*7.8,r=radius*(.22+.79*p**1.45);
   out.set(x+Math.cos(a)*r+p*.44*Math.sin(t*4+phase),.12+height*p,z+Math.sin(a)*r*.71);
  },.075+radius*.036,opacity,t,.64);
 }
 sky(e,t){
  const locked=Math.min(t,5.7),gather=ease(t,4,5.44),critical=ease(t,5.16,5.70);
  const breakage=clip(t,6,7.62),after=ease(t,7.16,7.94);
  const reveal=ease(t,1,2.22),wild=peak(t,2.38,3.52,4.14,5.17);
  const [centerX,centerY,centerZ]=[.10,3.54+critical*.13,-.36];
  const giantSize=lerp(.58,1.59,ease(t,1.15,2.35))+gather*.91;
  const cityMove=(asset,i,ship=false)=>{
   const random=e.random[i+(ship?38:7)], [r,a,depth,spin]=random;
   const tier=i%4,side=i%2?-1:1;
   const baseX=side*(ship?.45:1.84)+(r-.5)*(ship?12.6:10.7);
   const baseZ=lerp(-4.4,3.9,depth),baseY=1.93+tier*.45+baseZ*.51;
   const theta=a*TAU+locked*(ship?1.1:.62);
   const x=baseX+wild*Math.cos(theta)*1.72;
   const z=baseZ+wild*Math.sin(theta)*1.13;
   const y=baseY+.22*Math.sin(locked*2.7+i)+wild*.47*Math.cos(theta);
   const late=clip(t,6+a*.23,7.48+r*.14);
   const orbit=theta-locked*gather*.8;
   asset.root.position.set(
    lerp(x,centerX+Math.cos(orbit)*(1.4+2.2*r),gather*.92)+side*late**.67*(3.2+spin*3.1),
    lerp(y,centerY+Math.sin(orbit)*1.1,gather*.85)-breakage**1.65*(3.4+2.2*depth),
    lerp(z,centerZ+Math.sin(orbit)*(1.6+depth),gather*.87)+late*(a-.50)*5.1);
   const show=ease(t,1+(i%6)*.047,1.82+(i%6)*.083);
   asset.root.visible=i<(ship?this.quality.ships:this.quality.islands)&&show*(1-after)>.002;
   asset.root.scale.setScalar(show*(ship?.44+.66*r:.42+.53*r)*(1-after)*(1+.06*wild));
   asset.root.position.y-=1.4*(1-reveal);
   asset.root.rotation.set(.12*Math.sin(locked*2+i)+late*TAU*(1+spin),theta*.31+late*side*2.4,.10*Math.cos(locked*2+i)+late*side*2.6);
   asset.bag.material.uniforms.clock.value=locked;
   asset.bag.material.uniforms.stress.value=.36+gather*.68;
   this.spin(asset,locked*(wild*11+16+i%5)+(t>=6?breakage*9:0));
   if(asset.rock){
    asset.rock.position.set(.23+late*side*2.3,-.59-late*2.6,.04+late*.64);
    asset.rock.rotation.set(late*4.4,late*2.1,late*3.2);
   }
  };
  for(const [i,island] of e.city.entries())cityMove(island,i);
  for(const [i,ship] of e.fleet.entries())cityMove(ship,i,true);
  const city=e.capital;
  city.root.position.set(-.28+breakage*1.2,2.28-1.49*(1-reveal)-breakage**1.3*4.2,1.31);
  city.root.scale.setScalar(reveal*(1-after));
  city.root.rotation.z=.05*Math.sin(locked*2)+breakage*1.74;
  this.spin(city,locked*(8+wild*20)+breakage*9);
  city.bag.material.uniforms.clock.value=locked;
  for(const [i,bridge] of e.bridges.entries()){
   const tear=ease(t,2.7+i*.21,3.34+i*.21);
   bridge.scale.set(reveal*(1-after),reveal*(1-after),reveal*(1-after));
   bridge.rotation.x=tear*1.5+breakage*3;
   bridge.rotation.z=.09*Math.sin(locked*3+i)+tear*(i%2?-.85:.76)+breakage*2;
   for(const rope of bridge.userData.ropes)rope.visible=tear<.82;
   for(const [j,{plank,y,z}] of bridge.userData.deck.entries()){
    const drift=tear*tear*(.22+.14*Math.sin(j*4+1))+breakage*(.88+.7*Math.sin(j+1));
    plank.position.y=y-drift;plank.position.z=z+drift*.61*Math.cos(j);
    plank.rotation.set(drift*3.1,drift*.9,drift*Math.sin(j+2)*2.6);
   }
  }
  e.giant.visible=t>1.12&&t<6.045;
  e.giant.position.set(centerX,centerY+.64*critical,centerZ);
  e.giant.scale.set(giantSize*1.18*reveal,giantSize*reveal*(1+.05*Math.sin(locked*9)),giantSize*1.03*reveal);
  e.giant.material.uniforms.clock.value=locked;e.giant.material.uniforms.stress.value=.52+critical*1.85+gather*.50;
  const envelope=peak(t,3.70,5,6.04,6.43);
  e.dome.visible=envelope>.002;
  e.dome.position.set(0,2.42,-.10);
  e.dome.scale.set(lerp(4.4,8.3,gather),lerp(2.3,4.5,gather),lerp(2.1,5.8,gather));
  e.dome.material.uniforms.alpha.value=envelope*(.68+.44*critical);
  e.dome.material.uniforms.clock.value=locked;e.dome.material.uniforms.stress.value=gather*1.35+critical*.75;
  for(const [i,panel] of e.panels.entries()){
   const r=clip(t,6.01+i*.006,6.8+i*.02),a=i/e.panels.length*TAU;
   panel.visible=r>0&&r<1;
   panel.position.copy(e.giant.position);
   panel.position.x+=Math.cos(a)*r*4.4;panel.position.z+=Math.sin(a)*r*4.1;
   panel.position.y+=r*1.2-4.0*r*r;
   panel.scale.copy(e.giant.scale).multiplyScalar(1-.91*r);
   panel.rotation.set(r*Math.sin(a)*4.4,r*2.2,r*Math.cos(a)*5.1);
   panel.material.uniforms.clock.value=t;panel.material.uniforms.stress.value=1.76*(1-r);panel.material.uniforms.curl.value=Math.sin(Math.PI*r)*2.2;
  }
  for(const [i,glass] of e.glass.entries()){
   const [a0,height,r,scale,twist,lag]=e.random[i+83],a=a0*TAU;
   const p=clip(t,6.10+lag*.37,7.27+lag*.44);
   glass.visible=p>0&&p<1&&i<this.quality.fragments;
   const radius=(2.3+r*5.9)*(.61+p*.45);
   glass.position.set(Math.cos(a)*radius,lerp(1.9+height*3.65,-.75,p**1.8),Math.sin(a)*radius*.67);
   glass.scale.setScalar((.13+scale*.55)*Math.sin(p*Math.PI)**.57);
   glass.rotation.set(twist+p*8,twist+p*5,a+p*7);
   glass.material.uniforms.alpha.value=(1-p)*1.5;
   glass.material.uniforms.clock.value=t;glass.material.uniforms.stress.value=.8;
  }
  this.skyFlows(e,t,locked,gather,critical,centerY);
 }
 skyFlows(e,t,locked,gather,critical,centerY){
  const liftoff=peak(t,.27,1.16,3.90,5.65),building=peak(t,.73,2.6,5.79,6.06);
  const released=peak(t,6.015,6.16,6.58,7.10);
  const collapse=clip(t,6.01,6.88);
  const clearTargets=peak(t,6.28,6.61,BALLOON_VERDICT+.19,7.38);
  for(let i=0;i<9;i++){
   const trail=e.ribbons[i],height=(i%3)*1.36;
   trail.trace((p,out)=>{
    const angle=i/9*TAU+p*TAU*(.72+(i%3)*.31)+locked*(i%2?-1:1)*(1.7+i%3*.49);
    const r=(6.5+(i%4)*.45)*(1-.52*gather)*(1+.54*collapse);
    out.set(Math.cos(angle)*r,(.48+height)+(p-.5)*1.6+Math.sin(angle*2)*.54+gather*.77,
     Math.sin(angle)*r*.61);
   },.09+i%3*.039,(liftoff*.27+building*.38)*(.76+.24*Math.sin(locked*3+i)),locked,.83);
  }
  for(let i=9;i<18;i++){
   const trail=e.ribbons[i],axis=(i-9)%3,k=Math.floor((i-9)/3);
   const retreat=clip(t,6.16+(axis)*.15,6.86+axis*.05);
   const r=lerp(1.61,2.96,gather)*(1-.54*retreat);
   const x=(axis-1)*lerp(4.12,2.70,gather)+Math.sin(locked*1.7+axis)*.40;
   const z=(axis-1)*.77;
   const wind=peak(t,2.44,3.02,5.68,6.1);
   const sinking=peak(t,6.10+axis*.12,6.24+axis*.12,6.71,6.99);
   this.funnel(trail,x,z,t>=6?t:locked,(4.63+gather*.77)*(1-.87*retreat),r,k/3+axis*.25,
    wind*.64+sinking*.66*(1-.68*clearTargets));
  }
  for(let i=18;i<24;i++){
   const trail=e.ribbons[i],index=i-18,cone=index>2;
   const impact=clip(t,6.13+index*.038,6.88+index*.069);
   trail.trace((p,out)=>{
    const a=p*TAU*(cone?1.05:2.83)+index*TAU/6-(t-6)*15.2;
    const r=cone?(.65+impact*5.65)*(1+.20*Math.sin(p*TAU)):
     .14+p*(.62+impact*.81)+.14*Math.sin(a*1.9);
    const descent=lerp(lerp(centerY,.19,impact),.16,clearTargets);
    out.set(Math.cos(a)*r,cone?descent+Math.sin(a)*lerp(.52,.07,clearTargets):
     centerY+.59+p*(7.3+index*.57)*(1-.70*collapse),Math.sin(a)*r*.69-.34);
   },lerp(cone?.22+impact*.14:.23,cone?.061:.13,clearTargets),
   released*(cone?Math.sin(Math.PI*impact):1)*(1-.80*clearTargets)*this.world.flashScale,t,cone?.32:.20);
  }
  for(let i=24;i<27;i++){
   const trail=e.ribbons[i],phase=i-24,crack=peak(t,4.2+i%3*.15,5.66,6.12,6.43);
   trail.trace((p,out)=>{
    const a=(phase*.39-.12)+p*TAU*.86;
    const zig=.14*Math.sin(p*168+phase*2)+.12*Math.cos(p*63+.89);
    const r=6.7+zig*3.2;
    out.set(Math.cos(a)*r,2.3+Math.sin(a)*2.6+zig,Math.sin(p*7+phase)*2.8+zig);
   },.020+critical*.030,crack*(.32+critical*.56),locked,.30);
  }
  for(let i=27;i<35;i++){
   const trail=e.ribbons[i],n=i-27,phase=n*TAU/8;
   const wall=n>=4,seed=Math.floor(locked*8),branch=n%2,band=clip(t,6.25+(n-4)*.045,BALLOON_VERDICT+(n-4)*.036);
   const surge=wall?Math.sin(band*Math.PI)*released:peak(t,4.37,5.16,6.03,6.23)*(.26+.74*Math.sin(seed*3.91+i)**6);
   trail.trace((p,out)=>{
    if(wall){
     const x=(p-.5)*17*lerp(.55,1.06,band);
     const swell=Math.cos(Math.PI*x/17)*Math.sin(band*Math.PI);
     out.set(x,lerp(lerp(4.8,.18,band)+swell*.72,.15+swell*.09,clearTargets),
      Math.sin(x*.31+phase)*.69+lerp(-1.0,2.5,band));return;
    }
    const distance=1.5+p*(2.3+branch),zig=Math.sin(Math.floor(p*17)*3.38+n)*.25;
    out.set(Math.cos(phase)*distance+zig,3.5+p*Math.sin(phase)*1.7+zig,Math.sin(phase)*distance*.88+p*.82);
   },wall?lerp(.28,.057,clearTargets):.023,
   surge*(wall?(1-.75*clearTargets)*this.world.flashScale:.83),locked,wall?.29:.18);
  }
  for(const [i,field] of e.fields.entries()){
   const wave=clip(t,BALLOON_VERDICT+i*.027,7.52+i*.021);
   const wash=Math.sin(Math.PI*wave)**1.15;
   const swell=peak(t,.12+i*.085,.48+i*.10,4.98,6.64);
   const x=i<5?0:(i%3-1)*3.73,z=i<5?(i-2)*1.31:(i%4-1.5)*1.87;
   this.field(field,x,z,wave>0?lerp(.35,12.6,wave):3.1+swell*1.42,
    wave>0?wash*(i<5?1.4:.86):swell*.40,locked+(i*.15),wave>0?1-wave:critical);
  }
 }
 parachutes(e,t){
  const five=e.cast.star===5;
  const now=five?Math.min(t,5.7):t,breakage=clip(t,five?6:3.5,five?7.6:4.5);
  for(const [i,item] of e.parachutes.entries()){
   const [r,a,h,d]=e.random[330+i], angle=a*TAU+now*(five?1.37:2.7);
   const show=five?peak(t,1.25+r*.32,1.87+r*.32,7.23,7.83):peak(t,1.58+r,2.04+r,3.95,4.45);
   const squeeze=five?ease(t,3.9,5.53):ease(t,2.72,3.50);
   item.root.visible=show>.002&&i<(five?this.quality.islands:9);
   const radius=lerp(2.6+d*4.65,1.1+d*2.85,squeeze)+breakage*4.2;
   item.root.position.set(Math.cos(angle)*radius,(.78+h*3.82)*(1-.82*breakage)+.32*Math.sin(now*2+i),
    laneZ(e.cast.center)+Math.sin(angle)*radius*.63);
   item.root.scale.setScalar((.48+h*.65)*show);
   item.root.rotation.set(Math.sin(now*4+i)*.26+breakage*3.5,angle,Math.sin(now*6+i)*.29+breakage*5.1);
   item.canopy.scale.y=.22*(1-.62*breakage)+.04*Math.sin(now*8+i);
  }
 }
 suspendPlants(e,b,t){
  const star=e.cast.star,five=star===5,fleet=star===4;
  const until=five?BALLOON_VERDICT:fleet?4.30:2.65;
  const targets=five?e.cast.rite.targets:e.cast.liftTargets??e.cast.targets;
  const units=new Map(b.units.map(unit=>[unit.id,unit]));
  const wobbleTime=five?Math.min(t,5.7):t;
  for(const [i,mark] of targets.entries()){
   const unit=units.get(mark.id),actor=this.world.actors.entries.get(mark.id);
   const locked=five?unit?.finaleLock?.rite===e.cast.id:unit?.hp>0;
   let copy=e.targets.get(mark.id);
   if(!copy&&actor?.sprite.visible&&locked){
    const root=new T.Group();e.root.add(root);
    const bubble=this.models.skin(root,ice,'bubble');
    bubble.renderOrder=6;
    const source=actor.sprite,material=new T.MeshBasicMaterial({
     map:source.material.map,transparent:true,alphaTest:.06,side:T.DoubleSide,depthWrite:false,fog:false,toneMapped:false
    });
    const whiteout={value:0},shatterCut={value:0};
    material.onBeforeCompile=shader=>{
     Object.assign(shader.uniforms,{whiteout,shatterCut});
     shader.fragmentShader='uniform float whiteout,shatterCut;\n'+shader.fragmentShader.replace('#include <map_fragment>',
      `#include <map_fragment>\n${airborneShatter}\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.96,1.),whiteout);`);
    };
    material.customProgramCacheKey=()=> 'floating-plant';
    const sprite=new T.Mesh(source.geometry.clone(),material);root.add(sprite);sprite.renderOrder=5;
    sprite.userData.uniqueMaterial=true;sprite.userData.uniqueGeometry=true;
    const seal=this.models.field(e.root,ice);seal.position.z=laneZ(mark.lane);
    const line=five?new AirRibbon(ice,22):null;
    if(line){e.root.add(line);line.userData.uniqueMaterial=true;line.userData.uniqueGeometry=true;}
    copy={root,bubble,sprite,whiteout,shatterCut,seal,line,height:actor.height};e.targets.set(mark.id,copy);
   }
   if(!copy)continue;
   const {root,bubble,sprite,whiteout,shatterCut,seal,line,height}=copy;
   const phase=i*.86,lift=five?ease(t,2.44,3.71):fleet?ease(t,1.28,1.72):ease(t,.52+i*.012,.92+i*.019);
   const drop=five?ease(t,6.50,until):ease(t,fleet?3.79:2.15,until);
   const leave=clip(t,until,until+(five?.51:.23));
   const broken=five&&e.cast.executed&&t+1e-8>=until;
   const above=lift*(1-drop)*(five?1.10+.38*Math.sin(phase):fleet?.82+.24*Math.sin(phase):1.58+.35*Math.sin(phase));
   const x=(five?mark.x:unit?.x??mark.x),z=laneZ(five?mark.lane:unit?.lane??mark.lane);
   root.visible=locked&&lift>.012||broken&&leave<1;
   this.field(seal,x,z,.62+lift*.32,(1-drop)*(five?.57*ease(t,0,.47):lift*.49),wobbleTime+phase,drop);
   root.position.set(x+above*Math.sin(wobbleTime*5+phase)*.12,.10+above+leave*.92,z);
   const joltAt=e.jolts.get(mark.id)??-100,jolt=1-clip(b.time,joltAt,joltAt+.28);
   root.rotation.set(.11*above*Math.sin(wobbleTime*4),0,above*.25*Math.sin(wobbleTime*5+phase)+jolt*.14*Math.sin(b.time*80+phase));
   const source=actor?.sprite;
   if(root.visible&&locked&&source?.visible){
    sprite.material.map=source.material.map;
    sprite.geometry.attributes.uv.copy(source.geometry.attributes.uv);sprite.geometry.attributes.uv.needsUpdate=true;
    sprite.scale.copy(source.scale);sprite.position.copy(source.position);sprite.quaternion.copy(source.quaternion);
    this.hidden.add(source);source.visible=false;
   }
   const r=(.49+height*.23)*(.80+.20*lift);
   const squeeze=peak(t,until-.25,until-.04,until-.013,until+.09);
   bubble.position.y=height*.49;
   bubble.scale.set(r*(1+.47*squeeze),r*(1.18-.69*squeeze),r*(1+.38*squeeze));
   bubble.visible=!broken&&leave<=0;
   const strain=five?peak(t,3.89,5.66,6.69,until):lift;
   bubble.material.uniforms.clock.value=wobbleTime;
   bubble.material.uniforms.alpha.value=lift*(.78+.19*squeeze)*(five?1-.48*ease(t,6.52,until):1);
   bubble.material.uniforms.stress.value=strain+squeeze;
   whiteout.value=(five?Math.max(.42*ease(t,until-.09,until+.07),jolt*.56):.13*lift)*this.world.flashScale;
   shatterCut.value=broken?.12+.88*leave:0;
   sprite.material.opacity=1-leave;
   if(five&&line){
    const grip=peak(t,4.0,4.86,6.51,until);
    line.trace((p,out)=>{
     const wave=Math.sin(p*Math.PI)*Math.sin(p*11+wobbleTime*4+phase);
     out.set(lerp(x,0,p)+wave*.47,lerp(root.position.y+height,3.95,p)+wave*.31,lerp(z,-.34,p));
    },.028,grip*.61,wobbleTime,.64);
   }
  }
 }
 particles(e,t){
  const {cast,random,cloud,bubbles,debris}=e,q=this.quality;
  const star=cast.star,five=star===5,major=star>=4,z=laneZ(cast.center);
  const now=five?Math.min(t,5.7):t;
  const rupture=five?6:3.5;
  const fade=1-ease(t,five?7.25:4.02,five?8:4.5);
  const reveal=five?peak(t,6.35,6.67,6.84,7.21):0;
  cloud.count=0;bubbles.count=0;debris.count=0;
  for(let i=0;i<Math.min(cloud.limit,q.clouds);i++){
   const [r,a,h,s,b,f]=random[i+16];
   if(major){
    const change=peak(t,.14,.83,rupture-.2,rupture+.09);
    const surge=clip(t,rupture+i%7*.027,rupture+(five?.84:.73)+i%7*.09);
    const sink=Math.sin(surge*Math.PI);
    const inward=five?ease(t,4,5.55):ease(t,2.1,3.5);
    const angle=a*TAU+now*(i%2?.55:-.51),radius=lerp(4.8+r*4.0,1.4+r*4.6,inward);
    const parting=five?peak(t,.87,1.31,2.27,3.33):0;
    const cx=Math.cos(angle)*(radius+surge*3.4)+Math.sign(Math.cos(angle))*parting*(.78+s*.83);
    const cz=z+Math.sin(angle)*radius*(five?.67:.40);
    const y=lerp((h*h)*4.5+.74,.10,surge**1.43);
    const size=(1.23+s*(five?2.18:1.73))*(.73+.41*sink);
    cloud.put(cx,y,cz,size,size*(.37+h*.15),1,b<.31?0xb5c7eb:white,
     fade*(.32*change+.71*sink)*(1-.60*reveal),-.59,surge*.34,f*.64-.32);
   }else{
    const hits=BALLOON_STARS[star-1].hits,pair=hits[i%hits.length],mark=cast.targets[i%cast.targets.length];
    const age=clip(t,pair[0]+a*.10,pair[0]+.65+b*.10);
    const pulse=Math.sin(age*Math.PI);
    if(mark)cloud.put(mark.x+(r-.5)*age*2.3,.30+age*h,laneZ(mark.lane)+(s-.5)*age*1.7,
     .27+age*.73,.18+age*.33,1,white,pulse*.67,-.59);
   }
  }
  for(let i=0;i<Math.min(bubbles.limit,q.drift);i++){
   const [r,a,h,s,b,f]=random[i];
   const angel=a*TAU+(i%3===0?-.66:.71)*now;
   const shock=major?clip(t,rupture+(1-h)*.42,rupture+(1-h)*.42+.51):0;
   const reveal=major?ease(t,r*.94,r*.94+.55):peak(t,.08,.54,star===3?2.29:.67,star===3?2.94:1.92);
   const sweep=major?lerp(2.8+r*5.9,r*2.7+2.3,ease(t,five?4:2.25,five?5.4:3.40)):r*1.8+.14;
   const x=(major?0:cast.x+cast.direction*1.30)+Math.cos(angel)*sweep*(1+shock*.46);
   const height=(major?.16+((h+now*(five?.107:.175))%1)*5.5:.35+h*2.2);
   const distance=sweep*(five?.67:.48);
   const cz=z+Math.sin(angel)*distance;
   const radius=(major?.039+s**2*.21:.033+s*.11)*(1+shock*3.2);
   const a0=1-shock;
   bubbles.put(x,height-shock*h*.78,cz,radius*(1+shock*.4),radius*(1-shock*.58),1,dye(i),
    reveal*(.25+f*.67)*a0*fade,-.59,0,b);
  }
  const count=Math.min(debris.limit,q.debris),targets=cast.targets;
  for(let i=0;i<count;i++){
   const [r,a,h,s,b,f]=random[(i+31)%random.length];
   const color=fragments[i%fragments.length],angle=a*TAU;
   let impact,originX,originZ,originY;
   if(major){
    const mark=targets[i%targets.length];
    const ground=i%3===0,at=five?BALLOON_VERDICT:3.71;
    impact=ground?at+r*.14:rupture+r*.42;
    originX=ground?mark.x:(r-.5)*7.2;originZ=ground?laneZ(mark.lane):z+(s-.5)*7.8;
    originY=ground?.34:2.4+h*2.7;
   }else{
    const mark=targets[i%targets.length],hits=BALLOON_STARS[star-1].hits;
    if(!mark)continue;
    impact=hits[i%hits.length][0]+r*.055;originX=mark.x;originZ=laneZ(mark.lane);originY=.51;
   }
   const q0=clip(t,impact,impact+(major?.58+s*.59:.28+s*.42));
   const airDrift=major&&i<count*.42?peak(t,.14,.84,rupture-.05,rupture+.05):0;
   if(airDrift>.001){
    const angle2=angle+now*(i%2?-1.77:1.52);
    const sweep=(.35+h*6.6)*(1-.42*ease(t,4,5.5));
    const scale=.015+s*.057;
    debris.put(Math.cos(angle2)*sweep,.14+((r+now*.18)%1)*(2.15+h*2.4),z+Math.sin(angle2)*sweep*.75,
     scale*(i%3===0?3:1),scale,1,color,airDrift*(.30+b*.59),now*4+a,now*5,r+now*7);
   }
   if(q0<=0||q0>=1)continue;
   const travel=q0*(major?1.7+5.6*r:.42+1.74*r);
   const y=Math.max(.13,originY+Math.sin(q0*Math.PI)*(major?1.62:1.03)*h-q0*q0*(major?2.85:.44));
   const scale=(major?.035+s**1.5*.20:.028+s*.072);
   debris.put(originX+Math.cos(angle+q0)*travel,y,originZ+Math.sin(angle+q0)*travel*.72,
    scale*(i%4===1?4.4:1),scale*(i%4===2?2.6:1),1,color,(1-q0)**1.1*(.51+b*.49),h+q0*14,r+q0*11,angle+q0*15);
  }
  for(const batch of [cloud,bubbles,debris])batch.flush(now);
 }
}

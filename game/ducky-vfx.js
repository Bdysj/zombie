import * as T from './three.js';
import {RULES,laneZ} from './config.js';
import {DUCKY,DUCKY_STARS,duckProgress as p} from './ducky-skill.js';
import {TAU,StageBursts,captureStageFragments,column,releaseStage,updateStageFragments} from './stage-effects.js';
import {DuckyPark} from './ducky-park-vfx.js';
import {DUCK_QUALITY,DUCK_WATER_MOTION as motion,FOAM,WATER,YELLOW,globe,innerTube,parkSpray,rubberDuck,stream,waterMist,waterMotion,waterRotor,wheel} from './ducky-water.js';

const ease=t=>t*t*(3-2*t);
const wave=t=>Math.sin(t*Math.PI);
const colors=[YELLOW,0x46d5ff,0xf763a0,0x8def77,0xa28aff,0xff8735];
function earCover(){
  const hands=new T.Group();
  for(const side of [-1,1]){
    const sleeve=new T.Mesh(new T.CapsuleGeometry(.064,.17,5,9),new T.MeshStandardMaterial({color:0x725344,roughness:.92}));
    const hand=new T.Mesh(new T.SphereGeometry(1,10,8),new T.MeshStandardMaterial({color:0x8ca36a,roughness:.77}));
    sleeve.position.set(side*.205,-.13,-.005);sleeve.rotation.z=side*.49;
    hand.position.set(side*.159,.012,.032);hand.scale.set(.059,.083,.048);hand.rotation.z=side*.31;
    hands.add(sleeve,hand);
  }
  return hands;
}

export function duckyPose(unit,time){
  const cast=unit.meleeCast;
  if(cast?.kind!==DUCKY)return null;
  const s=DUCKY_STARS[cast.star-1],age=time-cast.started;
  const bob=Math.sin(age*12)*.037;
  if(cast.star===1){
    const charge=ease(p(age,0,s.release)),drive=ease(p(age,s.release,s.impact)),returning=ease(p(age,s.impact,s.duration));
    const shift=Math.max(.12,Math.abs(cast.strikeX-cast.x)-.64)*drive*(1-returning);
    return {action:age<s.release?'idle':'walk',frame:age<s.release?.14+charge*.19:.27+drive*.22+returning*.11,
      shift,lift:wave(p(age,s.release,s.impact+.11))*.12+bob,roll:-.19*charge*(1-drive)+.18*drive*(1-returning),
      squat:.12*charge*(1-drive)+.13*wave(p(age,s.impact-.05,s.impact+.18)),pivot:.32,facingRoll:true};
  }
  if(cast.star===2){
    const turn=ease(p(age,.20,s.duration-.17));
    return {action:'walk',yaw:s.turns*TAU*turn,fullTurn:true,roll:.23*wave(turn),lift:.14*wave(turn)+bob,frame:.20+turn*.62,pivot:.34};
  }
  if(cast.star===3){
    const arc=p(age,s.rise,s.land),settle=p(age,s.land,s.duration);
    return {action:'walk',frame:.17+.63*arc,lift:2.14*ease(p(age,0,s.rise))*(1-arc**2)+wave(arc)*.96,
      shift:RULES.cell*1.7*wave(arc*.78)*(1-settle),roll:-.25*wave(p(age,0,s.rise))+s.turns*TAU*ease(arc),
      fullRoll:true,squat:.20*wave(settle),pivot:.38};
  }
  if(cast.star===4){
    const lift=ease(p(age,0,s.facilities))*(1-ease(p(age,s.burst,s.duration)));
    return {action:'attack',frame:.18+p(age,0,s.duration)*.69,lift:1.38*lift+bob,
      roll:Math.sin(age*5)*.17*lift,squat:.12*wave(p(age,0,s.facilities)),pivot:.37};
  }
  const hold=age>=s.hold&&age<s.collapse,d=hold?s.hold:age;
  const charge=wave(p(d,0,s.launch))**.7,launch=wave(p(d,s.launch-.15,s.launch+.50));
  const startle=wave(p(d,s.split,s.judge)),catching=wave(p(d,s.catchAt-.08,s.duration));
  return {action:d<s.launch?'attack':'idle',
    frame:hold?.71:d<s.launch?.24+charge*.50:.23+startle*.21,
    lift:launch*.45+catching*(.10+.075*Math.abs(Math.sin((d-s.catchAt)*41))),roll:.20*charge-.25*launch-.16*startle+catching*.27,
    squat:.17*charge+.18*startle+.13*catching,pivot:.39};
}

export class DuckyVFX{
  entries=new Map();
  fragments=[];
  pressure=[];
  constructor(world){this.world=world;this.bursts=new StageBursts(world);}
  quality(){return DUCK_QUALITY[this.world.reduced?'still':this.world.quality]??DUCK_QUALITY.full;}
  socket(unit){
    const actor=this.world.actors.entries.get(unit.id),attach=new T.Vector3();
    if(!actor)return {attach:new T.Vector3(unit.x,.44,laneZ(unit.lane)),roll:0};
    actor.sprite.updateWorldMatrix(true,false);
    attach.set(0,.33,.055).applyMatrix4(actor.sprite.matrixWorld);
    this.world.scene.worldToLocal(attach);
    return {attach,roll:actor.sprite.rotation.z};
  }
  create(cast){
    const root=new T.Group(),s=DUCKY_STARS[cast.star-1],q=this.quality();
    this.world.scene.add(root);
    const collar=innerTube(YELLOW,true);root.add(collar);
    const field=waterMist();root.add(field);
    const mist=cast.star<5?parkSpray(root,Math.round(q.foam*.36),cast.id+1):null;
    const entry={root,collar,field,mist,quality:q};
    if(cast.star===2){
      entry.ducks=cast.ducks.map(()=>{const duck=rubberDuck(12);root.add(duck);return duck;});
      entry.spin=Array.from({length:3},(_,i)=>{
        const m=stream(Array.from({length:20},(_,j)=>{
          const a=j*TAU/18+i*2.08,r=.51+j*.027;
          return new T.Vector3(Math.cos(a)*r,.17+j*.013,Math.sin(a)*r*.84);
        }),.061,WATER).mesh;root.add(m);return m;
      });
    }
    if(cast.star>=3&&cast.star<5){
      entry.jet=column(0x5addff,.44,2.55);root.add(entry.jet);
    }
    if(cast.star===3)entry.bubbles=s.bubbles.map(()=>{
      const m=globe();root.add(m);return m;
    });
    if(cast.star===4){
      entry.drift=Array.from({length:s.rings},(_,i)=>{const g=innerTube(colors[i%colors.length]);root.add(g);return g;});
      entry.ducks=Array.from({length:s.ducks},(_,i)=>{const g=rubberDuck(12);root.add(g);return g;});
      entry.bubbles=Array.from({length:4},()=>{const m=globe();root.add(m);return m;});
      entry.paddles=cast.rows.map(()=>{const m=waterRotor();root.add(m);return m;});
      entry.track=cast.rows.map((lane,i)=>{
        const edge=cast.direction<0?RULES.firstX:RULES.firstX+(RULES.cols-1)*RULES.cell;
        const distance=Math.min(motion.track.cells*RULES.cell,Math.abs(edge-cast.x)+.45);
        const points=Array.from({length:15},(_,j)=>new T.Vector3(cast.x+cast.direction*distance*j/14,
          .18+.28*Math.sin(j*.52+i),laneZ(lane)+Math.sin(j*.78+i*2.1)*motion.track.braid));
        const channel=stream(points,.15+i*.025,0x59cbff);root.add(channel.mesh);return channel;
      });
      entry.wheel=wheel(root,q.detail,s.rings);
      entry.giant=rubberDuck(23);root.add(entry.giant);
    }
    if(cast.star===5){
      entry.park=new DuckyPark(root,cast,s,q);
      entry.hands=earCover();root.add(entry.hands);
      this.world.bloom.mark(entry.park.plume);
      for(const wave of entry.park.crown)this.world.bloom.mark(wave);
    }
    this.entries.set(cast.id,entry);return entry;
  }

  collar(entry,u,cast,age,s){
    const {collar}=entry,{attach,roll}=this.socket(u);
    const facing=cast.direction===-1?0:Math.PI;
    let amount=1,compression=0,turn=0,drop=0;
    if(cast.star===1){
      amount=1+(s.inflation-1)*ease(p(age,0,s.release))*(1-p(age,s.impact,s.duration));
      compression=.36*wave(p(age,s.impact-.055,s.impact+.15));
      drop=wave(p(age,s.impact+.095,s.impact+.42))*.12;
    }else if(cast.star===2){
      turn=s.turns*TAU*ease(p(age,.20,s.duration-.17));amount+=wave(p(age,0,s.duration))*.17;
    }else if(cast.star===3){
      turn=s.turns*TAU*ease(p(age,s.rise,s.land));amount+=.21*wave(p(age,0,s.rise));
      compression=.28*wave(p(age,s.land-.047,s.land+.24));
    }else if(cast.star===5){
      amount=1+1.21*ease(p(age,0,s.launch))+.14*Math.sin(32*age)*p(age,.12,s.launch);
      if(age>=s.catchAt){amount=1;compression=.25*wave(p(age,s.catchAt,s.duration));}
    }
    collar.visible=cast.star!==5||age<s.launch||age>=s.catchAt;
    collar.position.copy(attach);
    collar.rotation.set(.05,cast.star===3?facing:facing+turn,cast.star===3?roll:roll*.61);
    collar.scale.set(.64*amount*(1-compression+drop),.56*amount*(1+compression-drop),.70*amount*(1+compression*.74));
    return attach;
  }

  localEffects(entry,cast,u,age,s){
    const {field,mist}=entry,attach=this.collar(entry,u,cast,age,s),z=laneZ(cast.lane);
    field.position.set(cast.x,.048,z);
    field.scale.set(1.07+cast.star*.46,1.00+cast.star*.37,1);
    waterMotion(field,age,wave(p(age,0,s.duration))*.59);
    const release=cast.star===1?wave(p(age,s.release,s.impact+.25)):wave(p(age,0,s.duration));
    mist?.draw(age,release,(r,t,j)=>{
      const a=r.a+t*(1.4+j*.11),f=(t*(1.1+r.b)+r.d)%1;
      const radius=(.35+r.b*(cast.star===4?4:1.5))*(.72+f*.72);
      return {x:attach.x+Math.cos(a)*radius,y:.12+f*(.11+r.c*(.94+cast.star*.38)),z:attach.z+Math.sin(a)*radius,
        fade:wave(f),stretch:1+f};
    });
    if(cast.star===2){
      entry.ducks.forEach((g,i)=>{
        const duck=cast.ducks[i],flight=p(age,duck.at,duck.at+s.flight),pop=duck.hitAt===undefined?0:p(age,duck.hitAt,duck.hitAt+.20);
        const x=duck.hitAt===undefined?cast.x+cast.direction*s.reach*RULES.cell*flight:duck.x;
        g.visible=age>=duck.at&&(!duck.done||duck.hitAt!==undefined&&pop<1);
        g.position.set(x,.17+.25*wave(flight*3%1)+wave(pop)*.59,z+Math.sin(i*1.2+flight*11)*.16);
        g.rotation.set(.10,cast.direction<0?0:Math.PI,Math.sin(flight*23+i)*.25+pop*1.42);
        const size=(.40+.058*(i%3))*(1-pop*.92);g.scale.set(size*(1+wave(pop)*.34),size*(1-wave(pop)*.19),size);
      });
      entry.spin.forEach((m,i)=>{
        m.position.set(cast.x,.075,z);m.rotation.y=age*(6+i*1.43);
        m.scale.setScalar(.68+.89*p(age,.05,s.duration));
        waterMotion(m,age,wave(p(age,.12,s.duration))*.91);
      });
    }
    if(entry.jet){
      entry.jet.position.set(attach.x,Math.min(1.35,attach.y*.35)+.46,attach.z);
      entry.jet.scale.set(1+cast.star*.068,.6+attach.y*.22,1+cast.star*.068);
      const stop=cast.star===3?s.land:s.wheel;
      waterMotion(entry.jet,age,p(age,.10,.39)*(1-p(age,stop-.45,stop+.42))*.76);
    }
    if(cast.star===3)entry.bubbles.forEach((m,i)=>{
      const frame=p(age,s.bubbles[i]-.25,s.bubbles[i]+.12),from=attach.clone(),row=cast.rows[i%cast.rows.length];
      m.visible=frame>0&&frame<1;
      m.position.set(T.MathUtils.lerp(from.x,cast.stageX,frame),T.MathUtils.lerp(from.y,.56,frame),T.MathUtils.lerp(z,laneZ(row),frame));
      m.scale.setScalar((.29+.89*ease(frame))*(1-.79*frame**5));
      m.material.uniforms.t.value=age;m.material.uniforms.alpha.value=.91*(1-frame**7);
    });
    if(cast.star===4)this.drift(entry,cast,age,s);
  }

  drift(entry,cast,age,s){
    const center=laneZ(cast.stageLane),gather=ease(p(age,s.wheel,s.wheel+.44)),crash=p(age,s.burst,s.impact+.11);
    const rolling=p(age,s.wheel,s.burst),reach=RULES.cell*6;
    const wheelX=cast.x+cast.direction*(.64+rolling*reach*.76);
    const waveHeight=1.60+wave(rolling)*.44;
    entry.wheel.visible=gather>.03&&crash<.91;entry.wheel.rotation.set(.13,.02,-age*8.4*cast.direction);
    entry.wheel.position.set(wheelX,waveHeight,center);entry.wheel.scale.setScalar(gather*(1.59-.97*crash));
    entry.track.forEach(({mesh},i)=>waterMotion(mesh,age,p(age,.32,s.facilities)*(1-p(age,s.burst,s.duration))*(.83-i*.05)));
    entry.drift.forEach((m,i)=>{
      const track=entry.track[i%entry.track.length],f=(age*(motion.track.drift+i%3*.095)+i*.173)%1,at=track.line.getPoint(f);
      const a=i*TAU/s.rings-age*8.4*cast.direction,bounce=wave(f);
      m.visible=age>.16+i*.025&&crash<.94;
      m.position.set(T.MathUtils.lerp(at.x,wheelX+Math.cos(a)*1.65,gather)+Math.cos(a)*crash*2.6,
        T.MathUtils.lerp(.20+bounce*(.89+i%3*.42),waveHeight+Math.sin(a)*1.65,gather)+wave(crash)*1.15,
        T.MathUtils.lerp(at.z,center,gather)+(i%3-1)*crash*.63);
      m.rotation.set(.27+f*TAU,age*4+i,age*2.3+i);
      const size=(.54+.07*(i%3))*p(age,.15+i*.025,s.facilities)*(1-crash*.81);
      m.scale.set(size*(1+wave(f)*.40),size*(1-wave(f)*.30),size);
    });
    entry.ducks.forEach((m,i)=>{
      const f=(age*.74+i*.24)%1,at=entry.track[i%entry.track.length].line.getPoint(f);
      m.visible=age>.37+i*.052&&age<s.impact+.16;
      m.position.set(at.x,.22+wave(f)*(1.04+crash*1.86),at.z);
      m.rotation.set(.12,cast.direction===-1?0:Math.PI,f*1.04+crash*TAU);
      m.scale.setScalar(.51+.16*(i%3));
    });
    entry.bubbles.forEach((m,i)=>{
      const f=(age*.66+i*.27)%1,at=entry.track[i%entry.track.length].line.getPoint(f);
      m.visible=age>s.facilities&&crash<.88;m.position.set(at.x,.43+wave(f)*1.31,at.z);
      m.material.uniforms.t.value=age;m.material.uniforms.alpha.value=.82*(1-crash);m.scale.setScalar(.37+i*.10);
    });
    entry.paddles.forEach((m,i)=>{
      const f=(age*.42+i*.17)%1,at=entry.track[i].line.getPoint(f);
      const inflate=ease(p(age,.46+i*.08,s.facilities+.23))*(1-crash);
      m.visible=inflate>.03;m.position.set(at.x,.62+Math.sin(f*TAU*2)*.40,at.z);
      m.rotation.set(-.38,.41*Math.sin(age*3+i),TAU*1.9*age+i);
      m.scale.setScalar(inflate*1.63);
    });
    const dive=p(age,s.burst+.19,s.impact),settle=p(age,s.impact,s.duration);
    entry.giant.visible=dive>0&&settle<.82;
    entry.giant.position.set(wheelX+cast.direction*(.8*dive),.36+2.52*(1-dive**2)+.48*wave(settle),center);
    entry.giant.scale.set(1.68*(1+wave(settle)*.28)*(1-settle*.62),1.68*(1-wave(settle)*.50)*(1-settle*.68),1.42*(1-settle*.58));
    entry.giant.rotation.set(.04,cast.direction<0?0:Math.PI,.71*(1-dive)-.31*wave(settle));
  }

  event(e){
    if(e.type!=='meleeSkill'||e.kind!==DUCKY)return;
    const q=this.quality(),count=n=>Math.max(3,Math.round(n*q.detail));
    if(e.cue==='contact'&&e.impact==='duckPressure'){
      const shell=globe();shell.position.set(e.x,.68,laneZ(e.lane));shell.renderOrder=7;
      this.world.scene.add(shell);this.pressure.push({shell,start:e.at-.051});
      return;
    }
    if(e.cue==='contact'&&['duckDrift','duckWheel'].includes(e.impact)){
      this.bursts.spawn(e,{color:FOAM,count:count(8),radius:.83,life:.34,rings:true});return;
    }
    if(e.cue==='duckVerdict'){
      captureStageFragments(this.world,e,this.fragments,this.bursts,
        {base:0x4dcddc,light:0xdfffd1,color:0x84e6af,reduced:q.detail<.6,accent:YELLOW,burstScale:.99});
      for(const mark of e.victims)this.bursts.spawn({...e,id:mark.id,x:mark.x,lane:mark.lane},
        {color:FOAM,count:count(10),height:.77,radius:.85,life:.61});
      this.bursts.spawn(e,{color:FOAM,count:count(58),radius:4.7,life:.85,jet:6.0});return;
    }
    const hits={
      duckBump:[1.06,23,.53,0],duckSplash:[.60,11,.48,0],duckPressure:[1.9,23,.58,1.9],duckLand:[2.21,32,.69,2.51],
      duckDrift:[1.26,13,.55,1.36],duckWheel:[1.82,19,.58,1.7],duckFinalSplash:[2.33,29,.85,2.85],
      duckFlood:[3.02,25,.78,1.5],duckSluice:[2.66,32,.68,0],duckCatch:[.68,11,.41,0]
    };
    const hit=hits[e.cue];
    if(!hit)return;
    const [size,total,life,jet]=hit;
    const rows=e.rows??[e.lane];
    rows.forEach((lane,i)=>{
      this.bursts.spawn({...e,lane,id:e.id+i,at:e.at+i*.032},
        {color:i%2?FOAM:WATER,count:count(total),radius:size,life,jet});
      if(e.cue==='duckBump'||e.cue==='duckFinalSplash')this.bursts.spawn({...e,lane,at:e.at+.025},
        {color:YELLOW,count:count(10),radius:size*.83,life:life*.82,rings:false,height:.56,blades:true});
    });
  }

  update(b){
    const active=new Set();this.screen=null;
    for(const u of b.units){
      const cast=u.meleeCast;
      if(cast?.kind!==DUCKY)continue;
      active.add(cast.id);
      let e=this.entries.get(cast.id);
      if(e&&e.quality!==this.quality()){releaseStage(e.root);e=null;}
      e??=this.create(cast);
      const s=DUCKY_STARS[cast.star-1],age=b.time-cast.started;
      const hold=cast.star===5&&age>=s.hold&&age<s.collapse;
      this.localEffects(e,cast,u,hold?s.hold:age,s);
      if(e.park){
        e.park.update(b,age,this.world.reduced);
        const pulse=wave(p(age,s.judge-.019,s.judge+.31))*this.quality().flash*.58;
        const hands=p(age,s.split+.21,s.hold)*(1-p(age,s.collapse,s.judge+.10));
        const actor=this.world.actors.entries.get(u.id);
        e.hands.visible=hands>.02&&Boolean(actor);
        if(e.hands.visible){
          e.hands.position.set(-.035,.75-hands*.013,.088).applyMatrix4(actor.sprite.matrixWorld);
          this.world.scene.worldToLocal(e.hands.position);
          e.hands.position.y-=.30*(1-hands);
          e.hands.quaternion.copy(this.world.camera.quaternion);
          e.hands.scale.setScalar(actor.sprite.scale.y*(.83+.31*hands));
        }
        if(pulse>0)this.screen={id:cast.id,x:cast.stageX,lane:cast.stageLane,y:1.34,gray:0,pulse,hold:false};
      }
    }
    for(const [id,e] of this.entries)if(!active.has(id)){releaseStage(e.root);this.entries.delete(id);}
    this.fragments=updateStageFragments(this.fragments,b.time);
    this.pressure=this.pressure.filter(({shell,start})=>{
      const life=p(b.time,start,start+.231);
      if(life===1){releaseStage(shell);return false;}
      const swell=1.01+wave(life)*.39;
      shell.scale.set(.77*swell*(1-.61*life**3),.84*swell*(1-.66*life**3),.55*swell);
      shell.material.uniforms.t.value=b.time;shell.material.uniforms.alpha.value=(1-life**4)*.83;
      return true;
    });
    this.bursts.update(b.time);
  }

  quiet(b){
    const s=DUCKY_STARS[4];
    return b.units.some(u=>u.meleeCast?.kind===DUCKY&&u.meleeCast.star===5&&p(b.time-u.meleeCast.started,s.hold,s.collapse)<1
      &&b.time-u.meleeCast.started>=s.hold);
  }
  get lit(){return !!(this.entries.size||this.fragments.length||this.bursts.live.length);}
  clear(){
    for(const e of this.entries.values())releaseStage(e.root);
    for(const f of this.fragments)releaseStage(f.root);
    for(const q of this.pressure)releaseStage(q.shell);
    this.pressure=[];this.fragments=[];this.entries.clear();this.bursts.clear();this.screen=null;
  }
  dispose(){this.clear();this.bursts.dispose();}
}

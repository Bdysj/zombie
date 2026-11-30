import * as T from './three.js';
import {RULES,laneZ} from './config.js';
import {TAU,column,releaseStage} from './stage-effects.js';
import {duckFloatLift,duckProgress as p} from './ducky-skill.js';
import {DUCK_WATER_MOTION as motion,FOAM,WATER,globe,inflatables,innerTube,parkSpray,rubberDuck,rubberSwarm,stream,waterMist,waterMotion,waterPump,waterWall,wheel} from './ducky-water.js';

const smooth=t=>t*t*(3-2*t);
const fract=t=>t-Math.floor(t);
const len=RULES.cell*(RULES.cols-1),depth=Math.abs(laneZ(0)-laneZ(RULES.lanes-1));
const PALETTE=[0xffc51d,0xf9639b,0x4aeccc,0x6a86ff,0xff922d,0xb48aff];

export class DuckyPark{
  constructor(root,cast,s,q){
    this.root=root;this.cast=cast;this.spec=s;this.quality=q;
    this.stage=new T.Group();this.stage.position.set(cast.stageX,0,laneZ(cast.stageLane));root.add(this.stage);
    const stage=this.stage;
    this.mist=waterMist();this.mist.scale.set(len*.79,depth*.73,1);stage.add(this.mist);
    this.duck=rubberDuck(Math.floor(14+14*q.detail));stage.add(this.duck);
    this.shell=globe();stage.add(this.shell);
    this.slides=Array.from({length:s.slides},(_,i)=>{
      const points=Array.from({length:30},(_,j)=>{
        const u=j/29,a=u*TAU*(.95+i*.15)+i*2.08,r=1.28+i*.39+u*.25;
        return new T.Vector3(Math.cos(a)*r+u*(i-1)*1.6,motion.chute.height-u*(motion.chute.drop-i*.24)+i*.23,
          Math.sin(a)*r+i*1.58-1.58);
      });
      const structure=stream(points,motion.chute.bore+i*.04,PALETTE[i+1]);
      const flow=stream(points.map(v=>v.clone().add(new T.Vector3(0,.16,0))),.18,WATER);
      stage.add(structure.mesh,flow.mesh);
      const fall=stream([points.at(-1),points.at(-1).clone().add(new T.Vector3(.34,-.89,.25)),
        new T.Vector3(points.at(-1).x+.84,.11,points.at(-1).z+.38)],.21,WATER).mesh;
      stage.add(fall);
      return {structure,flow,fall};
    });
    this.wheels=Array.from({length:s.wheels},()=>wheel(stage,q.detail,q.detail<.6?8:12));
    Object.assign(this,inflatables(stage));
    this.pumps=Array.from({length:3},(_,i)=>{
      const pump=waterPump(),x=(i-1)*3.8,z=i%2?2.08:-1.72;
      const jet=stream([new T.Vector3(x,.45,z),new T.Vector3(x+.3,2.3,z),
        new T.Vector3(x*.59,4.52,z*.84),new T.Vector3(x*.38,5.25,z*.32)],.29).mesh;
      stage.add(pump.g,jet);return {...pump,jet,x,z};
    });
    this.rings=Array.from({length:Math.round(23*q.detail)},(_,i)=>{
      const g=innerTube(PALETTE[i%PALETTE.length]);stage.add(g);return g;
    });
    this.payload=Array.from({length:Math.round(13*q.detail+3)},()=>{
      const g=globe();stage.add(g);return g;
    });
    this.walls=[-1,1].map(side=>{
      const wall=waterWall(side);stage.add(wall.g);return {...wall,side};
    });
    this.crown=Array.from({length:7},(_,i)=>{
      const a=i*TAU/7;
      const m=stream([new T.Vector3(),new T.Vector3(Math.cos(a)*1.2,2.8,Math.sin(a)*1.4),
        new T.Vector3(Math.cos(a)*3.4,5,Math.sin(a)*3.4),new T.Vector3(Math.cos(a)*5.7,1.05,Math.sin(a)*5)],.27,FOAM).mesh;
      stage.add(m);return m;
    });
    this.plume=column(0xd2fbff,1.26,8.4);stage.add(this.plume);
    this.ducks=rubberSwarm(stage,q.swarm);
    this.spray=parkSpray(stage,q.foam,cast.id);
    this.marks=new Map();
  }

  drawMarks(b,age,reduced){
    const {spec:s,cast}=this,valid=new Set();
    for(const mark of cast.rite.targets){
      const target=b.units.find(u=>u.id===mark.id&&u.finaleLock?.rite===cast.rite.id);
      if(!target)continue;
      valid.add(mark.id);
      let node=this.marks.get(mark.id);
      if(!node){
        const field=waterMist(),bubble=globe();
        this.root.add(field,bubble);this.marks.set(mark.id,node={field,bubble});
      }
      const {field,bubble}=node;
      field.position.set(mark.x,.057,laneZ(mark.lane));field.scale.setScalar(.91+p(age,0,1)*.22);
      waterMotion(field,age,.72);
      const floatAge=Math.max(0,age-s.park),lift=duckFloatLift(floatAge,mark.id,reduced);
      const pressure=p(age,s.collapse,s.judge),grow=smooth(p(age,s.park,s.park+.35));
      bubble.visible=grow>0;
      bubble.position.set(mark.x,lift+.64,laneZ(mark.lane));
      const pulse=1+Math.sin(floatAge*8+mark.id)*.063;
      bubble.scale.set((.30+.44*grow)*pulse*(1-pressure*.51),(.36+.43*grow)*(1-pressure*.19),.66*grow+.05);
      bubble.material.uniforms.t.value=age;
      bubble.material.uniforms.alpha.value=.91*grow;
    }
    for(const [id,node] of this.marks)if(!valid.has(id)){
      releaseStage(node.field);releaseStage(node.bubble);this.marks.delete(id);
    }
  }

  update(b,age,reduced){
    const {cast,spec:s,quality:q}=this;
    const t=age>=s.hold&&age<s.collapse?s.hold:age;
    const inflate=smooth(p(t,s.launch,s.park)),pull=smooth(p(t,s.pull,s.split)),split=smooth(p(t,s.split,s.hold));
    const close=p(t,s.collapse,s.judge),impact=p(t,s.judge,s.recall+.38),recall=p(t,s.recall,s.catchAt);
    const parkEnd=1-p(t,s.judge+.11,s.recall+.24);
    const recharge=p(t,s.launch,s.launch+.22),peak=smooth(p(t,s.launch+.15,s.park-.29));
    const power=p(t,s.judge-.12,s.judge+.13)*(1-p(t,s.judge+.14,s.recall+.46));
    const x0=cast.x-cast.stageX,z0=laneZ(cast.lane)-laneZ(cast.stageLane);
    this.drawMarks(b,t,reduced);
    waterMotion(this.mist,t,p(t,.06,s.launch)*(.94-.65*recall)*(1-p(t,s.catchAt,s.duration)));
    this.duck.visible=t>=s.launch&&t<s.catchAt;
    const duckSize=(.53+s.growth*.218*peak)*(1+.26*pull)*(1-.31*split);
    const bounce=Math.sin(p(t,s.judge,s.recall+.29)*Math.PI);
    const thrown=1-(1-p(t,s.launch,s.launch+.49))**2;
    this.duck.position.set(T.MathUtils.lerp(T.MathUtils.lerp(x0,-2.07*peak,thrown),x0,recall),
      .56+(1.99+.55*peak)*thrown-.44*peak*(1-recall)+bounce*1.72-2.46*recall,
      2.83*peak*(1-recall)+z0*(1-thrown+recall));
    this.duck.rotation.set(.12*Math.sin(t*3),-.53+Math.sin(t*3.7)*.28-TAU*impact,.12*Math.sin(t*6.9));
    const elastic=1+.064*Math.sin(t*9)+.32*split-.26*Math.sin(impact*Math.PI);
    const size=duckSize*Math.min(1-.90*recall,1-.77*impact);
    this.duck.scale.set(Math.max(.01,size*elastic),Math.max(.01,size*.75/elastic),Math.max(.01,size*(.78+.15*pull)));
    const pearl=p(t,s.pull,s.split)*(1-p(t,s.split,s.hold));
    this.shell.visible=pearl>.015;
    this.shell.position.y=4.7;this.shell.scale.set(3.65*pull,2.43*pull,3.95*pull);
    this.shell.material.uniforms.t.value=t;this.shell.material.uniforms.alpha.value=pearl*.85;
    this.slides.forEach(({structure,flow,fall},i)=>{
      const start=p(t,s.launch+i*.14,s.park-.19+i*.03),drop=p(t,s.collapse+i*.10,s.recall+.34);
      const opacity=start*parkEnd*(1-.38*split);
      for(const m of [structure.mesh,flow.mesh,fall]){
        m.position.y=-2.6*(1-start)+pull*1.12-drop*3.0;
        m.rotation.z=drop*(i-1)*.39;
        m.scale.setScalar(1-.44*pull*(1-split));
        waterMotion(m,t*(pull>.04&&split<.95?-motion.reverseRate:1),opacity*(m===structure.mesh?.88:.78));
      }
    });
    this.wheels.forEach((g,i)=>{
      const side=i*2-1,spin=t*2.2+p(t,s.park,s.pull)**2*9;
      g.visible=inflate>.03&&parkEnd>.02;
      const fall=p(t,s.collapse+i*.10,s.recall);
      g.position.set(side*(2.91+2.03*split)*(1-.69*fall)*(1-.26*pull),3.49+1.26*pull-3.15*fall*fall,2.21-i*3.29);
      g.rotation.set(.17+fall*.78,.22*side+fall*1.8,side*(spin+fall*5));
      g.scale.setScalar(Math.max(.001,(.62+inflate*.87)*(1-.74*impact)));
    });
    this.castle.visible=this.island.visible=inflate>.04&&parkEnd>.02;
    this.castle.position.set(-2.77*(1-.68*pull),2.75+pull*2.15-2.13*close,-.9);
    this.castle.rotation.set(close*1.8,.22+close*2.6,.09*Math.sin(t*5.2)+close*2.29);
    this.castle.scale.setScalar(Math.max(.01,inflate*(1+Math.sin(t*7)*.09+.44*p(t,s.park,s.pull))*(1-.90*impact)));
    this.island.position.set(2.90*(1-.65*pull),1.29+.32*Math.sin(t*4)+pull*2.4-close,.92);
    this.island.rotation.z=Math.sin(t*3)*.19+close*2.2;
    this.island.scale.setScalar(Math.max(.01,inflate*(1-.89*impact)));
    this.pumps.forEach(({g,prop,jet,x,z},i)=>{
      g.visible=inflate>.02&&parkEnd>.06;
      g.position.set(x*(1-.63*pull),.44+inflate*1.08+pull*2.85-2.4*close,z);
      g.rotation.z=(i-1)*.46+close*2.4;
      g.scale.setScalar(Math.max(.01,inflate*(1-.84*impact)));
      prop.rotation.z=t*13*(pull>.08?-1:1);
      jet.position.y=pull*.8-close*1.3;
      waterMotion(jet,t*(pull>.07?-motion.reverseRate:1),inflate*parkEnd*(.73+.20*Math.sin(t*7+i)));
    });
    this.rings.forEach((g,i)=>{
      const a=i*2.399+t*(2.08+.19*(i%4)),rush=p(t,s.park+i*.023,s.pull);
      let x=Math.cos(a)*(3.9-2.4*pull)+Math.sin(rush*TAU*2+i)*2.0*rush,y=2.4+Math.sin(a*2+i)*1.4+pull*1.95;
      let z=Math.sin(a)*(3.9-1.1*pull);
      const side=i%2?1:-1;
      x=T.MathUtils.lerp(x,side*5.9*(1-close)+Math.cos(a)*.60,split);
      y=T.MathUtils.lerp(y,1.3+(i%7)*.57,split)+Math.sin(impact*Math.PI)*3.0;
      z+=side*impact*2.1;
      g.visible=inflate>.02&&parkEnd>.02;g.position.set(x,y,z);
      g.rotation.set(a*.56,a*.81,a*.87);
      const size=(.31+.21*(i%4))*inflate*(1-.7*impact);
      g.scale.set(size*(1+.31*Math.sin(a)),size*(1-.32*Math.sin(a)),size);
    });
    this.payload.forEach((m,i)=>{
      const a=t*2.70+i*2.399,f=fract(t*.67+i*.13),iSide=i%2===0?-1:1;
      const slide=this.slides[i%this.slides.length].flow.line.getPoint(f);
      m.visible=inflate>.06&&t<s.judge+.25;
      m.position.set(T.MathUtils.lerp(slide.x,iSide*5.62*(1-close),split),
        T.MathUtils.lerp(slide.y+pull*1.09,.69+(i%6)*.60,split),slide.z+Math.sin(a)*.31);
      const size=(.42+.18*(i%4))*inflate*(1-.95*p(t,s.judge-.03,s.judge+.25));
      m.scale.set(size*(1+.18*Math.sin(a)),size*(1-.22*Math.sin(a)),size);
      m.rotation.z=a;t>=s.judge&&(m.position.y+=impact*3);
      m.material.uniforms.t.value=t;m.material.uniforms.alpha.value=.82;
    });
    for(const {g,panel,lip,side} of this.walls){
      const volume=p(t,s.split,s.hold)*(1-p(t,s.judge,s.recall+.32));
      const crash=close**motion.walls.closingCurve,height=motion.walls.height+motion.walls.crest*split-.86*crash;
      g.visible=volume>.001;
      g.position.set(side*(motion.walls.halfGap*(1-crash)+impact*side*.53),height*.49-.87*impact,0);
      g.rotation.y=side*(1.10+.43*close);g.rotation.z=-side*(.10+.24*crash);
      g.scale.set(depth*motion.walls.span,height,1.07);
      panel.material.uniforms.t.value=t;panel.material.uniforms.alpha.value=volume*.99;
      panel.material.uniforms.curl.value=split*.54+crash*.75;
      waterMotion(lip,t,volume*.95);
    }
    this.crown.forEach((m,i)=>{
      const splash=p(t,s.judge+i*.012,s.judge+.13+i*.013)*(1-p(t,s.recall+.02+i*.023,s.recall+.53));
      m.scale.set(.74+impact*.45,.30+power*.87,.74+impact*.49);
      waterMotion(m,t,splash*.98);
    });
    waterMotion(this.plume,t,power*.78*q.flash);this.plume.scale.set(.74+impact,.46+power*.76,.83+impact);
    this.ducks.draw(i=>{
      if(t<s.launch+.19||t>=s.catchAt)return null;
      const a=i*2.399+t*3.1,n=fract(i*.618034),row=Math.floor(n*RULES.lanes);
      const speed=(i%11)*.027+(.66+i%4*.18);
      const wave=fract(t*speed+n),side=i%2===0?-1:1,layer=i%3;
      const radius=1.4+(i%9)*.34;
      const slide=this.slides[i%this.slides.length].flow.line.getPoint(wave);
      let x=layer===2?slide.x:len*(.52-wave),z=layer===2?slide.z:laneZ(row)-laneZ(cast.stageLane)+(i%5-2)*.14;
      let y=layer===2?slide.y:layer===1?.80+Math.sin(wave*Math.PI)*1.59:.17+Math.sin(wave*Math.PI)*.24;
      if(t<s.park){
        x=T.MathUtils.lerp(x,x0,1-inflate);y*=inflate;z=T.MathUtils.lerp(z,z0,1-inflate);
      }
      x=T.MathUtils.lerp(x,Math.cos(a)*radius,pull);y=T.MathUtils.lerp(y,4.40+Math.sin(a*2)*radius*.43,pull);
      z=T.MathUtils.lerp(z,Math.sin(a)*radius,pull);
      x=T.MathUtils.lerp(x,side*(6.03*(1-close)+n*.73),split);y=T.MathUtils.lerp(y,.52+n*4.31,split);
      z=T.MathUtils.lerp(z,(wave-.5)*depth,split);
      if(impact>0){x+=Math.cos(a)*impact*6.5;y+=(2+4*n)*Math.sin(impact*2.85);z+=Math.sin(a)*impact*4.6;}
      const size=(.17+n*.30)*recharge*(1-p(t,s.recall,s.catchAt));
      return {x,y,z,size,turn:layer===0?0:a,tilt:.43*Math.sin(wave*TAU*2)+impact*a,squeeze:1+Math.sin(a*3)*.18};
    });
    this.spray.draw(t,Math.min(1,inflate+.34)*(1-p(t,s.recall,s.duration)),(r,clock,j)=>{
      const a=r.a+clock*(3+j*.25),rad=(1.25+5.6*r.b)*(1-.73*pull);
      const f=fract(clock*(.68+r.c)+r.d),side=r.d<.5?-1:1;
      let x=Math.cos(a)*rad,y=f*(1.1+r.b*3.3)+(j===2?.3:0),z=Math.sin(a)*rad*.86;
      if(pull>.02)y+=pull*(3+r.b*2.25);
      x=T.MathUtils.lerp(x,side*(6*(1-close)+r.c),split);
      z=T.MathUtils.lerp(z,(r.b-.5)*depth*1.15,split);
      if(impact>0){x+=Math.cos(a)*impact*(3+r.b*7);z+=Math.sin(a)*impact*(3+r.b*6);y+=(1+r.b*6)*Math.sin(impact*2.92);}
      return {x,y,z,stretch:1+r.b*2.35,fade:.47+.53*f};
    });
  }
}

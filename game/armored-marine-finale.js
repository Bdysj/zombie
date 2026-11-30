import * as T from './three.js';
import {RULES,laneZ,seededRandom} from './config.js';
import {duckProgress as p} from './ducky-skill.js';
import {ready} from './zombie-melee-cast.js';
import {TAU,column,luminous,releaseStage} from './stage-effects.js';
import {LiquidTube,MetalParticles,beam,connectBeam,field,metal,metalCracks,mesh,setField} from './bucket-metal.js';
import {globe,parkSpray,stream,waterMist,waterMotion,waterWall} from './ducky-water.js';
import {SEA,WHITE,MarineChains,armTool,box,ghostHull,group,lamp,platform,trafficCone,turbine} from './armored-marine-models.js';

const smooth=t=>t*t*(3-2*t);
const worldWidth=RULES.cell*(RULES.cols-1),depth=Math.abs(laneZ(0)-laneZ(RULES.lanes-1));
const frac=x=>x-Math.floor(x),letGo=(t,start,end)=>1-p(t,start,end);
const vector=(x,y,z)=>new T.Vector3(x,y,z);
export const MARINE_FX={
  full:{spray:288,buoys:220,metal:352,links:15,detail:1,flash:1},
  light:{spray:152,buoys:120,metal:198,links:11,detail:.68,flash:.60},
  still:{spray:80,buoys:65,metal:106,links:7,detail:.42,flash:.31}
};
export const MARINE_MOTION={
  dam:{x:-4.58,sectors:9,pipeCount:9,fractureJets:24,pressureHeight:4.1,wingLag:.055},
  ship:{sections:11,falls:16,depth:-1.32,scale:1.03,orbit:3.8,armRate:12.8,waterline:.10,diveYaw:.10,diveLength:.72,diveDepth:1.52},
  surge:{layers:3,depth:1.17},warp:.62
};
const slide=(root,points,r,color)=>{const node=stream(points,r,color).mesh;root.add(node);return node;};

function animateFront(front,t,{x,y,z,width,height,opacity,curl=0,tilt=0,yaw=0,xThickness=1}){
  const {g,panel,lip}=front;
  g.visible=opacity>.004;
  if(!g.visible)return;
  g.position.set(x,y+height*.46,z);g.rotation.set(0,yaw,tilt);g.scale.set(width,height,xThickness);
  panel.material.uniforms.curl.value=curl;panel.material.uniforms.t.value=t;
  panel.material.uniforms.alpha.value=opacity;waterMotion(lip,t,opacity*.74);
}

class MarineFinale{
  constructor(root,world,cast,s,quality,steel,env){
    this.cast=cast;this.s=s;this.q=quality;this.steel=steel;this.env=env;this.world=world;this.root=root;
    const stage=this.stage=group(root);stage.position.set(cast.stageX,0,laneZ(cast.stageLane));
    this.zone=steel?field(stage,'spiral'):waterMist();
    if(!steel)stage.add(this.zone);
    this.spray=parkSpray(stage,quality.spray,cast.id);
    const near=steel?.80:0;
    this.fronts=Array.from({length:MARINE_MOTION.surge.layers},(_,i)=>{
      const w=waterWall(i%2===0?1:-1,{metallic:near});stage.add(w.g);return w;
    });
    this.roar=column(steel?0xb0e7ff:0x61dafa,.87,4.92);stage.add(this.roar);
    world.bloom.mark(this.roar);
    this.marks=new Map();
    this.o=new T.Object3D();
  }

  markers(b,t){
    const present=new Set();
    for(const item of this.cast.rite.targets){
      const unit=b.units.find(u=>u.id===item.id&&u.finaleLock?.rite===this.cast.rite.id);
      if(!unit)continue;
      present.add(unit.id);
      let node=this.marks.get(unit.id);
      if(!node){
        node=this.steel?field(this.root,'magnetic'):waterMist();if(!this.steel)this.root.add(node);
        if(!this.steel)node.material.uniforms.tint.value.setHex(0xff9a27);
        this.marks.set(unit.id,node);
      }
      const buildup=smooth(p(t,0,.81))*(.42+.24*Math.sin(item.id*.79+t*5.8)**2);
      setField(node,item.x,.061,laneZ(item.lane),.85+t*.038,.81+t*.027,t,buildup);
    }
    for(const [id,node] of this.marks)if(!present.has(id)){releaseStage(node);this.marks.delete(id);}
  }

  update(b,age){
    const {s,steel,q}=this;
    const t=ready(age,s.hold)&&!ready(age,s.collapse)?s.hold:age;
    const wake=p(t,.05,s.launch),fade=letGo(t,s.recall,s.duration),opening=p(t,s.launch,s.operate);
    const waterStart=steel?s.contact:s.breach;
    const impact=p(t,waterStart,s.recall+.43);
    this.markers(b,t);
    setField(this.zone,0,.06,0,worldWidth*.81,depth*.73,t,wake*fade*(steel?.56:.57));
    const location=this.machines(t,wake,fade,opening,impact);
    const clarity=steel?1-.74*p(t,s.assemble,s.hold)*(1-p(t,s.contact,s.contact+.25)):
      1-.63*p(t,s.pressure,s.hold)*(1-p(t,s.breach,s.breach+.25));
    const sprayStrength=wake*fade*(.20+.49*opening+.30*p(t,waterStart,s.judge))*clarity;
    this.spray.draw(t,sprayStrength,(r,clock,kind)=>{
      const a=r.a+clock*(2.3+kind*.15),f=frac(clock*(.50+r.d*.72)+r.b);
      let x=Math.cos(a)*(1.1+5.2*r.b),z=Math.sin(a)*(1.2+4.2*r.c),y=.12+f*(.6+r.c*(1.2+opening*2.3));
      if(steel&&t<s.operate){
        x=T.MathUtils.lerp(this.cast.x-this.cast.stageX,x,wake);y*=wake;
      }
      if(t>=waterStart){
        x=location+Math.cos(a)*impact*(2.0+r.c*6);z=(r.b-.5)*depth+Math.sin(a)*impact;
        y=.10+Math.sin(Math.PI*impact)*(.6+r.d*4.0)+r.c*.37;
      }
      return {x,y,z,fade:.3+.67*f,stretch:1+2.5*r.b};
    });
  }
}

export class DamFinale extends MarineFinale{
  constructor(root,world,cast,s,q,env){
    super(root,world,cast,s,q,false,env);
    const stage=this.stage,cfg=MARINE_MOTION.dam,{outlet}=s;
    this.walls=Array.from({length:2},(_,i)=>{const w=waterWall(i?1:-1);stage.add(w.g);return w;});
    this.block=trafficCone(stage);
    this.block.name='dam-pressure-plug';
    this.segments=Array.from({length:cfg.sectors},(_,i)=>{
      const g=group(stage),along=(i-(cfg.sectors-1)/2)*depth/cfg.sectors;
      const concrete=metal(env,i%2?0x667880:0x465560,.64),brace=metal(env,0xcd823c,.38);
      const stress=metalCracks(concrete,true);
      box(g,concrete,0,.62,0,.96,1.64,1.12);
      const rib=box(g,brace,.28,.76,0,.96,1.94,.12);
      rib.rotation.z=.15;
      const bolts=[-.33,.34].flatMap(z=>[.19,1.15].map(y=>mesh(g,new T.DodecahedronGeometry(.073),brace,.38,y,z)));
      box(g,brace,.08,1.61,0,.84,.105,1.16);
      return {g,stress,along,bolts,i};
    });
    this.gateHousing=group(stage);
    this.gateHousing.position.set(outlet.x,.11,outlet.z);
    this.gateHousing.rotation.y=outlet.angle;
    const seal=metal(env,0x323644,.38),trim=metal(env,0xffac4b,.29),edge=metal(env,0xa7b9bb,.29);
    const well=mesh(this.gateHousing,new T.CircleGeometry(1,36).rotateY(Math.PI/2),seal,-.18,1.03);
    well.scale.set(1,1.01,1.29);
    const lip=mesh(this.gateHousing,new T.TorusGeometry(1,.086,8,40).rotateY(Math.PI/2),trim,.05,1.03);
    lip.scale.z=1.29;
    for(const z of [-1.34,1.34]){
      box(this.gateHousing,seal,-.05,.98,z,.55,1.87,.23);
      box(this.gateHousing,edge,.237,1.0,z,.091,1.77,.066);
    }
    for(const y of [.08,1.99]) box(this.gateHousing,trim,.13,y,0,.44,.12,2.6);
    this.gate=Array.from({length:5},(_,i)=>{
      const g=group(this.gateHousing),plate=metal(env,i%2?0x537080:0x415866,.32),d=i-2;
      const height=1.86-Math.abs(d)*.19;
      const stress=metalCracks(plate,true);
      box(g,plate,0,0,0,.18,height,.465);
      for(const y of [-.59,.59]){
        box(g,trim,.106,y,0,.052,.076,.45);
        mesh(g,new T.DodecahedronGeometry(.058),edge,.153,y,0);
      }
      return {g,stress,d};
    });
    this.discharge=[-1,0,1].map(side=>slide(stage,[
      vector(outlet.x+.15,.85,outlet.z+side*.21),vector(outlet.x+.78,.95,outlet.z+side*.38),
      vector(outlet.x+2.26,.61,outlet.z+side*.91),vector(outlet.x+5.9,.13,outlet.z+side*2.39)
    ],side===0?.40:.25,side===0?WHITE:SEA));
    this.bridge=group(stage);
    const plate=metal(env,0xce983f,.37);
    box(this.bridge,plate,0,0,0,1.31,.13,depth*.88);
    for(const x of [-.57,.57])box(this.bridge,plate,x,.19,0,.055,.09,depth*.88);
    this.pumps=Array.from({length:s.cranes},()=>platform(stage,env));
    this.rotors=[-1,1].map(side=>{const r=turbine(stage,env,.59,{industrial:true});r.g.rotation.y=Math.PI/2;return {...r,side};});
    this.tanks=Array.from({length:s.tanks},(_,i)=>{
      const shell=globe();
      const collar=trafficCone(stage,{buoy:true});stage.add(shell);
      return {shell,collar,i};
    });
    this.network=Array.from({length:cfg.pipeCount},(_,i)=>{
      const off=i-Math.floor(cfg.pipeCount/2);
      const z=(off>=0?1:-1)*(1.91+Math.abs(off+(off<0?1:0))*.66);
      const route=[vector(cfg.x-.34,1.4,z),vector(cfg.x-.29,2.97,z),vector(cfg.x+.32,3.23,z+.19),
        vector(cfg.x+2.10,2.42,z+.43),vector(cfg.x+2.77,1.12,z+.32),vector(cfg.x+3.10,.12,z+.16)];
      const tube=slide(stage,route,.153,0xf39b51);
      const jet=slide(stage,route.map((v,k)=>v.clone().add(vector(k*.13,-k*.04,k%2*.19))),.097,WHITE);
      return {tube,jet,i};
    });
    const vents=Math.round(cfg.fractureJets*(.42+.58*q.detail));
    this.vents=Array.from({length:vents},(_,i)=>{
      const z=(i/Math.max(1,vents-1)-.5)*depth*.92;
      const off=(i%5-2)*.18,h=.33+i%4*.25;
      const flow=slide(stage,[vector(cfg.x,.10+h,z),vector(cfg.x+.79,1.55+h,z+off*.57),vector(cfg.x+1.98,1.20+h,z+off*1.3),
        vector(cfg.x+2.65,.03,z+off*2)],.043+(i%4)*.024,i%3===0?SEA:WHITE);
      return {flow,i};
    });
    this.lamps=Array.from({length:s.lamps},(_,i)=>{
      const node=lamp(stage,.115),base=group(stage);base.add(node.g);
      mesh(base,new T.CylinderGeometry(.062,.085,.46,7),metal(env,0xb16c41,.45),0,-.29);
      return {node,base,i};
    });
    this.chains=new MarineChains(stage,env,s.lamps*q.links,metal(env,0xe18726,.33));
    const rng=seededRandom(cast.id*7689),geo=new T.CylinderGeometry(.021,.094,.28,7);
    this.fleet=new T.InstancedMesh(geo,new T.MeshPhysicalMaterial({color:0xff851f,roughness:.31,clearcoat:.53,
      emissive:0xff571c,emissiveIntensity:.24}),q.buoys);
    this.fleet.frustumCulled=false;this.fleet.count=0;stage.add(this.fleet);
    this.buoySamples=Array.from({length:q.buoys},()=>({a:rng(),b:rng(),c:rng(),d:rng()}));
  }

  machines(t,wake,fade,opening){
    const {s,q}=this,cfg=MARINE_MOTION.dam,{outlet}=s;
    const grow=smooth(opening),pressure=smooth(p(t,s.pressure,s.hold)),fail=p(t,s.breach,s.judge);
    const dist=1-(1-fail)**1.51,fragments=p(t,s.breach,s.recall+.40),floodFront=T.MathUtils.lerp(outlet.x,worldWidth*.53,dist);
    const visible=grow>.007&&fade>.01;
    const warping=pressure*(.050+Math.sin(t*22.7)*.024)*(1-fragments);
    this.segments.forEach(({g,stress,along,bolts,i})=>{
      g.visible=visible;const loss=p(t,s.breach+Math.abs(along)*.029,s.recall+.32);
      const side=Math.sign(along)||1;
      const center=Math.abs(along-outlet.z)<2.11;
      g.position.set(cfg.x+along*.14-(center?.79:0)+loss**2*(1.39+Math.abs(along)*.20)+warping*Math.cos(along),
        -.55+grow*.94+Math.sin(Math.PI*loss)*1.35-fail*.23,along+side*loss*.87);
      g.scale.set(1+(s.damHeight/25-1)*grow*.17,Math.max(.02,(1.05+(s.damHeight*.054)*grow)*(1-loss*.72)*(center?.27:1)),1);
      g.rotation.set(side*loss*.81,.14*Math.sin(i)+side*loss*1.74,-warping-side*loss*.78);
      stress.t.value=t+i*.26;stress.charge.value=pressure*(.43+(i%3)*.14)*(1-loss);
      bolts.forEach((node,k)=>{
        node.position.x=.38+p(t,s.pressure+.42+(k+i)*.041,s.judge)**2*(.27+.41*(k%3));
        node.rotation.z=loss*(2.6+k);
      });
    });
    const gateOpen=smooth(p(t,s.collapse+.07,s.breach));
    const flex=pressure*(1-gateOpen);
    this.gate.forEach(({g,stress,d})=>{
      const central=1-Math.abs(d)*.34,loss=p(t,s.breach+Math.abs(d)*.024,s.recall+.12);
      const pull=Math.sign(d)||1;
      g.visible=visible&&loss<.97;
      g.position.set(.19+flex*central*.52+loss**2*2.3,1.03+gateOpen*(d===0?1.79:.23)+Math.sin(Math.PI*loss)*1.62,
        d*(.47+flex*.046)+gateOpen*pull*(d===0?.15:1.07)+loss*pull*.72);
      g.rotation.set(-flex*d*.19+loss*4.8,flex*d*.31+gateOpen*pull*.63+loss*2.5,-flex*central*.18+loss*3.7);
      g.scale.set(1+flex*.29,1+flex*.068*central-loss*.47,1+flex*.14-loss*.41);
      stress.t.value=t;stress.charge.value=flex*(.88+.43*central)*(1-loss);
    });
    this.gateHousing.visible=visible&&fragments<.99;
    this.gateHousing.position.set(outlet.x+fragments*.91,.05+Math.sin(Math.PI*fragments)*.48,outlet.z-fragments*.52);
    this.gateHousing.rotation.set(fragments*.43,outlet.angle+fragments*.42,-warping-fragments*.74);
    this.gateHousing.scale.setScalar(Math.max(.01,grow*(1-.64*fragments)));
    this.bridge.visible=visible;this.bridge.position.set(cfg.x+.02+3.27*fragments,1.56+grow*.95+Math.sin(fragments*Math.PI)*1.26,-.18+fragments*1.23);
    this.bridge.rotation.set(pressure*.13+fragments*.54,fragments*.56,-warping-fragments*1.17);this.bridge.scale.setScalar(Math.max(.01,grow*(1-.78*fragments)));
    this.pumps.forEach((m,i)=>{
      const sign=i?1:-1,sway=Math.sin(t*8+i)*.20*p(t,s.operate,s.pressure);
      m.g.visible=visible;m.g.position.set(cfg.x+1.24+fragments*5.22,.34+grow*.52+Math.sin(fragments*Math.PI)*1.3,sign*(2.52+fragments*.49));
      m.g.rotation.set(fragments*.82,.27*sign+fragments*1.6,sway+fragments*2.21);m.g.scale.setScalar(grow*(1-fragments*.91)*.94);
      m.joint.rotation.z=sway*1.8-fragments*1.62;m.wheel.rotation.z=t*9;m.motor.rotor.rotation.z=t*(5+opening*12);
      m.signal.flares.rotation.y=t*9;
    });
    this.rotors.forEach(({g,rotor,side})=>{
      g.visible=visible;g.position.set(cfg.x+.49+fragments**2*3.24,.59+grow*.62+Math.sin(fragments*Math.PI)*2.2,side*(1.62+1.63*fragments));
      rotor.rotation.z=t*(8+13*p(t,s.operate,s.pressure));g.rotation.y=Math.PI/2+fragments*3.9;g.scale.setScalar(grow*(1-.74*fragments));
    });
    this.tanks.forEach(({shell,collar,i})=>{
      const a=i*2.399+t*.52,burst=p(t,s.breach+i*.061,s.recall+i*.064),fall=p(t,s.operate+i*.061,s.pressure);
      const size=(.62+(i%3)*.15)*grow*(1-pressure*.37)*(1-burst*.93);
      shell.visible=collar.visible=visible&&burst<.95;
      shell.position.set(cfg.x+.73+Math.cos(a)*1.22+fall*2.2+burst*3.4,3.28+.42*(i%3)+Math.sin(a*3)*.11-.56*fall+pressure*.62-burst*2.7,
        (i-(s.tanks-1)*.5)*1.76+Math.sin(a)*.47);
      shell.material.uniforms.t.value=t*1.7;shell.material.uniforms.alpha.value=(.62+pressure*.21)*(1-burst);
      shell.scale.set(size*(1+.12*Math.sin(a*3)),size*(1-.21*pressure),size);
      collar.position.copy(shell.position);collar.position.y-=.05;collar.rotation.set(a*.7,0,a*.87);collar.scale.setScalar(size*.61);
    });
    const leak=p(t,s.operate,s.pressure);
    this.network.forEach(({tube,jet,i})=>{
      const broken=p(t,s.breach+i*.022,s.recall+.22);
      tube.rotation.y=broken*(i%2?1:-1)*.34;
      tube.position.set(0,grow*.62+Math.sin(t*18+i)*(.012+.066*pressure)-broken*.42,0);
      jet.position.set(broken*1.64,pressure*.39-broken*.61,0);
      const focus=1-.88*pressure*(1-fail);
      waterMotion(tube,t,(.70-.33*broken)*grow*fade*focus);
      waterMotion(jet,t*2.9,grow*(leak*.53+pressure*.29)*fade*focus*(.72+.26*Math.sin(t*13+i)**2));
    });
    this.discharge.forEach((node,i)=>{
      const spread=p(t,s.breach+(i===1?0:.033),s.breach+.31);
      node.material.uniforms.reach.value=.03+1.08*spread;
      waterMotion(node,t*4.6,p(t,s.breach,s.breach+.085)*letGo(t,s.judge,s.recall+.10)*(.87-i*.065));
    });
    this.vents.forEach(({flow,i})=>{
      const opened=p(t,s.breach+.15+i%6*.024,s.breach+.36+i%6*.024),gone=p(t,s.judge,s.recall+.20);
      flow.position.set(dist*.96,-dist*.32,0);
      flow.rotation.y=(i%3-1)*dist*.08;
      waterMotion(flow,t*(3.1+i%6*.17),opened*(1-gone)*(.62+.25*Math.sin(t*19+i)**2));
    });
    this.chains.begin();
    this.lamps.forEach(({node,base,i})=>{
      const a=i/s.lamps*TAU,sign=i%2===0?1:-1,rail=i%3===0;
      const rip=p(t,s.collapse+(i%7)*.028,s.recall+.30);
      base.visible=wake>.003&&fade>.01;
      base.position.set(Math.cos(a)*(worldWidth*.66)+rip*sign*3.1,Math.max(.12,wake*.48)+Math.sin(Math.PI*rip)*2.50,Math.sin(a)*depth*.57);
      base.scale.setScalar(Math.max(.01,(rail?1.42:.98)*wake*fade));
      base.rotation.z=rip*sign*3.47;node.flares.rotation.y=t*(4.8+(i%5)*.61);
      if(i%2===0){
        const end=vector(Math.cos(a+TAU/s.lamps)*worldWidth*.66+sign*rip*1.64,.32+Math.sin(Math.PI*rip)*1.95,
          Math.sin(a+TAU/s.lamps)*depth*.57);
        this.chains.strand(base.position,end,q.links,{sag:.20,rattle:.07,width:.065,tilt:t*.59});
      }
    });this.chains.end();
    const plugIn=smooth(p(t,s.pressure,s.hold)),plugOut=p(t,s.collapse,s.collapse+.47),recall=smooth(p(t,s.recall,s.catchAt));
    this.block.visible=plugIn>0&&t<s.catchAt;
    const core=(.49+s.plugSize*.092*plugIn)*(1-.84*recall);
    const squeeze=pressure*(.29+.12*Math.sin(t*22)**2)*(1-p(t,s.collapse,s.collapse+.075));
    const spring=Math.sin(Math.PI*p(t,s.collapse,s.collapse+.23))*.36;
    const flight=p(t,s.collapse,s.recall),launch=1-(1-plugOut)**2;
    const seat=.45+.17*pressure;
    this.block.position.set(T.MathUtils.lerp(outlet.x+Math.cos(outlet.angle)*seat+2.26*launch,this.cast.x-this.cast.stageX,recall),
      T.MathUtils.lerp(1.10+Math.sin(Math.PI*flight**.51)*2.45,1.29,recall),
      T.MathUtils.lerp(outlet.z-Math.sin(outlet.angle)*seat+.61*launch,laneZ(this.cast.lane)-laneZ(this.cast.stageLane),recall));
    this.block.rotation.set(.11+flight*4.8,outlet.angle+flight*2.14,-Math.PI/2+flight*5.8+recall*.76);
    this.block.scale.set(core*(1+squeeze-spring*.5),core*(1-squeeze+spring),core*(1+squeeze*.82-spring*.56));
    this.walls.forEach((m,i)=>animateFront(m,t,{x:cfg.x-.71-i*.63+dist*.71,y:.02-dist*.37,z:i*.15,width:depth*(1.09+i*.035),
      height:(.95+cfg.pressureHeight*pressure)*(1-dist*.73),opacity:grow*(.28+pressure*.57)*(1-dist),
      curl:.12+pressure*.57+dist*.38,tilt:-pressure*.16-dist*.94,yaw:Math.PI*.50-i*.065}));
    this.fronts.forEach((m,i)=>{
      const start=s.breach+i*cfg.wingLag,reach=s.judge+i*.068;
      const course=p(t,start,reach),edge=1-(1-course)**1.51;
      const opacity=p(t,start,start+.11)*fade*(1-p(t,s.judge,s.recall+.39))*(.91-.10*i);
      const fan=smooth(p(course,0,.72));
      animateFront(m,t,{x:T.MathUtils.lerp(outlet.x+.25,worldWidth*.53,edge)-i*.31*fan,y:.05,
        z:T.MathUtils.lerp(outlet.z,(i-1)*.17,fan),width:T.MathUtils.lerp(1.54,depth*MARINE_MOTION.surge.depth,fan),
        height:(1.05+1.45*fan+.42*i)*(1-.43*edge),opacity,curl:.92*course+.44,tilt:-.36-.38*edge,yaw:Math.PI*.49+(i-1)*.12});
    });
    this.roar.position.set(floodFront,1.52,0);this.roar.scale.set(.66,.61,.89);
    waterMotion(this.roar,t,p(t,s.breach+.16,s.judge-.11)*letGo(t,s.judge,s.recall+.19)*q.flash*.53);
    this.fleet.count=wake>0?this.buoySamples.length:0;
    for(let j=0;j<this.fleet.count;j++){
      const a=this.buoySamples[j],f=frac(t*(.49+a.a*.81)+a.d),ahead=frac(j*.618);
      const x=t<s.breach?cfg.x+(a.a-.44)*3.8+leak*4.4*f:floodFront-(.24+a.b*3.16)*dist;
      const envelope=visible?1:wake*.34;
      const amplitude=(.36+a.d*2.4)*(leak*.4+fail*.6);
      const size=(.07+a.a*.22)*envelope*fade;
      this.o.position.set(x,.08+Math.abs(Math.sin(f*Math.PI*2))*amplitude,(ahead-.5)*depth*1.11);
      this.o.rotation.set(t*3+a.c*TAU,t*5+a.d*TAU,t*2+a.b*TAU);this.o.scale.setScalar(size*2.14);this.o.updateMatrix();
      this.fleet.setMatrixAt(j,this.o.matrix);
    }
    this.fleet.instanceMatrix.needsUpdate=true;
    return floodFront;
  }
}

export class ShipFinale extends MarineFinale{
  constructor(root,world,cast,s,q,env){
    super(root,world,cast,s,q,true,env);
    const stage=this.stage,cfg=MARINE_MOTION.ship;
    this.hull=ghostHull(stage,env,{large:true,sections:cfg.sections});
    this.docks=Array.from({length:s.docks},(_,i)=>this.makeDock(i));
    this.link=new MarineChains(stage,env,s.chains*q.links,metal(env,0x849cae,.31));
    this.iron=new MetalParticles(world,env,stage,q.metal,cast.id*683);
    this.tendrils=Array.from({length:s.arms},(_,i)=>({
      tube:new LiquidTube(stage,env,{detail:Math.round(12+13*q.detail)}),tool:armTool(stage,env,i),
      start:vector(0,0,0),end:vector(0,0,0),index:i
    }));
    this.vortex=field(stage,'magnetic');
    this.falls=Array.from({length:Math.round(cfg.falls*(.57+.43*q.detail))},(_,i)=>{
      const x=(i/Math.max(5,cfg.falls-1)-.5)*5.35,side=i%2?1:-1;
      const pipe=slide(stage,[vector(0,.19,0),vector(.19,-.38,side*.43),
        vector(i%3*.20,-1.40,side*.67),vector(.42,-2.24,side*.72)],.095+i%3*.034,i%3?WHITE:0x648cae);
      return {pipe,x,side,i};
    });
    this.beams=Array.from({length:6},()=>{const m=beam(stage,0x92d5ff,.049);world.bloom.mark(m);return m;});
    this.core=mesh(stage,new T.IcosahedronGeometry(.48,2),luminous(0x9bdbff,.83));
    world.bloom.mark(this.core);
    const rotation=new T.Quaternion().setFromEuler(new T.Euler(0,cfg.diveYaw,Math.PI/2));
    const scale=cfg.scale*(s.shipSize/30)*1.21;
    const tip=this.hull.bowTip.clone().multiply(vector(scale*cfg.diveLength,scale,scale));
    this.diveCenter=vector(-.25,cfg.waterline-tip.x,cfg.diveDepth);
    this.impactPoint=tip.applyQuaternion(rotation).add(this.diveCenter);
    this.tmp=new T.Vector3();
  }

  makeDock(i){
    const root=group(this.stage),grate=metal(this.env,0x40546c,.42),plate=metal(this.env,0x7091aa,.31);
    const motor=platform(root,this.env,{steel:true});motor.g.position.set(-.14,.50,0);motor.g.scale.setScalar(1.10);
    box(root,grate,0,.15,0,2.55,.23,1.47);
    for(const z of [-.68,.68]){
      box(root,plate,0,.37,z,2.41,.19,.15);
      for(const x of [-.97,.97])box(root,grate,x,.78,z,.19,1.06,.18);
    }
    const rotors=Array.from({length:2},(_,j)=>{
      const r=turbine(root,this.env,.32);r.g.position.set(j===0?-.70:.81,.49,.77);return r;
    });
    return {root,motor,rotors,i};
  }

  machines(t,wake,fade,opening){
    const {s,q,hull}=this,cfg=MARINE_MOTION.ship;
    const lift=smooth(opening),arm=p(t,s.operate,s.operate+.56),join=smooth(p(t,s.assemble,s.hold));
    const dropping=p(t,s.collapse,s.contact),impact=p(t,s.contact,s.judge);
    const breakAt=s.contact+s.fractureDelay,scatter=p(t,breakAt,s.recall+.47);
    const fracture=(i,span)=>p(t,breakAt+i*s.fractureStep,breakAt+i*s.fractureStep+span);
    const visible=t>=s.launch&&fade>.012;
    const scale=cfg.scale*(s.shipSize/30)*(1+.21*join),lengthScale=scale*T.MathUtils.lerp(1,cfg.diveLength,join);
    const hitY=this.diveCenter.y;
    const altitude=T.MathUtils.lerp(T.MathUtils.lerp(-.62,2.17,lift),hitY+1.94,join);
    const sinking=fracture(0,1.03),roll=fracture(hull.parts.length-2,.44);
    hull.g.visible=visible;
    hull.g.position.set(T.MathUtils.lerp(.18,this.diveCenter.x,join),altitude+(hitY-altitude)*dropping**2-sinking*1.13,
      T.MathUtils.lerp(cfg.depth+lift*.76,this.diveCenter.z,join));
    hull.g.rotation.set((1-join)*.12*Math.sin(t*4)+roll*.25,cfg.diveYaw+arm*.18*(1-join),
      T.MathUtils.lerp(-.15+Math.sin(t*3)*.06,Math.PI/2,join)+roll*.51);
    hull.g.scale.set(lengthScale,scale,scale);
    const bow=this.stage.worldToLocal(hull.g.localToWorld(this.tmp.copy(hull.bowTip))).clone();
    const impactPoint=this.impactPoint;
    const openingArmor=arm*(1-join);
    hull.parts.forEach(({section,x,i,width})=>{
      const side=i%2?1:-1,fold=smooth(fracture(i,.16)),peel=fracture(i,.44)**1.31;
      section.position.set(x+fold*.30+side*peel*(.41+(i%4)*.18),Math.sin(peel*Math.PI)*(.58+.15*(i%4)),
        side*(fold*.19+peel*(1.27+width+Math.abs(x)*.47)));
      section.rotation.set(side*peel*3.91,peel*(2.4+i%5*.68),side*fold*.58+peel*(1.31+side*1.7));
      section.scale.set(1-.22*fold-.39*peel,1+.08*fold-.26*peel,1-.41*peel);
    });
    const span=hull.parts.length-1;
    const bridgeBreak=fracture(Math.round(span*.57),.43);
    hull.bridge.position.y=.24+Math.sin(bridgeBreak*Math.PI)*1.74;
    hull.bridge.rotation.set(bridgeBreak*3.4,bridgeBreak*2.36,bridgeBreak*.87);
    hull.sidePanels.forEach(({g,x,sign},i)=>{
      const idx=Math.round(p(x,hull.parts[0].x,hull.parts.at(-1).x)*span),plateBreak=fracture(idx,.43);
      g.position.set(x+plateBreak*(i%3-.9)*2.22,-.036+.42*openingArmor+Math.sin(plateBreak*Math.PI)*.99,
        sign*(.74+.44*openingArmor+plateBreak*2.5));
      g.rotation.set(sign*(openingArmor*.91+plateBreak*3.8),plateBreak*Math.PI*2,plateBreak*sign*3.6);
      g.scale.setScalar(1-.68*plateBreak);
    });
    const tail=fracture(span,.47);
    hull.rotors.forEach(({g,rotor},i)=>{
      rotor.rotation.z=(i?1:-1)*t*(8+arm*14+join*11);
      g.position.z=(i?1:-1)*(.53+tail*2.19);g.rotation.y=Math.PI*.5+tail*1.83;
    });
    this.docks.forEach(({root,motor,rotors,i})=>{
      const sign=i%2?1:-1;
      const flight=Math.sin(scatter*Math.PI);
      root.visible=visible&&scatter<.99;root.position.set(sign*(3.69-join*2.01+scatter*1.53),-.60+lift*1.56+flight*2.2,-1.75+sign*.71+scatter*1.56);
      root.rotation.set(scatter*sign*.47,sign*.28+scatter*2.9,scatter*sign*3.30);
      root.scale.setScalar((.79+lift*.42)*(1-.50*join)*(1-.55*scatter));
      motor.joint.rotation.z=Math.sin(t*4)*.23-join*.49;motor.wheel.rotation.z=t*(3.9+arm*8.2);motor.signal.flares.rotation.y=t*7.15;
      for(const r of rotors)r.rotor.rotation.z=-t*18;
    });
    this.link.begin();
    const snapped=ready(t,s.collapse);
    for(let i=0;i<s.chains&&visible;i++){
      const dock=this.docks[i%this.docks.length],a=dock.root.position.clone();
      a.set(a.x+.48*(i%4-1.5),a.y+1.2+join*.32,a.z+(i%3)*.28);
      const b=this.stage.worldToLocal(hull.g.localToWorld(this.tmp.set((i-(s.chains-1)*.5)*.87,.24,i%2?.70:-.70))).clone();
      if(!snapped){
        this.link.strand(a,b,q.links,{sag:(1-join)*.51,rattle:.06*(1-join),width:.077,tilt:join*.3});
      }else{
        const broken=p(t,s.collapse,s.contact+.34),recoil=1-broken;
        const first=a.clone().lerp(b,.32*recoil),second=b.clone().lerp(a,.32*recoil);
        first.y-=broken*recoil*1.70;second.y-=broken*recoil*2.40;
        const split=Math.ceil(q.links*.53),slack={sag:.15+broken*.72,rattle:recoil*.24,width:.077,tilt:t*(i%2?2.7:-2.7)};
        this.link.strand(a,first,split,slack);
        this.link.strand(b,second,q.links-split,slack);
      }
    }
    this.link.end();
    this.falls.forEach(({pipe,x,side,i})=>{
      const clear=p(t,s.assemble+.06,s.hold-.07);
      const leak=lift*(.56+.43*arm)*(1-clear)*fade;
      pipe.position.copy(this.stage.worldToLocal(hull.g.localToWorld(this.tmp.set(x,-.08,side*.69))));
      pipe.position.z-=clear*(side>0?.91:.30);
      pipe.rotation.set(.16*scatter,side*.25,Math.sin(i+t*8)*.11+scatter*(i%3-.8));
      pipe.scale.setScalar(Math.max(.01,.88+arm*.56-scatter*.33));
      waterMotion(pipe,t*(1.6+i*.08),leak);
    });
    this.tendrils.forEach(({tube,tool,start,end,index})=>{
      const grow=arm*(1-smooth(p(t,s.assemble,s.hold)))*fade;
      const thrust=Math.sin(t*cfg.armRate-index*1.56)*.5+.5;
      const sign=index%2?1:-1;
      start.copy(this.stage.worldToLocal(hull.g.localToWorld(this.tmp.set((index-3.5)*.68,-.32,sign*.53))));
      end.set(start.x+sign*(.46+1.43*thrust)*grow,.23+.93*(1-thrust),start.z+sign*(.84+1.19*thrust)*grow);
      tube.update((u,pos)=>{
        pos.copy(start).lerp(end,u);pos.x+=Math.sin(u*4.1+t*6+index)*.52*Math.sin(u*Math.PI)*grow;
        pos.y-=Math.sin(Math.PI*u)*(.44+thrust*.22)*grow;
      },u=>(.20-.091*u)*(1+.17*Math.sin(t*6+u*10)),t,grow);
      tool.position.copy(end);tool.rotation.set(t*.93,index*.79,t*.75+thrust*.69);
      tool.scale.setScalar(grow*(.83+.59*thrust));tool.visible=grow>.014;
    });
    const cyclone=p(t,s.pressure,s.assemble),windDown=letGo(t,s.contact,s.recall+.39);
    setField(this.vortex,-.16,.11,-.077,1.6+cyclone*3.8,1.4+cyclone*3.7,t*1.73,
      (.26*wake+.55*cyclone)*fade*windDown);
    this.core.position.copy(bow);this.core.visible=join>.012&&scatter<.65;this.core.rotation.set(t*7,t*5,t*3);
    this.core.scale.setScalar(.24+join*.39+.38*impact);
    const arcPower=arm*letGo(t,s.hold-.27,s.hold-.09)*.72+impact*windDown;
    this.beams.forEach((m,i)=>{
      const a=i*2.399+t*3.18,r=.38+2.1*arm+impact*6.0;
      connectBeam(m,bow,vector(bow.x+Math.cos(a)*r,.18+Math.sin(a*a)*.65,bow.z+Math.sin(a)*r),
        arcPower*(.073+.27*Math.sin(t*18.8+i)**2)*q.flash);
    });
    this.iron.render(q.metal,(point,o,i)=>{
      const a=point.a+t*cfg.orbit*(i%2?1:-1),f=frac(point.delay+t*(.59+point.lift*.66));
      const visible=t>s.contact||t>.07+i%9*.024;
      if(!visible)return false;
      const r=point.r*(.51+opening*2.67+scatter*4.2),sourceX=T.MathUtils.lerp(this.cast.x-this.cast.stageX,bow.x,opening);
      o.position.set(sourceX+Math.cos(a)*r,.20+f*(1.8+scatter*4.5),Math.sin(a)*r*.78);
      o.rotation.set(f*7,point.a+t*3,a);
      const clear=1-.76*join*(1-p(t,s.contact,s.contact+.23));
      o.scale.setScalar(point.size*fade*(.44+opening*.86+scatter*.81)*clear);
      return fade>.017;
    });
    this.fronts.forEach((m,i)=>{
      const start=s.contact+i*.045,edge=p(t,start,s.judge);
      const sign=i===1?-1:1;
      animateFront(m,t,{x:impactPoint.x*(1-edge)+sign*edge*(worldWidth*.51+i*.31),y:.02,z:impactPoint.z+(i-1)*.28,
        width:depth*MARINE_MOTION.surge.depth,height:(3.09+.41*i)*(1-.39*edge),
        opacity:p(t,start,start+.084)*windDown*fade*(.88-i*.09),curl:.58+edge*.61,tilt:sign*(.17+.39*edge),yaw:Math.PI*.49+sign*.13});
    });
    this.roar.position.set(impactPoint.x,1.48,impactPoint.z);this.roar.scale.set(.59+impact*.66,.62,1.07);
    waterMotion(this.roar,t,impact*windDown*.64*q.flash);
    return t<s.contact?bow.x:impactPoint.x;
  }
}

import * as T from './three.js';
import {RULES,laneZ} from './config.js';
import {duckProgress as p} from './ducky-skill.js';
import {ARMORED_DUCK,STEEL_DUCK,armoredDucky,marineTravel} from './armored-ducky-skill.js';
import {TAU,StageBursts,captureStageFragments,column,releaseStage,updateStageFragments} from './stage-effects.js';
import {LiquidTube,MetalParticles,field,metal,setField,steelBucket,steelEnvironment} from './bucket-metal.js';
import {innerTube,parkSpray,stream,waterMist,waterMotion,waterWall} from './ducky-water.js';
import {AMBER,SEA,WHITE,MarineChains,armTool,blade,ghostHull,group,marineAnchor,platform,trafficCone,turbine} from './armored-marine-models.js';
import {DamFinale,MARINE_FX,MARINE_MOTION,ShipFinale} from './armored-marine-finale.js';

const ease=t=>t*t*(3-2*t),bell=t=>Math.sin(t*Math.PI),frac=t=>t-Math.floor(t);
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const driftX=(cast,t,reach)=>cast.x+cast.direction*t*reach*RULES.cell;
const fade=(t,start,end)=>1-p(t,start,end);

export function armoredDuckPose(u,time){
  const cast=u.meleeCast;
  if(!cast||!armoredDucky(cast.kind))return null;
  const s=ARMORED_DUCK[cast.kind][cast.star-1],steel=cast.kind===STEEL_DUCK,age=time-cast.started;
  if(cast.star===1){
    const charge=ease(p(age,0,s.wind)),hit=ease(p(age,s.wind,s.impact))*fade(age,s.impact,s.duration-.09);
    return {action:'idle',frame:.06,shift:Math.max(.10,Math.abs(cast.strikeX-cast.x)-.49)*hit-.05*charge*(1-hit),
      roll:.47*hit-.23*charge*(1-hit),lift:bell(p(age,s.wind,s.impact+.18))*.12,
      squat:.21*charge*(1-hit)+.12*bell(p(age,s.impact-.023,s.impact+.18)),pivot:.22,facingRoll:true,fullRoll:true};
  }
  if(cast.star===2){
    const raise=bell(p(age,.02,s.launch+.24)),throwing=bell(p(age,s.launch-.05,s.launch+.40));
    return {action:steel?'idle':'attack',frame:steel?.08+.15*throwing:.31+.49*throwing,roll:-.23*raise+.26*throwing,
      lift:.08*raise+.13*throwing,squat:.15*raise,pivot:.26,facingRoll:true};
  }
  if(cast.star===5){
    const t=age>=s.hold&&age<s.collapse?s.hold:age;
    const hover=p(t,.07,s.launch)*fade(t,s.pressure,s.collapse),bob=bell(p(t,s.catchAt-.07,s.duration))*Math.abs(Math.sin(t*43));
    return {action:t<s.launch?'attack':'idle',frame:.07+hover*.22,roll:steel?hover*.16:.12*Math.sin(t*4)*hover,
      lift:hover*(steel?.87:.23)+bob*.22,squat:.17*bob+.15*bell(p(t,s.hold-.52,s.collapse+.16)),
      coat:steel?hover*.64:0,flow:t,pivot:.30};
  }
  const hover=p(age,.12,.89)*fade(age,s.duration-.93,s.duration);
  return {action:cast.star===4?'attack':'idle',frame:.07+.61*p(age,0,s.duration),roll:Math.sin(age*5)*hover*.15,
    lift:(steel?.91:1.03)*hover,squat:.12*bell(p(age,0,.64)),coat:steel?.82*hover:0,flow:age,pivot:.32};
}

function socket(world,u){
  const actor=world.actors.entries.get(u.id);
  if(!actor)return {collar:v(u.x,.23,laneZ(u.lane)),head:v(u.x,.99,laneZ(u.lane))};
  const get=(x,y,z)=>world.scene.worldToLocal(actor.sprite.localToWorld(v(x,y,z)));
  return {collar:get(.035,.245,.044),head:get(-.123,.726,.029)};
}

class WaterWorkyard{
  constructor(root,world,cast,s,q,env,steel){
    this.cast=cast;this.s=s;this.q=q;this.steel=steel;this.env=env;
    this.stage=group(root);this.stage.position.set(cast.stageX,0,laneZ(cast.stageLane));
    const g=this.stage;
    this.units=Array.from({length:s.count},(_,i)=>{
      const m=platform(g,env,{steel}),payload=steel?marineAnchor(g,env):trafficCone(g,{buoy:true});
      const z=laneZ(cast.rows[i%cast.rows.length])-laneZ(cast.stageLane);
      const liquid=stream([v(0,.30,0),v(.67,1.42,.13),v(1.78,.93,.26),v(2.79,.15,.56)],steel?.18:.136,steel?0x9cbedc:WHITE).mesh;
      g.add(liquid);return {...m,payload,liquid,i,z};
    });
    this.chains=new MarineChains(g,env,q.links*s.count);
    this.pool=field(g,steel?'spiral':'haze');
    this.main=steel?ghostHull(g,env,{sections:8}):platform(g,env);
    if(!steel){
      this.roller=turbine(g,env,.71,{industrial:true});
      this.roller.g.rotation.y=Math.PI*.5;
      for(let i=0;i<6;i++){
        const cone=trafficCone(this.roller.rotor);const a=i*TAU/6;
        cone.position.set(Math.cos(a)*.50,Math.sin(a)*.50,.15);cone.rotation.z=a-Math.PI/2;cone.scale.setScalar(.51);
      }
    }
    this.waves=[-1,1].map(side=>{
      const w=waterWall(side,{metallic:steel?.73:0});g.add(w.g);return {w,side};
    });
    this.jets=[-1,1].map(side=>{
      const points=Array.from({length:28},(_,i)=>{
        const u=i/27,a=side*u*TAU*2.7,r=.25+.82*u;
        return steel?v(Math.cos(a)*r,u*2.98,Math.sin(a)*r):
          v(side*u*2.93,.32+bell(u)*(.91+side*.10),Math.sin(a*.69)*.19+side*u*.67);
      });
      const node=stream(points,steel?.19:.14,steel?0x9cb8d0:WHITE).mesh;g.add(node);return {node,side};
    });
    this.cloud=steel?new MetalParticles(world,env,g,Math.round(q.metal*.55),cast.id*9811):null;
  }

  update(t){
    const {cast,s,q,steel}=this,sign=cast.direction;
    const come=ease(p(t,.16,s.launch)),rush=p(t,s.launch,s.merge),gather=ease(p(t,s.merge,s.merge+.55));
    const burst=p(t,s.breakAt,s.duration),slam=p(t,s.breakAt,s.slam);
    const stageLane=laneZ(cast.stageLane),x0=cast.x-cast.stageX;
    const travel=p(t,s.merge,steel?s.breakAt:s.slam),x=x0+sign*(.47+3.8*travel);
    this.chains.begin();
    for(const m of this.units){
      const {i,z,payload,liquid,g,joint,wheel,signal,motor}=m;
      const side=i%2?-1:1,offset=(i%3-1)*1.53;
      const roll=bell(rush),blow=bell(burst);
      const unitFade=fade(t,s.breakAt+i*.04,s.duration);
      g.visible=come>.01&&unitFade>.02;
      g.position.set(T.MathUtils.lerp(x0*.54+offset+sign*(.67+1.4*roll),x+side*(.56+i%3*.55),gather)
          +offset*burst*.57,-.42+(steel?.91:.80)*come+.17*Math.sin(t*7+i)+blow*1.70,z+gather*side*.23+side*burst*.47);
      g.rotation.set(.09*Math.sin(t*4+i)+burst,side*.23+burst*TAU,.12*roll*side+blow*side*.84);
      g.scale.setScalar(Math.max(.01,come*(.70+.55*(1-gather))*(.30+.70*unitFade)));
      joint.rotation.z=-.29+.65*Math.sin(t*9+i)*rush+.31*burst;
      wheel.rotation.z=t*(steel?10:8);motor.rotor.rotation.z=-t*(9+5*roll);signal.flares.rotation.y=t*6.8+i;
      const fly=frac((t-s.launch)*(.93+i%3*.14)+i*.163);
      payload.visible=t>s.launch&&(t<s.merge+.35||t>s.breakAt&&t<s.duration-.10);
      payload.position.set(g.position.x+sign*fly*(1.47+1.59*roll),.24+bell(fly)*(1.09+i%3*.48)+burst*.62,
        z+side*bell(fly)*.48);
      payload.rotation.set(fly*4.01+i,fly*5.84,side*(fly*TAU+.19));
      payload.scale.setScalar(Math.max(.01,unitFade*(.47+i%3*.13+roll*.19)));
      if(come>.08&&unitFade>.02){
        const from=m.g.position.clone().add(v(-.42,.61,0));
        const to=steel?(t<s.merge?payload.position:v(x+(i-2.5)*.54,1.19+gather*1.37,z*.58)):payload.position;
        this.chains.strand(from,to,q.links,{sag:steel?.45+fly*.21:.13,rattle:.08+burst*.24,width:steel?.077:.059,tilt:t*.47});
      }
      liquid.position.copy(payload.position).lerp(g.position,.64);liquid.position.y-=.34;
      liquid.rotation.y=side*.56+t*.44;liquid.scale.set(.73+gather*.42,.72+burst*.68,.65);
      waterMotion(liquid,t*1.68,come*unitFade*(.17+.52*roll+.56*bell(burst)));
    }
    this.chains.end();
    setField(this.pool,x,.067,0,2.41+travel*2.18,Math.max(2,cast.rows.length*.87),t*1.12,come*.46*fade(t,s.breakAt,s.duration));
    if(steel){
      const {main}=this;
      main.g.visible=gather>.014&&burst<.98;
      main.g.position.set(x,-.68+gather*2.26+bell(burst)*.61,-.38);
      main.g.scale.setScalar(.78-.24*burst);main.g.rotation.set(.10,Math.PI*ease(p(t,s.merge+.19,s.breakAt)),-.22+gather*.30+burst*.33);
      main.parts.forEach(({section,x,i})=>{
        const side=i%2===0?-1:1;
        section.position.set(x+burst*(i-3.5)*.50,bell(burst)*(.40+(i%4)*.31),side*burst*2.19);
        section.rotation.set(burst*(i%3+1),side*burst*2.31,burst*side*.82);section.scale.setScalar(1-.70*burst);
      });
      main.rotors.forEach(({rotor})=>{rotor.rotation.z=-t*22;});
      this.cloud.render(Math.round(q.metal*.55),(r,o,i)=>{
        if(t<.13+i%7*.048)return false;
        const a=r.a+t*(4+i%2*3),radius=r.r*(.55+gather*1.52+burst*2.31),f=frac(r.lift+t*.86);
        o.position.set(x+Math.cos(a)*radius,.15+f*(1.16+bell(burst)*2.72),Math.sin(a)*radius);
        o.rotation.set(a,TAU*f,a*.38);o.scale.setScalar(r.size*come*(1-.88*burst));return true;
      });
    }else{
      this.main.g.visible=gather>.015&&burst<.96;
      this.main.g.position.set(x,.58+bell(burst)*1.17,.24);this.main.g.scale.setScalar(gather*1.78*(1-.67*burst));
      this.main.g.rotation.set(.10,.25,burst*1.71);this.main.joint.rotation.z=Math.sin(t*7)*.51;
      this.main.motor.rotor.rotation.z=t*15;
      this.roller.g.visible=gather>.02&&burst<.99;
      this.roller.g.position.set(x+sign*(.96+slam*.86),.69+bell(slam)*2.15,-.24);
      this.roller.g.rotation.y=Math.PI*.5+burst*.31;this.roller.rotor.rotation.z=sign*t*21;
      this.roller.g.scale.setScalar(gather*(1.21-.79*burst));
    }
    this.waves.forEach(({w,side})=>{
      const height=.84+gather*(steel?1.56:.76)+bell(burst)*1.11;
      w.g.visible=gather>.010&&burst<.98;
      w.g.position.set(x+side*.39,height*.45,side*(.73+burst*1.8));w.g.rotation.set(0,side*1.08,side*.29);
      w.g.scale.set(cast.rows.length*.93,height,1);
      w.panel.material.uniforms.curl.value=.54+burst*.39;w.panel.material.uniforms.t.value=t*1.64;
      w.panel.material.uniforms.alpha.value=gather*fade(t,s.slam,s.duration)*.72;waterMotion(w.lip,t,gather*.56*(1-burst));
    });
    this.jets.forEach(({node,side})=>{
      node.position.set(x+side*.79,.17,side*(.72+travel*.43));
      node.rotation.set(side*burst*.57,t*side*(steel?7.8:2.11),side*.24);
      node.scale.set(1+burst*.52,.56+gather*.77,1+burst*.55);
      waterMotion(node,t*2.65,gather*fade(t,s.slam,s.duration)*(.64+.19*Math.sin(t*8+side)));
    });
  }
}

export class ArmoredDuckyVFX{
  entries=new Map();
  fragments=[];
  drops=[];
  contacts=[];
  constructor(world){
    this.world=world;this.env=steelEnvironment();this.bursts=new StageBursts(world);
  }
  quality(){return MARINE_FX[this.world.reduced?'still':this.world.quality]??MARINE_FX.full;}
  armor(root,steel){return steel?steelBucket(this.env,root):{group:trafficCone(root)};}
  create(cast){
    const q=this.quality(),s=ARMORED_DUCK[cast.kind][cast.star-1],steel=cast.kind===STEEL_DUCK;
    const root=group(this.world.scene),helmet=this.armor(root,steel),collar=innerTube(0xffcc20,true);
    root.add(collar);
    const mist=steel?field(root,'magnetic'):waterMist();
    if(!steel)root.add(mist);
    const particles=cast.star<5?parkSpray(root,Math.round(q.spray*.40),cast.id):null;
    const e={root,q,steel,helmet,collar,mist,particles};
    if(cast.star===2){
      e.shots=Array.from({length:s.count},(_,i)=>{
        const shot=steel?blade(root,this.env,i):{g:trafficCone(root,{buoy:true})};
        const wake=stream([v(-.77,.02,0),v(-.30,-.07,.14),v(.31,0,-.12),v(.75,.047,0)],.072,
          steel?WHITE:0x76e5fc).mesh;
        shot.g.add(wake);return {...shot,wake};
      });
    }
    if(cast.star===3){
      e.column=column(steel?WHITE:SEA,.49,2.66);root.add(e.column);
      if(steel)e.arms=Array.from({length:s.count},(_,i)=>({
        node:new LiquidTube(root,this.env,{detail:Math.round(q.detail*19+10)}),tool:armTool(root,this.env,i)
      }));
      else{
        e.buoys=Array.from({length:s.count},()=>trafficCone(root,{buoy:true}));
        e.links=new MarineChains(root,this.env,s.count*q.links,metal(this.env,0xe59828,.31));
        e.flows=e.buoys.map((_,i)=>{
          const a=i*TAU/s.count,r=2.0;
          const m=stream([v(Math.cos(a)*r,.24,Math.sin(a)*r),v(Math.cos(a)*.88,1.47,Math.sin(a)*.83),
            v(-Math.cos(a)*.62,1.08,-Math.sin(a)*.80),v(-Math.cos(a)*1.55,.16,-Math.sin(a)*1.79)],.112,WHITE).mesh;
          root.add(m);return m;
        });
      }
    }
    if(cast.star===4)e.works=new WaterWorkyard(root,this.world,cast,s,q,this.env,steel);
    if(cast.star===5)e.finale=steel?new ShipFinale(root,this.world,cast,s,q,this.env):new DamFinale(root,this.world,cast,s,q,this.env);
    this.entries.set(cast.id,e);return e;
  }

  props(e,u,cast,s,t){
    const {collar,helmet,steel}=e,{head,collar:waist}=socket(this.world,u),facing=cast.direction;
    const charge=cast.star===1?ease(p(t,0,s.wind))*fade(t,s.wind,s.impact):0;
    const hit=cast.star===1?bell(p(t,s.impact-.064,s.impact+.19)):0;
    const catches=cast.star===5?Math.abs(Math.sin(t*37))*p(t,s.catchAt-.02,s.catchAt)*fade(t,s.catchAt,s.duration):0;
    collar.position.copy(waist);
    collar.rotation.set(.12,facing===-1?0:Math.PI,-facing*hit*.17);
    collar.scale.set(.57*(1+.20*charge-.19*hit+.29*catches),.54*(1-.40*charge+.22*hit-.24*catches),
      .64*(1+.19*charge-.14*hit+.29*catches));
    helmet.group.visible=cast.star!==5||t<(steel?s.launch:s.pressure)||t>=s.catchAt;
    if(cast.star===2&&!steel&&t>=s.launch&&t<s.duration-.20)helmet.group.visible=false;
    helmet.group.position.copy(head);helmet.group.position.x+=facing*.074*hit;
    const headTilt=cast.star===1?-(.21*charge-.53*hit)*facing:0;
    helmet.group.rotation.set(.06,cast.star===3?t*(steel?2.8:s.turns*TAU/s.duration):.12,headTilt);
    helmet.group.scale.setScalar((steel?.67:.54)*(1+.15*charge+.11*hit+catches*.10));
    if(helmet.seams){
      helmet.seams.t.value=t;
      helmet.seams.charge.value=.30+.78*charge+.94*hit;
    }
    return {head,waist};
  }

  local(e,u,cast,s,t){
    const {steel,q}=e,z=laneZ(cast.lane);
    const {head,waist}=this.props(e,u,cast,s,t);
    const vanish=fade(t,s.duration-.28,s.duration);
    setField(e.mist,cast.x,.054,z,1.22+cast.star*.27,1.01+cast.star*.20,t,
      .36*p(t,.01,.30)*vanish);
    e.particles?.draw(t,Math.max(0,bell(p(t,0,s.duration)))*q.flash,(r,clock,kind)=>{
      const a=r.a+clock*(2.7+kind*.13),f=frac(clock*(.62+r.d)+r.b),rad=(.22+r.c*1.54)*(.55+f*.64);
      return {x:waist.x+Math.cos(a)*rad,y:.12+f*(.31+r.b*1.26),z:waist.z+Math.sin(a)*rad,
        fade:Math.sin(f*Math.PI)*.86,stretch:1+r.b*2.1};
    });
    if(cast.star===2)e.shots.forEach(({g,edge,wake},i)=>{
      const item=cast.payload[i],travel=marineTravel(t,item,s);
      const fadeAt=item.at+s.travel+s.returning,fadeShot=p(t,fadeAt,fadeAt+.17);
      const flight=p(t,item.at,item.at+s.travel);
      g.visible=t>=item.at&&fadeShot<.99;
      g.position.set(driftX(cast,travel,s.reach),.13+(steel?.11:.48)*Math.abs(Math.sin(flight*TAU*2.3+i*.39)),
        z+Math.sin(flight*5.59+i*1.17)*.24);
      g.rotation.set(steel?Math.PI*.42+t*6.9:t*5.9,cast.direction===-1?t*9.6:t*-9.6,t*8.1+i*.29);
      g.scale.setScalar((steel?.72:.70)*(1-fadeShot*.96));
      if(edge)waterMotion(edge,t*1.8,vanish*.88);
      waterMotion(wake,t*2,p(t,item.at,item.at+.10)*vanish*.73);
    });
    if(cast.star===3)this.rankThree(e,cast,s,t,head);
    if(e.works)e.works.update(t);
  }

  rankThree(e,cast,s,t,head){
    const power=p(t,.17,.66)*fade(t,2.62,s.duration),x0=cast.stageX,z0=laneZ(cast.stageLane);
    e.column.position.set(cast.x,.51,laneZ(cast.lane));
    e.column.scale.set(1+power*.43,.71+power*.31,1);
    waterMotion(e.column,t*1.8,power*.65);
    if(e.steel){
      e.arms.forEach(({node,tool},i)=>{
        const move=s.hits[Math.min(i,s.hits.length-1)].at;
        const swing=p(t,move-.26,move)*fade(t,move,move+.34);
        const crash=p(t,2.23,2.61)*fade(t,2.61,s.duration);
        const lane=cast.rows[i%cast.rows.length],side=i%2?1:-1;
        const end=v(cast.x+cast.direction*(.53+swing*3.27+crash*2.87),.19+(1-swing)*1.22*power-.66*crash,laneZ(lane)+side*.36);
        node.update((u,out)=>{
          out.copy(head).lerp(end,u);
          out.y+=bell(u)*(1.08*swing+.44*power);
          out.z+=bell(u)*side*(.65+swing*.53);
        },u=>(.17-.062*u)*(1+.15*Math.sin(t*12+u*8)),t,power);
        tool.visible=power>.016;tool.position.copy(end);tool.rotation.set(swing*2.9,t*4.1+i,side*.39+crash*2.21);
        tool.scale.setScalar(power*(.55+.43*swing+.23*crash));
      });
    }else{
      e.links.begin();
      const rise=ease(p(t,.13,.74)),burst=p(t,s.hits.at(-1).at,s.duration);
      const points=e.buoys.map((g,i)=>{
        const a=i*TAU/e.buoys.length,roll=bell(burst);
        g.position.set(x0+Math.cos(a)*(2.07+burst*1.14),-.36+rise*.83+Math.sin(t*8+i)*.13+roll*.92,
          z0+Math.sin(a)*Math.max(.68,cast.rows.length*.56));
        g.visible=power>.015;g.rotation.set(.11*Math.sin(t*7+i)+burst*.67,a,-roll*.43);
        g.scale.set(.68*rise*(1+roll*.29),.71*rise*(1-roll*.13),.68*rise);
        return g.position;
      });
      points.forEach((from,i)=>{
        if(power>.021)e.links.strand(from,points[(i+1)%points.length],e.q.links,{sag:.18+burst*.48,rattle:.13,width:.068,tilt:t});
        const m=e.flows[i];m.position.set(x0,.16,z0);m.rotation.y=t*.51;m.scale.set(1,1,.78+cast.rows.length*.048);
        waterMotion(m,t*2.8,power*(.61+.31*Math.sin(t*9+i)**2));
      });
      e.links.end();
    }
  }

  event(e){
    const q=this.quality();
    if(e.type==='shieldBreak'&&armoredDucky(e.unitType)){
      const root=group(this.world.scene),prop=this.armor(root,e.unitType===STEEL_DUCK);
      this.drops.push({root,prop,start:e.at,e});return;
    }
    if(e.type!=='meleeSkill'||!armoredDucky(e.kind))return;
    const steel=e.kind===STEEL_DUCK,color=steel?WHITE:0x67dcf2;
    if(e.cue==='damVerdict'||e.cue==='shipVerdict'){
      captureStageFragments(this.world,e,this.fragments,this.bursts,{base:steel?0x536f8d:0x60bdc7,light:steel?0xd9f9ff:0xffe19d,
        color:steel?0x9fceed:0x7acb95,reduced:q.detail<.6,crystal:steel,accent:steel?0x577d9a:AMBER,burstScale:.9,immediateShatter:true});
      for(const t of e.victims)this.bursts.spawn({...e,id:t.id,x:t.x,lane:t.lane},
        {color,count:Math.round(8*q.detail),radius:.78,life:.49,rings:false});
      return;
    }
    if(e.cue==='marineHeadbutt'){this.contacts.push(e);return;}
    if(e.cue==='contact'&&['magnetBlade','buoyBounce'].includes(e.impact)){
      this.bursts.spawn(e,{color:steel?0xb3e8ff:AMBER,count:Math.round(9*q.detail),radius:.62,life:.40,blades:steel,rings:!steel});
      return;
    }
    const splash={
      barrierJet:[1.01,13,.45,1.3],barrierBurst:[2.0,22,.69,2.52],
      armorArm:[1.02,12,.43,1.2],armorCrash:[2.02,23,.62,2.51],
      platformToss:[1.1,15,.49,1.24],platformRoll:[1.44,18,.55,1.52],platformBurst:[2.45,30,.88,3.10],
      winchAnchor:[1.34,16,.52,1.6],wreckTwister:[1.52,20,.62,2.13],wreckCrush:[2.34,30,.81,2.98],
      marineBreach:[1.37,23,.57,.96],marineWaterHit:[2.15,37,.78,2.89],marineReturn:[.82,9,.46,0]
    }[e.cue];
    if(!splash)return;
    const [radius,n,life,jet]=splash;
    const impact=e.cue==='marineWaterHit'?this.entries.get(e.castId)?.finale?.impactPoint:null;
    const x=e.x+(impact?.x??0),impactLane=e.lane+(impact?.z??0)/RULES.laneGap;
    (e.rows??[impactLane]).forEach((lane,i)=>{
      this.bursts.spawn({...e,x,lane,id:e.id+i,at:e.at+i*.033},
        {color:i%2?(steel?0x7dbfe4:AMBER):color,radius,count:Math.round(n*q.detail),life,jet,blades:steel,lightning:steel&&i===0&&!this.world.reduced});
    });
  }

  quiet(b){
    return b.units.some(u=>{
      if(!armoredDucky(u.type)||u.meleeCast?.star!==5)return false;
      const s=ARMORED_DUCK[u.type][4],age=b.time-u.meleeCast.started;
      return age>=s.hold-1e-8&&age<s.collapse-1e-8;
    });
  }

  update(b){
    const active=new Set(),q=this.quality();this.screen=null;
    for(const u of b.units){
      const cast=u.meleeCast;
      if(!cast||!armoredDucky(cast.kind))continue;
      const s=ARMORED_DUCK[cast.kind][cast.star-1],age=b.time-cast.started;
      active.add(cast.id);
      let entry=this.entries.get(cast.id);
      if(entry&&entry.q!==q){releaseStage(entry.root);entry=null;}
      entry??=this.create(cast);
      const hold=cast.star===5&&age>=s.hold&&age<s.collapse;
      this.local(entry,u,cast,s,hold?s.hold:age);
      if(entry.finale){
        entry.finale.update(b,age);
        const slam=entry.steel?s.contact:s.breach+.13;
        const pulse=bell(p(age,slam,slam+.33))*q.flash*MARINE_MOTION.warp;
        const impact=entry.finale.impactPoint;
        if(pulse>.008)this.screen={id:cast.id,x:cast.stageX+(impact?.x??0),lane:cast.stageLane+(impact?.z??0)/RULES.laneGap,y:.78,gray:0,pulse};
      }
    }
    for(const [id,e] of this.entries)if(!active.has(id)){releaseStage(e.root);this.entries.delete(id);}
    for(const e of this.contacts){
      const helmet=this.entries.get(e.castId)?.helmet.group;
      const at=helmet?this.world.scene.worldToLocal(helmet.localToWorld(v(e.direction*.29,.03,.09))):v(e.x,.9,laneZ(e.lane));
      this.bursts.spawn({...e,x:T.MathUtils.lerp(at.x,e.x,.44)},
        {color:e.kind===STEEL_DUCK?WHITE:AMBER,count:Math.round(q.detail*17),radius:.88,life:.37,height:at.y,rings:false,blades:true});
      this.bursts.spawn(e,{color:SEA,count:Math.round(q.detail*16),radius:.97,life:.42});
    }
    this.contacts.length=0;
    this.drops=this.drops.filter(({root,prop,start,e})=>{
      const t=p(b.time,start,start+.63);
      if(t===1){releaseStage(root);return false;}
      prop.group.position.set(e.x-e.direction*t*.92,.21+(1-t)*.77+bell(t)*.49,laneZ(e.lane)+t*.24);
      prop.group.rotation.set(t*4.84,t*5.14,t*3.7);prop.group.scale.setScalar(.61*(1-t*.75));return true;
    });
    this.fragments=updateStageFragments(this.fragments,b.time);this.bursts.update(b.time);
  }

  get lit(){return this.entries.size>0||this.bursts.live.length>0||this.fragments.length>0;}
  clear(){
    for(const e of this.entries.values())releaseStage(e.root);
    for(const item of [...this.drops,...this.fragments])releaseStage(item.root);
    this.entries.clear();this.drops=[];this.fragments=[];this.contacts=[];this.screen=null;this.bursts.clear();
  }
  dispose(){this.clear();this.bursts.dispose();this.env.dispose();}
}

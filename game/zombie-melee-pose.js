import {SHELL_STARS,shellStormTurn} from './shell-zombie-skill.js';
import * as T from './three.js';
import {NORMAL_STARS} from './normal-zombie-skill.js';
import {shieldIsThrown,SHIELD_STARS} from './shield-zombie-skill.js';

const smooth=T.MathUtils.smoothstep;
const rad=T.MathUtils.degToRad;
const envelope=(t,start,peak,end)=>smooth(t,start,peak)*(1-smooth(t,peak,end));

function strikePose(age,hits,before=.17,after=.17){
  let strength=0,index=0;
  for(const [i,hit] of hits.entries()){
    const weight=envelope(age,hit-before,hit,hit+after);
    if(weight>strength){strength=weight;index=i;}
  }
  return {strength,index};
}

function shellPose(cast,age){
  const s=SHELL_STARS[cast.star-1],p={clip:'normal-bite',frame:.25,squat:0,lean:0,reach:0,yaw:0,lift:0,scale:1};
  const attach=(begin,end)=>{if(age<begin||age>end)p.clip='shell-attack';};
  if(cast.star===1){
    const load=envelope(age,0,.27,.48),hit=envelope(age,.40,s.hits[0],.72);
    p.frame=.18+.72*hit;p.lean=-.43*load+.62*hit;p.squat=.18*load+.24*hit;p.reach=.24*hit;
    attach(.13,.95);
  }else if(cast.star===2){
    const wind=smooth(age,.11,s.launch),toss=envelope(age,.29,s.launch,.66);
    const catchForce=envelope(age,s.catchAt-.13,s.catchAt+.015,s.duration);
    p.yaw=rad(s.bodyTurn)*wind;p.frame=.18+.61*Math.max(toss,catchForce);
    p.lean=-.31*toss-.40*catchForce;p.squat=catchForce*.20;
    attach(.12,1.94);
  }else if(cast.star===3){
    const tuck=smooth(age,.13,.53)*(1-smooth(age,s.release-.16,s.release+.22));
    const leap=envelope(age,s.release-.10,s.release+.12,s.release+.55);
    p.squat=.40*tuck;p.scale=1-.71*tuck;p.reach=-.33*tuck+.29*leap;
    p.lean=.38*tuck+.31*leap;p.lift=leap*.67;p.frame=.23+.64*leap;
    attach(.10,s.duration-.10);
  }else if(cast.star===4){
    const turn=smooth(age,s.spinStart,s.spinEnd),lift=envelope(age,s.spinEnd,3.20,3.40);
    const hit=envelope(age,3.22,s.hits.at(-1),3.77);
    p.yaw=rad(shellStormTurn(age));p.frame=.26+lift*.58+hit*.31;
    p.squat=.21*turn*(1-smooth(age,s.spinEnd,3.2))+.30*hit;
    p.lean=-.26*lift+.56*hit;p.reach=.17*hit;
    attach(.13,s.duration-.08);
  }else{
    const weight=envelope(age,.02,.69,s.throwAt+.15),toss=envelope(age,.84,s.throwAt+.15,1.46);
    const drop=envelope(age,s.drop-.14,s.impact,s.judge),drag=smooth(age,s.recall,s.duration);
    p.frame=.18+.64*Math.max(toss,drop);p.squat=.43*weight+.26*drop;
    p.lean=-.33*weight+.54*toss+.68*drop+.22*drag;
    p.lift=.28*toss;p.tremor=weight*.55;p.reach=.22*drop-.18*drag;
    attach(.11,s.duration-.028);
  }
  return p;
}

export function meleePose(u,time){
  const cast=u.meleeCast;
  if(!cast)return null;
  const age=time-cast.started,shield=cast.kind==='shield',star=cast.star;
  if(cast.kind==='shell')return shellPose(cast,age);
  const s=(shield?SHIELD_STARS:NORMAL_STARS)[star-1];
  const {strength,index}=strikePose(age,s.hits??[]);
  const p={frame:.17+strength*.66,squat:strength*.12,lean:strength*.22,reach:strength*.18,yaw:0,lift:0,scale:1,eye:0};
  let walking=false;
  if(shield){
    if(star===1){
      const load=envelope(age,0,.32,.48);
      p.squat=.29*load+.12*strength;p.lean+=load*.16;p.reach+=strength*.20;
    }else if(star===2){
      const throwForce=envelope(age,.05,s.launch,s.launch+.16);
      const recoil=envelope(age,s.catchAt-.08,s.catchAt+.025,s.duration);
      p.yaw=rad(s.bodyTurn)*smooth(age,.02,s.launch);
      p.lean=-.42*throwForce-.28*recoil;p.reach=.25*throwForce-.16*recoil;p.squat=.17*recoil;
      p.frame=.22+throwForce*.64+recoil*.36;
    }else if(star===3){
      const guard=smooth(age,0,.44)*(1-smooth(age,s.hits[0]-.15,s.hits[0]+.22));
      p.squat=.30*guard+.08*strength;p.lean=.04*guard+strength*.38;p.reach=strength*.30;p.frame=.12+guard*.25+strength*.54;
    }else if(star===4){
      const plant=envelope(age,.09,s.deploy,.65);
      p.squat=.31*plant+.12*strength;p.lean=.30*(plant+strength);p.reach=.12*strength;p.frame=.21+.67*Math.max(plant,strength);
    }else{
      const set=envelope(age,.1,.42,.72);
      const drop=envelope(age,s.drop-.11,s.impact,s.judge);
      p.squat=.33*set+.22*drop;p.lean=.30*set+.49*drop;
      p.lift=1.16*smooth(age,.62,1.78)*(1-smooth(age,s.recall,s.duration));
      p.yaw=rad(18)*envelope(age,s.compress,s.hold,s.drop);
      p.frame=.17+.39*Math.max(set,drop)+.31*envelope(age,3.67,4.13,s.drop);
    }
  }else{
    if(star===1){
      const load=envelope(age,.02,.20,.33);
      p.lean=.40*strength;p.reach=.36*strength;p.squat=.16*load;
    }else if(star===2){
      const load=envelope(age,.06,.46,s.hits[0]);
      p.yaw=rad(s.bodyTurn)*load;p.lean= -.26*load+.44*strength;p.reach=.42*strength;
    }else if(star===3){
      const load=envelope(age,.03,.29,.62),rush=smooth(age,.40,.52)*(1-smooth(age,.69,.85));
      p.squat=.36*load;p.lean=.29*rush+.20*strength;p.reach=.12*strength;
      p.eye=smooth(age,.13,.41)*(1-smooth(age,1.73,2));
      p.tremor=load;
      if(age<s.dashEnd&&age>s.dashStart){walking=true;p.frame=(age*9)%1;}
    }else if(star===4){
      const howl=envelope(age,.07,.28,.54),slam=envelope(age,2.12,2.32,2.58);
      p.lean=-.40*howl+(index%2===0?.27:-.16)*strength+.52*slam;
      p.yaw=rad(index%2===0?44:-49)*strength;p.reach=.22*strength;p.squat=.31*slam;
      p.eye=.45*smooth(age,.10,.35)*(1-smooth(age,2.52,2.8));
    }else{
      const awaken=smooth(age,.12,.8)*(1-smooth(age,3,s.duration));
      const pull=envelope(age,2.16,2.68,2.86);
      const finish=envelope(age,2.71,s.judge,3.15);
      p.scale=1+(s.awakenScale-1)*awaken;p.eye=awaken;p.tremor=envelope(age,.05,.44,.80);
      p.squat=.22*pull+.20*finish;p.reach=.41*finish+.19*strength;
      p.lean=.33*strength-.35*pull+.51*finish;
      const spin=smooth(age,s.hits[3]-.16,s.hits[3]+.12);
      p.yaw=rad((index===3?0:[35,-42,22][index])*strength+s.bodyTurn*spin-66*pull);
      p.frame=.15+.75*Math.max(strength,finish);
      if(age<s.dashEnd&&age>s.dashStart){walking=true;p.frame=(age*10)%1;p.lean=.41;}
    }
  }
  p.clip=(shield&&!shieldIsThrown(u,time)&&!(star===5&&age>=.4&&age<5.98)?'shield':'normal')+(walking?'-walk':'-bite');
  return p;
}

export function applyMeleePose(entry,unit,pose,time,mirrored,reduced){
  const {sprite}=entry,motion=reduced?.52:1,face=mirrored?unit.direction:-unit.direction;
  const vibration=(pose.tremor??0)*motion;
  sprite.scale.x*=pose.scale*(1+pose.squat*.28);
  sprite.scale.y*=pose.scale*(1-pose.squat*.76);
  sprite.position.x+=unit.direction*pose.reach*motion+Math.sin(time*57)*.035*vibration;
  sprite.position.y+=pose.lift*motion+Math.sin(time*63)*.029*vibration;
  sprite.rotateY(pose.yaw*(mirrored?-1:1));
  sprite.rotateZ(face*pose.lean*motion);
  entry.bars.position.y+=pose.lift*motion+(pose.scale-1)*entry.height;
  entry.level.position.y+=pose.lift*motion+(pose.scale-1)*entry.height;
}

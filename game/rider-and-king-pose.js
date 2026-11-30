import {DOLPHIN,dolphinMounted,dolphinProgress as p} from './dolphin-skill.js';
import {KING,concertPlatform,kingProgress} from './dance-king-skill.js';

const TAU=Math.PI*2;
const pulse=(age,start,end)=>Math.sin(Math.PI*p(age,start,end));
const loop=value=>((value%1)+1)%1;

export function riderPose(unit,time){
  const cast=unit.dolphinCast;
  if(!cast){
    if(!dolphinMounted(unit))return unit.mode==='idle'?{action:'walk',frame:.10}:null;
    if(unit.mode==='bite'){
      const lunge=pulse(time-(unit.reserveActionAt??time),0,.31);
      return {action:'mount-swim',frame:.18+.52*lunge,shift:.17*lunge,roll:-.23*lunge};
    }
    return {action:unit.star===1?(unit.mode==='walk'?'mount-walk':'idle'):'mount-swim'};
  }
  const age=Math.max(0,time-cast.start),spec=DOLPHIN[cast.star];
  if(cast.star===1){
    if(age<spec.approach)return {action:'mount-swim',frame:loop(age*7),roll:-.22*p(age,0,spec.approach)};
    const arc=p(age,spec.approach,spec.land),down=p(age,spec.land-.10,spec.duration);
    if(age>=spec.land-.12)return {action:'mount-land',frame:.28+.72*down,lift:pulse(age,spec.approach,spec.land)*1.21};
    return {action:'mount-lift',frame:.18+.76*arc,lift:Math.sin(Math.PI*arc)*1.22,roll:.48*(1-2*arc)};
  }
  if(cast.star===2){
    return {action:'mount-swim',frame:loop(age*6),yaw:TAU*p(age,.15,spec.fire+.17),
      lift:.29*pulse(age,.08,spec.fire+.32),roll:.26*pulse(age,0,.44)};
  }
  if(cast.star===3){
    if(unit.dolphinSubmerged)return {hidden:true};
    const rise=pulse(age,spec.surface,spec.contact+.25);
    return {action:age>=spec.surface?'mount-lift':'mount-swim',frame:age>=spec.surface?.25+.6*rise:loop(age*5),
      lift:.59*rise,roll:age>=spec.surface?.38*rise:-.56*p(age,.10,spec.dive),depth:-.20*pulse(age,.12,spec.surface)};
  }
  if(cast.star===4){
    const turn=p(age,spec.lift,spec.land-.08);
    return {action:age<spec.lift||age>=spec.land?'mount-swim':'mount-lift',frame:age<spec.lift||age>=spec.land?loop(age*5):.67,
      lift:1.61*pulse(age,spec.lift,spec.land),roll:TAU*turn-.34*pulse(age,spec.land-.08,spec.land+.17)};
  }
  const up=p(age,spec.lift,spec.apex),down=p(age,spec.dive,spec.slam),yaw=TAU*2*up;
  const lift=(2.6*up+.46*p(age,spec.apex,spec.giant))*(1-down*down);
  const orbit=.50*Math.sin(Math.PI*up);
  return {action:age<spec.lift||age>=spec.slam?'mount-swim':'mount-lift',frame:age<spec.lift||age>=spec.slam?loop(age*6):.66,
    yaw,lift,shift:orbit*Math.cos(yaw),depth:orbit*Math.sin(yaw),roll:-.88*Math.sin(Math.PI*down)};
}

export function kingPose(unit,time){
  const cast=unit.kingCast;
  if(!cast)return null;
  const age=Math.max(0,time-cast.start),spec=KING[cast.star];
  const motion={action:'show-dance',frame:loop(age*1.18)};
  if(cast.star===1){
    return {...motion,action:'summon',frame:loop(age/ .37),turn:Math.floor(age/.37)%2===1,
      roll:Math.sin(age*TAU*2.7)*.17};
  }
  if(cast.star===2){
    return {...motion,action:age<.42?'summon':'show-dance',frame:loop(age*2.15),yaw:TAU*p(age,.37,spec.command),
      roll:-.30*pulse(age,.83,1.45),shift:.19*pulse(age,.68,1.42)};
  }
  if(cast.star===3){
    return {...motion,action:age<.80?'moonwalk':'show-dance',frame:age<.8?loop(age*1.61):.76+Math.sin(age*12)*.16,
      shift:.53*pulse(age,0,.88),roll:.22*pulse(age,0,1.02),lift:.13*pulse(age,.71,2.43)};
  }
  if(cast.star===4){
    return {...motion,action:age<.65?'summon':'show-dance',frame:age<.65?.48+.39*p(age,0,.58):.39+.42*p(age,.65,spec.revive),
      roll:.29*pulse(age,.35,2.72),lift:.20*pulse(age,.72,spec.revive)};
  }
  const cue=spec.concert,bow=age>=cue.bow,gesture=p(age,cue.bow,cue.bowReady);
  const solo=kingProgress(age,spec.solo,spec.drop),drop=pulse(age,spec.drop,spec.blast+.19);
  const air=(1.16+.31*Math.sin(age*5))*p(age,0,.71)*(1-p(age,spec.drop,spec.blast+.25));
  const deck=concertPlatform(age).deck;
  return {...motion,action:bow?'summon':age>=spec.spectrum[0]&&age<spec.solo?'moonwalk':'show-dance',
    frame:bow?.04+.94*gesture:age>=spec.blast?.19:age>spec.solo?.66:loop(age*(age>spec.laser?1.82:2.24)),
    yaw:bow?0:TAU*(2*p(age,spec.spinStart,spec.spinEnd)+solo),lift:air,platformLift:deck-.08,
    shift:.68*Math.sin(age*5.8)*pulse(age,spec.laser,spec.solo)-.43*p(age,spec.drop,spec.blast+.24),
    roll:.21*drop,salute:gesture,scale:1+.20*gesture*(1-p(age,cue.bowHold,spec.duration))};
}

import * as T from './three.js';
import {DIGGER_EMERGE_TIME} from './digger-skill.js';

const smooth=T.MathUtils.smoothstep;
const progress=(age,start,end)=>T.MathUtils.clamp((age-start)/(end-start),0,1);
const poseCurve=(t,pairs)=>{
 for(let i=1;i<pairs.length;i++){
  const [to,value]=pairs[i], [from,previous]=pairs[i-1];
  if(t<=to)return T.MathUtils.lerp(previous,value,smooth(t,from,to));
 }
 return pairs.at(-1)[1];
};

export const diggerClip=action=>'battle-digger-actions-'+action;
export const DIGGER_ACTIONS=['dig','drill','landing','dizzy','bare-idle','bare-walk','bare-eat','bare-death','grip'];

export function diggerPose(u,time){
 const cast=u.diggerCast,flight=u.knockFlight;
 if(flight?.kind==='almanacTunnel'){
  const t=progress(time,flight.started,flight.until);
  return {clip:t<.25?'dig':'drill',frame:t<.25?t/.25:(t-.25)/.75,
   depth:Math.sin(t*Math.PI)*.70,lean:.17*Math.sin(t*Math.PI),crouch:.15*Math.sin(t*Math.PI)};
 }
 const rise=time-(u.diggerRoseAt??-Infinity);
 if(!cast&&rise>=0&&rise<DIGGER_EMERGE_TIME&&!u.diggerPickLost){
  const t=rise/DIGGER_EMERGE_TIME;
  return {clip:t<.74?'landing':'dizzy',frame:t<.74?t/.74:(t-.74)/.26,depth:.20*(1-t),lean:.26*(1-t),crouch:0};
 }
 if(!cast){
  if(u.diggerPickLost)return {clip:u.mode==='bite'?'bare-eat':u.mode==='walk'?'bare-walk':'bare-idle'};
  return null;
 }
 const age=time-cast.start;
 const values={clip:'grip',frame:.34,lean:0,depth:0,crouch:0,pick:0,axe:true};
 if(cast.star===1){
  values.lean=poseCurve(age,[[0,0],[.26,-.29],[.38,.24],[.54,-.21],[.68,.29],[1,0]]);
  values.pick=poseCurve(age,[[0,-.45],[.26,-2.13],[.38,1.21],[.55,-1.48],[.68,1.64],[1,-.45]]);
  values.crouch=.16*Math.max(0,Math.sin(age*11));
 }else if(cast.star===2){
  const down=smooth(age,.15,.42),rise=smooth(age,1.49,1.95);
  values.depth=.94*down*(1-rise);
  if(age<.25&&!u.diggerPickLost){values.clip='dig';values.frame=progress(age,0,.25);values.axe=false;}
  if(age>1.54&&!u.diggerPickLost){values.clip='landing';values.frame=progress(age,1.54,2);values.axe=false;}
  values.crouch=.26*down*(1-rise);
  values.lean=.15*Math.sin(age*9)*down;
  values.pick=poseCurve(age,[[0,-.48],[.18,-1.74],[.41,.82],[1.52,1.04],[1.96,-.40]]);
 }else if(cast.star===3){
  values.pick=poseCurve(age,[[0,-.37],[.54,-1.63],[.76,1.19],[2.52,.86],[3,-.45]]);
  values.lean=poseCurve(age,[[0,0],[.54,-.14],[.77,.23],[2.64,.16],[3,0]]);
  values.crouch=.13*smooth(age,.52,.76)*(1-smooth(age,2.64,3));
 }else if(cast.star===4){
  values.pick=poseCurve(age,[[0,-.37],[.23,-2.1],[.45,1.52],[1.03,1.1],[3.35,-.73],[4.2,-1.75],[4.44,1.12],[4.8,-.45]]);
  values.lean=poseCurve(age,[[0,0],[.23,-.25],[.46,.33],[1.0,.11],[3.36,-.10],[4.05,-.21],[4.44,.23],[4.8,0]]);
  values.crouch=.13*smooth(age,.4,.66)*(1-smooth(age,4.58,4.8));
 }else{
  values.depth=poseCurve(age,[[0,0],[.97,0],[2.28,.49],[5.18,.48],[5.60,.04],[6.29,.02],[6.89,.88],[7.21,.81],[7.64,0]]);
  values.pick=poseCurve(age,[[0,-.38],[.53,-2.07],[.84,1.32],[1,.91],[5.35,.73],[5.72,-2.16],[5.99,-2.05],[6.17,1.50],[7.38,1.10],[7.84,-.61],[8,-.39]]);
  values.lean=poseCurve(age,[[0,0],[.54,-.23],[.86,.21],[1.39,.14],[5.33,.08],[5.85,-.23],[6.2,.34],[6.88,.24],[7.33,-.10],[8,0]]);
  if(age>7.2&&!u.diggerPickLost){
   values.clip=age<7.66?'landing':'dizzy';values.frame=progress(age,7.2,7.94);values.axe=age>7.72;
  }
  if(age>7.48)values.lean+=Math.sin((age-7.48)*37)*.09*(1-smooth(age,7.72,7.87));
  values.crouch=.17*values.depth;
 }
 return values;
}

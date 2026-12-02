import {CuePlayer} from './cue-player.js';
import {RULES,cellX} from './config.js';
import {clampBoardLane} from './board-occupancy.js';
import {FINAL_ROSTER,ROSTER_VERDICT,LADDER,CATAPULT,MECH,CATAPULT_FINALE_LANDINGS,inRosterHold} from './final-roster-cards.js';
import {rosterLaunchCues} from './final-roster-skill.js';
import {zombieRosterCues,rosterSound,rosterContactCue,rosterProjectileCue} from './zombie-roster-cues.js';

const EPS=1e-7;
const tailVoices={full:3,light:2,still:1};
const isRosterEvent=e=>Object.hasOwn(FINAL_ROSTER,e.kind)&&e.type.startsWith('roster');
const hitKey=e=>e.castId+'/'+e.index;
const targetKey=(source,id,at)=>source+'/'+id+'/'+at;
const eventKey=e=>e.seq??[e.type,e.castId,e.index,e.phase,e.targetId??e.id,e.at].join('/');

export class ZombieRosterAudio extends CuePlayer{
 constructor(audio,bus,stagePosition){
  const mix=audio.createGain();
  mix.gain.value=.68;
  mix.connect(bus);
  super(audio,mix,zombieRosterCues);
  this.stagePosition=stagePosition;
  this.casts=new Map();
  this.seen=new Map();
 }

 playAt(cue,event,mirrored,options={}){
  return this.play(cue,event,mirrored,{group:event.castId,variation:.016,...options});
 }

 track(c,event){
  const track={start:c.start??event.at,age:event?-.01:undefined,flights:new Map(),beds:[],holding:false};
  this.casts.set(c.id??event.castId,track);
  return track;
 }

 launch(event,track,now,mirrored,attack=true){
  if(track.flights.has(event.index))return;
  const [release,flight]=rosterProjectileCue[event.cue];
  const start=this.stagePosition?.(event,'launch')??event.start;
  const x=start?.x??event.x;
  if(attack&&!event.bounce)this.playAt(release,{...event,x},mirrored,{pitch:event.small?1.12:1});
  const end=track.start+event.until;
  if(end<=now+EPS)return;
  const span=event.until-event.from;
  const progress=Math.max(0,Math.min(1,1-(end-now)/span));
  const position=x+(event.end.x-x)*progress;
  const voice=this.playAt(flight,{...event,x:position},mirrored,{offset:progress*.48,panTo:event.end.x,
   travel:end-now,loop:true,fadeIn:.035,gain:.70,pitch:event.arc>2?.84:1.07});
  if(voice)track.flights.set(event.index,{voice,index:event.parentIndex??event.index,end});
 }

 stopFlights(track,index){
  for(const [key,flight] of track?.flights??[]){
   if(flight.index!==index)continue;
   this.stop(flight.voice,.022);
   track.flights.delete(key);
  }
 }

 impact(event,track,contacts,quality,mirrored){
  const projectile=rosterProjectileCue[event.cue];
  this.stopFlights(track,event.index);
  if(event.sites?.length){
   const sites=event.sites.filter(site=>!site.intercepted);
   const blocked=event.sites.find(site=>site.intercepted);
   for(const [i,site] of sites.slice(0,tailVoices[quality]).entries())
    this.playAt(projectile[2],{...event,...site},mirrored,{gain:i?.52:1,pitch:1+i*.04});
   if(blocked)this.playAt('blockedStone',{...event,...blocked},mirrored,{gain:sites.length?.64:1});
   return;
  }
  if(event.intercepted){this.playAt('blockedStone',event,mirrored);return;}
  const hit=FINAL_ROSTER[event.kind][event.star-1].hits[event.index];
  if(projectile){
   if(!hit.direct||contacts?.length)this.playAt(projectile[2],event,mirrored);
  }else if(!contacts?.length&&['setLadder','bridgeDrop','hammer','stompLeft','stompRight','rockNear','rockFar'].includes(event.cue)){
   this.playAt(rosterContactCue[event.cue],event,mirrored,{gain:.74});
  }
 }

 contact(event,events,armor,quality,mirrored){
  const projectile=rosterProjectileCue[event.cue];
  const cue=rosterContactCue[event.cue];
  for(const [i,target] of events.slice(0,quality==='still'?1:2).entries()){
   const guarded=armor.has(targetKey(target.id,target.targetId,target.at))||!target.damaged;
   const sample=guarded?'armoredContact':projectile?'bodyContact':cue;
   const strength=(i?.43:1)*(projectile?.62:1);
   this.playAt(sample,target,mirrored,{gain:strength,pitch:target.cue==='recordGold'&&event.star===4&&event.index>2?.87:1});
  }
 }

 verdict(event,book,quality,mirrored){
  const targets=[...event.targets].sort((a,b)=>Math.abs(a.lane-event.lane)-Math.abs(b.lane-event.lane)||a.x-b.x);
  this.playAt(book.verdict,event,mirrored,{gain:1,variation:0});
  for(const target of targets.slice(0,tailVoices[quality]))
   this.playAt(book.shard,{...event,...target},mirrored,{gain:.62/Math.sqrt(tailVoices[quality])});
 }

 update(b,events,mirrored,quality,paused=false){
  if(this.audio.state!=='running')return;
  const now=b.time,active=new Map();
  if(b.phase!=='finished')for(const u of b.units)if(u.rosterCast)active.set(u.rosterCast.id,{cast:u.rosterCast,unit:u});
  for(const [key,at] of this.seen)if(now-at>1.2)this.seen.delete(key);
  const accepted=[],contacts=new Map(),armor=new Set();
  for(const e of events){
   if(e.type==='shieldBlock'||e.type==='hit'&&e.shield)armor.add(targetKey(e.source,e.id,e.at));
   if(!isRosterEvent(e)||now-e.at>.6||this.seen.has(eventKey(e)))continue;
   this.seen.set(eventKey(e),e.at);
   accepted.push(e);
   if(e.type==='rosterContact'){
    const key=hitKey(e);
    if(!contacts.has(key))contacts.set(key,[]);
    contacts.get(key).push(e);
   }
  }
  for(const e of accepted){
   const book=rosterSound[e.kind],rank=e.star-1;
   let track=this.casts.get(e.castId);
   switch(e.type){
    case 'rosterStart':
     if(!track){
      this.track(active.get(e.castId)?.cast??{},e);
      this.playAt(book.start[rank],e,mirrored);
     }
     break;
    case 'rosterStage':{
     const cue=book.phases[rank][e.phase];
     const spec=FINAL_ROSTER[e.kind][rank];
     if(cue&&!inRosterHold(spec,spec.phases[e.phase][0]+EPS))this.playAt(cue,e,mirrored);
     break;
    }
    case 'rosterLaunch':{
     const cast=active.get(e.castId)?.cast;
     if(!track&&cast)track=this.track(cast);
     if(!track)break;
     if(e.parentIndex===undefined||e.rig===0)this.launch(e,track,now,mirrored);
     break;
    }
    case 'rosterImpact':
     this.impact(e,track,contacts.get(hitKey(e)),quality,mirrored);
     break;
    case 'rosterContact':{
     const batch=contacts.get(hitKey(e));
     if(batch[0]===e)this.contact(e,batch,armor,quality,mirrored);
     break;
    }
    case 'rosterVaultLand':
     this.playAt(e.bounced?'latch':'rung',e,mirrored,{pitch:e.bounced?1.20:.79});
     if(e.bounced)this.playAt('rung',e,mirrored,{gain:.61,pitch:1.16});
     break;
    case 'rosterGroundHit':
     this.playAt(book.ground,e,mirrored);
     break;
    case ROSTER_VERDICT:
     this.verdict(e,book,quality,mirrored);
     break;
    case 'rosterCancel':
     this.stopGroup(e.castId,.06);
     this.casts.delete(e.castId);
     break;
   }
  }
  if(quality!=='still')for(const e of events){
   const key=eventKey(e);
   if(e.type!=='hit'||e.feedback!=='rosterBurn'||now-e.at>.6||this.seen.has(key))continue;
   this.seen.set(key,e.at);
   this.playAt('ember',{...e,castId:'burn-'+e.source},mirrored,{window:.45,limit:1});
  }

  for(const [id,track] of this.casts){
   for(const [index,flight] of track.flights)if(now+EPS>=flight.end||paused){
    this.stop(flight.voice,.022);
    track.flights.delete(index);
   }
   if(!active.has(id)){
    for(const voice of track.beds)this.stop(voice,.055);
    for(const {voice} of track.flights.values())this.stop(voice,.035);
    this.casts.delete(id);
   }
  }
  for(const {cast,unit} of active.values())this.updateCast(cast,unit,now,mirrored,quality,paused);
 }

 updateCast(cast,unit,now,mirrored,quality,paused){
  const book=rosterSound[cast.kind],rank=cast.star-1,spec=FINAL_ROSTER[cast.kind][rank];
  const age=now-cast.start,track=this.casts.get(cast.id)??this.track(cast);
  const recovering=track.age===undefined||track.holding,previous=track.age??age;
  const point={x:unit.x,lane:unit.lane,castId:cast.id};
  const holding=inRosterHold(spec,age+EPS);
  track.age=age;
  if(paused||holding){
   if(!track.holding)this.stopGroup(cast.id,.02);
   track.beds=[];track.flights.clear();track.holding=true;
   return;
  }
  track.holding=false;
  if(recovering)for(const projectile of cast.projectiles??[]){
   if(projectile.resolved||age<projectile.from||age>=projectile.until)continue;
   const cue=rosterLaunchCues(cast,projectile)[0];
   this.launch({...point,...cue},track,now,mirrored,false);
  }
  const crossed=at=>previous+EPS<at&&age+EPS>=at&&age-at<.24;
  if(book.swing)for(const hit of spec.hits){
   if(!hit.arc&&crossed(hit.at-.12))this.playAt(book.swing,point,mirrored,{gain:.72});
  }
  for(const [at,cue,anchor,index] of book.notes[rank]){
   const play=crossed(at);
   const landing=anchor==='catapult'?(CATAPULT_FINALE_LANDINGS[index]??spec.impact):0;
   if(!play&&!(recovering&&age>=at&&age<landing))continue;
   const position=this.notePosition(point,cast,anchor,index);
   if(play)this.playAt(cue,position,mirrored,{pitch:index===undefined?1:1-index*.08,gain:anchor==='focus'?.86:1});
   if(anchor==='catapult'){
    this.launch({...position,start:position,end:cast.focus,from:at,until:landing,index:'finale-'+index,
     cue:index?'stoneHigh':'stoneLow',arc:1.75+index*.46},track,now,mirrored,false);
   }
  }
  if(cast.star===5&&age>=.75&&age<spec.verdict-.08&&!track.beds.length){
   track.beds=book.sustain.map((cue,i)=>this.playAt(cue,{...point,x:point.x+(book.sustain.length>1?(i?1:-1)*.78:0)},mirrored,
    {loop:true,offset:age*.22,fadeIn:.06,gain:({full:.24,light:.17,still:.12})[quality]})).filter(Boolean);
  }
  if(track.beds.length&&age>=spec.verdict-.08){
   for(const voice of track.beds)this.stop(voice,.055);
   track.beds=[];
  }
 }

 notePosition(source,cast,anchor,index){
  const stage=this.stagePosition?.({...source,index},anchor);
  if(stage)return {...source,...stage};
  if(anchor==='span'){
   const stop=cellX(cast.direction<0?0:RULES.cols-1);
   const distance=Math.min(FINAL_ROSTER[LADDER][4].reach*RULES.cell,Math.abs(stop-cast.x));
   return {...source,x:cast.x+cast.direction*distance*(index+.5)/3,lane:clampBoardLane(cast.lane)};
  }
  if(anchor==='catapult')return {...source,x:cast.x-cast.direction*(1.15+(index>>1)*.81)};
  if(anchor==='pin'&&index<2)return {...source,x:cast.x+(cast.focus.x-cast.x)*(index?.81:.25)};
  return anchor?{...source,...cast.focus}:source;
 }

 clear(){
  super.clear();
  this.casts.clear();
  this.seen.clear();
 }
}

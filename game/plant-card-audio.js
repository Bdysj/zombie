import {CuePlayer} from './cue-player.js';
import {OFFENSE_SPECS} from './plant-offense.js';
import {ECONOMY_SPECS,GOLD_MAGNET} from './economy-plants.js';
import {SPECIAL_SPECS,TORCH,ICE,IMITATER} from './plant-special-specs.js';
import {plantCardCues,plantCardProfiles} from './plant-card-audio-cues.js';

const specs={...OFFENSE_SPECS,...ECONOMY_SPECS,...SPECIAL_SPECS};
const legacy=new Set(['attack','skillStart','skillEnd','mouthRelease','plantSkillMuzzle','projectileContact','radialPulse']);
const statusCues={freeze:'freeze',stun:'bind',bind:'bind',blind:'blind',slow:'bind',corrosion:'armor',
  barrier:'ward',projectileGuard:'ward',damageReduction:'ward',frenzy:'buff'};
const supportCues={heal:'heal',cleanse:'cleanse',turn:'turn',strip:'armor',fill:'stamp'};
const landEvents=new Set(['plantOffensePushLand','specialPlantShiftLand','magnetKnockLand']);
const budgets={full:{start:12,voices:18,beds:3,fragments:3},
  light:{start:9,voices:14,beds:2,fragments:1},still:{start:7,voices:10,beds:1,fragments:0}};
const point=(e,p)=>({...e,x:p.x,lane:p.lane});
const step=e=>Math.round((e.at??0)*60);
const shieldKey=(source,target,at)=>[source,target,Math.round(at*60)].join(':');
const variant=e=>((e.beat??e.index??e.tick??0)%5)*.036;
const profileCue=(kind,cue)=>plantCardCues[kind+'/'+cue]?kind+'/'+cue:cue;

export class PlantCardAudio extends CuePlayer{
  constructor(audio,bus){
    super(audio,bus,plantCardCues);
    this.sourceKinds=new Map();
    this.recent=new Map();
    this.beds=new Map();
    this.flights=new Map();
    this.defeats=new Set();
    this.pickups=new Set();
  }

  ownsLegacy(e){return e.castId!==undefined&&Boolean(plantCardProfiles[e.kind])&&legacy.has(e.type);}

  update(events,b,quality='full',paused=false,mirrored=false){
    this.budget=budgets[quality]??budgets.full;
    this.mirrored=mirrored;
    if(paused){
      for(const voice of [...this.voices])this.stop(voice,.025);
      this.beds.clear();
      this.flights.clear();
      return;
    }
    const active=[];
    for(const u of b.units??[]){
      if(plantCardProfiles[u.abilityId])this.sourceKinds.set(u.id,u.abilityId);
      if(u.skill?.star===5&&plantCardProfiles[u.skill.kind]&&
        !u.statuses?.some(s=>s.kind==='timeStop'&&s.started<=b.time&&s.until>b.time))active.push(u.skill);
    }
    this.jobs=new Map();
    this.armor=new Set(events.filter(e=>e.type==='shieldBlock'||e.type==='hit'&&e.shield>0)
      .map(e=>shieldKey(e.source,e.id,e.at)));
    for(const e of events){
      // A stalled frame or reconnect may deliver phases that have already passed.
      // Keep cancellation and hold cleanup without replaying the old transients.
      const cleanup=e.type==='plantCardAudioCancel'||e.type==='specialPlantCancel'||e.phase==='hold';
      if(cleanup||b.time-(e.at??b.time)<=.18)this.event(e,b);
    }
    this.flush();
    this.syncBeds(active,b.time);
    this.syncFlights(b.projectiles??[]);
  }

  design(e){
    const s=specs[e.kind]?.stars[e.star-1];
    const index=e.beatAt===undefined?(e.beat??e.index??0):s?.beats.findIndex(b=>b.at===e.beatAt);
    const row=plantCardProfiles[e.kind]?.beats[e.star-1];
    return e.returning?'slide':row?.[Math.max(0,index)]??row?.[0]??'strike';
  }

  queue(cue,e,{priority=2,gain=1,pitch=1,key='',group=e.castId,...motion}={}){
    if(!plantCardCues[cue]||(!this.budget.fragments&&priority===1))return;
    const id=key||[cue,group??e.source??e.id,step(e)].join(':');
    const existing=this.jobs.get(id);
    if(existing){
      if(cue==='coin')existing.gain=Math.min(.88,existing.gain+.10);
      return;
    }
    this.jobs.set(id,{cue,e,priority,gain,pitch,key:id,group,...motion});
  }

  contact(e,shape=this.design(e)){
    const victims=e.victims??(e.target!==undefined?[e]:[]);
    if(!victims.length)return;
    const place=point(e,victims[Math.floor(victims.length*.5)]);
    this.queue(profileCue(e.kind,shape),place,{gain:e.star>=4?.89:.76,pitch:(1+variant(e))*(e.returning?.85:1),
      priority:4,key:['contact',e.castId,step(e),shape].join(':')});
    const guarded=victims.find(v=>this.armor.has(shieldKey(e.id,v.target??v.id,e.at)));
    if(guarded)this.queue('armor',point(e,guarded),{priority:2,gain:.54});
    const copy=plantCardProfiles[e.form]?e.form:IMITATER;
    if(e.form&&e.kind===IMITATER)this.queue(profileCue(copy,shape),place,{gain:.27,pitch:.88,priority:2});
    if(e.proxies?.length){
      const proxy=e.proxies[0];
      this.queue(profileCue(e.kind,proxy.proxy?'flight':'snap'),point(e,proxy),{gain:.37,priority:2});
    }
  }

  event(e,b){
    const kind=e.kind??this.sourceKinds.get(e.source);
    const own=e.castId!==undefined&&plantCardProfiles[kind];
    switch(e.type){
      case 'skillStart':
        if(own)this.queue(profileCue(kind,'start'),e,{pitch:1.09-(e.star-1)*.071,gain:e.star===5?.87:.66});
        break;
      case 'skillEnd':
        if(!own)break;
        this.stopCast(e.castId);
        this.queue(profileCue(kind,'end'),e,{gain:.63,pitch:e.star===5?.79:1});
        break;
      case 'plantCardAudioCancel':case 'specialPlantCancel':
        this.stopCast(e.castId);
        break;
      case 'plantCardAudioPhase':
        this.phase(e,b);
        break;
      case 'plantOffenseVerdict':case 'economyPlantVerdict':case 'specialPlantVerdict':
        this.verdict(e);
        break;
      case 'radialPulse':
        if(own&&kind==='pea'&&e.released)this.queue(profileCue(kind,'dart'),{...e,x:e.x+Math.sin(e.tick*.78)*.66},
          {gain:.59,priority:3,pitch:.94+variant(e),panTo:e.x-Math.sin(e.tick*.78)*1.4,travel:.12});
        break;
      case 'plantOffenseGraze':
        if(e.victims.length)this.queue(profileCue(kind,'graze'),point(e,e.victims[0]),{gain:.55,priority:1});
        break;
      case 'plantSkillMuzzle':case 'mouthRelease':case 'specialPlantLaunch':{
        if(!own||e.style==='verdictShot')break;
        const from=e.from?point(e,e.from):e;
        this.queue(profileCue(kind,'release'),from,{priority:3,gain:e.style==='reflect'?.65:.79,pitch:1+variant(e)});
        break;
      }
      case 'projectileContact':
        if(own)this.queue(e.surface==='armor'?'armor':e.surface==='intercept'?'catch':profileCue(kind,this.design(e)),e,
          {priority:4,gain:.87,key:['projectile',e.id,e.at,e.x,e.surface].join(':')});
        break;
      case 'plantOffenseImpact':
        if(kind!=='pea')this.contact(e);
        break;
      case 'plantOffenseBeat':
        this.queue(profileCue(kind,e.style==='tidePush'?'slide':'release'),e,{gain:.62,pitch:1+variant(e)});
        break;
      case 'economyPlantImpact':case 'specialPlantBeat':
        if(e.shotId===undefined)this.queue(profileCue(kind,'release'),e.point?point(e,e.point):e,{gain:.43,pitch:1+variant(e)});
        this.contact(e);
        break;
      case 'specialPlantIntercept':
        this.queue('catch',point(e,e.point),{priority:4,gain:.61});
        break;
      case 'specialTreat':
        this.queue(profileCue(kind,supportCues[e.style]),e,{priority:4,gain:.64});
        break;
      case 'economyPlantAid':
        if(e.heal>0)this.queue('heal',e,{priority:4,gain:.71});
        break;
      case 'economyGold':case 'almanacGold':case 'classicPlantAction':
        this.gold(e,b);
        break;
      case 'classicPeaIgnite':
        if(kind===TORCH)this.queue(profileCue(kind,'puff'),e,{priority:e.extra?3:2,gain:e.extra?.92:.47,pitch:e.extra?1.21:1});
        break;
      case 'hit':
        if(e.feedback==='specialPlantBurn')this.queue('burn',e,{gain:.55,key:'burn:'+e.id});
        break;
      case 'statusStart':case 'statusEnd':
        this.status(e,kind);
        break;
      default:
        if(landEvents.has(e.type)&&plantCardProfiles[kind])this.queue(profileCue(kind,'slide'),e,
          {priority:3,gain:.63,key:['land',e.source,step(e)].join(':')});
    }
  }

  phase(e,b){
    if(e.phase==='hold'){this.stopCast(e.castId);return;}
    if(e.phase==='release'){
      this.queue(profileCue(e.kind,'release'),e,{priority:5,gain:1,pitch:e.kind==='pea'?.85:.92});
      return;
    }
    this.queue(profileCue(e.kind,e.phase),e,{gain:e.phase==='press'?.51:.72,
      ...(e.phase==='travel'&&{panTo:e.x+(e.direction??1)*1.6,travel:.36})});
    if(e.kind===IMITATER&&['lift','travel'].includes(e.phase)){
      const forms=b.units?.find(u=>u.skill?.id===e.castId)?.skill.samples??[];
      for(const [i,{kind}] of forms.slice(0,this.budget.fragments).entries()){
        const copy=plantCardProfiles[kind]?kind:IMITATER;
        this.queue(profileCue(copy,'flight'),{...e,x:e.x+(i-1)*1.3},
          {priority:1,gain:.30,pitch:.88+i*.11,key:'sample:'+e.castId+':'+i+':'+e.phase});
      }
    }
  }

  verdict(e){
    const victims=e.victims.filter(v=>!this.defeats.has(v.id));
    for(const mark of victims)this.defeats.add(mark.id);
    if(!victims.length)return;
    const center=victims.reduce((x,p)=>x+p.x,0)/victims.length;
    this.queue(profileCue(e.kind,'verdict'),{...e,x:center},{priority:6,gain:.95});
    const order=[...victims].sort((a,b)=>a.x-b.x||a.lane-b.lane);
    const spots=[order[0],order[Math.floor(order.length/2)],order.at(-1)];
    for(const [i,m] of [...new Set(spots)].slice(0,this.budget.fragments).entries()){
      this.queue(profileCue(e.kind,'shard'),point(e,m),{priority:1,gain:.36,pitch:1+i*.079,key:'shard:'+m.id});
    }
  }

  gold(e,b){
    if(b.rush||!e.amount||e.type==='classicPlantAction'&&e.label!=='金币')return;
    const kind=e.kind??this.sourceKinds.get(e.id);
    if(!ECONOMY_SPECS[kind])return;
    if(e.defeatId!==undefined){
      if(this.pickups.has(e.defeatId))return;
      this.pickups.add(e.defeatId);
      // Same-bank, same-frame returns share one entry sound, independent of coin count.
      this.queue('coin',e,{key:['coin',e.id,step(e)].join(':'),priority:4,gain:.59});
      if(e.fromX!==undefined)this.queue(profileCue(GOLD_MAGNET,'flight'),{...e,x:e.fromX},
        {priority:1,gain:.32,panTo:e.x,travel:.36,key:['coinFlight',e.id,step(e)].join(':')});
    }else this.queue('coin',e,{priority:4,gain:Math.min(.86,.48+e.amount*.056),pitch:e.castId===undefined?.90:1.07});
  }

  status(e,kind){
    if(!plantCardProfiles[kind]&&e.feedback!=='sunWard'&&e.feedback!=='specialPlantFrost')return;
    const cue=e.type==='statusEnd'?(e.status==='freeze'&&kind===ICE?'thaw':null):
      e.feedback==='specialPlantFrost'?'freeze':statusCues[e.status];
    if(cue)this.queue(cue,e,{priority:['ward','buff','freeze'].includes(cue)?4:2,gain:.58,
      key:[cue,e.source,step(e)].join(':')});
  }

  stopCast(id){
    for(const [key,job] of this.jobs)if(job.group===id&&job.priority<4)this.jobs.delete(key);
    for(const voice of [...this.voices])if(voice.group===id&&voice.priority<4)this.stop(voice,.025);
    this.beds.delete(id);
  }

  flush(){
    if(this.audio.state!=='running')return;
    const now=this.audio.currentTime;
    for(const [key,played] of this.recent)if(now-played>1)this.recent.delete(key);
    this.voices=this.voices.filter(v=>v.end>now);
    for(const voice of [...this.voices].sort((a,b)=>a.priority-b.priority).slice(0,Math.max(0,this.voices.length-this.budget.voices)))
      this.stop(voice,.025);
    const jobs=[...this.jobs.values()].sort((a,b)=>b.priority-a.priority).slice(0,this.budget.start);
    const loud=jobs.filter(j=>j.priority>=3).length;
    const headroom=1/Math.sqrt(1+Math.max(0,loud-1)*.56);
    for(const j of jobs){
      if(now-(this.recent.get(j.key)??-Infinity)<(j.cue==='burn'?.13:.024))continue;
      if(this.voices.length>=this.budget.voices){
        const weakest=this.voices.reduce((a,v)=>v.priority<a.priority?v:a);
        if(weakest.priority>=j.priority)continue;
        this.stop(weakest,.018);
      }
      const voice=this.play(j.cue,j.e,this.mirrored,{group:j.group,gain:j.gain*headroom,pitch:j.pitch,
        variation:j.priority>=5?0:.018,panTo:j.panTo,travel:j.travel});
      if(voice){voice.priority=j.priority;this.recent.set(j.key,now);}
    }
  }

  syncBeds(active,time){
    const candidates=active.filter(c=>{
      const s=specs[c.kind].stars[4],age=time-c.start;
      return age>=s.edges[0]&&age<s.hold-1e-8;
    }).slice(0,this.budget.beds);
    const wanted=new Set(candidates.map(c=>c.id));
    for(const [id,voice] of this.beds)if(!wanted.has(id)||!this.voices.includes(voice)){
      this.stop(voice,.025);
      this.beds.delete(id);
    }
    for(const c of candidates)if(!this.beds.has(c.id)&&this.voices.length<this.budget.voices){
      const voice=this.play(profileCue(c.kind,'bed'),c,this.mirrored,{group:c.id,loop:true,fadeIn:.06,
        offset:Math.max(0,time-c.start),gain:.32/Math.sqrt(candidates.length),pitch:.88,variation:0});
      if(voice){voice.priority=0;this.beds.set(c.id,voice);}
    }
  }

  syncFlights(shots){
    const limit=this.budget.fragments===3?4:this.budget.fragments?2:1;
    const current=shots.filter(s=>!s.done&&s.kind!=='pea'&&
      (s.specialPlant||s.offense&&s.launchedAt!==undefined)).slice(0,limit);
    const ids=new Set(current.map(s=>s.id));
    for(const [id,voice] of this.flights)if(!ids.has(id)||!this.voices.includes(voice)){
      this.stop(voice,.021);
      this.flights.delete(id);
    }
    for(const s of current){
      let voice=this.flights.get(s.id);
      if(!voice&&this.voices.length<this.budget.voices){
        voice=this.play(profileCue(s.kind,'flight'),s,this.mirrored,
          {group:'flight:'+s.id,loop:true,fadeIn:.026,offset:s.t,gain:.43,pitch:s.airborne?1.12:.88,variation:0});
        if(!voice)continue;
        voice.priority=1;
        this.flights.set(s.id,voice);
      }
      if(voice?.pan){
        const pan=Math.max(-.72,Math.min(.72,s.x*.11*(this.mirrored?-1:1)));
        voice.pan.pan.setTargetAtTime(pan,this.audio.currentTime,.025);
        voice.source.playbackRate.setTargetAtTime(s.airborne?1.12:.88,this.audio.currentTime,.04);
      }
    }
  }

  clear(){
    super.clear();
    this.jobs?.clear();
    this.beds.clear();
    this.flights.clear();
    this.recent.clear();
    this.defeats.clear();
    this.pickups.clear();
    this.sourceKinds.clear();
  }
}

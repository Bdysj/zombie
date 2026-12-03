import {CuePlayer} from './cue-player.js';
import {combatCues} from './combat-audio-cues.js';
import {characterCueKey} from './character-audio-profiles.js';
import {PLANTS,DOOM_SHROOM} from './config.js';
import {AMBER_NUT} from './nut-fortress-skill.js';
import {BLOOM} from './bloom-skill.js';
import {FINAL_ROSTER} from './final-roster-cards.js';
import {plantCardProfiles} from './plant-card-audio-cues.js';

// Unified Combat & Skill Audio Director:
// - Material-matched normal attack & hit audio for ALL 53 plants and ALL 34 zombies
// - Dedicated 1–5★ skill cues for ALL 27 remaining classic/original plants & ALL 28 remaining zombies
// - Clean per-frame deduplication & voice headroom so large battles stay punchy without clipping!

const OWNED_FEEDBACK=new Set([
  'plantOffense','economyPlant','specialPlantHit','specialPlantBurn','rosterHit','rosterBurn',
  'doomCenter','doomCore','doomShard','doomVent','doomBurn','doomCataclysm',
  'bloomPoison','bloomNetwork','bloomVerdict',
  'amberShield','amberResonance','amberReflect',
]);

const DOT_FEEDBACK=new Set(['burn','doomBurn','bloomPoison','puffPoison','gloomPoison','chompAcidTick','planternBurn','bucketBurn','rosterBurn','specialPlantBurn']);
const STATUS_SOUNDS={
  bleed:'bleed',freeze:'freeze',yetiLock:'freeze',poison:'poison',burn:'burn',corrosion:'corrosion',
  shock:'shock',bind:'bind',steelBind:'bind',stoneLock:'bind',stun:'stun',daze:'stun',
};

const FEEDBACK_CUES={
  repeaterStorm:['peaHit',.78,1.08],gatlingVolley:['peaHit',.74,1.10],splitSweep:['peaHit',.78,1.04],
  bleed:['thornHit',.68,1.12],woodlandBleed:['thornHit',.66,1.14],
  puffFog:['sporeHit',.74,.96],gloomFog:['sporeHit',.74,.90],gloomWave:['sporeBurst',.82,.94],gloomStorm:['sporeBurst',.84,.92],gloomBomb:['heavyBoom',.86,.98],
  bloomBomb:['sporeBurst',.86,1.0],doomMeteor:['heavyBoom',.86,1.06],
  seaPressure:['duckSplash',.80,1.04],dolphinVortex:['duckSplash',.84,.96],snorkelPressure:['duckSplash',.82,.98],snorkelJet:['duckSplash',.84,1.06],
  starMeteor:['starHit',.86,.92],starBurn:['firePunch',.68,1.18],
  garlicScent:['garlicPuff',.74,1.0],
  mountainPillar:['spikerockSmash',.86,.90],mountainStone:['spikerockSmash',.84,.96],
  melonScatter:['melonHit',.80,1.08],melonFragments:['melonHit',.78,1.12],melonRoll:['melonHit',.86,.92],melonCannonFinale:['heavyBoom',.92,.96],
  glacialSpread:['iceHit',.82,.98],glacialStorm:['iceHit',.86,.94],
  cobImpact:['firePunch',.86,.96],cobBurn:['firePunch',.68,1.15],
  jackLaser:['discoLaser',.84,1.06],jackBomb:['heavyBoom',.88,.98],jackBurn:['firePunch',.68,1.16],
  flagOrder:['coneBash',.84,.94],
  'classic-coneheadSkill':['coneBash',.84,1.0],
  'classic-bucketheadSkill':['metalSmash',.84,1.0],
  'classic-cone-duckySkill':['coneBash',.84,.98],
  'classic-bucket-duckySkill':['metalSmash',.84,.98],
};

const iceKinds=new Set(['frost','classic-winter-melon','classic-ice-shroom','classic-zombie-yeti','classic-zomboni','classic-bobsled-team']);
const thornKinds=new Set(['classic-cactus','classic-cattail','classic-spikeweed','classic-spikerock']);
const sporeKinds=new Set(['classic-puff-shroom','classic-sea-shroom','classic-gloom-shroom','classic-scaredy-shroom','classic-sun-shroom','classic-hypno-shroom']);
const heavyPlantKinds=new Set(['classic-melon-pult','classic-squash','classic-tallnut','nut','umber-mushroom']);
const bladeKinds=new Set(['woodland-mushroom','classic-repeater','glassjaw-flower']);
const chompKinds=new Set(['classic-chomper','snapping-vine']);

export class CombatAudio extends CuePlayer{
  constructor(audio,bus){
    const mix=audio.createGain();
    mix.gain.value=.88;
    mix.connect(bus);
    super(audio,mix,combatCues);
    this.unitKinds=new Map();
    this.frameHits=new Set();
    this.sourceTicks=new Set();
  }

  syncUnits(b){
    this.frameHits.clear();
    this.sourceTicks.clear();
    if(!b?.units)return;
    for(const u of b.units){
      const kind=u.kind??u.type??u.abilityId;
      if(kind)this.unitKinds.set(u.id,kind);
    }
  }

  update(events,b,mirrored=false,paused=false){
    this.syncUnits(b);
    if(paused||!events?.length)return;
    // Process dedicated skill impact/verdict events BEFORE raw 'hit' events so companion hits don't double-trigger
    const deferredHits=[];
    for(const e of events){
      if(e.type==='hit')deferredHits.push(e);
      else this.event(e,b,mirrored);
    }
    for(const e of deferredHits)this.event(e,b,mirrored);
  }

  resolveKind(e,fallback){
    const raw=e?.kind&&characterCueKey(e.kind,'hit')?e.kind:null;
    if(raw)return raw;
    const fromSource=e?.source!==undefined?this.unitKinds.get(e.source):null;
    if(fromSource&&characterCueKey(fromSource,'hit'))return fromSource;
    const fromId=e?.id!==undefined?this.unitKinds.get(e.id):null;
    if(fromId&&characterCueKey(fromId,'hit'))return fromId;
    return fallback??null;
  }

  playChar(kind,role,e,mirrored,opts={}){
    const cue=characterCueKey(kind,role);
    if(cue)return this.playOnce(cue,e,mirrored,opts);
    return null;
  }

  playVerdict(kind,e,mirrored,opts={}){
    const cue=characterCueKey(kind,'verdict');
    if(cue)this.playOnce(cue,e,mirrored,{group:'verdict:'+kind,...opts});
    else this.playOnce('megaExplosion',e,mirrored,{group:'verdict:'+(e?.type??'x'),...opts});
    this.playOnce('state:executionVerdict',e,mirrored,{group:'execGong',window:.15,limit:1,gain:cue?.26:.55});
  }

  hitCueFor(e){
    if(e.shield>0)return ['shieldClang',.86,1];
    const srcKind=this.resolveKind(e);
    if(srcKind){
      const isSkillFb=Boolean(e.feedback&&e.feedback!=='normal');
      const role=isSkillFb?'skill':'hit';
      const cue=characterCueKey(srcKind,role)??characterCueKey(srcKind,'hit');
      if(cue)return [cue,isSkillFb?.86:.80,1];
    }
    if(e.feedback&&FEEDBACK_CUES[e.feedback]){
      const [cue,gain,pitch]=FEEDBACK_CUES[e.feedback];
      return [cue,gain,pitch];
    }
    return e.sourceTeam==='zombies'?['zombieBite',.76,1]:['peaHit',.80,1];
  }

  playOnce(cue,e,mirrored,opts={}){
    const tick=Math.round((e?.at??0)*60);
    const key=(opts.group??cue)+':'+tick;
    if(this.frameHits.has(key))return;
    this.frameHits.add(key);
    const src=e?.source??e?.id;
    if(src!==undefined&&e?.type!=='hit')this.sourceTicks.add(src+':'+tick);
    return this.play(cue,e,mirrored,opts);
  }

  // Unified event router for ALL combat hits, spawns, auto-battler state cues, and ALL 87 characters' 1–5★ skills
  event(e,b,mirrored=false){
    const cardKey=e.card??e.zombieType??e.kind;
    if(cardKey&&e.id!==undefined&&characterCueKey(cardKey,'hit'))this.unitKinds.set(e.id,cardKey);
    const t=e.type;

    // 0. Auto-battler state cues (满蓝 / 起手 / 打断) & Unique Character Deployment / Entrance Spawn
    if(t==='manaFull'){
      this.playOnce('state:manaFull',e,mirrored,{group:'manaFull',window:.08,limit:2,gain:.72});
      return;
    }
    if(t==='skillWindup'){
      this.playOnce('state:skillWindup',e,mirrored,{group:'skillWindup',window:.08,limit:2,gain:.68});
      return;
    }
    if(t==='skillRelease'){
      const k=this.resolveKind(e);
      if(k)this.playChar(k,'cast'+e.star,e,mirrored,{group:'cast:'+k,window:.09,limit:2,gain:.90});
      return;
    }
    if(t==='skillInterrupt'){
      this.playOnce('state:skillInterrupt',e,mirrored,{group:'skillInterrupt',window:.08,limit:2,gain:.90});
      return;
    }
    if(t==='plant'||t==='unitSpawn'){
      const k=e.card??e.zombieType??e.kind;
      if(k&&characterCueKey(k,'spawn'))this.playChar(k,'spawn',e,mirrored,{group:'spawn:'+k,window:.07,limit:3,gain:.86});
      return;
    }
    if(t==='statusStart'||t==='statusEnd'){
      const unit=b?.units?.find(u=>u.id===e.id);
      const team=e.team??unit?.team;
      const cue=t==='statusEnd'?
        (e.status==='freeze'&&e.last!==false?'thaw':null):
        (e.status==='frenzy'||e.status==='lastStand'?'frenzy:'+(team==='zombies'?'zombies':'plants'):STATUS_SOUNDS[e.status]);
      if(cue)this.playOnce('status:'+cue,{...e,id:undefined,source:undefined},mirrored,
        {group:'status:'+cue,window:.14,limit:2});
      return;
    }

    // 1. Normal combat hits & shields (skip events already voiced by dedicated skill audio on same tick)
    if(t==='shieldBlock'){
      this.playOnce('shieldClang',e,mirrored,{group:'shieldBlock',window:.05,limit:2,gain:.76});
      return;
    }
    if(t==='shieldBreak'){
      this.playOnce('shieldShatter',e,mirrored,{group:'shieldBreak',window:.06,limit:2,gain:.92});
      return;
    }
    if(t==='hit'){
      if(e.damageStatus==='bleed'){
        if((e.damageAmount??e.amount)>0)this.playOnce('status:bleedTick',e,mirrored,
          {group:'status:bleedTick',window:.16,limit:2,gain:e.shield>0?.66:1});
        return;
      }
      if(e.feedback&&(OWNED_FEEDBACK.has(e.feedback)||DOT_FEEDBACK.has(e.feedback)))return;
      const srcKind=this.unitKinds.get(e.source);
      // Avoid double-triggering pea normal shots (voiced by ProjectileAudio projectileContact)
      if(srcKind==='pea'&&!e.feedback)return;
      if(e.feedback==='fortressPulse'&&srcKind===AMBER_NUT)return;
      if(e.feedback&&e.feedback.endsWith('Skill')&&srcKind&&FINAL_ROSTER[srcKind])return;
      const tick=Math.round((e.at??0)*60);
      if(e.source!==undefined&&this.sourceTicks.has(e.source+':'+tick))return;
      const [cue,gain,pitch]=this.hitCueFor(e);
      const isBurnLike=e.feedback==='woodlandBleed'||e.feedback==='starBurn'||e.feedback==='cobBurn'||e.feedback==='jackBurn';
      this.playOnce(cue,e,mirrored,{group:'hit:'+(e.feedback??cue),window:isBurnLike?.10:.065,limit:3,gain,pitch});
      return;
    }

    // 2. Character-Unique 1–5★ Skill Events (every character voices its own acoustic personality & verdict!)
    switch(t){
      // ---- Core & Legacy Plants ----
      case 'cactusShatter':this.playChar('classic-cactus','skill',e,mirrored,{gain:.88});break;
      case 'frostImpact':if(e.hit)this.playChar('frost','hit',e,mirrored,{group:'frostHit',window:.05,limit:3,gain:.84});break;
      case 'frostWave':this.playChar('frost','skill',e,mirrored,{gain:.86});break;
      case 'frost':if(e.five)this.playVerdict('frost',e,mirrored,{gain:.96});else this.playChar('frost','skill',e,mirrored,{gain:.82});break;
      case 'explosion':{
        const k=this.resolveKind(e,'classic-cherry-bomb');
        if(e.five)this.playVerdict(k,e,mirrored,{gain:.98});
        else this.playChar(k,'skill',e,mirrored,{gain:.88});
        break;
      }
      case 'slam':{
        const k=this.resolveKind(e,'nut');
        this.playChar(k,e.five?'verdict':'hit',e,mirrored,{gain:e.five?.92:.78});
        break;
      }
      case 'meteorImpact':this.playVerdict(this.resolveKind(e,'nut'),e,mirrored,{gain:1.0});break;
      case 'reserveImpact':
        if(e.kind&&!plantCardProfiles[e.kind]&&!FINAL_ROSTER[e.kind])
          this.playChar(e.kind,'skill',e,mirrored,{gain:.86});
        break;

      // Woodland Mushroom (林地红菇) 1–5★
      case 'woodlandPass':case 'woodlandReturn':this.playOnce('shadowDash',e,mirrored,{gain:.74});break;
      case 'woodlandBasicHit':this.playChar('woodland-mushroom','hit',e,mirrored,{gain:.80});break;
      case 'woodlandBlade':case 'woodlandContact':this.playChar('woodland-mushroom','skill',e,mirrored,{group:'woodBlade',window:.045,limit:3,gain:.86});break;
      case 'woodlandCross':case 'woodlandFinish':this.playChar('woodland-mushroom','skill',e,mirrored,{gain:.92,pitch:.92});break;
      case 'woodlandVerdict':this.playVerdict('woodland-mushroom',e,mirrored,{gain:1.0});break;
      case 'woodlandHold':this.playOnce('heartbeat',e,mirrored,{gain:.82});break;

      // Umber Mushroom (褐伞菇) 1–5★
      case 'umberSwing':this.playChar('umber-mushroom','attack',e,mirrored,{gain:.82});break;
      case 'umberGrab':this.playChar('umber-mushroom','hit',e,mirrored,{gain:.84});break;
      case 'umberThrowLaunch':this.playOnce('poleVault',e,mirrored,{gain:.76,pitch:.82});break;
      case 'umberThrowLand':this.playChar('umber-mushroom','skill',e,mirrored,{gain:.88});break;
      case 'umberBackstab':if(e.star===5)this.playVerdict('umber-mushroom',e,mirrored,{gain:.98});else this.playChar('umber-mushroom','skill',e,mirrored,{gain:.90});break;

      // Snapping Vine (咬合藤) 1–5★
      case 'vineSnap':this.playChar('snapping-vine','attack',e,mirrored,{gain:.82});break;
      case 'vineGrab':case 'vineEat':this.playChar('snapping-vine','hit',e,mirrored,{gain:.88});break;
      case 'vineSpit':case 'vineAbsorb':this.playChar('snapping-vine','skill',e,mirrored,{gain:.82,pitch:1.08});break;
      case 'vineAssemble':this.playOnce('energyConverge',e,mirrored,{gain:.84,pitch:.85});break;
      case 'vineFragmentHit':this.playChar('snapping-vine','hit',e,mirrored,{group:'vineFrag',window:.05,limit:3,gain:.78,pitch:1.12});break;
      case 'vineRollHit':this.playChar('snapping-vine','skill',e,mirrored,{group:'vineRoll',window:.08,limit:2,gain:.90});break;

      // Repeater / Gatling Pea / Threepeater / Split Pea
      case 'repeaterShift':this.playOnce('shadowDash',e,mirrored,{gain:.76,pitch:1.05});break;
      case 'repeaterExecute':this.playVerdict('classic-repeater',e,mirrored,{gain:.96});break;
      case 'gatlingLoad':this.playChar('classic-gatling-pea','spawn',e,mirrored,{gain:.76,pitch:1.12});break;
      case 'gatlingSpin':this.playOnce('gatlingSpin',e,mirrored,{gain:.80});break;
      case 'gatlingStop':this.playOnce('timeFreeze',e,mirrored,{gain:.92});break;
      case 'gatlingConverge':this.playOnce('energyConverge',e,mirrored,{gain:.88});break;
      case 'gatlingCollapse':this.playVerdict('classic-gatling-pea',e,mirrored,{gain:.98});break;
      case 'threepeaterFusion':this.playOnce('energyConverge',e,mirrored,{gain:.86});break;
      case 'threepeaterImpact':
        this.playChar('classic-threepeater',e.final?'skill':'hit',e,mirrored,{group:'threeImp',window:.055,limit:3,gain:e.final?.90:.78,
          pitch:e.element==='ice'?1.15:e.element==='fire'?.88:e.element==='poison'?.94:1});
        break;
      case 'threepeaterFinale':this.playVerdict('classic-threepeater',e,mirrored,{gain:.96});break;
      case 'splitTurn':this.playOnce('shadowDash',e,mirrored,{gain:.74});break;
      case 'plantSkillImpact':
        this.playChar(e.kind??'classic-split-pea','hit',e,mirrored,{group:'plantSkillImp',window:.05,limit:3,gain:.78});
        break;
      case 'splitMine':this.playChar('classic-split-pea','skill',e,mirrored,{gain:.88});break;
      case 'splitFinale':if(e.star===5)this.playVerdict('classic-split-pea',e,mirrored,{gain:.96});else this.playChar('classic-split-pea','skill',e,mirrored,{gain:.88});break;

      // Puff-shroom / Sea-shroom / Starfruit / Chomper / Gloom-shroom
      case 'puffBurst':this.playChar('classic-puff-shroom','skill',e,mirrored,{gain:e.star>=4?.88:.80});break;
      case 'puffInfect':this.playChar('classic-puff-shroom','hit',e,mirrored,{group:'puffInf',window:.07,limit:2,gain:.72});break;
      case 'puffPillar':this.playChar('classic-puff-shroom','skill',e,mirrored,{group:'puffPil',window:.08,limit:2,gain:.86,pitch:.90});break;
      case 'puffRain':this.playChar('classic-puff-shroom','hit',e,mirrored,{group:'puffRain',window:.06,limit:3,gain:.74,pitch:1.08});break;
      case 'puffFinale':this.playVerdict('classic-puff-shroom',e,mirrored,{gain:.96});break;

      case 'seaBubblePop':this.playChar('classic-sea-shroom','hit',e,mirrored,{group:'seaBub',window:.05,limit:3,gain:.80});break;
      case 'seaZap':this.playOnce('electricZap',e,mirrored,{group:'seaZap',window:.055,limit:3,gain:.82});break;
      case 'seaPressureEnd':case 'seaJellyBlast':this.playChar('classic-sea-shroom','skill',e,mirrored,{gain:.88});break;
      case 'seaMawGrab':case 'seaMawBite':this.playChar('classic-sea-shroom','skill',e,mirrored,{gain:.88,pitch:.86});break;
      case 'seaMawBlast':this.playChar('classic-sea-shroom','skill',e,mirrored,{gain:.92,pitch:.80});break;
      case 'seaRiteBeat':
        if(e.stage===3)this.playOnce('energyConverge',e,mirrored,{gain:.84,pitch:.85});
        else if(e.stage===4)this.playOnce('heartbeat',e,mirrored,{gain:.86});
        break;
      case 'seaRiteVerdict':this.playVerdict('classic-sea-shroom',e,mirrored,{gain:.98});break;

      case 'starHit':this.playChar('classic-starfruit','hit',e,mirrored,{group:'starHit',window:.05,limit:3,gain:.80});break;
      case 'starMeteorLand':this.playChar('classic-starfruit','skill',e,mirrored,{group:'starMet',window:.06,limit:2,gain:.86});break;
      case 'starArrayBlast':this.playChar('classic-starfruit','skill',e,mirrored,{gain:.92,pitch:1.08});break;
      case 'starRiteBeat':
        if(e.stage===4)this.playOnce('heartbeat',e,mirrored,{gain:.84});
        else if(e.stage===5)this.playOnce('energyConverge',e,mirrored,{gain:.88,pitch:1.08});
        break;
      case 'starVerdict':this.playVerdict('classic-starfruit',e,mirrored,{gain:.98});break;

      case 'chompTongueContact':this.playChar('classic-chomper','attack',e,mirrored,{gain:.82});break;
      case 'chompBite':this.playChar('classic-chomper','hit',e,mirrored,{gain:.92});break;
      case 'chompAcidLand':this.playOnce('acidSplash',e,mirrored,{gain:.84});break;
      case 'chompChain':case 'chompChainFinal':
        this.playChar('classic-chomper','skill',e,mirrored,{gain:t==='chompChainFinal'?.94:.84,pitch:t==='chompChainFinal'?.88:1.06});
        break;
      case 'chompRiteBeat':
        if(e.stage===1)this.playOnce('engineRev',e,mirrored,{gain:.78,pitch:.85});
        else if(e.stage===4)this.playOnce('heartbeat',e,mirrored,{gain:.88});
        else if(e.stage===5)this.playOnce('chainSlam',e,mirrored,{gain:.84});
        break;
      case 'chompVerdict':this.playVerdict('classic-chomper',e,mirrored,{gain:.98});break;

      case 'gloomSporeHit':this.playChar('classic-gloom-shroom','hit',e,mirrored,{group:'gloomHit',window:.055,limit:3,gain:.80});break;
      case 'gloomToxicBlast':case 'gloomResonanceBlast':this.playChar('classic-gloom-shroom','skill',e,mirrored,{gain:.86});break;
      case 'gloomBomb':this.playChar('classic-gloom-shroom','skill',e,mirrored,{gain:.90,pitch:.90});break;
      case 'gloomImplosion':this.playChar('classic-gloom-shroom','verdict',e,mirrored,{gain:.94});break;
      case 'gloomRiteBeat':
        if(e.stage===2)this.playOnce('energyConverge',e,mirrored,{gain:.84,pitch:.78});
        else if(e.stage===4)this.playOnce('heartbeat',e,mirrored,{gain:.86});
        break;
      case 'gloomVerdict':this.playVerdict('classic-gloom-shroom',e,mirrored,{gain:.98});break;

      // Spikeweed / Spikerock / Tall-nut / Pumpkin / Garlic / Support / Potato Mine / Catapult Plants / Cob Cannon
      case 'spikeStart':this.playChar(e.kind??'classic-spikeweed','attack',e,mirrored,{gain:.78});break;
      case 'spikeHit':case 'spikeInfect':case 'spikeLockHit':
        this.playChar(e.kind??'classic-spikeweed','hit',e,mirrored,{group:'spikeHit',window:.05,limit:3,gain:.84});
        break;
      case 'spikeReflect':this.playOnce('shieldClang',e,mirrored,{gain:.86,pitch:1.12});break;
      case 'spikeBeat':
        if(e.hold)this.playOnce('heartbeat',e,mirrored,{gain:.82});
        else this.playChar(e.kind??'classic-spikeweed','skill',e,mirrored,{gain:.84});
        break;
      case 'spikeVerdict':this.playVerdict(e.kind??'classic-spikeweed',e,mirrored,{gain:.96});break;

      case 'garlicStart':this.playOnce('garlicInhale',e,mirrored,{gain:.76});break;
      case 'garlicBeat':
        if(e.style==='pressure'||e.style==='storm')this.playOnce('garlicSneeze',e,mirrored,{group:'garlicBeat',window:.08,limit:2,gain:.86});
        else this.playChar('classic-garlic','skill',e,mirrored,{group:'garlicBeat',window:.08,limit:2,gain:.84});
        break;
      case 'garlicInhale':this.playOnce('garlicInhale',e,mirrored,{gain:.82});break;
      case 'garlicSpent':this.playChar('classic-garlic','hit',e,mirrored,{gain:.74});break;
      case 'garlicVerdict':this.playOnce('garlicSneeze',e,mirrored,{gain:.96,pitch:.82});this.playVerdict('classic-garlic',e,mirrored,{gain:.92});break;

      case 'fortressImpact':case 'fortressPeak':case 'fortressPillar':case 'fortressShieldLand':
        if(e.kind!=='nut')this.playChar('classic-tallnut',t==='fortressPeak'?'skill':'hit',e,mirrored,{group:'tallnut',window:.06,limit:2,gain:t==='fortressPeak'?.94:.84});
        break;
      case 'fortressRiteBeat':
        if(e.kind!=='nut'){
          if(e.stage===1)this.playChar('classic-tallnut','spawn',e,mirrored,{gain:.84});
          if(e.stage===4)this.playOnce('heartbeat',e,mirrored,{gain:.86});
        }
        break;
      case 'fortressVerdict':
        if(e.kind!=='nut')this.playVerdict('classic-tallnut',e,mirrored,{gain:.98});
        break;

      case 'pumpkinStart':this.playOnce('pumpkinBell',e,mirrored,{gain:.76});break;
      case 'pumpkinBeat':
        if(e.hold)this.playOnce('heartbeat',e,mirrored,{gain:.84});
        else if(e.release)this.playChar('classic-pumpkin','skill',e,mirrored,{gain:.92});
        else this.playOnce('pumpkinBell',e,mirrored,{gain:.84});
        break;
      case 'pumpkinHit':this.playChar('classic-pumpkin','hit',e,mirrored,{group:'pumpHit',window:.06,limit:2,gain:.82});break;
      case 'pumpkinBlock':case 'pumpkinReflect':this.playOnce('shieldClang',e,mirrored,{group:'pumpBlk',window:.06,limit:2,gain:.80,pitch:.88});break;
      case 'pumpkinVerdict':this.playVerdict('classic-pumpkin',e,mirrored,{gain:.96});this.playOnce('pumpkinBell',e,mirrored,{gain:.84,pitch:.78});break;

      case 'supportStart':this.playChar(e.kind??'classic-flower-pot','spawn',e,mirrored,{gain:.80});break;
      case 'supportContact':this.playChar(e.kind??'classic-flower-pot','skill',e,mirrored,{group:'supCon',window:.08,limit:2,gain:.84});break;
      case 'supportAid':this.playOnce('enchantChime',e,mirrored,{group:'supAid',window:.12,limit:1,gain:.72});break;
      case 'planternVerdict':this.playVerdict('classic-plantern',e,mirrored,{gain:.96});break;
      case 'soilVerdict':this.playVerdict('classic-flower-pot',e,mirrored,{gain:.96});break;

      case 'potatoBlast':if(e.star>=4)this.playVerdict('classic-potato-mine',e,mirrored,{gain:.98});else this.playChar('classic-potato-mine','skill',e,mirrored,{gain:.92});break;
      case 'potatoChain':this.playChar('classic-potato-mine','hit',e,mirrored,{group:'potChain',window:.07,limit:3,gain:.88,pitch:1.08});break;
      case 'potatoQuake':this.playVerdict('classic-potato-mine',e,mirrored,{gain:.98});break;

      case 'cabbageStart':this.playChar('classic-cabbage-pult','attack',e,mirrored,{gain:.78});break;
      case 'cabbageImpact':
        this.playChar('classic-cabbage-pult',['hammer','core','rain'].includes(e.style)?'skill':'hit',e,mirrored,{group:'cabHit',window:.055,limit:3,gain:.86});
        break;
      case 'cabbageVerdict':this.playVerdict('classic-cabbage-pult',e,mirrored,{gain:.96});break;

      case 'kernelStart':case 'kernelBeat':this.playChar('classic-kernel-pult','attack',e,mirrored,{gain:.80,pitch:t==='kernelBeat'?1.08:.94});break;
      case 'kernelImpact':case 'kernelPress':
        if(e.typeOfHit==='butter'||t==='kernelPress')this.playOnce('butterSplat',e,mirrored,{group:'kerBut',window:.055,limit:3,gain:.84});
        else this.playChar('classic-kernel-pult','hit',e,mirrored,{group:'kerHit',window:.055,limit:3,gain:.82});
        break;
      case 'kernelVerdict':this.playVerdict('classic-kernel-pult',e,mirrored,{gain:.96});this.playOnce('butterSplat',e,mirrored,{gain:.86,pitch:.82});break;

      case 'melonImpact':
        this.playChar(e.kind??'classic-melon-pult',e.style==='heavy'?'skill':'hit',e,mirrored,{group:'melon:'+(e.kind??'m'),window:.055,limit:3,gain:e.style==='heavy'?.92:.84});
        break;
      case 'melonFracture':this.playChar('classic-winter-melon','skill',e,mirrored,{gain:.88});break;
      case 'melonCannonBeat':
        this.playChar(e.kind??'classic-melon-pult','skill',e,mirrored,{group:'mCan',window:.07,limit:2,gain:.90});
        break;
      case 'melonRiteBeat':
        if(e.beat===1)this.playChar(e.kind??'classic-melon-pult','spawn',e,mirrored,{gain:.82});
        else if(e.beat===4)this.playOnce('heartbeat',e,mirrored,{gain:.86});
        else if(e.beat===6&&e.kind==='classic-winter-melon')this.playOnce('iceWave',e,mirrored,{gain:.86});
        break;
      case 'melonVerdict':
        this.playVerdict(e.kind??'classic-melon-pult',e,mirrored,{gain:.98});
        break;

      // Cob Cannon (玉米加农炮) 1–5★ — 5★ Orbital Annihilation!
      case 'cobBlast':
        if(['orbital','final'].includes(e.style))this.playChar('classic-cob-cannon','verdict',e,mirrored,{gain:.96});
        else this.playChar('classic-cob-cannon',['heavy','drill','secondary'].includes(e.style)?'skill':'hit',e,mirrored,{group:'cobSub',window:.055,limit:3,gain:.88});
        break;
      case 'cobVerdict':this.playOnce('orbitalAnnihilate',e,mirrored,{gain:1.0});this.playOnce('state:executionVerdict',e,mirrored,{group:'execGong',window:.15,limit:1,gain:.72});break;

      // ============ ZOMBIE 1–5★ SKILLS (EVERY ZOMBIE HAS ITS OWN SIGNATURE SOUND!) ============
      // 雪人僵尸 (YETI) 1–5★
      case 'yetiStart':this.playOnce(e.star>=4?'yetiRoar':'yetiStart',e,mirrored,{gain:e.star>=4?.90:.84});break;
      case 'yetiStage':this.playOnce(e.index===1?'yetiRoar':'yetiIceCrack',e,mirrored,{gain:.90});break;
      case 'yetiImpact':
        if(['slam','fracture','grasp','cross'].includes(e.cue))this.playOnce('yetiIceCrack',e,mirrored,{gain:.92});
        else if(['axe','blade'].includes(e.cue))this.playChar('classic-zombie-yeti','skill',e,mirrored,{gain:.92});
        else if(e.cue==='breath')this.playOnce('iceWave',e,mirrored,{gain:.88});
        else this.playChar('classic-zombie-yeti','hit',e,mirrored,{group:'yetiHit',window:.05,limit:3,gain:.86});
        break;
      case 'yetiVerdict':this.playOnce('yetiVerdict',e,mirrored,{gain:1.0});this.playOnce('state:executionVerdict',e,mirrored,{group:'execGong',window:.15,limit:1,gain:.72});break;

      // 8 Melee-Cast Zombies (Normal, Shield, Shell, Conehead, Buckethead, Ducky, Cone-Ducky, Bucket-Ducky)
      case 'meleeSkill':this.meleeSkill(e,mirrored);break;
      case 'shellOpen':this.playChar('shell','spawn',e,mirrored,{gain:.82});break;

      // Charger (冲锋僵尸)
      case 'chargeStart':case 'chargeWindup':this.playChar('charger','spawn',e,mirrored,{gain:.82});break;
      case 'chargeImpact':if(e.star===5)this.playVerdict('charger',e,mirrored,{gain:.96});else this.playChar('charger','skill',e,mirrored,{gain:.90});break;
      case 'chargeLand':this.playChar('charger','hit',e,mirrored,{gain:.84});break;

      // Mire Zombie (沼地僵尸)
      case 'mireOpen':case 'mireEmerge':case 'mireCatch':case 'mireRaise':
        this.playChar('mire-zombie',t==='mireRaise'?'skill':'hit',e,mirrored,{group:'mire',window:.08,limit:2,gain:t==='mireRaise'?.90:.82,pitch:t==='mireOpen'?.88:1.04});
        break;

      // Newspaper Zombie (读报僵尸)
      case 'newsTear':this.playOnce('paperTear',e,mirrored,{gain:.88});break;
      case 'newsHat':this.playChar('classic-newspaper','spawn',e,mirrored,{gain:.84});break;
      case 'newsRain':this.playOnce('paperTear',e,mirrored,{group:'newsR',window:.07,limit:2,gain:.80,pitch:1.12});break;
      case 'newsBlackout':this.playVerdict('classic-newspaper',e,mirrored,{gain:.96});break;

      // Pole Vaulting Zombie (撑杆僵尸)
      case 'polePrepare':case 'poleLaunch':this.playOnce('poleVault',e,mirrored,{gain:e.star===5?.88:.78});break;
      case 'poleCatch':this.playOnce('shieldClang',e,mirrored,{gain:.80});break;
      case 'poleImpact':this.playChar('classic-pole-vaulting',e.sword?'skill':'hit',e,mirrored,{group:'poleImp',window:.055,limit:3,gain:.86});break;
      case 'poleRain':this.playChar('classic-pole-vaulting','hit',e,mirrored,{group:'poleRain',window:.06,limit:3,gain:.82,pitch:1.12});break;
      case 'poleRecoilLand':this.playChar('classic-pole-vaulting','spawn',e,mirrored,{gain:.78});break;

      // Red Shirt Zombie (红衫僵尸)
      case 'redFlash':this.playChar('male-cartoon-zombie','attack',e,mirrored,{gain:.82});break;
      case 'redPunch':this.playChar('male-cartoon-zombie','skill',e,mirrored,{gain:.92});break;
      case 'redRise':case 'redSun':this.playOnce('energyConverge',e,mirrored,{gain:.86,pitch:.92});break;
      case 'redSunHit':if(e.execute)this.playVerdict('male-cartoon-zombie',e,mirrored,{gain:.98});else this.playChar('male-cartoon-zombie','hit',e,mirrored,{group:'redSun',window:.065,limit:2,gain:.84});break;
      case 'redLand':this.playChar('male-cartoon-zombie','skill',e,mirrored,{gain:.88});break;

      // Imp Zombie (小鬼僵尸)
      case 'impDash':case 'impLeap':this.playChar('classic-imp','spawn',e,mirrored,{gain:.78});break;
      case 'impDashHit':case 'impRideBite':this.playChar('classic-imp','hit',e,mirrored,{group:'impHit',window:.05,limit:3,gain:.84});break;
      case 'impStand':case 'impMount':this.playChar('classic-imp','attack',e,mirrored,{gain:.82});break;
      case 'impTear':this.playChar('classic-imp','skill',e,mirrored,{gain:.92});break;

      // Zomboni (冰车僵尸)
      case 'zomboniRev':this.playOnce('engineRev',e,mirrored,{gain:.88});break;
      case 'zomboniRush':this.playChar('classic-zomboni','spawn',e,mirrored,{gain:.86});break;
      case 'zomboniCrush':this.playChar('classic-zomboni','hit',e,mirrored,{group:'zCrush',window:.055,limit:3,gain:.88});break;
      case 'zomboniCrash':this.playChar('classic-zomboni','skill',e,mirrored,{gain:.94});break;
      case 'zomboniBrake':this.playOnce('sledSlide',e,mirrored,{gain:.86,pitch:.90});break;
      case 'zomboniScoop':this.playChar('classic-zomboni','skill',e,mirrored,{gain:.92,pitch:1.08});break;
      case 'zomboniSnowLand':if(e.hit)this.playChar('classic-zomboni','hit',e,mirrored,{group:'zSnow',window:.06,limit:2,gain:.78,pitch:1.12});break;

      // Chibi / Green Pixel Zombie (绿衣像素僵尸)
      case 'pixelPunch':this.playChar('chibi-zombie','hit',e,mirrored,{group:'pixP',window:.05,limit:3,gain:.82});break;
      case 'pixelDash':case 'pixelJump':this.playChar('chibi-zombie','spawn',e,mirrored,{gain:.78});break;
      case 'pixelCollapse':case 'pixelShatter':this.playChar('chibi-zombie','skill',e,mirrored,{gain:.90});break;
      case 'foilAbsorbed':this.playOnce('shieldClang',e,mirrored,{gain:.82,pitch:1.18});break;
      case 'foilCharge':this.playOnce('energyConverge',e,mirrored,{gain:.84,pitch:1.16});break;
      case 'foilLaunch':this.playChar('chibi-zombie','verdict',e,mirrored,{gain:.92});break;

      // Backup Dancer & Dancing King (伴舞僵尸 / 舞王僵尸)
      case 'dancerStart':this.playChar('classic-backup-dancer','spawn',e,mirrored,{gain:.82});break;
      case 'kingStart':this.playChar('classic-dancing-zombie','spawn',e,mirrored,{gain:.86});break;
      case 'dancerBeat':if(e.hit)this.playChar('classic-backup-dancer',e.star>=4?'skill':'hit',e,mirrored,{group:'dBeat',window:.055,limit:2,gain:.86});break;
      case 'dancerFinale':this.playVerdict('classic-backup-dancer',e,mirrored,{gain:.96});break;
      case 'kingSummoned':case 'kingCommand':case 'kingRevive':this.playChar('classic-dancing-zombie','attack',e,mirrored,{gain:.84});break;
      case 'kingDisco':case 'kingLaser':this.playChar('classic-dancing-zombie','skill',e,mirrored,{group:'kLaser',window:.06,limit:2,gain:.84});break;
      case 'kingSpectrum':this.playChar('classic-dancing-zombie','skill',e,mirrored,{gain:.92,pitch:1.08});break;
      case 'kingBlast':this.playVerdict('classic-dancing-zombie',e,mirrored,{gain:.98});break;
      case 'judgmentBeat':this.playOnce('heartbeat',e,mirrored,{gain:.84});break;
      case 'judgmentVerdict':this.playVerdict(this.resolveKind(e,'classic-dancing-zombie'),e,mirrored,{gain:.98});break;

      // Dolphin Rider (海豚骑士僵尸)
      case 'dolphinStart':case 'dolphinDive':case 'dolphinSurface':this.playChar('classic-dolphin-rider','spawn',e,mirrored,{gain:.82});break;
      case 'dolphinRam':case 'dolphinBlade':case 'dolphinPhantomHit':this.playChar('classic-dolphin-rider','hit',e,mirrored,{group:'dolHit',window:.055,limit:3,gain:.84});break;
      case 'dolphinLand':case 'dolphinWave':this.playChar('classic-dolphin-rider','skill',e,mirrored,{group:'dolWav',window:.07,limit:2,gain:.88});break;
      case 'dolphinSlam':this.playVerdict('classic-dolphin-rider',e,mirrored,{gain:.96});break;

      // Snorkel Zombie (潜水僵尸)
      case 'snorkelStart':case 'snorkelSurface':case 'snorkelWrap':this.playChar('classic-snorkel','spawn',e,mirrored,{gain:.82});break;
      case 'snorkelBubble':this.playChar('classic-snorkel','attack',e,mirrored,{group:'snBub',window:.055,limit:3,gain:.78});break;
      case 'snorkelBite':case 'snorkelDecoyHit':this.playChar('classic-snorkel','hit',e,mirrored,{gain:.84});break;
      case 'snorkelPressureBlast':this.playChar('classic-snorkel','skill',e,mirrored,{gain:.90});break;
      case 'snorkelBlast':this.playVerdict('classic-snorkel',e,mirrored,{gain:.96});break;

      // Jack-in-the-box Zombie (玩偶匣僵尸)
      case 'jackStart':case 'jackCountdown':this.playOnce('circusTick',e,mirrored,{gain:.84,pitch:1+(e.step??0)*.06});break;
      case 'jackPunch':case 'jackReflect':case 'jackWave':this.playChar('classic-jack-in-the-box','attack',e,mirrored,{gain:.84});break;
      case 'jackLand':case 'jackMiniBlast':case 'jackBomb':this.playChar('classic-jack-in-the-box','skill',e,mirrored,{group:'jackB',window:.06,limit:2,gain:t==='jackBomb'?.94:.88});break;
      case 'jackSelfBlast':if(e.star>=4)this.playVerdict('classic-jack-in-the-box',e,mirrored,{gain:.96});else this.playChar('classic-jack-in-the-box','skill',e,mirrored,{gain:.94});break;
      case 'jackFinale':this.playVerdict('classic-jack-in-the-box',e,mirrored,{group:'jackFinale',gain:1.0});break;

      // Flag Zombie (旗帜僵尸)
      case 'flagStart':case 'flagOrder':case 'flagMarch':case 'flagHorn':case 'flagCheer':
        this.playOnce('warHorn',e,mirrored,{group:'flagHorn',window:.15,limit:1,gain:.86});
        break;
      case 'flagBlood':this.playOnce('heartbeat',e,mirrored,{gain:.84});break;
      case 'flagCharge':case 'flagArmy':this.playChar('classic-flag-zombie','skill',e,mirrored,{group:'flagHit',window:.07,limit:2,gain:.90});break;
      case 'flagCataclysm':case 'flagJudgment':case 'flagVerdict':this.playVerdict('classic-flag-zombie',e,mirrored,{group:'flagVerdict',gain:.98});break;

      // Bobsled Team (雪橇僵尸小队)
      case 'sledStart':this.playChar('classic-bobsled-team','spawn',e,mirrored,{gain:.84});break;
      case 'sledStage':
        if(e.index===2||e.index===5)this.playOnce('sledSlide',e,mirrored,{gain:.90,pitch:1.15});
        else if(e.index===3)this.playOnce('avalanche',e,mirrored,{gain:.88});
        else if(e.index===6)this.playOnce('enchantChime',e,mirrored,{gain:.80});
        break;
      case 'sledImpact':this.playChar('classic-bobsled-team',e.star>=4?'skill':'hit',e,mirrored,{group:'sledImp',window:.06,limit:2,gain:.88});break;
      case 'sledVerdict':this.playVerdict('classic-bobsled-team',e,mirrored,{gain:1.0});break;

      // Balloon Zombie (气球僵尸)
      case 'balloonStart':this.playOnce('balloonInflate',e,mirrored,{gain:.78});break;
      case 'balloonStage':
        if(e.star>=4)this.playOnce(e.star===5&&e.index===4?'springStrain':e.star===5&&e.index===5?'paperTear':'sledSlide',e,mirrored,{gain:.84});
        break;
      case 'balloonPop':this.playOnce('balloonPop',e,mirrored,{gain:.86});break;
      case 'balloonImpact':
        this.playChar('classic-balloon-zombie',e.star===4&&e.index===2?'skill':'hit',e,mirrored,{gain:e.star===4&&e.index===2?.94:.84});
        break;
      case 'balloonVerdict':this.playVerdict('classic-balloon-zombie',e,mirrored,{gain:.96});break;

      // Digger Zombie (矿工僵尸)
      case 'diggerStart':this.playOnce(e.star>=4?'mineDrill':'pickaxeClink',e,mirrored,{gain:.82});break;
      case 'diggerEmerge':this.playChar('classic-digger-zombie','spawn',e,mirrored,{gain:.88});break;
      case 'diggerDisarmed':this.playOnce('pickaxeClink',e,mirrored,{gain:.84,pitch:1.16});break;
      case 'diggerStage':
        if(e.index===2)this.playOnce('mineDrill',e,mirrored,{gain:.90});
        else if(e.index===3)this.playOnce('engineRev',e,mirrored,{gain:.86});
        else if(e.index===5)this.playOnce('avalanche',e,mirrored,{gain:.92});
        break;
      case 'diggerStrike':
        this.playChar('classic-digger-zombie',e.star===4?'skill':'hit',e,mirrored,{group:'digHit',window:.06,limit:2,gain:.86});
        break;
      case 'diggerVerdict':this.playVerdict('classic-digger-zombie',e,mirrored,{gain:.98});break;

      // Pogo Zombie (跳跳僵尸 — comedic spring boing) & Bungee Zombie (蹦极僵尸 — sky-cord dive & snatch)
      case 'pogoStart':this.playChar('classic-pogo-zombie','spawn',e,mirrored,{gain:.82});break;
      case 'bungeeStart':this.playChar('classic-bungee-zombie','spawn',e,mirrored,{gain:.84});break;
      case 'pogoStage':
        if(e.star===5&&e.index===4)this.playOnce('springStrain',e,mirrored,{gain:.84});
        else if(e.star===5&&e.index===5)this.playChar('classic-pogo-zombie','skill',e,mirrored,{gain:.92});
        else if(e.star>=4||e.index===1)this.playOnce('springBoing',e,mirrored,{gain:.82,pitch:1.12});
        break;
      case 'bungeeStage':
        if(e.star===5&&e.index===4)this.playOnce('springStrain',e,mirrored,{gain:.84,pitch:.82});
        else if(e.star===5&&e.index===5)this.playChar('classic-bungee-zombie','skill',e,mirrored,{gain:.92});
        else if(e.star>=4||e.index===1)this.playChar('classic-bungee-zombie','attack',e,mirrored,{gain:.82});
        break;
      case 'pogoDisarmed':this.playOnce('springBoing',e,mirrored,{gain:.76,pitch:1.28});break;
      case 'pogoImpact':this.playChar('classic-pogo-zombie',e.final?'skill':'hit',e,mirrored,{group:'pogoImp',window:.06,limit:2,gain:e.final?.94:.84});break;
      case 'bungeeImpact':this.playChar('classic-bungee-zombie',e.final?'skill':'hit',e,mirrored,{group:'bungImp',window:.06,limit:2,gain:e.final?.94:.84});break;
      case 'pogoVerdict':this.playVerdict('classic-pogo-zombie',e,mirrored,{gain:.98});break;
      case 'bungeeVerdict':this.playVerdict('classic-bungee-zombie',e,mirrored,{gain:.98});break;

      // Tactile battlefield feedback
      case 'death':case 'plantDeath':
        if(e.frostShattered)this.playOnce('iceHit',e,mirrored,{group:'fShat',window:.06,limit:2,gain:.82});
        break;
      case 'enchant':case 'level':this.playOnce('enchantChime',e,mirrored,{gain:.72});break;
      default:
        if(t.endsWith('Verdict')&&!['plantOffenseVerdict','economyPlantVerdict','specialPlantVerdict','rosterVerdict'].includes(t))
          this.playVerdict(this.resolveKind(e),e,mirrored,{group:'verdict:'+t,gain:.96});
        break;
    }
  }

  meleeSkill(e,mirrored){
    const {kind,cue,star}=e;
    if(cue==='end')return;
    if(cue==='heartbeat'||cue==='marineHold'){
      this.playOnce('heartbeat',e,mirrored,{gain:.86});
      return;
    }
    if(kind==='classic-conehead'){
      if((cue==='start'&&star===5)||cue==='coneSiren'){this.playOnce('roadSiren',e,mirrored,{gain:.82});if(star>=4)this.playChar(kind,'spawn',e,mirrored,{gain:.78});}
      else if(['coneHeadbutt','coneBounce','coneGrind','conePulse'].includes(cue))this.playChar(kind,'hit',e,mirrored,{group:'cone',window:.06,limit:2,gain:.86});
      else if(['coneBomb','coneCross','coneImpact','coneShock'].includes(cue)){
        if(star===5)this.playVerdict(kind,e,mirrored,{gain:.96});
        else this.playChar(kind,'skill',e,mirrored,{gain:.90});
      }
      return;
    }
    if(kind==='classic-buckethead'){
      if(['bucketHeadbutt','bucketFist','bucketAssemble','bucketJoin','bucketRain','bucketTendril'].includes(cue))
        this.playChar(kind,'hit',e,mirrored,{group:'bucket',window:.06,limit:2,gain:cue==='bucketJoin'?.74:.88});
      else if(cue==='bucketForge')this.playChar(kind,'spawn',e,mirrored,{gain:.86});
      else if(['bucketHammer','bucketCollision','bucketEnthrall'].includes(cue)){
        if(star===5)this.playVerdict(kind,e,mirrored,{gain:.98});
        else this.playChar(kind,'skill',e,mirrored,{gain:.92});
      }
      return;
    }
    if(kind==='classic-ducky-tube'){
      if(cue==='duckStretch')this.playOnce('duckStretch',e,mirrored,{gain:.82});
      else if(['duckVerdict','duckFinalSplash'].includes(cue))this.playVerdict(kind,e,mirrored,{gain:.96});
      else if(['duckLand','duckFlood'].includes(cue))this.playChar(kind,'skill',e,mirrored,{gain:.88});
      else if(cue!=='start')this.playChar(kind,'hit',e,mirrored,{group:'duck',window:.06,limit:2,gain:.84});
      return;
    }
    if(kind==='classic-cone-ducky'||kind==='classic-bucket-ducky'){
      const steel=kind==='classic-bucket-ducky';
      if(cue==='start'&&star===5)this.playOnce(steel?'engineRev':'roadSiren',e,mirrored,{gain:.82});
      else if(['marineRise','marineOverload','marinePressure','armorArm'].includes(cue))
        this.playChar(kind,'spawn',e,mirrored,{gain:.84});
      else if(['marineBreach','marineWaterHit','platformBurst','wreckCrush','barrierBurst','armorCrash','damVerdict','shipVerdict'].includes(cue)){
        if(star===5)this.playVerdict(kind,e,mirrored,{gain:.96});
        else this.playChar(kind,'skill',e,mirrored,{gain:.90});
      }
      else if(['marineHeadbutt','winchAnchor','marineRelease','contact'].includes(cue))
        this.playChar(kind,'hit',e,mirrored,{group:'duckC:'+kind,window:.055,limit:3,gain:.84});
      else if(['marineReturn','barrierJet','wreckTwister','platformRoll','platformToss'].includes(cue))
        this.playChar(kind,'attack',e,mirrored,{group:'duckW:'+kind,window:.06,limit:2,gain:.82});
      return;
    }
    // Normal, Shield, Shell zombies — each plays its OWN distinct signature!
    const k=characterCueKey(kind,'hit')?kind:'normal';
    if(cue==='verdict'||cue==='cataclysm'||cue==='shellCollapse')this.playVerdict(k,e,mirrored,{gain:.98});
    else if(cue==='shellStill')this.playOnce('heartbeat',e,mirrored,{gain:.86});
    else if(['slam','shellSlam','shellWave','shellCharge','shellStormSlam','shellLand'].includes(cue))this.playChar(k,'skill',e,mirrored,{gain:.92});
    else if(['bash','ram','catch','absorb','shellCatch','shellBounce','shellTremor','shellRoll','plantShield','rift','lockPlates'].includes(cue))
      this.playChar(k,'skill',e,mirrored,{group:'meleeM:'+k,window:.055,limit:2,gain:.86,pitch:1.06});
    else if(['bite','punch','claw','fan'].includes(cue))this.playChar(k,'hit',e,mirrored,{group:'meleeC:'+k,window:.05,limit:3,gain:.84});
  }

  clear(){
    super.clear();
    this.frameHits.clear();
    this.unitKinds.clear();
  }
}

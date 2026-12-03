import {CuePlayer} from './cue-player.js';
import {combatCues} from './combat-audio-cues.js';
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

  hitCueFor(e){
    if(e.shield>0)return ['shieldClang',.86,1];
    if(e.feedback&&FEEDBACK_CUES[e.feedback]){
      const [cue,gain,pitch]=FEEDBACK_CUES[e.feedback];
      const srcKind=this.unitKinds.get(e.source);
      if(srcKind==='classic-winter-melon'&&cue==='melonHit')return ['winterMelonHit',gain,pitch];
      return [cue,gain,pitch];
    }
    const kind=e.kind&&PLANTS[e.kind]?e.kind:this.unitKinds.get(e.source);
    if(e.sourceTeam==='zombies'||(kind&&!PLANTS[kind])){
      if(kind==='classic-zombie-yeti')return ['yetiClaw',.84,1.06];
      if(kind==='classic-buckethead'||kind==='shield'||kind==='classic-bucket-ducky')return ['shieldClang',.82,.92];
      if(kind==='classic-gargantuar'||kind==='charger'||kind==='classic-zomboni')return ['heavyBoom',.56,1.18];
      return ['zombieBite',.76,1];
    }
    if(iceKinds.has(kind))return ['iceHit',.84,1];
    if(thornKinds.has(kind))return ['thornHit',.82,1];
    if(kind==='classic-winter-melon')return ['winterMelonHit',.92,1];
    if(kind==='classic-melon-pult')return ['melonHit',.90,1];
    if(kind==='classic-cabbage-pult')return ['leafThud',.82,1];
    if(kind==='classic-kernel-pult')return ['kernelHit',.80,1];
    if(sporeKinds.has(kind))return ['sporeHit',.80,1];
    if(kind==='classic-starfruit')return ['starHit',.82,1];
    if(bladeKinds.has(kind))return ['bladeSlash',.76,1.08];
    if(chompKinds.has(kind))return ['heavyChomp',.84,1];
    if(heavyPlantKinds.has(kind))return ['melonHit',.78,.94];
    return ['peaHit',.80,1];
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

  // Unified event router for ALL combat hits and ALL remaining plant & zombie 1–5★ skills
  event(e,b,mirrored=false){
    if(e.kind&&(e.id!==undefined))this.unitKinds.set(e.id,e.kind);
    const t=e.type;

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

    // 2. Specialized skill events across ALL remaining plants & zombies
    switch(t){
      // ---- Core & Legacy Plants ----
      case 'cactusShatter':this.playOnce('shieldShatter',e,mirrored,{gain:.88,pitch:1.12});break;
      case 'frostImpact':if(e.hit)this.playOnce('iceHit',e,mirrored,{group:'frostHit',window:.05,limit:3,gain:.84});break;
      case 'frostWave':this.playOnce('iceWave',e,mirrored,{gain:.86});break;
      case 'frost':this.playOnce(e.five?'iceBurst':'iceWave',e,mirrored,{gain:e.five?.96:.82});break;
      case 'explosion':this.playOnce(e.five?'megaExplosion':'heavyBoom',e,mirrored,{gain:e.five?.98:.88});break;
      case 'slam':this.playOnce(e.five?'heavyBoom':'melonHit',e,mirrored,{gain:e.five?.92:.78});break;
      case 'meteorImpact':this.playOnce('megaExplosion',e,mirrored,{gain:1.0});break;
      case 'reserveImpact':
        if(['classic-jack-in-the-box','classic-cherry-bomb','classic-jalapeno','classic-dr-zomboss'].includes(e.kind))
          this.playOnce('heavyBoom',e,mirrored,{gain:.90});
        else if(!plantCardProfiles[e.kind]&&!FINAL_ROSTER[e.kind])
          this.playOnce('leafThud',e,mirrored,{gain:.78});
        break;

      // Woodland Mushroom (林地红菇) 1–5★
      case 'woodlandPass':case 'woodlandReturn':this.playOnce('shadowDash',e,mirrored,{gain:.74});break;
      case 'woodlandBasicHit':this.playOnce('bladeSlash',e,mirrored,{gain:.78,pitch:1.1});break;
      case 'woodlandBlade':case 'woodlandContact':this.playOnce('bladeSlash',e,mirrored,{group:'woodBlade',window:.045,limit:3,gain:.86});break;
      case 'woodlandCross':case 'woodlandFinish':this.playOnce('bladeExecute',e,mirrored,{gain:.92});break;
      case 'woodlandVerdict':this.playOnce('bladeExecute',e,mirrored,{gain:1.0,pitch:.88});break;
      case 'woodlandHold':this.playOnce('heartbeat',e,mirrored,{gain:.82});break;

      // Umber Mushroom (褐伞菇) 1–5★
      case 'umberSwing':this.playOnce('vineWhip',e,mirrored,{gain:.80,pitch:.82});break;
      case 'umberGrab':this.playOnce('heavyChomp',e,mirrored,{gain:.82,pitch:.90});break;
      case 'umberThrowLaunch':this.playOnce('poleVault',e,mirrored,{gain:.76,pitch:.85});break;
      case 'umberThrowLand':this.playOnce('heavyBoom',e,mirrored,{gain:.82,pitch:1.15});break;
      case 'umberBackstab':this.playOnce(e.star===5?'bladeExecute':'bladeSlash',e,mirrored,{gain:e.star===5?.96:.88,pitch:.88});break;

      // Snapping Vine (咬合藤) 1–5★
      case 'vineSnap':this.playOnce('vineWhip',e,mirrored,{gain:.82});break;
      case 'vineGrab':case 'vineEat':this.playOnce('heavyChomp',e,mirrored,{gain:.88});break;
      case 'vineSpit':case 'vineAbsorb':this.playOnce('acidSplash',e,mirrored,{gain:.82});break;
      case 'vineAssemble':this.playOnce('energyConverge',e,mirrored,{gain:.84,pitch:.85});break;
      case 'vineFragmentHit':this.playOnce('leafThud',e,mirrored,{group:'vineFrag',window:.05,limit:3,gain:.78});break;
      case 'vineRollHit':this.playOnce('heavyBoom',e,mirrored,{group:'vineRoll',window:.08,limit:2,gain:.90});break;

      // Repeater / Gatling Pea / Threepeater / Split Pea
      case 'repeaterShift':this.playOnce('shadowDash',e,mirrored,{gain:.76,pitch:1.05});break;
      case 'repeaterExecute':this.playOnce('bladeExecute',e,mirrored,{gain:.92,pitch:1.06});break;
      case 'gatlingLoad':this.playOnce('shieldClang',e,mirrored,{gain:.72,pitch:1.15});break;
      case 'gatlingSpin':this.playOnce('gatlingSpin',e,mirrored,{gain:.80});break;
      case 'gatlingStop':this.playOnce('timeFreeze',e,mirrored,{gain:.92});break;
      case 'gatlingConverge':this.playOnce('energyConverge',e,mirrored,{gain:.88});break;
      case 'gatlingCollapse':this.playOnce('megaExplosion',e,mirrored,{gain:.98});break;
      case 'threepeaterFusion':this.playOnce('energyConverge',e,mirrored,{gain:.86});break;
      case 'threepeaterImpact':
        this.playOnce(e.element==='ice'?'iceHit':e.element==='fire'?'firePunch':e.element==='poison'?'sporeBurst':'peaHit',
          e,mirrored,{group:'threeImp',window:.055,limit:3,gain:e.final?.90:.76});
        break;
      case 'threepeaterFinale':this.playOnce('megaExplosion',e,mirrored,{gain:.96});break;
      case 'splitTurn':this.playOnce('shadowDash',e,mirrored,{gain:.74});break;
      case 'plantSkillImpact':
        this.playOnce(e.kind==='classic-puff-shroom'?'sporeHit':'peaHit',e,mirrored,{group:'plantSkillImp',window:.05,limit:3,gain:.78});
        break;
      case 'splitMine':this.playOnce('heavyBoom',e,mirrored,{gain:.86,pitch:1.10});break;
      case 'splitFinale':this.playOnce(e.star===5?'megaExplosion':'heavyBoom',e,mirrored,{gain:e.star===5?.96:.88});break;

      // Puff-shroom / Sea-shroom / Starfruit / Chomper / Gloom-shroom
      case 'puffBurst':this.playOnce('sporeBurst',e,mirrored,{gain:e.star>=4?.88:.78});break;
      case 'puffInfect':this.playOnce('sporeHit',e,mirrored,{group:'puffInf',window:.07,limit:2,gain:.68});break;
      case 'puffPillar':this.playOnce('sporeBurst',e,mirrored,{group:'puffPil',window:.08,limit:2,gain:.84,pitch:.88});break;
      case 'puffRain':this.playOnce('sporeHit',e,mirrored,{group:'puffRain',window:.06,limit:3,gain:.72});break;
      case 'puffFinale':this.playOnce('megaExplosion',e,mirrored,{gain:.94,pitch:1.06});break;

      case 'seaBubblePop':this.playOnce('bubblePop',e,mirrored,{group:'seaBub',window:.05,limit:3,gain:.78});break;
      case 'seaZap':this.playOnce('electricZap',e,mirrored,{group:'seaZap',window:.055,limit:3,gain:.82});break;
      case 'seaPressureEnd':case 'seaJellyBlast':this.playOnce('sporeBurst',e,mirrored,{gain:.86});break;
      case 'seaMawGrab':case 'seaMawBite':this.playOnce('heavyChomp',e,mirrored,{gain:.88,pitch:.85});break;
      case 'seaMawBlast':this.playOnce('heavyBoom',e,mirrored,{gain:.90});break;
      case 'seaRiteBeat':
        if(e.stage===3)this.playOnce('energyConverge',e,mirrored,{gain:.84,pitch:.85});
        else if(e.stage===4)this.playOnce('heartbeat',e,mirrored,{gain:.86});
        break;
      case 'seaRiteVerdict':this.playOnce('seaVerdict',e,mirrored,{gain:.98});break;

      case 'starHit':this.playOnce('starHit',e,mirrored,{group:'starHit',window:.05,limit:3,gain:.80});break;
      case 'starMeteorLand':this.playOnce('heavyBoom',e,mirrored,{group:'starMet',window:.06,limit:2,gain:.84,pitch:1.15});break;
      case 'starArrayBlast':this.playOnce('starVerdict',e,mirrored,{gain:.90,pitch:1.08});break;
      case 'starRiteBeat':
        if(e.stage===4)this.playOnce('heartbeat',e,mirrored,{gain:.84});
        else if(e.stage===5)this.playOnce('energyConverge',e,mirrored,{gain:.88,pitch:1.08});
        break;
      case 'starVerdict':this.playOnce('starVerdict',e,mirrored,{gain:.98});break;

      case 'chompTongueContact':this.playOnce('vineWhip',e,mirrored,{gain:.80});break;
      case 'chompBite':this.playOnce('heavyChomp',e,mirrored,{gain:.92});break;
      case 'chompAcidLand':this.playOnce('acidSplash',e,mirrored,{gain:.84});break;
      case 'chompChain':case 'chompChainFinal':
        this.playOnce('chainSlam',e,mirrored,{gain:t==='chompChainFinal'?.94:.80,pitch:t==='chompChainFinal'?.88:1.06});
        break;
      case 'chompRiteBeat':
        if(e.stage===1)this.playOnce('engineRev',e,mirrored,{gain:.78,pitch:.85});
        else if(e.stage===4)this.playOnce('heartbeat',e,mirrored,{gain:.88});
        else if(e.stage===5)this.playOnce('chainSlam',e,mirrored,{gain:.84});
        break;
      case 'chompVerdict':this.playOnce('megaExplosion',e,mirrored,{gain:.98,pitch:.90});break;

      case 'gloomSporeHit':this.playOnce('sporeHit',e,mirrored,{group:'gloomHit',window:.055,limit:3,gain:.78,pitch:.92});break;
      case 'gloomToxicBlast':case 'gloomResonanceBlast':this.playOnce('sporeBurst',e,mirrored,{gain:.86,pitch:.88});break;
      case 'gloomBomb':this.playOnce('heavyBoom',e,mirrored,{gain:.88,pitch:.94});break;
      case 'gloomImplosion':this.playOnce('megaExplosion',e,mirrored,{gain:.94,pitch:.94});break;
      case 'gloomRiteBeat':
        if(e.stage===2)this.playOnce('energyConverge',e,mirrored,{gain:.84,pitch:.78});
        else if(e.stage===4)this.playOnce('heartbeat',e,mirrored,{gain:.86});
        break;
      case 'gloomVerdict':this.playOnce('megaExplosion',e,mirrored,{gain:.98,pitch:.88});break;

      // Spikeweed / Spikerock / Tall-nut / Pumpkin / Garlic / Support / Potato Mine / Catapult Plants / Cob Cannon
      case 'spikeStart':this.playOnce(e.kind==='classic-spikerock'?'spikerockSmash':'spikeStab',e,mirrored,{gain:.74});break;
      case 'spikeHit':case 'spikeInfect':case 'spikeLockHit':
        this.playOnce(e.kind==='classic-spikerock'?'spikerockSmash':'spikeStab',e,mirrored,{group:'spikeHit',window:.05,limit:3,gain:.82});
        break;
      case 'spikeReflect':this.playOnce('shieldClang',e,mirrored,{gain:.86,pitch:1.12});break;
      case 'spikeBeat':
        this.playOnce(e.hold?'heartbeat':e.clash?'metalSmash':'spikeStab',e,mirrored,{gain:.82});
        break;
      case 'spikeVerdict':this.playOnce('megaExplosion',e,mirrored,{gain:.96,pitch:e.kind==='classic-spikerock'?.84:1.02});break;

      case 'garlicStart':this.playOnce('garlicInhale',e,mirrored,{gain:.76});break;
      case 'garlicBeat':
        this.playOnce(e.style==='pressure'||e.style==='storm'?'garlicSneeze':'garlicPuff',e,mirrored,{group:'garlicBeat',window:.08,limit:2,gain:.84});
        break;
      case 'garlicInhale':this.playOnce('garlicInhale',e,mirrored,{gain:.82});break;
      case 'garlicSpent':this.playOnce('garlicPuff',e,mirrored,{gain:.72});break;
      case 'garlicVerdict':this.playOnce('garlicSneeze',e,mirrored,{gain:1.0,pitch:.82});this.playOnce('heavyBoom',e,mirrored,{gain:.86,pitch:.88});break;

      case 'fortressImpact':case 'fortressPeak':case 'fortressPillar':case 'fortressShieldLand':
        if(e.kind!=='nut')this.playOnce(t==='fortressPeak'?'heavyBoom':'spikerockSmash',e,mirrored,{group:'tallnut',window:.06,limit:2,gain:t==='fortressPeak'?.94:.82});
        break;
      case 'fortressRiteBeat':
        if(e.kind!=='nut'){
          if(e.stage===1)this.playOnce('engineRev',e,mirrored,{gain:.82,pitch:.76});
          if(e.stage===4)this.playOnce('heartbeat',e,mirrored,{gain:.86});
        }
        break;
      case 'fortressVerdict':
        if(e.kind!=='nut')this.playOnce('megaExplosion',e,mirrored,{gain:.98,pitch:.84});
        break;

      case 'pumpkinStart':this.playOnce('pumpkinBell',e,mirrored,{gain:.76});break;
      case 'pumpkinBeat':
        this.playOnce(e.hold?'heartbeat':e.release?'heavyBoom':'pumpkinBell',e,mirrored,{gain:e.release?.92:.84});
        break;
      case 'pumpkinHit':this.playOnce('leafThud',e,mirrored,{group:'pumpHit',window:.06,limit:2,gain:.80});break;
      case 'pumpkinBlock':case 'pumpkinReflect':this.playOnce('shieldClang',e,mirrored,{group:'pumpBlk',window:.06,limit:2,gain:.80,pitch:.88});break;
      case 'pumpkinVerdict':this.playOnce('megaExplosion',e,mirrored,{gain:.94});this.playOnce('pumpkinBell',e,mirrored,{gain:.88,pitch:.78});break;

      case 'supportStart':this.playOnce(e.kind==='classic-plantern'?'lanternChime':'leafThud',e,mirrored,{gain:.80});break;
      case 'supportContact':this.playOnce(e.kind==='classic-plantern'?'lanternChime':'spikerockSmash',e,mirrored,{group:'supCon',window:.08,limit:2,gain:.82});break;
      case 'supportAid':this.playOnce('enchantChime',e,mirrored,{group:'supAid',window:.12,limit:1,gain:.72});break;
      case 'planternVerdict':this.playOnce('starVerdict',e,mirrored,{gain:.94});break;
      case 'soilVerdict':this.playOnce('megaExplosion',e,mirrored,{gain:.96,pitch:.88});break;

      case 'potatoBlast':this.playOnce(e.star>=4?'megaExplosion':'heavyBoom',e,mirrored,{gain:e.star>=4?.98:.92});break;
      case 'potatoChain':this.playOnce('heavyBoom',e,mirrored,{group:'potChain',window:.07,limit:3,gain:.86,pitch:1.08});break;
      case 'potatoQuake':this.playOnce('megaExplosion',e,mirrored,{gain:.98,pitch:.85});break;

      case 'cabbageStart':this.playOnce('leafThud',e,mirrored,{gain:.74,pitch:1.12});break;
      case 'cabbageImpact':
        if(['hammer','core','rain'].includes(e.style))this.playOnce('heavyBoom',e,mirrored,{group:'cabHeavy',window:.06,limit:2,gain:.88});
        else this.playOnce('leafThud',e,mirrored,{group:'cabHit',window:.05,limit:3,gain:.80});
        break;
      case 'cabbageVerdict':this.playOnce('megaExplosion',e,mirrored,{gain:.96,pitch:.94});break;

      case 'kernelStart':case 'kernelBeat':this.playOnce('kernelHit',e,mirrored,{gain:.78,pitch:t==='kernelBeat'?1.08:.92});break;
      case 'kernelImpact':case 'kernelPress':
        this.playOnce(e.typeOfHit==='butter'||t==='kernelPress'?'butterSplat':'kernelHit',e,mirrored,{group:'kerHit',window:.055,limit:3,gain:.82});
        break;
      case 'kernelVerdict':this.playOnce('megaExplosion',e,mirrored,{gain:.95});this.playOnce('butterSplat',e,mirrored,{gain:.88,pitch:.80});break;

      case 'melonImpact':
        if(e.kind==='classic-winter-melon')this.playOnce(e.style==='heavy'?'iceBurst':'winterMelonHit',e,mirrored,{group:'wMelon',window:.055,limit:3,gain:e.style==='heavy'?.92:.82});
        else this.playOnce(e.style==='heavy'?'heavyBoom':'melonHit',e,mirrored,{group:'melon',window:.055,limit:3,gain:e.style==='heavy'?.90:.82});
        break;
      case 'melonFracture':this.playOnce('iceBurst',e,mirrored,{gain:.86});break;
      case 'melonCannonBeat':
        this.playOnce(e.kind==='classic-winter-melon'?'iceBurst':'heavyBoom',e,mirrored,{group:'mCan',window:.07,limit:2,gain:.90});
        break;
      case 'melonRiteBeat':
        if(e.beat===1)this.playOnce('engineRev',e,mirrored,{gain:.80,pitch:.82});
        else if(e.beat===4)this.playOnce('heartbeat',e,mirrored,{gain:.86});
        else if(e.beat===6&&e.kind==='classic-winter-melon')this.playOnce('iceWave',e,mirrored,{gain:.86});
        break;
      case 'melonVerdict':
        this.playOnce(e.kind==='classic-winter-melon'?'yetiVerdict':'megaExplosion',e,mirrored,{gain:.98});
        break;

      // Cob Cannon (玉米加农炮) 1–5★ — 5★ Orbital Annihilation!
      case 'cobBlast':
        if(['orbital','final'].includes(e.style))this.playOnce('megaExplosion',e,mirrored,{gain:.98});
        else if(['heavy','drill','secondary'].includes(e.style))this.playOnce('heavyBoom',e,mirrored,{group:'cobH',window:.06,limit:2,gain:.94});
        else this.playOnce('firePunch',e,mirrored,{group:'cobSub',window:.055,limit:3,gain:.84,pitch:e.style==='split'?1.18:1});
        break;
      case 'cobVerdict':this.playOnce('orbitalAnnihilate',e,mirrored,{gain:1.0});break;

      // ============ ZOMBIE 1–5★ SKILLS ============
      // 雪人僵尸 (YETI) 1–5★
      case 'yetiStart':this.playOnce(e.star>=4?'yetiRoar':'yetiStart',e,mirrored,{gain:e.star>=4?.90:.84});break;
      case 'yetiStage':this.playOnce(e.index===1?'yetiRoar':'yetiIceCrack',e,mirrored,{gain:.90});break;
      case 'yetiImpact':
        if(['slam','fracture','grasp','cross'].includes(e.cue))this.playOnce('yetiIceCrack',e,mirrored,{gain:.92});
        else if(['axe','blade'].includes(e.cue))this.playOnce('yetiClaw',e,mirrored,{gain:.92,pitch:.88});
        else if(e.cue==='breath')this.playOnce('iceWave',e,mirrored,{gain:.88});
        else this.playOnce('yetiClaw',e,mirrored,{group:'yetiHit',window:.05,limit:3,gain:.86});
        break;
      case 'yetiVerdict':this.playOnce('yetiVerdict',e,mirrored,{gain:1.0});break;

      // 8 Melee-Cast Zombies (Normal, Shield, Shell, Conehead, Buckethead, Ducky, Cone-Ducky, Bucket-Ducky)
      case 'meleeSkill':this.meleeSkill(e,mirrored);break;
      case 'shellOpen':this.playOnce('metalSmash',e,mirrored,{gain:.78,pitch:.88});break;

      // Charger (冲锋僵尸)
      case 'chargeStart':case 'chargeWindup':this.playOnce('engineRev',e,mirrored,{gain:.76,pitch:.90});break;
      case 'chargeImpact':this.playOnce(e.star===5?'megaExplosion':'heavyBoom',e,mirrored,{gain:e.star===5?.96:.88});break;
      case 'chargeLand':this.playOnce('melonHit',e,mirrored,{gain:.82,pitch:.80});break;

      // Mire Zombie (沼地僵尸)
      case 'mireOpen':case 'mireEmerge':case 'mireCatch':case 'mireRaise':
        this.playOnce('mudSquelch',e,mirrored,{group:'mire',window:.08,limit:2,gain:t==='mireRaise'?.90:.82,pitch:t==='mireOpen'?.88:1.04});
        break;

      // Newspaper Zombie (读报僵尸)
      case 'newsTear':this.playOnce('paperTear',e,mirrored,{gain:.88});break;
      case 'newsHat':this.playOnce('yetiRoar',e,mirrored,{gain:.78,pitch:1.28});break;
      case 'newsRain':this.playOnce('paperTear',e,mirrored,{group:'newsR',window:.07,limit:2,gain:.80,pitch:1.12});break;
      case 'newsBlackout':this.playOnce('megaExplosion',e,mirrored,{gain:.92,pitch:.82});break;

      // Pole Vaulting Zombie (撑杆僵尸)
      case 'polePrepare':case 'poleLaunch':this.playOnce('poleVault',e,mirrored,{gain:e.star===5?.88:.78});break;
      case 'poleCatch':this.playOnce('shieldClang',e,mirrored,{gain:.80});break;
      case 'poleImpact':this.playOnce(e.sword?'bladeSlash':'coneBash',e,mirrored,{group:'poleImp',window:.055,limit:3,gain:.84});break;
      case 'poleRain':this.playOnce('spikeStab',e,mirrored,{group:'poleRain',window:.06,limit:3,gain:.82});break;
      case 'poleRecoilLand':this.playOnce('leafThud',e,mirrored,{gain:.76});break;

      // Red Shirt Zombie (红衫僵尸)
      case 'redFlash':this.playOnce('shadowDash',e,mirrored,{gain:.80,pitch:1.12});break;
      case 'redPunch':this.playOnce('firePunch',e,mirrored,{gain:.92});break;
      case 'redRise':case 'redSun':this.playOnce('energyConverge',e,mirrored,{gain:.86,pitch:.92});break;
      case 'redSunHit':this.playOnce(e.execute?'megaExplosion':'firePunch',e,mirrored,{group:'redSun',window:.065,limit:2,gain:e.execute?.96:.82});break;
      case 'redLand':this.playOnce('heavyBoom',e,mirrored,{gain:.86});break;

      // Imp Zombie (小鬼僵尸)
      case 'impDash':case 'impLeap':this.playOnce('shadowDash',e,mirrored,{gain:.76,pitch:1.18});break;
      case 'impDashHit':case 'impRideBite':this.playOnce('impSlash',e,mirrored,{group:'impHit',window:.05,limit:3,gain:.82});break;
      case 'impStand':case 'impMount':this.playOnce('coneBash',e,mirrored,{gain:.80,pitch:1.15});break;
      case 'impTear':this.playOnce('heavyBoom',e,mirrored,{gain:.92});this.playOnce('impSlash',e,mirrored,{gain:.88,pitch:.90});break;

      // Zomboni (冰车僵尸)
      case 'zomboniRev':this.playOnce('engineRev',e,mirrored,{gain:.88});break;
      case 'zomboniRush':this.playOnce('sledSlide',e,mirrored,{gain:.84,pitch:.82});break;
      case 'zomboniCrush':this.playOnce('iceHit',e,mirrored,{group:'zCrush',window:.055,limit:3,gain:.86,pitch:.88});break;
      case 'zomboniCrash':this.playOnce('metalSmash',e,mirrored,{gain:.94,pitch:.84});break;
      case 'zomboniBrake':this.playOnce('sledSlide',e,mirrored,{gain:.88,pitch:1.08});break;
      case 'zomboniScoop':this.playOnce('iceBurst',e,mirrored,{gain:.92});break;
      case 'zomboniSnowLand':if(e.hit)this.playOnce('iceHit',e,mirrored,{group:'zSnow',window:.06,limit:2,gain:.76});break;

      // Chibi / Green Pixel Zombie (绿衣像素僵尸)
      case 'pixelPunch':this.playOnce('impSlash',e,mirrored,{group:'pixP',window:.05,limit:3,gain:.80,pitch:1.12});break;
      case 'pixelDash':case 'pixelJump':this.playOnce('shadowDash',e,mirrored,{gain:.74,pitch:1.22});break;
      case 'pixelCollapse':case 'pixelShatter':this.playOnce('shieldShatter',e,mirrored,{gain:.88,pitch:1.08});break;
      case 'foilAbsorbed':this.playOnce('shieldClang',e,mirrored,{gain:.82,pitch:1.15});break;
      case 'foilCharge':this.playOnce('energyConverge',e,mirrored,{gain:.84,pitch:1.12});break;
      case 'foilLaunch':this.playOnce('discoLaser',e,mirrored,{gain:.90});break;

      // Backup Dancer & Dancing King (伴舞僵尸 / 舞王僵尸)
      case 'dancerStart':case 'kingStart':this.playOnce('discoBeat',e,mirrored,{gain:.82});break;
      case 'dancerBeat':if(e.hit)this.playOnce(e.star>=4?'heavyBoom':'discoBeat',e,mirrored,{group:'dBeat',window:.055,limit:2,gain:.86});break;
      case 'dancerFinale':this.playOnce('megaExplosion',e,mirrored,{gain:.94,pitch:1.04});break;
      case 'kingSummoned':case 'kingCommand':case 'kingRevive':this.playOnce('enchantChime',e,mirrored,{gain:.84});break;
      case 'kingDisco':case 'kingLaser':this.playOnce('discoLaser',e,mirrored,{group:'kLaser',window:.06,limit:2,gain:.84});break;
      case 'kingSpectrum':this.playOnce('starVerdict',e,mirrored,{gain:.90});break;
      case 'kingBlast':this.playOnce('megaExplosion',e,mirrored,{gain:.96});break;
      case 'judgmentBeat':this.playOnce('heartbeat',e,mirrored,{gain:.84});break;
      case 'judgmentVerdict':this.playOnce('megaExplosion',e,mirrored,{gain:.98});break;

      // Dolphin Rider (海豚骑士僵尸)
      case 'dolphinStart':case 'dolphinDive':case 'dolphinSurface':this.playOnce('duckSplash',e,mirrored,{gain:.82,pitch:1.06});break;
      case 'dolphinRam':case 'dolphinBlade':case 'dolphinPhantomHit':this.playOnce('bladeSlash',e,mirrored,{group:'dolHit',window:.055,limit:3,gain:.84});break;
      case 'dolphinLand':case 'dolphinWave':this.playOnce('duckSplash',e,mirrored,{group:'dolWav',window:.07,limit:2,gain:.88,pitch:.88});break;
      case 'dolphinSlam':this.playOnce('seaVerdict',e,mirrored,{gain:.96});break;

      // Snorkel Zombie (潜水僵尸)
      case 'snorkelStart':case 'snorkelSurface':case 'snorkelWrap':this.playOnce('duckSplash',e,mirrored,{gain:.80,pitch:.94});break;
      case 'snorkelBubble':this.playOnce('bubblePop',e,mirrored,{group:'snBub',window:.055,limit:3,gain:.78});break;
      case 'snorkelBite':case 'snorkelDecoyHit':this.playOnce('heavyChomp',e,mirrored,{gain:.84});break;
      case 'snorkelPressureBlast':this.playOnce('heavyBoom',e,mirrored,{gain:.88});break;
      case 'snorkelBlast':this.playOnce('seaVerdict',e,mirrored,{gain:.96});break;

      // Jack-in-the-box Zombie (玩偶匣僵尸)
      case 'jackStart':case 'jackCountdown':this.playOnce('circusTick',e,mirrored,{gain:.84,pitch:1+(e.step??0)*.06});break;
      case 'jackPunch':case 'jackReflect':case 'jackWave':this.playOnce('springBoing',e,mirrored,{gain:.84});break;
      case 'jackLand':case 'jackMiniBlast':case 'jackBomb':this.playOnce('heavyBoom',e,mirrored,{group:'jackB',window:.06,limit:2,gain:t==='jackBomb'?.94:.88,pitch:t==='jackMiniBlast'?1.12:.96});break;
      case 'jackSelfBlast':this.playOnce(e.star>=4?'megaExplosion':'heavyBoom',e,mirrored,{gain:.96});break;
      case 'jackFinale':this.playOnce('megaExplosion',e,mirrored,{group:'jackFinale',gain:1.0});break;

      // Flag Zombie (旗帜僵尸)
      case 'flagStart':case 'flagOrder':case 'flagMarch':case 'flagHorn':case 'flagCheer':
        this.playOnce('warHorn',e,mirrored,{group:'flagHorn',window:.15,limit:1,gain:.86});
        break;
      case 'flagBlood':this.playOnce('heartbeat',e,mirrored,{gain:.84});break;
      case 'flagCharge':case 'flagArmy':this.playOnce('heavyBoom',e,mirrored,{group:'flagHit',window:.07,limit:2,gain:.90});break;
      case 'flagCataclysm':case 'flagJudgment':case 'flagVerdict':this.playOnce('megaExplosion',e,mirrored,{group:'flagVerdict',gain:.98});break;

      // Bobsled Team (雪橇僵尸小队)
      case 'sledStart':this.playOnce('sledSlide',e,mirrored,{gain:.82,pitch:e.star>=4?.86:1});break;
      case 'sledStage':
        if(e.index===2||e.index===5)this.playOnce('sledSlide',e,mirrored,{gain:.90,pitch:1.15});
        else if(e.index===3)this.playOnce('avalanche',e,mirrored,{gain:.88});
        else if(e.index===6)this.playOnce('enchantChime',e,mirrored,{gain:.80});
        break;
      case 'sledImpact':this.playOnce(e.star>=4?'heavyBoom':'iceHit',e,mirrored,{group:'sledImp',window:.06,limit:2,gain:.88});break;
      case 'sledVerdict':this.playOnce('avalanche',e,mirrored,{gain:1.0});break;

      // Balloon Zombie (气球僵尸)
      case 'balloonStart':this.playOnce('balloonInflate',e,mirrored,{gain:.78});break;
      case 'balloonStage':
        if(e.star>=4)this.playOnce(e.star===5&&e.index===4?'springStrain':e.star===5&&e.index===5?'paperTear':'sledSlide',e,mirrored,{gain:.84});
        break;
      case 'balloonPop':this.playOnce('balloonPop',e,mirrored,{gain:.86});break;
      case 'balloonImpact':
        this.playOnce(e.star===4&&e.index===2?'heavyBoom':'balloonPop',e,mirrored,{gain:e.star===4&&e.index===2?.94:.84});
        break;
      case 'balloonVerdict':this.playOnce('megaExplosion',e,mirrored,{gain:.96});break;

      // Digger Zombie (矿工僵尸)
      case 'diggerStart':this.playOnce(e.star>=4?'mineDrill':'pickaxeClink',e,mirrored,{gain:.82});break;
      case 'diggerEmerge':this.playOnce('heavyBoom',e,mirrored,{gain:.88,pitch:.92});break;
      case 'diggerDisarmed':this.playOnce('pickaxeClink',e,mirrored,{gain:.84,pitch:1.16});break;
      case 'diggerStage':
        if(e.index===2)this.playOnce('mineDrill',e,mirrored,{gain:.90});
        else if(e.index===3)this.playOnce('engineRev',e,mirrored,{gain:.86});
        else if(e.index===5)this.playOnce('avalanche',e,mirrored,{gain:.92});
        break;
      case 'diggerStrike':
        this.playOnce(e.star===4?'heavyBoom':'pickaxeClink',e,mirrored,{group:'digHit',window:.06,limit:2,gain:.86});
        break;
      case 'diggerVerdict':this.playOnce('megaExplosion',e,mirrored,{gain:.98,pitch:.86});break;

      // Pogo & Bungee Zombies (跳跳僵尸 / 蹦极僵尸)
      case 'pogoStart':case 'bungeeStart':this.playOnce('springBoing',e,mirrored,{gain:.78,pitch:.88});break;
      case 'pogoStage':case 'bungeeStage':
        if(e.star>=4){
          if(e.star===5&&e.index===4)this.playOnce('springStrain',e,mirrored,{gain:.84});
          else if(e.star===5&&e.index===5)this.playOnce('heavyBoom',e,mirrored,{gain:.92});
          else this.playOnce('springBoing',e,mirrored,{gain:.82,pitch:1.12});
        }else if(e.index===1)this.playOnce('springBoing',e,mirrored,{gain:.80});
        break;
      case 'pogoDisarmed':this.playOnce('springBoing',e,mirrored,{gain:.76,pitch:1.25});break;
      case 'pogoImpact':case 'bungeeImpact':
        this.playOnce(e.final?'heavyBoom':'springBoing',e,mirrored,{group:'spImp',window:.06,limit:2,gain:e.final?.94:.84});
        break;
      case 'pogoVerdict':case 'bungeeVerdict':this.playOnce('megaExplosion',e,mirrored,{gain:.98});break;

      // Tactile battlefield feedback
      case 'death':case 'plantDeath':
        if(e.frostShattered)this.playOnce('iceHit',e,mirrored,{group:'fShat',window:.06,limit:2,gain:.82});
        break;
      case 'enchant':case 'level':this.playOnce('enchantChime',e,mirrored,{gain:.72});break;
      default:
        if(t.endsWith('Verdict')&&!['plantOffenseVerdict','economyPlantVerdict','specialPlantVerdict','rosterVerdict'].includes(t))
          this.playOnce('megaExplosion',e,mirrored,{group:'verdict:'+t,gain:.96});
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
      if((cue==='start'&&star===5)||cue==='coneSiren'){this.playOnce('roadSiren',e,mirrored,{gain:.82});if(star>=4)this.playOnce('engineRev',e,mirrored,{gain:.78});}
      else if(['coneHeadbutt','coneBounce','coneGrind','conePulse'].includes(cue))this.playOnce('coneBash',e,mirrored,{group:'cone',window:.06,limit:2,gain:.86});
      else if(['coneBomb','coneCross','coneImpact','coneShock'].includes(cue))this.playOnce(star===5?'megaExplosion':'heavyBoom',e,mirrored,{gain:.92});
      return;
    }
    if(kind==='classic-buckethead'){
      if(['bucketHeadbutt','bucketFist','bucketAssemble','bucketJoin','bucketRain','bucketTendril'].includes(cue))
        this.playOnce('metalSmash',e,mirrored,{group:'bucket',window:.06,limit:2,gain:cue==='bucketJoin'?.72:.86});
      else if(cue==='bucketForge')this.playOnce('engineRev',e,mirrored,{gain:.84,pitch:.82});
      else if(['bucketHammer','bucketCollision','bucketEnthrall'].includes(cue))
        this.playOnce(star===5?'megaExplosion':'metalSmash',e,mirrored,{gain:.96,pitch:.84});
      return;
    }
    if(kind==='classic-ducky-tube'){
      if(cue==='duckStretch')this.playOnce('duckStretch',e,mirrored,{gain:.82});
      else if(['duckVerdict','duckFinalSplash'].includes(cue))this.playOnce('seaVerdict',e,mirrored,{gain:.96});
      else if(['duckLand','duckFlood'].includes(cue))this.playOnce('heavyBoom',e,mirrored,{gain:.88});
      else if(cue!=='start')this.playOnce('duckSplash',e,mirrored,{group:'duck',window:.06,limit:2,gain:.84});
      return;
    }
    if(kind==='classic-cone-ducky'||kind==='classic-bucket-ducky'){
      const steel=kind==='classic-bucket-ducky';
      if(cue==='start'&&star===5)this.playOnce(steel?'engineRev':'roadSiren',e,mirrored,{gain:.82});
      else if(['marineRise','marineOverload','marinePressure','armorArm'].includes(cue))
        this.playOnce(steel?'metalSmash':'roadSiren',e,mirrored,{gain:.82});
      else if(['marineBreach','marineWaterHit','platformBurst','wreckCrush','barrierBurst','armorCrash','damVerdict','shipVerdict'].includes(cue))
        this.playOnce(star===5?'seaVerdict':'heavyBoom',e,mirrored,{gain:.94});
      else if(['marineHeadbutt','winchAnchor','marineRelease'].includes(cue))
        this.playOnce(steel?'metalSmash':'coneBash',e,mirrored,{gain:.84});
      else if(['marineReturn','barrierJet','wreckTwister','platformRoll','platformToss'].includes(cue))
        this.playOnce('duckSplash',e,mirrored,{group:'duckW',window:.06,limit:2,gain:.82});
      else if(cue==='contact')
        this.playOnce(steel?'metalSmash':'coneBash',e,mirrored,{group:'duckC',window:.055,limit:3,gain:.82});
      return;
    }
    // Normal, Shield, Shell zombies
    if(cue==='verdict'||cue==='cataclysm'||cue==='shellCollapse')this.playOnce('megaExplosion',e,mirrored,{gain:.98});
    else if(cue==='shellStill')this.playOnce('heartbeat',e,mirrored,{gain:.86});
    else if(['slam','shellSlam','shellWave','shellCharge','shellStormSlam','shellLand'].includes(cue))this.playOnce('heavyBoom',e,mirrored,{gain:.92});
    else if(['bash','ram','catch','absorb','shellCatch','shellBounce','shellTremor','shellRoll','plantShield','rift','lockPlates'].includes(cue))
      this.playOnce('metalSmash',e,mirrored,{group:'meleeM',window:.055,limit:2,gain:.86});
    else if(['bite','punch','claw','fan'].includes(cue))this.playOnce('heavyChomp',e,mirrored,{group:'meleeC',window:.05,limit:3,gain:.84});
  }

  clear(){
    super.clear();
    this.frameHits.clear();
    this.unitKinds.clear();
  }
}

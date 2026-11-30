import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ARMORED_DUCK,CONE_DUCK,STEEL_DUCK,bareDuckyClip} from '../armored-ducky-skill.js';
import {BalanceRules} from '../balance.js';
import {Duel} from '../duel.js';
import {EFFECTS,statusOf} from '../statuses.js';

const advance=(b,until)=>{while(b.time<until-1e-8)b.step(Math.min(.01,until-b.time));};
const approximate=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' ≈ '+b);
const balance=new BalanceRules({criticalRate:100,directScale:3,statusScale:2});
const forCues=(b,cue)=>b.events.filter(e=>e.type==='meleeSkill'&&e.cue===cue);
const lost=t=>t.maxHp-t.hp;
function setup(kind,star,options={}){
  const b=new Duel({starter:false,ai:false,balance,...options}),u=b.addUnit('zombies',kind,star,4,5);
  u.speed=0;b.start();
  return {b,u,s:ARMORED_DUCK[kind][star-1],start(){
    b.step(.01);
    assert.equal(u.meleeCast?.kind,kind);
    return u.meleeCast.started;
  }};
}
function plant(b,lane,col,extra={}){
  const t=b.addUnit('plants','pea',1,lane,col);
  return Object.assign(t,{speed:0,damage:0,range:0,abilityId:'bite',hp:22000,maxHp:22000,...extra});
}

test('armored and bare swim and bite actions share the same waterline and sprite dimensions',()=>{
  const catalog=JSON.parse(readFileSync(new URL('../assets/character-catalog/atlases.json',import.meta.url),'utf8'));
  const clips=['idle','walk','attack'].flatMap(action=>[bareDuckyClip(action),'reanim-'+CONE_DUCK+'-'+action,'reanim-'+STEEL_DUCK+'-'+action]);
  const anchors=clips.map(clip=>{
    const meta=catalog[clip];
    assert.ok(meta?.frameCount>1);
    assert.ok(meta.source.endsWith(clip.endsWith('attack')?'Attack.gif':'Walk2.gif'));
    return [meta.width,meta.height,meta.battleBodyHeight,meta.battleBottom];
  });
  for(const anchor of anchors)assert.deepEqual(anchor,anchors[0]);
});

for(const kind of [CONE_DUCK,STEEL_DUCK]){
  const steel=kind===STEEL_DUCK;
  test(kind+' starts all five ranks through the almanac',()=>{
    for(let star=1;star<=5;star++){
      const b=new Duel({starter:false,ai:false});
      b.configureLab({kind,star,catalog:'zombies'});b.step(.01);
      assert.equal(b.demoHost.meleeCast?.star,star);
    }
  });

  test(kind+' headbutt resolves at contact, stuns for one second and leaves depleted armor alone',()=>{
    const {b,u,s,start}=setup(kind,1),t=plant(b,4,4),x=u.x;
    b.hit(u,u.shield+5,{source:t.id,shieldFace:'front',damageMode:'fixed'});assert.equal(u.shield,0);
    const at=start();
    advance(b,at+s.impact-.01);approximate(lost(t),0);
    advance(b,at+s.impact);approximate(lost(t),u.damage*2);
    approximate(statusOf(t,'stun',b.time).until-b.time,1);
    advance(b,at+s.duration);approximate(u.meleeReadyAt-b.time,5);approximate(u.x,x);assert.equal(u.shield,0);
  });

  test(kind+' uses six separate payloads across five cells and caps repeat contacts at 400%',()=>{
    const {b,u,s,start}=setup(kind,2),close=plant(b,4,4),far=plant(b,4,0),side=plant(b,3,3),behind=plant(b,4,6);
    const at=start();advance(b,at+s.duration);
    for(const t of [close,far]){
      approximate(lost(t),u.damage*4);
      if(steel){
        approximate(statusOf(t,'corrosion',b.time).defenseReduction,.25);
        assert.ok(statusOf(t,'shock',b.time));
      }else{
        assert.ok(statusOf(t,'wet',b.time));assert.ok(statusOf(t,'stun',b.time));
      }
    }
    approximate(lost(side)+lost(behind),0);
    assert.equal(forCues(b,'contact').length,12);
    approximate(u.meleeReadyAt-b.time,9);
  });

  test(kind+' rank three hits every configured water lane for 700% and applies its shared statuses',()=>{
    const {b,u,s,start}=setup(kind,3,{waterLanes:[1,7]}),a=plant(b,1,0),c=plant(b,7,6),land=plant(b,4,4);
    const at=start(),hp=u.hp;
    b.hit(u,100,{source:a.id,front:false,damageMode:'fixed'});
    approximate(hp-u.hp,steel?40:100);
    advance(b,at+s.hits.at(-1).at);
    for(const t of [a,c]){
      approximate(lost(t),u.damage*7);
      if(steel)approximate(statusOf(t,'corrosion',b.time).defenseReduction,.35);
      else{
        approximate(statusOf(t,'bind',b.time).until-b.time,2);
        approximate(statusOf(t,'attackSlow',b.time).attackRate,.30);
      }
    }
    approximate(lost(land),0);
    advance(b,at+s.duration);assert.equal(statusOf(u,'damageReduction',b.time),undefined);
    approximate(u.meleeReadyAt-b.time,15);
  });

  test(kind+' rank four caps all three damage phases at 1200% and preserves the caster position',()=>{
    const {b,u,s,start}=setup(kind,4),a=plant(b,3,0),c=plant(b,5,5),land=plant(b,6,4);
    const x=u.x;u.shield=0;
    const at=start();
    advance(b,at+s.merge);approximate(lost(a),u.damage*4);
    advance(b,at+s.breakAt);approximate(lost(a),u.damage*(steel?8:9));
    advance(b,at+s.slam);
    for(const t of [a,c]){
      approximate(lost(t),u.damage*12);
      approximate(statusOf(t,'corrosion',b.time).defenseReduction,.50);
      if(steel)approximate(statusOf(t,'bind',b.time).until-b.time,3);
      else{
        assert.ok(statusOf(t,'wet',b.time));approximate(statusOf(t,'stun',b.time).until-b.time,2);
      }
    }
    approximate(lost(land),0);approximate(u.x,x);assert.equal(u.shield,0);
    if(steel){
      const ward=statusOf(u,'barrier',b.time);
      approximate(ward.capacity,u.maxHp*.60);approximate(ward.until-b.time,6);
    }
    advance(b,at+s.duration);approximate(u.meleeReadyAt-b.time,25);
  });

  test(kind+' finale holds original targets at one HP and executes them together at its precise verdict',()=>{
    const {b,u,s,start}=setup(kind,5),fragile=plant(b,1,0,{hp:.55}),boss=plant(b,8,6,{invulnerable:true}),other=plant(b,4,3);
    b.applyStatus(boss,EFFECTS.barrier(25,{capacity:80000}));
    const x=u.x;u.shield=0;
    const at=start(),late=plant(b,7,1);
    b.hit(fragile,500,{source:u.id,execute:true});approximate(fragile.hp,1);
    advance(b,at+s.pressure);assert.equal(b.canAttack(other),!steel);
    if(steel){
      assert.ok(statusOf(other,'magnetized',b.time));assert.ok(statusOf(other,'steelBind',b.time));
    }
    const arrival=steel?s.contact:s.breach,arrivalCue=steel?'marineWaterHit':'marineBreach';
    advance(b,at+arrival-.01);
    approximate(forCues(b,'marineRelease')[0].at-forCues(b,'marineHold')[0].at,.30);
    assert.equal(forCues(b,arrivalCue).length,0);
    advance(b,at+arrival);
    approximate(forCues(b,arrivalCue)[0].at-at,steel?6.4:5.24);
    advance(b,at+s.judge-.01);
    assert.equal(b.events.filter(e=>e.type==='plantDeath').length,0);
    advance(b,at+s.judge);
    assert.deepEqual([fragile.hp,boss.hp,other.hp,late.hp],[0,0,0,late.maxHp]);
    const deaths=b.events.filter(e=>e.type==='plantDeath');
    assert.equal(deaths.length,3);
    for(const event of deaths)approximate(event.at-at,steel?6.7:5.9);
    assert.equal(statusOf(u,'barrier',b.time),undefined);
    advance(b,at+s.duration);
    if(steel){
      const ward=statusOf(u,'barrier',b.time);
      approximate(ward.capacity,u.maxHp);approximate(ward.until-b.time,8);
    }
    approximate(u.meleeReadyAt-b.time,60);approximate(u.x,x);assert.equal(u.shield,0);
  });

  test(kind+' interrupted finale restores damage and controls with no delayed execution or shield',()=>{
    const {b,u,s,start}=setup(kind,5),fragile=plant(b,1,0,{hp:7}),safe=plant(b,7,6);
    const at=start();b.hit(fragile,250,{source:u.id});
    advance(b,at+s.pressure+.13);
    b.applyStatus(u,EFFECTS.stun(1));
    assert.equal(u.meleeCast,undefined);
    assert.equal(safe.finaleLock,undefined);assert.ok(b.canAttack(safe));
    assert.equal(statusOf(safe,'magnetized',b.time),undefined);
    assert.equal(statusOf(safe,'steelBind',b.time),undefined);
    assert.equal(fragile.hp,0);
    advance(b,at+s.duration+.12);assert.equal(forCues(b,s.feedback).length,0);assert.equal(statusOf(u,'barrier',b.time),undefined);
  });
}

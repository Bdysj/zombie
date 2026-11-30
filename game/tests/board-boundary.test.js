import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,OrthographicCamera,Vector3} from '../three.js';
import {Duel} from '../duel.js';
import {RULES,cellX,laneZ} from '../config.js';
import {startKnock} from '../knock-motion.js';
import {RedVFX} from '../red-vfx.js';

test('knockback reserves and lands on a legal cell for the full footprint in both modes',()=>{
  for(const training of [false,true]){
    const b=new Duel({ai:false,starter:false});
    if(training)b.configureLab({catalog:'zombies',kind:'charger',star:5});
    else b.start();
    const caster=b.addUnit('plants','pea',1,4,2);
    const target=b.addUnit('zombies','charger',5,5,4);
    startKnock(b,caster,target,{x:cellX(8),lane:10},{kind:'testKnock',duration:.5,keepExactLanding:true});
    const {toX,toLane}=target.knockFlight;
    const right=RULES.cols-2,bottom=RULES.lanes-2;
    assert.deepEqual([toX,toLane],[cellX(right),bottom]);
    assert.deepEqual([b.events.at(-1).toCol,b.events.at(-1).toLane],[right,bottom]);
    for(let frame=0;frame<30;frame++){
      b.step(1/60);
      assert.ok(target.x<=toX&&target.lane<=toLane);
    }
    assert.deepEqual([target.x,target.lane,target.col],[toX,toLane,right]);
    assert.equal(target.knockFlight,undefined);
  }
});

test('red punch and Zomboni execute animations stay within the board even at its corners',()=>{
  const vfx={world:{camera:new OrthographicCamera()}};
  const root=new Group(),glow={position:new Vector3(),material:{}};
  for(const ice of [false,true]){
    const radius=ice?1:0,direction=ice?-1:1;
    const col=ice?radius+1:RULES.cols-2,lane=ice?radius:RULES.lanes-1;
    const flight={x:cellX(col),lane,direction,start:0,until:1,ice,lateral:direction,
      ...(ice?{zombie:'charger',star:5}:{plant:'pea',star:1})};
    for(let frame=0;frame<=60;frame++){
      RedVFX.prototype.fly.call(vfx,{root,glow,parts:[]},flight,frame/60,false);
      assert.ok(root.position.x>=cellX(radius)&&root.position.x<=cellX(RULES.cols-1-radius));
      assert.equal(root.position.z,laneZ(lane));
    }
    assert.equal(root.position.x,cellX(ice?radius:RULES.cols-1));
  }
});

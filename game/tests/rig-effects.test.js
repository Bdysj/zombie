import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../three.js';
import {Effects,releaseFlashColor} from '../effects.js';
import {PLANTS} from '../config.js';

function fakeWorld(){
  const scene=new T.Scene();
  return {scene,glow:new T.Texture(),effectScale:1,flashScale:1,actors:{shotSocket:()=>null,melonSocket:()=>null}};
}

test('releaseFlashColor falls back for zombie / tower sources', () => {
  assert.equal(releaseFlashColor('pea'), PLANTS.pea.color);
  assert.equal(typeof releaseFlashColor('classic-catapult-zombie'), 'number');
  assert.equal(typeof releaseFlashColor(undefined), 'number');
});

test('a zombie mouthRelease / fire event does not crash the effects pipeline', () => {
  const world=fakeWorld(),fx=new Effects(world);
  const base={source:1,x:0,startX:0,lane:2,startLane:2,direction:-1,at:0};
  assert.doesNotThrow(()=>fx.event({...base,type:'mouthRelease',kind:'classic-catapult-zombie'},{time:0,units:[]}));
  assert.doesNotThrow(()=>fx.event({...base,type:'fire',kind:'classic-dr-zomboss'},{time:0,units:[]}));
  assert.doesNotThrow(()=>fx.event({...base,type:'mouthRelease',kind:'pea',shotLane:3},{time:0,units:[]}));
  assert.ok(fx.active.length>=3,'flashes were spawned');
});

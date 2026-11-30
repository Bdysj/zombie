import {WOODLAND_MUSHROOM,laneZ} from './config.js';
import {woodlandPosition} from './woodland-mushroom-skill.js';

export const WOODLAND_IDLE = `${WOODLAND_MUSHROOM}-idle`;
export const WOODLAND_ATTACK = `${WOODLAND_MUSHROOM}-attack`;

export function woodlandAttackProgress(skill) {
  return skill?.kind===WOODLAND_MUSHROOM&&skill.motion ? .62 : null;
}

export function woodlandShade(entity,time) {
  let shade = 1;
  for (const mark of entity.woodlandMarks ?? []) {
    if (mark.resolved) return 0;
    const progress = (time-mark.start)/(mark.dueAt-mark.start);
    shade = Math.min(shade,Math.max(0,1-progress));
  }
  return shade;
}

export class WoodlandMushroomVFX {
  constructor(actors) {
    this.actors = actors;
    this.sprites = new Map();
  }

  show(key,position,direction,phase,opacity,tint) {
    const {actors} = this;
    let sprite = this.sprites.get(key);
    if (!sprite) {
      sprite = actors.plane(WOODLAND_ATTACK,.98);
      sprite.material.toneMapped = false;
      sprite.material.color.setHex(tint);
      sprite.renderOrder = 2;
      actors.scene.add(sprite);
      this.sprites.set(key,sprite);
    }
    sprite.position.set(position.x,.09,laneZ(position.lane));
    sprite.quaternion.copy(actors.world.camera.quaternion);
    sprite.scale.x = Math.abs(sprite.scale.x)*direction;
    sprite.material.opacity = opacity;
    actors.frame(sprite,WOODLAND_ATTACK,phase*actors.meta[WOODLAND_ATTACK].totalMs,true);
  }

  update(battle,reduced) {
    if (!this.actors.meta[WOODLAND_ATTACK]) return;
    const live = new Set();
    for (const unit of battle.units ?? []) {
      const skill = unit.skill;
      if (skill?.kind !== WOODLAND_MUSHROOM || unit.hp<=0) continue;
      if (!skill.motion || reduced) continue;
      for (const [index,delay] of [.035,.072,.105].entries()) {
        const earlier = battle.time-delay;
        if (earlier<skill.motion.start) continue;
        const key = `${unit.id}:trail:${index}`;
        live.add(key);
        this.show(key,woodlandPosition(skill,earlier),skill.direction,.62,.48-index*.13,0xbda9ff);
      }
    }
    for (const key of this.sprites.keys()) if (!live.has(key)) this.remove(key);
  }

  remove(key) {
    const sprite = this.sprites.get(key);
    this.actors.scene.remove(sprite);
    sprite.geometry.dispose();
    sprite.material.dispose();
    this.sprites.delete(key);
  }

  clear() {
    for (const key of this.sprites.keys()) this.remove(key);
  }
}

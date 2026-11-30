import * as T from './three.js';
import {ZOMBONI_ZOMBIE,laneZ} from './config.js';
import {snowPosition,zomboniProgress} from './zomboni-zombie-skill.js';
import {makeGlow} from './visuals.js';

const STROKE=0xaaf4ff;

function piece(geometry,color){
  return new T.Mesh(geometry,new T.MeshBasicMaterial({color,transparent:true,depthWrite:false,
    toneMapped:false,side:T.DoubleSide}));
}

export class ZomboniVFX{
  constructor(world){
    this.world=world;
    this.cars=new Map();
    this.snow=new Map();
    this.tire=new T.TorusGeometry(.093,.018,6,18);
    this.spoke=new T.PlaneGeometry(.15,.022);
    this.shard=new T.OctahedronGeometry(1);
  }

  createCar(id){
    const root=new T.Group();
    const wheels=[-.29,.245].map(offset=>{
      const wheel=new T.Group(),rim=piece(this.tire,0xcee8ff);
      wheel.add(rim);
      for(let i=0;i<3;i++){
        const spoke=piece(this.spoke,i===1?0x93bcce:0xbad8ed);
        spoke.position.z=.008;
        spoke.rotation.z=i*Math.PI/3;
        wheel.add(spoke);
      }
      root.add(wheel);
      return {wheel,offset};
    });
    const sparks=Array.from({length:36},(_,i)=>piece(this.shard,i%3===0?0xffffff:STROKE));
    const exhaust=makeGlow(this.world.glow,0xd2f4ff,1.1,.42);
    root.add(...sparks,exhaust);
    this.world.scene.add(root);
    const entry={root,wheels,sparks,exhaust};
    this.cars.set(id,entry);
    return entry;
  }

  showCar(entry,u,actor,time,reduced){
    const cast=u.zomboniCast,t=zomboniProgress(cast,time);
    const rev=cast.phase==='rev',braking=cast.phase==='brake',scooping=cast.phase==='scoop';
    const sliding=u.star===5&&cast.phase==='rush',settled=cast.phase==='settle'||scooping&&t<.28;
    entry.root.position.copy(actor.root.position);
    actor.sprite.updateMatrix();
    for(const {wheel,offset} of entry.wheels){
      wheel.position.set(offset,.105,.16).applyMatrix4(actor.sprite.matrix);
      wheel.quaternion.copy(actor.sprite.quaternion);
      const angle=settled?cast.start*20:time*(reduced?8:rev?47:braking?58:33);
      wheel.rotateZ(u.direction*angle);
      wheel.scale.setScalar(rev?1+.10*Math.sin(time*46):1);
      wheel.renderOrder=6;
      for(const part of wheel.children)part.material.opacity=braking||rev?.94:.74;
    }
    const wheelSlip=braking?1.65:sliding?1.92:rev?.84:.52;
    for(const [i,shard] of entry.sparks.entries()){
      const age=(time*(braking?5.2:3.9)+i*.177)%1;
      const from=scooping?u.direction*.49:-u.direction*.32;
      shard.visible=!settled&&(i<(sliding||braking?36:16))&&(!reduced||i<8);
      shard.position.set(from+(scooping?u.direction:-u.direction)*age*wheelSlip*1.32,
        .05+Math.sin(age*Math.PI)*(.28+wheelSlip*.33),
        (i%2?1:-1)*age*(sliding?1.77:braking?1.35:.46));
      shard.rotation.set(time*8+i,time*4,age*8);
      shard.scale.setScalar((1-age)*(.055+(i%5)*.024));
      shard.material.opacity=(1-age)*.9;
    }
    entry.exhaust.position.set(rev?-u.direction*.56:-u.direction*.14,rev?.38:.14,.07);
    entry.exhaust.scale.setScalar(rev?1.15+t*.42:braking?1.70:1.22);
    entry.exhaust.material.opacity=settled?0:rev?.45:braking||sliding?.55:.27;
  }

  showSnow(shot,time){
    let entry=this.snow.get(shot.id);
    if(!entry){
      const ice=piece(this.shard,shot.id%3===0?0xf3ffff:STROKE);
      const glow=makeGlow(this.world.glow,STROKE,.65,.49);
      this.world.scene.add(ice,glow);
      entry={ice,glow};
      this.snow.set(shot.id,entry);
    }
    const pose=snowPosition(shot,time);
    const {ice,glow}=entry;
    ice.position.set(pose.x,pose.height,laneZ(pose.lane));
    ice.scale.set(.12,.22,.10).multiplyScalar(1-pose.t*.3);
    ice.rotation.set(time*8,shot.id,time*11);
    ice.material.opacity=.95;
    glow.position.copy(ice.position);
  }

  update(b,reduced){
    const cars=new Set(),snow=new Set();
    for(const u of b.zombies){
      if(u.type!==ZOMBONI_ZOMBIE||!u.zomboniCast)continue;
      const actor=this.world.actors.entries.get(u.id);
      if(!actor?.root.visible)continue;
      cars.add(u.id);
      this.showCar(this.cars.get(u.id)??this.createCar(u.id),u,actor,b.time,reduced);
    }
    for(const shot of b.zomboniSnow??[]){
      if(b.time+1e-8<shot.start)continue;
      snow.add(shot.id);this.showSnow(shot,b.time);
    }
    for(const id of this.cars.keys())if(!cars.has(id))this.removeCar(id);
    for(const id of this.snow.keys())if(!snow.has(id))this.removeSnow(id);
  }

  removeCar(id){
    const {root}=this.cars.get(id);
    this.world.scene.remove(root);
    root.traverse(part=>part.material?.dispose());
    this.cars.delete(id);
  }

  removeSnow(id){
    const {ice,glow}=this.snow.get(id);
    this.world.scene.remove(ice,glow);
    ice.material.dispose();glow.material.dispose();
    this.snow.delete(id);
  }

  clear(){
    for(const id of this.cars.keys())this.removeCar(id);
    for(const id of this.snow.keys())this.removeSnow(id);
  }

  dispose(){this.clear();for(const shape of [this.tire,this.spoke,this.shard])shape.dispose();}
}

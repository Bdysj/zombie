import * as T from './three.js';
import {laneZ} from './config.js';
export class ZombieVFX{
 constructor(world){this.world=world;this.entries=new Map();this.geometry=new T.CylinderGeometry(.045,.065,1,7);this.palmGeometry=new T.SphereGeometry(.13,8,6);this.material=new T.MeshBasicMaterial({color:0x91aa74});this.axis=new T.Vector3(0,1,0);}
 update(b){
  const live=new Set();for(const u of b.zombies){const s=u.grab;if(!s||s.age<.2)continue;const p=b.units.find(p=>p.id===s.targetId);if(!p)continue;live.add(u.id);let e=this.entries.get(u.id);
   if(!e){const root=new T.Group(),arm=new T.Mesh(this.geometry,this.material),hand=new T.Group(),palm=new T.Mesh(this.palmGeometry,this.material);hand.add(palm);for(let i=0;i<3;i++){const finger=new T.Mesh(this.geometry,this.material);finger.scale.set(.45,.2,.45);finger.position.set((i-1)*.08,.13,0);hand.add(finger);}root.add(arm,hand);this.world.scene.add(root);e={root,arm,hand};this.entries.set(u.id,e);}
   const start=new T.Vector3(u.x+u.direction*.1,1,laneZ(u.lane)),target=new T.Vector3(p.x,.7,laneZ(p.lane)),t=s.contact?1:Math.min(1,(s.age-.2)/.25),end=start.clone().lerp(target,t),delta=end.clone().sub(start);
   e.arm.position.copy(start).add(end).multiplyScalar(.5);e.arm.scale.y=delta.length();if(delta.lengthSq()>1e-8)e.arm.quaternion.setFromUnitVectors(this.axis,delta.normalize());e.hand.position.copy(end);
  }
  for(const [id,e]of this.entries)if(!live.has(id)){this.world.scene.remove(e.root);this.entries.delete(id);}
 }
 clear(){for(const e of this.entries.values())this.world.scene.remove(e.root);this.entries.clear();}
 dispose(){this.clear();this.geometry.dispose();this.palmGeometry.dispose();this.material.dispose();}
}

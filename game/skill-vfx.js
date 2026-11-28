import * as T from './three.js';
import {RULES,laneZ,cellX,PLANTS} from './config.js';
import {ring,makeGlow} from './visuals.js';
export class SkillVFX{
 constructor(world){this.world=world;this.scene=world.scene;this.active=new Map();}
 create(p){const group=new T.Group();this.scene.add(group);const e={group,kind:p.skill.kind,skill:p.skill};
  if(p.skill.kind==='frost'){
   e.beams=[];for(let lane=Math.max(0,p.lane-1);lane<=Math.min(RULES.lanes-1,p.lane+1);lane++){
    const beam=new T.Group();group.add(beam);const outer=new T.Mesh(new T.CylinderGeometry(.42,.09,1,12,1,true),new T.MeshBasicMaterial({color:0x58ceff,transparent:true,opacity:.25,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}));beam.add(outer);
    const core=new T.Mesh(new T.CylinderGeometry(.13,.025,1,8),new T.MeshBasicMaterial({color:0xc9faff,transparent:true,opacity:.8,blending:T.AdditiveBlending,depthWrite:false}));beam.add(core);const shards=[];for(let i=0;i<8;i++){const crystal=new T.Mesh(new T.OctahedronGeometry(.09),new T.MeshBasicMaterial({color:0xb7f4ff}));group.add(crystal);shards.push(crystal);}e.beams.push({beam,outer,core,shards,offset:lane-p.lane});
   }
  }else if(p.skill.kind==='pea'){
   e.rings=[];for(let i=0;i<3;i++){const r=ring(i===1?0xffffff:0xcaff64,.6+i*.22,.025);group.add(r);r.position.y=.2+i*.13;e.rings.push(r);}const glow=makeGlow(this.world.glow,0xbbff6a,2,.6);glow.position.y=.6;group.add(glow);e.glow=glow;
  }else if(p.skill.kind==='nut'){
   for(const c of p.skill.cells){const tile=new T.Mesh(new T.BoxGeometry(RULES.cell-.06,.035,RULES.laneGap-.08),new T.MeshBasicMaterial({color:0xff9a49,transparent:true,opacity:.28,depthWrite:false}));tile.position.set(cellX(c.col),.17,laneZ(c.lane));group.add(tile);const border=ring(0xffda9c,.43,.028);border.position.set(cellX(c.col),.22,laneZ(c.lane));group.add(border);}
   const column=new T.Mesh(new T.CylinderGeometry(.6,1.25,14,18,1,true),new T.MeshBasicMaterial({color:0xffc773,transparent:true,opacity:.13,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}));column.position.set(p.skill.x,7,laneZ(p.skill.lane));group.add(column);e.column=column;
  }this.active.set(p.id,e);return e;
 }
 update(b,time,reduced){const ids=new Set();for(const p of (b.units||b.plants)){if(!p.skill)continue;ids.add(p.id);let e=this.active.get(p.id);if(e&&e.skill!==p.skill){this.remove(e);this.active.delete(p.id);e=null;}if(!e)e=this.create(p);const age=p.skill.age;
  if(p.skill.kind==='frost')for(const v of e.beams){const start=this.world.actors.socket(p.id)||new T.Vector3(p.x,.8,laneZ(p.lane)),end=new T.Vector3((p.direction??1)*7.2,start.y,laneZ(Math.max(0,Math.min(8,p.lane+v.offset)))),d=end.clone().sub(start),length=d.length();v.beam.position.copy(start.clone().add(end).multiplyScalar(.5));v.beam.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.clone().normalize());v.beam.scale.set(1,length,1);v.outer.material.opacity=reduced?.18:.2+Math.sin(time*35)*.06;v.core.scale.x=v.core.scale.z=reduced?1:1+Math.sin(time*41)*.16;v.shards.forEach((o,i)=>{o.visible=!reduced;const t=(time*1.9+i/8)%1;o.position.copy(start).addScaledVector(d,t);o.position.y+=Math.sin(t*35+i)*.16;o.rotation.x=time*5+i;});}
  if(p.skill.kind==='pea'){e.group.position.set(p.x,.1,laneZ(p.lane));e.rings.forEach((r,i)=>{r.scale.setScalar(reduced?1:1+Math.sin(time*10+i)*.08);r.rotation.x=-Math.PI/2+i*.4;r.rotation.z=reduced?0:time*(i+1);});}
  if(p.skill.kind==='nut'){e.group.visible=age<1.48;e.column.material.opacity=reduced?.08:age>1.2?.28:.08+Math.sin(time*12)*.035;}
 }for(const [id,e] of this.active)if(!ids.has(id)){this.remove(e);this.active.delete(id);}}
 remove(e){this.scene.remove(e.group);const gs=new Set(),ms=new Set();e.group.traverse(o=>{if(o.geometry)gs.add(o.geometry);if(o.material)ms.add(o.material);});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());}
 clear(){for(const e of this.active.values())this.remove(e);this.active.clear();}
}

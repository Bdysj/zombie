import * as T from './three.js';
import {RULES,laneZ,cellX} from './config.js';
import {ring,makeGlow} from './visuals.js';
export class SkillVFX{
 constructor(world){this.world=world;this.scene=world.scene;this.active=new Map();}
 create(p){const group=new T.Group();this.scene.add(group);const e={group,kind:p.skill.kind,cast:p.skill.id??p.skill.start??null};
  if(p.skill.kind==='pea'){
   e.rings=[];for(let i=0;i<3;i++){const r=ring(i===1?0xffffff:0xcaff64,.6+i*.22,.025);group.add(r);r.position.y=.2+i*.13;e.rings.push(r);}const glow=makeGlow(this.world.glow,0xbbff6a,2,.6);glow.position.y=.6;group.add(glow);e.glow=glow;
  }else if(p.skill.kind==='nut'){
   for(const c of p.skill.cells){const tile=new T.Mesh(new T.BoxGeometry(RULES.cell-.06,.035,RULES.laneGap-.08),new T.MeshBasicMaterial({color:0xff9a49,transparent:true,opacity:.28,depthWrite:false}));tile.position.set(cellX(c.col),.17,laneZ(c.lane));group.add(tile);const border=ring(0xffda9c,.43,.028);border.position.set(cellX(c.col),.22,laneZ(c.lane));group.add(border);}
   const column=new T.Mesh(new T.CylinderGeometry(.6,1.25,14,18,1,true),new T.MeshBasicMaterial({color:0xffc773,transparent:true,opacity:.13,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}));column.position.set(p.skill.x,7,laneZ(p.skill.lane));group.add(column);e.column=column;
  }this.active.set(p.id,e);return e;
 }
 update(b,time,reduced){const ids=new Set();for(const p of (b.units||b.plants)){if(p.skill?.kind!=='pea'&&!(p.skill?.kind==='nut'&&p.skill.cells))continue;ids.add(p.id);let e=this.active.get(p.id);const cast=p.skill.id??p.skill.start??null;if(e&&(e.kind!==p.skill.kind||e.cast!==cast)){this.remove(e);this.active.delete(p.id);e=null;}if(!e)e=this.create(p);const age=p.skill.age;
  if(p.skill.kind==='pea'){e.group.position.set(p.x,.1,laneZ(p.lane));e.rings.forEach((r,i)=>{r.scale.setScalar(reduced?1:1+Math.sin(time*10+i)*.08);r.rotation.x=-Math.PI/2+i*.4;r.rotation.z=reduced?0:time*(i+1);});}
  if(p.skill.kind==='nut'){e.group.visible=age<1.48;e.column.material.opacity=reduced?.08:age>1.2?.28:.08+Math.sin(time*12)*.035;}
 }for(const [id,e] of this.active)if(!ids.has(id)){this.remove(e);this.active.delete(id);}}
 remove(e){this.scene.remove(e.group);const gs=new Set(),ms=new Set();e.group.traverse(o=>{if(o.geometry)gs.add(o.geometry);if(o.material)ms.add(o.material);});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());}
 clear(){for(const e of this.active.values())this.remove(e);this.active.clear();}
}

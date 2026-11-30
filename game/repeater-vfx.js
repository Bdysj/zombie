import * as T from './three.js';
import {cellX,laneZ} from './config.js';
import {REPEATER,REPEATER_DOME_HEIGHT,REPEATER_RADIUS,REPEATER_SPARK_LIFE} from './repeater-skill.js';
import {makeGlow} from './visuals.js';

const clamp=value=>T.MathUtils.clamp(value,0,1);
const sparkColors={floor:new T.Color(0xffdb75),wall:new T.Color(0xb8ffed)};
const planeNormal=new T.Vector3(0,0,1);

function face(points,color,opacity){
  const path=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
  return new T.Mesh(new T.ShapeGeometry(path),new T.MeshBasicMaterial({color,opacity,transparent:true,
    side:T.DoubleSide,depthWrite:false,toneMapped:false}));
}

function gunslinger(){
  const ghost=new T.Group();
  ghost.add(
    face([[-.48,1.22],[-.61,.46],[-.22,.67],[.07,.36],[.35,.66],[.64,.44],[.42,1.2],[.24,1.46],[-.23,1.46]],0x77c9aa,.64),
    face([[-.20,1.46],[-.25,1.7],[.22,1.72],[.25,1.43],[.13,1.31],[-.08,1.32]],0xa1edcc,.82),
    face([[-.58,1.65],[-.32,1.75],[-.22,1.94],[.12,1.96],[.27,1.75],[.56,1.67],[.38,1.61],[-.37,1.59]],0xd9f8b4,.78),
    face([[-.23,1.12],[-.54,1.02],[-.72,1.19],[-.91,1.16],[-.98,1.27],[-.59,1.32],[-.49,1.18],[-.16,1.32]],0xa1e9c7,.80),
    face([[.23,1.12],[.54,1.02],[.72,1.19],[.91,1.16],[.98,1.27],[.59,1.32],[.49,1.18],[.16,1.32]],0xa1e9c7,.80),
  );
  return ghost;
}

function vinePlant(tile){
  const group=new T.Group();
  group.position.set(cellX(tile.col),.114,laneZ(tile.lane));
  for(let branch=0;branch<4;branch++){
    const angle=(branch+tile.id*.29)*Math.PI/2;
    const points=Array.from({length:20},(_,i)=>{
      const t=i/19,a=angle+Math.sin(t*5+branch)*.5;
      return new T.Vector3(Math.cos(a)*t*.68,Math.sin(t*5)*.038+.022,Math.sin(a)*t*.50);
    });
    const curve=new T.CatmullRomCurve3(points);
    group.add(new T.Mesh(new T.TubeGeometry(curve,19,.025,5),new T.MeshBasicMaterial({color:0x64b45c,transparent:true,depthWrite:false})));
    for(const i of [7,13,17]){
      const leaf=face([[0,0],[.19,.035],[.23,.08],[.1,.105]],0x9bce69,.9);
      leaf.position.copy(points[i]);leaf.rotation.set(-Math.PI/2,0,angle+i);group.add(leaf);
    }
  }
  return group;
}

function remove(scene,root){
  scene.remove(root);
  root.traverse(child=>{child.geometry?.dispose();child.material?.dispose();if(child.isInstancedMesh)child.dispose();});
}

export class RepeaterVFX{
  constructor(world){
    this.world=world;
    this.vines=new Map();this.storms=new Map();this.dummy=new T.Object3D();
    this.normal=new T.Vector3();
  }

  event(e){
    if(e.type!=='repeaterShift')return;
    const fx=this.world.effects;
    fx.burst(e.fromX,e.fromLane,0x90f4b4,9,.46);
    fx.flash(e.x,e.lane,0xa5f0aa,.88);
  }

  create(){
    const root=new T.Group(),ghost=gunslinger(),volume=new T.Group();
    const dome=new T.Mesh(new T.SphereGeometry(REPEATER_RADIUS,40,18,0,Math.PI*2,0,Math.PI/2),
      new T.MeshBasicMaterial({color:0x78dd98,side:T.FrontSide,transparent:true,opacity:.092,depthWrite:false,toneMapped:false}));
    const domeEdge=new T.Mesh(new T.TorusGeometry(REPEATER_RADIUS,.039,5,72),
      new T.MeshBasicMaterial({color:0xa7f2a9,transparent:true,opacity:.58,depthWrite:false,toneMapped:false}));
    domeEdge.rotation.x=-Math.PI/2;
    const arcVertices=[];
    for(let turn=0;turn<3;turn++){
      const angle=turn*Math.PI/3;
      for(let i=0;i<=40;i++){
        const t=i/40*Math.PI,x=REPEATER_RADIUS*Math.cos(t);
        const vertex=[x*Math.cos(angle),REPEATER_RADIUS*Math.sin(t),x*Math.sin(angle)];
        if(i)arcVertices.push(...vertex);
        if(i<40)arcVertices.push(...vertex);
      }
    }
    const arcGeometry=new T.BufferGeometry();
    arcGeometry.setAttribute('position',new T.Float32BufferAttribute(arcVertices,3));
    const seams=new T.LineSegments(arcGeometry,new T.LineBasicMaterial({color:0xa5eeba,transparent:true,
      opacity:.24,depthWrite:false,toneMapped:false}));
    const peas=new T.InstancedMesh(new T.SphereGeometry(1,7,5),new T.MeshBasicMaterial({color:0xdcff8a,toneMapped:false}),120);
    const sparks=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshBasicMaterial({color:0xffffff,toneMapped:false}),600);
    const ripples=new T.InstancedMesh(new T.RingGeometry(.72,1,18),new T.MeshBasicMaterial({color:0xffffff,side:T.DoubleSide,
      transparent:true,opacity:.72,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending}),600);
    const turnsGeometry=new T.BufferGeometry(),turnVertices=new Float32Array(600*12);
    turnsGeometry.setAttribute('position',new T.BufferAttribute(turnVertices,3).setUsage(T.DynamicDrawUsage));
    const turns=new T.LineSegments(turnsGeometry,new T.LineBasicMaterial({color:0xe5ffc9,transparent:true,opacity:.87,
      depthWrite:false,toneMapped:false,blending:T.AdditiveBlending}));
    const geometry=new T.BufferGeometry(),vertices=new Float32Array(120*6);
    geometry.setAttribute('position',new T.BufferAttribute(vertices,3).setUsage(T.DynamicDrawUsage));
    const trails=new T.LineSegments(geometry,new T.LineBasicMaterial({color:0xcaf76f,transparent:true,opacity:.49,depthWrite:false,toneMapped:false}));
    for(const item of [peas,sparks,ripples,trails,turns])item.frustumCulled=false;
    const charge=makeGlow(this.world.glow,0xb5f968,1,.56);
    charge.position.y=1.18;
    volume.scale.y=REPEATER_DOME_HEIGHT;
    volume.add(dome,domeEdge,seams,peas,sparks,ripples,trails,turns);root.add(ghost,charge,volume);this.world.scene.add(root);
    return {root,ghost,volume,peas,sparks,ripples,trails,turns,vertices,turnVertices,charge};
  }

  instance(mesh,index,x,y,z,scale){
    this.dummy.quaternion.identity();
    this.dummy.position.set(x,y,z);this.dummy.scale.setScalar(scale);
    this.dummy.updateMatrix();mesh.setMatrixAt(index,this.dummy.matrix);
  }

  drawRicochets(data,entries,time){
    const {sparks,ripples,turns,turnVertices}=data;
    sparks.count=ripples.count=Math.min(this.world.reduced?24:600,entries.length);
    for(let i=0;i<sparks.count;i++){
      const spark=entries[i],{x,z,ix=0,iy=0,iz=0,dx=0,dy=0,dz=0}=spark;
      const y=Math.max(.025,spark.y),life=clamp((spark.until-time)/REPEATER_SPARK_LIFE),strength=Math.sqrt(life);
      const color=sparkColors[spark.surface]??sparkColors.wall;
      this.instance(sparks,i,x,y,z,.225*strength);
      sparks.setColorAt(i,color);
      this.normal.set(spark.nx??0,spark.ny??1,spark.nz??0);
      this.dummy.position.set(x+this.normal.x*.023,y+this.normal.y*.023,z+this.normal.z*.023);
      this.dummy.quaternion.setFromUnitVectors(planeNormal,this.normal);
      this.dummy.scale.setScalar((.24+(1-life)*.51)*strength);
      this.dummy.updateMatrix();
      ripples.setMatrixAt(i,this.dummy.matrix);ripples.setColorAt(i,color);
      const inLength=.56*strength,outLength=1.05*strength;
      turnVertices.set([x-ix*inLength,Math.max(.015,y-iy*inLength),z-iz*inLength,x,y,z,
        x,y,z,x+dx*outLength,Math.max(.015,y+dy*outLength),z+dz*outLength],i*12);
    }
    sparks.instanceMatrix.needsUpdate=ripples.instanceMatrix.needsUpdate=true;
    if(sparks.instanceColor)sparks.instanceColor.needsUpdate=ripples.instanceColor.needsUpdate=true;
    turns.geometry.setDrawRange(0,sparks.count*4);
    turns.geometry.attributes.position.needsUpdate=true;
  }

  update(b){
    const {world}=this,time=b.time;
    const ground=new Set();
    for(const tile of b.repeaterVines??[]){
      ground.add(tile.id);
      let group=this.vines.get(tile.id);
      if(!group){group=vinePlant(tile);world.scene.add(group);this.vines.set(tile.id,group);}
      const fade=clamp((tile.until-time)/.45);
      group.scale.setScalar(.35+.65*clamp((time-tile.start)/.22));
      for(const mesh of group.children)mesh.material.opacity=fade*.9;
    }
    for(const [id,group] of this.vines)if(!ground.has(id)){remove(world.scene,group);this.vines.delete(id);}
    const active=new Set();
    for(const unit of b.units){
      const skill=unit.skill;
      if(skill?.kind!==REPEATER)continue;
      active.add(unit.id);
      let data=this.storms.get(unit.id);
      if(!data){data=this.create();this.storms.set(unit.id,data);}
      const {root,ghost,volume,peas,trails,vertices,charge}=data;
      const firing=skill.phase==='active',phase=clamp((time-skill.start)/(skill.until-skill.start));
      root.position.set(unit.x,.14,laneZ(unit.lane));
      ghost.quaternion.copy(world.camera.quaternion);
      ghost.position.set(-unit.direction*.12,.36+phase*.34,-.35);
      ghost.scale.setScalar(firing?1.22:1+phase*.31);
      charge.visible=!firing;
      charge.material.opacity=.18+phase*.48;
      charge.scale.setScalar(1+phase*1.15);
      volume.visible=firing;
      if(!firing)continue;
      const limit=world.reduced?44:world.quality==='light'?65:120;
      peas.count=Math.min(limit,skill.peas.length);
      for(let i=0;i<peas.count;i++){
        const p=skill.peas[i];
        this.instance(peas,i,p.x,p.y,p.z,.063+i%4*.012);
        const k=i*6,length=world.reduced?.018:.038;
        vertices.set([p.x,p.y,p.z,p.x-p.vx*length,Math.max(0,p.y-p.vy*length),p.z-p.vz*length],k);
      }
      peas.instanceMatrix.needsUpdate=true;
      trails.geometry.setDrawRange(0,peas.count*2);
      trails.geometry.attributes.position.needsUpdate=true;
      this.drawRicochets(data,skill.sparks,time);
    }
    for(const [id,data] of this.storms)if(!active.has(id)){remove(world.scene,data.root);this.storms.delete(id);}
  }

  clear(){
    for(const group of this.vines.values())remove(this.world.scene,group);
    for(const {root} of this.storms.values())remove(this.world.scene,root);
    this.vines.clear();this.storms.clear();
  }
}

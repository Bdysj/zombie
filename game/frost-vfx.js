import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {FROST_FADE} from './frost-skill.js';
import {makeGlow} from './visuals.js';

const TILE_COUNT=RULES.cols*RULES.lanes;
const SHATTER_LIFE=.8;

function frostTexture(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d');
  const gradient=ctx.createRadialGradient(64,64,8,64,64,78);
  gradient.addColorStop(0,'#c8f8ff');
  gradient.addColorStop(.68,'#79d4fbbc');
  gradient.addColorStop(1,'#6bb6ef00');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,128,128);
  for(let i=0;i<6;i++){
    const angle=i*Math.PI/3+.18;
    for(const [length,turn] of [[52,0],[23,.64],[23,-.64]]){
      const start=turn?28:0;
      const x=64+Math.cos(angle)*start,y=64+Math.sin(angle)*start;
      ctx.strokeStyle=turn?'#f4fdff83':'#f5feffad';
      ctx.lineWidth=turn?1.4:2;
      ctx.beginPath();ctx.moveTo(x,y);
      ctx.lineTo(x+Math.cos(angle+turn)*length,y+Math.sin(angle+turn)*length);
      ctx.stroke();
    }
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

function makeTiles(){
  const geometry=new T.PlaneGeometry(RULES.cell-.03,RULES.laneGap-.025).rotateX(-Math.PI/2);
  const alpha=new T.InstancedBufferAttribute(new Float32Array(TILE_COUNT),1);
  geometry.setAttribute('frostAlpha',alpha);
  const texture=frostTexture();
  const material=new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,toneMapped:false});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float frostAlpha; varying float frostFade;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfrostFade=frostAlpha;');
    shader.fragmentShader='varying float frostFade;\n'+shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.a *= frostFade;');
  };
  const tiles=new T.InstancedMesh(geometry,material,TILE_COUNT);
  tiles.count=0;
  tiles.frustumCulled=false;
  tiles.renderOrder=-1;
  return {tiles,alpha,texture};
}

export class FrostVFX{
  constructor(world){
    this.world=world;
    const {tiles,alpha,texture}=makeTiles();
    this.tiles=tiles;this.alpha=alpha;this.texture=texture;
    this.dummy=new T.Object3D();
    this.intensity=new Float32Array(TILE_COUNT);
    this.charges=new Map();
    this.mist=new Map();
    this.shatters=[];
    this.shard=new T.TetrahedronGeometry(1);
    this.pea=new T.SphereGeometry(1,12,8);
    world.scene.add(tiles);
  }

  updateTiles(fields,time){
    if(!fields?.length){this.tiles.count=0;return;}
    this.intensity.fill(0);
    for(const field of fields)for(const tile of field.cells){
      const fadeIn=T.MathUtils.clamp((time-tile.start)/.29,0,1);
      const fadeOut=T.MathUtils.clamp(1-(time-tile.until)/FROST_FADE,0,1);
      const index=tile.lane*RULES.cols+tile.col;
      const strength=field.kind==='wave'?.97:.76;
      this.intensity[index]=Math.max(this.intensity[index],fadeIn*fadeOut*strength);
    }
    let count=0;
    for(let index=0;index<TILE_COUNT;index++){
      if(!this.intensity[index])continue;
      this.dummy.position.set(cellX(index%RULES.cols),.144,laneZ(Math.floor(index/RULES.cols)));
      this.dummy.updateMatrix();
      this.tiles.setMatrixAt(count,this.dummy.matrix);
      this.alpha.setX(count++,this.intensity[index]);
    }
    this.tiles.count=count;
    this.tiles.instanceMatrix.needsUpdate=true;
    this.alpha.needsUpdate=true;
  }

  captureShatter(event){
    if(!event.frostShattered)return;
    const {world}=this;
    const entry=world.actors.entries.get(event.id);
    const root=new T.Group();
    root.position.set(event.x,entry?.root.position.y??.08,laneZ(event.lane));
    const ice=new T.MeshBasicMaterial({color:0xa5eaff,transparent:true,depthWrite:false,toneMapped:false});
    const fragments=[];
    const count=world.reduced?5:world.quality==='light'?8:13;
    for(let i=0;i<count;i++){
      const angle=i*2.39996;
      const mesh=new T.Mesh(this.shard,ice);
      mesh.scale.set(.07+i%3*.039,.15+i%4*.04,.075);
      root.add(mesh);
      fragments.push({mesh,x:Math.cos(angle)*.23,y:.19+i%6*.14,z:Math.sin(angle)*.23,vx:Math.cos(angle)*(1+i%4*.32),vy:.85+i%4*.28,vz:Math.sin(angle)*.75});
    }
    const sprite=entry?.sprite;
    if(sprite?.material.map&&!world.reduced){
      const source=sprite.geometry.attributes.uv;
      const material=new T.MeshBasicMaterial({map:sprite.material.map,color:0xb8e8ff,transparent:true,alphaTest:.05,depthWrite:false,toneMapped:false,side:T.DoubleSide});
      const width=Math.abs(sprite.scale.x),height=sprite.scale.y;
      for(let row=0;row<2;row++)for(let col=0;col<3;col++){
        const part=new T.Mesh(new T.PlaneGeometry(width/3,height/2),material);
        const uv=part.geometry.attributes.uv;
        for(let i=0;i<4;i++){
          uv.setXY(i,T.MathUtils.lerp(source.getX(0),source.getX(1),(col+uv.getX(i))/3),
            T.MathUtils.lerp(source.getY(2),source.getY(0),(row+uv.getY(i))/2));
        }
        part.quaternion.copy(sprite.quaternion);
        part.scale.x=Math.sign(sprite.scale.x);
        root.add(part);
        const x=((col+.5)/3-.5)*width*part.scale.x;
        fragments.push({mesh:part,x,y:(row+.5)*height/2,z:.1,vx:x*4,vy:1+row*.5,vz:.25+col*.17});
      }
    }
    if(this.shatters.length>=24)this.remove(this.shatters.shift());
    world.scene.add(root);
    this.shatters.push({root,fragments,at:event.at});
  }

  update(battle){
    const {world}=this,time=battle.time;
    this.updateTiles(battle.frostFields,time);
    const active=new Set();
    const exhaling=new Set();
    for(const unit of battle.units??[]){
      const charge=unit.skill;
      if(charge?.kind!=='frost')continue;
      const socket=world.actors.socket(unit.id);
      if(!socket)continue;
      if(charge.phase==='exhale'){
        exhaling.add(unit.id);
        let cloud=this.mist.get(unit.id);
        if(!cloud){
          const count=world.reduced?4:12;
          const group=new T.Group();group.position.copy(socket);
          const puffs=Array.from({length:count},(_,i)=>{const puff=makeGlow(world.glow,i%3?0xa8e8ff:0xe6f9ff);group.add(puff);return puff;});
          world.scene.add(group);cloud={group,puffs};this.mist.set(unit.id,cloud);
        }
        const t=T.MathUtils.clamp((time-charge.exhaleAt)/(charge.finishAt-charge.exhaleAt),0,1);
        cloud.puffs.forEach((puff,i)=>{
          const spread=.22+i*.058,angle=i*2.39996;
          puff.position.set(charge.direction*(.04+t*spread*3.6),t*(.04+Math.sin(angle)*spread),t*Math.cos(angle)*spread*.8);
          puff.scale.setScalar(.20+t*(.55+spread));
          puff.material.opacity=(1-t)*(.47-i*.014);
        });
        continue;
      }
      active.add(unit.id);
      let glow=this.charges.get(unit.id);
      if(!glow){
        glow=makeGlow(world.glow,0xa7eaff);
        const pea=new T.Mesh(this.pea,new T.MeshBasicMaterial({color:0x99eaff,toneMapped:false}));
        glow.add(pea);world.scene.add(glow);glow.userData.pea=pea;this.charges.set(unit.id,glow);
      }
      const amount=T.MathUtils.clamp((time-charge.start)/(charge.releaseAt-charge.start),0,1);
      glow.position.copy(world.actors.mouthSocket(unit.id,'frost',charge.direction,amount)??socket);
      glow.scale.setScalar(.22+amount*.40);
      glow.material.opacity=.13+amount*.31;
      glow.userData.pea.scale.setScalar(.06+amount*.055);
    }
    for(const [id,glow] of this.charges)if(!active.has(id)){
      this.removeCharge(glow);this.charges.delete(id);
    }
    for(const [id,cloud] of this.mist)if(!exhaling.has(id)){this.removeMist(cloud);this.mist.delete(id);}
    this.shatters=this.shatters.filter(shatter=>{
      const age=Math.max(0,time-shatter.at);
      if(age>=SHATTER_LIFE){this.remove(shatter);return false;}
      for(const {mesh,x,y,z,vx,vy,vz} of shatter.fragments){
        mesh.position.set(x+vx*age,Math.max(.03,y+vy*age-3.2*age*age),z+vz*age);
        mesh.material.opacity=1-age/SHATTER_LIFE;
        if(!world.reduced)mesh.rotation.z=age*vx*2;
      }
      return true;
    });
  }

  remove({root}){
    this.world.scene.remove(root);
    const materials=new Set();
    for(const child of root.children){if(child.geometry!==this.shard)child.geometry.dispose();materials.add(child.material);}
    for(const material of materials)material.dispose();
  }

  removeCharge(glow){this.world.scene.remove(glow);glow.material.dispose();glow.userData.pea.material.dispose();}
  removeMist({group,puffs}){this.world.scene.remove(group);for(const puff of puffs)puff.material.dispose();}

  clear(){
    this.tiles.count=0;
    for(const glow of this.charges.values())this.removeCharge(glow);
    this.charges.clear();
    for(const cloud of this.mist.values())this.removeMist(cloud);
    this.mist.clear();
    for(const shatter of this.shatters)this.remove(shatter);
    this.shatters=[];
  }

  dispose(){
    this.clear();
    this.world.scene.remove(this.tiles);
    this.tiles.geometry.dispose();this.tiles.material.dispose();this.tiles.dispose();
    this.texture.dispose();this.shard.dispose();this.pea.dispose();
  }
}

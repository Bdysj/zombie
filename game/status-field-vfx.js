import * as T from './three.js';
import {RULES,cellX,laneZ,seededRandom} from './config.js';

function iceTexture(seed){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d'),rng=seededRandom(seed);
  for(let i=0;i<31;i++){
    const x=rng()*128,y=17+rng()*95,radius=13+rng()*32;
    const fog=ctx.createRadialGradient(x,y,1,x,y,radius);
    fog.addColorStop(0,i%3===0?'#9ee7ff70':'#81c9e948');
    fog.addColorStop(1,'#a9e7ff00');
    ctx.fillStyle=fog;ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
  }
  for(let i=0;i<280;i++){
    const x=rng()*128,y=8+rng()*112,s=1+rng()*4.6;
    const concentration=.57+.37*Math.sin(x*.074+seed+Math.sin(y*.083));
    if(rng()>concentration)continue;
    ctx.globalAlpha=.18+rng()*.58;
    ctx.fillStyle=i%4===0?'#f5ffff':'#a3e9ff';
    ctx.beginPath();ctx.ellipse(x,y,s,s*(.25+rng()*.43),rng()*6.28,0,Math.PI*2);ctx.fill();
  }
  ctx.globalAlpha=1;
  ctx.globalCompositeOperation='destination-in';
  const edge=ctx.createLinearGradient(0,0,128,0);
  for(const [offset,opacity] of [[0,0],[.085,.7],[.19,1],[.83,1],[.93,.72],[1,0]]){
    edge.addColorStop(offset,`rgba(255,255,255,${opacity})`);
  }
  ctx.fillStyle=edge;ctx.fillRect(0,0,128,128);
  ctx.save();
  ctx.translate(64,64);ctx.scale(1,.84);
  const fade=ctx.createRadialGradient(0,0,22,0,0,75);
  for(const [stop,opacity] of [[0,1],[.51,.90],[.78,.32],[1,0]])fade.addColorStop(stop,`rgba(255,255,255,${opacity})`);
  ctx.fillStyle=fade;ctx.fillRect(-64,-77,128,154);
  ctx.restore();
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

export class StatusFieldVFX{
  constructor(world){
    this.world=world;
    this.cells=new Map();
    this.textures=Array.from({length:7},(_,i)=>iceTexture(486+i*97));
    this.geometry=new T.PlaneGeometry(RULES.cell*1.15,RULES.laneGap*.93).rotateX(-Math.PI/2);
  }

  update(battle){
    const visible=new Map();
    for(const field of battle.statusFields??[]){
      if(field.kind!=='slow'||field.until<=battle.time)continue;
      const key=field.lane*RULES.cols+field.col;
      if(!visible.has(key)||visible.get(key).until<field.until)visible.set(key,field);
    }
    for(const [key,field] of visible){
      let tile=this.cells.get(key);
      if(!tile){
        const index=(field.lane*13+field.col*11)%this.textures.length;
        const material=new T.MeshBasicMaterial({map:this.textures[index],transparent:true,depthWrite:false,toneMapped:false});
        tile=new T.Mesh(this.geometry,material);
        tile.position.set(cellX(field.col),.101,laneZ(field.lane));
        tile.renderOrder=0;
        this.cells.set(key,tile);this.world.scene.add(tile);
      }
      const age=battle.time-(field.started??battle.time-1);
      tile.material.opacity=.90*T.MathUtils.smoothstep(age,0,.55)*
        T.MathUtils.smoothstep(field.until-battle.time,0,1.4);
    }
    for(const key of this.cells.keys())if(!visible.has(key))this.remove(key);
  }

  remove(key){
    const tile=this.cells.get(key);
    tile.material.dispose();
    this.world.scene.remove(tile);
    this.cells.delete(key);
  }

  clear(){for(const key of this.cells.keys())this.remove(key);}

  dispose(){this.clear();this.geometry.dispose();for(const texture of this.textures)texture.dispose();}
}

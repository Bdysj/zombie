import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {paperPosition} from './newspaper-zombie-skill.js';

const WIDTH=RULES.cols*RULES.cell;
const DEPTH=RULES.lanes*RULES.laneGap;
const CENTER=cellX((RULES.cols-1)/2);
const clamp=t=>Math.max(0,Math.min(1,t));

function newspaperTexture(){
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=384;
  const ctx=canvas.getContext('2d');
  const page=ctx.createLinearGradient(0,0,512,0);
  page.addColorStop(0,'#cbb889');
  page.addColorStop(.48,'#ede3bf');
  page.addColorStop(.51,'#a99c78');
  page.addColorStop(.57,'#e8dbb5');
  page.addColorStop(1,'#c8ba93');
  ctx.fillStyle=page;
  ctx.fillRect(0,0,512,384);
  ctx.fillStyle='#3e3528';
  ctx.textAlign='center';
  ctx.font='bold 45px Georgia, serif';
  ctx.fillText('GARDEN DAILY',256,68);
  ctx.fillRect(24,84,464,4);
  ctx.fillRect(24,96,464,1);
  for(let column=0;column<4;column++){
    const x=28+column*116;
    ctx.fillStyle='#665741';
    ctx.fillRect(x,121,91,6);
    for(let row=0;row<17;row++){
      const length=76+((row*13+column*23)%25);
      ctx.fillStyle=row%4===0?'#776b54':'#8e7f64';
      ctx.fillRect(x,143+row*12,length,row%3===0?3:2);
    }
  }
  ctx.strokeStyle='#847758';
  ctx.strokeRect(10,10,492,364);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

export class NewspaperVFX{
  constructor(world){
    this.world=world;
    this.sheets=new Map();
    this.geometry=new T.PlaneGeometry(1,1,4,1);
    const positions=this.geometry.attributes.position;
    for(let i=0;i<positions.count;i++)positions.setZ(i,(.5-Math.abs(positions.getX(i)))*.16);
  }

  sheet(key){
    let mesh=this.sheets.get(key);
    if(!mesh){
      this.texture??=newspaperTexture();
      mesh=new T.Mesh(this.geometry,new T.MeshBasicMaterial({
        map:this.texture,side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false
      }));
      this.sheets.set(key,mesh);
      this.world.scene.add(mesh);
    }
    return mesh;
  }

  update(battle,reduced){
    const live=new Set();
    const show=key=>{live.add(key);return this.sheet(key);};
    for(const sheet of battle.newsSheets??[]){
      if(battle.time<sheet.start)continue;
      const paper=show('fall-'+sheet.id);
      const {x,lane,y,t}=paperPosition(sheet,battle.time);
      paper.position.set(x,y,laneZ(lane));
      paper.quaternion.copy(this.world.camera.quaternion);
      paper.rotateZ(reduced?.12:Math.sin(sheet.phase+t*10)*.45);
      if(!reduced)paper.rotateY(Math.sin(sheet.phase+t*13)*.73);
      paper.scale.set(.72,.52,1);
    }
    for(const unit of battle.units??[]){
      const actor=this.world.actors.entries.get(unit.id);
      if(!actor?.root.visible||unit.hp<=0)continue;
      if(unit.newsHat?.until>battle.time){
        const paper=show('hat-'+unit.id);
        paper.position.copy(actor.root.position);
        paper.position.y+=actor.height*.82;
        paper.quaternion.copy(this.world.camera.quaternion);
        paper.rotateZ(.11*Math.sin(unit.id));
        paper.material.depthTest=false;
        paper.renderOrder=9;
        const size=Math.max(.57,Math.min(1.09,actor.height*.61));
        paper.scale.set(size,size*.66,1);
      }
      if(!unit.newsTear||reduced)continue;
      const age=clamp((battle.time-unit.newsTear.start)/(unit.newsTear.end-unit.newsTear.start));
      if(age<.27)continue;
      const t=(age-.27)/.73;
      for(let i=0;i<12;i++){
        const paper=show('tear-'+unit.id+'-'+i);
        const angle=i/12*Math.PI*2;
        const travel=t*(.62+(i%4)*.24);
        paper.position.set(unit.x+unit.direction*.3+Math.cos(angle)*travel,
          .73+Math.sin(Math.PI*t)*(.25+(i%5)*.10)-t*.55,laneZ(unit.lane)+Math.sin(angle)*travel*.65);
        paper.quaternion.copy(this.world.camera.quaternion);
        paper.rotateZ(angle+t*4);
        paper.scale.set(.11+(i%3)*.032,.08+(i%4)*.020,1);
        paper.renderOrder=8;
        paper.material.opacity=Math.pow(1-t,.55);
      }
    }
    const scene=battle.newsBlackout;
    if(scene&&battle.time<scene.revealAt){
      const paper=show('giant');
      const t=clamp((battle.time-scene.start)/(scene.landAt-scene.start));
      const tilt=reduced?0:(1-t)*.51;
      paper.position.set(CENTER,.17+7.5*(1-t*t),0);
      paper.rotation.set(-Math.PI/2+tilt,0,tilt*.48);
      paper.scale.set(WIDTH,DEPTH,.45);
      paper.renderOrder=24;
    }
    for(const [key,mesh] of this.sheets)if(!live.has(key)){
      this.world.scene.remove(mesh);
      mesh.material.dispose();
      this.sheets.delete(key);
    }
  }

  clear(){
    for(const mesh of this.sheets.values()){
      this.world.scene.remove(mesh);
      mesh.material.dispose();
    }
    this.sheets.clear();
  }

  dispose(){this.clear();this.geometry.dispose();this.texture?.dispose();}
}

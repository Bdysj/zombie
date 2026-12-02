import * as T from './three.js';
import {laneZ,seededRandom} from './config.js';

const clamp=t=>T.MathUtils.clamp(t,0,1);
const smooth=t=>T.MathUtils.smoothstep(t,0,1);
const RESTORE_TIME=1.05;
const FLASH_TAIL=.82;
const SHATTER_TIME=1.55;
const soil=[0x151011,0x1e1515,0x30211d,0x452e23,0x6d482f,0x3c2920];
const rock=[0x32231e,0x513627,0x76523a,0x53443b,0xa16842,0x272021];

function craterSlope(origin,width,depth){
  const cx=origin.x*.38,cz=laneZ(origin.lane)*.38;
  return (x,z)=>{
    const dx=x-cx,dz=z-cz;
    const u=dx/(width/2-Math.sign(dx)*cx),v=dz/(depth/2-Math.sign(dz)*cz);
    const r=(u**6+v**6)**(1/6);
    const grain=Math.sin(x*2.8+z*1.2)*Math.cos(z*2.1-x*.5);
    const wall=smooth((r-.28+grain*.065)/.72);
    return -1.93+wall**1.45*2.06+grain*.12;
  };
}

function craterGeometry(width,depth,heightAt,rng){
  const cols=24,rows=21;
  const vertices=Array.from({length:rows+1},(_,row)=>Array.from({length:cols+1},(_,col)=>{
    const x=(col+(col>0&&col<cols?(rng()-.5)*.72:0))/cols*width-width/2;
    const z=(row+(row>0&&row<rows?(rng()-.5)*.72:0))/rows*depth-depth/2;
    return new T.Vector3(x,heightAt(x,z)+(rng()-.5)*.105,z);
  }));
  const positions=[],colors=[],tint=new T.Color();
  const triangle=(a,b,c)=>{
    const side=new T.Vector3().subVectors(b,a).cross(new T.Vector3().subVectors(c,a)).normalize();
    const height=(a.y+b.y+c.y)/3;
    const band=clamp((height+1.88)/2.10)*(soil.length-1);
    const color=soil[Math.floor(band)];
    tint.setHex(color).multiplyScalar((.85+rng()*.36)*(.95+side.x*.27-side.z*.34));
    for(const vertex of [a,b,c]){positions.push(vertex.x,vertex.y,vertex.z);colors.push(tint.r,tint.g,tint.b);}
  };
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
    const a=vertices[row][col],b=vertices[row][col+1],c=vertices[row+1][col],d=vertices[row+1][col+1];
    if(rng()<.5){triangle(a,c,b);triangle(b,c,d);}
    else{triangle(a,c,d);triangle(a,d,b);}
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return geometry;
}

function rockGeometry(){
  const geometry=new T.IcosahedronGeometry(1,0);
  const rng=seededRandom(37),colors=[];
  for(let i=0;i<geometry.attributes.position.count;i+=3){
    const shade=.48+rng()*.72;
    for(let j=0;j<3;j++)colors.push(shade,shade,shade);
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return geometry;
}

function planRubble(crater,width,depth,heightAt,count,rng){
  const z=laneZ(crater.lane);
  return Array.from({length:count},(_,i)=>{
    let x=(rng()-.5)*width,targetZ=(rng()-.5)*depth;
    if(i%3===0){
      if(i%2)x=Math.sign(x)*width*(.41+rng()*.08);
      else targetZ=Math.sign(targetZ)*depth*(.40+rng()*.09);
    }
    const radius=Math.max(Math.abs(x)/width,Math.abs(targetZ)/depth)*2;
    const size=.027+rng()**2.9*(radius>.75?.36:.24);
    const distance=Math.hypot(x-crater.x,targetZ-z);
    return {x,z:targetZ,height:heightAt(x,targetZ)+size*.38,size,delay:distance*.028+rng()*.24,
      angle:Math.atan2(targetZ-z,x-crater.x),spin:.4+rng()*3.8,lift:.34+rng()*1.47,
      color:rock[i%rock.length],recover:rng()*.40};
  });
}

function spriteShards(sprite,rng){
  const source=sprite.geometry.attributes.uv;
  const columns=3,rows=2;
  const grid=Array.from({length:rows+1},(_,row)=>Array.from({length:columns+1},(_,col)=>[
    (col+(col>0&&col<columns?(rng()-.5)*.56:0))/columns,
    (row+(row>0&&row<rows?(rng()-.5)*.38:0))/rows,
  ]));
  const shards=[];
  for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
    const a=grid[row][col],b=grid[row][col+1],c=grid[row+1][col],d=grid[row+1][col+1];
    const x=(a[0]+b[0]+c[0]+d[0])/4,y=(a[1]+b[1]+c[1]+d[1])/4;
    const positions=[],uvs=[];
    for(const [u,v] of [a,b,c,b,d,c]){
      positions.push((u-x)*sprite.scale.x,(v-y)*sprite.scale.y,0);
      uvs.push(T.MathUtils.lerp(source.getX(0),source.getX(1),u),T.MathUtils.lerp(source.getY(2),source.getY(0),v));
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
    const offset=new T.Vector3((x-.5)*sprite.scale.x,y*sprite.scale.y,0).applyQuaternion(sprite.quaternion).add(sprite.position);
    shards.push({geometry,offset});
  }
  return shards;
}

export class DoomBlastVFX{
  constructor(world){
    this.world=world;
    this.flash=document.createElement('div');
    this.flash.className='doom-screen-flash';
    this.ash=document.createElement('canvas');
    this.ash.className='doom-screen-ash';
    this.ash.hidden=true;
    for(const overlay of [this.ash,this.flash])overlay.setAttribute('aria-hidden','true');
    document.body.append(this.ash,this.flash);
    this.ctx=this.ash.getContext('2d');
    this.projected=new T.Vector3();
    this.dummy=new T.Object3D();
    this.tint=new T.Color();
    this.shatters=[];
    this.time=this.frameTime=0;
  }

  captureShatter(event,charred=false){
    const {world}=this;
    for(const victim of event.victims){
      const actor=world.actors.entries.get(victim.id),sprite=actor?.sprite;
      if(!sprite?.material.map)continue;
      const rng=seededRandom(victim.id*97+event.id);
      const root=new T.Group();
      root.position.set(victim.x,actor.root.position.y,laneZ(victim.lane));
      if(actor.mount!==actor.root)root.position.add(actor.mount.position);
      const cloth=new T.MeshBasicMaterial({map:sprite.material.map,color:charred?0x493037:sprite.material.color,transparent:true,
        alphaTest:.026,depthWrite:false,toneMapped:false,side:T.DoubleSide});
      const dx=victim.x-event.x,dz=laneZ(victim.lane)-laneZ(event.lane);
      const angle=Math.abs(dx)+Math.abs(dz)>.1?Math.atan2(dz,dx):rng()*Math.PI*2;
      const parts=spriteShards(sprite,rng).map(({geometry,offset})=>{
        const mesh=new T.Mesh(geometry,cloth);
        const direction=angle+(rng()-.5)*2.5,speed=.65+rng()*1.55;
        mesh.quaternion.copy(sprite.quaternion);root.add(mesh);
        return {mesh,offset,vx:Math.cos(direction)*speed+offset.x*.75,vz:Math.sin(direction)*speed,
          vy:.55+rng()*1.16+offset.y*.38,spin:(rng()-.5)*7};
      });
      world.scene.add(root);
      this.shatters.push({root,parts,cloth,start:event.at,delay:.12+rng()*.15});
    }
  }

  releaseShatter(shatter){
    this.world.scene.remove(shatter.root);
    for(const {mesh} of shatter.parts)mesh.geometry.dispose();
    shatter.cloth.dispose();
  }

  displayShatters(time){
    if(!this.shatters.length)return;
    this.shatters=this.shatters.filter(shatter=>{
      const t=Math.max(0,time-shatter.start-shatter.delay);
      if(t>=SHATTER_TIME){this.releaseShatter(shatter);return false;}
      shatter.cloth.opacity=1-smooth((t-.47)/(SHATTER_TIME-.47));
      const motion=this.world.reduced?.45:1;
      for(const {mesh,offset,vx,vz,vy,spin} of shatter.parts){
        mesh.position.set(offset.x+t*vx*motion,Math.max(-.84,offset.y+t*(vy-2.15*t)*motion),offset.z+t*vz*motion);
        mesh.quaternion.copy(this.world.camera.quaternion);
        mesh.rotateZ(t*spin*motion);
        mesh.scale.setScalar(1-.28*smooth(t/SHATTER_TIME));
      }
      return true;
    });
  }

  openCrater(crater){
    this.closeCrater();
    const {world}=this,rng=seededRandom(crater.id*119+247);
    const {width,depth}=world.fieldSurface.geometry.parameters;
    const heightAt=craterSlope(crater,width,depth);
    const mesh=new T.Mesh(craterGeometry(width,depth,heightAt,rng),new T.MeshBasicMaterial({
      vertexColors:true,side:T.DoubleSide,toneMapped:false,fog:false,
    }));
    mesh.renderOrder=1;
    const pieces=planRubble(crater,width,depth,heightAt,world.reduced?88:world.quality==='light'?145:290,rng);
    const rocks=new T.InstancedMesh(rockGeometry(),new T.MeshBasicMaterial({
      vertexColors:true,toneMapped:false,fog:false,
    }),pieces.length);
    rocks.instanceMatrix.setUsage(T.DynamicDrawUsage);
    rocks.frustumCulled=false;
    for(let i=0;i<pieces.length;i++)rocks.setColorAt(i,this.tint.setHex(pieces[i].color));
    const ash=Array.from({length:world.reduced?40:world.quality==='light'?92:184},(_,i)=>{
      const near=i%9===0;
      return {x:rng(),y:rng(),size:near?3+rng()*7:1+rng()*2.2,drift:.018+rng()*.085,
        rise:.018+rng()*(near?.12:.064),angle:rng()*Math.PI*2,spin:(rng()-.5)*2.5,
        delay:rng()*1.8,opacity:near?.24+rng()*.26:.25+rng()*.42,
        ember:i%13===0,color:i%3?'#bcb0a3':'#3c3435'};
    });
    world.scene.add(mesh,rocks);
    this.crater={...crater,mesh,rocks,pieces,ash};
  }

  displayCrater(time){
    const crater=this.crater;
    if(!crater)return;
    const age=Math.max(0,time-crater.start),restore=clamp((time-crater.until)/RESTORE_TIME);
    if(restore===1){this.closeCrater();return;}
    const {world,dummy}=this;
    const {mesh,rocks,pieces}=crater;
    const collapse=smooth(age/.78),rebuild=smooth(restore);
    const visible=1-rebuild;
    world.ground.position.y=-2.4;
    world.foundation.visible=restore>0;
    world.turf.visible=restore>0;
    world.foundation.position.y=-.38*visible;
    world.turf.position.y=-.38*visible;
    mesh.scale.y=(.12+.88*collapse)*visible;
    mesh.position.y=.06*(1-collapse)+.13*rebuild;
    mesh.material.opacity=visible;
    mesh.material.transparent=restore>0;
    mesh.material.depthWrite=restore===0;
    if(!crater.rubbleSettled||restore>0){
      const motion=world.reduced?.35:1;
      let settled=true;
      for(let i=0;i<pieces.length;i++){
        const p=pieces[i],t=Math.max(0,age-p.delay);
        const flight=clamp(t/.86),jump=Math.sin(flight*Math.PI)*p.lift*motion;
        const travel=Math.sin(flight*Math.PI/2)*(.16+p.lift*.21)*motion;
        const settle=smooth(t/.89);
        const pull=smooth((restore-p.recover)/(1-p.recover));
        const height=T.MathUtils.lerp(.065,p.height,settle)+jump;
        dummy.position.set(p.x-Math.cos(p.angle)*(.32-travel),height*visible+.38*pull,p.z-Math.sin(p.angle)*(.32-travel));
        dummy.rotation.set(p.angle+flight*p.spin,p.spin+flight*1.7,p.angle*.5+flight*p.spin);
        const size=p.size*(.25+.75*smooth(t/.12))*(1-pull);
        dummy.scale.set(size*(.83+p.lift*.34),size*(.57+p.spin*.18),size*(.66+p.delay));
        dummy.updateMatrix();rocks.setMatrixAt(i,dummy.matrix);
        settled&&=settle===1;
      }
      rocks.instanceMatrix.needsUpdate=true;
      crater.rubbleSettled=settled;
    }
    this.displayAsh(crater,age,restore);
  }

  displayAsh(crater,age,restore){
    if(!this.ctx)return;
    const width=innerWidth,height=innerHeight,dpr=Math.min(devicePixelRatio||1,this.world.quality==='full'?1.5:1);
    const w=Math.round(width*dpr),h=Math.round(height*dpr);
    if(this.ash.width!==w||this.ash.height!==h){this.ash.width=w;this.ash.height=h;}
    this.ash.hidden=false;
    const ctx=this.ctx;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,width,height);
    const cameraDrift=this.world.reduced?.25:1;
    const ashFade=1-smooth(restore);
    for(const p of crater.ash){
      const t=age-p.delay*.65;
      if(t<0)continue;
      const x=(p.x+t*p.drift*cameraDrift+Math.sin(t*1.8+p.angle)*.018+1)%1*width;
      const y=(p.y-t*p.rise*cameraDrift+1)%1*height;
      const spin=p.angle+t*p.spin*cameraDrift;
      const s=p.size,dx=s*Math.cos(spin),dy=s*Math.sin(spin);
      ctx.globalAlpha=p.opacity*ashFade*smooth(t/.38);
      ctx.fillStyle=p.ember&&t<1.6?'#ffc78c':p.color;
      ctx.beginPath();ctx.moveTo(x+dx,y+dy);ctx.lineTo(x-dy*.42,y+dx*.42);
      ctx.lineTo(x-dx*.76,y-dy*.76);ctx.lineTo(x+dy*.31,y-dx*.31);ctx.fill();
    }
  }

  displayFlash(nuke,time){
    if(!nuke||time-nuke.wipeAt>=FLASH_TAIL){this.flash.style.opacity='0';return;}
    const {world,projected}=this;
    if(!this.flashOrigin||this.flashOrigin.id!==nuke.id){
      const source=world.actors.entries.get(nuke.id)?.sprite;
      const lift=source?source.parent.position.y+source.position.y+source.scale.y*.61:.72;
      this.flashOrigin={id:nuke.id,lift};
    }
    projected.set(nuke.x,this.flashOrigin.lift,laneZ(nuke.lane));
    world.scene.localToWorld(projected);
    world.camera.updateMatrixWorld();
    projected.project(world.camera);
    const bounds=world.renderer.domElement.getBoundingClientRect();
    const x=bounds.left+(projected.x+1)*bounds.width*.5;
    const y=bounds.top+(1-projected.y)*bounds.height*.5;
    const fullRadius=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y))*1.4;
    const growth=clamp((time-nuke.start)/(nuke.wipeAt-nuke.start));
    const radius=18+fullRadius*growth**1.3;
    const reveal=smooth((time-nuke.wipeAt-.03)/(FLASH_TAIL-.03));
    const opacity=(1-reveal)**1.75*(world.reduced?.30:.995);
    this.flash.style.setProperty('--doom-x',x+'px');
    this.flash.style.setProperty('--doom-y',y+'px');
    this.flash.style.setProperty('--doom-radius',radius+'px');
    this.flash.style.opacity=String(opacity);
  }

  update(battle){
    const {visualTime}=this.world;
    const time=battle.phase==='finished'?Math.max(battle.time,this.time+visualTime-this.frameTime):battle.time;
    this.time=time;this.frameTime=visualTime;
    const crater=battle.doomCraters.find(item=>item.full);
    if(crater&&crater.id!==this.crater?.id&&time<crater.until+RESTORE_TIME)this.openCrater(crater);
    this.displayCrater(time);
    this.displayShatters(time);
    this.displayFlash(battle.doomNuke,time);
  }

  closeCrater(){
    if(!this.crater)return;
    const {mesh,rocks}=this.crater,{world}=this;
    world.scene.remove(mesh,rocks);
    for(const node of [mesh,rocks]){node.geometry.dispose();node.material.dispose();}
    rocks.dispose();
    world.ground.position.y=-1.1;
    for(const surface of [world.foundation,world.turf]){surface.visible=true;surface.position.y=0;}
    this.crater=null;
    this.ash.hidden=true;
  }

  clear(){
    this.closeCrater();
    for(const shatter of this.shatters)this.releaseShatter(shatter);
    this.shatters=[];
    this.flash.style.opacity='0';
    this.flashOrigin=null;
    this.time=0;this.frameTime=this.world.visualTime;
  }

  dispose(){this.clear();this.flash.remove();this.ash.remove();}
}

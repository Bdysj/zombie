import * as T from './three.js';
import {PLANTS,POTATO_MINE,RULES,cellX,laneZ,seededRandom} from './config.js';
import {columnAt} from './board-occupancy.js';
import {CHAIN_QUAKE_RADIUS} from './potato-skill.js';

const clamp=t=>T.MathUtils.clamp(t,0,1);
const CAPACITY=RULES.cols*RULES.lanes*4;
const gold=new T.Color(0xffbd59),orange=new T.Color(0xe56e25),dirt=new T.Color(0x70503a);
const ringGeometry=()=>new T.RingGeometry(.82,1,24).rotateX(-Math.PI/2);

function flameGeometry(){
  const flame=new T.Shape();
  flame.moveTo(-.91,0);
  flame.quadraticCurveTo(-1.12,.24,-.54,.46);
  flame.quadraticCurveTo(-.39,.58,-.46,.68);
  flame.quadraticCurveTo(-.02,.61,.22,1.13);
  flame.quadraticCurveTo(.42,.89,.34,.68);
  flame.quadraticCurveTo(.27,.52,.69,.43);
  flame.quadraticCurveTo(1,.25,.77,0);
  flame.quadraticCurveTo(0,-.08,-.91,0);
  return new T.ShapeGeometry(flame,6);
}

export class PotatoVFX{
  constructor(world){
    this.world=world;
    this.dummy=new T.Object3D();
    this.layers=[];
    this.blasts=[];
    this.dustWaves=[];
    this.time=0;
    this.fuses=this.layer(ringGeometry(),0xffa441,.73);
    this.flash=this.layer(new T.CircleGeometry(1,18).rotateX(-Math.PI/2),0xffbb71,.39,true);
    this.flames=this.layer(flameGeometry(),0xffab54,.44,true,CAPACITY*3);
    this.embers=this.layer(new T.DodecahedronGeometry(1,0),0xffffff,1,false,CAPACITY*8);
    this.shell=this.layer(new T.IcosahedronGeometry(1,0),0xf4ad63,.71,true,CAPACITY*22);
    this.dust=this.layer(new T.PlaneGeometry(1,1),0xa68665,.26,false,CAPACITY*4);
    this.dust.material.map=world.glow;
  }

  layer(geometry,color,opacity,additive=false,capacity=CAPACITY){
    const material=new T.MeshBasicMaterial({color,opacity,transparent:opacity<1,side:T.DoubleSide,forceSinglePass:true,
      depthWrite:opacity===1,toneMapped:false,blending:additive?T.AdditiveBlending:T.NormalBlending});
    const mesh=new T.InstancedMesh(geometry,material,capacity);
    mesh.count=0;mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.world.scene.add(mesh);this.layers.push(mesh);
    return mesh;
  }

  add(mesh,x,y,z,scale){
    if(mesh.count===mesh.instanceMatrix.count)return;
    this.dummy.position.set(x,y,z);
    this.dummy.scale.set(...scale);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count++,this.dummy.matrix);
  }

  beginQuake(event,local=false){
    if(local&&this.quake&&!this.quake.local)return;
    if(this.quake)this.endQuake();
    const rng=seededRandom(event.id*313);
    const z0=laneZ(event.lane),x0=event.x,segments=[];
    const xmin=cellX(0)-.6,xmax=cellX(RULES.cols-1)+.6,zmax=RULES.lanes*RULES.laneGap/2;
    const crack=(x,z,nx,nz,width,warm)=>{
      const length=Math.hypot(nx-x,nz-z),dx=(nz-z)*width/length,dz=(x-nx)*width/length;
      segments.push({distance:Math.hypot(nx-x0,nz-z0),
        ground:[x-dx,.255,z-dz,x+dx,.255,z+dz,nx+dx*.56,.255,nz+dz*.56,
          x-dx,.255,z-dz,nx+dx*.56,.255,nz+dz*.56,nx-dx*.56,.255,nz-dz*.56],
        glow:warm?[x,.262,z,nx,.262,nz]:[x,.262,z,x,.262,z]});
    };
    const endpoints=local?Array.from({length:10},(_,i)=>{
      const angle=i*Math.PI/5+rng()*.28,radius=CHAIN_QUAKE_RADIUS*(.76+rng()*.24);
      return [T.MathUtils.clamp(x0+Math.cos(angle)*radius,xmin,xmax),T.MathUtils.clamp(z0+Math.sin(angle)*radius,-zmax,zmax)];
    }):Array.from({length:5},(_,i)=>{
      const x=T.MathUtils.lerp(xmin,xmax,i/4),z=T.MathUtils.lerp(-zmax,zmax,i/4);
      return [[x,-zmax],[x,zmax],[xmin,z],[xmax,z]];
    }).flat();
    for(const [endX,endZ] of endpoints){
      let x=x0,z=z0;
      const angle=Math.atan2(endZ-z,endX-x),steps=Math.ceil(Math.hypot(endX-x,endZ-z)/.48);
      for(let i=1;i<=steps;i++){
        const t=i/steps,bend=(rng()-.5)*.74*Math.sin(Math.PI*t);
        const nx=T.MathUtils.lerp(x0,endX,t)-Math.sin(angle)*bend;
        const nz=T.MathUtils.lerp(z0,endZ,t)+Math.cos(angle)*bend;
        if(Math.hypot(nx-x,nz-z)<.025)continue;
        crack(x,z,nx,nz,.025+rng()*(local?.04:.074),i%2===0);
        if(i%3===1){
          const fork=angle+(rng()<.5?-1:1)*.94;
          crack(nx,nz,nx+Math.cos(fork)*.51,nz+Math.sin(fork)*.51,.032,false);
        }
        x=nx;z=nz;
      }
    }
    segments.sort((a,b)=>a.distance-b.distance);
    const lines=(positions,color)=>{
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      return new T.LineSegments(geo,new T.LineBasicMaterial({color,transparent:true,depthWrite:false,toneMapped:false}));
    };
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(segments.flatMap(item=>item.ground),3));
    const scars=new T.Mesh(geometry,new T.MeshBasicMaterial({color:0x291508,side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false,forceSinglePass:true}));
    const heat=lines(segments.flatMap(item=>item.glow),0xf0a85a);
    scars.geometry.setDrawRange(0,0);heat.geometry.setDrawRange(0,0);
    scars.renderOrder=2;heat.renderOrder=3;
    this.world.scene.add(scars,heat);
    const speed=local?8.6:10.3,life=(segments.at(-1)?.distance??0)/speed+(local?.75:1.22);
    this.quake={at:event.at,x:x0,z:z0,scars,heat,local,speed,life,segments,base:this.world.tiles.map(tile=>({
      y:tile.position.y,x:tile.rotation.x,z:tile.rotation.z,
    }))};
  }

  event(event){
    if(event.type==='potatoBlast')this.blasts.push({...event,power:1});
    else if(event.type==='potatoChain'){
      this.beginQuake(event,true);
      this.blasts.push(...event.cells.map(cell=>{
        const rng=seededRandom((cell.id+event.id)*1359);
        return {...cell,at:event.at,power:.57+rng()*.67,turn:rng()*Math.PI*2,spread:.57+rng()*.79};
      }));
      this.dustWaves.push({at:event.at,x:event.x,z:laneZ(event.lane),cells:event.cells});
    }else if(event.type==='potatoQuake'){
      this.beginQuake(event);
      this.blasts.push({...event,power:2.65});
    }else return;
    if(!this.world.reduced)this.world.effects.shake=Math.max(this.world.effects.shake,event.type==='potatoBlast'?.075:event.type==='potatoChain'?.18:.32);
  }

  updateQuake(time,units){
    if(!this.quake)return;
    const {at,x,z,scars,heat,base,segments,local,speed,life}=this.quake;
    const age=time-at,remaining=1-clamp(age/life);
    if(!remaining){this.endQuake();return;}
    const maxDistance=age*speed;
    let revealed=0;while(revealed<segments.length&&segments[revealed].distance<=maxDistance)revealed++;
    scars.geometry.setDrawRange(0,revealed*6);heat.geometry.setDrawRange(0,revealed*2);
    const groundScale=this.world.reduced?0:local?.41:1;
    this.world.tiles.forEach((tile,i)=>{
      const distance=Math.hypot(tile.position.x-x,tile.position.z-z),since=age-distance/speed;
      const lift=(local&&distance>CHAIN_QUAKE_RADIUS||since<0)?0:
        groundScale*T.MathUtils.smoothstep(since,0,.13)*(1-T.MathUtils.smoothstep(since,.17,local?.75:1.19));
      const shaking=Math.sin(since*30+i*.49)*(1-clamp(since/.58));
      tile.position.y=base[i].y+(.245+shaking*.105)*lift;
      tile.rotation.x=base[i].x+(.056+shaking*.11)*lift;
      tile.rotation.z=base[i].z+Math.cos(since*23+i*.84)*.15*lift;
    });
    for(const unit of units){
      const actor=this.world.actors.entries.get(unit.id),i=Math.round(unit.lane)*RULES.cols+columnAt(unit.x);
      if(actor&&base[i])actor.root.position.y+=this.world.tiles[i].position.y-base[i].y;
    }
    if(!local&&age<.95){
      this.dummy.rotation.set(0,0,0);
      const radius=.10+age*9.6;
      for(let i=0;i<96;i++){
        const angle=i*Math.PI/48,drift=radius*(.92+.09*Math.sin(i*12.53));
        const size=(.024+i%4*.01)*(1-age*.74);
        this.add(this.shell,x+Math.cos(angle)*drift,.205+Math.abs(Math.sin(i*3.17))*.44*(1-age),
          z+Math.sin(angle)*drift,[size,size,size]);
      }
    }
    scars.material.opacity=(1-T.MathUtils.smoothstep(age,life-.64,life))*.94;
    heat.material.opacity=remaining**1.55*(.64+.36*Math.cos(age*21));
    this.world.effects.shake=Math.max(this.world.effects.shake,groundScale*remaining**2*.29);
  }

  endQuake(){
    const {scars,heat,base}=this.quake;
    for(const line of [scars,heat]){
      this.world.scene.remove(line);line.geometry.dispose();line.material.dispose();
    }
    this.world.tiles.forEach((tile,i)=>{
      tile.position.y=base[i].y;tile.rotation.x=base[i].x;tile.rotation.z=base[i].z;
    });
    this.quake=null;
  }

  drawClones(clones,time){
    const actor=this.world.actors,key=PLANTS[POTATO_MINE].clip;
    if(!this.clones&&clones.length&&actor.meta[key]){
      const base=actor.plane(key,.67);actor.frame(base,key,0,true);
      this.aspect=base.scale.x;
      this.clones=this.layer(base.geometry,0xffffff,.94);
      this.clones.material.map=base.material.map;this.clones.material.alphaTest=.045;
      base.material.dispose();
    }
    for(const clone of clones){
      const t=clamp((time-clone.start)/(clone.landAt-clone.start)),height=Math.sin(t*Math.PI)*1.86;
      const x=T.MathUtils.lerp(clone.fromX,cellX(clone.col),t);
      const lane=T.MathUtils.lerp(clone.fromLane,clone.lane,t),z=laneZ(lane);
      if(this.clones){
        this.dummy.quaternion.copy(this.world.camera.quaternion);
        if(!this.world.reduced)this.dummy.rotateZ(Math.sin(t*Math.PI)*((clone.id%7)-3)*.23);
        this.add(this.clones,x,.09+height,z,[clone.direction*this.aspect,.67,1]);
      }
      if(clone.chargeAt!==null&&time>=clone.chargeAt)this.fuse(x,z,clone.chargeAt,clone.detonateAt,time);
    }
  }

  fuse(x,z,start,until,time){
    const t=clamp((time-start)/(until-start));
    const phase=.36+t*.37+(this.world.reduced?0:Math.sin(time*(8+t*4))*.04);
    this.dummy.rotation.set(0,0,0);
    this.add(this.fuses,x,.156,z,[phase,1,phase]);
  }

  drawBlasts(time){
    const count=this.world.reduced?0:this.world.quality==='light'?4:8;
    const shellCount=this.world.reduced?8:this.world.quality==='light'?13:22;
    this.blasts=this.blasts.filter(blast=>{
      const age=Math.max(0,time-blast.at),t=age/.77;
      if(t>=1)return false;
      const {power,x}=blast,z=laneZ(blast.lane),turn=blast.turn??blast.id*.137,spread=blast.spread??1;
      this.dummy.rotation.set(0,0,0);
      const radius=(.26+1.38*t)*power;
      for(let i=0;i<shellCount;i++){
        const angle=i*2.39996+turn+.32*t,up=.055+.92*(i+.5)/shellCount,run=Math.sqrt(1-up*up)*radius;
        const size=(.023+(i+blast.id)%5*.009)*power*(1-t*.77);
        this.add(this.shell,x+Math.cos(angle)*run,.14+up*radius*.82,z+Math.sin(angle)*run,[size,size,size]);
      }
      if(t<.4){
        const hot=(.52+.40*t)*power*(1-t*1.6);
        this.add(this.flash,x,.188,z,[hot,1,hot]);
      }
      if(t<.52){
        const flare=1-t/.52,stretch=(.7+Math.sin(t/.52*Math.PI)*1.32)*flare*power;
        for(let i=0;i<3;i++){
          const angle=blast.id*.81+i*2.39996,sway=(blast.id+i)%7/7;
          this.dummy.rotation.set(0,angle,.22*(sway-.5));
          this.add(this.flames,x+Math.cos(angle)*.13*power,.17,z+Math.sin(angle)*.12*power,
            [.31*flare*power,stretch*(.76+sway*.36),1]);
        }
      }
      for(let i=0;i<count;i++){
        const angle=i*2.39996+turn,speed=(.84+i%4*.31)*spread;
        const size=(.046+.014*((i+blast.id*3)%7))*power*(1-t);
        this.dummy.rotation.set(t*(i+2),angle,t*7);
        const y=.16+Math.max(0,.15+t*(1.6+i%3*.44)-t*t*2.74)*power;
        this.add(this.embers,x+Math.cos(angle)*t*speed*power,y,z+Math.sin(angle)*t*speed*power,[size,1.08*size,size]);
        if(this.embers.count)this.embers.setColorAt(this.embers.count-1,i%3===0?dirt:i%3===1?orange:gold);
      }
      return true;
    });
    if(this.embers.instanceColor)this.embers.instanceColor.needsUpdate=true;
  }

  drawDust(time){
    this.dustWaves=this.dustWaves.filter(wave=>{
      const age=time-wave.at;
      if(age>=1.9)return false;
      if(age<.16)return true;
      const progress=clamp((age-.16)/1.74),travel=T.MathUtils.smoothstep(progress,0,1);
      const fade=Math.sin(Math.PI*progress)**.63,size=.68+progress*1.10;
      this.dummy.quaternion.copy(this.world.camera.quaternion);
      this.dust.material.opacity=.5*fade;
      for(const [i,cell] of wave.cells.entries()){
        if(this.world.reduced&&i%4||this.world.quality==='light'&&i%2)continue;
        const z=laneZ(cell.lane),a=Math.atan2(z-wave.z,cell.x-wave.x)+(cell.id%5-2)*.18;
        const move=travel*(.96+(cell.id%11)*.13),width=size*(.71+(cell.id%9)*.075);
        this.add(this.dust,cell.x+Math.cos(a)*move,.16+progress*(.18+cell.id%5*.052),z+Math.sin(a)*move,
          [width*1.65,width*.48,1]);
        if(this.world.quality==='full'&&!this.world.reduced)this.add(this.dust,cell.x+Math.cos(a+.55)*move*.65,.12+progress*.31,
          z+Math.sin(a+.55)*move*.65,[width,width*.40,1]);
      }
      return true;
    });
  }

  update(b,dt){
    this.time=b.phase==='finished'?Math.max(b.time,this.time+dt):b.time;
    for(const layer of this.layers)layer.count=0;
    for(const unit of b.units){
      const skill=unit.skill;
      if(skill?.kind===POTATO_MINE)this.fuse(unit.x,laneZ(unit.lane),skill.start,skill.until,this.time);
    }
    this.drawClones(b.potatoClones??[],this.time);
    this.drawBlasts(this.time);
    this.updateQuake(this.time,b.units);
    this.drawDust(this.time);
    for(const layer of this.layers)if(layer.count)layer.instanceMatrix.needsUpdate=true;
  }

  clear(){
    if(this.quake)this.endQuake();
    this.blasts=[];this.dustWaves=[];this.time=0;
    for(const layer of this.layers)layer.count=0;
  }

  dispose(){
    this.clear();
    for(const layer of this.layers){
      this.world.scene.remove(layer);layer.geometry.dispose();layer.material.dispose();layer.dispose();
    }
  }
}

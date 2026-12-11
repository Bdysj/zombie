import * as T from './three.js';
import {PLANTS,laneZ} from './config.js';
import {clampBoardLane,clampBoardX,footprintRadius} from './board-occupancy.js';
import {redAscendHeight,redSunlight} from './red-zombie-skill.js';
import {copyBand} from './sprite-band.js';
import {makeGlow,ring} from './visuals.js';

const UP=new T.Vector3(0,1,0);
const {clamp,lerp,smoothstep}=T.MathUtils;
const GOLD=0xffdb82;

function piece(geometry,color){
  return new T.Mesh(geometry,new T.MeshBasicMaterial({color,transparent:true,depthWrite:false,toneMapped:false}));
}

export class RedVFX{
  constructor(world){
    this.world=world;
    this.rises=new Map();
    this.flights=new Map();
    this.offset=new T.Vector3();
    this.armGeometry=new T.CylinderGeometry(.044,.057,1,8);
    this.handGeometry=new T.SphereGeometry(.062,8,6);
    this.beamGeometry=new T.CylinderGeometry(.22,.72,1,24,1,true);
    this.screen=document.createElement('div');
    this.screen.className='red-sun-wash';
    this.screen.setAttribute('aria-hidden','true');
    document.body.append(this.screen);
  }

  startRise(id){
    const root=new T.Group();
    const beam=piece(this.beamGeometry,GOLD);
    beam.material.side=T.DoubleSide;
    beam.material.blending=T.AdditiveBlending;
    const base=ring(GOLD,.51,.031);
    const halo=makeGlow(this.world.glow,0xffe8a6,2,.6);
    const arms=[-1,1].map(side=>({side,sleeve:piece(this.armGeometry,0xcf493d),
      arm:piece(this.armGeometry,0x81aa63),hand:piece(this.handGeometry,0xafc875)}));
    const sparks=Array.from({length:14},(_,i)=>makeGlow(this.world.glow,i%3===0?0xffffff:GOLD,.18,.55));
    root.add(beam,base,halo,...sparks,...arms.flatMap(({sleeve,arm,hand})=>[sleeve,arm,hand]));
    this.world.scene.add(root);
    const entry={root,beam,base,halo,sparks,arms};
    this.rises.set(id,entry);
    return entry;
  }

  segment(part,ax,ay,bx,by,z){
    part.position.set((ax+bx)/2,(ay+by)/2,z);
    this.offset.set(bx-ax,by-ay,0);
    part.scale.y=this.offset.length();
    part.quaternion.setFromUnitVectors(UP,this.offset.normalize());
  }

  rise(entry,cast,time,reduced){
    const height=redAscendHeight(cast,time);
    const age=time-cast.start;
    const open=smoothstep(age,0,.62)*(1-smoothstep(time,cast.end,cast.landAt));
    entry.root.position.set(cast.x,.11,laneZ(cast.lane));
    entry.beam.scale.y=Math.max(.05,height+.25);
    entry.beam.position.y=entry.beam.scale.y*.5;
    entry.beam.material.opacity=.15*open;
    entry.base.scale.setScalar(.83+.31*open);
    entry.base.material.opacity=.80*open;
    entry.halo.position.y=height+.59;
    entry.halo.material.opacity=.54*open;
    for(const {side,sleeve,arm,hand} of entry.arms){
      const shoulder=.12*side,y=height+.85;
      const elbow=(.23+.16*open)*side,elbowY=y-.18+.15*open;
      const wrist=(.28+.38*open)*side,wristY=y-.31+.42*open;
      const z=.24-side*.045;
      this.segment(sleeve,shoulder,y,elbow,elbowY,z);
      this.segment(arm,elbow,elbowY,wrist,wristY,z);
      hand.position.set(wrist,wristY,z);
      for(const part of [sleeve,arm,hand]){
        part.material.opacity=open;
        part.renderOrder=7;
      }
    }
    for(const [i,spark] of entry.sparks.entries()){
      const angle=i*2.4+age*.9;
      const phase=(i*.127+age*.49)%1;
      spark.position.set(Math.cos(angle)*(.42+.19*phase),.12+phase*(height+.55),Math.sin(angle)*.5);
      spark.material.opacity=reduced?0:open*Math.sin(Math.PI*phase)*.7;
    }
  }

  capture(event){
    if(!['redRingOut','zomboniRingOut'].includes(event.type)||this.flights.has(event.id))return;
    const sprite=this.world.actors.entries.get(event.id)?.sprite;
    if(sprite?.visible)this.startFlight(event.id,sprite,event.type==='zomboniRingOut');
  }

  fallbackFlight(flight){
    const actors=this.world.actors;
    const registered=flight.plant?PLANTS[flight.plant]?.clip:flight.zombie+'-idle';
    const clip=actors.meta[registered]?registered:flight.plant?'bloom':'normal-walk';
    if(!actors.meta[clip])return this.startFlight(flight.id,null,flight.ice);
    const height=flight.plant?(flight.plant==='nut'?.8:1):1.1;
    const sprite=actors.plane(clip,height);
    sprite.scale.x*=flight.plant?flight.facing:-flight.facing;
    actors.frame(sprite,clip,0);
    const entry=this.startFlight(flight.id,sprite,flight.ice);
    sprite.geometry.dispose();
    sprite.material.dispose();
    return entry;
  }

  startFlight(id,sprite,ice){
    const root=new T.Group(),parts=[];
    const bands=[0,.22,.44,.65,.82,1];
    for(let i=0;i<bands.length-1;i++){
      const bottom=bands[i],top=bands[i+1];
      const geometry=new T.PlaneGeometry(sprite?1:.35,(top-bottom)*(sprite?1:.85));
      geometry.translate(0,(bottom+top)/2,0);
      const part=piece(geometry,sprite?0xffffff:i%2?0xaacf78:0xf4bf68);
      part.material.side=T.DoubleSide;
      if(sprite){
        part.material.map=sprite.material.map;
        refreshAtlasSource(part);
        part.material.alphaTest=.045;
        copyBand(sprite,part,bottom,top);
      }
      part.quaternion.identity();
      part.renderOrder=8;
      parts.push(part);
    }
    const glow=makeGlow(this.world.glow,ice?0xa1eaff:0xffb16b,1.45,.56);
    this.world.scene.add(root,glow);
    root.add(...parts);
    const flight={root,parts,glow};
    this.flights.set(id,flight);
    return flight;
  }

  fly(entry,flight,time,reduced){
    const t=clamp((time-flight.start)/(flight.until-flight.start),0,1);
    const split=smoothstep(t,.38,.85);
    const {root,parts,glow}=entry;
    const direction=flight.direction;
    const radius=footprintRadius({type:flight.zombie,star:flight.star});
    const endX=clampBoardX(flight.x+direction*4.6,radius);
    const endLane=clampBoardLane(flight.lane+(flight.lateral??0)*1.7,radius);
    const travel=smoothstep(t,0,.92);
    root.position.set(lerp(flight.x,endX,travel),.66+Math.sin(t*Math.PI)*(flight.ice?2.45:1.95),
      laneZ(lerp(flight.lane,endLane,travel)));
    root.quaternion.copy(this.world.camera.quaternion);
    root.rotateZ(direction*t*(reduced?1.25:15));
    for(const [i,part] of parts.entries()){
      const offset=i-2;
      part.position.set(split*(i%2?-.52:.45),-.5*part.scale.y+split*offset*.32,split*.02*i);
      part.rotation.z=split*offset*.37;
      part.material.opacity=1-smoothstep(t,.72,1);
    }
    glow.position.copy(root.position);
    glow.material.opacity=(1-split)*.57;
  }

  update(battle,reduced){
    const rising=new Set(),flying=new Set();
    let light=0;
    for(const unit of battle.units){
      const cast=unit.redAscend;
      if(!cast)continue;
      rising.add(unit.id);
      this.rise(this.rises.get(unit.id)??this.startRise(unit.id),cast,battle.time,reduced);
      light=Math.max(light,redSunlight(cast,battle.time));
    }
    for(const flight of [...(battle.redRingouts??[]),...(battle.zomboniRingouts??[])]){
      flying.add(flight.id);
      this.fly(this.flights.get(flight.id)??this.fallbackFlight(flight),flight,battle.time,reduced);
    }
    for(const [id,entry] of this.rises){
      if(!rising.has(id)){this.removeRise(entry);this.rises.delete(id);}
    }
    for(const [id,entry] of this.flights){
      if(!flying.has(id)){this.removeFlight(entry);this.flights.delete(id);}
    }
    this.screen.style.opacity=String(light*(reduced?.28:1));
  }

  removeRise(entry){
    this.world.scene.remove(entry.root);
    entry.root.traverse(node=>node.material?.dispose());
    entry.base.geometry.dispose();
  }

  removeFlight(entry){
    this.world.scene.remove(entry.root,entry.glow);
    entry.glow.material.dispose();
    for(const part of entry.parts){part.geometry.dispose();part.material.dispose();}
  }

  clear(){
    for(const entry of this.rises.values())this.removeRise(entry);
    for(const entry of this.flights.values())this.removeFlight(entry);
    this.rises.clear();this.flights.clear();
    this.screen.style.opacity='0';
  }

  dispose(){
    this.clear();
    for(const geometry of [this.armGeometry,this.handGeometry,this.beamGeometry])geometry.dispose();
    this.screen.remove();
  }
}
import {refreshAtlasSource} from './atlas-sources.js';

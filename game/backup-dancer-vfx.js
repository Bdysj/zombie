import * as T from './three.js';
import {RULES,laneZ,seededRandom} from './config.js';
import {DANCE,danceProgress as p} from './backup-dancer-skill.js';
import {applyDancePose,dancerParts,dancerRig,dancePose} from './backup-dancer-pose.js';
import {makeGlow,ring} from './visuals.js';

const TAU=Math.PI*2,GOLD=0xffcd5f,PURPLE=0xbe66ff,BLUE=0x526bff,NIGHT=0x0c041e;
const flare=(color,opacity=.85)=>new T.MeshBasicMaterial({color,opacity,side:T.DoubleSide,
  transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending});

function stageShader(fragment){
  return new T.ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    uniforms:{clock:{value:0},power:{value:0}},
    vertexShader:`varying vec2 danceUV;void main(){danceUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 danceUV;uniform float clock,power;void main(){${fragment}}`});
}

function glyphTexture(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';
  ctx.beginPath();ctx.ellipse(20,48,10,7,-.3,0,TAU);ctx.fill();
  ctx.fillRect(26,12,5,34);
  ctx.beginPath();ctx.moveTo(30,9);ctx.bezierCurveTo(33,22,55,20,48,40);ctx.bezierCurveTo(47,28,34,30,28,20);ctx.fill();
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;return map;
}

function starShape(){
  const shape=new T.Shape();
  for(let j=0;j<10;j++){
    const angle=Math.PI*.5+j*TAU/10,r=j%2?.45:1;
    shape[j?'lineTo':'moveTo'](Math.cos(angle)*r,Math.sin(angle)*r);
  }
  shape.closePath();return new T.ShapeGeometry(shape);
}

function release(root,borrowed){
  root.removeFromParent();
  const materials=new Set(),geometry=new Set();
  root.traverse(node=>{if(node.material)materials.add(node.material);if(node.geometry&&!borrowed.has(node.geometry))geometry.add(node.geometry);});
  for(const mat of materials)mat.dispose();
  for(const mesh of geometry)mesh.dispose();
}

function tower(color,top,bottom,height){
  const object=new T.Mesh(new T.CylinderGeometry(top,bottom,height,32,1,true),stageShader(`
    float bands=.54+.46*sin(danceUV.x*99.+danceUV.y*24.-clock*12.);
    float fade=pow(max(0.,1.-danceUV.y),.78);
    gl_FragColor=vec4(vec3(${color}),power*(.24+bands*.64)*fade);`));
  object.position.y=height*.5;return object;
}

export class BackupDancerVFX{
  entries=new Map();
  bursts=[];

  constructor(world){
    this.world=world;this.parts=dancerParts();this.note=glyphTexture();
    this.star=starShape();this.spark=new T.OctahedronGeometry(1,0);
    this.shared=new Set([...this.parts.geometry,this.parts.lens,this.parts.glint,this.star,this.spark]);
  }

  makeStage(root,u){
    const width=RULES.cols*RULES.cell,depth=(1+(u.lane>0)+(u.lane<RULES.lanes-1))*RULES.laneGap;
    const stage=new T.Group(),floor=new T.Mesh(new T.PlaneGeometry(width,depth),stageShader(`
      vec2 xy=danceUV*vec2(21.,6.);vec2 box=abs(fract(xy)-.5);
      float grid=smoothstep(.455,.492,max(box.x,box.y));
      float beat=.5+.5*sin(clock*11.-floor(xy.x)*.75+floor(xy.y)*1.9);
      float strips=smoothstep(.46,.50,abs(danceUV.y-.5));
      vec3 hot=mix(vec3(.21,.07,1.),vec3(.95,.29,.72),beat);
      hot=mix(hot,vec3(1.,.72,.21),strips*.84+grid*.13);
      gl_FragColor=vec4(hot,power*(.14+.36*beat+.46*grid+strips*.30));`));
    floor.rotation.x=-Math.PI/2;floor.position.y=.122;
    stage.position.z=laneZ((Math.max(0,u.lane-1)+Math.min(RULES.lanes-1,u.lane+1))*.5)-laneZ(u.lane);
    stage.position.x=-u.x;stage.add(floor);root.add(stage);
    const dim=new T.Mesh(new T.PlaneGeometry(16,12.4),new T.MeshBasicMaterial({color:NIGHT,transparent:true,opacity:0,depthWrite:false}));
    dim.rotation.x=-Math.PI/2;dim.position.set(0,.098,-laneZ(u.lane));stage.add(dim);
    const bars=Array.from({length:48},(_,i)=>{
      const node=new T.Mesh(new T.BoxGeometry(.10,1,.10),flare(i%5===0?GOLD:i%2?PURPLE:BLUE,.84));
      node.position.set((i%24-11.5)*width/24,.17,(i<24?-1:1)*(depth*.5-.14));stage.add(node);return node;
    });
    const discs=[1.30,1.78].map((size,i)=>{
      const disc=new T.Group(),circle=ring(i?0xe289ff:0x8b62ff,size,.034);
      disc.add(circle);
      for(let j=0;j<8;j++){
        const arc=new T.Mesh(new T.RingGeometry(size+.06,size+.12,11,1,j*TAU/8,.46),flare(i?PURPLE:0x828aff));
        arc.rotation.x=-Math.PI/2;disc.add(arc);this.world.bloom.mark(arc);
      }
      disc.position.y=.139;root.add(disc);return disc;
    });
    for(const node of [floor,...bars])this.world.bloom.mark(node);
    return {stage,floor,dim,bars,discs};
  }

  makeShow(root,spec){
    const spotG=tower('1.,.63,.23',.065,1.17,5.4),spotP=tower('.57,.18,1.',.05,1.38,5.0);
    spotG.position.x=-.49;spotP.position.x=.51;spotP.rotation.z=-.16;spotG.rotation.z=.12;
    const rim=ring(GOLD,1.41,.027),hole=ring(PURPLE,1.38,.036);
    rim.position.y=.15;hole.position.y=.56;
    const mirrorBloom=makeGlow(this.world.glow,PURPLE,2,.7);
    mirrorBloom.position.y=1.05;
    const mirrors=Array.from({length:spec.mirrors},(_,i)=>{
      const item=dancerRig(this.parts,i%2?0xffd282:0xcb91ff);
      const light=makeGlow(this.world.glow,i%2?GOLD:PURPLE,1.25,.32);
      light.position.y=.83;item.root.add(light);root.add(item.root);
      this.world.bloom.mark(light);
      return item;
    });
    const columns=[0,-1,1].map(offset=>{
      const core=tower('1.,.80,.37',.19,.56,5.6),aura=tower('.57,.21,1.',.45,1.04,4.95);
      const wave=ring(0xffd36e,1,.044),echo=ring(0xe788ff,1,.025);
      wave.position.y=.16;echo.position.y=.19;
      const group=new T.Group();group.position.set(offset*.57,0,offset*RULES.laneGap);
      group.add(core,aura,wave,echo);root.add(group);
      for(const shape of [core,aura,wave,echo])this.world.bloom.mark(shape);
      return {group,core,aura,wave,echo,offset};
    });
    const rng=seededRandom(716),branches=[];
    for(let i=0;i<22;i++){
      const a=i*TAU/22,dir=new T.Vector3(Math.cos(a),0,Math.sin(a)),w=new T.Vector3(-dir.z,0,dir.x);
      let point=new T.Vector3();
      for(let j=1;j<6;j++){
        const next=dir.clone().multiplyScalar(j*(.42+rng()*.08)).addScaledVector(w,(rng()-.5)*.45*Math.min(1,j*.35));
        branches.push(point,next);point=next;
      }
    }
    const cracks=new T.LineSegments(new T.BufferGeometry().setFromPoints(branches),new T.LineBasicMaterial({color:0xffbaf2,
      transparent:true,opacity:0,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending}));
    cracks.position.y=.152;
    root.add(cracks,spotG,spotP,rim,hole,mirrorBloom);
    for(const node of [cracks,spotP,spotG,rim,hole,mirrorBloom])this.world.bloom.mark(node);
    return {spotG,spotP,rim,hole,mirrorBloom,mirrors,columns,cracks};
  }

  create(u){
    const root=new T.Group(),rig=dancerRig(this.parts);
    root.add(rig.root);
    const cast=u.danceCast;
    const trails=Array.from({length:cast.star===2||cast.star===3?4:0},(_,i)=>{
      const mirror=dancerRig(this.parts,cast.star===2?0xffb359:0x957bff);
      root.add(mirror.root);return mirror;
    });
    const blade=Array.from({length:cast.star<=3?3:0},(_,i)=>{
      const color=cast.star===3?(i===0?0x8aaaff:0xd1a2ff):(i===0?0xff9429:GOLD);
      const sweep=new T.Mesh(new T.RingGeometry(.54+i*.10,.78+i*.12,34,1,0,cast.star===2?Math.PI*1.45:Math.PI*.82),flare(color));
      this.world.bloom.mark(sweep);root.add(sweep);return sweep;
    });
    const prints=Array.from({length:cast.star===3?9:0},()=>{
      const print=new T.Mesh(new T.PlaneGeometry(.21,.11),stageShader(`
        vec2 q=(danceUV-.5)*vec2(2.,2.);float sole=1.-smoothstep(.33,1.,length(q*vec2(1.,1.25)));
        float toe=.65+.35*sin(danceUV.x*10.);gl_FragColor=vec4(.51,.59,1.,sole*toe*power);`));
      print.rotation.x=-Math.PI/2;root.add(print);this.world.bloom.mark(print);return print;
    });
    const stage=cast.star>=4?this.makeStage(root,u):null,show=cast.star===5?this.makeShow(root,DANCE[5].show):null;
    this.world.scene.add(root);
    const entry={root,rig,stage,show,trails,blade,prints,trail:[]};
    this.entries.set(u.id,entry);
    return entry;
  }

  rigAt(rig,pose,direction,x,z,reduced,alpha=1){
    rig.root.quaternion.copy(this.world.camera.quaternion);
    rig.root.position.set(x-direction*pose.shift,.13+pose.lift*(reduced?.55:1),z);
    applyDancePose(rig,pose,direction,alpha);
  }

  drawTrails(entry,cast,u,age,reduced){
    const spec=DANCE[cast.star],isSlide=cast.star===3;
    if(isSlide){
      if(entry.trail.length===0||age>entry.trail.at(-1).age+.037){entry.trail.push({age,x:u.x});if(entry.trail.length>30)entry.trail.shift();}
      const slide=spec.slide;
      entry.prints.forEach((print,i)=>{
        const fraction=(i+1)/(entry.prints.length+1),distance=(u.x-cast.x)*fraction;
        const trailAge=age-(slide.start+(slide.end-slide.start)*fraction);
        print.visible=trailAge>=0&&trailAge<.82&&Math.abs(distance)>.16;
        print.position.set(cast.x+distance-u.x,.14,(i%2?.14:-.14));
        print.material.uniforms.power.value=Math.max(0,1-trailAge/.82)*.98;
      });
    }
    entry.trails.forEach((trail,i)=>{
      const previous=age-.09*(i+1);
      trail.root.visible=!reduced&&previous>0&&(isSlide?age<1.39:age>.29&&age<1.10);
      if(!trail.root.visible)return;
      const x=isSlide?(entry.trail.findLast(frame=>frame.age<=previous)?.x??cast.x)-u.x:Math.sin((i+1)*.85)*.14;
      this.rigAt(trail,dancePose(cast.star,previous),cast.direction,x,.08+i*.055,reduced,.48-i*.071);
    });
    const hit=spec.hits[0].at,arc=p(age,hit-.19,hit+.23);
    entry.blade.forEach((blade,i)=>{
      blade.visible=arc>0&&arc<1;
      blade.material.opacity=Math.sin(Math.PI*arc)*(1-i*.20);
      blade.position.set(cast.star===2?0:cast.direction*.43,cast.star===2?.36:.86,i*.02);
      blade.quaternion.copy(this.world.camera.quaternion);
      if(cast.star===2)blade.rotation.set(-Math.PI/2,0,arc*TAU-i*.38);
      else blade.rotateZ((cast.direction===1?-1.05:2.15)+cast.direction*arc*1.15-i*.13);
      blade.scale.setScalar((cast.star===1?.68:1.12)+arc*.26);
    });
  }

  drawStage(stage,age,spec,reduced){
    const big=Boolean(spec.show),quiet=big?p(age,spec.show.bow-.08,spec.show.bow+.10):0;
    const fade=p(age,0,.30)*(1-p(age,spec.duration-.48,spec.duration))*(1-quiet*.63);
    stage.floor.material.uniforms.clock.value=reduced?0:age;
    stage.floor.material.uniforms.power.value=fade*(big?.83:.47);
    stage.dim.material.opacity=big?.86*fade:.31*fade;
    const beat=Math.max(0,...spec.hits.map(hit=>Math.exp(-Math.abs(age-hit.at)*12)));
    stage.bars.forEach((bar,i)=>{
      const wave=.14+.86*Math.abs(Math.sin((reduced?0:age*14)+i*.63)*Math.cos(i*.23+age*6));
      bar.scale.y=(.075+(.49+.13*beat)*wave)*fade;bar.position.y=.13+bar.scale.y*.5;
      bar.material.opacity=fade*(big?.83:.51);
    });
    stage.discs.forEach((disc,i)=>{
      disc.rotation.y=(i?-.92:1.25)*age;
      disc.scale.setScalar(1+beat*.11);
      for(const node of disc.children)node.material.opacity=fade*(big?.90:.69);
    });
  }

  drawShow(show,cast,age,reduced){
    const spec=DANCE[5],cfg=spec.show;
    const fade=p(age,0,.38)*(1-p(age,cfg.bow-.16,spec.duration));
    for(const spot of [show.spotG,show.spotP]){
      spot.material.uniforms.clock.value=age;
      spot.material.uniforms.power.value=fade*(reduced?.28:.49);
    }
    show.rim.material.opacity=fade*.88;
    const orbit=p(age,cfg.orbit,cfg.orbitEnd),split=p(age,0,cfg.split);
    const fuse=p(age,cfg.orbitEnd,cfg.merge);
    const radial=split*(1-fuse);
    show.hole.scale.setScalar(1+radial*1.25);
    show.hole.material.opacity=Math.sin(Math.PI*orbit)*.40+Math.sin(Math.PI*fuse)*.66;
    show.mirrorBloom.material.opacity=Math.sin(Math.PI*fuse)**.6*.70;
    show.mirrorBloom.scale.setScalar(1.4+radial*3.8);
    show.mirrors.forEach((mirror,i)=>{
      const arrival=cfg.orbitEnd+i*cfg.fuseGap;
      const merge=p(age,arrival,arrival+cfg.fuseDuration);
      const angle=TAU*i/cfg.mirrors+orbit*TAU+merge*.33;
      mirror.root.visible=split>.08&&merge<1;
      if(!mirror.root.visible)return;
      const pose=dancePose(5,Math.min(age,cfg.orbit));
      pose.lift=pose.lift*.57+(.10+.11*(i%2))*split+Math.sin(Math.PI*orbit)*.22;
      pose.lift=T.MathUtils.lerp(pose.lift,dancePose(5,age).lift,merge);
      pose.scale=.87*(1-merge*.68);
      const radius=split*(1-merge*merge),width=Math.min(3.25,Math.max(2.2,7.15-Math.abs(cast.x)));
      this.rigAt(mirror,pose,cast.direction,Math.cos(angle)*radius*width,Math.sin(angle)*radius*2.63,reduced,.91*split*(1-merge*.65));
    });
    const valid=show.columns.filter(col=>cast.lane+col.offset>=0&&cast.lane+col.offset<RULES.lanes);
    show.columns.forEach((column)=>{
      const index=valid.indexOf(column),start=cfg.land+index*cfg.columns,ageSince=age-start;
      column.group.visible=index>=0&&ageSince>=0&&ageSince<cfg.columnFade;
      if(!column.group.visible)return;
      const time=p(ageSince,0,cfg.columnFade),strength=(1-time)**1.55;
      for(const beam of [column.core,column.aura]){
        beam.scale.y=(.53+.47*p(ageSince,0,.09))*(reduced?.70:1);
        beam.material.uniforms.clock.value=age;
        beam.material.uniforms.power.value=strength*.73;
      }
      column.wave.scale.setScalar(.23+4.12*(1-(1-time)**2));column.echo.scale.setScalar(.19+3.38*time);
      column.wave.material.opacity=strength;column.echo.material.opacity=strength*.68;
    });
    show.cracks.visible=age>=cfg.land;
    const crackAge=p(age,cfg.land,spec.duration);
    show.cracks.scale.setScalar(.68+.44*p(age,cfg.land,cfg.land+.23));
    show.cracks.material.opacity=(1-crackAge)**.83;
  }

  event(event,reduced){
    if(event.type!=='dancerBeat'&&event.type!=='dancerFinale')return;
    const final=event.type==='dancerFinale';
    if(!event.hit&&!final&&event.star!==2&&event.star<4)return;
    const color=event.star>=4?event.index%2?PURPLE:GOLD:event.star===3?0x9dafff:GOLD;
    const root=new T.Group();root.position.set(event.x,.12,laneZ(event.lane));
    const count=reduced?8:final?46:event.star>=4?27:17;
    const rng=seededRandom(event.id*917+(event.index??0)*43+(final?959:419));
    const shards=Array.from({length:count},(_,i)=>{
      const sprite=i%4===0?new T.Sprite(new T.SpriteMaterial({map:this.note,color,transparent:true,depthWrite:false,toneMapped:false})):
        new T.Mesh(i%3===0?this.star:this.spark,flare(i%5===0?0xfff1b0:color));
      const heading=rng()*TAU,speed=.65+rng()*(final?7.0:2.6);
      sprite.scale.setScalar(.06+rng()*.15);root.add(sprite);
      return {sprite,vx:Math.cos(heading)*speed,vz:Math.sin(heading)*speed,vy:1.15+rng()*(final?5.1:2.1),size:sprite.scale.x};
    });
    const waves=event.star>=4&&!final?[-1,0,1].filter(row=>event.lane+row>=0&&event.lane+row<RULES.lanes).map(offset=>{
      const center=.5+event.x/(RULES.cols*RULES.cell);
      const shader=stageShader(`
        float echo=1.-smoothstep(.012,.11,abs(abs(danceUV.x-${center.toFixed(4)})-clock*.90));
        float edge=1.-smoothstep(.16,.48,abs(danceUV.y-.5));
        gl_FragColor=vec4(.79,.44,1.,power*echo*edge);`);
      const lane=new T.Mesh(new T.PlaneGeometry(RULES.cols*RULES.cell,.95),shader);
      lane.position.set(-event.x,.021,offset*RULES.laneGap);lane.rotation.x=-Math.PI/2;root.add(lane);
      return lane;
    }):[];
    const shock=event.star===2&&event.index===1?ring(GOLD,1,.037):null;
    if(shock)root.add(shock);
    const glow=makeGlow(this.world.glow,color,final?4.35:event.star>=4?2.4:1.55,.98);
    glow.position.y=.76;root.add(glow);
    for(const node of [...waves,glow])this.world.bloom.mark(node);
    this.world.scene.add(root);
    this.bursts.push({root,shards,waves,shock,glow,start:event.at,life:final?DANCE[5].show.columnFade:.59});
  }

  update(b,reduced){
    const active=new Set();
    for(const u of b.units){
      const cast=u.danceCast,actor=this.world.actors.entries.get(u.id);
      if(!cast||!actor?.root.visible)continue;
      active.add(u.id);
      const entry=this.entries.get(u.id)??this.create(u),age=b.time-cast.start;
      entry.root.position.set(u.x,actor.root.position.y-.08,laneZ(u.lane));
      if(this.parts.map.image)actor.sprite.visible=false;
      entry.rig.root.visible=Boolean(this.parts.map.image);
      if(!this.parts.map.image){
        actor.sprite.rotateZ(dancePose(cast.star,age).lean);actor.sprite.position.y+=dancePose(cast.star,age).lift;
      }
      this.rigAt(entry.rig,dancePose(cast.star,age),cast.direction,0,0,reduced);
      this.drawTrails(entry,cast,u,age,reduced);
      if(entry.stage)this.drawStage(entry.stage,age,DANCE[cast.star],reduced);
      if(entry.show)this.drawShow(entry.show,cast,age,reduced);
    }
    for(const [id,entry] of this.entries)if(!active.has(id)){
      release(entry.root,this.shared);this.entries.delete(id);
    }
    this.bursts=this.bursts.filter(burst=>{
      const age=Math.max(0,b.time-burst.start),t=age/burst.life;
      if(t>=1){release(burst.root,this.shared);return false;}
      for(const {sprite,vx,vy,vz,size} of burst.shards){
        sprite.position.set(vx*age,.18+vy*age-2.6*age*age,vz*age);
        sprite.quaternion.copy(this.world.camera.quaternion);
        if(!reduced)sprite.rotateZ(age*(vx+vz)*3.8);
        sprite.material.opacity=(1-t)**.77;sprite.scale.setScalar(size*(1+.6*t));
      }
      burst.glow.material.opacity=(1-t)**3*.53;
      for(const lane of burst.waves){lane.material.uniforms.clock.value=p(age,0,.30);lane.material.uniforms.power.value=(1-t)**.9;}
      if(burst.shock){burst.shock.material.opacity=(1-t)**1.2;burst.shock.scale.setScalar(.28+3.1*t);}
      return true;
    });
  }

  clear(){
    for(const {root} of this.entries.values())release(root,this.shared);
    for(const {root} of this.bursts)release(root,this.shared);
    this.entries.clear();this.bursts=[];
  }

  dispose(){this.clear();this.parts.map.dispose();this.note.dispose();for(const geometry of this.shared)geometry.dispose();}
}

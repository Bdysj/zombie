import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {PLANTERN,plantSlot} from './plant-layers.js';
import {SUPPORT_PLANTS,SUPPORT_SPECS,SUPPORT_VERDICTS,isIlluminated} from './support-plants.js';
import {statusOf} from './statuses.js';
import {StageBursts,TAU,captureStageFragments,fieldMesh,luminous,releaseStage,updateStageFragments} from './stage-effects.js';
import {makeGlow} from './visuals.js';

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),up=V(0,1,0);
const clamp=t=>Math.min(1,Math.max(0,t));
const ease=t=>{const p=clamp(t);return p*p*(3-2*p);};
const at=(u,y=.17)=>V(u.x,y,laneZ(u.lane));
const center=V(cellX(3),0,0);
const spectra=[0xf4786d,0xf7a850,0xffdf83,0x98ec8f,0x71e1d9,0x86aef1,0xc4a3ef];
const gold=0xffdb84,white=0xfff4c7,fern=0xa7e981,soil=0xb97a48,clay=0xc98750;
const rnd=n=>{const y=Math.sin(n*77.175+3.71)*43956.733;return y-Math.floor(y);};
const lightOf=c=>c.kind===PLANTERN;

const FIELD=`
uniform float root,seed;
void main(){
 vec2 p=q*2.-1.;float r=length(p),a=atan(p.y,p.x);
 float noise=.068*sin(a*7.+seed+r*6.)+.037*sin(a*16.-r*8.+seed);
 float mask=1.-smoothstep(.30,.97,r+noise);
 float wave=exp(-abs(r+noise-fract(t*.57))*22.);
 float veins=exp(-abs(sin(a*9.+sin(r*24.)*.65+sin(a*23.+r*34.)*.29))*12.);
 float motes=pow(.5+.5*sin(p.x*96.+cos(p.y*53.))*sin(p.y*85.),7.);
 gl_FragColor=vec4(mix(tint,vec3(.87,.92,.46),wave*.44+motes*.20),
 alpha*mask*(.17+wave*.47+veins*root*.59+motes*.16));
}`;
const VOLUME=`
uniform float focus;
void main(){
 float band=pow(.5+.5*sin(q.x*54.+q.y*11.-t*5.),3.);
 float taper=pow(max(0.,sin(q.y*3.14159)),.65);
 float flake=pow(.5+.5*sin(q.x*177.+sin(q.y*77.)+t*8.),10.);
 gl_FragColor=vec4(tint,alpha*taper*(.15+band*.44+flake*.14)*(.63+focus*.42));
}`;

function tube(points,r,n=28){
  return new T.TubeGeometry(new T.CatmullRomCurve3(points),n,r,6,false);
}
function lathe(points){
  return new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(r,y)),24);
}
function arc(from,to,bend,seed){
  return [from,from.clone().lerp(to,.28).add(V(Math.sin(seed)*bend*.28,-bend*.56,Math.cos(seed)*bend*.25)),
    from.clone().lerp(to,.68).add(V(Math.cos(seed)*bend*.43,bend*.69,Math.sin(seed)*bend*.33)),to];
}

class SupportScene{
  nodes=new Map();
  constructor(world){this.world=world;this.root=new T.Group();world.scene.add(this.root);}
  use(key,make){
    if(!this.nodes.has(key)){const node=make();this.nodes.set(key,node);this.root.add(node);}
    const node=this.nodes.get(key);node.visible=true;return node;
  }
  reset(){for(const node of this.nodes.values())node.visible=false;}
  ground(key,p,w,d,t,alpha,light){
    const node=this.use(key,()=>fieldMesh(new T.PlaneGeometry(2,2),FIELD,{color:light?gold:fern,
      extra:{root:{value:light?.12:1},seed:{value:rnd(w*7)*11}}}));
    node.position.set(p.x,.187,p.z);node.rotation.x=-Math.PI/2;node.scale.set(w,d,1);
    node.material.uniforms.alpha.value=alpha;node.material.uniforms.t.value=t;node.renderOrder=-6;
  }
  glow(key,p,size,tint,alpha){
    const node=this.use(key,()=>makeGlow(this.world.glow,tint,size,alpha));
    node.position.copy(p);node.scale.set(size,size,1);node.material.opacity=alpha;return node;
  }
  gem(key,p,size,t,tint,crystal=false){
    const node=this.use(key,()=>new T.Mesh(new T.IcosahedronGeometry(1,crystal?0:1),new T.MeshPhysicalMaterial({
      color:tint,transparent:crystal,opacity:crystal?.48:1,roughness:crystal?.19:.36,metalness:crystal?.09:.25,
      clearcoat:.53,depthWrite:!crystal,emissive:tint,emissiveIntensity:crystal?.12:.23
    })));
    node.position.copy(p);node.scale.set(size*.69,size*1.13,size*.69);node.rotation.set(t*.77,t*1.56,t*.61);
    return node;
  }
  beam(key,from,to,width,color,t,alpha,focus=0){
    const node=this.use(key,()=>fieldMesh(new T.CylinderGeometry(.18,1,1,13,1,true),VOLUME,{
      color,extra:{focus:{value:0}}
    }));
    const d=to.clone().sub(from);
    node.position.copy(from).lerp(to,.5);node.scale.set(width,d.length(),width);
    node.quaternion.setFromUnitVectors(up,d.normalize());
    const u=node.material.uniforms;u.alpha.value=alpha;u.t.value=t;u.focus.value=focus;u.tint.value.setHex(color);
  }
  strand(key,from,to,seed,t,size,tint,alpha,growth=1){
    const node=this.use(key,()=>{
      const mesh=new T.Mesh(tube(arc(V(),V(0,1,0),.21,seed),size),luminous(tint,.45,T.NormalBlending));
      return mesh;
    });
    const d=to.clone().sub(from);
    node.position.copy(from);node.quaternion.setFromUnitVectors(up,d.clone().normalize());
    node.scale.set(.65+.35*growth,d.length()*growth,.65+.35*growth);
    node.rotateY(t*.46+seed);node.material.opacity=alpha;
    return node;
  }
  tower(key,p,scale,t,strength,goal){
    const body=this.use(key,()=>{
      const group=new T.Group();
      const bronze=new T.MeshStandardMaterial({color:0x846132,roughness:.52,metalness:.37});
      const brass=new T.MeshStandardMaterial({color:0xb49049,roughness:.28,metalness:.51});
      const post=new T.Mesh(lathe([[0,0],[.38,0],[.41,.09],[.24,.18],[.15,1.04],[.30,1.22],[.37,1.29]]),bronze);
      group.add(post);
      const stage=new T.Group();stage.position.y=1.38;group.add(stage);
      const lens=new T.Mesh(new T.TorusGeometry(.40,.065,8,28),brass);
      stage.add(lens);
      const glass=new T.Mesh(new T.SphereGeometry(.36,16,10),new T.MeshPhysicalMaterial({
        color:0xffdf94,opacity:.34,transparent:true,depthWrite:false,metalness:.13,roughness:.15,
        clearcoat:.8,emissive:0xd59043,emissiveIntensity:.5
      }));
      glass.scale.z=.24;stage.add(glass);
      for(let r=0;r<3;r++){
        const rim=new T.Mesh(new T.TorusGeometry(.11+r*.080,.013,5,23),luminous(white,.61));
        rim.position.z=.098;stage.add(rim);
      }
      for(let i=0;i<4;i++){
        const angle=i*TAU/4,shade=new T.Mesh(new T.SphereGeometry(.23,8,6,0,TAU,0,Math.PI*.68),bronze);
        shade.position.set(Math.cos(angle)*.43,Math.sin(angle)*.43,0);
        shade.scale.set(.57,.77,.37);shade.rotation.z=angle;
        stage.add(shade);
      }
      return group;
    });
    body.position.copy(p);body.scale.setScalar(scale);
    const head=body.children[1],origin=p.clone().add(V(0,scale*1.38,0));
    head.quaternion.setFromUnitVectors(V(0,0,1),goal.clone().sub(origin).normalize());head.rotateZ(t*.91);
    head.children[1].material.opacity=.21+.33*strength;
    for(const rim of head.children.slice(2,5))rim.material.opacity=strength*.8;
    this.glow(key+'light',origin,scale*.97,gold,strength*.44);
    return origin;
  }
  basin(key,p,scale,t,opening){
    const group=this.use(key,()=>{
      const root=new T.Group(),ceramic=new T.MeshPhysicalMaterial({
        color:clay,roughness:.29,metalness:.08,clearcoat:.88,clearcoatRoughness:.33
      });
      const floor=new T.Mesh(lathe([[0,0],[.55,0],[.67,.08],[.70,.20],[.67,.22],[0,.22]]),ceramic);
      root.add(floor);
      for(let i=0;i<6;i++){
        const part=new T.Group();
        const geom=new T.LatheGeometry([new T.Vector2(.43,.12),new T.Vector2(.51,.24),
          new T.Vector2(.72,.55),new T.Vector2(.77,.61),new T.Vector2(.76,.66),new T.Vector2(.71,.64)],9,i*TAU/6,TAU/6-.04);
        const saucer=new T.Mesh(geom,ceramic);saucer.material.side=T.DoubleSide;part.add(saucer);
        root.add(part);
      }
      for(const [i,tint] of [0x795334,0x6b8350,0x5fbe82].entries()){
        const bed=new T.Mesh(new T.CylinderGeometry(.60+i*.022,.48+i*.035,.14,18),
          new T.MeshStandardMaterial({color:tint,roughness:.79,emissive:tint,emissiveIntensity:.17}));
        bed.position.y=.24+i*.103;root.add(bed);
      }
      const glass=new T.Mesh(new T.SphereGeometry(.64,18,11,0,TAU,0,Math.PI*.5),new T.MeshPhysicalMaterial({
        color:0x8bd8a4,transparent:true,opacity:.22,roughness:.22,clearcoat:.61,depthWrite:false
      }));
      glass.position.y=.51;glass.scale.y=.75;root.add(glass);
      return root;
    });
    group.position.copy(p);group.scale.setScalar(scale);group.rotation.y=t*.16;
    for(let i=1;i<=6;i++){
      const a=(i-1)*TAU/6+TAU/12;
      group.children[i].position.set(Math.sin(a)*opening*.36,opening*.10,Math.cos(a)*opening*.36);
      group.children[i].rotation.set(Math.cos(a)*opening*.33,0,-Math.sin(a)*opening*.33);
    }
    const core=p.clone().add(V(0,scale*(.67+.17*opening),0));
    this.gem(key+'nutrient',core,scale*(.19+.07*Math.sin(t*7)**2),t,fern);
    return core;
  }
  dispose(){releaseStage(this.root);}
}

class SupportParticles{
  dummy=new T.Object3D();
  tone=new T.Color();
  constructor(world){
    this.root=new T.Group();world.scene.add(this.root);
    this.bins=[
      new T.InstancedMesh(new T.OctahedronGeometry(1),luminous(0xffffff,.68),900),
      new T.InstancedMesh(new T.DodecahedronGeometry(1,0),new T.MeshStandardMaterial({
        color:0xffffff,roughness:.36,metalness:.11}),800),
      new T.InstancedMesh(new T.SphereGeometry(1,6,4),luminous(0xffffff,.55,T.NormalBlending),700)
    ];
    for(const node of this.bins){node.count=0;node.frustumCulled=false;node.instanceMatrix.setUsage(T.DynamicDrawUsage);this.root.add(node);}
  }
  draw(kind,p,size,t,hex){
    const node=this.bins[kind],d=this.dummy;
    if(size<.003||node.count>=node.instanceMatrix.count)return;
    d.position.copy(p);d.rotation.set(t*.84,t*.73,t);
    d.scale.set(size*(kind===1?1.67:1),size*(kind===2?2.6:kind===0?1.68:.63),size);
    d.updateMatrix();node.setMatrixAt(node.count,d.matrix);node.setColorAt(node.count++,this.tone.setHex(hex));
  }
  reset(){for(const mesh of this.bins)mesh.count=0;}
  flush(){for(const mesh of this.bins)if(mesh.count){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;}}
  dispose(){releaseStage(this.root);}
}

export class SupportVFX{
  scenes=new Map();
  hits=new Map();
  shards=[];
  constructor(world){
    this.world=world;this.particles=new SupportParticles(world);this.bursts=new StageBursts(world);
    this.lamp=new T.PointLight(0xffd38a,0,7.8,2);world.scene.add(this.lamp);
  }
  get glowing(){return this.casting||this.hits.size>0||this.shards.length>0;}
  night(b){
    let darkness=0;
    for(const u of b.units){
      const cast=u.skill;
      if(cast?.kind!==PLANTERN||cast.star!==5)continue;
      const age=b.time-cast.start;
      darkness=Math.max(darkness,.48*ease(age/.75)*(1-ease((age-6.02)/1.8)));
    }
    return darkness;
  }
  scene(key){
    if(!this.scenes.has(key))this.scenes.set(key,new SupportScene(this.world));
    const stage=this.scenes.get(key);stage.reset();this.used.add(key);return stage;
  }
  event(e){
    if(['supportContact','supportAid','plantSupportLost'].includes(e.type))
      this.hits.set(e.type+'-'+e.castId+'-'+e.at+'-'+(e.target??e.id),e);
    if(!SUPPORT_VERDICTS.includes(e.type))return;
    const light=lightOf(e);
    captureStageFragments(this.world,e,this.shards,this.bursts,{
      base:light?0x9b723a:0x498f53,light:white,color:light?gold:fern,accent:light?0x9adfff:soil,
      crystal:true,immediateShatter:true,burstScale:.61,reduced:this.world.reduced
    });
    for(const t of e.victims)this.hits.set(e.type+'-'+e.castId+'-'+t.id,{...e,x:t.x,lane:t.lane,target:t.id,verdict:true});
  }
  origin(c){
    const entry=this.world.actors.entries.get(c.source);
    const from=at(c,lightOf(c)?.89:.40);
    if(entry?.sprite.visible){
      const p=entry.sprite.position;
      from.x+=p.x;from.z+=p.z;from.y+=p.y;
      if(entry.mount!==entry.root)from.add(entry.mount.position);
    }
    return from;
  }
  scatter(e,point,age,density){
    const light=lightOf(e),size=e.verdict?1.31:e.type==='supportAid'?.50:.76;
    for(let i=0;i<Math.ceil((e.verdict?46:23)*density);i++){
      const seed=i*31+(e.target??e.id)*11,a=i*2.399963,r=(.6+rnd(seed+4)*1.52)*age*size;
      const y=age*(1.9+rnd(seed)*2.85)-age*age*3.7;
      const p=point.clone().add(V(Math.cos(a)*r,Math.max(.01,y),Math.sin(a)*r));
      const kind=light?0:i%4===1?1:i%3===1?2:0;
      this.particles.draw(kind,p,(.041+rnd(seed+7)*.105)*size*(1-age),i+age*7,
        light?spectra[i%spectra.length]:kind===1?i%2?soil:clay:fern);
    }
  }
  drawHit(stage,e,age,density){
    const p=at(e,.20),light=lightOf(e),fade=1-ease(age/(e.type==='plantSupportLost'?1.04:.93));
    const radius=(.34+age*2.3)*(e.verdict?1.39:.87);
    stage.ground('traces',p,radius,radius*.82,age,fade*.67,light);
    if(e.type==='plantSupportLost'){
      stage.glow('warning',p.clone().add(V(0,.58,0)),.86,0xff9677,fade*(.19+.14*Math.sin(age*24)**2));
      return;
    }
    if(e.cooling){
      const clock=stage.use('clock',()=>{
        const root=new T.Group();
        root.add(new T.Mesh(new T.TorusGeometry(.16,.013,4,18),luminous(gold,.83)));
        const hand=new T.Mesh(new T.PlaneGeometry(.017,.13).translate(0,.05,0),luminous(white,.83));
        root.add(hand);return root;
      });
      clock.position.copy(p).add(V(.30,.96+age*.26,0));clock.quaternion.copy(this.world.camera.quaternion);
      clock.children[1].rotation.z=TAU*age*1.40;
      for(const part of clock.children)part.material.opacity=fade*.89;
    }
    if(e.verdict){
      if(light){
        stage.beam('judgment',p.clone().add(V(0,2.28,0)),p,.37,white,age,fade*.77,1);
        stage.glow('focus',p.clone().add(V(0,.45,0)),.74,gold,fade*.44);
      }else for(let i=0;i<5;i++){
        const a=i*TAU/5,short=ease(age/.24),root=p.clone().add(V(Math.cos(a)*short*.85,.34+short*1.25,Math.sin(a)*short*.85));
        stage.strand('emergingRoot'+i,p,root,i,age,.078,i%2?fern:soil,fade*.83,short);
      }
    }
    this.scatter(e,p,age,density);
  }
  transfer(stage,c,target,from,to,t,growth,density){
    const light=lightOf(c),id='transfer'+target.id;
    if(light){
      const midpoint=from.clone().lerp(to,.51).add(V(0,.54+Math.sin(t*3+target.id)*.19,0));
      stage.gem(id+'prism',midpoint,.11+growth*.043,t,spectra[target.id%7],true);
      stage.beam(id+'incoming',from,midpoint,.11,gold,t,growth*.49);
      stage.beam(id+'outgoing',midpoint,to,.11,spectra[(target.id+2)%7],t,growth*.45,1);
    }else{
      stage.strand(id+'root',from,to,target.id,t,.08,fern,growth*.63,growth);
      for(let i=0;i<(density>.7?5:3);i++){
        const q=((t*.78+i*.21)%1)*growth;
        const droplet=from.clone().lerp(to,q).add(V(0,Math.sin(q*Math.PI)*.17,0));
        this.particles.draw(2,droplet,.056*growth,i+t*7,i%2?fern:gold);
      }
    }
  }
  formation(stage,b,c,s,age,density){
    const light=lightOf(c),fifth=c.star===5,active=age>=s.hold&&age<s.release;
    const t=fifth&&active?s.hold:age;
    const grow=ease(t/(c.star<4?.58:.80)),tail=1-ease((age-(s.duration-.48))/.48);
    const origin=this.origin(c),hero=at(c,.20),span=c.star===1?1.9:c.star===2?2.55:c.star===3?3.67:6.65;
    stage.ground('domain',hero,span*(.55+grow*.45),c.star===1?.86:span*.73,t,grow*tail*.59,light);
    const seed=stage.glow('source',origin,.80+grow*.66,light?gold:fern,(.25+.28*Math.sin(t*9)**2)*tail);
    seed.scale.y*=light?1:.69;
    const friends=b.units.filter(u=>u.hp>0&&u.team===c.team&&plantSlot(u)&&u.id!==c.source&&
      (fifth||Math.abs(u.lane-c.lane)<=(c.star===1?1:1.1)&&Math.abs(u.x-c.x)<=span+.7));
    const enemyMarks=fifth?c.rite.targets:b.units.filter(u=>u.hp>0&&u.team!==c.team&&Math.abs(u.lane-c.lane)<1.5);
    for(const friend of friends.slice(0,density>.66?20:9)){
      if(t<.42)continue;
      const dest=at(friend,light?1.13:.36);
      this.transfer(stage,c,friend,origin,dest,t,grow*tail*(fifth&&active?.36:.92),density);
    }
    if(c.star<4){
      for(let i=0;i<s.structures;i++){
        if(grow<.1||c.star===1)break;
        const a=i*TAU/s.structures+t*.67,p=hero.clone().add(V(Math.cos(a)*(1.08+grow*.39),.39+.84*grow+(i%3)*.19,Math.sin(a)*1.04));
        if(light){
          if(c.star===3)stage.tower('smallLamp'+i,p,.29*grow*tail,t+i,.75,hero);
          else stage.gem('prism'+i,p,.28*grow*tail,t+i,spectra[i%7],true);
          stage.beam('incoming'+i,origin,p,.095,spectra[i%7],t,.52*grow*tail);
        }else{
          stage.strand('shoot'+i,hero,p,i,t,.068,fern,.71*tail,grow);
          stage.gem('nutrient'+i,p,.16*grow*tail,t+i,i%2?fern:gold,true);
        }
      }
      return;
    }
    const spread=ease((t-.49)/1.30),finish=ease((age-s.release)/((s.verdict??4.6)-s.release));
    const strikeAt=fifth?s.verdict:4.43,unfurl=ease((t-(fifth?4.8:3.5))/.83);
    const frozen=fifth&&t>=s.hold&&age<s.release;
    const central=V(center.x,1.42+.43*spread,-1.91).lerp(origin,1-tail);
    for(let i=0;i<s.structures;i++){
      const a=i*TAU/s.structures;
      const p=V(center.x+Math.cos(a)*(fifth?6.38:5.85),.13+(fifth?(i%3)*.38*spread:0),Math.sin(a)*(fifth?4.10:3.87)-.47);
      const rise=ease((t-(fifth?.72:0)-i*.022)/.84)*tail;
      if(rise<.01)continue;
      const mark=enemyMarks[i%Math.max(1,enemyMarks.length)],goal=mark?at(mark,.38):central;
      const turn=central.clone().lerp(goal,ease((t-1.74)/1.37)*.72+unfurl*.22);
      if(light){
        const prism=p.clone().lerp(central,.55).add(V(.27*Math.sin(a*3+t),.18+(i%2)*.37,0));
        const strength=frozen?.88*(1-ease((age-s.hold-i*.014)/.09)):.88;
        const lamp=stage.tower('tower'+i,p,(fifth?.78:.71)*rise,t+i*.28,strength,prism);
        const lens=stage.gem('mainPrism'+i,prism,.30*rise,t+i,spectra[i%7],true);
        lens.scale.z*=.65+unfurl*.37;
        if(!frozen){
          const local=spectra[i%7],intensity=rise*(fifth?.53:.67);
          stage.beam('towerPath'+i,lamp,prism,.19,local,t,intensity);
          stage.beam('refraction'+i,prism,turn,.23+unfurl*.13,i%3?local:white,t,intensity,unfurl);
        }
        if(density>.48&&fifth&&t>3.6&&t<4.8){
          const q=ease((t-3.6)/1.2),item=prism.clone().lerp(goal,q).add(V(0,Math.sin(q*Math.PI)*.75,0));
          const weapon=stage.gem('spectrum'+i,item,.23*tail,t+i,spectra[i%7],true);
          weapon.scale.y*=1+(i%3)*.76;
        }
      }else{
        const basin=stage.basin('island'+i,p,(fifth?.67:.60)*rise,t+i*.21,unfurl*.74+finish*.19);
        stage.strand('feedingNetwork'+i,basin,central,i,t,.051,fern,rise*.31,spread);
        const exit=at(mark??c,.48),flow=t;
        stage.strand('spill'+i,basin,exit,i+37,flow,.038,gold,rise*.27,spread);
        if(t>=.8){
          const direction=exit.clone().sub(basin);
          for(let j=0;j<(density>.65?8:4);j++){
            const q=(flow*.83+j*.156)%1;
            const dr=basin.clone().addScaledVector(direction,q);
            dr.x+=Math.sin(q*9+i)*.18;
            this.particles.draw(2,dr,.046+rise*.043,q*9, j%3?fern:gold);
          }
        }
      }
    }
    if(fifth&&grow>.05){
      if(light){
        const tower=stage.tower('solarCrown',central.clone().setY(.34),1.19*grow*tail,t,.84,origin);
        stage.glow('sun',tower,1.75+unfurl*.87,white,(.38+unfurl*.21)*tail);
      }else stage.basin('worldBasin',central.clone().add(V(0,-.48,0)),1.50*spread*tail,t,unfurl*.87+finish*.11);
      if(enemyMarks.length&&t>=4.68)for(const mark of enemyMarks){
        if(age>=s.verdict-1e-8)continue;
        const build=ease((t-4.68)/1.0),floor=at(mark,.19),head=at(mark,1.11+build*.63);
        if(light){
          const lens=stage.gem('targetLens'+mark.id,head,.37*build,t,gold,true);
          lens.scale.y*=.31;
          stage.beam('targetFocus'+mark.id,head,floor,.11+finish*.13,white,t,(.22+finish*.51)*build,1);
          stage.ground('aimMark'+mark.id,floor,.55,.44,t,build*.58,true);
        }else{
          const root=stage.basin('targetRoot'+mark.id,floor,.60*build,t,finish*.68);
          for(let j=0;j<3;j++){
            const a=j*TAU/3+mark.id;
            stage.strand('grasp'+mark.id+'-'+j,root,head.clone().add(V(Math.cos(a)*.39,0,Math.sin(a)*.39)),
              j+mark.id,t,.041,fern,.51*build,build);
          }
        }
      }
    }
    if(age>=strikeAt&&tail>.03)stage.ground('ending',central,7.22,4.89,age-strikeAt,tail*.57,light);
  }
  update(b){
    this.used=new Set();this.particles.reset();
    const density=this.world.reduced||this.world.quality==='still'?.27:this.world.quality==='light'?.61:1;
    const active=b.units.filter(u=>SUPPORT_PLANTS.includes(u.skill?.kind));
    this.casting=active.length>0;
    const beacon=active.reduce((best,u)=>u.skill.kind===PLANTERN&&(!best||u.skill.star>best.star)?u.skill:best,null);
    const age=beacon?b.time-beacon.start:0;
    this.lamp.intensity=beacon?density*(4+beacon.star)*ease(age/.4)*(1-ease((b.time-beacon.end+.4)/.4)):0;
    if(beacon)this.lamp.position.copy(this.origin(beacon)).add(V(Math.sin(age*1.9)*.65,.8,Math.cos(age*1.9)*.44));
    for(const {root,shadow} of this.world.actors.entries.values()){
      const dx=root.position.x-this.lamp.position.x,dz=root.position.z-this.lamp.position.z;
      const push=this.lamp.intensity*.045*Math.max(0,1-Math.hypot(dx,dz)/4.2);
      shadow.position.x=dx*push;shadow.position.z=dz*push;
    }
    for(const u of active){
      const c=u.skill,s=SUPPORT_SPECS[c.kind][c.star-1];
      this.formation(this.scene('cast'+c.id),b,c,s,b.time-c.start,density*(active.length>1?.70:1));
    }
    for(const [key,e] of this.hits){
      const age=b.time-e.at;
      if(age>1.12){this.hits.delete(key);continue;}
      if(age>=0)this.drawHit(this.scene(key),e,age,density);
    }
    const lit=b.units.filter(u=>u.hp>0&&(isIlluminated(b,u)||statusOf(u,'planternLight',b.time)||u.kind===PLANTERN));
    if(lit.length){
      const stage=this.scene('lit');
      for(const u of lit){
        const friend=Boolean(u.kind),locked=Boolean(u.finaleLock),p=at(u,friend?1.10:.96);
        const entry=this.world.actors.entries.get(u.id);
        if(entry){p.add(entry.sprite.position);if(entry.mount!==entry.root)p.add(entry.mount.position);}
        stage.glow('lit'+u.id,p,friend?.65:.43,gold,(friend?.28:.19)+(locked?.12:0));
      }
    }
    for(const shot of b.projectiles)if(shot.planternLit){
      const stage=this.scene('projectile'+shot.id);
      const progress=clamp(shot.t/(shot.duration||1)),z=laneZ(shot.lane??shot.startLane);
      const p=V(shot.x,.65+(shot.mode==='almanacArc'||shot.mode==='lob'?Math.sin(progress*Math.PI)*1.21:0),z);
      const trail=stage.glow('goldTrail',p,.51,gold,.32);trail.scale.y*=.38;
    }
    this.shards=updateStageFragments(this.shards,b.time);this.bursts.update(b.time,this.world.reduced);
    for(const [key,stage] of this.scenes)if(!this.used.has(key)){stage.dispose();this.scenes.delete(key);}
    this.particles.flush();
  }
  clear(){
    for(const stage of this.scenes.values())stage.dispose();
    for(const shard of this.shards)releaseStage(shard.root);
    this.scenes.clear();this.hits.clear();this.shards=[];this.casting=false;this.lamp.intensity=0;this.particles.reset();this.bursts.clear();
  }
  dispose(){this.clear();this.lamp.removeFromParent();this.particles.dispose();this.bursts.dispose();}
}

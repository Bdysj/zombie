import * as T from './three.js';
import {laneZ,seededRandom} from './config.js';
import {makeGlow} from './visuals.js';
import {MergeAudio} from './merge-audio.js';
import {elementPalette,elementSculpture,mergeElement} from './merge-vfx-elements.js';
import {beamMaterial,groundMaterial,mergeLight,orbitMaterial,pressureMaterial,spriteEnergy,starGeometry,
  starReflections,streamMaterial} from './merge-vfx-materials.js';

const TAU=Math.PI*2;
const GOLD=0xffc45d, WHITE=0xffffe3, PURPLE=0xa271ff, VIOLET=0x593798;
const RANKS={
  2:{life:.6, gather:.29, hit:.30, settle:.43, streams:1, rings:1, intake:25, spray:23, radius:1.2},
  3:{life:1, gather:.40, hit:.55, settle:.73, streams:2, rings:2, intake:64, spray:74, radius:1.65},
  4:{life:2, gather:.47, hit:1, settle:1.5, streams:3, rings:3, intake:146, spray:161, radius:2.15},
  5:{life:3.2, gather:.83, hit:2, settle:2.6, streams:4, rings:3, intake:276, spray:322, radius:2.65},
};
export const MERGE_DURATION=Object.freeze(Object.fromEntries(Object.entries(RANKS).map(([star,spec])=>[star,spec.life])));

const QUALITY={
  full:{particles:1, rings:3, streams:4, shake:1},
  light:{particles:.57, rings:3, streams:3, shake:.56},
  still:{particles:.23, rings:2, streams:2, shake:0}
};

const clamp=T.MathUtils.clamp, mix=T.MathUtils.lerp, smooth=T.MathUtils.smoothstep;
const fraction=(value,start,end)=>clamp((value-start)/(end-start),0,1);
const fade=(age,start,end)=>1-smooth(age,start,end);
const ease=t=>1-(1-t)**3;
const liftWave=(time, hit, settle, end)=>smooth(time,0,hit*.88)*fade(time,settle,end);
const ramp=(time,start,peak,end)=>smooth(time,start,peak)*fade(time,peak,end);
const point=(x,y,z)=>new T.Vector3(x,y,z);

function mesh(parent,geometry,material,bloom){
  const object=new T.Mesh(geometry,material);
  parent.add(object);
  if(bloom)bloom.mark(object);
  return object;
}

function opacity(object,value){
  object.visible=value>.003;
  if(object.material.uniforms?.alpha)object.material.uniforms.alpha.value=value;
  else object.material.opacity=value;
}

function tubeGeometry(points,radius=.02,segments=48,closed=false){
  return new T.TubeGeometry(new T.CatmullRomCurve3(points,closed),segments,radius,5,closed);
}

function flightGeometry(index){
  return tubeGeometry(Array.from({length:30},(_,i)=>{
    const t=i/29,envelope=Math.sin(Math.PI*t),angle=t*TAU*1.75+index*TAU/4;
    return point(t,.46+t*.36+envelope*(.57+Math.cos(angle)*.13),envelope*Math.sin(angle)*.19);
  }),index===0?.039:.024,56);
}

function crownGeometry(){
  const path=Array.from({length:80},(_,i)=>{
    const angle=TAU*i/80, prong=(.5+.5*Math.cos(angle*5))**4;
    const radius=.95+prong*.17;
    return point(Math.cos(angle)*radius,prong*.37,Math.sin(angle)*radius);
  });
  return tubeGeometry(path,.045,86,true);
}

function flakeGeometry(){
  const group=new T.Shape();
  for(let i=0;i<24;i++){
    const theta=i*TAU/24;
    const radius=i%4===0?1:i%2?.29:.53;
    const x=Math.cos(theta)*radius, y=Math.sin(theta)*radius;
    if(i===0)group.moveTo(x,y);else group.lineTo(x,y);
  }
  group.closePath();
  return new T.ShapeGeometry(group);
}

class ParticlePool {
  constructor(world,geometry,reflections){
    this.scene=world.scene;
    this.dummy=new T.Object3D();
    this.color=new T.Color();
    const additive=()=>mergeLight(0xffffff,.83);
    const metallic=(roughness,metalness)=>new T.MeshStandardMaterial({
      roughness,metalness,envMap:reflections,envMapIntensity:1.1,emissive:0xb29355,emissiveIntensity:.13
    });
    const specs={
      spark:[geometry.spark,additive(),1700,true],
      crystal:[geometry.crystal,metallic(.3,.62),1000,true],
      rock:[geometry.rock,metallic(.89,.19),520,false],
      bubble:[geometry.orb,new T.MeshBasicMaterial({color:0xffffff,wireframe:true,transparent:true,opacity:.42,depthWrite:false}),400,false],
      drop:[geometry.orb,additive(),440,true],
      flake:[geometry.flake,additive(),380,true],
      leaf:[geometry.leaf,additive(),440,true],
    };
    this.batches=Object.fromEntries(Object.entries(specs).map(([name,[geo,mat,capacity,lit]])=>{
      const instanced=new T.InstancedMesh(geo,mat,capacity);
      instanced.name='merge-particles-'+name;
      instanced.instanceMatrix.setUsage(T.DynamicDrawUsage);
      // Allocate colors before the first bloom render so the shader variant stays stable.
      instanced.setColorAt(0,this.color.setHex(0xffffff));
      instanced.instanceColor.setUsage(T.DynamicDrawUsage);
      instanced.frustumCulled=false;
      instanced.visible=false;
      instanced.count=0;
      if(lit)world.bloom.mark(instanced);
      this.scene.add(instanced);
      return [name,{mesh:instanced,used:0,capacity}];
    }));
  }
  begin(){for(const batch of Object.values(this.batches))batch.used=0;}
  put(kind,color,x,y,z,size,sx=1,sy=1,sz=1,rotation=0){
    const batch=this.batches[kind];
    if(size<.002||batch.used>=batch.capacity)return;
    const node=this.dummy;
    node.position.set(x,y,z);
    node.rotation.set(rotation*.67,rotation*.91,rotation);
    node.scale.set(sx*size,sy*size,sz*size);
    node.updateMatrix();
    const index=batch.used++;
    batch.mesh.setMatrixAt(index,node.matrix);
    batch.mesh.setColorAt(index,this.color.setHex(color));
  }
  end(){
    for(const {mesh,used} of Object.values(this.batches)){
      mesh.count=used;
      mesh.visible=used>0;
      if(used){
        mesh.instanceMatrix.needsUpdate=true;
        mesh.instanceColor.needsUpdate=true;
      }
    }
  }
  dispose(){
    for(const {mesh} of Object.values(this.batches)){
      mesh.removeFromParent();
      mesh.material.dispose();
      mesh.dispose();
    }
  }
}

function ornament(group,geo,env,color,emissive){
  return mesh(group,geo,new T.MeshPhysicalMaterial({
    color,envMap:env,envMapIntensity:1.65,metalness:.61,roughness:.23,clearcoat:.61,
    emissive,emissiveIntensity:.5,transparent:true,depthWrite:true
  }));
}

function starModel(group,assets,world,white=false,points=5){
  const root=new T.Group();
  const stone=ornament(root,points===5?assets.star:assets.seal4,assets.env,
    white?0xfff9df:GOLD,white?0xffe9a5:0xe58219);
  world.bloom.mark(stone);
  const edge=new T.LineSegments(points===5?assets.edge:assets.edge4,new T.LineBasicMaterial({
    color:white?0xffffe9:0xffdd90,transparent:true,opacity:.7,depthWrite:false,toneMapped:false,
    blending:T.AdditiveBlending
  }));
  root.add(edge);
  world.bloom.mark(edge);
  const halo=makeGlow(world.glow,white?0xffefd4:0xffbf60,2.8,0);
  halo.position.z=-.2;
  root.add(halo);
  world.bloom.mark(halo);
  group.add(root);
  return {root,stone,edge,halo};
}

function starOpacity(star,alpha,shine=1){
  star.root.visible=alpha>.005;
  star.stone.material.opacity=alpha;
  star.stone.material.emissiveIntensity=.22+shine*.47;
  star.edge.material.opacity=alpha*Math.min(1,.61+shine*.17);
  star.halo.material.opacity=alpha*(.10+shine*.15);
}

function lightning(group,capacity,bloom){
  const buffer=new T.BufferAttribute(new Float32Array(capacity*6),3);
  buffer.setUsage(T.DynamicDrawUsage);
  const geo=new T.BufferGeometry().setAttribute('position',buffer);
  const line=new T.LineSegments(geo,new T.LineBasicMaterial({color:0xffefba,transparent:true,
    opacity:0,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending}));
  line.frustumCulled=false;
  group.add(line);
  bloom.mark(line);
  return line;
}

function showLightning(line,paths,time,alpha){
  opacity(line,alpha);
  if(!line.visible)return;
  const buffer=line.geometry.attributes.position;
  const flicker=Math.floor(time*24);
  let index=0;
  const segment=(ax,ay,az,bx,by,bz)=>{
    buffer.setXYZ(index++,ax,ay,az);
    buffer.setXYZ(index++,bx,by,bz);
  };
  for(const [path,[start,end]] of paths.entries()){
    let ax=start.x,ay=start.y,az=start.z;
    for(let i=1;i<=6;i++){
      const t=i/6,envelope=Math.sin(Math.PI*t);
      const jitter=envelope*Math.sin(i*12.9+path*47+flicker*9.17)*.17;
      const bx=mix(start.x,end.x,t)+jitter, by=mix(start.y,end.y,t)+jitter*.65;
      const bz=mix(start.z,end.z,t)-jitter*.73;
      segment(ax,ay,az,bx,by,bz);
      if(i===2||i===4)segment(bx,by,bz,bx+jitter*2+.08,by+.14,bz-jitter*.94);
      ax=bx;ay=by;az=bz;
    }
  }
  line.geometry.setDrawRange(0,index);
  buffer.needsUpdate=true;
}

class MergeShow{
  constructor(assets,world,star,element){
    this.assets=assets;
    this.world=world;
    this.star=star;
    this.spec=RANKS[star];
    this.element=element;
    this.palette=elementPalette(element);
    const {bloom}=world;
    this.root=new T.Group();
    this.root.name='merge-to-'+star;
    const color=star===5?WHITE:GOLD;
    const accent=star>=4?PURPLE:0xb0f382;
    this.paths=new T.Group();
    this.root.add(this.paths);
    this.streams=assets.flights.slice(0,this.spec.streams).map((geo,i)=>mesh(this.paths,geo,
      streamMaterial(i%2?this.palette.colors[i%3]:color),bloom));

    this.rings=Array.from({length:this.spec.rings},(_,i)=>this.ground(0,i%2?accent:color,
      i===0?GOLD:this.palette.colors[i%3],i*.023+.12));
    this.waves=Array.from({length:star>=4?3:1},(_,i)=>this.ground(2,i%2?accent:color,accent,.109+i*.009));
    this.landing=this.ground(2,star>=4?GOLD:color,accent,.122);
    this.stars=Array.from({length:star},(_,i)=>starModel(this.root,assets,world,star===5&&i===4));
    this.spot=makeGlow(world.glow,color,1,0);
    this.root.add(this.spot);
    this.body=new T.Mesh(assets.spritePlane,spriteEnergy());
    this.body.renderOrder=13;
    this.body.raycast=()=>{};
    this.afterimages=star>=4&&element==='assassin'?[-1,1].map(side=>{
      const echo=new T.Mesh(assets.spritePlane,spriteEnergy());
      echo.material.uniforms.source.value=-1;
      echo.material.uniforms.tint.value.setHex(0xbc315d);
      echo.userData.side=side;
      echo.renderOrder=11;
      echo.raycast=()=>{};
      return echo;
    }):[];

    if(star>=4)this.buildForging(color,accent);
    if(star===5)this.buildCrown();
  }

  ground(mode,primary,secondary,y){
    const field=mesh(this.root,this.assets.surface,groundMaterial(mode,primary,secondary));
    field.rotation.x=-Math.PI/2;
    field.position.y=y;
    field.renderOrder=mode===1?1:2;
    return field;
  }

  buildForging(color,accent){
    const {assets,world}=this;
    const {bloom}=world;
    this.haze=this.ground(1,this.star===5?0x141043:0x392056,this.star===5?0x55429a:0x7c4494,.105);
    this.crystals=Array.from({length:this.star===4?6:10},(_,i)=>{
      const crystal=ornament(this.root,assets.crystal,assets.env,i%3===0?color:this.palette.colors[i%3],accent);
      crystal.material.depthWrite=false;
      bloom.mark(crystal);
      return crystal;
    });
    this.column=mesh(this.root,assets.beam,beamMaterial(this.star===5?0xeee4ff:0x9d67ff,accent));
    this.column2=mesh(this.root,assets.beam,beamMaterial(this.star===5?WHITE:0xffcf76,accent),bloom);
    this.shells=Array.from({length:3},(_,i)=>mesh(this.root,assets.orb,
      pressureMaterial(i===1?accent:color,this.palette.colors[i])));
    this.sculpture=elementSculpture(this.element,bloom);
    this.root.add(this.sculpture);
    this.crest=starModel(this.root,assets,world,this.star===5,this.star);
    this.crest.stone.material.depthWrite=false;
    this.crest.stone.renderOrder=0;
    this.spokes=lightning(this.root,48,bloom);
    this.core=point(0,2.65,0);
    this.flare=makeGlow(world.glow,accent,1,0);
    this.root.add(this.flare);
    this.ribbons=assets.rays.map((geometry,i)=>mesh(this.root,geometry,
      mergeLight(i%3===0?PURPLE:i%2?GOLD:color),bloom));
  }

  buildCrown(){
    const {assets,world}=this;
    const {bloom}=world;
    this.orbits=Array.from({length:3},(_,i)=>mesh(this.root,assets.orbit,
      orbitMaterial(i===1?0xcbabff:GOLD),bloom));
    this.satellites=Array.from({length:4},()=>mesh(this.root,assets.orbit,mergeLight(0xffe5ac),bloom));
    this.planets=Array.from({length:4},(_,i)=>ornament(this.root,assets.orb,assets.env,
      [0xffd582,0x9b94ff,0xb5f5ff,0xffabe2][i],0x604eac));
    this.crown=new T.Group();
    this.root.add(this.crown);
    const band=ornament(this.crown,assets.crown,assets.env,GOLD,0xffc474);
    bloom.mark(band);
    const inlay=mesh(this.crown,assets.orbit,mergeLight(0xfff2bf),bloom);
    inlay.rotation.x=-Math.PI/2;
    inlay.scale.setScalar(.91);
    for(let i=0;i<10;i++){
      const a=TAU*i/10;
      const jewel=ornament(this.crown,assets.crystal,assets.env,i%2?WHITE:this.palette.colors[1],GOLD);
      jewel.position.set(Math.cos(a)*1.03,i%2?.14:.48,Math.sin(a)*1.03);
      jewel.scale.set(.083,i%2?.18:.26,.083);
      jewel.rotation.set(.21,a,Math.cos(a)*.34);
      bloom.mark(jewel);
    }
    this.crownEcho=mesh(this.root,assets.crown,mergeLight(GOLD),bloom);
    this.crownEcho.scale.setScalar(.84);
  }

  start(event,target,source){
    Object.assign(this,{id:event.id,team:event.team,x:event.x,lane:event.lane,age:-.0001,source:null});
    this.root.position.set(event.x,0,laneZ(event.lane));
    this.baseHead=target?.level.position.y??1.45;
    const {scene,camera}=this.world;
    const projectionY=height=>point(event.x,height,this.root.position.z).applyMatrix4(scene.matrixWorld).project(camera).y;
    const floor=projectionY(0), ceiling=(.89-floor)/Math.max(.08,projectionY(1)-floor);
    const clearance=[0,0,2.35,2.91,3.48,4.68][this.star];
    this.skyScale=clamp((ceiling-this.baseHead)/Math.max(.38,clearance-this.baseHead),.39,1);
    this.labelLift=0;
    const deltaX=(event.fromX??event.x)-event.x;
    const deltaZ=laneZ(event.fromLane??event.lane)-laneZ(event.lane);
    this.from=point(deltaX,0,deltaZ);
    if(this.from.lengthSq()<.025)this.from.set((event.team==='zombies'?-1:1)*-.80,0,.34);
    this.paths.position.copy(this.from);
    this.paths.rotation.y=-Math.atan2(-this.from.z,-this.from.x);
    this.paths.scale.x=this.from.length();
    this.seed=(Math.imul(event.id,225509)+Math.imul(this.star,69263)+Math.round(event.x*923))>>>0;
    const rng=seededRandom(this.seed);
    this.random=Array.from({length:Math.max(this.spec.intake,this.spec.spray)},()=>{
      return [rng(),rng(),rng(),rng(),rng(),rng(),rng(),rng()];
    });
    if(source?.sprite.material.map&&!source.model3d){
      const {sprite,root}=source;
      const ghost=mesh(this.root,sprite.geometry.clone(),spriteEnergy(true));
      ghost.position.copy(root.position).sub(this.root.position).add(sprite.position);
      if(sprite.parent!==root)ghost.position.add(sprite.parent.position);
      ghost.quaternion.copy(root.quaternion).multiply(sprite.quaternion);
      ghost.scale.copy(sprite.scale);
      ghost.renderOrder=5;
      ghost.material.uniforms.atlas.value=sprite.material.map;
      refreshAtlasSource(ghost);
      ghost.material.uniforms.tint.value.setHex(this.palette.colors[0]);
      this.source=ghost;
    }
    this.world.scene.add(this.root);
  }

  update(age,quality,reduced){
    const {star,spec}=this;
    const t=star===5&&age<spec.hit?Math.min(age,1.80):age;
    const charge=smooth(t,.02,spec.gather);
    const gather=fraction(t,0,spec.gather);
    const settle=smooth(age,spec.settle,spec.life);
    const end=fade(age,spec.life-.14,spec.life);
    const release=ramp(age,spec.hit,spec.hit+.055,star===5?2.66:spec.life-.14);
    this.labelLift=star===2?0:liftWave(t,spec.hit,spec.settle,spec.life)*(star===3?.28:star===4?.55:.86)*(reduced?.24:1);
    this.paths.visible=gather<1;
    for(const [i,strand] of this.streams.entries()){
      strand.visible=i<quality.streams&&gather<1;
      strand.material.uniforms.head.value=ease(gather)*1.12-i*.055;
      strand.material.uniforms.alpha.value=ramp(gather,0,.19,1)*(reduced?.65:1);
    }
    if(this.source){
      const p=fraction(age,0,star===5?.20:star===4?.39:spec.gather*.83);
      this.source.visible=p<1;
      this.source.material.uniforms.cut.value=p*1.24-.12;
      this.source.material.uniforms.alpha.value=1-p*.52;
    }
    this.drawGround(t,age,quality);
    this.drawStars(t,age,settle,end,reduced);
    const spot=star===2?ramp(age,.14,.27,.53)*.68:.14*charge*end+release*.29;
    opacity(this.spot,spot);
    this.spot.position.set(0,.62+this.labelLift,0);
    this.spot.scale.setScalar(.96+release*(star*.32));
    if(star>=4)this.drawForging(t,age,settle,release,end,quality,reduced);
    if(star===5)this.drawCrown(t,age,settle,quality,reduced);
  }

  sky(y){return y<=this.baseHead?y:this.baseHead+(y-this.baseHead)*this.skyScale;}

  drawGround(t,age,quality){
    const {spec,star}=this;
    for(const [i,ring] of this.rings.entries()){
      const start=i*.12, middle=star>=4?.49:.24;
      const alpha=smooth(t,start,start+middle)*fade(age,spec.settle,spec.life);
      const r=.86+i*.48+smooth(t,0,spec.hit)*(star>=4?.47:.21);
      opacity(ring,i<quality.rings?alpha*(i===0?.80:.63):0);
      ring.scale.setScalar(r);
      ring.rotation.z=t*(i%2?-1:1)*(1.9+i*.48);
      ring.material.uniforms.clock.value=t*(i%2?-1:1);
      ring.material.uniforms.band.value=.72-i*.06;
    }
    for(const [i,wave] of this.waves.entries()){
      const raw=(age-spec.hit-i*.074)/(star===2?.27:star===3?.39:.53);
      const k=clamp(raw,0,1);
      opacity(wave,raw<0?0:(1-k)**1.4*.78);
      wave.scale.setScalar(.38+ease(k)*(spec.radius+i*.18));
      wave.material.uniforms.clock.value=age*1.8+i;
      wave.material.uniforms.band.value=.54+k*.20;
    }
    const land=fraction(age,spec.settle,spec.life);
    opacity(this.landing,land>0?Math.sin(Math.PI*land)*.56:0);
    this.landing.scale.setScalar(.51+land*(star===5?2.95:1.65));
    this.landing.material.uniforms.clock.value=t;
    if(this.haze){
      const p=smooth(t,0,star===5?.53:.35);
      this.haze.scale.setScalar(.47+p*(star===5?3.52:2.48)+land*.65);
      this.haze.rotation.z=t*.39;
      this.haze.material.uniforms.clock.value=t;
      opacity(this.haze,p*fade(age,spec.settle,spec.life)*(star===5?.82:.5));
    }
  }

  drawStars(t,age,settle,end,reduced){
    const {star,spec,baseHead}=this;
    const badge=baseHead+.05;
    for(const [i,item] of this.stars.entries()){
      const offset=i-(star-1)/2;
      const angle=i*TAU/star;
      const isNew=i===star-1;
      let x=0,y=badge,z=0, size=.18, reveal=0;
      if(star===2){
        reveal=smooth(t,.12+i*.04,.24+i*.05);
        x=offset*.33;
        y=badge+.20+Math.sin(fraction(t,.13,spec.life)*Math.PI)*.40;
        size=.19;
      }else if(star===3){
        const a=angle+ease(fraction(t,.18,.79))*TAU;
        reveal=smooth(t,.13+i*.065,.23+i*.085);
        x=Math.cos(a)*.72;
        y=badge+.44+Math.sin(a)*.16+this.labelLift*.38;
        z=Math.sin(a)*.55;
        size=.22;
      }else if(star===4){
        const expansion=smooth(t,.95,1.12), a=angle+t*(2.3+expansion*2);
        reveal=isNew?smooth(t,.62,1.00):smooth(t,.06+i*.07,.34+i*.06);
        const radius=isNew?.17+expansion*.88:.76+expansion*.30;
        x=Math.cos(a)*radius;
        y=badge+.58+Math.sin(a)*.17+this.labelLift*.48+expansion*.17;
        z=Math.sin(a)*radius*.76;
        size=.25+(isNew?.05:0);
      }else{
        const crown=smooth(t,1.18,1.84);
        const fall=smooth(age,2,2.58);
        const expand=ramp(age,2,2.22,2.62);
        const a=i*TAU/4+t*(3.4+crown*2.4);
        reveal=isNew?smooth(t,.55,1.28):smooth(t,.07+i*.04,.37+i*.04);
        const radius=mix(.94,1.09,crown)+expand*.67;
        x=isNew?0:Math.cos(a)*radius;
        z=isNew?0:Math.sin(a)*radius*.72;
        y=badge+.70+this.labelLift*.5+(isNew?crown*.93:Math.sin(a)*.39+crown*.7)-fall*.81;
        size=isNew?.09+smooth(t,.64,1.84)*.58:.27+expand*.043;
      }
      const position=item.root.position;
      const alignment=reduced?Math.max(.48,settle):settle;
      position.set(mix(x,offset*(star===5?.29:.26),alignment),mix(this.sky(y),badge,alignment),mix(z,.12,alignment));
      item.root.scale.setScalar(Math.max(.01,size*mix(.65,1,reveal)*mix(1,.68,alignment)));
      item.root.quaternion.copy(this.world.camera.quaternion);
      if(!reduced){
        item.root.rotateY(Math.sin(t*(star===2?9:6.4)+i*.91)*.57*(1-settle));
        item.root.rotateZ(Math.sin(t*3.1+i)*.15*(1-settle));
      }
      const flare=ramp(age,spec.hit,spec.hit+.043,spec.hit+.27);
      starOpacity(item,reveal*end,.75+flare*1.45);
    }
  }

  drawForging(t,age,settle,release,end,quality,reduced){
    const {star,spec}=this;
    const five=star===5;
    const form=smooth(t,five?.38:.28,five?.74:.57);
    const merge=smooth(t,five?1.27:.64,five?1.8:1.02);
    const visibleCrystals=form*fade(age,spec.hit-.028,spec.hit+.09);
    for(const [i,crystal] of this.crystals.entries()){
      const angle=i*TAU/this.crystals.length+t*(five?2.5:5.4);
      const radius=(five?1.45:1.04)*(1-merge*(five?.26:.73));
      crystal.position.set(Math.cos(angle)*radius,
        this.sky(mix(.65+form*.47+Math.sin(angle*2)*.30,five?2.65:this.baseHead+1.06,merge)),Math.sin(angle)*radius);
      const size=(five?.20:.17)*form*(1-merge*.31);
      crystal.scale.set(size,(five?2.57:2.34)*size,size);
      crystal.rotation.set(angle*.41,t*4+i,angle*.31);
      crystal.material.transmission=five&&quality===QUALITY.full&&i%3===1?.38:0;
      crystal.material.thickness=.16;
      opacity(crystal,visibleCrystals*(i>=6&&quality===QUALITY.still?0:.86));
    }
    const glow=release*(five?.34:.32);
    for(const [i,column] of [this.column,this.column2].entries()){
      const height=(five?5.3:4.3)*(1-i*.14);
      column.position.set(0,height/2-(five?.25:.05),-.47-i*.13);
      const radius=(five?.57:.49)*(1-i*.64)+release*.11;
      column.scale.set(radius,height,radius);
      column.rotation.y=t*(i%2?-1:1)*2.8;
      column.material.uniforms.clock.value=t;
      opacity(column,glow*(i===0?1:.65));
    }
    for(const [i,shell] of this.shells.entries()){
      const k=(age-spec.hit-i*.073)/(five?.60:.52);
      const r=.31+ease(clamp(k,0,1))*(five?2.22:1.59);
      shell.scale.set(r,r*.79,r);
      shell.position.y=five?1.18:.84;
      shell.material.uniforms.clock.value=t*1.4+i;
      shell.material.uniforms.hasScene.value=false;
      opacity(shell,k<0||k>1?0:(1-k)**1.6*(i===2?.22:.36)*(quality===QUALITY.still?.65:1));
    }
    const echo=ramp(age,spec.hit,spec.hit+.12,spec.life);
    this.crest.root.position.set(0,.95+(five?1.12:.65),-.81);
    this.crest.root.scale.setScalar((five?1.43:1.06)*(.83+echo*.21));
    this.crest.root.quaternion.copy(this.world.camera.quaternion);
    this.crest.root.rotateZ(t*.18);
    starOpacity(this.crest,echo*(five?.25:.24),.42);
    this.flare.position.set(0,.46+this.labelLift,0);
    this.flare.scale.setScalar((five?3.35:2.25)*(.78+release*.30));
    opacity(this.flare,release*(five?.25:.19));
    const elementAlpha=(form*.23+release*.37+echo*.10)*end*(quality===QUALITY.still?.66:1);
    this.sculpture.visible=elementAlpha>.004;
    this.sculpture.rotation.y=reduced?0:t*.50;
    this.sculpture.scale.setScalar((five?1.13:.83)*(1+release*.16));
    if(this.sculpture.visible)this.sculpture.traverse(node=>{
      if(node.material)node.material.opacity=node.userData.opacity*elementAlpha;
    });

    const casting=ramp(t,five?.46:.38,five?1.18:.82,five?2.02:1.03);
    this.core.set(0,five?this.stars[4].root.position.y:this.sky(this.baseHead+1.02),0);
    const active=this.stars.slice(0,star-1).map(item=>item.root.position);
    const paths=active.map((p,i)=>[p,i%2===0&&!five?active[(i+1)%active.length]:this.core]);
    showLightning(this.spokes,paths,t,casting*(reduced?.33:.73)*(1-settle));
    for(const [i,ribbon] of this.ribbons.entries()){
      const theta=five?(i%5)*TAU/5+i*.11:i*TAU/this.ribbons.length;
      const p=fraction(age,spec.hit+i*.012,spec.hit+(five?.76:.63));
      const r=(.78+p*.85)*(five?1:.79);
      ribbon.position.set(Math.cos(theta)*p*.42,1.07+this.labelLift,Math.sin(theta)*p*.42);
      ribbon.rotation.set(.28*Math.sin(i),-theta+t*.35,.27*Math.sin(i*1.8)+.12);
      ribbon.scale.set(r,r*.83,r);
      opacity(ribbon,(i<(quality===QUALITY.still?5:quality===QUALITY.light?10:15)?1:0)*
        ramp(p,0,.20,1)*(.75+release*.2)*end);
    }
  }

  drawCrown(t,age,settle,quality,reduced){
    const assemble=smooth(t,1.24,1.82),lower=smooth(age,2,2.62);
    const starSplit=fade(age,2.04,2.43),swirl=smooth(t,.29,.69)*(1-settle);
    const steps=quality===QUALITY.still?2:3;
    for(const [i,orbit] of this.orbits.entries()){
      const radius=(2.46-i*.3)*(1-assemble*.46);
      const fracture=fraction(age,2+i*.053,2.41+i*.051);
      orbit.position.y=this.sky(1.78+i*.62);
      orbit.rotation.set(1.12-i*.43,t*(i%2?-.74:.59)+i*.64,i*.71+t*.35);
      orbit.scale.setScalar(radius*(1+fracture*.31));
      orbit.material.uniforms.fracture.value=fracture;
      opacity(orbit,i<steps?swirl*(1-fracture)*(.54-i*.10):0);
    }
    for(const [i,satellite] of this.satellites.entries()){
      satellite.position.copy(this.stars[i].root.position);
      satellite.rotation.set(t*2.1+i,t*1.3+i*.9,t*(i%2?1:-1)*.75);
      satellite.scale.setScalar(.35+assemble*.08);
      opacity(satellite,swirl*starSplit*(quality===QUALITY.still?.35:.75));
      const a=i*TAU/4+t*.76;
      const planet=this.planets[i];
      planet.position.set(Math.cos(a)*(1.72+Math.sin(i)*.31),this.sky(1.87+i*.27),Math.sin(a)*1.05);
      planet.scale.setScalar(.09+i*.012);
      opacity(planet,swirl*starSplit*.85);
    }
    this.crown.position.set(0,mix(this.sky(this.baseHead+1.75),.97,lower),0);
    this.crown.rotation.y=t*(reduced?.55:2.1);
    this.crown.scale.setScalar((.70+assemble*.55)*(1-lower*.42)*mix(.74,1,this.skyScale));
    const crownAlpha=assemble*fade(age,2.39,2.64);
    this.crown.visible=crownAlpha>.004;
    for(const jewel of this.crown.children)jewel.material.opacity=crownAlpha*.91;
    this.crownEcho.position.set(0,1.83,-.64);
    this.crownEcho.rotation.y=t*.41;
    opacity(this.crownEcho,ramp(age,2.51,2.69,3.19)*.42);
  }

  particles(pool,quality,multiplier){
    const {age,star,spec,palette,from}=this;
    const frozen=star===5&&age<2?Math.min(age,1.8):age;
    const intake=Math.round(spec.intake*quality.particles*multiplier);
    const spray=Math.round(spec.spray*quality.particles*multiplier);
    const sourceTint=this.team==='zombies'?GOLD:0xa4ff86;
    const landscape=star>=4?Math.round((star===5?38:25)*quality.particles*multiplier):0;
    for(let i=0;i<intake;i++){
      const [r,h,turn,d,color,speed,rot]=this.random[i];
      const p=fraction(frozen,h*spec.gather*.42,spec.gather*(.77+speed*.22));
      if(p<=0||p>=1)continue;
      const a=turn*TAU+p*TAU*(star===2?.43:1.4);
      const radius=(.12+r*.44)*(1-p);
      const arc=Math.sin(p*Math.PI)*(.27+h*(star>=4?1.16:.64));
      const x=from.x*(1-p)+Math.cos(a)*radius;
      const y=.12+h*.86*(1-p)+p*(.83+this.labelLift*.45)+arc;
      const z=from.z*(1-p)+Math.sin(a)*radius;
      const shape=star>=4&&i%3===0?'crystal':i%7===0?palette.particle:'spark';
      const tone=i%4===0?sourceTint:i%3===0?palette.colors[i%3]:(star===5?WHITE:GOLD);
      const size=(.026+d*(star>=4?.065:.043))*(1-p*.66);
      pool.put(shape,tone,x+this.x,y,z+this.root.position.z,size,1,.92+color*.65,.82,rot+p*12);
    }
    if(age<spec.hit&&landscape){
      for(let i=0;i<landscape;i++){
        const [r,h,turn,d,color,speed,rot]=this.random[i];
        const a=turn*TAU+frozen*(star===5?.86:1.23);
        const distance=.30+r*(star===5?1.44:.98);
        const rise=smooth(frozen,.08+d*.2,spec.hit*.78);
        const kind=i%3===0?'leaf':i%3===1?'rock':'crystal';
        pool.put(kind,kind==='rock'?0x705e69:palette.colors[i%3],
          this.x+Math.cos(a)*distance,.1+rise*(.27+h*1.78),this.root.position.z+Math.sin(a)*distance,
          (.027+speed*.087)*rise,1,.71+d*.7,1,rot+frozen*(.7+color*1.1));
      }
    }
    if(star===5&&frozen>.39&&age<2){
      const meteors=Math.round(74*quality.particles*multiplier);
      const sky=smooth(frozen,.38,.66);
      for(let i=0;i<meteors;i++){
        const [r,h,turn,d,color,speed]=this.random[i];
        const travel=(frozen*(1.16+speed*1.3)+r)%1;
        const a=turn*TAU+travel*1.4, radius=(1.15+d*1.25)*(1-travel*.53);
        const visible=sky*Math.sin(travel*Math.PI);
        pool.put('spark',i%5===0?[0xacbbff,0xffa4dd,0xa5ffef][i%3]:i%2===0?GOLD:WHITE,
          this.x+Math.cos(a)*radius,this.sky(1.19+h*2.18+travel*.73),this.root.position.z+Math.sin(a)*radius,
          (.018+color*.024)*visible,1,1.8+speed*3.4,1,a);
      }
    }
    if(star===5&&age>=2){
      const shards=Math.round(76*quality.particles*multiplier);
      for(let i=0;i<shards;i++){
        const [r,h,turn,d,color,speed,rot]=this.random[i], band=i%3;
        const p=fraction(age,2+band*.053+d*.14,2.80+h*.34);
        if(p<=0||p>=1)continue;
        const a=turn*TAU+p*.83;
        const distance=(2.46-band*.30)*.56+ease(p)*(.25+speed*.78);
        const altitude=this.sky(1.64+band*.51+Math.sin(a)*.52)*(1-p*p)+.11;
        pool.put(i%5===0?'spark':'crystal',band===1?0xcfb2ff:i%2?WHITE:GOLD,
          this.x+Math.cos(a)*distance,altitude,this.root.position.z+Math.sin(a)*distance*.72,
          (.026+color*.041)*(1-p)*(.83+r*.35),.66,1.9+h*2.7,.46,rot+p*9.2);
      }
    }
    for(let i=0;i<spray;i++){
      const [r,h,turn,d,color,speed,rot,delay]=this.random[(i*23+13)%this.random.length];
      const start=spec.hit+delay*(star>=4?.16:.037),limit=spec.life-(1-delay)*(star>=4?.067:.026);
      const p=fraction(age,start,limit);
      if(p<=0||p>=1)continue;
      const flurry=star===5&&i%5===0;
      const a=turn*TAU+(flurry?p*4.2:p*.57);
      const distance=.11+ease(p)*spec.radius*(.19+r*.84);
      const loft=(star===5?1.57:star===4?.98:star===3?.52:.32)*Math.sin(p*Math.PI)*(.39+h*.83);
      const fromHigh=(star>=4&&i%6===0?1.82:star>=4?.91:.42)+(flurry?.33:0);
      const y=.115+fromHigh*(1-p*.89)+loft+p*.96*(flurry?1:0);
      const shape=i%4===0?palette.particle:i%7===0&&star>=4?'rock':i%3===0?'crystal':'spark';
      const tint=i%4===0?palette.colors[i%3]:i%7===0&&star>=4?0x8a6a77:
        i%4===1&&star>=4?PURPLE:i%4===2||star===5?WHITE:GOLD;
      const rainbow=star===5&&i%11===0?[0xff96bf,0x8dfce1,0xaebaff,0xffd680][i%4]:tint;
      const stretch=shape==='spark'&&(star===5||i%5===0)?1.4+speed*3.7:1;
      const size=(.025+d*(star>=4?.085:.046))*(1-p)**.72;
      pool.put(shape,rainbow,this.x+Math.cos(a)*distance,y,this.root.position.z+Math.sin(a)*distance,
        size,.8+color*.47,stretch,1,rot+p*(3.6+r*8));
    }
  }

  pose(actor,reduced,rig){
    const modelRoot=actor?.model3d?.root;
    if(!actor||!actor.root.visible||!actor.sprite.visible&&!modelRoot?.visible&&!rig?.visible||actor.dead||actor.data.hp<=0||
      Math.abs(actor.data.x-this.x)>.39||Math.abs(actor.data.lane-this.lane)>.3)return null;
    const {age,star,spec}=this;
    const pulse=fraction(age,spec.hit,star===2?.52:spec.hit+.28);
    const amplitude=star===2?.1:star===3?.19:star===4?.14:.14;
    const elastic=Math.sin(pulse*Math.PI*2.5)*(1-pulse);
    const scale=1+(reduced?0:amplitude*(1.24*elastic));
    const y=this.labelLift;
    const nodes=[modelRoot,actor.ghost3d?.root,actor.sprite,actor.ghost,actor.nutBody,rig].filter(node=>node?.visible);
    const snapshots=nodes.map(node=>({node,y:node.position.y,scale:node.scale.clone(),order:node.renderOrder}));
    const barY=actor.bars.position.y, badge=actor.level.visible;
    for(const {node} of snapshots){
      node.scale.multiplyScalar(scale);
      node.position.y+=y;
      if(star>=4)node.renderOrder=Math.max(12,node.renderOrder);
    }
    actor.bars.position.y+=y;
    actor.level.visible=badge&&age>=spec.life-.045;
    const atlas=!modelRoot?actor.sprite.material.map:null, uniforms=this.body.material.uniforms;
    const gloss=star>=3?smooth(age,.12,.37)*fade(age,spec.settle,spec.life):0;
    if(actor.sprite.visible&&atlas&&gloss>.006){
      this.body.geometry=actor.sprite.geometry;
      uniforms.atlas.value=atlas;
      uniforms.tint.value.setHex(star===5?WHITE:star===3?GOLD:this.palette.colors[0]);
      uniforms.alpha.value=gloss*(star===5?.57:.49);
      uniforms.clock.value=star===5&&age<2?Math.min(age,1.8):age;
      actor.sprite.add(this.body);
    }
    const echo=ramp(age,spec.hit,spec.hit+.10,spec.hit+.54);
    if(!reduced&&actor.sprite.visible&&atlas&&echo>.01){
      for(const image of this.afterimages){
        const side=image.userData.side;
        image.geometry=actor.sprite.geometry;
        image.material.uniforms.atlas.value=atlas;
        image.material.uniforms.alpha.value=echo*.57;
        image.position.set(side*(.43+pulse*.26),.083,-.046);
        image.scale.setScalar(.89);
        image.rotation.z=side*.09;
        actor.sprite.add(image);
      }
    }
    return ()=>{
      for(const overlay of [this.body,...this.afterimages]){
        overlay.removeFromParent();
        overlay.geometry=this.assets.spritePlane;
        overlay.material.uniforms.atlas.value=null;
      }
      for(const {node,y,scale,order} of snapshots){
        node.position.y=y;
        node.scale.copy(scale);
        node.renderOrder=order;
      }
      actor.bars.position.y=barY;
      actor.level.visible=badge;
    };
  }

  returnToPool(){
    this.root.removeFromParent();
    if(this.source){
      this.source.removeFromParent();
      this.source.geometry.dispose();
      this.source.material.dispose();
      this.source=null;
    }
  }
  dispose(){
    this.returnToPool();
    const geometries=new Set();
    this.root.traverse(node=>{
      if(node.material)node.material.dispose();
      if(node.geometry&&!this.assets.shared.has(node.geometry))geometries.add(node.geometry);
    });
    for(const geometry of geometries)geometry.dispose();
    this.body.material.dispose();
    for(const echo of this.afterimages)echo.material.dispose();
  }
}

function sharedAssets(){
  const star=starGeometry(),seal4=starGeometry(4);
  const assets={
    star,seal4,edge:new T.EdgesGeometry(star,33),edge4:new T.EdgesGeometry(seal4,33),
    spark:new T.OctahedronGeometry(1,0),crystal:new T.OctahedronGeometry(1,0),
    rock:new T.DodecahedronGeometry(1,0),orb:new T.SphereGeometry(1,24,15),
    leaf:new T.SphereGeometry(1,8,4).scale(1,.24,.68),
    flake:flakeGeometry(),spritePlane:new T.PlaneGeometry(1,1).translate(0,.5,0),
    surface:new T.PlaneGeometry(2,2),beam:new T.CylinderGeometry(.64,1,1,32,1,true),
    orbit:new T.TorusGeometry(1,.013,5,70),crown:crownGeometry(),
    flights:Array.from({length:4},(_,i)=>flightGeometry(i)),
    rays:Array.from({length:15},(_,i)=>tubeGeometry([
      point(.10,.03,0),point(.63,.31+(i%3)*.21,.15),point(1.02,.80+(i%3)*.26,-.21),
      point(1.42,1+(i%3)*.38,-.04)
    ],i%5===0?.033:.013,24))
  };
  assets.shared=new Set([...Object.values(assets).flat()]);
  assets.env=starReflections();
  return assets;
}

export class MergeVFX{
  constructor(world){
    this.world=world;
    this.assets=sharedAssets();
    this.particles=new ParticlePool(world,this.assets,this.assets.env);
    this.audio=new MergeAudio(world.effects);
    this.shows=new Map();
    this.cache=new Map();
    this.lastSequence=0;
    this.shake=0;
    this.quiet=false;
    this.screenSize=new T.Vector2();
  }

  capture(event){
    if((event.type!=='merge'&&event.type!=='cardEvolve')||!RANKS[event.star])return;
    if(event.seq!==undefined){
      if(event.seq<=this.lastSequence)return;
      this.lastSequence=event.seq;
    }
    const actors=this.world.actors.entries;
    const target=actors.get(event.id),source=actors.get(event.fromId);
    const element=mergeElement(event.card??target?.data?.kind??target?.data?.type??event.kind,event.affinity);
    const replaced=this.shows.get(event.id);
    if(replaced)this.release(replaced);
    const key=event.star+':'+element;
    const show=this.cache.get(key)??new MergeShow(this.assets,this.world,event.star,element);
    this.cache.delete(key);
    this.shows.set(event.id,show);
    show.start({...event,team:event.team??target?.data?.team},target,source);
  }

  get glowing(){return this.shows.size>0;}
  update(dt){
    this.shake=0;
    this.quiet=false;
    const quality=QUALITY[this.world.reduced?'still':this.world.quality]??QUALITY.full;
    const particleFactor=Math.min(1,4/Math.max(1,this.shows.size));
    this.particles.begin();
    for(const show of this.shows.values()){
      const previous=show.age;
      show.age=Math.max(0,show.age+dt);
      if(show.age>=show.spec.life){
        this.release(show);
        continue;
      }
      this.audio.update(show,previous);
      show.update(show.age,quality,this.world.reduced);
      show.particles(this.particles,quality,particleFactor);
      if(show.star>=4){
        const pulse=ramp(show.age,show.spec.hit,show.spec.hit+.035,show.spec.hit+.19);
        this.shake=Math.max(this.shake,pulse*(show.star===5?.082:.045)*quality.shake);
      }
      if(show.star===5&&show.age>=1.8&&show.age<2)this.quiet=true;
    }
    this.particles.end();
  }

  pose(){
    const restores=[];
    for(const show of this.shows.values()){
      const rig=this.world.bobsled?.rigs.get(show.id)?.root;
      const restore=show.pose(this.world.actors.entries.get(show.id),this.world.reduced,rig);
      if(restore)restores.push(restore);
    }
    return ()=>{for(const restore of restores)restore();};
  }

  captureRefraction(renderer,scene,camera){
    if(this.world.reduced||this.world.quality!=='full')return;
    const shells=[];
    for(const show of this.shows.values()){
      if(show.star===5)for(const shell of show.shells)if(shell.visible)shells.push(shell);
    }
    if(!shells.length)return;
    renderer.getDrawingBufferSize(this.screenSize);
    const width=Math.max(1,Math.floor(this.screenSize.x*.4)),height=Math.max(1,Math.floor(this.screenSize.y*.4));
    this.refraction??=new T.WebGLRenderTarget(width,height);
    if(this.refraction.width!==width||this.refraction.height!==height)this.refraction.setSize(width,height);
    const target=renderer.getRenderTarget();
    try{
      for(const shell of shells)shell.visible=false;
      renderer.setRenderTarget(this.refraction);
      renderer.render(scene,camera);
    }finally{
      renderer.setRenderTarget(target);
      for(const shell of shells){
        const uniforms=shell.material.uniforms;
        uniforms.sceneMap.value=this.refraction.texture;
        uniforms.screen.value.copy(this.screenSize);
        uniforms.hasScene.value=true;
        shell.visible=true;
      }
    }
  }

  release(show){
    this.shows.delete(show.id);
    show.returnToPool();
    const key=show.star+':'+show.element;
    if(this.cache.has(key)||this.cache.size>=10)show.dispose();
    else this.cache.set(key,show);
  }
  clear(){
    for(const show of this.shows.values())this.release(show);
    this.particles.begin();
    this.particles.end();
    this.audio.clear();
    this.lastSequence=0;
    this.shake=0;
    this.quiet=false;
  }
  dispose(){
    this.clear();
    for(const show of this.cache.values())show.dispose();
    this.cache.clear();
    this.particles.dispose();
    for(const geometry of this.assets.shared)geometry.dispose();
    this.assets.env.dispose();
    this.refraction?.dispose();
  }
}
import {refreshAtlasSource} from './atlas-sources.js';

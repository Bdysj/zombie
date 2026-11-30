import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {BLOOM,BLOOM_STARS,BLOOM_X,BLOOM_LANE,bloomBombX,bloomEase,bloomProgress,bloomQuality} from './bloom-skill.js';
import {TAU,clamp,groundPoint,mix,releaseMesh} from './melee-visuals.js';
import {BIO_DARK,BIO_GOLD,BIO_GREEN,BIO_PURPLE,BioParticles,bioSkin,bioSurface,bioTrace} from './bloom-bio-materials.js';

const FINALE=BLOOM_STARS[4];
const sceneCenter=new T.Vector3(BLOOM_X,.15,laneZ(BLOOM_LANE));
const radians=T.MathUtils.degToRad;
const envelope=(t,a,b,c)=>bloomEase(t,a,b)*(1-bloomEase(t,b,c));

class ColonyBatch{
  constructor(world,parent,geo,mat,capacity,glow=false){
    this.mesh=new T.InstancedMesh(geo,mat,Math.max(1,capacity));
    this.mesh.count=0;this.mesh.frustumCulled=false;this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.dummy=new T.Object3D();this.count=0;parent.add(this.mesh);
    if(glow)world.bloom.mark(this.mesh);
  }
  add(x,y,z,sx,sy=sx,sz=sx,spin=0,roll=0){
    if(this.count>=this.mesh.instanceMatrix.count||sx<=.005)return;
    const d=this.dummy;
    d.position.set(x,y,z);d.scale.set(sx,sy,sz);d.rotation.set(0,spin,roll);d.updateMatrix();
    this.mesh.setMatrixAt(this.count++,d.matrix);
  }
  finish(time,concentration=1,opacity=1){
    this.mesh.count=this.count;this.count=0;
    this.mesh.instanceMatrix.needsUpdate=true;
    const uniforms=this.mesh.material.uniforms;
    if(uniforms){uniforms.clock.value=time;uniforms.concentration.value=concentration;uniforms.opacity.value=opacity;}
  }
  dispose(){this.mesh.removeFromParent();this.mesh.material.dispose();this.mesh.dispose();}
}

class BioScreen{
  constructor(){
    const target=this.target=new T.WebGLRenderTarget(1,1);
    this.size=new T.Vector2();this.scene=new T.Scene();this.camera=new T.Camera();
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{image:{value:target.texture},level:{value:0},age:{value:0},lens:{value:0}},
      vertexShader:'varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`varying vec2 uv0;uniform sampler2D image;uniform float level,age,lens;
        void main(){
          vec2 p=uv0-.5;float r=length(p*vec2(1.22,1.));
          float rip=cos(r*42.-age*14.)*exp(-abs(r-.28)*11.);
          vec3 c=texture2D(image,uv0+p*rip*lens).rgb;
          float lights=smoothstep(.19,.64,max(c.g,c.b));
          float vignette=smoothstep(.19,.70,r);
          c=mix(c,c*mix(vec3(.83,.91,.69),vec3(.74,.49,.94),vignette)*(.77-vignette*.31),
            level*(1.-lights*.61));
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }`,toneMapped:false,depthWrite:false,depthTest:false}));
    this.quad.frustumCulled=false;this.scene.add(this.quad);
  }
  render(renderer,scene,camera,age,reduced){
    if(age===undefined)return false;
    const u=this.quad.material.uniforms;
    u.age.value=age>=FINALE.hold&&age<FINALE.release?FINALE.hold:age;
    u.level.value=bloomEase(age,.15,1.65)*(1-bloomEase(age,FINALE.returnAt,FINALE.duration))*(reduced?.53:1);
    u.lens.value=reduced?0:envelope(age,FINALE.fusion,FINALE.hold,FINALE.verdict)*.041+
      envelope(age,FINALE.release,5.66,FINALE.returnAt)*.054;
    if(u.level.value+u.lens.value<.001)return false;
    renderer.getDrawingBufferSize(this.size);
    if(this.target.width!==this.size.x||this.target.height!==this.size.y)this.target.setSize(this.size.x,this.size.y);
    renderer.setRenderTarget(this.target);
    try{renderer.render(scene,camera);}finally{renderer.setRenderTarget(null);}
    renderer.render(this.scene,this.camera);return true;
  }
  dispose(){this.target.dispose();releaseMesh(this.quad);}
}

const lathe=points=>new T.LatheGeometry(points.map(p=>new T.Vector2(...p)),28);
function mantaGeometry(){
  const shape=new T.SphereGeometry(1,20,11);
  const p=shape.getAttribute('position');
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),x=p.getX(i),z=p.getZ(i);
    const scallop=1+Math.sin(Math.atan2(z,x)*7)*.12;
    p.setXYZ(i,x*scallop,y*.42,z*scallop);
  }
  shape.computeVertexNormals();return shape;
}

class BioCast{
  constructor(owner,cast){
    this.world=owner.world;this.cast=cast;this.spec=BLOOM_STARS[cast.star-1];
    this.quality=bloomQuality(this.world);this.root=new T.Group();this.world.scene.add(this.root);
    this.batches=[];this.traces=[];this.surfaces=[];
    const {spec:s,world,root}=this;
    const bubble=(color,max)=>this.batch(owner.geometry.orb,bioSkin(color,BIO_PURPLE,true),max);
    this.liquid=bubble(BIO_GREEN,cast.star===5?Math.ceil(s.bubbles*this.quality.particles)+cast.rite.targets.length*4:42);
    this.seeds=bubble(0x8d43e3,cast.star===5?cast.rite.targets.length*8+12:48);
    if(cast.star<=2)return;
    this.nodes=cast.star===4?cast.sites:Array.from({length:s.veins},(_,i)=>{
      const row=(i*3+Math.floor(i/5))%5-2,depth=((i*7)%17)/16;
      return {x:mix(cellX(0),cellX(RULES.cols-1),depth)+Math.sin(i*3.1)*.20,lane:BLOOM_LANE+row+(i%3-1)*.24,index:i};
    });
    this.cap=this.batch(owner.geometry.cap,bioSkin(BIO_GREEN,0x8931bc),cast.star===4?s.podCount:s.groves+1);
    this.stem=this.batch(owner.geometry.stem,bioSkin(0x85ba38,0x6c3876),cast.star===4?s.podCount:s.groves+1);
    this.jelly=this.batch(owner.geometry.jelly,bioSkin(0xadff7a,0xb843eb,true),cast.star===5?s.jellies:6);
    this.drips=this.batch(owner.geometry.orb,bioSkin(0x8dfb47,0x782dba,true),cast.star===5?s.falls*3:64);
    this.crystals=this.batch(owner.geometry.crystal,bioSkin(0x85ed53,0xb94ced),cast.star===5?s.crystals:24,true);
    this.air=this.field('fog',BIO_DARK,false);
    this.stream=this.field('pool',BIO_GREEN,false);
    const origin=new T.Vector3(cast.x,.17,laneZ(cast.lane));
    for(const [i,node] of this.nodes.entries()){
      const previous=this.nodes[i-1];
      const from=i%3===0||!previous?origin:groundPoint(previous.x,previous.lane,.18);
      const to=groundPoint(node.x,node.lane,.17);
      this.makeTrace(from,to,i,.034+(i%3)*.007);
      if(i%2===0){
        const fork=from.clone().lerp(to,.45),off=to.clone().lerp(from,.30);
        off.z+=Math.sin(i*2.1)*.85;
        this.makeTrace(fork,off,i+30,.023);
      }
    }
    if(cast.star===5){
      this.giant=new T.Group();root.add(this.giant);
      const canopy=bioSkin(0x86aa53,0x561d69);
      canopy.transparent=true;canopy.depthWrite=false;
      this.bigCap=new T.Mesh(owner.geometry.titan,canopy);
      this.bigCap.renderOrder=1;
      this.phantoms=this.batch(owner.geometry.jelly,bioSkin(0x5d9338,0x7745aa,true),s.phantoms);
      this.bigStem=new T.Mesh(owner.geometry.titanStem,bioSkin(0x7ce64a,0x87338e));
      this.giant.add(this.bigStem,this.bigCap);
      this.flower=this.field('petal',BIO_GOLD,false);
      this.cables=[];
      for(let i=0;i<s.tentacles;i++){
        const phi=i/s.tentacles*TAU,c=Math.cos(phi),d=Math.sin(phi);
        const cord=bioTrace(world,[new T.Vector3(c*2.3,2.17,d*1.06),new T.Vector3(c*3.28,1.42,d*1.83),
          new T.Vector3(c*3.19,.68,d*2.23),new T.Vector3(c*4.2,.22,d*2.52)],{segments:this.quality.segments,
          radius:.064,color:i%2?BIO_PURPLE:BIO_GREEN,opacity:.81});
        this.giant.add(cord);this.cables.push(cord);
      }
      this.falls=Array.from({length:Math.ceil(s.falls*this.quality.particles)},()=>this.field('jet',BIO_GREEN,true));
      this.petals=this.batch(owner.geometry.jelly,bioSkin(0xcaff72,0x473075,true),s.petals,true);
      this.hostCords=[];
      for(let i=0;i<s.tentacles;i++){
        const direction=i/s.tentacles*TAU;
        const shape=bioTrace(world,[new T.Vector3(),new T.Vector3(Math.cos(direction)*.32,.32,Math.sin(direction)*.25),
          new T.Vector3(Math.cos(direction)*.58,.06,Math.sin(direction)*.72)],{segments:12,radius:.030,color:i%2?BIO_GREEN:BIO_PURPLE});
        this.root.add(shape);this.hostCords.push(shape);
      }
      const marks=cast.rite.targets;
      this.links=marks.map((mark,i)=>{
        const point=groundPoint(mark.x,mark.lane,.72),other=marks[i-1];
        return this.makeTrace(other?groundPoint(other.x,other.lane,.72):sceneCenter,point,i+88,.030);
      });
    }
  }
  batch(geo,mat,count,lit=false){
    const batch=new ColonyBatch(this.world,this.root,geo,mat,count,lit);
    this.batches.push(batch);return batch;
  }
  field(style,color,air){
    const node=bioSurface(this.world,style,color);this.root.add(node);this.surfaces.push(node);
    if(!air)node.rotation.x=-Math.PI/2;
    return node;
  }
  makeTrace(from,to,i,radius){
    const bend=to.clone().sub(from),offset=new T.Vector3(-bend.z,0,bend.x).normalize();
    const points=[from.clone()];
    for(let j=1;j<=3;j++){
      const p=from.clone().lerp(to,j/4);
      p.addScaledVector(offset,Math.sin(i*1.78+j*1.69)*.37);
      p.y+=.027+Math.abs(Math.sin(i*1.25+j))*Math.min(.24,bend.length()*.09);
      points.push(p);
    }
    points.push(to.clone());
    const trace=bioTrace(this.world,points,{segments:this.quality.segments,radius,color:i%3===0?BIO_PURPLE:BIO_GREEN});
    this.root.add(trace);this.traces.push({trace,index:i});return trace;
  }
  stamp(mesh,x,y,z,width,height,alpha,t,clock,angle=0,air=false){
    mesh.visible=alpha>.005;
    mesh.position.set(x,y,z);mesh.scale.set(width,height,1);
    if(air){mesh.quaternion.copy(this.world.camera.quaternion);mesh.rotateZ(angle);}
    else mesh.rotation.set(-Math.PI/2,0,angle);
    const u=mesh.material.uniforms;
    u.alpha.value=alpha*this.quality.density;u.clock.value=clock;u.t.value=t;
  }
  bomb(x,y,z,r,spin){
    this.liquid.add(x,y,z,r,r*.94,r,spin,.14*Math.sin(spin));
    for(let i=0;i<7;i++){
      const a=i*2.3999+spin;
      const scale=r*(.11+(i%3)*.04);
      this.seeds.add(x+Math.cos(a)*r*.81,y+Math.sin(a*.87)*r*.67,z+Math.sin(a)*r*.58,scale);
    }
  }
  launchBomb(age,start,x,y,z,r,spin){
    this.bomb(x,y,z,r*(.34+.66*bloomEase(age,start,start+.10)),spin);
  }
  muzzle(){
    const {cast}=this;
    return this.origin??=this.world.actors.shotSocket(cast.source,BLOOM,cast.direction)??
      new T.Vector3(cast.x,.59,laneZ(cast.lane));
  }
  low(age,cast){
    const {spec:s}=this,z=laneZ(cast.lane);
    if(cast.star===1&&age>=s.launch&&!cast.blast){
      const p=bloomProgress(age,s.launch,s.impact);
      const mouth=this.muzzle();
      this.launchBomb(age,s.launch,bloomBombX(cast,age)+(mouth.x-cast.x)*(1-p),
        mix(mouth.y,.59,p)+Math.sin(p*Math.PI)*.18,mix(mouth.z,z,p),.24,radians(s.spin)*p);
    }else if(cast.star===2&&age>=s.launch){
      const p=bloomProgress(age,s.launch,s.split),midX=cast.x+cast.direction*RULES.cell*1.33;
      if(age<s.split){
        const mouth=this.muzzle();
        this.launchBomb(age,s.launch,mix(mouth.x,midX,p),mix(mouth.y,3.07,1-(1-p)**2),
          mix(mouth.z,z,p),.43+.14*p,radians(s.turn)*p);
      }else for(const site of cast.sites){
        if(age>=site.at)continue;
        const p=bloomProgress(age,s.split,site.land),bounce=bloomProgress(age,site.land,site.at);
        const y=age<site.land?mix(3.07,.20,p**.93)+Math.sin(p*Math.PI)*(.4+site.index*.10):.20+Math.sin(bounce*Math.PI)*.29;
        this.bomb(mix(midX,site.x,p),y,mix(z,laneZ(site.lane),p),.13+(site.index%4)*.027,age*7+site.index);
      }
    }
  }
  colony(age,cast){
    const {spec:s}=this;
    const end=1-bloomEase(age,s.finale+.26,s.duration+.05);
    for(const [i,site] of cast.sites.entries()){
      const grow=bloomEase(age,site.grow,site.grow+.38);
      if(!grow||age>=site.at)continue;
      const pump=.91+.11*Math.sin(age*10.4-i*.56)+.18*bloomEase(age,site.at-.19,site.at);
      const x=site.x,z=laneZ(site.lane);
      this.stem.add(x,.20,z,.48*grow,.83*grow,.53*grow);
      this.cap.add(x,.19+.32*grow,z,.75*grow*pump,.71*grow*pump,.75*grow*pump,age*.68+i);
      this.liquid.add(x,.24+.53*grow,z,.44*grow*pump,.52*grow*pump,.44*grow*pump,age+i*.62);
      for(let j=0;j<4;j++){
        const phase=(age*.75+j*.24+i*.043)%1,a=phase*TAU*1.6+i;
        this.drips.add(x+Math.cos(a)*(.16+phase*.24),.68+phase*.91,z+Math.sin(a)*.34,.09*(1-.4*phase),.18,.09);
      }
    }
    for(let i=0;i<6;i++){
      const from=cast.sites[i],next=cast.sites[(i+4)%cast.sites.length],p=(age*.64+i*.13)%1;
      const y=.74+Math.sin(age*3+i)*.20;
      const x=mix(from.x,next.x,p),z=mix(laneZ(from.lane),laneZ(next.lane),p);
      const growth=bloomEase(age,.55,1.1)*end;
      this.jelly.add(x,y,z,.19*growth,.25*growth,.20*growth,age*.77+i);
      for(let k=0;k<3;k++)this.drips.add(x+(k-1)*.068,y-.13,z,.033*growth,.17*growth,.034*growth,0,k*.1-.1);
    }
    for(const {trace,index} of this.traces){
      const u=trace.material.uniforms;
      u.age.value=age+index*.173;
      u.reach.value=bloomEase(age,.1+index%8*.058,.78+index%8*.09);
      u.lit.value=end*(.42+.39*envelope(age,s.chain+index%12*.134-.22,s.chain+index%12*.134,s.chain+index%12*.134+.23)
        +.53*envelope(age,s.finale-.17,s.finale+.05,s.duration));
    }
    this.stamp(this.stream,BLOOM_X,.134,laneZ(cast.rows[1]),7.05,2.14,.51*end*bloomEase(age,.16,1.24),.76,age);
    this.stamp(this.air,BLOOM_X,.31,laneZ(cast.rows[1]),6.9,2.22,.59*end*bloomEase(age,1.1,2.4),.8,age);
  }
  finale(age,cast){
    const {spec:s,quality:q}=this;
    const time=age>=s.hold&&age<s.release?s.hold:age;
    const grow=bloomEase(time,s.rise,s.spread);
    const ambient=bloomEase(time,.3,s.spread),retreat=1-bloomEase(age,s.returnAt,s.duration);
    const wilt=1-bloomEase(age,s.release,s.verdict+.13);
    const hunger=bloomEase(time,s.fusion,s.hold);
    const phase=bloomProgress(time,s.spread,s.fusion);
    const centerZ=laneZ(BLOOM_LANE);
    const stage=bloomEase(time,s.rise+.18,s.spread);
    const plantX=mix(cast.x,BLOOM_X,stage),plantZ=mix(laneZ(cast.lane),-5.7,stage);
    this.giant.visible=age>=s.rise&&wilt>.006;
    this.giant.position.set(plantX,.10+(1-grow)*Math.sin(grow*Math.PI)*3.6,plantZ);
    const mass=(.055+grow*s.growth*.107)*(.89+.11*wilt);
    this.giant.scale.set(mass,mass*.71,mass*.71);
    const spin=radians(s.launchTurn)*grow+radians(s.orbitalTurn)*phase;
    this.giant.rotation.set(.08*Math.sin(time*2)*(1-hunger),spin,.05*Math.cos(time*2.8)*(1-hunger));
    for(const skin of [this.bigCap,this.bigStem]){
      const u=skin.material.uniforms;
      u.clock.value=time;u.concentration.value=(.71+.85*hunger)*s.density;
      u.opacity.value=(skin===this.bigCap?.77:1)*wilt;
    }
    if(age>=s.rise&&age<s.spread&&grow<.7){
      const mouth=this.muzzle(),p=bloomProgress(age,s.rise,s.spread);
      const outward=cast.direction*Math.sin(p*Math.PI)*.46*(1-grow);
      this.launchBomb(age,s.rise,mix(mouth.x,plantX,grow)+outward,
        mix(mouth.y,.90,p)+Math.sin(grow*Math.PI)*2.50,mix(mouth.z,plantZ,grow),.33+.37*grow,spin);
    }
    for(const [i,cord] of this.cables.entries()){
      cord.rotation.y=Math.sin(time*2.9+i)*.22*(1-hunger);
      cord.rotation.x=Math.cos(time*2.4+i)*.10;
      cord.material.uniforms.age.value=time+i*.25;cord.material.uniforms.lit.value=ambient*wilt;
    }
    for(const [i,cord] of this.hostCords.entries()){
      cord.position.set(cast.x,.47,laneZ(cast.lane));
      cord.rotation.y=Math.sin(time*4.8+i)*.44;
      cord.rotation.x=Math.sin(time*5+i)*.30;
      cord.material.uniforms.age.value=time;cord.material.uniforms.lit.value=envelope(age,.22,.79,2.70);
    }
    for(const [i,jet] of this.falls.entries()){
      const angle=TAU*i/this.falls.length+spin;
      const x=plantX+Math.cos(angle)*5.83*grow,z=plantZ+Math.sin(angle)*4.1*grow;
      this.stamp(jet,x,1.40+(.65+Math.sin(angle)*.33)*grow,z,.27+(i%3)*.09,
        (1.05+(i%4)*.14)*grow,.78*grow*wilt,hunger, time,-Math.cos(angle)*.16,true);
    }
    for(const [i,node] of this.nodes.entries()){
      const z=laneZ(node.lane),x=node.x;
      const growth=bloomEase(time,s.rise+.2+i*.015,s.spread+i*.03)*retreat*(1-.76*hunger);
      if(i<s.groves){
        const size=(.31+(i%6)*.11)*growth;
        this.stem.add(x,.12,z,size*.46,size,size*.46,i);
        this.cap.add(x,.10+size*.43,z,size*.91,size,size*.95,time*.46+i);
      }
      if(i<Math.ceil(s.jellies*q.particles)){
        const y=.68+(i%5)*.28+Math.sin(time*2.4+i)*.24*ambient;
        const wander=.58*Math.sin(time*1.5+i);
        const jelly=(.20+(i%3)*.07)*ambient*wilt*retreat;
        this.jelly.add(x+wander,y,z+wander*.45,jelly,jelly,jelly,time*.83+i);
        for(let k=0;k<3;k++)this.drips.add(x+wander+(k-1)*jelly*.40,y-jelly*.36,z+wander*.45,
          jelly*.13,jelly*.56,jelly*.13,time,k*.17-.17);
      }
      if(i<s.bubbles*q.particles){
        const v=(time*.27+i*.19)%1,scale=(.17+(i%4)*.11)*ambient*retreat*wilt;
        this.liquid.add(x+.28*Math.sin(i+time),.20+v*(1.4+i%3*.53),z,
          scale*(.86+.17*Math.sin(time*5+i)),scale,scale,time+i);
      }
    }
    for(let i=0;i<s.phantoms;i++){
      const heading=(i+.57)*TAU/s.phantoms+time*.17;
      const shape=envelope(time,s.spread-.1,s.spread+.43,s.fusion+.33)*(.54+i*.12);
      this.phantoms.add(BLOOM_X+Math.cos(heading)*5.5,1.92+.31*Math.sin(time*2.7+i),
        centerZ+Math.sin(heading)*3.25,shape*1.80,shape*1.17,shape,heading,-.16*Math.sin(time+i));
    }
    const crystals=Math.floor(s.crystals*q.particles);
    for(let i=0;i<crystals;i++){
      const node=this.nodes[i%this.nodes.length],a=i*2.3999;
      const growth=ambient*(.76+.24*phase)*wilt*(1-.92*hunger)*retreat;
      const r=(.13+(i%6)*.15)*growth;
      this.crystals.add(node.x+Math.cos(a)*.49,.17+r*.41,laneZ(node.lane)+Math.sin(a)*.50,
        r*.34,r*(1+i%5*.23),r*.52,a+time*.6,.24*Math.sin(i));
    }
    for(const {trace,index} of this.traces){
      const u=trace.material.uniforms;
      u.age.value=time+index*.083;
      u.reach.value=bloomEase(time,.37+index%8*.14,2.16+index%7*.16);
      u.lit.value=retreat*(.62+.57*hunger);
    }
    for(const [i,trace] of this.links.entries())trace.material.uniforms.lit.value=hunger*retreat*(1-bloomEase(age,s.release,s.verdict))*1.44;
    if(!cast.verdict)for(const mark of cast.rite.targets){
      const actor=this.world.actors.entries.get(mark.id);
      const y=(actor?.height??1.1)*.64,x=mark.x,z=laneZ(mark.lane);
      const infection=bloomEase(time,.42+mark.id%6*.064,s.spread+.48);
      for(let j=0;j<5;j++){
        const a=j*2.399+time*(j%2?.91:-.48)+mark.id*.3;
        const r=(.064+(j%3)*.038)*infection*(.82+.26*Math.sin(time*7+j));
        this.seeds.add(x+Math.cos(a)*.32,y+.17*(j-1)+Math.sin(a)*.12,z+Math.sin(a)*.27,
          r,r*.88,r,a);
      }
      if(hunger>.01){
        const pulse=(.81+.50*hunger)*(1-.35*bloomProgress(time,s.fusion,s.hold));
        const brightness=envelope(age,s.release,s.release+.18,s.verdict);
        this.liquid.add(x,y,z,pulse*.57,pulse*.84,pulse*.52,time*3);
        this.liquid.add(x,y,z,pulse*.38,pulse*.55,pulse*.37,-time*5);
        for(let j=0;j<6;j++){
          const a=j*TAU/6-time*4.2;
          const r=(.06+.034*brightness)*hunger;
          this.crystals.add(x+Math.cos(a)*pulse*.42,y+Math.sin(a)*pulse*.34,z+Math.sin(a)*.18,
            r*.72,r*2,r,a+time*6);
        }
      }
    }
    const bloom=bloomProgress(age,s.release,s.verdict),petal=bloomEase(age,s.release+.22,s.verdict),
      fade=1-bloomEase(age,s.verdict+.15,s.duration);
    const tier=Math.ceil(s.petals/2);
    for(let i=0;i<s.petals;i++){
      const theta=(i%tier)/tier*TAU+i*.015;
      const layer=i<tier?1:.68,size=petal*fade;
      const r=(1.14+3.34*petal)*layer;
      this.petals.add(BLOOM_X+Math.cos(theta)*r,.43+Math.sin(petal*Math.PI)*(.44+i%4*.09),
        centerZ+Math.sin(theta)*r*.69,size*(1.33+layer)*.66,size*.62,size*.68,-theta,size*.48);
    }
    this.stamp(this.flower,BLOOM_X,.22,centerZ,8.22,5.47,petal*fade*1.22,bloom,time);
    this.stamp(this.stream,BLOOM_X,.14,centerZ,7.9,5.44,ambient*retreat*(.40+.25*petal),.58,time);
    this.stamp(this.air,BLOOM_X,.50,centerZ,8.7,5.51,ambient*retreat*.64,.65,time);
  }
  update(unit,time){
    const cast=unit.skill,age=time-cast.start,s=this.spec;
    if(cast.star<=2)this.low(age,cast);
    else if(cast.star===4)this.colony(age,cast);
    else this.finale(age,cast);
    const t=cast.star===5&&age>=s.hold&&age<s.release?s.hold:age;
    for(const batch of this.batches)batch.finish(t,cast.star===5?1+.65*bloomEase(t,s.fusion,s.hold):s.density);
  }
  dispose(){
    for(const batch of this.batches)batch.dispose();
    for(const {trace} of this.traces)releaseMesh(trace);
    for(const node of [...this.surfaces,...(this.cables??[]),...(this.hostCords??[])])releaseMesh(node);
    this.bigCap?.material.dispose();this.bigStem?.material.dispose();
    this.root.removeFromParent();
  }
}

export class BloomBioVFX{
  constructor(world){
    this.world=world;this.entries=new Map();this.effects=[];this.age=undefined;
    this.pool=new BioParticles(world);this.screen=new BioScreen();
    this.geometry={orb:new T.SphereGeometry(1,17,11),cap:lathe([[0,0],[.42,0],[.72,.12],[.78,.27],[.57,.52],[.30,.66],[0,.69]]),
      stem:lathe([[0,0],[.26,0],[.22,.29],[.17,.59],[.21,.79],[0,.82]]),
      jelly:mantaGeometry(),crystal:new T.OctahedronGeometry(1),
      titan:lathe([[0,1.62],[1.31,1.58],[2.53,1.45],[3.62,1.44],[4.21,1.69],[4.24,1.93],[3.94,2.25],[3.36,2.60],[2.55,2.89],[1.39,3.15],[.56,3.20],[0,3.21]]),
      titanStem:lathe([[0,0],[1.03,0],[.77,.32],[.61,.69],[.65,1.19],[.86,1.73],[0,1.79]])};
  }
  stamp(kind,color,x,lane,time,{life=.62,offset=0,width=1.2,height=width,y=.17,alpha=.78,angle=0,air=false}={}){
    const node=bioSurface(this.world,kind,color);node.position.copy(groundPoint(x,lane,y));this.world.scene.add(node);
    this.effects.push({node,kind,from:time+offset,life,width,height,alpha,angle,air});
  }
  dome(x,lane,time,width=1){
    const world=this.world;
    const g=new T.SphereGeometry(1,22,11,0,TAU,0,Math.PI/2),m=bioSkin(0xccff84,BIO_PURPLE,true);
    const node=new T.Mesh(g,m);node.position.copy(groundPoint(x,lane,.16));world.bloom.mark(node);world.scene.add(node);
    this.effects.push({node,kind:'dome',from:time,life:.36,width,height:width*.85,alpha:.69});
  }
  event(e){
    if(e.type!=='bloomSkill')return;
    const {star,cue,x,lane,at}=e,world=this.world,q=bloomQuality(world),s=BLOOM_STARS[star-1];
    const stamp=(type,color,opts)=>this.stamp(type,color,x,lane,at,opts);
    const burst=(count,opts={})=>this.pool.burst(groundPoint(x,lane,opts.y??.23),at,count,q.particles,opts);
    if(['bomb','child','pod'].includes(cue)){
      const scale=cue==='pod'?.97+e.index*.063:cue==='child'?.66+(e.index%4)*.077:1;
      stamp('wave',BIO_GREEN,{width:2.16*scale,height:1.47*scale,life:.58});
      stamp('pool',BIO_GREEN,{width:1.45*scale,height:.98*scale,life:cue==='pod'?1.03:1.82,alpha:.62});
      for(let i=0;i<q.stacks;i++)stamp('fog',i%2?BIO_PURPLE:BIO_DARK,
        {width:(.92+i*.26)*scale,height:(.58+i*.09)*scale,y:.24+i*.17,life:.67+i*.16,alpha:.64});
      stamp('jet',BIO_GREEN,{width:.69*scale,height:1.21*scale,y:.94*scale,life:.53,air:true,alpha:.91});
      burst(s.particles*(cue==='pod'?scale:1),{speed:2.85*scale,tail:true});
      if(cue!=='child'||e.index%2===0)world.effects.metalTone(cue==='pod'?.24+e.index*.036:.39);
      world.effects.shake=Math.max(world.effects.shake,cue==='pod'?.025+e.index*.002:.023);
      return;
    }
    if(cue==='network'){
      for(let i=0;i<3;i++)this.stamp('wave',i%2?BIO_PURPLE:BIO_GOLD,x,lane,at,
        {width:7.5+i*.48,height:2.02+i*.22,offset:i*.075,life:.83,alpha:.91-i*.14});
      for(let i=0;i<s.vents;i++){
        const posX=cellX(0)+(i%12)/(11)*(cellX(6)-cellX(0)),row=lane+(i%3-1)*.82;
        this.stamp('jet',i%3?BIO_GREEN:BIO_PURPLE,posX,row,at,
          {width:.28+i%4*.10,height:.89+i%5*.24,y:.85+i%4*.17,life:.51,offset:i*.018,alpha:.79,air:true});
        if(i%2===0)this.stamp('pool',BIO_GREEN,posX,row,at,{width:.74,height:.48,life:1.12,offset:.22+i*.025,alpha:.49});
      }
      this.pool.burst(groundPoint(x,lane,2.98),at+.24,s.rain,q.particles,
        {kind:['drop','spore','bubble','fiber'],down:true,speed:3.0,spread:4.7,tail:true});
      stamp('fog',BIO_PURPLE,{width:7.0,height:2.22,y:.47,life:1.28,alpha:.83});
      world.effects.shake=Math.max(world.effects.shake,.092);world.effects.metalTone(.94);
      return;
    }
    if(star!==5)return;
    if(cue==='infect'){
      for(const [i,victim] of e.victims.entries()){
        const actor=world.actors.entries.get(victim.id);
        if(actor)actor.meleeContact={at:e.at,direction:(i%2?1:-1),pose:'bloomInjection'};
        this.pool.burst(groundPoint(victim.x,victim.lane,.93),at,9,q.particles,
          {kind:['spore','bubble','fiber','dust'],speed:.90,spread:.30,tail:true});
      }
    }else if(cue==='phase'){
      if(e.stage<3){
        stamp('wave',BIO_GREEN,{width:2.34+e.stage*.81,height:1.82,life:.65,alpha:.83});
        burst(26,{speed:1.8,kind:['spore','bubble','dust','arc']});world.effects.metalTone(.46);
      }
      if(e.stage>=4&&e.stage<=8){
        const offset=e.stage-6;
        this.pool.burst(groundPoint(BLOOM_X,BLOOM_LANE+offset,4.0),at,Math.ceil(s.rain*.48),q.particles,
          {down:true,speed:2.3,spread:3.4,kind:['spore','crystal','drop','bubble'],tail:true});
        this.stamp('wave',e.stage%2?BIO_PURPLE:BIO_GREEN,BLOOM_X,BLOOM_LANE+offset,at,
          {width:6.53,height:1.40,life:.70,alpha:.77});
      }
      if(e.stage===9)for(const victim of this.entries.get(e.id)?.cast.rite.targets??[]){
        const to=groundPoint(victim.x,victim.lane,.69);
        this.pool.burst(to.clone().add(new T.Vector3(0,1.45,0)),at,14,q.particles,
          {spread:1.04,speed:.63,pull:{to,from:at+.12,life:.69}});
      }
      if(e.stage===11)this.catastrophe(at,q,s);
      if(e.stage===13){
        const center=groundPoint(x,lane,.70);
        const from=groundPoint(BLOOM_X,BLOOM_LANE,1.64);
        this.pool.burst(from,at,104,q.particles,{speed:.77,spread:2.7,kind:['spore','bubble','fiber'],
          pull:{to:center,from:at+.04,life:.65}});
      }
    }else if(cue==='verdict'){
      for(const mark of e.victims){
        this.dome(mark.x,mark.lane,at,.92+(mark.id%3)*.13);
        this.pool.burst(groundPoint(mark.x,mark.lane,.64),at+.045,24,q.particles,
          {kind:['drop','crystal','bubble','smoke','spore','fiber'],speed:2.65,tail:true});
      }
    }else if(cue==='end'){
      burst(3,{speed:.16,kind:['bubble','spore']});world.effects.tone('shot');
    }
  }
  catastrophe(at,q,s){
    const {world}=this;
    for(let i=0;i<3;i++)this.stamp('wave',i%2?BIO_GREEN:BIO_GOLD,BLOOM_X,BLOOM_LANE,at,
      {width:9.07+i*.44,height:6.20+i*.37,offset:i*.105,life:.54+i*.13,alpha:.90-i*.13});
    for(let i=0;i<5;i++)for(let layer=0;layer<q.stacks;layer++){
      this.stamp('fog',layer%2?BIO_PURPLE:BIO_DARK,BLOOM_X+(layer%2?.32:-.23),BLOOM_LANE+i-2,at,
        {width:5.9-i*.12,height:.98+layer*.16,y:.28+layer*.41,life:1.05+layer*.10,offset:i*.054,alpha:.90-layer*.08});
    }
    for(let i=0;i<Math.ceil(q.particles*s.vents);i++){
      const x=cellX((i*5)%7)+Math.sin(i*3.4)*.33,lane=BLOOM_LANE+(i%5)-2+(i%3-1)*.14;
      this.stamp('jet',i%3?BIO_GREEN:BIO_GOLD,x,lane,at,
        {width:.59+(i%3)*.24,height:1.48+(i%5)*.36,y:1.3+(i%4)*.26,air:true,
          angle:.17*Math.sin(i),offset:i%7*.068,life:.57+i%3*.13,alpha:.83});
      if(i%2===0)this.stamp('pool',BIO_GREEN,x,lane,at,{width:.95,height:.67,offset:.19,life:.98,alpha:.54});
    }
    for(let i=0;i<6;i++){
      const a=i*TAU/6;
      this.pool.burst(groundPoint(BLOOM_X+Math.cos(a)*2.6,BLOOM_LANE+Math.sin(a)*2.06,1.3),
        at+i%3*.065,s.particles/6,q.particles,{speed:4.8,spread:.75,tail:true});
    }
    world.effects.shake=Math.max(world.effects.shake,.115);world.effects.metalTone(1);
  }
  update(b){
    const live=new Set();this.age=undefined;
    for(const u of b.units){
      if(u.skill?.kind!==BLOOM)continue;
      const cast=u.skill;
      live.add(u.id);
      let entry=this.entries.get(u.id);
      if(!entry||entry.cast.id!==cast.id||entry.quality!==bloomQuality(this.world)){
        const origin=entry?.cast.id===cast.id?entry.origin:undefined;
        entry?.dispose();
        entry=new BioCast(this,cast);
        entry.origin=origin;
        this.entries.set(u.id,entry);
      }
      entry.update(u,b.time,b.reduced);
      if(cast.star===5)this.age=Math.max(this.age??0,b.time-cast.start);
    }
    for(const [id,entry] of this.entries)if(!live.has(id)){entry.dispose();this.entries.delete(id);}
    this.effects=this.effects.filter(effect=>{
      const {node,from,kind,life,width,height,air,angle,alpha}=effect;
      const t=(b.time-from)/life;
      if(t>=1){releaseMesh(node);return false;}
      node.visible=t>=0;if(!node.visible)return true;
      const strength=alpha*(1-bloomEase(t,.16,1));
      if(kind==='dome'){
        const spread=.12+bloomEase(t,0,1);
        node.scale.set(width*spread,height*spread,width*spread);
        node.material.uniforms.opacity.value=strength;
        node.material.uniforms.clock.value=t*2;
      }else{
        const grow=kind==='fog'?.54+.46*bloomEase(t,0,.75):1;
        node.scale.set(width*grow,height*grow,1);
        if(air){node.quaternion.copy(this.world.camera.quaternion);node.rotateZ(angle);}
        else node.rotation.set(-Math.PI/2,0,angle);
        const u=node.material.uniforms;u.clock.value=b.time;u.t.value=t;u.alpha.value=strength;
      }
      return true;
    });
    const held=this.age>=FINALE.hold&&this.age<FINALE.release;
    this.pool.update(held?b.time-this.age+FINALE.hold:b.time);
  }
  clear(){
    for(const entry of this.entries.values())entry.dispose();
    for(const {node} of this.effects)releaseMesh(node);
    this.entries.clear();this.effects=[];this.age=undefined;this.pool.clear();
  }
  dispose(){this.clear();this.pool.dispose();this.screen.dispose();for(const g of Object.values(this.geometry))g.dispose();}
  get glowing(){return this.entries.size||this.effects.length;}
}

import * as T from './three.js';
import {laneZ} from './config.js';
import {DOOM_STARS,doomBodyPose,doomEase,doomProgress} from './doom-skill.js';
import {DOOM_COLORS as C,DoomHeatLens,doomCloud,doomGround,doomLava,doomQuality,doomRock,doomShell,doomSparks} from './doom-cataclysm-materials.js';

const TAU=Math.PI*2;
const wave=(t,from,to)=>Math.sin(Math.PI*doomProgress(t,from,to));
const mix=T.MathUtils.lerp;
const seed=n=>{const v=Math.sin(n*18.831+11.71)*43017.981;return v-Math.floor(v);};
const at=(x,lane,y=.15)=>new T.Vector3(x,y,laneZ(lane));
const sparkColors=[C.white,C.fire,C.coal,C.dust,C.violet,0xbba0a0,C.plasma].map(c=>new T.Color(c));
const PARTICLES={charge:34,criticalCharge:80,shardTrail:5,meteorTrail:6,lavaDrips:4,
  rockVortex:48,crystalBreak:8,collapseRing:27,rockWave:[34,42,50],ash:25,landImpact:22,disasterImpact:31,airCollision:42};

function jaggedRock(factor){
  const geometry=new T.IcosahedronGeometry(1,1);
  const p=geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const n=1+factor*(seed(x*104+y*48+z*120)-.5);
    p.setXYZ(i,x*n,y*n,z*n);
  }
  geometry.computeVertexNormals();return geometry;
}

class DoomPool{
  constructor(world){
    this.world=world;this.dummy=new T.Object3D();this.rockGeometry=jaggedRock(.49);
    this.crystalGeometry=new T.OctahedronGeometry(1,0);
    this.rock=new T.InstancedMesh(this.rockGeometry,doomRock(false),720);
    this.crystal=new T.InstancedMesh(this.crystalGeometry,doomRock(true),620);
    this.points=doomSparks(3000);this.points.geometry.setDrawRange(0,0);
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(900*6),3).setUsage(T.DynamicDrawUsage));
    geometry.setDrawRange(0,0);
    this.arcs=new T.LineSegments(geometry,new T.LineBasicMaterial({color:0xff735d,transparent:true,
      opacity:.72,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}));
    for(const node of [this.rock,this.crystal,this.points,this.arcs]){
      node.frustumCulled=false;world.scene.add(node);
    }
    for(const node of [this.crystal,this.arcs])world.bloom.mark(node);
    this.reset();this.flush(0);
  }
  reset(){this.rocks=this.crystals=this.sparks=this.lines=0;}
  stone(crystal,x,y,z,w,h,d,angle,tilt=0){
    if(w<.006||h<.006)return;
    const node=crystal?this.crystal:this.rock;
    const index=crystal?this.crystals:this.rocks;
    if(index>=node.instanceMatrix.count)return;
    const o=this.dummy;
    o.position.set(x,y,z);o.scale.set(w,h,d);o.rotation.set(tilt,angle,-tilt*.54);
    o.updateMatrix();node.setMatrixAt(index,o.matrix);
    if(crystal)this.crystals++;else this.rocks++;
  }
  spark(x,y,z,size,type,fade){
    if(fade<=.016||this.sparks>=3000)return;
    const i=this.sparks++,a=this.points.geometry.attributes,c=sparkColors[type];
    a.position.setXYZ(i,x,y,z);a.color.setXYZ(i,c.r,c.g,c.b);
    a.size.setX(i,size*(this.world.reduced?.81:1));
    a.shape.setX(i,type===0||type===1||type===6?1:0);a.fade.setX(i,fade);
  }
  line(x,y,z,ex,ey,ez){
    if(this.lines>=900)return;
    const a=this.arcs.geometry.attributes.position,i=this.lines++*2;
    a.setXYZ(i,x,y,z);a.setXYZ(i+1,ex,ey,ez);
  }
  lightning(from,to,salt,clock){
    let x=from.x,y=from.y,z=from.z;
    for(let i=1;i<=6;i++){
      const t=i/6,k=salt+i+Math.floor(clock*12)*19,sw=Math.sin(t*Math.PI)*.34;
      const a=mix(from.x,to.x,t)+(seed(k)-.5)*sw;
      const b=mix(from.y,to.y,t)+(seed(k+9)-.5)*sw;
      const c=mix(from.z,to.z,t)+(seed(k+28)-.5)*sw;
      this.line(x,y,z,a,b,c);
      if(i%2===0)this.line(x,y,z,mix(x,a,.56)+sw,b+sw*.55,mix(z,c,.7)-sw);
      x=a;y=b;z=c;
    }
  }
  flush(clock){
    this.rock.count=this.rocks;this.crystal.count=this.crystals;
    for(const node of [this.rock,this.crystal]){
      node.instanceMatrix.needsUpdate=true;node.material.uniforms.age.value=clock;
    }
    this.points.geometry.setDrawRange(0,this.sparks);this.arcs.geometry.setDrawRange(0,this.lines*2);
    for(const node of [this.points,this.arcs])for(const attr of Object.values(node.geometry.attributes))attr.needsUpdate=true;
  }
  dispose(){
    for(const node of [this.rock,this.crystal,this.points,this.arcs]){
      node.removeFromParent();node.material.dispose();
      if(node.isInstancedMesh)node.dispose();
    }
    this.rockGeometry.dispose();this.crystalGeometry.dispose();this.points.geometry.dispose();this.arcs.geometry.dispose();
  }
}

class DisasterView{
  constructor(owner,cast){
    this.owner=owner;this.world=owner.world;this.pool=owner.pool;
    this.root=new T.Group();this.nodes=new Map();this.cast=cast;this.spec=DOOM_STARS[cast.star-1];
    this.center=at(cast.x,cast.lane);this.world.scene.add(this.root);
    this.meteors=cast.timeline.filter(mark=>mark.cue==='meteor');
    this.faults=cast.timeline.filter(mark=>mark.cue==='fault');
  }
  start(){
    for(const node of this.nodes.values())node.visible=false;
    this.q=doomQuality(this.world);
  }
  use(key,create){
    let node=this.nodes.get(key);
    if(!node){node=create();this.root.add(node);this.nodes.set(key,node);}
    node.visible=true;return node;
  }
  ground(key,style,pos,width,depth,alpha,age,front=1,heat=1){
    if(alpha<.009)return;
    const mesh=this.use(key,()=>doomGround(this.owner.plane,style));
    mesh.position.copy(pos);mesh.scale.set(width,depth,1);
    const u=mesh.material.uniforms;
    u.strength.value=alpha;u.age.value=age;u.front.value=front;u.heat.value=heat;
  }
  cloud(key,pos,w,h,d,age,alpha,heat,plume=0){
    if(alpha<.014||w<.03||h<.03)return;
    const node=this.use(key,()=>doomCloud(this.owner.volume));
    node.position.copy(pos);node.scale.set(w,h,d);node.updateWorldMatrix(true,false);
    const u=node.material.uniforms;
    u.ray.value.copy(this.owner.ray);
    node.worldToLocal(u.ray.value).sub(node.worldToLocal(this.owner.localOrigin.set(0,0,0))).normalize();
    u.age.value=age;u.strength.value=alpha;u.heat.value=heat;u.shape.value=plume;
    u.seed.value=seed(pos.x*7+pos.z*19)*3;
    u.steps.value=Math.max(7,this.q.volume-(plume?5:0));
  }
  shell(key,pos,w,h,d,age,alpha,heat,rings=0,solid=false){
    if(alpha<.016||w<.015||h<.015)return;
    const mesh=this.use(key,()=>doomShell(this.world,solid?this.owner.orb:this.owner.dome));
    mesh.position.copy(pos);mesh.scale.set(w,h,d);
    const u=mesh.material.uniforms;
    u.age.value=age;u.strength.value=alpha;u.heat.value=heat;u.rings.value=rings;
    u.fissures.value=key==='capHeat'?heat:0;
  }
  lava(key,pos,width,height,age,alpha,flow){
    if(alpha<.02||height<.04)return;
    const mesh=this.use(key,()=>doomLava(this.world,this.owner.stream));
    mesh.position.copy(pos);mesh.scale.set(width,height,width);
    const u=mesh.material.uniforms;
    u.age.value=age;u.strength.value=alpha;u.flow.value=flow;
  }
  fragments(pos,age,amount,radius,lift,mode='burst',salt=0){
    const count=Math.max(1,Math.round(amount*this.q.particles));
    if(age<0||age>2.3)return;
    const {x,y,z}=pos,pool=this.pool;
    for(let i=0;i<count;i++){
      const k=i+salt,a=seed(k+11)*TAU,r=seed(k+64),n=seed(k+130);
      const life=.45+r*.98+(i%6===3?.62:0);
      if(age>life)continue;
      const fade=(1-age/life)**.7,travel=age*(.77+n*.76)*radius;
      const px=x+Math.cos(a)*travel,pz=z+Math.sin(a)*travel*.92;
      const gravity=mode==='vent'?2.8:4.3;
      const v=lift*(.47+r*.90);
      const py=y+Math.max(.06,age*v-gravity*age*age*.52);
      if(i%5===0&&fade>.16){
        const size=(.041+n*.146)*fade*(mode==='final'?1.35:1);
        pool.stone(i%10===0,px,py,pz,size,size*(.67+r*.72),size*.84,a+age*6,age*(1.8-r*7));
        if(mode==='final')pool.spark(px,py+.10,pz,7+r*6,1,fade*.74);
      }else{
        const style=i%7;
        const rise=style===2||style===4||style===5?py+age*.54:py;
        pool.spark(px,rise,pz,(style===2||style===4||style===5?11+r*18:3+r*8)*(.5+.5*fade),style,fade*.78);
        if(style===1&&this.q.detail)pool.spark(mix(px,x,.12),mix(py,y,.18),mix(pz,z,.12),6+r*5,6,fade*.56);
      }
    }
  }
  charge(age){
    const {cast,spec:s,center}=this;
    if(age>=s.consume)return;
    const pose=doomBodyPose(cast,age),heat=pose.energy,strength=.22+heat*.53;
    if(cast.star===1||cast.star===4){
      for(const [i,pulseAt] of s.pulses.entries()){
        const p=age-pulseAt;
        if(p<0||p>.46)continue;
        this.ground('beat'+i,'wave',center,.95+p*8.3,.81+p*7.6,(1-p/.46)*.73,p,.16+p*1.67);
      }
    }
    const t=Math.min(s.hold??age,age);
    const soften=cast.star===4?doomEase(t,s.collapse,s.hold):0;
    const spread=cast.star===3?3.8:cast.star===4?5.2:1.45;
    this.ground('chargeCracks','cracks',center,spread,spread*.88,strength,t,.20+heat*.77);
    this.shell('capHeat',center.clone().add(new T.Vector3(0,.68*pose.height,0)),
      .66*pose.width,.28*pose.height,.55*pose.width,t,.15+heat*.48,heat,.52,true);
    const c=Math.round((cast.star===4?PARTICLES.criticalCharge:PARTICLES.charge)*this.q.particles);
    for(let i=0;i<c;i++){
      const a=i*2.39996+t*(1+i%3*.29)*(i%2?-1:1),fade=.34+heat*.60;
      const r=(.39+seed(i)*spread*.30)*(1-.72*soften);
      const y=.23+((i%13)/12)*(.7+heat)*(1-.32*soften)+Math.sin(t*4+i)*.15;
      this.pool.spark(center.x+Math.cos(a)*r,y,center.z+Math.sin(a)*r,3+seed(i+390)*10,i%7,fade);
      if(cast.star>=3&&i%4===0&&age>.31){
        const size=.09+seed(i+23)*.14;
        this.pool.stone(i%8===0,center.x+Math.cos(a)*r,y,center.z+Math.sin(a)*r,size,size*.89,size,a,t);
      }
    }
  }
  smallBursts(age){
    const {cast,spec:s}=this;
    if(cast.star===2&&age>=s.launch){
      for(const mark of cast.timeline){
        if(mark.cue!=='shard'||age>=mark.at)continue;
        const land=mark.at-s.bounce,p=doomProgress(age,s.launch,land),a=mark.index*2.39;
        const from=this.center,to=at(mark.x,mark.lane);
        const x=mix(from.x,to.x,p)+Math.sin(a)*wave(p,0,1)*.24;
        const z=mix(from.z,to.z,p)+Math.cos(a)*wave(p,0,1)*.25;
        const y=mix(1.62,.17,p)+Math.sin(p*Math.PI)*(1.2+mark.index*.12);
        const bounce=wave(age,land,mark.at)*.26;
        const size=.24+(mark.index%3)*.047;
        this.pool.stone(true,x,y+bounce,z,size,size*1.75,size,a+p*15,p*12);
        for(let j=1;j<=PARTICLES.shardTrail+this.q.detail;j++){
          const f=Math.max(0,p-j*.03);
          this.pool.spark(mix(from.x,to.x,f),mix(1.62,.17,f)+Math.sin(f*Math.PI)*(1.2+mark.index*.12),mix(from.z,to.z,f),
            16-j*1.25,j%3?1:4,.85-j*.095);
        }
      }
    }
    for(const mark of cast.timeline){
      const t=age-mark.at;
      if(t<0||t>2.48)continue;
      if(['cataclysm','fracture','compression'].includes(mark.cue))continue;
      const main=['center','core'].includes(mark.cue);
      const vent=mark.cue==='vent'||mark.cue==='fault'||mark.cue==='meteor'&&mark.index>=4&&mark.index<8;
      const scale=main?s.scale:vent?.50+(mark.index%4)*.14:.56+(mark.index%3)*.12;
      this.impact(mark,t,scale,{main,vent});
    }
  }
  impact(mark,t,scale,{main=false,vent=false}={}){
    const {cast,spec:s}=this,key=mark.cue+mark.index,pos=at(mark.x,mark.lane),pt=doomProgress(t,0,1.9);
    const rise=doomEase(t,0,vent?.32:.63),fade=1-doomEase(t,.52,main?2.45:1.38);
    const front=doomProgress(t,0,vent?.69:.86);
    const jet=vent?1.83:main?1.85:1.36;
    const radius=scale*(.33+rise*.93+pt*.36);
    this.cloud(key+'cloud',pos,radius,scale*(.11+rise*jet),radius*.78,t,fade*(vent?.56:1.08),
      1.65*(1-doomEase(t,0,main?1.2:.79)),vent?1:0);
    this.shell(key+'pressure',pos,scale*(.25+front*1.49),scale*(.15+front*.67),scale*(.24+front*1.31),
      t,(1-front)*.60,.88);
    this.ground(key+'ring','wave',pos,scale*2.22,scale*1.94,(1-front)*.91,t,.15+front*.86,.76);
    this.ground(key+'soot','scorch',pos,scale*1.48,scale*1.26,fade*.56,t,1,1-pt);
    if(vent){
      const flame=wave(t,0,.62);
      this.shell(key+'lava',pos,scale*(.22+rise*.24),scale*(.15+rise*2.31),scale*.39,
        t,flame*.91,1,.57);
      this.lava(key+'stream',pos.clone().setY(.24+scale*rise*.88),scale*.84,
        scale*(.24+rise*1.75),t,flame*.95,1);
    }
    if(main||t<1)this.fragments(pos,t,main?s.particles:(cast.star===4?PARTICLES.disasterImpact:PARTICLES.landImpact),scale*(vent?1.03:1.38),
      scale*(vent?3.7:2.4),vent?'vent':'burst',cast.id*39+mark.index*77);
  }
  matter(age){
    const {cast,spec:s,center,pool}=this;
    const t=Math.min(age,s.hold),lift=doomEase(t,s.materialize,s.rain),
      pull=doomEase(t,s.collapse,s.hold),violent=doomEase(t,s.rain-.14,s.rain+.43);
    const open=violent*(1-pull),delay=doomEase(t,s.materialize,s.materialize+.28);
    if(age>=s.consume||delay<=0)return;
    const flare=wave(t,s.materialize,s.rain+.11);
    this.shell('skyColumn',center,.72+flare*.27,6.6*flare,.62+flare*.27,t,flare*.53,.54,.65);
    this.lava('skyStream',center.clone().setY(2.92*flare),1.27,5.8*flare,t,flare*.69,1);
    this.ground('faultNetwork','cracks',center,8.55,5.55,.92*(lift*(1-pull)),t,.35+lift*.76);
    this.ground('cinders','haze',center,8.3,5.4,.38*open,t);
    for(const mark of this.meteors){
      const i=mark.index,a=i*TAU/this.meteors.length+t*(i%2?.55:-.38),r=3.0+(i%4)*.71;
      const falling=doomProgress(t,mark.at-.62,mark.at),hit=t>=mark.at;
      const unwind=hit?1-violent*.40:1;
      const orbit=new T.Vector3(center.x+Math.cos(a)*r,3.5+i%3*.66,center.z+Math.sin(a)*r*.83);
      const dest=at(mark.x,mark.lane,.21);
      const p=falling**2.22;
      orbit.lerp(dest,p);
      if(i>=8&&this.meteors[i-i%2+1]){
        const first=this.meteors[i-i%2],second=this.meteors[i-i%2+1];
        const meet=first.at-.24;
        const collision=new T.Vector3(mix(first.x,second.x,.5),2.57,laneZ(mix(first.lane,second.lane,.5)));
        const approach=doomEase(t,meet-.21,meet)*(1-doomEase(t,meet,meet+.13));
        orbit.lerp(collision,approach);
        if(i%2===0&&t>=meet&&t<meet+.48){
          const age=t-meet,spread=doomProgress(age,0,.48),radius=.38+spread*1.88;
          this.shell('meteorCollision'+i,collision,radius,radius*.21,radius,age,(1-spread)*.83,.75,.89,true);
          this.fragments(collision,age,PARTICLES.airCollision,1.87,1.15,'burst',i*163);
          if(this.q.detail)pool.lightning(collision,collision.clone().add(new T.Vector3(radius,.43,-radius*.63)),i*61,t);
        }
      }
      if(hit&&t<s.collapse)continue;
      orbit.lerp(center.clone().setY(.76),pull);
      const grow=doomEase(t,s.materialize+i*.044,s.rain-.15)*unwind;
      const size=(.32+(i%4)*.10)*grow*(1-pull*.55);
      pool.stone(true,orbit.x,orbit.y,orbit.z,size,size*.93,size,4*t+i,t*1.4+i);
      if(!hit&&falling>.04){
        const tailCount=PARTICLES.meteorTrail+this.q.detail*3;
        for(let j=1;j<=tailCount;j++){
          const tail=orbit.clone().lerp(dest,-j*.075);
          const limit=(1-j/(1+tailCount))*grow;
          pool.spark(tail.x+Math.sin(i+j)*j*.054,tail.y+j*.16,tail.z+j*.052,21-j*.71,j%4===0?4:1,limit*.90);
          if(i<4&&falling>.46&&j%3===0){
            const spread=(falling-.42)*(j*.13+.3);
            pool.stone(true,tail.x+Math.sin(j*3+i)*spread,tail.y-j*spread*.28,
              tail.z+Math.cos(j*2+i)*spread,.12*limit,.19*limit,.12*limit,a+j,t*4+j);
          }
        }
      }
      if(i%2===0&&falling<.75&&this.q.detail)
        pool.lightning(orbit,center.clone().lerp(orbit,.41).setY(1.1),i*93,t);
    }
    for(let i=0;i<s.islands;i++){
      const a=i*TAU/s.islands-t*.37,r=5.6+(i%2)*.39;
      const drift=doomEase(t,s.rain+.20+i*.09,s.collapse);
      const x=mix(center.x+Math.cos(a)*r,center.x,pull);
      const z=mix(center.z+Math.sin(a)*r*.78,center.z,pull);
      const y=mix(.18+lift*(1.83+(i%3)*.45)-drift*.74,.77,pull);
      const rock=.90*lift*(1-.71*drift)*(1-.78*pull);
      pool.stone(false,x,y,z,rock,rock*.65,rock*.93,a,drift*1.2);
      pool.stone(false,x-.29*rock,y-.28*rock,z+.19*rock,rock*.58,rock*.88,rock*.52,a+.76,.47+drift);
      const fall=lift*(1-drift*.73)*(1-pull)*Math.max(.1,y-.13);
      this.lava('islandFall'+i,new T.Vector3(x+.29*rock,y-.47*fall,z+.28*rock),
        rock*.67,fall,t,lift*(1-drift*.89)*(1-pull)*.82,-1);
      for(let j=0;j<PARTICLES.lavaDrips+this.q.detail*2;j++){
        const phase=(t*1.5+j*.174+i*.21)%1,drop=y-phase*(.83+y*.71)*(1-pull);
        pool.spark(x+(j%4-1.5)*.14+phase*.14,drop,z+.31+phase*.15,(16+seed(j+i)*11)*lift,1,
          (1-phase)*(.88-.43*pull));
        if(drift>.21&&j%3===0)pool.stone(true,x+(j-2)*.19,drop,z+.32,.10*lift,.15*lift,.11*lift,j+t*7,t*j);
      }
    }
    const crystals=Math.round(s.crystals*(.45+.55*this.q.particles));
    for(let i=0;i<crystals;i++){
      const a=i*2.39996,r=Math.sqrt(seed(i*7))*6.16;
      const growth=doomEase(t,s.materialize+seed(i+49)*.59,s.rain+.29),spill=doomEase(t,s.rain+seed(i+81),s.collapse);
      const x=mix(center.x+Math.cos(a)*r,center.x,pull),z=mix(center.z+Math.sin(a)*r*.75,center.z,pull);
      const h=(.20+seed(i+71)*.63)*growth*(1-.76*spill)*(1-.70*pull);
      pool.stone(true,x,h*.64+pull*.46,z,h*.44,h,h*.49,a,Math.sin(a)*(.39+spill*.84));
      if(spill>.2&&i%3===0)pool.spark(x,h+.45*spill,z,.8+spill*11,1,(1-pull)*.68);
      if(i%3===0&&spill>0&&spill<.93){
        this.fragments(new T.Vector3(x,h*.74,z),spill*.42,PARTICLES.crystalBreak,.59,.81,'vent',i*75);
      }
    }
    const vortex=wave(t,s.rain+.09,s.collapse+.16);
    for(let i=0;i<PARTICLES.rockVortex*this.q.particles&&vortex>.015;i++){
      const h=(i%23)/22,a=i*2.4+t*(4.7-h*1.5),r=(.59+h*1.32)*vortex;
      const x=center.x+Math.cos(a)*r,z=center.z+Math.sin(a)*r,y=.25+h*vortex*3.84;
      const size=(.045+seed(i*18)*.16)*vortex;
      pool.stone(i%4===0,x,y,z,size,size*.83,size,a,t*9+i);
      pool.spark(x,y,z,5+9*vortex,i%3===0?1:3,vortex*.62);
    }
    if(t>=s.collapse){
      const phase=doomProgress(t,s.collapse,s.hold);
      const tight=1-phase;
      for(let ring=0;ring<3;ring++){
        const r=.32+(3.4+ring*.59)*tight,dir=ring%2?1:-1;
        this.shell('fusion'+ring,center.clone().setY(.46+ring*.28),r,r*.32,r,t,phase*.74,ring===2?.32:1,.89,true);
        for(let i=0;i<PARTICLES.collapseRing*this.q.particles;i++){
          const a=i*.81+t*(4+ring*1.63)*dir,y=.37+ring*.29+Math.sin(i*4+a*2)*r*.27;
          pool.spark(center.x+Math.cos(a)*r,y,center.z+Math.sin(a)*r,6+seed(i+ring)*12,ring===2?4:ring,phase*.91);
          if(i%5===0)pool.stone(true,center.x+Math.cos(a)*r,y,center.z+Math.sin(a)*r,.09,.16,.09,a,t);
        }
      }
      this.shell('singularity',center.clone().setY(.78),.25+phase*.14,.29+phase*.14,.25+phase*.14,t,phase,1,0,true);
    }
  }
  cataclysm(age){
    const {cast,spec:s,center,pool}=this;
    const t=age-s.consume;
    if(t<0)return;
    const end=s.duration-s.consume,past=doomProgress(t,0,end),rise=doomEase(t,0,.79);
    const fade=1-doomEase(t,s.embers-s.consume,end);
    const scale=s.scale,pressure=doomProgress(t,0,.96),core=wave(t,0,.65);
    this.shell('whiteBlast',center.clone().setY(.49+core*.81),.15+scale*.56*core,.12+scale*.44*core,.17+scale*.51*core,
      t,core,1,0,true);
    this.shell('upperDome',center,scale*(.21+pressure*1.46),scale*(.21+pressure*.88),scale*(.18+pressure*1.27),
      t,(1-pressure)*.80,.38);
    this.cloud('mushroomCloud',center,scale*(.31+rise*.53+past*.14),scale*(.19+rise*.83),
      scale*(.26+rise*.52),t,fade*1.29,1.58*(1-doomEase(t,.38,1.46)));
    this.ground('ashSheet','haze',center,scale*(.58+pressure*1.13),scale*(.46+pressure*.78),
      fade*.72,t,1,.22);
    this.ground('finalFissures','cracks',center,scale*1.50,scale*1.03,fade*(1-.31*past),t,.41+pressure*.65);
    for(let i=0;i<3;i++){
      const p=doomProgress(t,i*.13,.67+i*.27);
      if(p<=0||p>=1)continue;
      const r=scale*(.15+p*(1.68-i*.13)),y=.52+i*.42+rise*.34;
      this.shell('fireCloud'+i,center.clone().setY(y),r,r*(.29-i*.037),r*.92,t,(1-p)*.68,.73,.95,true);
      this.ground('rockWave'+i,'wave',center,scale*1.80,scale*1.43,(1-p)*.84,t,.14+p*.84,.59);
      const stones=Math.round(PARTICLES.rockWave[i]*this.q.particles);
      for(let j=0;j<stones;j++){
        const a=j*TAU/stones+i*.897,k=seed(j+i*67),d=r*(.89+.19*k),b=wave(p,0,1);
        const h=(.09+.23*k)*(1-p),x=center.x+Math.cos(a)*d,z=center.z+Math.sin(a)*d*.82;
        pool.stone(false,x,.12+b*(.48+k*.80),z,h,h*.79,h,a+p*9,p*j);
      }
    }
    for(const mark of this.faults){
      const v=t-.14-mark.index*.024;
      if(v<0||v>.78)continue;
      const pos=at(mark.x,mark.lane),f=wave(v,0,.78);
      this.shell('finalJet'+mark.index,pos,.18+f*.63,.21+f*(2.4+mark.index%4*.50),.36+f*.37,v,
        f*.48,.79,.46);
      this.lava('finalFlow'+mark.index,pos.clone().setY(.25+f*(1.05+mark.index%4*.24)),.34+f*.63,
        f*(2.4+mark.index%4*.50),v,f*.80,1);
      if(mark.index%2===0&&this.q.detail)pool.lightning(pos.clone().setY(1.1+f),pos.clone().setY(2.65+f*.91),mark.index*61,t);
    }
    this.fragments(center,t,s.particles,scale*.98,scale*1.0,'final',cast.id*61);
    this.fragments(center,t-.41,s.particles*.52,scale*.67,scale*.55,'final',cast.id*70+271);
  }
  update(cast,time){
    const age=time-cast.start,s=this.spec;
    const frozen=cast.star===4&&age>=s.hold&&age<s.consume;
    this.start();this.charge(age);this.smallBursts(frozen?s.hold:age);
    if(cast.star===4){this.matter(age);this.cataclysm(age);}
    if(age>=s.consume){
      const f=1-doomEase(time,cast.end-.62,cast.end);
      this.ground('afterburn','scorch',this.center,s.scale*1.24,s.scale*.92,f*.77,age,1,1-(age-s.consume)/(s.duration+s.afterglow));
    }
  }
  dispose(){
    this.root.removeFromParent();
    for(const node of this.nodes.values())node.material.dispose();
    this.nodes.clear();
  }
}

export class DoomCataclysmVFX{
  constructor(world){
    this.world=world;this.entries=new Map();this.pool=new DoomPool(world);this.ash=[];
    this.plane=new T.PlaneGeometry(2,2);
    this.volume=new T.BoxGeometry(2,1,2).translate(0,.5,0);
    this.stream=new T.CylinderGeometry(.33,.25,1,12,12,true);
    this.dome=new T.SphereGeometry(1,38,22,0,TAU,0,Math.PI/2);
    this.orb=new T.SphereGeometry(1,34,20);this.ray=new T.Vector3();this.localOrigin=new T.Vector3();this.lens=new DoomHeatLens();
  }
  event(e){
    const {effects,reduced}=this.world;
    if(e.doomAsh){
      this.ash.push({pos:at(e.x,e.lane,.39),at:e.at,id:e.id});return;
    }
    if(e.type!=='doomBurst')return;
    if(e.cue==='compression'){effects.metalTone(.64,true);return;}
    const main=['center','core','fracture','cataclysm'].includes(e.cue);
    if(main){
      effects.tone('boom');effects.metalTone(e.cue==='cataclysm'?.91:.43);
    }else if(e.index%3===0)effects.metalTone(e.star===4?.38:.20);
    const force=e.cue==='cataclysm'?.20:e.cue==='fracture'?.135:e.cue==='core'?.113:main?.072:.027;
    if(!reduced)effects.shake=Math.max(effects.shake,force);
  }
  update(b){
    const {world}=this;
    world.camera.getWorldDirection(this.ray);
    const active=new Set();this.screen=null;this.pool.reset();
    for(const cast of b.doomCasts??[]){
      active.add(cast.id);
      let view=this.entries.get(cast.id);
      if(!view){view=new DisasterView(this,cast);this.entries.set(cast.id,view);}
      view.update(cast,b.time);
      const s=view.spec,t=b.time-cast.start;
      if(cast.star<3)continue;
      const big=cast.star===4,pressure=doomProgress(t,s.consume,s.consume+.92);
      const tremor=big?doomEase(t,s.materialize,s.rain)*.28:doomEase(t,s.first,s.collapse)*.14;
      const collapse=big?doomEase(t,s.collapse,s.hold):0;
      const darken=big?doomEase(t,0,1.4)*(1-doomEase(t,s.embers,s.duration))*(.48+.22*collapse):0;
      const heat=(t>=s.consume?Math.sin(Math.PI*pressure)*.86:tremor+collapse*.33)*doomQuality(world).warp;
      const p=view.center.clone().applyMatrix4(world.scene.matrixWorld).project(world.camera);
      const candidate={x:p.x*.5+.5,y:p.y*.5+.5,warp:heat,darken,pulse:pressure*.76,
        clock:big&&t<s.consume?Math.min(t,s.hold):t};
      if(!this.screen||darken+heat>this.screen.darken+this.screen.warp)this.screen=candidate;
    }
    for(const [id,view] of this.entries)if(!active.has(id)){view.dispose();this.entries.delete(id);}
    const quality=doomQuality(world);
    this.ash=this.ash.filter(item=>{
      const age=b.time-item.at;
      if(age>=1.45)return false;
      for(let i=0;i<PARTICLES.ash*quality.particles;i++){
        const k=item.id*31+i,a=seed(k)*TAU,d=.19+age*(.22+seed(k+69)),f=1-doomEase(age,.20,1.45);
        this.pool.spark(item.pos.x+Math.cos(a)*d,item.pos.y+age*(.17+seed(k+13))-.23*age*age,
          item.pos.z+Math.sin(a)*d,3+seed(k+9)*9,i%5===0?6:2,f*.92);
      }
      return true;
    });
    this.pool.flush(b.time);
  }
  get glowing(){return this.entries.size>0;}
  render(renderer,scene,camera){return this.lens.render(renderer,scene,camera,this.screen);}
  clear(){
    for(const view of this.entries.values())view.dispose();
    this.entries.clear();this.ash=[];this.screen=null;this.pool.reset();this.pool.flush(0);
  }
  dispose(){
    this.clear();this.pool.dispose();this.lens.dispose();
    for(const geo of [this.plane,this.volume,this.stream,this.dome,this.orb])geo.dispose();
  }
}

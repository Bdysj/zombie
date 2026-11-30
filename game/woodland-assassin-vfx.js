import * as T from './three.js';
import {RULES,WOODLAND_MUSHROOM,cellX,laneZ} from './config.js';
import {WOODLAND_STARS} from './woodland-mushroom-skill.js';
import {WOODLAND_ATTACK} from './woodland-mushroom-vfx.js';
import {TAU,energySurface,groundPoint,mix,progress,releaseMesh,setEnergy,smooth} from './melee-visuals.js';
import {PINK,PURPLE,SCARLET,SHADOW,STEEL,WoodlandNightScreen,assassinDust,bloodMoon,crescentGeometry,mirrorSkin,
  scarletBlade,trailSkin,woodlandQuality} from './woodland-assassin-materials.js';

const BOARD_X=cellX((RULES.cols-1)/2),BOARD_Z=laneZ((RULES.lanes-1)/2);
const MOON={x:BOARD_X+1.41,y:2.14,z:-3.40};
const PARTICLES={leaves:164,spores:150,splinters:162,impact:15,branches:32,echoes:12};
const RAND=value=>{const n=Math.sin(value*15.77+31.65)*40513.195;return n-Math.floor(n);};
const E=(age,from,to)=>smooth(age,from,to);
const crest=(age,from,to)=>Math.sin(Math.PI*progress(age,from,to));
const V=(x,y,z)=>new T.Vector3(x,y,z);
const targetAt=(target,y=.75)=>V(target.x,y,laneZ(target.lane));
const fadeOut=(age,s)=>1-E(age,s.returnAt??s.verdict,s.duration);
const limit=(n,a,b)=>Math.max(a,Math.min(b,n));

function leafGeometry(){
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([
    -.78,0,0, .03,.22,.08, 1,0,0, -.78,0,0, 1,0,0, .09,-.19,.03,
    -.78,0,0, .03,.04,.16, .03,.22,.08, 1,0,0, .03,.22,.08, .03,.04,.16],3));
  geometry.computeVertexNormals();return geometry;
}

function trees(){
  const path=new T.CatmullRomCurve3([V(0,0,0),V(.06,.28,0),V(-.10,.64,.03),V(.12,1,.09)]);
  return new T.TubeGeometry(path,8,.12,5);
}

class WoodlandPools{
  constructor(world){
    this.world=world;this.dummy=new T.Object3D();this.color=new T.Color();this.position=V(0,0,0);
    this.batch=(geometry,material,capacity,glow=false)=>{
      const mesh=new T.InstancedMesh(geometry,material,capacity);
      mesh.frustumCulled=false;mesh.count=0;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.setColorAt(0,this.color.setHex(0xffffff));world.scene.add(mesh);
      if(glow)world.bloom.mark(mesh);
      return mesh;
    };
    const glint=(alpha,blend=T.NormalBlending)=>new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:alpha,
      blending:blend,depthWrite:false,side:T.DoubleSide,toneMapped:false});
    this.blades=this.batch(crescentGeometry(),scarletBlade(),820,true);
    this.leaves=this.batch(leafGeometry(),glint(.87),480);
    this.shards=this.batch(new T.OctahedronGeometry(1,0),glint(.54),760);
    this.forest=this.batch(trees(),new T.MeshBasicMaterial({color:0xffffff,toneMapped:false}),230);
    this.points=assassinDust(2600);world.scene.add(this.points);
    const geometry=new T.BufferGeometry(),count=3600*12;
    for(const name of ['position','color'])geometry.setAttribute(name,new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage));
    for(const name of ['fade','side'])geometry.setAttribute(name,new T.BufferAttribute(new Float32Array(count),1).setUsage(T.DynamicDrawUsage));
    this.trails=new T.Mesh(geometry,trailSkin());this.trails.frustumCulled=false;
    this.drawn=[this.blades,this.leaves,this.shards,this.forest];
    this.trails.renderOrder=8;this.blades.renderOrder=7;this.points.renderOrder=5;this.shards.renderOrder=6;
    world.scene.add(this.trails);world.bloom.mark(this.trails);
    this.begin();this.end(0);
  }
  begin(){
    for(const mesh of this.drawn)mesh.count=0;
    this.dustCount=this.vertices=0;
  }
  model(mesh,x,y,z,w,h,d,rx,ry,rz,color,brightness=1){
    if(w<.005||mesh.count>=mesh.instanceMatrix.count)return;
    const obj=this.dummy,i=mesh.count++;
    obj.position.set(x,y,z);obj.rotation.set(rx,ry,rz);obj.scale.set(w,h,d);obj.updateMatrix();
    mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,this.color.setHex(color).multiplyScalar(brightness));
  }
  dust(x,y,z,size,alpha,color){
    if(alpha<.01||this.dustCount>=2600)return;
    const i=this.dustCount++,dst=this.points.geometry.attributes,c=this.color.setHex(color);
    dst.position.setXYZ(i,x,y,z);dst.color.setXYZ(i,c.r,c.g,c.b);
    dst.diameter.setX(i,size);dst.opacity.setX(i,alpha);
  }
  vertex(x,y,z,side,fade,color){
    const i=this.vertices++,a=this.trails.geometry.attributes;
    a.position.setXYZ(i,x,y,z);a.color.setXYZ(i,color.r,color.g,color.b);
    a.side.setX(i,side);a.fade.setX(i,fade);
  }
  trace(a,b,bend,width,alpha,tint,segments=5){
    if(alpha<.015||this.vertices+segments*12>=this.trails.geometry.attributes.fade.count)return;
    const dx=b.x-a.x,dz=b.z-a.z,len=Math.max(.02,Math.hypot(dx,dz)),nx=-dz/len,nz=dx/len;
    const c=this.color.setHex(tint),v=(p,side)=>{
      const arc=Math.sin(Math.PI*p),w=width*(.10+.90*arc)*side;
      const curve=bend*arc;
      this.vertex(mix(a.x,b.x,p)+nx*(curve+w*.19),mix(a.y,b.y,p)+w+nz*curve*.19,
        mix(a.z,b.z,p)+nz*(curve+w*.19),side,alpha*(.20+.80*arc),c);
    };
    for(let j=0;j<segments;j++){
      const p=j/segments,q=(j+1)/segments;
      for(const side of [-1,1]){v(p,0);v(q,0);v(p,side);v(p,side);v(q,0);v(q,side);}
    }
  }
  end(clock){
    this.blades.material.uniforms.clock.value=clock;
    for(const mesh of this.drawn){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;}
    for(const [node,count] of [[this.points,this.dustCount],[this.trails,this.vertices]]){
      node.geometry.setDrawRange(0,count);
      for(const attribute of Object.values(node.geometry.attributes))attribute.needsUpdate=true;
    }
  }
  dispose(){
    for(const node of [...this.drawn,this.points,this.trails]){
      releaseMesh(node);
      if(node.isInstancedMesh)node.dispose();
    }
  }
}

export function woodlandActorPose(cast,basic,time){
  if(cast?.star===3)return null;
  if(!cast&&!basic)return null;
  if(!cast){
    const age=progress(time,basic.start,basic.end);
    return {frame:age,direction:basic.direction,opacity:1,height:1-.12*crest(age,0,1),lean:.075*crest(age,0,1)};
  }
  const a=time-cast.start,s=WOODLAND_STARS[cast.star-1];
  if(cast.star===1){
    const beat=s.beats.find(t=>a<=t+.115)??s.beats.at(-1),phase=progress(a,beat-.17,beat+.13);
    return {frame:phase,opacity:1,height:1-.25*crest(a,0,s.duration),lean:.14*crest(a,0,s.duration)};
  }
  if(cast.star===2)return {frame:.62,opacity:1-.81*crest(a,0,s.duration),height:1-.21*crest(a,0,s.duration),lean:.05};
  if(cast.star===4)return {frame:a<s.converge?.52:progress(a,s.converge,s.verdict),opacity:1-.64*crest(a,0,s.duration),height:1,lean:.07};
  return {frame:a<s.release?.64:progress(a,s.release,s.returnAt),opacity:1-.97*E(a,0,.65)*(1-E(a,s.returnAt,s.duration)),height:1,lean:0};
}

class AssassinView{
  constructor(owner,cast){
    this.owner=owner;this.world=owner.world;this.pool=owner.pool;this.id=cast.id;
    this.root=new T.Group();this.world.scene.add(this.root);this.nodes=new Map();
    this.origin=targetAt(cast.origin,.16);this.bandZ=null;this.atlas=owner.world.actors;
  }
  use(key,create){
    let node=this.nodes.get(key);
    if(!node){node=create();this.root.add(node);this.nodes.set(key,node);}
    node.visible=true;return node;
  }
  field(key,style,pos,width,depth,alpha,age,color=SCARLET){
    if(alpha<.014)return;
    const mesh=this.use(key,()=>energySurface(this.world,color,style));
    mesh.rotation.x=-Math.PI/2;mesh.position.copy(pos);
    setEnergy(mesh,{width,height:depth,age,strength:alpha,color});
  }
  portal(key,pos,angle,width,height,alpha,clock,glass){
    if(alpha<.014)return;
    const mesh=this.use(key,()=>{
      const node=new T.Mesh(this.owner.panel,mirrorSkin());node.renderOrder=4;
      this.world.bloom.mark(node);return node;
    });
    mesh.position.copy(pos);mesh.quaternion.copy(this.world.camera.quaternion);
    mesh.rotateY(angle*.49);mesh.rotateZ(angle*.24+.17);
    mesh.scale.set(width,height,1);
    const u=mesh.material.uniforms;u.clock.value=clock;u.power.value=alpha;u.glass.value=glass;
  }
  sprite(key,pos,direction,phase,scale,opacity,color){
    if(!this.atlas.meta[WOODLAND_ATTACK]||opacity<.019)return;
    const sprite=this.use(key,()=>{
      const node=this.atlas.plane(WOODLAND_ATTACK,1);
      node.userData.assassinWidth=node.scale.x;
      node.material.toneMapped=false;node.renderOrder=6;
      return node;
    });
    sprite.position.copy(pos);sprite.quaternion.copy(this.world.camera.quaternion);
    sprite.rotateZ((phase-.5)*.30*direction);sprite.rotateY(.12*Math.sin(phase*TAU));
    sprite.scale.set(sprite.userData.assassinWidth*scale*direction,scale,1);
    sprite.material.color.setHex(color);sprite.material.opacity=opacity;
    this.atlas.frame(sprite,WOODLAND_ATTACK,Math.min(.99,phase)*this.atlas.meta[WOODLAND_ATTACK].totalMs,true);
  }
  moon(age,s){
    const rise=E(age,.02,.80),fade=fadeOut(age,s),split=E(age,s.verdict-.12,s.returnAt+.32);
    const size=1.13+rise*.53;
    for(let i=0;i<2;i++){
      const node=this.use('moon'+i,()=>{
        const mesh=new T.Mesh(this.owner.moons[i],bloodMoon());
        mesh.renderOrder=-12;return mesh;
      });
      const sign=i?1:-1;
      node.position.set(MOON.x+sign*split*.58,MOON.y-1.71*(1-rise)+sign*split*.38,MOON.z-sign*split*.09);
      node.rotation.set(.08,0,.46+sign*split*.13);
      node.scale.setScalar(size);
      const u=node.material.uniforms;
      u.clock.value=age<s.release?Math.min(age,s.hold):age;
      u.power.value=rise*fade*(1-.18*E(age,s.mirrorsAt,s.hunt));u.edge.value=split;
    }
    if(split>.02){
      const a=V(MOON.x-3.11,MOON.y-1.11,MOON.z+.05),b=V(MOON.x+3.48,MOON.y+1.33,MOON.z+.04);
      this.pool.trace(a,b,.028,.105,split*fade,STEEL,8);
    }
  }
  forest(age,s){
    const t=Math.min(s.hold,age),growth=E(t,.08,s.mirrorsAt),split=E(age,s.release,s.returnAt),
      fade=fadeOut(age,s),p=this.pool;
    for(let i=0;i<PARTICLES.branches;i++){
      const a=i*TAU/PARTICLES.branches,shift=RAND(i*31)*.62;
      const x=BOARD_X+Math.cos(a)*(6.43+shift),z=BOARD_Z+Math.sin(a)*(3.72+shift);
      const h=(.75+RAND(i+42)*2.87)*growth*(1-.81*split);
      const flicker=split*RAND(i+67)*.68;
      p.model(p.forest,x+Math.cos(a)*flicker,.1+flicker*.75,z+Math.sin(a)*flicker,.69,h,.58,
        0,a,.13*Math.cos(a)+flicker,0x2c132b,.53+.37*fade);
      for(let j=0;j<3;j++){
        const dir=j%2?1:-1,b=a+j*.47;
        const l=h*(.24+j*.077);
        p.model(p.forest,x,.17+h*(.31+j*.19),z,.35,l,.36,.18,b,dir*(.93+.15*j)+flicker,
          j%2?0x462137:0x2d142c,.65+.32*fade);
      }
    }
  }
  ambient(age,s,big){
    const local=big&&age<s.release?Math.min(age,s.hold):age;
    const p=this.pool,q=this.q,fade=fadeOut(age,s),open=E(age,0,big?s.mirrorsAt:.7);
    const y=big?2.8:1.9,area=big?7:4.4;
    const shards=big?E(age,s.release,s.verdict):0;
    for(let i=0;i<PARTICLES.leaves*q.density;i++){
      const a=i*2.39996+local*(1.1+shards*3)*((i%3===0)?-1:1);
      const r=.38+Math.sqrt(RAND(i+20))*area;
      const x=BOARD_X+Math.cos(a)*(r+.27*shards),z=(this.bandZ??BOARD_Z)+Math.sin(a)*r*(big?.67:.42);
      const h=.14+((RAND(i+65)-local*(.22+i%3*.045)+10)%1)*(y+shards*1.14);
      const size=(.052+RAND(i+500)*.131)*open*fade;
      p.model(p.leaves,x,h,z,size,size*.64,size,local*2+i,a,a*1.4,PINK,i%5===0?1:.72);
    }
    for(let i=0;i<PARTICLES.spores*q.density;i++){
      const a=i*2.399+local*(.33+shards*4.3),r=Math.sqrt(RAND(i+273))*area,sky=RAND(i+186);
      const x=BOARD_X+Math.cos(a)*r,z=(this.bandZ??BOARD_Z)+Math.sin(a)*r*(big?.67:.42);
      const h=.18+(sky+shards*.92)*(y+.32*Math.cos(local+i));
      p.dust(x,h,z,(i%5===0?12:3+RAND(i+29)*5)*fade,open*fade*(i%5===0?.25:.63),i%5===0?SHADOW:i%3===0?STEEL:SCARLET);
    }
  }
  lightning(start,end,clock,alpha,color=SCARLET){
    const points=[start];
    for(let i=1;i<5;i++){
      const x=i/5,r=Math.sin(Math.PI*x)*.18;
      points[i]=start.clone().lerp(end,x).add(V(Math.sin(clock*13+i)*r,r*Math.cos(clock*18+i),r*Math.sin(i*3)));
    }
    points[5]=end;
    for(let i=0;i<5;i++)this.pool.trace(points[i],points[i+1],0,.025,alpha,color,1);
  }
  cut(from,to,life,angle,width,size,salt,fade=1){
    if(life<0||life>=1)return;
    const p=this.pool,intensity=(1-life)**.58*fade;
    const foot=from.clone().lerp(to,.18+life*.79);foot.y+=Math.sin(Math.PI*life)*.28;
    const spin=angle+.20*Math.sin(life*Math.PI*2);
    p.model(p.blades,foot.x,foot.y,foot.z,size*(.69+life*.31),size*.54,size,angle*.52,angle*.81,spin,
      salt%6===0?STEEL:salt%3===0?PINK:SCARLET,intensity);
    p.trace(from.clone().lerp(to,Math.max(0,life-.37)),foot,.16*Math.sin(angle),width,intensity,
      salt%4===0?STEEL:SCARLET,5);
    if(salt%4===0)for(let i=0;i<5;i++){
      const a=angle+i*1.49,d=RAND(salt+i)*life*.78;
      p.dust(foot.x+Math.cos(a)*d,foot.y+d*.58,foot.z+Math.sin(a)*d,3+RAND(i+salt)*7,intensity,
        i%3===0?STEEL:PINK);
    }
  }
  weak(cast,time,s){
    const a=time-cast.start;
    const focus=targetAt(cast.focus);
    const follow=cast.star===2;
    const fade=1-E(a,s.duration-.16,s.duration);
    if(follow){
      const phase=Math.max(0,a-.15)*5.1;
      for(let i=0;i<s.clones;i++){
        const angle=i*TAU/s.clones+Math.floor(phase)*.79;
        const side=V(focus.x+Math.cos(angle)*1.02,.13+.38*Math.sin((phase%1)*Math.PI),focus.z+Math.sin(angle)*.88);
        const launch=E(a,.07,.25)*fade;
        this.sprite('double'+i,side,Math.sign(focus.x-side.x)||1,phase%1,.96,launch*.71,0xff8eb4);
        this.sprite('blur'+i,side.clone().add(V(Math.sin(angle)*.32,.05,Math.cos(angle)*.24)),cast.direction,.62,.91,launch*.27,0xc3386e);
        this.portal('step'+i,side.clone().setY(.59),angle,.47,.66,launch*.57,a,0);
        this.field('smoke'+i,'haze',side.clone().setY(.145),.92,.69,launch*.54,a,SHADOW);
      }
    }
    for(const [i,when] of s.beats.entries()){
      if(a<when||a>when+.35)continue;
      const life=progress(a,when,when+.35);
      const angle=[.05,-.49,.54,-.56,.86,.43,-.78,.35][i%8];
      const orbit=i===s.beats.length-1?cast.direction:i%2?-1:1;
      const from=follow?V(focus.x+orbit*1.33,.58,focus.z+Math.sin(i*1.91)*.95):this.origin.clone().setY(.65);
      const to=follow?V(focus.x-orbit*.68,.51+i%3*.24,focus.z-Math.sin(i*1.91)*.42):
        V(this.origin.x+cast.direction*(RULES.cell*s.reach+.16*i),.57+i%3*.14,this.origin.z+Math.sin(i)*.34);
      this.cut(from,to,life,angle*cast.direction,.065,follow?.79:.92,i);
      if(!follow)this.sprite('swingGhost'+i,from.clone().add(V(cast.direction*.22,-.38,-.09)),cast.direction,.65,1,
        (1-life)*.36,0xff92b1);
    }
    if(a>=s.beats.at(-1)){
      const power=crest(a,s.beats.at(-1),s.duration+.18);
      this.weakMark('finishMark',focus,.43,power,a,follow?STEEL:SCARLET);
    }
  }
  weakMark(key,pos,scale,alpha,t,color){
    if(alpha<.014)return;
    const h=pos.clone().add(V(0,.53,0)),w=scale*Math.max(.4,1-.12*Math.sin(t*5));
    for(let i=0;i<2;i++){
      this.pool.trace(h.clone().add(V(-w,-w*.66,i*.027)),h.clone().add(V(w,w*.66*(i?-1:1),.037)),
        i?.12:-.10,.049,alpha,color,4);
      this.pool.model(this.pool.shards,h.x+Math.cos(t*5+i*Math.PI)*w,h.y+Math.sin(t*7+i)*w,h.z+.085,w*.15,w*.27,w*.12,.3,.8,t,
        color,alpha);
    }
    this.field('seal'+key,'wave',pos.clone().setY(.153),.78*scale*2.4,.69*scale*2.4,alpha*.73,.35,color);
  }
  hunt(cast,age,s){
    const p=this.pool,t=Math.min(age,s.converge),fade=fadeOut(age,s),open=E(age,0,s.hunt);
    const band=laneZ(cast.band+1);this.bandZ=band;
    const center=V(BOARD_X,.15,band),join=E(age,s.converge,s.verdict);
    this.field('field','haze',center,6.83,2.31,open*fade*.72,age,SHADOW);
    this.field('fault','fissure',center.clone().setY(.162),6.68,2.25,open*fade*.52,progress(age,0,2.1),0xb62a58);
    this.ambient(age,s,false);
    for(let i=0;i<s.portals;i++){
      const alt=i%2?1:-1,x=BOARD_X+(i%4-1.5)*2.84,z=band+alt*(.72+RAND(i+71)*.91);
      const entry=V(x,.78+(i%3)*.23,z),angle=(i-.5)*.94;
      this.portal('hunt'+i,entry,angle,1.07,1.44,.82*open*fade,t,0);
      const speed=age<s.overclock?progress(t,s.hunt,s.overclock)*1.3:
        1.3+Math.pow(progress(t,s.overclock,s.converge),1.8)*8.4;
      const phase=(speed+i*.137)%1,swap=Math.floor(speed+i*.137);
      const j=(i+swap*3+1)%s.portals;
      const next=V(BOARD_X+(j%4-1.5)*2.84,.56+Math.sin(phase*Math.PI)*.66,band+(j%2?1:-1)*.76);
      const pos=entry.clone().lerp(next,phase).lerp(entry.clone().setY(.15),join*.48);
      const stealth=1-E(age,s.overclock,s.converge)*.80;
      if(age>=s.hunt){
        this.sprite('hunter'+i,pos.clone().setY(pos.y-.36),Math.sign(next.x-entry.x)||1,phase,1.03,
          fade*open*(.23+.62*stealth),0xffa0c0);
        for(let j=0;j<this.q.trails;j++){
          const ghost=entry.clone().lerp(pos,Math.max(0,1-(j+1)*.15)).setY(pos.y-.41);
          this.sprite('huntEcho'+i+'-'+j,ghost,-alt,phase,.97,fade*open*(.37-j*.10),0xb93268);
        }
        p.trace(entry,next,.22*alt,.064,fade*open*(.20+phase*.62),alt>0?STEEL:PINK,7);
      }
      for(let b=0;b<s.blades/s.portals;b++){
        const tick=i*TAU/s.portals+b*TAU/3+age*4.8,wide=E(age,s.overclock,s.overclock+.31);
        const orbit=V(BOARD_X+Math.cos(tick)*(2.9+b*.91),.61+b*.53+Math.sin(tick*1.7)*.35,band+Math.sin(tick)*1.5);
        const blade=pos.clone().add(V(Math.cos(tick)*.63,b*.32,Math.sin(tick)*.49)).lerp(orbit,wide*(1-join*.63));
        const size=.29+.18*wide;
        p.model(p.blades,blade.x,blade.y,blade.z,size*open,size*.67*open,size,.49,tick,tick*.75,
          b%2===0?PINK:STEEL,fade*(.59+.40*open));
      }
    }
    for(const [i,when] of s.beats.entries()){
      const life=progress(age,when,when+.39);
      if(age<when||life>=1)continue;
      const a=i*2.39996,dist=3.4+(i%4)*.56;
      this.cut(V(BOARD_X+Math.cos(a)*dist,.37+i%4*.31,band+Math.sin(a)*1.63),
        V(BOARD_X-Math.cos(a+.19)*dist,1.42-i%4*.29,band-Math.sin(a)*1.53),life,a*.72,.036,1.07,i,fade);
    }
    const finish=E(age,s.converge,s.verdict);
    if(finish>0){
      for(let i=0;i<s.blades;i++){
        const a=i*2.39,edge=V(BOARD_X+Math.cos(a)*5.66,.44+i%6*.23,band+Math.sin(a)*1.86);
        const to=V(BOARD_X-Math.cos(a+.32)*5.75,1.32-i%5*.23,band-Math.sin(a+.37)*1.81);
        p.trace(edge,to,.38*Math.sin(a),.025+(i%4===0?.032:0),finish*fade,i%3?SCARLET:STEEL,7);
        if(age>=s.verdict)this.cut(edge,to,progress(age,s.verdict,s.duration),a,.087,1.2,i,fade);
      }
      const drift=progress(age,s.verdict,s.duration);
      if(age>=s.verdict){
        this.field('huntPressure','wave',center.clone().setY(.17),6.4,2.08,fade*.72,drift,STEEL);
        for(let i=0;i<PARTICLES.splinters*this.q.density*.55;i++){
          const a=i*2.39996,dist=(1.13+RAND(i+37)*4.83)*drift,span=.083*(1-drift)*(.52+RAND(i+638));
          p.model(p.shards,BOARD_X+Math.cos(a)*dist,.27+RAND(i+30)*1.08+drift*.66,band+Math.sin(a)*dist*.38,
            span,span*1.37,span*.44,a,age*2+i,drift*4+a,i%4?SCARLET:STEEL);
        }
      }
    }
  }
  mirrorPoint(i){
    const angle=i*2.39996,r=Math.sqrt((i+1)/WOODLAND_STARS[4].mirrors);
    return V(BOARD_X+Math.cos(angle)*r*6.12,.59+RAND(i+83)*1.36,
      BOARD_Z+Math.sin(angle)*r*4.04);
  }
  finale(cast,age,s){
    const {pool:p,q}=this;
    const t=age<s.release?Math.min(age,s.hold):age,fade=fadeOut(age,s);
    const opening=E(age,0,s.mirrorsAt),formation=E(t,s.mirrorsAt,s.hunt);
    const burst=E(age,s.release,s.verdict),dissolve=E(age,s.verdict,s.returnAt+.31);
    const hold=E(age,s.hold,s.release),scorch=1-E(age,s.returnAt,s.duration);
    const center=V(BOARD_X,.15,BOARD_Z);
    this.moon(age,s);this.forest(age,s);this.ambient(age,s,true);
    this.field('nightFog','haze',center,8.46,5.10,opening*fade*.66,t,0x301427);
    this.field('mycelium','fissure',center.clone().setY(.165),8.0,5.4,opening*fade*(.56+.24*burst),progress(t,0,2.7),0x872346);
    this.field('cuts','rift',center.clone().setY(.172),8.6,7.1,burst*fade*.65,age,SCARLET);
    const victims=cast.rite.targets,mirrors=Math.min(s.mirrors,q.mirrors);
    const speed=Math.pow(progress(t,s.hunt,s.hold),2.6)*10.8+progress(t,s.hunt,s.hold)*3.6;
    for(let i=0;i<mirrors;i++){
      const base=this.mirrorPoint(i),angle=i*2.39996;
      const born=E(t,s.mirrorsAt+i*.012,s.hunt-.14+i*.007);
      const shatter=E(age,s.release+i*.008,s.verdict-.09+i*.004);
      const rebuild=t>=s.hunt?crest((speed+i*.119)%1,.03,.47)*.72:0;
      const shift=born*(.78+.11*Math.sin(t*4+i))*(1-shatter*.92);
      const pulse=(.78+.21*Math.sin(t*3.1+i))*shift;
      const depth=.86+RAND(i*50)*.44;
      this.portal('glass'+i,base,angle,depth*pulse,.88*depth*pulse,
        born*fade*(1-shatter)*(1-rebuild*.71)*(.70+Math.sin(i)*.11),t,1);
      if(i>=q.ghosts||formation<.012)continue;
      const offset=(i*.131+speed)%1,j=(i+Math.floor(speed+i*.18)*3+5)%mirrors;
      const landing=victims.length?targetAt(victims[(i+Math.floor(speed))%victims.length],.74):this.mirrorPoint(j);
      landing.x+=Math.cos(angle)*.43;landing.z+=Math.sin(angle)*.34;
      const to=landing.clone().lerp(this.mirrorPoint(j),.31);
      const run=E(t,s.hunt,s.hunt+.32);
      const phase=age>=s.release?burst:offset;
      const pos=base.clone().lerp(to,phase*run*scorch);
      pos.y+=Math.sin(phase*Math.PI)*(.52+(i%4)*.08)-.42;
      const motionFade=(1-E(age,s.hunt,s.hold)*.64)*(1-shatter*.32);
      this.sprite('shade'+i,pos,Math.sign(to.x-base.x)||cast.direction,.13+phase*.69,.84+((i%6)*.036),
        born*fade*(.20+motionFade*.60),i%3===0?0xffbfd1:0xff779d);
      if(i%2===0){
        for(let k=1;k<=q.trails;k++){
          const past=base.clone().lerp(pos,1-k*.14);past.y-=k*.055;
          this.sprite('echo'+i+'-'+k,past,cast.direction,.41+phase*.43,.79,fade*run*(.26-k*.052),0xbf2a65);
        }
      }
      if(age>=s.hunt){
        p.trace(base,to,.28*Math.sin(angle),.028+(i%5===0?.026:0),fade*run*(.43+burst*.48),i%4===0?STEEL:PINK,7);
        if(i%7===0&&age<s.verdict)this.lightning(base,to,t,fade*(.37+burst*.55));
      }
      const glassFlight=shatter>0?shatter:rebuild;
      if(glassFlight>0&&glassFlight<1){
        const count=Math.ceil(7*q.density);
        for(let k=0;k<count;k++){
          const a=angle+k*2.81,r=(.48+RAND(k+i*71)*.86)*glassFlight*2.3,size=.094*(1-glassFlight)*(.43+RAND(k+i)*1.23);
          p.model(p.shards,base.x+Math.cos(a)*r,base.y+Math.sin(a)*r*.69,base.z+Math.sin(a)*r*.80,
            size,size*1.56,size*.30,shatter*k,a+age*7,t*7+i,k%3?PINK:STEEL);
        }
      }
    }
    for(let i=0;i<s.moons;i++){
      const a=i*TAU/s.moons+t*.57,high=2.73+Math.sin(a*2+i*.71)*.47;
      const spread=E(t,s.mirrorsAt,s.hunt+i*.019);
      const r=2.86+(i%4)*.52;
      const from=V(BOARD_X+Math.cos(a)*r,high,BOARD_Z+Math.sin(a)*r*.64);
      const to=V(BOARD_X-Math.cos(a)*6.01,1.42+(i%3)*.55,BOARD_Z-Math.sin(a)*4.03);
      const pos=V(MOON.x,MOON.y,MOON.z).lerp(from,spread).lerp(to,burst*(1-.08*(i%4)));
      const orientation=hold*.74+a*.47+burst*1.5;
      p.model(p.blades,pos.x,pos.y,pos.z,(.46+spread*.83)*formation,(.33+spread*.60)*formation,1,
        .24+orientation*.38,a,orientation,i%3===0?STEEL:PINK,fade*(.74+.25*burst));
      if(formation>.2)p.trace(from,pos,.43,.043,formation*fade*(.31+.58*burst),i%4?PINK:STEEL,6);
    }
    const blades=Math.round(s.blades*q.density);
    for(let i=0;i<blades;i++){
      const layer=i%6,tone=i%8===0?STEEL:i%3?SCARLET:PINK;
      const a=i*2.39996+t*(1.46+layer*.47)*(i%2?-1:1);
      const r=2.05+Math.sqrt(RAND(i+171))*5.12;
      const sx=BOARD_X+Math.cos(a)*r,sz=BOARD_Z+Math.sin(a)*r*.63;
      const bend=(i%2?1:-1)*(.24+RAND(i+88)*.32);
      const returnAngle=a+Math.PI*(.83+RAND(i+37)*.38);
      const x=mix(sx,BOARD_X+Math.cos(returnAngle)*r,burst);
      const z=mix(sz,BOARD_Z+Math.sin(returnAngle)*r*.67,burst);
      const y=.22+layer*.48+Math.sin(a*1.68+i)*.33+burst*.45;
      const size=(.14+RAND(i+248)*.25)*formation*fade;
      p.model(p.blades,x,y,z,size,size*.68,size,a*.48,returnAngle,a*1.17+burst*2,
        tone,.60+.35*burst);
      if(i%7===0&&formation>.32){
        p.trace(V(sx,.55+layer*.39,sz),V(x+Math.sin(a)*.49,y,z+Math.cos(a)*.89),bend,.028,
          fade*(.28+.63*burst),tone,4);
      }
    }
    for(let i=0;i<s.cuts;i++){
      const when=s.hunt+(s.hold-s.hunt)*(1-(1-i/s.cuts)**.62);
      if(t<when)continue;
      const a=i*2.39996,r=5.4+RAND(i+84)*1.48;
      const from=V(BOARD_X+Math.cos(a)*r,.38+i%6*.39,BOARD_Z+Math.sin(a)*r*.65);
      const to=V(BOARD_X+Math.cos(a+Math.PI+.2)*r,1.86-i%5*.33,BOARD_Z+Math.sin(a+Math.PI+.16)*r*.66);
      const graced=E(t,when,when+.16);
      const laid=fade*(.22+.18*hold+.44*burst)*(1-.31*graced);
      if(i%3<Math.ceil(q.density*3))p.trace(from,to,.25*Math.sin(a),.017+(i%6===0?.027:0),laid,i%4?SCARLET:STEEL,6);
      this.cut(from,to,progress(t,when,when+.20),a*.81,.052,.88,i,fade);
    }
    for(const [i,mark] of victims.entries()){
      const p0=targetAt(mark,.52),lighting=opening*(1-dissolve);
      this.weakMark('target'+mark.id,p0,.46+(i%4)*.054,lighting*(.67+hold*.28),t,hold>.68?STEEL:SCARLET);
    }
    for(let i=0;i<PARTICLES.echoes&&hold>.04;i++){
      const a=i*2.39996,rad=1.15+i*.35;
      const record=V(BOARD_X+Math.cos(a)*rad,.57+i%4*.72,BOARD_Z+Math.sin(a)*rad*.79);
      this.portal('record'+i,record,a,1+RAND(i+103)*.46,.96,hold*fade*(.26+.21*burst),s.hold-i*.06,.69);
      if(i%2===0)this.sprite('recorded'+i,record.clone().setY(record.y-.35),i%3===0?1:-1,.31+i%4*.15,1.04,hold*fade*.52,0xe6b3e4);
      p.trace(record.clone().add(V(-.96,.22,.03)),record.clone().add(V(1.53,-.39,burst*.88)),.19,.039,
        hold*fade*(.43+.44*burst),i%2?STEEL:SCARLET);
    }
    const apex=V(MOON.x,MOON.y-.73,MOON.z+.66);
    const gather=E(age,s.hold-.2,s.hold+.17)*(1-E(age,s.returnAt,s.duration));
    const recall=E(age,s.returnAt,s.duration);
    const hero=apex.clone().lerp(this.origin,recall);
    this.sprite('apex',hero,cast.direction,.51+burst*.44,1.10,gather*.96,0xffdce6);
    if(recall>0&&recall<1)p.trace(apex,hero,.38,.13,(1-recall)*.92,SCARLET,11);
    const sweep=E(age,s.verdict-.055,s.verdict+.145)*(1-E(age,s.verdict+.09,s.verdict+.31));
    if(sweep>0){
      p.trace(V(BOARD_X-8.3,1.78,BOARD_Z+3.61),V(BOARD_X+8.55,1.13,BOARD_Z-3.24),-.24,.075,sweep,STEEL,13);
      p.trace(V(BOARD_X-8.3,1.71,BOARD_Z+3.76),V(BOARD_X+8.35,1.03,BOARD_Z-3.49),-.29,.037,sweep,SCARLET,12);
    }
  }
  update(cast,time){
    this.q=woodlandQuality(this.world);
    for(const node of this.nodes.values())node.visible=false;
    const age=time-cast.start,s=WOODLAND_STARS[cast.star-1];
    if(cast.star<=2)this.weak(cast,time,s);
    else if(cast.star===4)this.hunt(cast,age,s);
    else this.finale(cast,age,s);
  }
  dispose(){
    this.root.removeFromParent();
    for(const node of this.nodes.values()){
      if(node.geometry!==this.owner.panel&&!this.owner.moons.includes(node.geometry))node.geometry.dispose();
      node.material.dispose();
    }
    this.nodes.clear();
  }
}

function sliceGeometry(sprite,from,to){
  const u=sprite.geometry.attributes.uv;
  const x0=u.getX(0),x1=u.getX(1),y0=u.getY(2),y1=u.getY(0);
  const geometry=new T.BufferGeometry();
  const skew=(x,shift)=>x===0||x===1?x:limit(x+shift,0,1);
  const vertices=[[skew(from,-.12),0],[skew(to,-.12),0],[skew(to,.14),1],[skew(from,.14),1]];
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices.flatMap(([x,y])=>[x-.5,y,0]),3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(vertices.flatMap(([x,y])=>[mix(x0,x1,x),mix(y0,y1,y)]),2));
  geometry.setIndex([0,1,2,0,2,3]);return geometry;
}

export class WoodlandAssassinVFX{
  constructor(world){
    this.world=world;this.entries=new Map();this.swings=[];this.deaths=[];this.pool=new WoodlandPools(world);
    this.screen=new WoodlandNightScreen();this.panel=new T.PlaneGeometry(1.8,2.4);
    this.moons=[new T.SphereGeometry(1,38,24,0,TAU,0,Math.PI/2),new T.SphereGeometry(1,38,24,0,TAU,Math.PI/2,Math.PI/2)];
  }
  capture(e){
    if(e.type!=='woodlandVerdict')return;
    const {world}=this;
    const q=woodlandQuality(world),count=q.trails+4;
    for(const victim of e.victims){
      const entry=world.actors.entries.get(victim.id),sprite=entry?.sprite;
      if(!sprite?.material.map)continue;
      const group=new T.Group();world.scene.add(group);
      group.position.set(victim.x,entry.root.position.y+sprite.position.y,laneZ(victim.lane));
      const material=new T.MeshBasicMaterial({map:sprite.material.map,color:0xfe3159,toneMapped:false,transparent:true,
        opacity:.96,depthWrite:false,side:T.DoubleSide,alphaTest:.05});
      const slices=Array.from({length:count},(_,i)=>{
        const mesh=new T.Mesh(sliceGeometry(sprite,i/count,(i+1)/count),material);
        mesh.scale.copy(sprite.scale);mesh.quaternion.copy(sprite.quaternion);
        group.add(mesh);
        return {mesh,angle:i*2.39996+victim.id,distance:.54+RAND(i*61+victim.id)*1.42};
      });
      this.deaths.push({group,slices,material,start:e.at,id:victim.id,x:victim.x,lane:victim.lane});
    }
  }
  event(e){
    const {effects,reduced}=this.world;
    if(e.type==='woodlandBasicHit'||e.type==='woodlandContact'){
      this.swings.push(e);
      if(e.type==='woodlandBasicHit')effects.tone('shot');
    }
    if(e.type==='woodlandHold')effects.metalTone(.36,true);
    if(e.type==='woodlandFinish'){
      effects.metalTone(e.star===4?.79:.38);
      if(!reduced&&e.star===4)effects.shake=Math.max(effects.shake,.052);
    }
    if(e.type==='woodlandVerdict'){
      effects.metalTone(1);effects.tone('break');
      if(!reduced)effects.shake=Math.max(effects.shake,.086);
    }
  }
  flash(e,time,q,b){
    const age=time-e.at,fade=1-progress(age,0,.37);
    const p=this.pool,pos=groundPoint(e.x,e.lane,.73);
    const marked=e.type==='woodlandContact'&&e.final&&e.star===1&&age<WOODLAND_STARS[0].boost;
    if(marked){
      const target=b.units.find(unit=>unit.id===e.id&&unit.hp>0);
      if(target){
        const seal=targetAt(target,1.13),glint=(1-progress(age,.15,WOODLAND_STARS[0].boost))*(.64+Math.sin(age*12)*.14);
        p.trace(seal.clone().add(V(-.24,-.20,0)),seal.clone().add(V(.24,.20,.02)),.02,.05,glint,SCARLET,4);
        p.trace(seal.clone().add(V(-.18,.18,0)),seal.clone().add(V(.22,-.20,.02)),-.01,.033,glint*.78,PINK,4);
      }else if(fade===0)return false;
    }
    if(fade===0)return marked;
    const bits=Math.ceil(PARTICLES.impact*q.density);
    for(let i=0;i<bits;i++){
      const a=e.id*2.4+i*2.4,d=age*(.63+RAND(i+e.id)*1.7);
      p.dust(pos.x+Math.cos(a)*d,pos.y+d*Math.sin(a)*.58,pos.z+Math.sin(a)*d,
        (3+RAND(e.id+i)*6)*fade,fade*.89,i%4?PINK:STEEL);
    }
    if(e.type==='woodlandBasicHit'){
      const from=groundPoint(e.fromX,e.fromLane,.67);
      p.trace(from,pos.clone().add(V(.29*e.direction,.22,.05)),.07,.058,fade,e.critical?STEEL:SCARLET,6);
      const layers=e.fast?(q.trails+1):1;
      for(let i=0;i<layers;i++){
        const z=(i-(layers-1)*.5)*.17;
        const pt=from.clone().lerp(pos,.45+age*.96);pt.y+=i*.094;
        const width=(.43+i*.088)*fade;
        p.model(p.blades,pt.x,pt.y,pt.z+z,width,width*.64,.52,i*.49,.28*e.direction,.44+i*.73,
          e.critical||i%3===0?STEEL:SCARLET,fade*.88);
      }
    }
    return true;
  }
  death(v,time,q){
    const t=time-v.start,p=progress(t,.09,.64),fade=1-progress(t,.18,.64);
    if(fade===0){this.removeDeath(v);return false;}
    v.material.opacity=fade;
    for(const {mesh,angle,distance} of v.slices){
      const drift=p*distance;
      mesh.position.set(Math.cos(angle)*drift,.10+drift*.72-p*p*.41,Math.sin(angle)*drift*.53);
      mesh.quaternion.copy(this.world.camera.quaternion);mesh.rotateZ(drift*.67*Math.cos(angle));
    }
    const particles=Math.ceil(PARTICLES.splinters*q.density/12),pool=this.pool;
    for(let i=0;i<particles;i++){
      const a=i*2.39996+v.id,r=RAND(i+v.id*31)*p*1.47;
      const x=v.x+Math.cos(a)*r,z=laneZ(v.lane)+Math.sin(a)*r,y=.42+RAND(i+v.id*8)*(.64+p*1.22);
      const size=.078*fade*(.53+RAND(i*3+7)*.79);
      pool.model(pool.shards,x,y,z,size,size*.97,size*.37,a,t*7+i,a+p,i%3?PINK:STEEL);
      pool.dust(x,y+.07,z,5+RAND(i+3)*8,fade*.80,i%3?SCARLET:STEEL);
    }
    return true;
  }
  removeDeath(v){
    v.group.removeFromParent();v.material.dispose();for(const {mesh} of v.slices)mesh.geometry.dispose();
  }
  update(b){
    const live=new Set(),pool=this.pool,q=woodlandQuality(this.world);
    let clock=b.time;
    pool.begin();this.post=null;
    for(const unit of b.units){
      const cast=unit.skill;
      if(cast?.kind!==WOODLAND_MUSHROOM||cast.star===3)continue;
      live.add(cast.id);
      let view=this.entries.get(cast.id);
      if(!view){view=new AssassinView(this,cast);this.entries.set(cast.id,view);}
      view.update(cast,b.time);
      if(cast.star===5){
        const s=WOODLAND_STARS[4],age=b.time-cast.start;
        const paused=age>=s.hold&&age<s.release;
        if(paused)clock=cast.start+s.hold;
        this.post={clock:paused?s.hold:age,shade:E(age,0,s.mirrorsAt)*(1-E(age,s.returnAt,s.duration))*.86,
          tear:(.16*E(age,s.hunt,s.hold)+.88*crest(age,s.release,s.returnAt+.38))*(1-E(age,s.returnAt,s.duration)),warp:q.warp};
      }
    }
    for(const [id,view] of this.entries)if(!live.has(id)){view.dispose();this.entries.delete(id);}
    this.swings=this.swings.filter(e=>this.flash(e,b.time,q,b));
    this.deaths=this.deaths.filter(e=>this.death(e,b.time,q));
    pool.end(clock);
  }
  get glowing(){return this.entries.size>0||this.swings.length>0||this.deaths.length>0;}
  render(renderer,scene,camera){return this.screen.render(renderer,scene,camera,this.post);}
  clear(){
    for(const view of this.entries.values())view.dispose();
    for(const dead of this.deaths)this.removeDeath(dead);
    this.entries.clear();this.swings=[];this.deaths=[];this.post=null;
    this.pool.begin();this.pool.end(0);
  }
  dispose(){
    this.clear();this.screen.dispose();this.pool.dispose();this.panel.dispose();
    for(const moon of this.moons)moon.dispose();
  }
}

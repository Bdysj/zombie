import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {CABBAGE,CABBAGE_VERDICT,CABBAGE_STARS,CABBAGE_SOCKET,cabbageHome,cabbagePoint,cabbageArc,cabbageContactPath,
  clampCabbage as clamp,easeCabbage as ease} from './cabbage-skill.js';
import {StageBursts,captureStageFragments,fieldMesh,luminous,releaseStage,updateStageFragments,TAU} from './stage-effects.js';
import {makeGlow} from './visuals.js';

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const P=p=>V(p.x,p.y,laneZ(p.lane));
const mix=T.MathUtils.lerp,green=0x83be45,jade=0x62e698,gold=0xffeea3,forest=0x2e6828;
const roll=n=>{const v=Math.sin(n*73.783+9.12)*43758.54;return v-Math.floor(v);};
const phase=(t,a,b)=>clamp((t-a)/(b-a));
const center=V(cellX(3),2.26,-1.62);
const ground=.181;

const FLOOR=`
uniform float rim,seed;
void main(){
 vec2 n=q*2.-1.;float r=length(n),a=atan(n.y,n.x);
 float d=r+.066*sin(a*5.+seed)+.047*sin(a*11.+r*16.)+.021*cos(a*21.+seed);
 float fade=1.-smoothstep(.34,.98,d);
 float roots=exp(-abs(sin(a*11.+sin(r*25.)*.65+sin(a*17.+r*60.)*.26))*14.);
 float juice=pow(.5+.5*sin(r*33.-t*4.+sin(a*3.+r*11.)*2.),4.);
 float wave=exp(-abs(d-rim)*23.);
 gl_FragColor=vec4(mix(tint,vec3(.69,.94,.40),wave*.61+roots*.16),
   alpha*fade*(.14+wave*.46+juice*.12+roots*.45));
}`;
const LEAF_LIGHT=`
  vec2 p=leafUv;float v=p.y,s=abs(p.x-.5);
  float mid=exp(-s*59.)*(.57+.4*sin(v*3.14159));
  float side=exp(-abs(sin((v*1.59-s*.60+s*s*.48)*47.))*13.)*smoothstep(.02,.18,s)*(1.-smoothstep(.37,.51,s));
  float tertiary=exp(-abs(sin((v*2.07+s*.92)*73.))*12.)*side*.33;
  float edge=smoothstep(.34,.50,s);
  float fib=.5+.5*sin(v*113.+sin(p.x*46.)*2.);
  float rim=pow(1.-abs(normalize(leafNormal).z),3.1);
  vec3 tint=mix(diffuseColor.rgb*.49,diffuseColor.rgb*.88,.45+fib*.19+rim*.12);
  tint=mix(tint,vec3(.078,.42,.16),mid*.72+side*.38);
  tint=mix(tint,vec3(.64,.83,.19),edge*.28+rim*.10+tertiary);
  diffuseColor.rgb=tint;`;

function leafGeometry(widthSegments=10,heightSegments=16){
  const g=new T.PlaneGeometry(1,1,widthSegments,heightSegments),positions=g.getAttribute('position'),uv=g.getAttribute('uv');
  for(let i=0;i<positions.count;i++){
    const u=uv.getX(i)*2-1,v=uv.getY(i);
    const width=.48*Math.sin(Math.PI*v)**.77*(1+.10*Math.sin(v*29)+.035*Math.cos(v*62));
    positions.setXYZ(i,u*width+(v*v)*.075*Math.sin(v*4),v,
      .33*v*v+u*u*.20*v+Math.abs(u)**2.3*Math.sin(v*19)*.055);
  }
  g.computeVertexNormals();return g;
}
function leafMaterial({translucent=false}={}){
  const bend={value:0},time={value:0};
  const material=new T.MeshStandardMaterial({color:0xffffff,roughness:.68,metalness:.04,side:T.DoubleSide,
      transparent:translucent,opacity:translucent?.54:1,depthWrite:!translucent,emissive:0x10260b,emissiveIntensity:.17});
  material.userData.bend=bend;material.userData.time=time;
  material.customProgramCacheKey=()=> 'cabbage-folding-leaf';
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{leafBend:bend,leafTime:time});
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      varying vec2 leafUv;varying vec3 leafNormal;uniform float leafBend,leafTime;`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        leafUv=uv;leafNormal=normalize(normalMatrix*normal);
        transformed.z+=leafBend*uv.y*uv.y+sin(leafTime*5.+uv.y*8.)*uv.y*uv.y*.047;
        transformed.x+=sin(leafTime*3.+uv.y*5.)*uv.y*uv.y*.027;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec2 leafUv;varying vec3 leafNormal;`).replace('#include <color_fragment>',`#include <color_fragment>${LEAF_LIGHT}`);
  };
  return material;
}

const dummy=new T.Object3D(),color=new T.Color();
const billboardAxis=V(0,0,1);

function projectileMaterial(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const brush=canvas.getContext('2d');
  const wash=brush.createLinearGradient(12,15,51,54);
  wash.addColorStop(0,'#a2c76d');wash.addColorStop(.48,'#dce9ad');wash.addColorStop(1,'#71894a');
  brush.beginPath();brush.moveTo(13,44);
  brush.bezierCurveTo(15,20,34,8,54,12);
  brush.bezierCurveTo(51,25,52,47,29,53);
  brush.quadraticCurveTo(20,54,13,44);
  brush.fillStyle=wash;brush.fill();brush.strokeStyle='#59723d';brush.lineWidth=2;brush.stroke();
  brush.beginPath();brush.moveTo(15,47);brush.quadraticCurveTo(27,26,49,16);
  brush.moveTo(26,33);brush.lineTo(24,24);brush.moveTo(31,28);brush.lineTo(42,31);
  brush.strokeStyle='#6e913f';brush.lineWidth=1.5;brush.stroke();
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  return new T.MeshBasicMaterial({map:texture,side:T.DoubleSide,transparent:true,alphaTest:.09,depthWrite:false,toneMapped:false});
}
function leafInstance(mesh,i,pos,rotation,scale,hex){
  dummy.position.copy(pos);dummy.rotation.set(...rotation);dummy.scale.copy(scale);
  dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,color.setHex(hex));
}

class CabbageStage{
  nodes=new Map();
  constructor(world){this.world=world;this.group=new T.Group();world.scene.add(this.group);}
  use(key,make){
    if(!this.nodes.has(key)){const node=make();this.nodes.set(key,node);this.group.add(node);}
    const node=this.nodes.get(key);node.visible=true;return node;
  }
  hide(){for(const node of this.nodes.values())node.visible=false;}
  bed(key,at,width,depth,t,alpha,rim=.7){
    const node=this.use(key,()=>fieldMesh(new T.PlaneGeometry(2,2),FLOOR,{color:green,
      extra:{rim:{value:rim},seed:{value:roll(width*113)*9}}}));
    node.position.set(at.x,ground,at.z);node.rotation.x=-Math.PI/2;node.scale.set(width,depth,1);
    const u=node.material.uniforms;u.t.value=t;u.rim.value=rim;u.alpha.value=alpha;node.renderOrder=-4;
  }
  core(key,at,size,t,strength=.9){
    const mesh=this.use(key,()=>new T.Mesh(new T.IcosahedronGeometry(1,1),new T.MeshStandardMaterial({
      color:0xc4ff95,roughness:.20,metalness:.21,emissive:0x8fce3a,transparent:true,depthWrite:false
    })));
    mesh.position.copy(at);mesh.rotation.set(t*.62,t*1.64,t*.25);mesh.scale.set(size*.84,size*1.21,size*.84);
    mesh.material.opacity=strength;mesh.material.emissiveIntensity=.44+.38*strength;
    return mesh;
  }
  leaf(key,at,size,t,{curl=.22,twist=0,angle=0,tilt=.75,glass=false}={}){
    const mesh=this.use(key,()=>new T.Mesh(leafGeometry(),leafMaterial({translucent:glass})));
    mesh.position.copy(at);mesh.rotation.set(tilt,angle,twist,'YXZ');mesh.scale.set(size,size,size);
    mesh.material.color.setHex(glass?0x63ad3b:0x5b992e);
    mesh.material.userData.bend.value=curl;mesh.material.userData.time.value=t;return mesh;
  }
  head(key,at,scale,t,{open=0,build=1,spin=0,compression=0,count=15,shade=1}={}){
    const mesh=this.use(key,()=>{
      const node=new T.InstancedMesh(leafGeometry(),leafMaterial(),count);
      node.frustumCulled=false;node.instanceMatrix.setUsage(T.DynamicDrawUsage);return node;
    });
    mesh.position.copy(at);mesh.rotation.set(spin*.40,spin,spin*.29);
    mesh.scale.set(scale*(1+compression*.26),scale*(1-compression*.42),scale*(1+compression*.24));
    mesh.material.userData.bend.value=-.33+open*.36;mesh.material.userData.time.value=t;
    const actual=mesh.instanceMatrix.count;
    mesh.count=0;
    for(let i=0;i<actual;i++){
      const layer=Math.floor(i*3/actual),azimuth=i*2.399963+layer*.64;
      const pack=ease((build-layer*.24)/.47);
      if(pack<=.004)continue;
      const f=1-pack,rad=.16+layer*.145+open*(.29+layer*.34)+f*.53;
      const pos=V(Math.sin(azimuth)*rad,-.74+layer*.075+f*.32,Math.cos(azimuth)*rad);
      const h=(1.21+layer*.23)*(.64+pack*.36),width=.86+layer*.23;
      leafInstance(mesh,mesh.count++,pos,[.57+layer*.17+open*.88+f*.53,azimuth,Math.sin(azimuth)*.10,'YXZ'],
        V(width,h,1),[0xc1d362,0x69a43b,0x37782d][layer]);
    }
    mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    this.core(key+'Core',at.clone().add(V(0,-scale*.13,0)),scale*(.24+open*.08),t,shade);
    return mesh;
  }
  cord(key,points,radius,hex,glow=false){
    return this.use(key,()=>new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),28,radius,5),
      glow?luminous(hex,.56):new T.MeshStandardMaterial({color:hex,roughness:.61})));
  }
  ribbon(key,samples,color){
    const mesh=this.use(key,()=>{
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.BufferAttribute(new Float32Array(1536*3),3).setUsage(T.DynamicDrawUsage));
      const mesh=new T.Mesh(geo,luminous(color,.65));mesh.frustumCulled=false;return mesh;
    });
    const data=mesh.geometry.getAttribute('position'),count=Math.min(data.count,samples.length);
    for(let i=0;i<count;i++)data.setXYZ(i,samples[i].x,samples[i].y,samples[i].z);
    data.needsUpdate=true;mesh.geometry.setDrawRange(0,count);return mesh;
  }
  glow(key,at,size,color,alpha){
    const g=this.use(key,()=>makeGlow(this.world.glow,color,size,alpha));
    g.position.copy(at);g.scale.set(size,size,1);g.material.opacity=alpha;return g;
  }
  dispose(){releaseStage(this.group);}
}

function strip(output,vertices,width){
  for(let i=1;i<vertices.length;i++){
    const a=vertices[i-1],b=vertices[i],n=V(-(b.z-a.z),.18*(b.x-a.x),b.x-a.x).normalize().multiplyScalar(width);
    output.push(a.clone().sub(n),a.clone().add(n),b.clone().sub(n),b.clone().sub(n),a.clone().add(n),b.clone().add(n));
  }
}

function vinePoints(from,to,n,curve=.33){
  return Array.from({length:12},(_,i)=>{
    const p=i/11,s=Math.sin(Math.PI*p);
    return from.clone().lerp(to,p).add(V(Math.sin(p*6+n)*s*curve,s*curve,Math.cos(p*9+n)*s*curve));
  });
}

class CabbageParticles{
  constructor(world){
    this.world=world;
    this.root=new T.Group();world.scene.add(this.root);
    const leafSprite=projectileMaterial();
    this.bins=[
      new T.InstancedMesh(new T.PlaneGeometry(1,1),leafSprite,1024),
      new T.InstancedMesh(new T.SphereGeometry(1,7,5),luminous(0xffffff,.67,T.NormalBlending),480),
      new T.InstancedMesh(new T.OctahedronGeometry(1),luminous(0xffffff,.83),480),
      new T.InstancedMesh(new T.CylinderGeometry(.27,1,2,5),luminous(0xffffff,.61),420),
      new T.InstancedMesh(new T.DodecahedronGeometry(1,0),luminous(0xffffff,.71,T.NormalBlending),320),
      new T.InstancedMesh(new T.PlaneGeometry(1,1),leafSprite,CABBAGE_STARS[4].canopyRain),
      new T.InstancedMesh(new T.PlaneGeometry(1,1),leafSprite,2048)
    ];
    for(const node of this.bins){node.count=0;node.frustumCulled=false;node.instanceMatrix.setUsage(T.DynamicDrawUsage);this.root.add(node);}
  }
  reset(){
    for(const node of this.bins)node.count=0;
  }
  draw(kind,at,rotation,size,shade){
    const node=this.bins[kind];
    if(node.count>=node.instanceMatrix.count||size.x<=.002)return;
    if(kind===0||kind===5)this.billboard(node,at,rotation[2],size.x,size.y,shade);
    else leafInstance(node,node.count++,at,rotation,size,shade);
  }
  billboard(node,at,angle,width,height,shade){
    dummy.position.copy(at);dummy.quaternion.copy(this.world.camera.quaternion);
    if(this.world.mirrored)dummy.rotateY(Math.PI);
    dummy.rotateOnAxis(billboardAxis,angle);
    dummy.scale.set(width,height,1);dummy.updateMatrix();
    node.setMatrixAt(node.count,dummy.matrix);node.setColorAt(node.count++,color.setHex(shade));
  }
  projectile(at,size,spin,progress,{leaf=false,core=false,open=0,build=1}={}){
    const node=this.bins[6],count=leaf?3:core?5:13;
    for(let i=0;i<count&&node.count<node.instanceMatrix.count;i++){
      const edge=i/(count-1),a=i*2.399963+spin*.83;
      const spread=(leaf?.29:.51+open*.27+(1-build)*.27)*size*Math.sqrt(edge);
      const turn=V(Math.cos(a)*spread,Math.sin(a)*spread*(1-progress*.12),0).applyQuaternion(this.world.camera.quaternion);
      const scale=size*(leaf?.73:1.02-edge*.27);
      this.billboard(node,turn.add(at),a,scale,scale*(.76+edge*.23),core||i<3?0xddeaae:i%2?0xc7dd96:0x9db56d);
    }
  }
  scatter(e,t,density){
    const heavy=e.style==='judge'||e.style==='hammer',size=e.size??1;
    const sets=[heavy?21:13,11,heavy?14:7,8,7];
    for(const [kind,count] of sets.entries())for(let i=0;i<Math.ceil(count*density);i++){
      const key=(e.index??0)*111+e.id*7+i*23+kind*13,a=i*2.399963+roll(key)*TAU;
      const life=.58+roll(key+3)*.52+(kind===0?.34:0),p=t/life;
      if(p>=1)continue;
      const strength=kind===0?1.28:kind===1?.91:kind===3?1.64:.65;
      const travel=t*(.66+roll(key+5)*2.75)*strength*size;
      const spring=t*(2.25+roll(key+21)*3.22)*size-(kind===0?3.4:5.2)*t*t;
      const y=Math.max(.022,spring);
      const at=V(e.x+Math.cos(a)*travel,ground+y,laneZ(e.lane)+Math.sin(a)*travel*.76),scale=(1-p**2)*(.055+roll(key+1)*.12)*size;
      const shape=kind===0?V(scale*1.77,scale*2.10,scale):kind===1?V(scale*.58,scale*(.9+2*Math.sin(Math.PI*p)),scale):
        kind===3?V(scale*.18,scale*2.8,scale*.3):V(scale,scale,scale);
      this.draw(kind,at,[a+t*8,a-t*7,p*7+kind],shape,[i%2?0x8cca4c:0x4da331,0xa4e855,i%2?gold:jade,0xa6de69,0x8d7141][kind]);
    }
  }
  flush(){for(const node of this.bins)if(node.count){node.instanceMatrix.needsUpdate=true;node.instanceColor.needsUpdate=true;}}
  dispose(){this.bins[6].material.map.dispose();releaseStage(this.root);}
}

export class CabbageVFX{
  scenes=new Map();
  impacts=new Map();
  fragments=[];
  constructor(world){this.world=world;this.particles=new CabbageParticles(world);this.bursts=new StageBursts(world);}
  get glowing(){return this.impacts.size>0||this.fragments.length>0;}
  scene(id){
    if(!this.scenes.has(id))this.scenes.set(id,new CabbageStage(this.world));
    this.used.add(id);const stage=this.scenes.get(id);stage.hide();return stage;
  }
  event(e){
    if(e.type==='cabbageImpact')this.impacts.set(e.castId+'-'+e.at+'-'+e.index,e);
    if(e.type!==CABBAGE_VERDICT)return;
    captureStageFragments(this.world,e,this.fragments,this.bursts,{
      base:0x407629,light:0xe3fbb9,color:jade,accent:gold,reduced:this.world.reduced,
      crystal:true,immediateShatter:true,burstScale:.58
    });
    for(const mark of e.victims)this.impacts.set('judge'+e.castId+'-'+mark.id,
      {...e,x:mark.x,lane:mark.lane,index:mark.id,style:'judge',size:1.12*mark.size});
  }
  socket(c,key,from,p){
    if(p<=.11){
      const socket=this.world.actors.atlasSocket(c.source,CABBAGE,...CABBAGE_SOCKET);
      if(socket)this.sockets.set(key,socket);
    }
    return this.sockets.get(key)??P(from);
  }
  flight(stage,c,key,from,to,t,start,end,height,size,options={}){
    if(t<start||t>=end)return;
    const p=phase(t,start,end),a=options.release?this.socket(c,c.id+'-'+key,from,p):P(from);
    const arc=q=>V(...cabbageArc(from,to,q,height)).addScaledVector(a.clone().sub(P(from)),(1-q)**2);
    const at=arc(p),trail=[];
    for(let i=0;i<11;i++){
      const q=Math.max(0,p-i*.022),tail=arc(q);
      tail.z+=Math.sin(q*43)*size*.34;tail.y+=Math.cos(q*43)*size*.23;
      trail.unshift(tail);
      if(i%2===0){
        const d=size*(.36-i*.024)*this.density;
        this.particles.draw(i%4===0?0:1,tail,[p*9,i+p*7,p*19],V(d,d*1.8,d),i%4===0?green:jade);
      }
    }
    const band=[];strip(band,trail,size*.075);
    stage.ribbon(key+'Trail',band,jade).material.opacity=.62;
    this.particles.projectile(at,size*(options.leaf?1.26:1),p*9,p,options);
  }
  low(stage,c,s,t){
    const from=cabbageHome(c),hit=c.aim;
    if(c.star===1){
      this.flight(stage,c,'heavy',from,hit,t,s.release[0],s.outer,1.72,.27*s.scale,{release:true,open:t*.42});
      this.flight(stage,c,'inner',hit,hit,t,s.outer,s.core,.44,.39,{core:true});
      return;
    }
    if(c.star===2){
      for(let i=0;i<s.fruits;i++){
        const d=i-1,place=cabbagePoint(hit.x+d*.76,hit.lane+d*.53),apex=cabbagePoint(mix(from.x,place.x,.69),mix(from.lane,place.lane,.63),1.98+i*.21);
        this.flight(stage,c,'peeling'+i,from,apex,t,s.release[i],s.peel[i],.89,.38,{release:true,open:t*.51});
        this.flight(stage,c,'fallingCore'+i,apex,place,t,s.peel[i],s.land[i],.27,.26,{core:true});
        for(let k=0;k<3;k++){
          const end=cabbagePoint(place.x+(k-1)*.54,place.lane+(k-1)*.31);
          this.flight(stage,c,'blade'+i+'-'+k,apex,end,t,s.peel[i],s.land[i]+.08,.28+k*.24,.29,{leaf:true});
        }
        const reform=phase(t,s.regroup,s.core);
        this.flight(stage,c,'regroup'+i,place,hit,t,s.regroup,s.core,.53,.39,{build:ease(reform*1.45),open:.37*(1-reform)});
      }
      return;
    }
    const platform=Array.from({length:s.platforms},(_,i)=>{
      const a=i*TAU/s.platforms;
      return cabbagePoint(hit.x+Math.cos(a)*2.25,hit.lane+Math.sin(a)*1.59,.85+(i%3)*.47);
    });
    for(const [i,point] of platform.entries()){
      this.flight(stage,c,'seed'+i,from,point,t,s.release[0]+i*.019,s.growth+i*.035,.82,.135,{core:true,release:true});
      const grow=ease((t-s.growth-i*.035)/.38);
      if(grow<=0)continue;
      const spring=Math.max(...s.contact.map(at=>Math.max(0,1-Math.abs(t-at)/.15)));
      stage.leaf('platform'+i,P(point).add(V(0,-.23,0)),grow*1.65,t,{angle:i*TAU/6,tilt:1.38,
        curl:.64-spring*.89,twist:spring*.24});
    }
    for(let i=0;i<s.fruits;i++){
      const row=platform[i%s.platforms],next=platform[(i+3)%s.platforms],beat=i%4;
      const land=cabbagePoint(hit.x+(i%4-1.5)*.67,hit.lane+(i%3-1)*.65);
      const at=s.contact[beat],id='platformBall'+i;
      this.flight(stage,c,id,row,land,t,at-.34,at,.92,.28+beat*.04);
      this.flight(stage,c,id+'Spring',land,next,t,at,at+.36,1.15,.31+beat*.035,{open:.29});
      this.flight(stage,c,id+'Fall',next,land,t,2.66+(i%4)*.034,s.core,.39,.39+(i%3)*.065);
    }
  }
  machines(stage,c,s,t){
    const focus=P(c.aim),origin=cabbageHome(c),growth=ease(t/s.growth),fade=1-ease((t-4.46)/.34);
    this.flight(stage,c,'armSeed',origin,c.aim,t,s.release[0],s.growth,.85,.24,{core:true,release:true});
    for(let i=0;i<s.sprouts;i++){
      const a=i*TAU/s.sprouts,pos=focus.clone().add(V(Math.cos(a)*3.47,0,Math.sin(a)*2.18));
      stage.head('sprout'+i,pos,growth*fade*(.42+roll(i)*.14),t,{open:.78-.49*growth,spin:a,count:9});
    }
    for(let i=0;i<s.platforms;i++){
      const a=i*TAU/s.platforms,base=focus.clone().add(V(Math.cos(a)*3.14,0,Math.sin(a)*2.43));
      const lift=.64+(i%3)*.57,platform=base.clone().add(V(0,lift*growth,0));
      const from=cabbagePoint(platform.x,platform.z/RULES.laneGap+(RULES.lanes-1)/2,platform.y);
      const lane=clamp((c.lane+(i%3)-1)/(RULES.lanes-1))*(RULES.lanes-1);
      const land=cabbagePoint(cellX(i<3?1.2:4.9),lane);
      const release=1.12+i*.036,hit=s.contact[0];
      const stretch=ease((t-.81)/(release-.81))*(1-ease((t-release)/.13));
      const recoil=t<release?0:Math.sin((t-release)*27)*Math.exp(-(t-release)*6)*.25;
      const fork=platform.clone().add(V(0,-stretch*.45+recoil,0));
      for(const arm of [-1,1]){
        const tip=base.clone().add(V(arm*.62,lift*growth+recoil,arm*.26));
        const vine=stage.cord('bowArm'+i+'-'+arm,[V(),V(arm*.35,.22,0),V(arm*.51,.70,arm*.23),V(arm*.63,1,arm*.26)],.075,forest);
        vine.position.copy(base);vine.scale.y=lift*growth*fade;
        const fibers=[];
        strip(fibers,vinePoints(fork,tip,i,.14*(1-stretch)),.027+stretch*.019);
        stage.ribbon('bowString'+i+'-'+arm,fibers,jade).material.opacity=.83*fade;
      }
      const rail=stage.cord('rail'+i,vinePoints(base,focus.clone().add(V(0,1.37+i%3*.41,0)),i,.70),.037,jade,true);
      rail.material.opacity=.51*growth*fade;
      stage.leaf('bowCup'+i,fork.clone().add(V(-.47,-.10,0)),.96*growth*fade,t,{tilt:1.29,angle:Math.PI*.5,curl:.40+stretch*.61});
      if(t>=s.growth&&t<release)stage.head('loaded'+i,fork.clone().add(V(0,.19,0)),.365*growth,t,{compression:stretch*.49,spin:a});
      const sky=cabbagePoint(mix(from.x,land.x,.55),mix(from.lane,land.lane,.56),1.72+i%3*.30);
      this.flight(stage,c,'bowShot'+i,from,sky,t,release,hit-.28,1.36,.49);
      this.flight(stage,c,'bowRebound'+i,sky,land,t,hit-.28,hit,.83,.55);
      this.flight(stage,c,'wingsCore'+i,land,sky,t,s.wings,s.wings+.75,1.21,.42,{open:.84});
      for(let wing=0;wing<2;wing++){
        const wingEnd=cabbagePoint(land.x+(wing-.5)*1.24,land.lane+(wing-.5)*.91);
        this.flight(stage,c,'wing'+i+'-'+wing,sky,wingEnd,t,s.wings+.72+wing*.077,s.contact[1]+wing*.07,.49,.62,{leaf:true,curl:.65});
      }
      this.flight(stage,c,'wingRegroup'+i,land,land,t,s.contact[1],s.hammer,.54,.35,{build:phase(t,s.contact[1],s.hammer)});
      this.flight(stage,c,'hammer'+i,cabbagePoint(land.x,land.lane,2.14+i%3*.46),land,t,s.hammer+.17+i*.04,s.contact[2],.69,.70,
        {count:21,open:.27});
      if(t>=s.contact[2]&&t<4.8)this.particles.scatter({id:c.id,x:land.x,lane:land.lane,index:i,style:'hammer',size:.99},t-s.contact[2],this.density*.61);
    }
  }
  forge(stage,c,s,mark,t,freeze){
    const age=freeze,at=P(mark).setY(.32),seed=mark.id;
    const sky=at.clone().add(V((roll(seed)-.5)*.52,1.97+roll(seed*7)*.64+mark.size*.21,0));
    const forge=ease((age-s.forge)/(s.hold-s.forge)),fall=phase(t,s.fall,s.verdict);
    const job=sky.clone().lerp(at,fall**2.28);
    job.x+=Math.sin(Math.PI*fall)*(roll(seed+3)-.5)*.81;
    if(forge<=.006||t>=s.verdict-1e-8)return;
    const atRest=t>=s.hold&&t<s.fall;
    const clock=atRest?s.hold:age;
    const size=.59*mark.size*(.55+forge*.45);
    this.particles.projectile(job,size*(1+fall*.18),clock*.86+fall*8,fall,
      {open:(1-forge)*.71+fall*.67,build:forge});
    const strands=[];
    for(let i=0;i<4;i++){
      const a=i*TAU/4+clock*2.6;
      const incoming=job.clone().add(V(Math.cos(a),.53,Math.sin(a)).multiplyScalar((1-forge)*2.1+.25));
      if(t<s.fall){
        const scale=.34*mark.size;
        this.particles.draw(0,incoming,[0,0,a],V(scale,scale*.83,1),jade);
      }
      const points=vinePoints(incoming,job,i,.18*(1-forge));
      if(fall>0)for(const [n,v] of points.entries())v.y+=(1-n/11)*fall*(.89+i*.12);
      strip(strands,points,.016+fall*.021);
    }
    stage.ribbon('fibers'+seed,strands,gold).material.opacity=(1-fall*.65)*.68;
    const wraps=ease((t-s.forge)/.77);
    for(let i=0;i<3;i++){
      const a=i*TAU/3+seed;
      stage.leaf('bind'+seed+'-'+i,at.clone().add(V(Math.cos(a)*.30,-.17,Math.sin(a)*.23)),wraps*.55*mark.size,clock,
        {angle:-a,tilt:1.14-wraps*.44,curl:.81});
    }
  }
  finale(stage,c,s,t){
    const age=t>=s.hold&&t<s.fall?s.hold:t;
    const growth=ease((age-s.growth)/(s.peel-s.growth)),spread=ease((age-s.peel)/(s.river-s.peel));
    const rivers=ease((age-s.river)/(s.forge-s.river)),release=ease((t-s.fall)/.36);
    const settle=ease((t-s.verdict)/(s.rest-s.verdict)),fade=1-ease((t-s.rest)/(s.duration-s.rest));
    const origin=P(cabbageHome(c)),forgeLift=ease((age-s.forge)/(s.hold-s.forge));
    const crown=center.clone().add(V(0,forgeLift*.31,-forgeLift*.71)).lerp(origin,settle*.31);
    stage.bed('rootField',center,7.2,5.29,t,.57*fade,.23+.67*rivers);
    this.flight(stage,c,'ancientSeed',cabbageHome(c),cabbagePoint(center.x,center.z/RULES.laneGap+4,center.y),t,
      s.release[0],s.growth+.14,1.33,.27,{core:true,release:true});
    if(growth>.01&&fade>.01){
      const tilt=release*Math.PI*.91+Math.min(age,s.forge)*.38;
      stage.head('canopy',crown,Math.cbrt(s.crownScale)*.58*growth*fade*(1-settle*.54),age,
        {count:s.crownLayers,open:.32+growth*.64+spread*.38+release*.48,spin:tilt,build:growth,shade:.78});
      stage.glow('backlight',crown.clone().add(V(.21,.48,-.39)),3.15*growth,green,.28*growth*fade);
    }
    for(let i=0;i<s.platforms;i++){
      const a=i*TAU/s.platforms,edge=V(crown.x+Math.cos(a)*5.96,.52+(i%3)*.75,Math.sin(a)*3.10-1.15);
      const slot=edge.clone().lerp(origin,settle*.62);
      if(growth<=.01)continue;
      const trail=vinePoints(crown,slot,i,.55+spread*.68);
      const curl=release*Math.sin(i*.7+t*8)*.48;
      for(const [j,v] of trail.entries())v.y+=Math.sin(j/11*Math.PI)*(.72+rivers*.42-curl);
      const fibers=[];strip(fibers,trail,.041+spread*.041);
      stage.ribbon('bridge'+i,fibers,jade).material.opacity=.57*fade*(1-settle*.60);
      const relief=stage.cord('vine'+i,vinePoints(center,edge,i,.63),.030,forest);
      relief.position.y=release*.58;relief.scale.setScalar(1-settle*.69);
      for(let j=0;j<3;j++){
        const sig=ease((age-s.growth-i*.022-j*.08)/.86);
        const point=trail[(j+1)*3];
        const size=sig*fade*(.38+roll(i+j*7)*.36)*(1-forgeLift*.29);
        this.particles.draw(0,point,[0,0,a+age*.38+j],V(size,size*.89,1),j===2?jade:green);
      }
      if(rivers>.03&&t<s.verdict){
        const q=((Math.min(age,s.hold)-s.river)*.95+i*.139)%1;
        const pos=trail[Math.floor(q*11)].clone().lerp(trail[Math.ceil(q*11)],q*11%1);
        this.particles.projectile(pos,.29+.10*rivers,q*8,q,{open:.28+Math.sin(q*TAU)*.27});
      }
    }
    for(const mark of c.rite.targets){
      const at=P({...mark,y:ground});
      if(!c.resolved){
        stage.bed('marked'+mark.id,at,.69*mark.size,.52*mark.size,age,.47*fade,.71);
        const actor=this.world.actors.entries.get(mark.id);
        const height=(actor?.sprite.scale.y??1.2)*.79;
        stage.leaf('sigil'+mark.id,at.clone().add(V(-.11,height+.32,.17)),.35*mark.size,age,{angle:.45,tilt:.09,glass:true});
        this.forge(stage,c,s,mark,t,age);
        for(const beat of c.rain){
          if(t>beat.at||t<beat.at-.52)continue;
          const path=cabbageContactPath(c,mark,beat);
          this.flight(stage,c,'contact'+beat.phase+'-'+beat.j+'-'+mark.id,path.from,path.to,t,path.start,path.end,path.height,
            .21+.08*beat.phase,{leaf:beat.phase===0,core:beat.phase!==0});
        }
      }
    }
    const count=Math.round(s.leaves*this.density*(t>=s.peel?2.5-.79*forgeLift:.49));
    for(let i=0;i<count;i++){
      const a=i*2.399963+age*.76,q=(roll(i*31)+age*(.34+roll(i+17)*.55))%1;
      const r=.81+roll(i+28)*5.78;
      const motion=t<s.peel?q:t<s.forge?Math.sin(q*Math.PI):1-q;
      const v=V(center.x+Math.cos(a)*r*(.66+spread*.56),.29+motion*(.69+roll(i+11)*2.32),
        Math.sin(a)*r*.61);
      if(t>=s.fall&&t<s.rest){
        const wave=phase(t,s.fall,s.verdict+.16);
        v.x=mix(cellX(-.4),cellX(RULES.cols-.4),wave*(.58+q*.42));
        v.y=.25+Math.sin(Math.PI*q)*1.05+settle*.77;
        v.z=laneZ(i%RULES.lanes)+Math.sin(a)*.46;
      }else if(t>s.rest)v.lerp(origin,1-fade);
      const kind=i%9===0?2:i%11===0?3:0;
      const strength=(.09+roll(i+7)*.29)*fade*(.40+growth*.6)*(kind?.33:1);
      this.particles.draw(kind,v,[a,age*6+q*7,a+q*7],
        V(strength*(1+(i%3)*.66),strength*2.28,strength),i%8===0?gold:i%2?0x84ce4d:0x519934);
    }
    if(t>=s.verdict){
      const rain=Math.ceil(s.canopyRain*this.density),after=t-s.verdict,scatter=ease(after/.54);
      for(let i=0;i<rain;i++){
        const a=i*2.399963,q=(roll(i*3)+after*(.27+roll(i+7)*.51))%1;
        const r=(1.65+roll(i+9)*5.36)*scatter;
        const v=center.clone().add(V(Math.cos(a+q*.68)*r,.14+roll(i+8)*2.62-q*.79,Math.sin(a+q*.68)*r*.59));
        if(t>s.rest)v.lerp(origin,1-fade);
        const size=(.023+roll(i*11)*.090)*fade*scatter*(.55+.45*Math.sin(q*Math.PI));
        this.particles.draw(5,v,[q*9+a,t*4+a,q*2-a],V(size,size*1.6,size),i%7===0?0xb9dc60:0x518939);
      }
    }
  }
  basic(stage,shot,time){
    const p=clamp(shot.t),from={x:shot.startX,y:.72,lane:shot.startLane},to={x:shot.targetX,lane:shot.lane,y:.26};
    const key='basic'+shot.id,anchor=this.socket(shot,key,from,p);
    const pos=V(...cabbageArc(from,to,p,1.05)).addScaledVector(anchor.clone().sub(P(from)),(1-p)**2);
    this.particles.projectile(pos,shot.cabbageJade?.37:.27,p*8,p,{open:p*.33+(shot.cabbageJade?.15:0)});
    const tail=[];
    for(let i=0;i<9;i++){
      const q=Math.max(0,p-i*.034),at=V(...cabbageArc(from,to,q,1.05));
      at.addScaledVector(anchor.clone().sub(P(from)),(1-q)**2);
      at.z+=Math.sin(q*37)*.16;at.y+=Math.cos(q*37)*.12;tail.unshift(at);
      if(shot.cabbageJade&&i%2===0)this.particles.draw(0,at,[p*9,3+i,p*14],V(.11,.17,.16),jade);
    }
    const lines=[];strip(lines,tail,shot.cabbageJade?.045:.018);
    stage.ribbon('leafTrail',lines,jade).material.opacity=shot.cabbageJade?.75:.31;
  }
  update(b){
    this.used=new Set();this.sockets??=new Map();
    this.density=this.world.reduced||this.world.quality==='still'?.30:this.world.quality==='light'?.57:1;
    this.particles.reset();
    for(const u of b.units??[]){
      const c=u.skill;
      if(c?.kind!==CABBAGE)continue;
      const stage=this.scene(c.id),s=CABBAGE_STARS[c.star-1],age=b.time-c.start;
      if(c.star<4)this.low(stage,c,s,age);
      else if(c.star===4)this.machines(stage,c,s,age);
      else this.finale(stage,c,s,age);
    }
    for(const shot of b.projectiles??[])if(shot.kind===CABBAGE&&shot.mode==='almanacArc')this.basic(this.scene('shot'+shot.id),shot,b.time);
    for(const [key,e] of this.impacts){
      const age=b.time-e.at;
      if(age>1.18){this.impacts.delete(key);continue;}
      if(age<0)continue;
      const stage=this.scene('hit'+key),fade=(1-phase(age,0,1.04))**2,at=V(e.x,.25,laneZ(e.lane));
      const scale=e.size??.65,depth=(.33+age*2.3)*scale;
      stage.bed('residue',at,depth,depth*.81,age,fade*.64,.36+Math.min(.57,age*.95));
      const wind=stage.glow('pressure',at,.56+depth*1.05,green,.22*fade);
      wind.scale.y*=.51;
      this.particles.scatter(e,age,this.density);
    }
    this.fragments=updateStageFragments(this.fragments,b.time);this.bursts.update(b.time,this.world.reduced);
    for(const [id,stage] of this.scenes)if(!this.used.has(id)){stage.dispose();this.scenes.delete(id);}
    for(const key of this.sockets.keys()){
      const active=typeof key==='string'&&key.startsWith('basic')?this.used.has('shot'+key.slice(5)):this.used.has(Number(key.split('-')[0]));
      if(!active)this.sockets.delete(key);
    }
    this.particles.flush();
  }
  clear(){
    for(const stage of this.scenes.values())stage.dispose();
    for(const fragment of this.fragments)releaseStage(fragment.root);
    this.scenes.clear();this.impacts.clear();this.fragments=[];this.sockets?.clear();this.particles.reset();this.bursts.clear();
  }
  dispose(){this.clear();this.particles.dispose();this.bursts.dispose();}
}

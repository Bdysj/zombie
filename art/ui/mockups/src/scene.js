// Stage for the UI mock-ups: ART.md section 2 camera and grid, the finished .glb characters, the approved crystal towers.
// Ground markings are painted in metres on two planes.
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
export {T};
export const CELL=1.3,PX=170,AREA=[24,14],STAR=[1,1.06,1.13,1.21,1.35],GLOW=[.2,.5,.9,1.4,2.2];
export const cell=(side,col,row)=>({x:(side==='p'?-1:1)*(col-.5)*CELL,z:(row-3)*CELL});
export const TOWERS={p:{main:[-7.62,0],up:[-7.15,-3.4],down:[-7.15,3.45]},z:{main:[7.62,0],up:[7.15,-3.4],down:[7.15,3.45]}};
let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
export const sideOf=id=>window.NEWS[id]?.startsWith('/art/out/zombies/')?'z':'p';

function paper(w,h,scale){const c=document.createElement('canvas');c.width=w*scale;c.height=h*scale;const g=c.getContext('2d');g.setTransform(scale,0,0,scale,c.width/2,c.height/2);g.lineCap='round';g.lineJoin='round';return [c,g];}
function groundArt(){
 seed=7;const [c,g]=paper(AREA[0],AREA[1],PX),W=AREA[0]/2,H=AREA[1]/2;g.fillStyle='#171a2b';g.fillRect(-W,-H,2*W,2*H);
 const blot=(x,z,r,col,a)=>{const q=g.createRadialGradient(x,z,0,x,z,r);q.addColorStop(0,col);q.addColorStop(1,'transparent');g.globalAlpha=a;g.fillStyle=q;g.fillRect(x-r,z-r,2*r,2*r);g.globalAlpha=1;};
 for(let i=0;i<420;i++){const x=(rnd()*2-1)*W,z=(rnd()*2-1)*H;blot(x,z,.4+rnd()*1.3,x<0?(rnd()<.5?'#20382c':'#1c2a2c'):(rnd()<.5?'#272741':'#1f2138'),.5);}
 // moonlight through the greenhouse panes, outside the board only
 g.save();g.transform(1,0,-.35,1,0,0);g.globalAlpha=.10;g.fillStyle='#a9c0ff';for(let x=-13;x<14;x+=1.9)for(let z=-7;z<7;z+=1.75){g.beginPath();g.roundRect(x+.1,z+.1,1.7,1.55,.12);g.fill();}g.restore();
 // board: warm mossy soil on the left, cold broken stone on the right, one slab per cell, read by its joints only
 g.fillStyle='#10121f';g.beginPath();g.roundRect(-6.82,-3.57,13.64,7.14,.3);g.fill();
 for(let cx=0;cx<10;cx++)for(let r=0;r<5;r++){const x=-6.5+cx*CELL,z=-3.25+r*CELL,left=cx<5,k=rnd();g.save();g.beginPath();const j=.035;g.roundRect(x+j,z+j,CELL-2*j,CELL-2*j,.09);g.clip();
  const yard=cx<3;g.fillStyle=yard?['#6a6c5a','#646755','#706f5c','#5f6352'][k*4|0]:left?['#4a5a3c','#46573d','#4f5c3b','#425440'][k*4|0]:['#77758a','#716f85','#7c7a8e','#6c6b81'][k*4|0];g.fillRect(x,z,CELL,CELL);
  for(let i=0;i<26;i++)blot(x+rnd()*CELL,z+rnd()*CELL,.08+rnd()*.34,yard?(rnd()<.6?'#7d7d68':'#4d5145'):left?(rnd()<.55?'#5f7a45':'#3a3f2c'):(rnd()<.5?'#8c899f':'#55536a'),.34);
  if(!left&&rnd()<.6){g.strokeStyle='#2b2d43';g.lineWidth=.018;g.beginPath();let px=x+rnd()*CELL,pz=z;g.moveTo(px,pz);for(let i=0;i<5;i++)g.lineTo(px+=(rnd()-.5)*.5,pz+=CELL/5);g.stroke();}
  if(left)for(let i=0;i<(yard?2:9);i++){const px=x+rnd()*CELL,pz=z+rnd()*CELL;g.strokeStyle=rnd()<.5?'#6d8a4c':'#5a7544';g.globalAlpha=.55;g.lineWidth=.02;for(let b=-1;b<2;b++){g.beginPath();g.moveTo(px,pz);g.lineTo(px+b*.045,pz-.09);g.stroke();}g.globalAlpha=1;}
  g.restore();}
 // the cracked water channel on the centre line
 g.beginPath();g.moveTo(-.1,-3.5);for(let z=-3.5;z<=3.5;z+=.25)g.lineTo(-.085-rnd()*.05,z);for(let z=3.5;z>=-3.5;z-=.25)g.lineTo(.085+rnd()*.05,z);g.closePath();g.fillStyle='#0c1c2c';g.fill();g.strokeStyle='#4d7f97';g.lineWidth=.014;g.globalAlpha=.7;g.stroke();g.globalAlpha=1;
 for(let i=0;i<26;i++){g.strokeStyle='#8fc4d8';g.globalAlpha=.35;g.lineWidth=.012;const z=-3.4+rnd()*6.8;g.beginPath();g.moveTo(-.04+rnd()*.04,z);g.lineTo(rnd()*.05,z+.12);g.stroke();}g.globalAlpha=1;
 return c;}

// Ground markings. Everything is in metres: x right, y = world z.
export class Marks{
 constructor(scene,additive,y,order){[this.c,this.g]=paper(20,9.6,196);this.t=new T.CanvasTexture(this.c);this.t.colorSpace=T.SRGBColorSpace;this.t.anisotropy=16;this.t.generateMipmaps=true;this.t.minFilter=T.LinearMipmapLinearFilter;
  const m=new T.MeshBasicMaterial({map:this.t,transparent:true,depthWrite:false,toneMapped:false,blending:additive?T.AdditiveBlending:T.NormalBlending});this.mesh=new T.Mesh(new T.PlaneGeometry(20,9.6),m);this.mesh.rotation.x=-Math.PI/2;this.mesh.position.y=y;this.mesh.renderOrder=order;scene.add(this.mesh);}
 clear(){const g=this.g;g.save();g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,this.c.width,this.c.height);g.restore();}
 done(){this.t.needsUpdate=true;}
}

const GLOWCONE={v:'varying vec3 vn,vp;varying vec2 vu;void main(){vu=uv;vec4 p=modelViewMatrix*vec4(position,1.);vn=normalMatrix*normal;vp=p.xyz;gl_Position=projectionMatrix*p;}',
 f:'uniform vec3 color;uniform float power,time;varying vec3 vn,vp;varying vec2 vu;float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}void main(){float e=abs(dot(normalize(vn),normalize(-vp)));float a=smoothstep(0.,.45,e)*mix(.6,.16,smoothstep(.0,.8,1.-vu.y));a*=.92+.08*sin(vu.x*50.+time);gl_FragColor=vec4(color*power,a*power);}'};
const DUST={v:'attribute float s;varying float a;uniform float px;void main(){vec4 p=modelViewMatrix*vec4(position,1.);a=s;gl_PointSize=px*(.6+s)/-p.z;gl_Position=projectionMatrix*p;}',f:'varying float a;uniform vec3 color;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(color,smoothstep(.5,.1,d)*(.25+.6*a));}'};

// fade pulls a character towards the ground colour: last night's enemies are a memory, not a presence.
function restyle(root,{gray=0,ghost=0,lift=0,glow=null,fade=0,rage=0}={}){
 root.traverse(o=>{if(!o.isMesh)return;const list=(Array.isArray(o.material)?o.material:[o.material]).map(m=>{const k=m.clone();if(glow!=null&&m.emissiveMap)k.emissiveIntensity=glow;
  if(ghost){k.transparent=true;k.opacity=ghost;k.depthWrite=true;}
  if(rage){if(k.emissive){k.emissive.set(0xff5a3a);k.emissiveIntensity=6;}}
  if(gray||lift||fade||rage){const old=m.onBeforeCompile;k.onBeforeCompile=(s,r)=>{old?.call(k,s,r);s.fragmentShader=s.fragmentShader.replace(/}\s*$/,` {float l=dot(gl_FragColor.rgb,vec3(.3,.59,.11));gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(l)*vec3(.94,.95,1.06),${gray.toFixed(2)})+${lift.toFixed(3)};gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.34,.33,.46),${fade.toFixed(2)});}${rage?'{float e=1.-abs(dot(normalize(normal),normalize(vViewPosition)));gl_FragColor.rgb+=vec3(1.,.16,.09)*(smoothstep(.3,.9,e)*1.35+.06);}':''}}`);};k.customProgramCacheKey=()=>(m.customProgramCacheKey?.()??'')+'g'+gray+'l'+lift+'f'+fade+'r'+rage+m.uuid;}
  return k;});o.material=Array.isArray(o.material)?list:list[0];if(ghost||fade)o.castShadow=false;});}

export class Stage{
 constructor(w,h,news){
  this.w=w;this.h=h;this.news=news;const r=this.r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true,alpha:true});r.setPixelRatio(1);r.setSize(w,h);r.shadowMap.enabled=true;r.shadowMap.type=T.PCFShadowMap;r.toneMapping=T.NeutralToneMapping;r.toneMappingExposure=1.05;
  const s=this.s=new T.Scene();s.background=new T.Color(0x0b0d18);s.fog=new T.Fog(0x0b0d18,23,37);
  this.hemi=new T.HemisphereLight(0xb4bbe0,0x544a5c,1.95);const moon=this.moon=new T.DirectionalLight(0xcad6ff,2.5);moon.position.set(-7,13,-5);moon.castShadow=true;moon.shadow.mapSize.set(4096,4096);Object.assign(moon.shadow.camera,{left:-11,right:11,top:9,bottom:-9,near:1,far:34});moon.shadow.bias=-.0006;moon.shadow.normalBias=.03;moon.shadow.radius=3;
  const warm=new T.DirectionalLight(0xffdcb4,1.7);warm.position.set(4,7,13);s.add(this.hemi,moon,warm);
  const tex=new T.CanvasTexture(groundArt());tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=16;const ground=new T.Mesh(new T.PlaneGeometry(...AREA),new T.MeshStandardMaterial({map:tex,roughness:.93,color:0xcfcfcf}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;s.add(ground);
  const far=new T.Mesh(new T.PlaneGeometry(90,60),new T.MeshStandardMaterial({color:0x10131f,roughness:1}));far.rotation.x=-Math.PI/2;far.position.y=-.02;s.add(far);
  this.garden();this.towers={};
  this.dark=new Marks(s,false,.012,1);this.mark=new Marks(s,false,.02,2);this.glow=new Marks(s,true,.026,3);this.actors=[];this.extra=new T.Group();s.add(this.extra);this.gl=new GLTFLoader();this.files={};
  this.cam=new T.PerspectiveCamera(26,w/h,.1,120);this.view('place');
 }
 // ART section 2. A window narrower than 16:9 moves the camera back instead of cropping the towers.
 view(name,o={}){const p=name==='place'?{pitch:42,fov:26,dist:22,at:[0,0,.9]}:{pitch:38,fov:28,dist:20.9,at:[0,0,.45]};Object.assign(p,o);const k=Math.max(1,(16/9)/(this.w/this.h)),a=p.pitch*Math.PI/180,d=p.dist*k;const c=this.cam;c.fov=p.fov;c.aspect=this.w/this.h;c.position.set(p.at[0],p.at[1]+Math.sin(a)*d,p.at[2]+Math.cos(a)*d);c.lookAt(...p.at);c.updateProjectionMatrix();c.updateMatrixWorld();}
 px(x,y,z){const v=new T.Vector3(x,y,z).project(this.cam);return [(v.x*.5+.5)*this.w,(.5-v.y*.5)*this.h];}
 garden(){
  seed=21;const leaf=new T.MeshStandardMaterial({color:0x1d3a2c,roughness:.8}),leaf2=new T.MeshStandardMaterial({color:0x27462f,roughness:.75}),stone=new T.MeshStandardMaterial({color:0x3a3b52,roughness:.95}),iron=new T.MeshStandardMaterial({color:0x1a1c2b,roughness:.5,metalness:.5});
  const add=(g,m,x,y,z,sx=1,sy=sx,sz=sx,ry=0,rz=0)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.rotation.set(0,ry,rz);o.castShadow=o.receiveShadow=true;this.s.add(o);};
  const ball=new T.SphereGeometry(1,28,18),slab=(()=>{const s=new T.Shape();s.moveTo(-.34,-.5);s.lineTo(-.34,.22);s.absarc(0,.22,.34,Math.PI,0,true);s.lineTo(.34,-.5);s.closePath();const g=new T.ExtrudeGeometry(s,{depth:.16,bevelEnabled:true,bevelSize:.05,bevelThickness:.05,bevelSegments:4,curveSegments:20});g.translate(0,0,-.08);return g;})(),blade=new T.SphereGeometry(1,16,12);
  const bush=(x,z,k)=>{for(let i=0;i<7;i++){const a=rnd()*6.3,r=rnd()*.55*k;add(ball,i%2?leaf:leaf2,x+Math.cos(a)*r,(.18+rnd()*.32)*k,z+Math.sin(a)*r*.7,(.3+rnd()*.25)*k,(.26+rnd()*.2)*k);}for(let i=0;i<5;i++){const a=-.9+i*.45;add(blade,leaf2,x+Math.sin(a)*.5*k,.5*k,z+.1,.07*k,.52*k,.16*k,0,-a*.7);}};
  for(const [x,z,k] of [[-9.4,-5.1,1.15],[-7.2,-5.6,1.3],[-4.7,-5.4,1.05],[-2.2,-5.8,1.2],[-10.4,-2.2,1.2],[-10.8,1.7,1.1],[-9.6,4.8,1.1],[-6.6,5.1,.8],[-3.6,5.3,.7]])bush(x,z,k);
  for(const [x,z,r,k] of [[2.0,-5.3,.05,1],[3.9,-5.6,-.08,1.25],[5.8,-5.2,.1,.95],[7.9,-5.7,-.04,1.3],[9.7,-4.6,.09,1],[10.4,-1.9,-.1,1.1],[10.5,1.9,.08,1.05],[9.4,4.9,-.12,1],[6.4,5.2,.12,.8],[3.6,5.4,-.06,.7]]){add(slab,stone,x,.42*k,z,k,k*1.05,k,r*3,r);add(ball,stone,x+.1,.02,z+.2,.6*k,.14*k,.4*k);}
  // kerb round the board
  const kerb=new T.MeshStandardMaterial({color:0x55586f,roughness:.9}),kerbL=new T.MeshStandardMaterial({color:0x5b5f4c,roughness:.9}),brick=new T.CapsuleGeometry(.075,1.1,5,12);
  for(let i=0;i<10;i++)for(const z of [-3.46,3.46]){const o=new T.Mesh(brick,i<5?kerbL:kerb);o.rotation.z=Math.PI/2;o.position.set(-5.85+i*1.3,.03,z);o.castShadow=o.receiveShadow=true;this.s.add(o);}
  for(let i=0;i<5;i++)for(const x of [-6.71,6.71]){const o=new T.Mesh(brick,x<0?kerbL:kerb);o.rotation.x=Math.PI/2;o.position.set(x,.03,-2.6+i*1.3);o.castShadow=o.receiveShadow=true;this.s.add(o);}
  // the line to hold: a low stone ledge between columns 2 and 3 of the plants, three stones per row
  this.ledge=[1,2,3,4,5].map(r=>{const g=new T.Group(),m=new T.MeshStandardMaterial({color:0xb3a98c,roughness:.9});let p=-.61;[[.42,.2,.02],[.36,.17,-.03],[.4,.21,.01]].forEach(([l,h,o],i)=>{const s=new T.Mesh(new RoundedBoxGeometry(.22,h,l-.03,4,.05),m);s.position.set(o,h/2,p+l/2);s.rotation.y=(i-1)*.05+(r%2?.03:-.03);s.castShadow=s.receiveShadow=true;p+=l+.02;g.add(s);});g.position.set(-2*CELL,0,(r-3)*CELL);g.userData.m=m;this.s.add(g);return g;});
  // greenhouse ribs behind
  const rib=new T.CylinderGeometry(.05,.05,1,10);for(let i=-3;i<=3;i++){add(rib,iron,i*3.6,2.6,-8.4,1,5.6,1);}add(rib,iron,0,.6,-8.4,1,26,1,0,Math.PI/2);add(rib,iron,0,2.0,-8.4,1,26,1,0,Math.PI/2);
 }
 // warn: this row will be crossed. broken: somebody walked over it.
 line(row,state){const g=this.ledge[row-1],m=g.userData.m;m.color.set(0xd9694c);m.emissive.set(0xff3c1c);m.emissiveIntensity=state==='broken'?.35:.6;if(state==='broken'){const [a,b,c]=g.children;a.position.x-=.2;a.rotation.set(.1,.7,.25);b.position.set(-.34,.09,.05);b.rotation.set(1.2,.5,.2);c.position.x-=.1;c.rotation.set(-.15,-.5,-.3);for(let i=0;i<9;i++){const s=new T.Mesh(new T.DodecahedronGeometry(.03+rnd()*.045,0),m);s.position.set(-.15-rnd()*.5,.04,(rnd()-.5)*1.0);s.rotation.set(rnd()*3,rnd()*3,0);s.castShadow=true;g.add(s);}}}
  // Both 3 m tower assets use the same named parts. A still uses one pose, not an update loop.
  async loadTowers(){
    await Promise.all([['p','plants'],['z','zombies']].map(async ([side,team])=>{
      const {scene}=await this.gl.loadAsync(`/art/out/arena/tower-${team}.glb`);
      for(const [key,[x,z]] of Object.entries(TOWERS[side])){
        const root=scene.clone(), node=name=>root.getObjectByName(name);
        root.scale.setScalar((key==='main'?2.55:1.95)/3);
        root.position.set(x,0,z);
        root.traverse(o=>{
          if(o.isMesh) o.castShadow=o.receiveShadow=true;
          if(o.name.startsWith('crack_') || o.name.startsWith('shard_')) o.visible=false;
        });
        this.s.add(root);
        this.towers[side+key]={
          root,
          mouth:()=>node('light').getWorldPosition(new T.Vector3()),
          damage(){node('crack_0').visible=node('crack_1').visible=true;},
          collapse(){
            this.damage();
            for(const name of ['top','halo','crystal']) node(name).visible=false;
            // Settle the separate stone and crystal pieces around the stump.
            root.children.filter(o=>o.name.startsWith('shard_')).forEach((piece,i)=>{
              const a=i*2.4, r=.86+.13*(i%3);
              piece.visible=true;
              piece.position.set(Math.cos(a)*r,.1,Math.sin(a)*r);
              piece.rotation.set(a,0,.9);
            });
          }
        };
      }
    }));
  }
  // Frame at impact: lit crystal and a fixed burst of chips for repeatable mock-ups.
  strike(key){
    const tower=this.towers[key], p=tower.mouth(), color=key[0]==='p'?0x91ffcb:0xd4b5ff;
    this.ball(p.x,p.y,p.z,.16,color,6);
    const geo=new T.OctahedronGeometry(.075), mat=new T.MeshBasicMaterial({color,toneMapped:false});
    for(let i=0;i<16;i++){
      const chip=new T.Mesh(geo,mat), a=i*2.4, r=.3+rnd()*.55;
      chip.position.copy(p).add(new T.Vector3(Math.cos(a)*r,Math.sin(a)*r,.24+rnd()*.3));
      chip.rotation.z=a;chip.scale.set(.65,1.25,.65);this.extra.add(chip);
    }
  }
  async model(id){
    if(!this.news[id]) throw new Error(`No character GLB for ${id} in art/out`);
    return this.files[id]??=this.gl.loadAsync(this.news[id]);
  }
 // One character. clip and t pick a frame of its real animation.
 async actor(id,{x=0,z=0,y=0,star=1,clip='idle',t=.4,yaw=null,gray=0,ghost=0,lift=0,scale=1,add=true,glow=null,fade=0,rage=0}={}){
  const side=sideOf(id),f=await this.model(id),root=new T.Group(),inner=clone(f.scene);let muzzle=null;
  const a=f.animations.find(q=>q.name===clip)??f.animations[0];
  if(a){const m=new T.AnimationMixer(inner);m.clipAction(a).play();m.setTime(Math.min(t,a.duration-1e-3));}
  inner.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.frustumCulled=false;}if(o.name==='muzzle')muzzle=o;});
  const height=1.22;restyle(inner,{gray,ghost,lift,fade,rage,glow:fade?0:glow??GLOW[star-1]});
  const k=STAR[star-1]*scale;root.add(inner);root.scale.setScalar(k);root.position.set(x,y,z);root.rotation.y=yaw??(side==='p'?1.16:-1.16);if(add){this.s.add(root);this.actors.push(root);}root.updateMatrixWorld(true);
  const mz=muzzle?muzzle.getWorldPosition(new T.Vector3()):new T.Vector3(x,.7*k,z);return {id,side,root,x,z,star,height:height*k,muzzle:mz};}
 // Over the line: hot edge light, burning eyes with trails, afterimages of the last few frames. dir = where he faces.
 async rage(id,o){const a=await this.actor(id,{...o,rage:1}),yaw=o.yaw??-1.16,d=new T.Vector3(Math.sin(yaw),0,Math.cos(yaw));a.root.traverse(q=>{if(q.isMesh)q.renderOrder=4;});
  // each afterimage is one flat silhouette: a depth-only pass first, then a single even layer, so nothing piles up into a fireball
  for(const [i,back,al] of [[2,.13,.26],[1,.065,.44]]){const mk=pass=>{const m=new T.MeshStandardMaterial({color:0});m.transparent=true;if(!pass){m.colorWrite=false;m.depthWrite=true;}else{m.depthWrite=false;m.depthFunc=T.LessEqualDepth;m.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace(/}\s*$/,'gl_FragColor=vec4(1.,.52,.32,'+al.toFixed(2)+');}');};m.customProgramCacheKey=()=>'after'+i;}return m;};
   for(const pass of [0,1]){const g=await this.actor(id,{...o,x:o.x-d.x*back,z:o.z-d.z*back,t:Math.max(0,(o.t??.3)-i*.02),add:false});g.root.traverse(q=>{if(q.isMesh){q.castShadow=q.receiveShadow=false;q.renderOrder=10+(2-i)*2+pass;q.material=mk(pass);}});this.extra.add(g.root);}}
  a.root.updateMatrixWorld(true);a.root.traverse(q=>{if(q.name==='head'&&q.isBone)a.head=q.getWorldPosition(new T.Vector3());});const toCam=this.cam.position.clone().sub(a.root.position).normalize();if(d.dot(toCam)>-.1)a.root.traverse(q=>{if(q.name==='eyeL'||q.name==='eyeR'){const p=q.getWorldPosition(new T.Vector3()).addScaledVector(d,.05);this.ball(p.x,p.y,p.z,.03,0xffd9a0,7);this.ball(p.x,p.y,p.z,.022,0xff5a2a,13);const c=new T.CatmullRomCurve3([p,p.clone().addScaledVector(d,-.28).add(new T.Vector3(0,.07,0)),p.clone().addScaledVector(d,-.62).add(new T.Vector3(0,.03,0))]);for(let i=0;i<16;i++){const u=i/16,v=c.getPoint(u),m=new T.Mesh(new T.SphereGeometry(.034*(1-u),10,8),new T.MeshBasicMaterial({color:0xff6a30,transparent:true,opacity:.8*(1-u),depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}));m.position.copy(v);m.renderOrder=8;this.extra.add(m);}}});return a;}
 // Light cone from the crystal of the main tower to a round pool on the ground.
 beam(side,x,z,r,{power=1,strength=46}={}){
  const t=this.towers[side+'main'],a=t.mouth(),color=new T.Color(side==='p'?0xffe9a8:0xc9b2ff),N=72,pos=[],nor=[],uv=[],ix=[],r0=.1;const dir=new T.Vector3(x-a.x,-a.y,z-a.z).normalize(),sx=new T.Vector3().crossVectors(dir,new T.Vector3(0,1,0)).normalize(),sy=new T.Vector3().crossVectors(sx,dir);
  for(let i=0;i<=N;i++){const q=i/N*Math.PI*2,c=Math.cos(q),s=Math.sin(q),e=new T.Vector3(x+c*r,.03,z+s*r),f=a.clone().addScaledVector(sx,c*r0).addScaledVector(sy,-s*r0);const n=new T.Vector3(c,.25,s).normalize();pos.push(...f,...e);nor.push(...n,...n);uv.push(i/N,1,i/N,0);if(i<N)ix.push(2*i,2*i+1,2*i+2,2*i+1,2*i+3,2*i+2);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(ix);
  const m=new T.Mesh(g,new T.ShaderMaterial({uniforms:{color:{value:color},power:{value:.8*power},time:{value:1}},vertexShader:GLOWCONE.v,fragmentShader:GLOWCONE.f,transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending}));m.renderOrder=6;this.extra.add(m);
  const p=[],s=[];for(let i=0;i<90;i++){const u=Math.pow(rnd(),.6),q=rnd()*6.3,w=Math.sqrt(rnd())*(r0+(r-r0)*u)*.9;p.push(a.x+(x-a.x)*u+Math.cos(q)*w,Math.max(.05,a.y*(1-u)+.1),a.z+(z-a.z)*u+Math.sin(q)*w);s.push(rnd());}
  const dg=new T.BufferGeometry();dg.setAttribute('position',new T.Float32BufferAttribute(p,3));dg.setAttribute('s',new T.Float32BufferAttribute(s,1));const d=new T.Points(dg,new T.ShaderMaterial({uniforms:{color:{value:color},px:{value:this.h*.075}},vertexShader:DUST.v,fragmentShader:DUST.f,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));d.renderOrder=7;this.extra.add(d);
  const L=new T.SpotLight(color,strength*power,0,Math.atan2(r*1.1,6),.35,1.2);L.position.set(x+(a.x-x)*.42,5.4,z+(a.z-z)*.42+1.2);L.target.position.set(x,0,z);L.castShadow=true;L.shadow.mapSize.set(1024,1024);L.shadow.bias=-.002;this.extra.add(L,L.target);
 }
 // Dotted flight path of small light diamonds: what this character throws at a tower after a win.
 diamonds(from,to,{color=0xffe9a8,n=26,size=.05,h=2.2,alpha=.85,fade=true}={}){const g=new T.OctahedronGeometry(1,0),a=new T.Vector3(...from),b=new T.Vector3(...to),m=a.clone().lerp(b,.5);m.y+=h;const c=new T.QuadraticBezierCurve3(a,m,b);for(let i=1;i<n;i++){const u=i/n,o=new T.Mesh(g,new T.MeshBasicMaterial({color,transparent:true,opacity:alpha*(fade?Math.min(1,.35+u*.75):1),toneMapped:false,depthWrite:false}));o.position.copy(c.getPoint(u));o.scale.set(size*.72,size*1.15,size*.72);o.renderOrder=5;this.extra.add(o);}return c;}
 tube(points,{color=0xffd873,r=.03,alpha=1}={}){const c=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),o=new T.Mesh(new T.TubeGeometry(c,64,r,10),new T.MeshBasicMaterial({color,transparent:alpha<1,opacity:alpha,toneMapped:false}));o.renderOrder=5;this.extra.add(o);return c;}
 ball(x,y,z,r,color,glow=3){const o=new T.Mesh(new T.SphereGeometry(r,20,14),new T.MeshBasicMaterial({color,toneMapped:false}));o.position.set(x,y,z);this.extra.add(o);if(glow){const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d'),q=g.createRadialGradient(64,64,0,64,64,64);q.addColorStop(0,'rgba(255,255,255,.9)');q.addColorStop(.25,'rgba(255,255,255,.3)');q.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=q;g.fillRect(0,0,128,128);const s=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(c),color,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));s.scale.setScalar(r*2*glow);s.position.copy(o.position);this.extra.add(s);}}
 render(){for(const m of [this.dark,this.mark,this.glow])m.done();this.r.render(this.s,this.cam);}
 dispose(){for(const renderer of [this.r,this.pr])if(renderer){renderer.dispose();renderer.forceContextLoss();}}
 // Card pictures, lit like the battlefield, transparent behind.
 async portrait(id,star=1,o={}){
  if(!this.pr){this.pr=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});this.pr.setSize(480,480);this.pr.toneMapping=T.NeutralToneMapping;this.pr.toneMappingExposure=1.12;}
  const s=new T.Scene(),a=await this.actor(id,{star:1,add:false,yaw:sideOf(id)==='p'?.72:-.72,...o});s.add(a.root,new T.HemisphereLight(0xaab6f0,0x40304a,1.7));for(const [c,i,p] of [[0xfff0d2,2.6,[3,5,6]],[0x9db8ff,2.2,[-5,5,-4]]]){const l=new T.DirectionalLight(c,i);l.position.set(...p);s.add(l);}
  a.root.updateMatrixWorld(true);const b=new T.Box3().setFromObject(a.root),c=b.getCenter(new T.Vector3()),z=b.getSize(new T.Vector3()),cam=new T.PerspectiveCamera(22,1,.1,40),d=Math.max(z.y,z.x)*.56/Math.tan(11*Math.PI/180);cam.position.set(c.x,c.y+d*.16,c.z+d);cam.lookAt(c);this.pr.setClearColor(0,0);this.pr.render(s,cam);return this.pr.domElement.toDataURL('image/png');}
}

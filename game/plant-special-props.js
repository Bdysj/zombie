import * as T from './three.js';
import {fieldMesh,luminous,TAU} from './stage-effects.js';

export const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);

const routeGeometry=new T.PlaneGeometry(1,1,20,1);
const routeVertex=`varying vec2 q;uniform vec3 a,b;uniform float arc,spread,seed;
void main(){
  q=uv;
  vec3 right=normalize(vec3(b.z-a.z,0.,a.x-b.x)+vec3(.0001,0.,.0001));
  float bulge=sin(q.x*3.141593);
  vec3 p=mix(a,b,q.x)+bulge*vec3(0.,arc,0.);
  p+=right*(bulge*.27*sin(q.x*8.+seed)+(q.y-.5)*spread);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const routeFragment=`uniform float front,seed;
void main(){
  float edge=sin(q.y*3.141593);
  float stream=.46+.54*pow(.5+.5*sin(q.x*32.+q.y*7.-t*9.+seed),2.);
  float tail=smoothstep(front-.52,front-.06,q.x);
  float tip=(1.-smoothstep(front-.07,front+.02,q.x))*smoothstep(0.,.12,front);
  gl_FragColor=vec4(tint*(.82+.55*stream),alpha*edge*stream*tail*tip);
}`;

export function makeRoute(root,color,seed,arc,spread){
  const route=fieldMesh(routeGeometry,routeFragment,{color,extra:{
    a:{value:v()},b:{value:v()},arc:{value:arc},spread:{value:spread},seed:{value:seed},front:{value:0}}});
  route.material.vertexShader=routeVertex;
  route.visible=false;route.frustumCulled=false;route.userData.borrowedGeometry=true;
  root.add(route);return route;
}

export function poseRoute(route,from,to,phase,clock,alpha){
  route.visible=phase>0&&alpha>.005;
  if(!route.visible)return;
  const u=route.material.uniforms;
  u.a.value.copy(from);u.b.value.copy(to);u.t.value=clock;u.front.value=phase;u.alpha.value=alpha;
}

// =========================================================================
// Theme-Specific Ground & Sweep Shaders
// =========================================================================
export const groundShader=`
uniform float mode;
void main(){
 vec2 p=q*2.-1.;float r=length(p);float a=atan(p.y,p.x);
 float jag=.036*sin(11.*a+r*10.)+.042*sin(7.*a-r*5.)+.024*sin(21.*a+t*1.6);
 float fall=1.-smoothstep(.22,.98,r+jag);
 if(mode<.5){
  // Water ripples & caustics (Lily Pad / Tangle Kelp)
  float w1=exp(-abs(r-fract(t*.75))*18.);
  float w2=exp(-abs(r-fract(t*.75+.45))*20.)*.7;
  float caustic=pow(.5+.5*sin(a*9.+r*16.-t*4.),4.);
  gl_FragColor=vec4(mix(tint,vec3(.88,1.,1.),w1*.55),alpha*fall*(.16+w1*.68+w2*.52+caustic*.32));
 }else if(mode<1.5){
  // Dendritic branching frost veins (Ice-shroom)
  float branch=pow(max(0.,1.-abs(sin(a*6.+sin(r*16.+a*3.)*.65+sin(r*31.)*.22))),11.);
  float rime=exp(-abs(r-fract(t*.62))*16.)*.55;
  gl_FragColor=vec4(mix(tint,vec3(.92,.99,1.),branch*.75+rime*.5),alpha*fall*(.14+branch*.78+rime));
 }else if(mode<2.5){
  // Cracked earth / magma fissure / stomp crater (Squash / Grave Buster / Torchwood / Jalapeno)
  float crack=pow(max(0.,1.-abs(sin(a*7.+sin(r*14.+a*2.)*.6))),13.);
  float glow=exp(-r*r*5.5)*.48;
  float crest=exp(-abs(r+jag-fract(t*.85))*18.)*.6;
  gl_FragColor=vec4(mix(tint,vec3(1.,.90,.66),crack*.65+glow*.5),alpha*fall*(.18+crack*.74+crest+glow));
 }else{
  // Arcane / magnetic / hypnotic / wind swirl (Magnet / Umbrella / Imitater / Blover / Hypno / Coffee)
  float swirl=pow(.5+.5*sin(a*8.+r*12.-t*5.),5.);
  float rim=exp(-abs(r-.66-.06*sin(a*5.+t*2.))*18.);
  gl_FragColor=vec4(mix(tint,vec3(1.),rim*.48),alpha*fall*(.16+swirl*.52+rim*.70));
 }
}`;

export const surfaceShader=`
void main(){
 vec2 p=q*2.-1.;float fade=smoothstep(0.,.18,q.y)*(1.-smoothstep(.74,1.,q.y));
 float flow=pow(.5+.5*cos(q.x*6.28318*7.+q.y*18.-t*6.),3.);
 float glint=pow(abs(p.x),2.1)*.24;
 gl_FragColor=vec4(tint,alpha*fade*(.20+flow*.62+glint));
}`;

// Directional Full-Lane Sweeping Wave Shader (Jalapeno fire waves, Torchwood fire trails, Lily Pad water waves, Blover wind gusts)
export const laneSweepShader=`
uniform float front,back,style;uniform vec3 hotTint;
void main(){
 float u=q.x;float v=q.y;
 float span=smoothstep(back-.12,back+.06,u)*(1.-smoothstep(front-.06,front+.10,u));
 float edgeY=sin(v*3.14159);
 if(style<.5){
  // Blazing lane flame carpet / ember trench
  float n=.5+.5*sin(u*48.-t*14.+sin(v*16.+t*4.)*2.4);
  float lick=pow(n,2.4)*edgeY;
  float lead=exp(-abs(u-front)*18.)*edgeY;
  vec3 col=mix(tint,hotTint,clamp(lick*.75+lead*.85,0.,1.));
  gl_FragColor=vec4(col,alpha*span*(.26+.68*lick+.65*lead)*pow(edgeY,.45));
 }else if(style<1.5){
  // Surging foaming water wave
  float crest=exp(-abs(u-front)*14.)*edgeY;
  float foam=.5+.5*sin(u*32.-t*9.+v*14.);
  vec3 col=mix(tint,hotTint,crest*.8+pow(foam,4.)*.4);
  gl_FragColor=vec4(col,alpha*span*edgeY*(.22+.55*foam+.78*crest));
 }else{
  // Directional emerald wind-gust streaks
  float streak=pow(.5+.5*sin(v*28.+sin(u*14.-t*12.)*2.),5.);
  float gust=smoothstep(0.,.25,edgeY);
  gl_FragColor=vec4(mix(tint,hotTint,streak*.7),alpha*span*gust*(.18+.78*streak));
 }
}`;

// Vertical roaring flame wall curtain (Jalapeno 1–5★)
export const curtainShader=`
uniform vec3 hotTint;
void main(){
  float n=.5+.5*sin(q.x*64.+sin(q.x*27.-t*4.)*2.2+q.y*12.-t*11.);
  float ridge=.58+.30*sin(q.x*19.+t*2.8)+.12*sin(q.x*58.-t*5.);
  float ends=smoothstep(0.,.09,q.x)*(1.-smoothstep(.91,1.,q.x));
  float base=smoothstep(0.,.14,q.y);
  float tongue=1.-smoothstep(ridge*.32,max(.24,ridge),q.y);
  gl_FragColor=vec4(mix(tint,hotTint,pow(n,2.4)*base),alpha*ends*tongue*base*(.32+.66*n));
}`;
export const curtainVertex=`varying vec2 q;uniform float t;
void main(){
  q=uv;vec3 p=position;
  p.z+=sin(q.x*26.+q.y*7.-t*5.)*.14+q.y*q.y*.32;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;

// Iridescent swaying dream curtain (Hypno-shroom 4–5★)
export const dreamCurtainShader=`
void main(){
  float edge=sin(q.x*3.14159)*smoothstep(0.,.15,q.y)*(1.-smoothstep(.82,1.,q.y));
  float wave=.5+.5*sin(q.x*16.+sin(q.y*9.-t*3.5)*2.2-t*3.);
  float shimmer=pow(wave,3.);
  vec3 col=mix(tint,vec3(1.,.74,.96),shimmer*.75);
  gl_FragColor=vec4(col,alpha*edge*(.22+.65*shimmer));
}`;

export function makeLaneSweep(root,color,hotColor,style=0){
  const m=fieldMesh(new T.PlaneGeometry(1,1,24,4),laneSweepShader,{color,extra:{
    front:{value:0},back:{value:0},style:{value:style},hotTint:{value:new T.Color(hotColor)}
  }});
  m.rotation.x=-Math.PI/2;m.renderOrder=-3;m.visible=false;root.add(m);return m;
}
export function poseLaneSweep(m,x0,x1,z,width,front,back,clock,alpha){
  m.visible=alpha>.005&&front>back;
  if(!m.visible)return;
  const len=Math.max(.2,Math.abs(x1-x0));
  m.position.set((x0+x1)*.5,.16,z);
  m.scale.set(x1>=x0?len:-len,width,1);
  const u=m.material.uniforms;
  u.t.value=clock;u.front.value=front;u.back.value=back;u.alpha.value=alpha;
}

export function makeVerticalFlame(root,color,hotColor){
  const m=fieldMesh(new T.PlaneGeometry(1,1.65,30,4),curtainShader,{color,extra:{hotTint:{value:new T.Color(hotColor)}}});
  m.material.vertexShader=curtainVertex;
  m.visible=false;m.renderOrder=4;root.add(m);return m;
}

export function shapeMesh(parent,geometry,color,{metalness=.18,roughness=.34,alpha=1,emissiveIntensity=.18}={}){
  const node=new T.Mesh(geometry,new T.MeshPhysicalMaterial({color,metalness,roughness,clearcoat:.45,
    emissive:color,emissiveIntensity,transparent:alpha<1,opacity:alpha,depthWrite:alpha===1,
    side:T.DoubleSide}));
  parent.add(node);return node;
}
export function glowing(world,parent,geometry,color,alpha=.84){
  const node=new T.Mesh(geometry,luminous(color,alpha));
  parent.add(node);world.bloom.mark(node);return node;
}
export function leafGeometry(w=1,d=1,curve=.22){
  const shape=new T.Shape();
  shape.moveTo(-.88*w,0);
  shape.bezierCurveTo(-.82*w,.72*d,.53*w,1.12*d,1.20*w,0);
  shape.bezierCurveTo(.76*w,-.84*d,-.75*w,-.95*d,-.88*w,0);
  const g=new T.ShapeGeometry(shape,20),p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i);
    p.setXYZ(i,x,curve*(y*y-x*x*.45),y);
  }
  g.computeVertexNormals();return g;
}
export function line(world,root,color,points,thickness=.026){
  return glowing(world,root,new T.TubeGeometry(new T.CatmullRomCurve3(points),22,thickness,5,false),color);
}
export function loop(world,root,color,r=.9,arc=TAU){
  return glowing(world,root,new T.TorusGeometry(r,.034,6,32,arc),color,.78);
}

// Sculpted clean pear-shaped Squash silhouette (replaces lumpy 5-sphere cluster!)
function squashLatheGeo(){
  const pts=[
    new T.Vector2(0,0),new T.Vector2(.64,.04),new T.Vector2(.76,.26),
    new T.Vector2(.72,.58),new T.Vector2(.56,.96),new T.Vector2(.40,1.30),
    new T.Vector2(.24,1.52),new T.Vector2(0,1.58)
  ];
  const g=new T.LatheGeometry(pts,14);
  g.translate(0,-.75,0);
  return g;
}

// Sculpted hexagonal crystalline frost node / time-wheel (replaces hula-hoops on Ice-shroom 1–4★!)
function frostCrystalGeo(){
  const s=new T.Shape();
  for(let i=0;i<12;i++){
    const a=i*TAU/12,r=i%2?.46:1.0;
    if(i===0)s.moveTo(Math.cos(a)*r,Math.sin(a)*r);
    else s.lineTo(Math.cos(a)*r,Math.sin(a)*r);
  }
  s.closePath();
  const g=new T.ExtrudeGeometry(s,{depth:.08,bevelEnabled:true,bevelThickness:.03,bevelSize:.03,bevelSegments:1});
  g.translate(0,0,-.04);return g;
}

// Sculpted butterfly-wing dream spore (Hypno-shroom)
function butterflyGeo(){
  const s=new T.Shape();
  s.moveTo(0,0);s.bezierCurveTo(.22,.55,.88,.68,.84,.16);s.bezierCurveTo(.76,-.18,.32,-.10,0,-.12);
  s.bezierCurveTo(.42,-.28,.62,-.68,.22,-.66);s.bezierCurveTo(.04,-.64,0,-.28,0,0);
  const g=new T.ShapeGeometry(s,14);
  return g;
}

export const makeProp={
  leaf(world,root,[body,light,white]){
    const shell=shapeMesh(root,leafGeometry(),body,{roughness:.30,alpha:.88});
    line(world,root,light,[v(-.75,.03,0),v(-.12,.13,0),v(.48,.11,0),v(1.12,.03,0)],.028);
    for(const side of [-1,1])line(world,root,light,[v(-.62,.06,0),v(-.1,.10,side*.34),v(.58,.14,side*.56)],.016);
    glowing(world,root,new T.OctahedronGeometry(.16,0),white,.82).position.set(0,.16,0);
    return shell;
  },
  furnace(world,root,[body,light,white]){
    const wall=shapeMesh(root,new T.CylinderGeometry(.32,.46,1.16,10,1,true),0x4f3220,{roughness:.72});
    loop(world,root,light,.34).rotation.x=Math.PI/2;
    root.children.at(-1).position.y=.56;
    const coal=glowing(world,root,new T.IcosahedronGeometry(.26,1),white,.92);coal.position.y=.30;
    for(let i=0;i<3;i++){
      const a=i*TAU/3,slit=glowing(world,root,new T.BoxGeometry(.06,.55,.06),light,.85);
      slit.position.set(Math.cos(a)*.38,.12,Math.sin(a)*.38);slit.rotation.y=-a;
    }
    return coal;
  },
  valve(world,root,[body,light,white]){
    shapeMesh(root,new T.CylinderGeometry(.26,.34,.38,12),0x8c633e,{metalness:.45,roughness:.35}).position.y=.12;
    loop(world,root,light,.30).rotation.x=Math.PI/2;root.children.at(-1).position.y=.32;
    const pipe=fieldMesh(new T.CylinderGeometry(.28,.44,1.65,16,2,true),surfaceShader,{color:white});
    pipe.position.y=1.05;root.add(pipe);
    const spiral=Array.from({length:26},(_,i)=>v(Math.cos(i*.68)*.28,.22+i*.055,Math.sin(i*.68)*.28));
    line(world,root,light,spiral,.028);
    return pipe;
  },
  magnet(world,root,[body,light,white]){
    const wheel=shapeMesh(root,new T.TorusGeometry(.70,.10,8,26,TAU*.82),body,{metalness:.76,roughness:.24});
    loop(world,root,light,.74,Math.PI*1.45);
    for(const a of [0,TAU*.82]){
      const pole=shapeMesh(root,new T.BoxGeometry(.22,.28,.20),a?light:0xb674ff,{metalness:.62});
      pole.position.set(Math.cos(a)*.70,Math.sin(a)*.70,0);pole.rotation.z=a;
    }
    return wheel;
  },
  canopy(world,root,[body,light]){
    const leaf=shapeMesh(root,leafGeometry(1.12,1.20,-.34),body,{alpha:.68,roughness:.22});
    for(let i=-2;i<=2;i++)line(world,root,light,[v(-.84,-.18,0),v(.02,.22,i*.18),v(.72,.04,i*.28)],.022);
    return leaf;
  },
  mirror(world,root,[body,light]){
    const portal=fieldMesh(new T.CircleGeometry(.88,28),groundShader,{color:body,extra:{mode:{value:3}}});
    root.add(portal);
    loop(world,root,light,.90,Math.PI*1.85).material.opacity=.55;
    return portal;
  },
  sail(world,root,[body,light]){
    const blade=shapeMesh(root,leafGeometry(1.14,.54,.36),body,{alpha:.74,roughness:.28});
    line(world,root,light,[v(-.84,0,0),v(-.36,.22,.22),v(.52,.13,.26),v(1.18,.07,0)],.046);
    return blade;
  },
  gourd(world,root,[body,light]){
    const cap=shapeMesh(root,squashLatheGeo(),body,{roughness:.44,alpha:.76});
    const stem=shapeMesh(root,new T.CylinderGeometry(.08,.14,.32,7),0x4c6835,{alpha:.82});
    stem.position.set(.05,.86,0);stem.rotation.z=-.28;
    glowing(world,root,new T.TorusGeometry(.56,.024,5,24),light,.65).rotation.x=Math.PI/2;
    return cap;
  },
  fruit(world,root,[body,light]){
    const core=shapeMesh(root,new T.SphereGeometry(.76,18,12),0x8f122a,{roughness:.24});
    const skin=shapeMesh(root,new T.SphereGeometry(.86,18,12,0,Math.PI*1.58),body,{roughness:.20,alpha:.78});
    skin.rotation.y=.65;
    root.userData.skin=skin;
    glowing(world,root,new T.OctahedronGeometry(.28,0),light,.82);
    line(world,root,0x82cc56,[v(0,.74,0),v(-.12,1.22,.18),v(.28,1.58,.26)],.058);
    return core;
  },
  wall(world,root,[body,light,white]){
    for(const offset of [-.14,.14]){
      const sheet=fieldMesh(new T.PlaneGeometry(2.2,2.1,30,5),curtainShader,{color:offset>0?body:light,extra:{hotTint:{value:new T.Color(white)}}});
      sheet.material.vertexShader=curtainVertex;
      sheet.position.set(0,.72,offset);root.add(sheet);
    }
    return root.children[0];
  },
  vine(world,root,[body,light]){
    const vine=shapeMesh(root,new T.TubeGeometry(new T.CatmullRomCurve3([
      v(-.12,0,0),v(.10,.28,.16),v(.50,.68,-.30),v(.90,.54,-.06),v(1.06,.28,.16),v(.88,.18,.38)
    ]),26,.082,8,false),body,{roughness:.30});
    for(let i=0;i<3;i++){
      const leaf=shapeMesh(root,leafGeometry(.24,.14,.12),light,{alpha:.84});
      leaf.position.set(.32*i,.22+.13*i,-.08+.08*i);leaf.rotation.y=i*1.53;
    }
    return vine;
  },
  jaw(world,root,[body,light]){
    const top=new T.Group(),bottom=new T.Group();root.add(top,bottom);
    for(const [part,side] of [[top,1],[bottom,-1]]){
      const slab=shapeMesh(part,new T.DodecahedronGeometry(1,0),body,{roughness:.84});
      slab.scale.set(1.08,.26,.76);
      for(let i=0;i<5;i++){
        const chip=shapeMesh(part,new T.ConeGeometry(.13,.38,4),light,{roughness:.70});
        chip.position.set(-.60+.30*i,-.26*side,.32);chip.rotation.x=side===1?Math.PI:0;
      }
    }
    root.userData.jaws=[top,bottom];return top;
  },
  prism(world,root,[body,light,white]){
    const curtain=fieldMesh(new T.PlaneGeometry(1.5,1.8,14,4),dreamCurtainShader,{color:light});
    root.add(curtain);
    const wingGeo=butterflyGeo();
    for(const side of [-1,1]){
      const wing=glowing(world,root,wingGeo,side>0?light:white,.78);
      wing.scale.set(side*.62,.62,1);wing.position.set(0,.45,.08);
    }
    return curtain;
  },
  frostNode(world,root,[body,light,white]){
    const star=shapeMesh(root,frostCrystalGeo(),light,{alpha:.78,roughness:.15,metalness:.20,emissiveIntensity:.45});
    star.rotation.x=-Math.PI/2;
    const spire=glowing(world,root,new T.ConeGeometry(.18,.68,6),white,.82);spire.position.y=.34;
    return star;
  },
  bell(world,root,[body,light]){
    const arc=shapeMesh(root,new T.TorusGeometry(1.08,.062,8,44,Math.PI*1.52),light,{alpha:.70,roughness:.16});
    const frost=fieldMesh(new T.CylinderGeometry(.74,1.06,1.76,32,2,true,.1,Math.PI*1.50),surfaceShader,{color:body});
    frost.position.y=.46;root.add(frost);return frost;
  },
};

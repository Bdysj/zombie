import * as T from './three.js';

export const AIR_COLORS=[0xff434a,0x4ed6ff,0xffd167,0xcaa4ff,0x47eab6,0xff8cbd];
export const AIR_QUALITY={
 full:{drift:280,debris:480,clouds:56,segments:70,fragments:54,islands:24,ships:24},
 light:{drift:150,debris:240,clouds:32,segments:46,fragments:28,islands:15,ships:16},
 still:{drift:72,debris:115,clouds:19,segments:30,fragments:16,islands:9,ships:9}
};

export const airborneShatter=`
 if(shatterCut>0.){
   float chip=fract(sin(dot(floor(gl_FragCoord.xy*.40),vec2(23.17,79.21)))*4887.41);
   if(chip<shatterCut)discard;
 }
`;

const NOISE=`
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
vec3 prism(float x){return .60+.40*cos(6.283*(x+vec3(0.,.30,.64)));}
`;
const UV_VERTEX=`varying vec2 st;
 void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;

export function airMaterial(flavor,color,opacity=1){
 const uniforms={tint:{value:new T.Color(color)},alpha:{value:opacity},clock:{value:0},stress:{value:0},curl:{value:0}};
 if(flavor==='bubble'||flavor==='latex')return new T.ShaderMaterial({
  uniforms,transparent:flavor==='bubble',depthWrite:flavor==='latex',side:T.FrontSide,
  vertexShader:`varying vec2 st;varying vec3 norm,eye;
   uniform float clock,stress,curl;
   void main(){
    st=uv;
    vec3 p=position*(1.+stress*.021*sin(uv.y*21.+uv.x*18.+clock*4.));
    p+=normal*curl*.16*sin(uv.y*8.+uv.x*34.);
    p.y+=curl*.15*sin(uv.x*18.+uv.y*9.);
    vec4 view=modelViewMatrix*vec4(p,1.);eye=-view.xyz;norm=normalize(normalMatrix*normal);
    gl_Position=projectionMatrix*view;
   }`,
  fragmentShader:`uniform vec3 tint;uniform float alpha,clock,stress;varying vec2 st;varying vec3 norm,eye;${NOISE}
   void main(){
    vec3 n=normalize(norm),v=normalize(eye);
    float rim=pow(1.-abs(dot(n,v)),2.25);
    float light=max(0.,dot(n,normalize(vec3(-.5,.8,.7))));
    float spec=pow(max(0.,dot(reflect(-normalize(vec3(-.5,.8,.9)),n),v)),28.);
    float ripples=pow(.5+.5*sin(st.y*35.+st.x*43.+clock*7.+noise(st*9.)*4.),13.);
    float strain=pow(.5+.5*sin(st.x*78.+sin(st.y*15.+st.x*27.)*1.7),25.)*
      smoothstep(.16,.84,noise(st*vec2(15,5)+.35));
    vec3 rainbow=prism(st.x*1.9+st.y*2.3+rim*.42+clock*.12);
    ${flavor==='latex'?`
     vec3 rgb=tint*(.31+light*.92)+vec3(1.,.61,.4)*spec*.68+
      rim*mix(tint,vec3(1.,.32,.12),.55)*.58;
     rgb+=vec3(1.,.65,.31)*(strain*.38+ripples*.11)*stress;
     gl_FragColor=vec4(rgb,alpha);`:`
     vec3 rgb=mix(tint,rainbow,.62*rim)+vec3(.54,.83,1.)*(spec+rim*.33);
     float a=.035+rim*.61+ripples*(.09+stress*.13)+spec*.29+stress*strain*.35;
     gl_FragColor=vec4(rgb,clamp(a*alpha,0.,.94));`}
    #include <colorspace_fragment>
   }`});
 const body=flavor==='field'?`
  vec2 p=st*2.-1.;float ang=atan(p.y,p.x),d=length(p);
  float grain=noise(p*9.+vec2(clock*.65,-clock*.41));
  d+=.10*(grain-.5)+.033*sin(ang*9.+clock*2.);
  float edge=1.-smoothstep(.88,1.,d);
  float wave=exp(-pow((d-.71+stress*.31)*9.,2.));
  float grooves=pow(.5+.5*sin(d*31.-clock*7.+sin(ang*7.)*1.9),6.);
  float a=(wave*.60+grooves*.21+.13*(1.-d))*edge*(.22+.78*grain);
  gl_FragColor=vec4(mix(tint,prism(d+ang*.33),.26),a*alpha);`:`
  float taper=smoothstep(0.,.13,st.x)*(1.-smoothstep(.7,1.,st.x));
  float grain=noise(vec2(st.x*22.-clock*2.9,st.y*4.));
  float flow=.45+.55*noise(vec2(st.x*45.-clock*4.8,st.y*7.));
  float width=1.-abs(st.y*2.-1.);
  float edge=smoothstep(.06,.78,width+(grain-.5)*.44);
  vec3 rgb=mix(tint,prism(st.x+st.y*.52+clock*.11),stress*.48);
  gl_FragColor=vec4(rgb,taper*edge*alpha*flow*.69);`;
 return new T.ShaderMaterial({uniforms,vertexShader:UV_VERTEX,fragmentShader:`
  varying vec2 st;uniform vec3 tint;uniform float alpha,clock,stress;${NOISE}
  void main(){${body}
   #include <colorspace_fragment>
  }`,side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
}

export class AirRibbon extends T.Mesh{
 constructor(color,segments){
  const g=new T.BufferGeometry(),vertices=new Float32Array((segments+1)*6),uv=[],indices=[];
  for(let i=0;i<=segments;i++){
   uv.push(i/segments,0,i/segments,1);
   if(i){const p=i*2;indices.push(p-2,p-1,p,p-1,p+1,p);}
  }
  g.setAttribute('position',new T.BufferAttribute(vertices,3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);
  super(g,airMaterial('ribbon',color));
  this.segments=segments;this.frustumCulled=false;
  this.point=new T.Vector3();this.next=new T.Vector3();this.axis=new T.Vector3();
  this.eye=new T.Vector3(0,.55,.83);
 }
 trace(sample,width,alpha,time,iridescence=0){
  this.visible=alpha>.003;
  if(!this.visible)return;
  const attr=this.geometry.attributes.position;
  for(let i=0;i<=this.segments;i++){
   const t=i/this.segments;
   sample(t,this.point);
   sample(t+.002,this.next);
   this.axis.subVectors(this.next,this.point).cross(this.eye).normalize().multiplyScalar(width*(.2+.8*Math.sin(Math.PI*t)**.5));
   const {x,y,z}=this.point,{x:dx,y:dy,z:dz}=this.axis;
   attr.setXYZ(i*2,x+dx,y+dy,z+dz);
   attr.setXYZ(i*2+1,x-dx,y-dy,z-dz);
  }
  attr.needsUpdate=true;
  const u=this.material.uniforms;
  u.alpha.value=alpha;u.clock.value=time;u.stress.value=iridescence;
 }
}

export class AirInstances extends T.InstancedMesh{
 constructor(geometry,style,max){
  const material=new T.ShaderMaterial({
   uniforms:{clock:{value:0},alpha:{value:1}},
   transparent:true,depthWrite:false,side:T.DoubleSide,
   blending:style==='cloud'?T.NormalBlending:T.AdditiveBlending,
   vertexShader:`varying vec2 st;varying vec3 dye;attribute float strength;varying float opacity;
    void main(){st=uv;dye=instanceColor;opacity=strength;
     gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
    }`,
   fragmentShader:`uniform float clock,alpha;varying vec2 st;varying vec3 dye;varying float opacity;${NOISE}
    void main(){
     ${style==='cloud'?`
      vec2 p=st*2.-1.;float d=dot(p,p);
      float n=.59*noise(p*3.4+vec2(clock*.17,dye.b))+
       .29*noise(p*7.6+vec2(-clock*.26,1.))+.12*noise(p*18.+clock*.19);
      float edge=(1.-smoothstep(.08,1.,d+n*.58))*(1.-smoothstep(.68,1.,d));
      float a=smoothstep(.18,.8,edge*1.8+n*.51)*edge;
      vec3 col=mix(dye*.48,dye*1.26,smoothstep(.22,.9,n+st.y*.22));`:
     style==='bubble'?`
      vec2 p=st*2.-1.;float d=length(p);
      float a=(exp(-pow((d-.82)*16.,2.))*.8+.12)*(1.-smoothstep(.92,1.,d));
      float glint=exp(-dot(p-vec2(-.29,.48),p-vec2(-.29,.48))*18.);
      vec3 col=mix(dye,prism(atan(p.y,p.x)*.23+clock*.2),.56)+glint;`:`
      vec2 p=st-.5;float n=noise(p*8.+dye.r*5.);
      float mode=fract(dye.r*11.+dye.g*7.);
      float edge=mode<.45?abs(p.x+(p.y*p.y-.1)*.7)+abs(p.y)*.53:
       .78*abs(p.y)+abs(p.x+p.y*.39);
      float a=(1.-smoothstep(.25,.46,edge+(n-.5)*.12))*(.77+.23*sin(st.x*13.+clock*17.));
      vec3 col=dye*(.47+st.y*.63);`}
     gl_FragColor=vec4(col,a*alpha*opacity);
     #include <colorspace_fragment>
    }`});
  super(geometry,material,max);
  this.limit=max;this.count=0;this.frustumCulled=false;
  this.dummy=new T.Object3D();
  this.color=new T.Color();
  this.setColorAt(0,this.color);
  this.geometry.setAttribute('strength',new T.InstancedBufferAttribute(new Float32Array(max),1).setUsage(T.DynamicDrawUsage));
  this.instanceMatrix.setUsage(T.DynamicDrawUsage);
 }
 put(x,y,z,sx,sy,sz,color,opacity,rx=0,ry=0,rz=0){
  if(this.count>=this.limit||opacity<=.005)return;
  const i=this.count++;
  this.dummy.position.set(x,y,z);this.dummy.scale.set(sx,sy,sz);
  this.dummy.rotation.set(rx,ry,rz);
  this.dummy.updateMatrix();this.setMatrixAt(i,this.dummy.matrix);
  this.setColorAt(i,this.color.set(color));
  this.geometry.attributes.strength.setX(i,opacity);
 }
 flush(time){
  this.instanceMatrix.needsUpdate=true;this.instanceColor.needsUpdate=true;this.geometry.attributes.strength.needsUpdate=true;
  this.material.uniforms.clock.value=time;
 }
}

export class PressureScreen{
 constructor(){
  this.target=new T.WebGLRenderTarget(1,1);
  this.scene=new T.Scene();this.camera=new T.Camera();this.size=new T.Vector2();
  this.material=new T.ShaderMaterial({
   uniforms:{frame:{value:this.target.texture},amount:{value:0},impact:{value:0},clock:{value:0},horizon:{value:0},aspect:{value:1},style:{value:0},compression:{value:0}},
   depthTest:false,depthWrite:false,toneMapped:false,
   vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
   fragmentShader:`varying vec2 st;uniform sampler2D frame;uniform float impact,amount,clock,horizon,aspect,style,compression;${NOISE}
    void main(){
     vec2 from=st-vec2(.50,.55),s=vec2(aspect,1.);
     float dist=length(from*s),reach=impact*1.25;
     float band=exp(-pow((dist-reach)*11.,2.))*sin((dist-reach)*27.);
     float shock=sin(impact*3.14159)*band;
     float gravity=pow(max(0.,1.-dist*.74),1.7)*compression;
     vec2 pinch=vec2(from.x*.071,-from.y*.25)*gravity;
     vec2 recoil=style*vec2(sin(from.y*17.),sin(from.x*19.))*shock*.011;
     vec2 uv=st+normalize(from+.0001)*shock*.028+pinch+recoil;
     vec2 shift=normalize(from+.0001)*shock*.006;
     vec3 rgb=texture2D(frame,uv).rgb;
     rgb.r=texture2D(frame,uv+shift).r;rgb.b=texture2D(frame,uv-shift).b;
     float border=smoothstep(.19,.93,dist);
     float clouds=noise(st*vec2(5.,10.)+vec2(clock*.19,0.));
     vec3 sky=mix(vec3(.035,.114,.30),vec3(.39,.057,.16),smoothstep(.28,.84,st.x+clouds*.29));
     vec3 violet=mix(vec3(.037,.021,.15),vec3(.17,.041,.27),clouds*.63+border*.21);
     sky=mix(sky,violet,style);
     vec3 grade=mix(vec3(.50,.68,1.07),vec3(.57,.42,1.13),style);
     rgb=mix(rgb,rgb*grade+sky*.55,amount*(.26+border*.53));
     rgb*=1.-style*gravity*.17;
     rgb+=sky*smoothstep(.51,1.,st.y)*horizon*(.42+clouds*.54);
     rgb+=vec3(.18,.31,.42)*max(0.,shock)*.32;
     gl_FragColor=vec4(rgb,1.);
     #include <colorspace_fragment>
    }`});
  this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.material);this.quad.frustumCulled=false;this.scene.add(this.quad);
 }
 render(renderer,scene,camera,state){
  if(!state)return false;
  renderer.getDrawingBufferSize(this.size);
  this.target.setSize(Math.max(1,Math.floor(this.size.x*state.resolution)),Math.max(1,Math.floor(this.size.y*state.resolution)));
  const u=this.material.uniforms;
  for(const key of ['amount','impact','clock','horizon'])u[key].value=state[key];
  u.style.value=state.style??0;u.compression.value=state.compression??0;
  u.aspect.value=this.size.x/this.size.y;
  renderer.setRenderTarget(this.target);
  try{renderer.render(scene,camera);}
  finally{renderer.setRenderTarget(null);}
  renderer.render(this.scene,this.camera);
  return true;
 }
 dispose(){this.target.dispose();this.material.dispose();this.quad.geometry.dispose();}
}

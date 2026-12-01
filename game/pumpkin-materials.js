import * as T from './three.js';

const noise=`
 float hash(vec2 p){return fract(sin(dot(p,vec2(129.7,311.1)))*43758.5453);}
 float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
 }`;

function lobes(g,depth=.13){
 const p=g.attributes.position;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),angle=Math.atan2(z,x);
  const shape=1+Math.cos(angle*10)*depth*(1-y*y);
  p.setXYZ(i,x*shape,y,z*shape);
 }
 g.computeVertexNormals();
 return g;
}

function shape(vertices){
 const path=new T.Shape();
 vertices.forEach(([x,y],i)=>{if(i)path.lineTo(x,y);else path.moveTo(x,y);});
 path.closePath();
 return new T.ShapeGeometry(path);
}

export function pumpkinGeometry(){
 const body=lobes(new T.SphereGeometry(1,32,20));
 const plate=lobes(new T.SphereGeometry(1,11,12,-.23,.47,.67,1.82),.18);
 const shell=lobes(new T.SphereGeometry(1,36,15,0,Math.PI*2,.69,1.88));
 const shard=new T.CylinderGeometry(.085,.46,1,5);
 shard.translate(0,.5,0);
 return {body,plate,shell,shard,tube:new T.CylinderGeometry(.46,.58,1,7).translate(0,.5,0),
  pebble:new T.IcosahedronGeometry(1,0),moon:new T.CircleGeometry(1,64),
  wheel:new T.TorusGeometry(1,.155,8,20),block:new T.BoxGeometry(1,1,1),
  roof:new T.ConeGeometry(1,1,6),ground:new T.PlaneGeometry(1,1),
  eye:shape([[-1,-.46],[1,-.46],[.62,.70]]),
  nose:shape([[-1,-.56],[1,-.56],[0,.72]]),
  mouth:shape([[-1,.49],[-.63,.09],[-.37,.27],[-.29,-.03],[.02,-.22],[.13,.04],[.45,.23],[.52,-.07],[1,.44],[.77,-.27],[.47,-.52],[.27,-.43],[.14,-.75],[-.20,-.67],[-.34,-.43],[-.55,-.56],[-.81,-.22]]),
  bat:shape([[-1,.27],[-.44,.43],[-.17,.18],[-.14,.46],[0,.28],[.15,.46],[.19,.18],[.48,.45],[1,.27],[.73,-.07],[.52,-.02],[.47,-.28],[.23,-.20],[.12,-.32],[0,-.50],[-.15,-.30],[-.29,-.23],[-.47,-.31],[-.55,-.02],[-.72,-.09]]),
  leaf:shape([[-1,0],[-.39,.26],[.30,.38],[1,0],[.35,-.22],[-.52,-.24]]),
  ghost:lobes(new T.SphereGeometry(1,18,14,0,Math.PI*2,.10,2.23),.19)
 };
}

const standard=(color,emissive=0,roughness=.52,metalness=.08)=>new T.MeshStandardMaterial({color,emissive,
 emissiveIntensity:.36,roughness,metalness});
const glow=(color,opacity=1)=>new T.MeshBasicMaterial({color,transparent:opacity<1,opacity,
 side:T.DoubleSide,depthWrite:opacity===1,toneMapped:false});

function fresnel(color,alpha){
 return new T.ShaderMaterial({
  uniforms:{tint:{value:new T.Color(color)},time:{value:0},alpha:{value:alpha}},
  transparent:true,depthWrite:false,side:T.DoubleSide,
  vertexShader:`
   varying vec3 nrm,eye;varying vec2 tex;
   void main(){
    vec4 local=vec4(position,1.);
    vec3 direction=normal;
    #ifdef USE_INSTANCING
     local=instanceMatrix*local;
     mat3 im=mat3(instanceMatrix);
     direction=im*(direction/vec3(dot(im[0],im[0]),dot(im[1],im[1]),dot(im[2],im[2])));
    #endif
    vec4 view=modelViewMatrix*local;
    eye=-view.xyz;nrm=normalMatrix*direction;tex=uv;
    gl_Position=projectionMatrix*view;
   }`,
  fragmentShader:`
   varying vec3 nrm,eye;varying vec2 tex;
   uniform vec3 tint;uniform float time,alpha;
   ${noise}
   void main(){
    float edge=pow(1.-abs(dot(normalize(nrm),normalize(eye))),1.9);
    float grain=noise(tex*vec2(28.,13.));
    float rib=pow(.5+.5*sin(tex.x*157.+grain*.61),7.);
    float stream=pow(.5+.5*sin(tex.y*22.+tex.x*19.-time*8.+grain*4.),5.);
    gl_FragColor=vec4(tint*(.46+edge*.56+stream*.48+rib*.76),alpha*(.14+edge*.54+rib*.28+stream*.23));
    #include <colorspace_fragment>
   }`
 });
}

export function pumpkinMaterials(){
 return {
  pumpkin:standard(0xe36c18,0x9f3010,.48),emberRind:standard(0xa33c25,0xa02e1f,.52),
  dark:standard(0x23132b,0x100b26,.44,.25),vine:standard(0x49334f,0x422253,.63),
  brass:standard(0x9f6328,0xac4519,.35,.60),wax:standard(0xf8c572,0xb56022,.58),
  pumpkinSkin:standard(0xe88526,0xae3908,.49),fresco:standard(0x4e2570,0x2c1459),
  bright:glow(0xffae37),flame:glow(0x90f3b5),platinum:glow(0xfff6c3),violet:glow(0xd28bf3,.73),
  spark:glow(0xffcc69),shadow:glow(0x291430),leaf:glow(0xeec463),ghostGlow:glow(0x69e9b4,.47),
  moon:glow(0xfd7839),crescent:glow(0xffa447,.36),smoke:glow(0x9271bc,.36),
  goldenArmor:fresnel(0xffaf38,.65),spectralArmor:fresnel(0xd79bf7,.52),
  soul:fresnel(0x8affc6,.75)
 };
}

export function pumpkinGround(color){
 return new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,
  uniforms:{time:{value:0},rings:{value:0},power:{value:0},tint:{value:new T.Color(color)}},
  vertexShader:`varying vec2 tex;void main(){tex=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`
   uniform float time,rings,power;uniform vec3 tint;varying vec2 tex;
   ${noise}
   void main(){
    vec2 p=tex*2.-1.;
    float n=noise(p*9.+vec2(time*.23,-time*.16))*.67+noise(p*24.)*.33;
    float radius=length(p*(.88+n*.23));
    float mask=(1.-smoothstep(.54,.99,radius))*(1.-smoothstep(.77,1.,max(abs(p.x),abs(p.y))));
    float band=pow(.5+.5*sin(radius*21.+n*3.-rings*8.),10.);
    float web=pow(1.-abs(sin(p.x*12.+p.y*7.+n*7.+sin(radius*10.))),12.);
    float eye=pow(.5+.5*sin(atan(p.y,p.x)*11.+n*3.),8.);
    float fire=band*(.26+eye*.4)+web*.33;
    gl_FragColor=vec4(tint*(.25+fire*.84),power*mask*(.21+n*.31+fire*.38));
    #include <colorspace_fragment>
   }`
 });
}

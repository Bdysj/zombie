import * as T from './three.js';

export const SCARLET=0xff2850,PINK=0xff698f,STEEL=0xffeef4,PURPLE=0x934076,SHADOW=0x200d21;
export const WOODLAND_QUALITY={
  full:{density:1,trails:3,mirrors:32,ghosts:32,warp:1},
  light:{density:.63,trails:2,mirrors:32,ghosts:32,warp:.60},
  still:{density:.30,trails:1,mirrors:32,ghosts:24,warp:.26}
};
export const woodlandQuality=world=>WOODLAND_QUALITY[world.reduced?'still':world.quality]??WOODLAND_QUALITY.full;

const noise=`
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
  float billow(vec2 p){return noise(p)*.59+noise(p*2.1)*.29+noise(p*4.03)*.12;}
`;

export function crescentGeometry(){
  const shape=new T.Shape();
  shape.moveTo(-1,-.12);
  shape.bezierCurveTo(-.66,.43,.36,.63,1,.04);
  shape.bezierCurveTo(.60,.23,-.17,.35,-1,-.12);
  return new T.ShapeGeometry(shape,24);
}

export function scarletBlade(){
  return new T.ShaderMaterial({uniforms:{clock:{value:0}},
    vertexShader:`varying vec2 blade;varying vec3 tint;
      void main(){blade=position.xy;tint=instanceColor;
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 blade;varying vec3 tint;uniform float clock;
      void main(){
        float along=clamp(1.-abs(blade.x),0.,1.);
        float edge=pow(.5+.5*sin(blade.y*9.5-blade.x*2.8+clock*5.),5.);
        float tip=pow(along,.57);
        vec3 color=tint*(.92+edge*.85)+vec3(1.,.66,.79)*edge*.62;
        gl_FragColor=vec4(color,tip*(.74+edge*.24));
      }`,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,blending:T.AdditiveBlending});
}

export function mirrorSkin(){
  return new T.ShaderMaterial({uniforms:{clock:{value:0},power:{value:0},glass:{value:1}},
    vertexShader:`varying vec2 tex;varying vec3 normalV,viewV;
      void main(){tex=uv;vec4 p=modelViewMatrix*vec4(position,1.);viewV=-p.xyz;
      normalV=normalMatrix*normal;gl_Position=projectionMatrix*p;}`,
    fragmentShader:`uniform float clock,power,glass;varying vec2 tex;varying vec3 normalV,viewV;${noise}
      void main(){
        vec2 p=tex*2.-1.;float r=length(p);
        float n=billow(p*4.+vec2(clock*.24,-clock*.42));
        float contour=r+(n-.5)*.18+sin(atan(p.y,p.x)*5.+clock)*.05;
        float rim=pow(1.-abs(dot(normalize(normalV),normalize(viewV))),2.);
        float lip=exp(-abs(contour-.72)*25.);
        float slash=exp(-abs(p.y-p.x*.46+(n-.5)*.12)*65.);
        float cut=pow(.5+.5*sin(n*12.+p.y*20.+clock*3.5),7.);
        float fade=1.-smoothstep(.69,.995,contour);
        vec3 ink=mix(vec3(.04,.013,.055),vec3(.42,.036,.12),n);
        vec3 light=mix(vec3(.84,.06,.22),vec3(.95,.70,.83),rim*.30+glass*.29+cut*.22);
        vec3 color=mix(ink,light,min(1.,lip*.86+slash*.52+cut*.17+rim*.18));
        float a=fade*(.36+lip*.45+slash*.19+glass*n*.14)*power;
        gl_FragColor=vec4(color,a);
      }`,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false});
}

export function bloodMoon(){
  return new T.ShaderMaterial({uniforms:{clock:{value:0},power:{value:0},edge:{value:0}},
    vertexShader:`varying vec3 point;varying vec3 surface,viewV;
      void main(){point=position;surface=normalize(normalMatrix*normal);
      vec4 p=modelViewMatrix*vec4(position,1.);viewV=-p.xyz;gl_Position=projectionMatrix*p;}`,
    fragmentShader:`varying vec3 point,surface,viewV;uniform float clock,power,edge;${noise}
      void main(){
        float grain=billow(point.xy*9.+point.z*3.+vec2(clock*.04,0.));
        float rim=pow(1.-abs(dot(normalize(surface),normalize(viewV))),2.1);
        float seam=exp(-abs(point.y)*55.)*edge;
        vec3 color=mix(vec3(.19,.012,.065),vec3(.98,.12,.27),grain*.85+rim*.32);
        color=mix(color,vec3(1.48,.77,.86),seam*.91);
        gl_FragColor=vec4(color,power*(.92+.08*rim));
      }`,transparent:true,depthWrite:false,toneMapped:false});
}

export function trailSkin(){
  return new T.ShaderMaterial({vertexShader:`attribute vec3 color;attribute float fade,side;
    varying vec3 tint;varying float alpha,vSide;
    void main(){tint=color;alpha=fade;vSide=side;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 tint;varying float alpha,vSide;
    void main(){float thin=max(0.,1.-abs(vSide));gl_FragColor=vec4(tint*(1.+thin*.58),alpha*thin*thin);}`,
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false});
}

export function assassinDust(size){
  const geometry=new T.BufferGeometry();
  for(const key of ['position','color'])geometry.setAttribute(key,new T.BufferAttribute(new Float32Array(size*3),3).setUsage(T.DynamicDrawUsage));
  for(const key of ['diameter','opacity'])geometry.setAttribute(key,new T.BufferAttribute(new Float32Array(size),1).setUsage(T.DynamicDrawUsage));
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`attribute vec3 color;attribute float diameter,opacity;varying vec3 tint;varying float alpha;
      void main(){tint=color;alpha=opacity;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      gl_PointSize=clamp(diameter,1.,48.);}`,
    fragmentShader:`varying vec3 tint;varying float alpha;${noise}
      void main(){vec2 p=gl_PointCoord*2.-1.;float n=noise(p*7.);
        float fade=1.-smoothstep(.04,.98,length(p)+(n-.5)*.26);
        gl_FragColor=vec4(tint,fade*alpha);}`});
  const points=new T.Points(geometry,material);
  points.frustumCulled=false;geometry.setDrawRange(0,0);return points;
}

export class WoodlandNightScreen{
  constructor(){
    this.buffer=new T.WebGLRenderTarget(1,1);
    this.scene=new T.Scene();this.camera=new T.Camera();this.size=new T.Vector2();
    const material=new T.ShaderMaterial({uniforms:{image:{value:this.buffer.texture},
      shade:{value:0},tear:{value:0},warp:{value:0},clock:{value:0},aspect:{value:1}},
      depthWrite:false,depthTest:false,toneMapped:false,
      vertexShader:'varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`varying vec2 tex;uniform sampler2D image;uniform float shade,tear,warp,clock,aspect;${noise}
        void main(){
          vec2 p=(tex-.5)*vec2(aspect,1.);
          float hue=billow(p*3.+clock*.08);
          float curtain=1.-smoothstep(.32,1.04,length(p));
          float q=p.y+p.x*.46+sin(p.x*10.)*.023;
          float branch=p.y-p.x*.70+sin(p.y*7.)*.043;
          float seam=fract(q*7.1),split=fract(branch*5.3);
          float jump=(smoothstep(.02,.12,seam)-.5)*(smoothstep(.08,.22,split)-.42);
          float mask=.42+.58*curtain;
          vec2 drift=vec2(jump*tear*.058,cos(q*18.)*tear*.021)*warp*mask;
          vec3 color=texture2D(image,clamp(tex+drift,0.,1.)).rgb;
          color=mix(color,color*vec3(.65,.30,.42)+vec3(.052+hue*.034,.012,.035),shade*mask);
          float cut=exp(-min(seam,1.-seam)*43.)+exp(-min(split,1.-split)*62.)*.58;
          color+=vec3(.54,.12,.29)*cut*tear*mask*.25;
          gl_FragColor=vec4(color,1.);
        }`});
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),material);
    this.quad.frustumCulled=false;this.scene.add(this.quad);
  }
  render(renderer,scene,camera,state){
    if(!state||state.shade<.005&&state.tear<.005)return false;
    renderer.getDrawingBufferSize(this.size);
    const {x,y}=this.size;
    if(this.buffer.width!==x||this.buffer.height!==y)this.buffer.setSize(x,y);
    const u=this.quad.material.uniforms;
    for(const key of ['shade','tear','warp','clock'])u[key].value=state[key];
    u.aspect.value=x/Math.max(1,y);
    renderer.setRenderTarget(this.buffer);
    try{renderer.render(scene,camera);}finally{renderer.setRenderTarget(null);}
    renderer.render(this.scene,this.camera);
    return true;
  }
  dispose(){this.buffer.dispose();this.quad.geometry.dispose();this.quad.material.dispose();}
}

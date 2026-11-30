import * as T from './three.js';

export const DOOM_COLORS={coal:0x170b1c,violet:0x382033,ember:0x86182d,fire:0xff5327,plasma:0xffad55,white:0xffebbf,dust:0x8e6d60};
export const DOOM_QUALITY={
  full:{particles:1,volume:20,detail:2,warp:1},
  light:{particles:.55,volume:13,detail:1,warp:.66},
  still:{particles:.27,volume:8,detail:0,warp:0}
};
export const doomQuality=world=>DOOM_QUALITY[world.reduced?'still':world.quality]??DOOM_QUALITY.full;

const vertex="varying vec2 tex;void main(){tex=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}";
const noise=`
  float hash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
  float noise(vec3 p){
    vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    vec2 a=mix(vec2(hash(i),hash(i+vec3(0,0,1))),vec2(hash(i+vec3(1,0,0)),hash(i+vec3(1,0,1))),f.x);
    vec2 b=mix(vec2(hash(i+vec3(0,1,0)),hash(i+vec3(0,1,1))),vec2(hash(i+vec3(1,1,0)),hash(i+vec3(1,1,1))),f.x);
    vec2 c=mix(a,b,f.y);return mix(c.x,c.y,f.z);
  }
  float turbulence(vec3 p){return noise(p)*.60+noise(p*2.16)*.29+noise(p*4.17)*.11;}
`;
const uniforms=(more={})=>({age:{value:0},strength:{value:0},...more});

export function doomGround(geometry,style){
  const material=new T.ShaderMaterial({uniforms:uniforms({front:{value:.3},heat:{value:1}}),vertexShader:vertex,
    fragmentShader:`varying vec2 tex;uniform float strength,age,front,heat; ${noise}
      void main(){
        vec2 p=2.*tex-1.;float r=length(p),theta=atan(p.y,p.x);
        float f=turbulence(vec3(p*7.,.21));
        float edge=1.-smoothstep(.55,.97,r+(f-.50)*.22);
        vec3 black=vec3(.037,.015,.042),lave=vec3(1.4,.18,.045);
        float a=0.;vec3 color=black;
        ${{
          scorch:`float scorch=pow(max(0.,1.-r+f*.12),1.2)*(.58+.42*f);
            float rim=exp(-abs(r-.56-(f-.5)*.25)*22.);
            float spots=pow(noise(vec3(p*29.,age*.21)),6.);
            color=mix(black,lave*.42,rim*spots*heat);
            a=edge*(scorch+rim*.25); `,
          cracks:`float d=abs(sin(theta*8.+r*5.+f*3.1));
            float fork=abs(sin(theta*17.-r*4.+f*2.5));
            float lines=exp(-d*27.)+exp(-fork*33.)*.36*smoothstep(.47,.75,f);
            float spread=1.-smoothstep(front-.13,front+.06,r);
            color=mix(vec3(.58,.04,.07),lave*1.38,lines*(.40+.32*sin(r*9.-age*3.)));
            a=lines*edge*spread*smoothstep(.02,.14,r)*(.45+.55*f);`,
          wave:`float k=r-front+(f-.5)*.085;
            float wall=exp(-abs(k)*39.);float wake=exp(-abs(k+.15)*9.);
            color=mix(vec3(.17,.064,.071),lave*1.23,wall*.64+heat*.11);
            a=edge*(wall*.80+wake*.43)*(f*.42+.58);`,
          haze:`float flow=turbulence(vec3(p*4.+vec2(age*.32,-age*.15),age*.12));
            color=mix(vec3(.029,.017,.043),vec3(.22,.14,.13),flow*.74+heat*.11);
            a=pow(edge,1.22)*smoothstep(.22,.74,flow);`
        }[style]}
        gl_FragColor=vec4(color,clamp(a*strength,0.,1.));
      }`,side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false});
  const mesh=new T.Mesh(geometry,material);
  mesh.rotation.x=-Math.PI/2;mesh.renderOrder=style==='scorch'?2:style==='haze'?3:4;
  return mesh;
}

export function doomCloud(geometry){
  const material=new T.ShaderMaterial({uniforms:uniforms({ray:{value:new T.Vector3()},steps:{value:20},
    heat:{value:1},shape:{value:0},seed:{value:0}}),
    vertexShader:`varying vec3 local;void main(){local=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 local;uniform vec3 ray;uniform float strength,age,heat,shape,seed;uniform int steps;
      ${noise}
      vec2 intersectBox(vec3 o,vec3 r){
        vec3 inv=1./mix(-max(abs(r),vec3(.00001)),max(abs(r),vec3(.00001)),step(0.,r));
        vec3 a=(vec3(-1.,0.,-1.)-o)*inv,b=(vec3(1.,1.,1.)-o)*inv;
        vec3 m=min(a,b),n=max(a,b);
        return vec2(max(max(m.x,m.y),m.z),min(min(n.x,n.y),n.z));
      }
      void main(){
        vec3 eye=local-ray*4.;
        vec2 span=intersectBox(eye,ray);
        float first=max(0.,span.x),lengthRay=span.y-first;
        if(lengthRay<=0.)discard;
        float stride=lengthRay/float(steps);
        vec4 volume=vec4(0.);
        for(int i=0;i<24;i++){
          if(i>=steps||volume.a>.96)break;
          vec3 p=eye+ray*(first+(float(i)+.5)*stride);
          float y=p.y;
          float spin=age*.85+y*5.+seed;
          vec2 tilted=p.xz-vec2(sin(y*6.+seed),cos(y*5.+seed))*.095;
          float r=length(tilted);
          vec3 q=vec3(cos(spin)*p.x-sin(spin)*p.z,y*1.38-age*.46,sin(spin)*p.x+cos(spin)*p.z);
          float n=turbulence(q*6.+seed*.37);
          float cap=1.-length(vec2(r/.91,(y-.72+.17*r*r)/.235));
          float curl=1.-length(vec2((r-.58)/.26,(y-.69+.06*sin(r*11.-age*3.))/.19));
          float stem=.38-y*.18-r+.076*sin(y*19.-age*3.2+seed);
          float capShape=max(cap*.68,curl*.72);
          float silhouette=max(stem*2.8,capShape);
          float base=1.-length(vec2((r-.37)/.62,(y-.22)/.27));
          silhouette=mix(max(silhouette,base*.43),max(stem*2.9,base*.57),shape);
          float fade=smoothstep(.01,.07,y)*(1.-smoothstep(.89,.995,y))*(1.-smoothstep(.82,1.,r));
          float d=smoothstep(-.24,.28,silhouette+(n-.48)*.61)*fade;
          float thermal=pow(max(0.,1.-y*.78-r*.45),2.1)*heat*(.44+n*.79);
          vec3 coal=mix(vec3(.073,.032,.085),vec3(.29,.14,.17),n*.69+clamp(y,0.,1.)*.21);
          coal+=vec3(.045,.022,.034)*smoothstep(.35,.70,n)*smoothstep(.35,.87,y);
          vec3 fire=mix(vec3(.91,.083,.063),vec3(1.60,.52,.19),smoothstep(.28,.75,n));
          vec3 ink=mix(coal,fire,clamp(thermal,0.,.88));
          float a=1.-exp(-d*stride*4.2*strength);
          volume.rgb+=(1.-volume.a)*ink*a;
          volume.a+=(1.-volume.a)*a;
        }
        if(volume.a<.009)discard;
        gl_FragColor=vec4(volume.rgb/max(.001,volume.a),volume.a);
      }`,
    side:T.FrontSide,transparent:true,depthWrite:false,toneMapped:false});
  const mesh=new T.Mesh(geometry,material);
  mesh.renderOrder=7;mesh.frustumCulled=false;
  return mesh;
}

export function doomShell(world,geometry){
  const material=new T.ShaderMaterial({uniforms:uniforms({heat:{value:1},rings:{value:0},fissures:{value:0}}),
    vertexShader:`varying vec3 pt;varying vec3 norm;varying vec3 view;
      void main(){pt=position;vec4 p=modelViewMatrix*vec4(position,1.);norm=normalize(normalMatrix*normal);view=-p.xyz;gl_Position=projectionMatrix*p;}`,
    fragmentShader:`varying vec3 pt,norm,view;uniform float age,strength,heat,rings,fissures;${noise}
      void main(){
        float n=turbulence(pt*7.+vec3(age*.5,-age,0));
        float rim=pow(1.-abs(dot(normalize(norm),normalize(view))),2.1);
        float ripple=pow(.5+.5*sin(pt.y*20.+n*9.-age*10.),4.);
        float belt=exp(-abs(pt.y-.37-(n-.5)*.24)*14.);
        float a=mix(.14+n*.12+rim*.69+ripple*.15,belt*(n*.50+.52)+rim*.22,rings);
        vec3 core=mix(vec3(.46,.025,.061),vec3(1.64,.65,.32),heat);
        vec3 color=mix(core,vec3(1.8,1.52,1.),rim*heat*.64+ripple*heat*.12);
        if(fissures>0.){
          float fault=abs(sin(pt.x*8.+pt.y*9.-pt.z*5.+n*8.));
          float seam=exp(-fault*20.)*smoothstep(.28,.62,n)*fissures;
          a=a*.53+seam*.77;color=mix(color,vec3(1.83,1.48,.94),seam);
        }
        gl_FragColor=vec4(color,clamp(a*strength,0.,.91));
      }`,transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide,blending:T.AdditiveBlending});
  const mesh=new T.Mesh(geometry,material);
  mesh.renderOrder=5;world.bloom.mark(mesh);return mesh;
}

export function doomLava(world,geometry){
  const material=new T.ShaderMaterial({uniforms:uniforms({flow:{value:1}}),
    vertexShader:`varying vec2 tex;uniform float age,flow;
      void main(){tex=uv;vec3 p=position;
        float travel=mix(1.-uv.y,uv.y,step(0.,flow));
        p.x+=sin(uv.y*5.+age*3.)*travel*.23;p.z+=sin(uv.y*6.-age*4.)*travel*.20;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:`varying vec2 tex;uniform float age,strength,flow;${noise}
      void main(){
        float theta=tex.x*6.2831853;
        vec3 uvw=vec3(cos(theta)*4.,tex.y*7.-age*flow*5.,sin(theta)*4.);
        float n=turbulence(uvw);
        float end=smoothstep(0.,.13,tex.y)*(1.-smoothstep(.72,1.,tex.y));
        float strand=pow(.5+.5*sin(theta*6.+n*4.+tex.y*7.),2.6);
        float flame=smoothstep(.24,.66,n)*(.47+strand*.53);
        vec3 color=mix(vec3(.67,.068,.026),vec3(1.66,.67,.24),flame);
        gl_FragColor=vec4(color,end*flame*strength);
      }`,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,blending:T.AdditiveBlending});
  const mesh=new T.Mesh(geometry,material);
  mesh.renderOrder=6;world.bloom.mark(mesh);return mesh;
}

export function doomRock(hot){
  return new T.ShaderMaterial({uniforms:{age:{value:0},heat:{value:hot?1:.55}},
    vertexShader:`varying vec3 stone,norm,pos;varying float salt;
      void main(){stone=position;
        vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
        mat3 inst=mat3(instanceMatrix);norm=normalize(normalMatrix*inst*normal);pos=-p.xyz;
        salt=dot(instanceMatrix[3].xyz,vec3(.71,.37,.57));
        gl_Position=projectionMatrix*p;}`,
    fragmentShader:`varying vec3 stone,norm,pos;varying float salt;uniform float age,heat;${noise}
      void main(){
        vec3 p=stone*5.+salt*.28;float n=turbulence(p);
        float k=abs(sin(p.x*3.4+p.y*6.2+p.z*3.8+n*8.));
        float fracture=exp(-k*19.)*pow(smoothstep(.29,.67,n),.73);
        float lambert=.37+.63*max(0.,dot(normalize(norm),normalize(vec3(-.5,.6,.8))));
        vec3 base=mix(vec3(.075,.041,.067),vec3(.29,.15,.17),n)*lambert;
        vec3 hot=mix(vec3(1.4,.10,.048),vec3(1.6,.74,.24),fracture);
        gl_FragColor=vec4(base+hot*fracture*heat*(.71+.29*sin(age*5.+salt)),1.);
      }`,toneMapped:false});
}

export function doomSparks(count){
  const geometry=new T.BufferGeometry();
  for(const key of ['position','color'])geometry.setAttribute(key,new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage));
  for(const key of ['size','shape','fade'])geometry.setAttribute(key,new T.BufferAttribute(new Float32Array(count),1).setUsage(T.DynamicDrawUsage));
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`attribute vec3 color;attribute float size,shape,fade;varying vec3 tint;varying float form,alpha;
      void main(){tint=color;form=shape;alpha=fade;
        vec4 eye=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp(size,1.,45.);
      }`,
    fragmentShader:`varying vec3 tint;varying float form,alpha;${noise}
      void main(){vec2 p=2.*gl_PointCoord-1.;p.x*=1.+form*.67;
        float n=noise(vec3(p*4.,form*3.));float r=length(p);
        float a=(1.-smoothstep(.07,.98,r+(n-.5)*.28))*alpha;
        vec3 color=tint*(.86+(1.-r)*form*.88);
        if(a<.011)discard;gl_FragColor=vec4(color,a);
      }`});
  const points=new T.Points(geometry,material);points.renderOrder=8;points.frustumCulled=false;return points;
}

export class DoomHeatLens{
  constructor(){
    this.scene=new T.Scene();this.camera=new T.Camera();
    this.buffer=new T.WebGLRenderTarget(1,1);this.resolution=new T.Vector2();
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({toneMapped:false,depthTest:false,depthWrite:false,
      uniforms:{source:{value:this.buffer.texture},origin:{value:new T.Vector2()},darken:{value:0},
        warp:{value:0},pulse:{value:0},clock:{value:0},aspect:{value:1}},
      vertexShader:'varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`varying vec2 tex;uniform sampler2D source;uniform vec2 origin;uniform float darken,warp,pulse,clock,aspect;
        void main(){
          vec2 d=(tex-origin)*vec2(aspect,1.);
          float r=length(d),fall=1.-smoothstep(.06,1.22,r);
          vec2 normal=d/(.08+r);
          float ripple=sin(65.*r-clock*19.)*.32+sin(d.y*27.+d.x*8.+clock*7.)*.18;
          float front=exp(-abs(r-pulse)*9.);
          vec2 bend=normal*(ripple*fall+front*.53)*warp*.026;
          vec3 color=texture2D(source,clamp(tex+bend,0.,1.)).rgb;
          color=mix(color,color*vec3(.59,.41,.45)+vec3(.031,.009,.015),darken*(.73+.22*r));
          gl_FragColor=vec4(color,1.);
        }`}));
    this.quad.frustumCulled=false;this.scene.add(this.quad);
  }
  render(renderer,scene,camera,data){
    if(!data||Math.max(data.warp,data.darken)<.006)return false;
    renderer.getDrawingBufferSize(this.resolution);
    const {x,y}=this.resolution;
    if(this.buffer.width!==x||this.buffer.height!==y)this.buffer.setSize(x,y);
    const u=this.quad.material.uniforms;
    u.origin.value.set(data.x,data.y);u.aspect.value=x/Math.max(1,y);
    for(const key of ['darken','warp','pulse','clock'])u[key].value=data[key];
    renderer.setRenderTarget(this.buffer);
    try{renderer.render(scene,camera);}finally{renderer.setRenderTarget(null);}
    renderer.render(this.scene,this.camera);
    return true;
  }
  dispose(){this.buffer.dispose();this.quad.geometry.dispose();this.quad.material.dispose();}
}

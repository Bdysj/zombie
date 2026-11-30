import * as T from './three.js';
import {seededRandom} from './config.js';
import {TAU,clamp} from './melee-visuals.js';

export const BIO_GREEN=0xabff48,BIO_GOLD=0xdcff9b,BIO_PURPLE=0x9f53d6,BIO_DARK=0x28123d;
const noise=`
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
 float fog(vec2 p){return noise(p)*.59+noise(p*2.05)*.27+noise(p*4.13)*.14;}
`;

export function bioSurface(world,kind,color){
  const shader={
    fog:`float k=fog(p*4.+vec2(clock*.63,-clock*.30));
      a=edge*pow(smoothstep(.09,.86,k),1.18)*(.51+.46*noise(p*12.-clock*.48));
      c=mix(color*.28,color*1.18,k);`,
    pool:`float f=exp(-abs(r-(.47+.08*sin(t*4.8+n*2.)))*14.);
      float seams=pow(.5+.5*sin(dot(p,vec2(9.,3.))+n*18.-clock*2.6),14.);
      a=edge*(.26+.48*n+f*.52+seams*.42);
      c=mix(vec3(.048,.10,.021),color*(.28+f*.62+seams*.46),.47+n*.31);`,
    wave:`float ridge=exp(-abs(r-(.13+.72*t)+n*.068)*37.);
      float wake=exp(-abs(r-(.055+.68*t)+n*.104)*10.)*.31;
      a=edge*(ridge+wake);c=color*(.47+ridge*.82+n*.37);`,
    jet:`float height=smoothstep(-.96,-.49,p.y)*(1.-smoothstep(.43,.98,p.y));
      float tilt=sin(p.y*5.+clock*2.5)*.18+noise(vec2(p.y*5.,clock*1.6))*.23-.11;
      float stem=exp(-abs(p.x-tilt)*(5.4-2.1*p.y));
      float strings=pow(.5+.5*sin(p.x*23.+clock*4.+p.y*5.+n*6.),3.)*stem;
      a=height*edge*(strings*.75+stem*.33)*(.6+.4*n);
      c=mix(color*.36,color*1.23,clamp(strings+n*.4,0.,1.));`,
    petal:`float theta=atan(p.y,p.x);
      float petal=.42+.33*pow(abs(sin(theta*4.+n*.47)),.7);
      float front=petal*(.25+.91*t);
      float crown=exp(-abs(r-front+n*.11)*23.);
      float fluid=exp(-abs(r-front+.11)*6.)*.39;
      float veins=pow(.5+.5*cos(theta*16.+n*4.-r*6.),19.)*smoothstep(.04,.41,r);
      a=edge*(crown+fluid+veins*.47)*smoothstep(.02,.14,r);
      c=mix(vec3(.22,.036,.33),color,clamp(crown*.6+n*.62,0.,1.));`
  }[kind];
  const material=new T.ShaderMaterial({
    uniforms:{color:{value:new T.Color(color)},clock:{value:0},t:{value:0},alpha:{value:0}},
    vertexShader:'varying vec2 uv0;void main(){uv0=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 uv0;uniform vec3 color;uniform float clock,t,alpha;${noise}
      void main(){
        vec2 p=uv0*2.-1.;float r=length(p);
        float n=fog(p*3.7+vec2(clock*.20,-clock*.13));
        float edge=1.-smoothstep(.48,.985,r+n*.11);
        vec3 c=color;float a=0.;
        ${shader}
        gl_FragColor=vec4(c,clamp(a*alpha,0.,1.));
      }`,transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide,
    blending:['fog','pool'].includes(kind)?T.NormalBlending:T.AdditiveBlending
  });
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),material);
  mesh.renderOrder=kind==='pool'?2:kind==='fog'?3:8;
  if(!['fog','pool'].includes(kind))world.bloom.mark(mesh);
  return mesh;
}

export function bioSkin(color,purple=BIO_PURPLE,bubble=false){
  return new T.ShaderMaterial({uniforms:{green:{value:new T.Color(color)},purple:{value:new T.Color(purple)},
    clock:{value:0},concentration:{value:1},opacity:{value:1},bubble:{value:bubble?1:0}},
    vertexShader:`varying vec3 surface,normalV,eye;varying vec2 skinUv;
      void main(){
        surface=position;skinUv=uv;
        mat4 m=modelViewMatrix;
        #ifdef USE_INSTANCING
          m=m*instanceMatrix;
        #endif
        vec4 p=m*vec4(position,1.);
        normalV=mat3(m)*normal;eye=-p.xyz;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`varying vec3 surface,normalV,eye;varying vec2 skinUv;
      uniform vec3 green,purple;uniform float clock,concentration,opacity,bubble;${noise}
      void main(){
        vec3 N=normalize(normalV),V=normalize(eye);
        float rim=pow(1.-abs(dot(N,V)),2.15);
        float n=fog(skinUv*vec2(12.,7.)+vec2(clock*.57,-clock*.21));
        float route=pow(max(0.,1.-abs(sin(skinUv.x*34.+skinUv.y*16.+n*8.-clock*.8))),18.);
        float droplets=pow(noise(skinUv*24.+vec2(clock*.21,0.)),6.)*.89;
        float meniscus=smoothstep(.27,.37,surface.y+sin(skinUv.x*12.+clock*3.)*.077+n*.13);
        float sheen=pow(max(0.,dot(N,normalize(vec3(-.47,.72,.8)))),11.);
        vec3 body=mix(purple*.42,green*.68,n*.72+meniscus*.28);
        vec3 light=body*(.52+.48*max(dot(N,normalize(vec3(-.4,.6,.6))),0.))+
          (route*.58+droplets*.64+rim*.54+sheen*.61)*green*concentration;
        float alpha=mix(.96,.15+.38*rim+.23*meniscus+route*.17,bubble)*opacity;
        gl_FragColor=vec4(light,alpha);
      }`,side:T.DoubleSide,transparent:bubble,depthWrite:!bubble,toneMapped:false});
}

const KINDS=['spore','bubble','drop','crystal','smoke','fiber','arc','fragment','dust'];
const settings={
  spore:[BIO_GREEN,.045,1.01,.88],bubble:[0xb9ff99,.095,.41,1.52],drop:[0x65f334,.064,5.0,.73],
  crystal:[0xad58e7,.103,3.4,1.03],smoke:[BIO_DARK,.42,-.07,1.03],fiber:[0xd0ff75,.071,1.5,.91],
  arc:[0xbb62ff,.046,1.2,.46],fragment:[0x6640a1,.096,4.0,.84],dust:[0x839960,.050,.13,1.19]
};

function makeMesh(geom,mat,capacity,scene){
  const mesh=new T.InstancedMesh(geom,mat,capacity);
  mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(mesh);
  return mesh;
}
const basic=color=>new T.MeshBasicMaterial({color,toneMapped:false});
export class BioParticles{
  constructor(world,capacity=1250){
    this.world=world;this.items=[];this.free=[];this.max=capacity;this.random=seededRandom(8433);this.dummy=new T.Object3D();
    this.geometry={sphere:new T.SphereGeometry(1,9,6),rock:new T.OctahedronGeometry(1),
      strip:new T.ConeGeometry(1,2,5)};
    this.meshes={};
    for(const type of ['drop','crystal','fiber','arc','fragment','bubble']){
      const geom=type==='drop'||type==='bubble'?this.geometry.sphere:type==='fiber'||type==='arc'?this.geometry.strip:this.geometry.rock;
      const mat=type==='bubble'?bioSkin(settings[type][0],BIO_PURPLE,true):basic(settings[type][0]);
      const mesh=makeMesh(geom,mat,capacity,world.scene);
      if(type==='fiber'||type==='arc')world.bloom.mark(mesh);
      this.meshes[type]=mesh;
    }
    this.points={};
    for(const type of ['spore','smoke','dust']){
      const geometry=new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage));
      const material=new T.PointsMaterial({size:type==='smoke'?1.28:type==='dust'?.12:.084,color:settings[type][0],map:world.glow,
        transparent:true,depthWrite:false,toneMapped:false,opacity:type==='smoke'?.31:.77,alphaTest:.005,
        blending:type==='spore'?T.AdditiveBlending:T.NormalBlending});
      const points=new T.Points(geometry,material);
      points.frustumCulled=false;geometry.setDrawRange(0,0);
      if(type==='spore')world.bloom.mark(points);
      world.scene.add(points);
      this.points[type]=points;
    }
  }
  burst(position,time,count,factor,{speed=2,spread=.48,kind=KINDS,pull,down=false,tail=false}={}){
    const random=this.random,num=Math.ceil(count*factor);
    for(let i=0;i<num&&this.items.length<this.max;i++){
      const type=kind[i%kind.length],spec=settings[type],angle=TAU*random(),lift=random(),r=spread*random();
      const p=this.free.pop()??{pos:new T.Vector3(),vel:new T.Vector3()};
      p.pos.copy(position);p.pos.x+=Math.cos(angle)*r;p.pos.z+=Math.sin(angle)*r;
      p.pos.y+=lift*spread*.55;
      p.vel.set(Math.cos(angle)*speed*(.19+random()*.71),speed*(down?-1.4-lift:.25+lift*1.26),
        Math.sin(angle)*speed*(.19+random()*.68));
      Object.assign(p,{type,time,lifetime:spec[3]*(.65+random()*.64),size:spec[1]*(.62+random()*.87),
        gravity:spec[2],phase:angle,pull,tail});
      this.items.push(p);
    }
  }
  update(time){
    const used={spore:0,bubble:0,drop:0,crystal:0,smoke:0,fiber:0,arc:0,fragment:0,dust:0};
    let active=0;const d=this.dummy;
    for(const p of this.items){
      const t=time-p.time,f=t/p.lifetime;
      if(f>=1){this.free.push(p);continue;}
      this.items[active++]=p;
      if(t<0)continue;
      d.position.copy(p.pos).addScaledVector(p.vel,t);
      d.position.y=Math.max(.15,d.position.y-p.gravity*t*t*.58);
      if(p.pull&&time>p.pull.from){
        const pull=clamp((time-p.pull.from)/p.pull.life,0,1);
        d.position.lerp(p.pull.to,pull*pull);
        d.position.x+=Math.sin(p.phase+TAU*pull*2)*pull*(1-pull)*1.4;
        d.position.z+=Math.cos(p.phase+TAU*pull*2)*pull*(1-pull)*1.1;
      }
      const i=used[p.type]++;
      if(this.points[p.type]){
        this.points[p.type].geometry.attributes.position.setXYZ(i,d.position.x,d.position.y,d.position.z);
        continue;
      }
      const s=p.size*(1-f**2),stretch=p.type==='drop'?1.8+Math.abs(p.vel.y-2*p.gravity*t)*.19:p.tail?2.0:1;
      d.scale.set(s,s*stretch,s);
      d.rotation.set(t*6+p.phase,t*8,p.phase+t*4);
      d.updateMatrix();this.meshes[p.type].setMatrixAt(i,d.matrix);
    }
    this.items.length=active;
    for(const [type,mesh] of Object.entries(this.meshes)){
      mesh.count=used[type];mesh.instanceMatrix.needsUpdate=true;
      if(type==='bubble')mesh.material.uniforms.clock.value=time;
    }
    for(const [type,points] of Object.entries(this.points)){
      points.geometry.setDrawRange(0,used[type]);points.geometry.attributes.position.needsUpdate=true;
    }
  }
  clear(){this.free.push(...this.items);this.items.length=0;this.update(0);}
  dispose(){
    this.clear();
    for(const item of [...Object.values(this.meshes),...Object.values(this.points)]){
      item.removeFromParent();item.material.dispose();
      if(item.isPoints)item.geometry.dispose();else item.dispose();
    }
    for(const g of Object.values(this.geometry))g.dispose();
  }
}

export function bioTrace(world,points,{radius=.036,segments=23,color=BIO_GREEN,opacity=.8}={}){
  const path=new T.CatmullRomCurve3(points);
  const material=new T.ShaderMaterial({uniforms:{color:{value:new T.Color(color)},age:{value:0},lit:{value:opacity},reach:{value:1}},
    vertexShader:'varying vec2 uv0;void main(){uv0=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 uv0;uniform vec3 color;uniform float age,lit,reach;
      void main(){
        float grow=(1.-smoothstep(reach-.085,reach+.001,uv0.x))*smoothstep(0.,.12,uv0.x)*(1.-smoothstep(.88,1.,uv0.x));
        float pulse=pow(.5+.5*sin(uv0.x*24.-age*9.),4.);
        float seam=pow(.5+.5*cos(uv0.y*6.283),1.7);
        gl_FragColor=vec4(color*(.36+pulse*1.22),(seam*.42+.57)*grow*lit*(.41+pulse*.59));
      }`,depthWrite:false,transparent:true,toneMapped:false,blending:T.AdditiveBlending});
  const mesh=new T.Mesh(new T.TubeGeometry(path,segments,radius,4),material);
  world.bloom.mark(mesh);return mesh;
}

import * as T from './three.js';
import {laneZ,seededRandom} from './config.js';

export const TAU=2*Math.PI;
export const smooth=T.MathUtils.smoothstep;
export const clamp=T.MathUtils.clamp;
export const mix=T.MathUtils.lerp;
export const progress=(age,from,to)=>clamp((age-from)/(to-from),0,1);

const vertex=`
  varying vec2 tex;
  void main(){tex=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;

const noise=`
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
  float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
`;

export function energySurface(world,color,style='wave'){
  const uniform={color:{value:new T.Color(color)},strength:{value:1},age:{value:0},charge:{value:0}};
  const fragment={
    wave:`float front=.18+age*.71;
      float streak=exp(-abs(r-front+n*.06)*38.);
      float wake=exp(-abs(r-front+.085+n*.08)*9.)*.34;
      a=(streak*(.55+n*.45)+wake)*edge;`,
    haze:`a=pow(edge,1.65)*smoothstep(.08,.91,n)*.72; brightness=.68+n*.48;`,
    arc:`float theta=atan(p.y,p.x);
      float sweep=1.-smoothstep(.60,1.42,abs(theta+.1));
      float blade=exp(-abs(r-.59-n*.042)*53.);
      a=(blade+exp(-abs(r-.57)*13.)*.36)*sweep*edge;
      brightness=1.+blade*.74;`,
    claw:`float bands=0.;for(int i=0;i<3;i++){
        float j=float(i);
        bands+=exp(-abs(p.y-(p.x*p.x*.38+(j-1.)*.17+p.x*.30)+n*.048)*44.);
      }
      a=bands*pow(edge,1.4);brightness=1.+bands*.45;`,
    lattice:`vec2 q=p*vec2(8.,7.)+vec2(n*.21,0.);
      vec2 g=vec2(1.,1.732);
      vec2 a0=mod(q,g)-g*.5;
      vec2 b0=mod(q+g*.5,g)-g*.5;
      vec2 h=abs(dot(a0,a0)<dot(b0,b0)?a0:b0);
      float hex=max(h.x,dot(h,vec2(.5,.866)));
      float ribs=smoothstep(.40,.49,hex);
      float ripple=exp(-abs(r-age*.96)*31.)*(1.-age);
      float veins=pow(max(0.,1.-abs(sin(q.x*1.9+q.y*1.2+n*7.))),19.)*charge;
      a=(.15+ribs*.57+ripple*.78+veins)*edge;brightness=.8+ripple+veins;`,
    fissure:`float theta=atan(p.y,p.x);
      float split=abs(sin(theta*9.+n*1.65+r*3.4));
      float branch=abs(sin(theta*15.-n*2.1+r*6.2));
      float lava=exp(-split*(21.+r*7.))+.39*exp(-branch*28.)*n;
      a=lava*edge*smoothstep(.07,.18,r)*(1.-smoothstep(age+.16,age+.39,r));brightness=1.1+n*.8;`,
    rift:`float slit=abs(p.y-p.x*.19-(noise(vec2(p.x*9.,.7))-.5)*.20);
      float tear=exp(-slit*44.),fringe=exp(-slit*8.)*n;
      a=(tear+fringe*.80)*edge*(1.-smoothstep(.72,.96,abs(p.x)));brightness=1.2+tear*.8;`,
    shellShadow:`a=pow(edge,1.57)*(.46+n*.40);brightness=.67+n*.38;`,
    depression:`float pit=r+n*.16;
      float wall=exp(-abs(pit-.46)*13.);
      float rubble=smoothstep(.52,.81,noise(p*38.));
      float sink=1.-smoothstep(.27,.59,pit);
      a=(sink*.86+wall*(.22+rubble*.50))*edge*(.64+n*.36);
      brightness=.34+wall*(.80+1.38*rubble);`,
    rockfront:`float theta=atan(p.y,p.x);
      float front=.18+age*.66+n*.09;
      float ridge=exp(-abs(r-front)*17.);
      float stones=smoothstep(.40,.82,noise(p*32.+age*.7));
      a=(ridge*(.24+stones*.76)+exp(-abs(r-front+.13)*6.)*(.20+n*.23))*edge*
        (1.-smoothstep(.38,1.19,abs(theta)));
      brightness=.78+ridge*.38;`,
    fan:`float theta=atan(p.y,p.x);
      float front=.20+age*.67;
      float ridge=exp(-abs(r-front+n*.042)*27.);
      a=(ridge+exp(-abs(r-front+.13)*9.)*.26)*edge*(1.-smoothstep(.30,.78,abs(theta)))*(.68+n*.32);
      brightness=1.+ridge;`
  }[style];
  const material=new T.ShaderMaterial({uniforms:uniform,vertexShader:vertex,fragmentShader:`
    varying vec2 tex;uniform vec3 color;uniform float age,strength,charge;
    ${noise}
    void main(){
      vec2 p=tex*2.-1.;float r=length(p);
      float n=.58*noise(p*6.+age*1.7)+.42*noise(p*19.-age*.7);
      float edge=1.-smoothstep(.48,.995,r);
      float a=0.,brightness=1.;
      ${fragment}
      gl_FragColor=vec4(color*brightness,clamp(a*strength,0.,1.));
    }`,
    side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false,
    blending:['haze','depression','rockfront','shellShadow'].includes(style)?T.NormalBlending:T.AdditiveBlending});
  const surface=new T.Mesh(new T.PlaneGeometry(2,2),material);
  if(!['haze','depression','rockfront','shellShadow'].includes(style))world.bloom.mark(surface);
  surface.renderOrder=style==='depression'||style==='shellShadow'?2:style==='haze'||style==='rockfront'?3:9;
  return surface;
}

export function setEnergy(surface,{size=1,width=size,height=size,strength=1,age=0,charge=0,color}={}){
  surface.scale.set(width,height,1);
  const u=surface.material.uniforms;
  u.age.value=age;u.strength.value=strength;u.charge.value=charge;
  if(color!==undefined)u.color.value.set(color);
}

export function groundPoint(x,lane,y=.13){return new T.Vector3(x,y,laneZ(lane));}

export function releaseMesh(node){
  node.removeFromParent();
  node.geometry.dispose();
  node.material.dispose();
}

export class MeleeSplinters{
  constructor(world,capacity=980){
    this.world=world;
    this.items=[];
    this.random=seededRandom(1403);
    this.dummy=new T.Object3D();
    this.tint=new T.Color();
    this.mesh=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),
      new T.MeshBasicMaterial({color:0xffffff,toneMapped:false}),capacity);
    this.mesh.count=0;this.mesh.frustumCulled=false;
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.trails=new T.InstancedMesh(new T.ConeGeometry(1,1,4),new T.MeshBasicMaterial({
      color:0xffffff,transparent:true,opacity:.52,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false
    }),capacity);
    this.trails.count=0;this.trails.frustumCulled=false;
    this.trails.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.direction=new T.Vector3();this.up=new T.Vector3(0,1,0);
    world.bloom.mark(this.trails);
    world.scene.add(this.mesh,this.trails);
  }
  burst(position,time,{count=24,color=0xffd58a,speed=2,size=.055,life=.55,pull=null,trail=false}={}){
    const random=this.random;
    for(let i=0;i<count;i++){
      if(this.items.length>=this.mesh.instanceMatrix.count)break;
      const angle=random()*TAU,force=.35+random()*.65;
      this.items.push({position:position.clone(),time,color,life:life*(.66+random()*.58),size:size*(.36+random()),
        velocity:new T.Vector3(Math.cos(angle)*speed*force,speed*(.35+random()*.93),Math.sin(angle)*speed*force),
        phase:random()*TAU,pull,trail});
    }
  }
  update(time){
    let count=0,trailCount=0;
    for(const shard of this.items){
      const age=Math.max(0,time-shard.time),p=age/shard.life;
      if(p>=1)continue;
      const obj=this.dummy;
      obj.position.copy(shard.position).addScaledVector(shard.velocity,age);
      obj.position.y=Math.max(.14,obj.position.y-3.5*age*age);
      if(shard.pull&&time>shard.pull.from){
        const recall=smooth(time,shard.pull.from,shard.pull.until);
        obj.position.lerp(shard.pull.position,recall);
        obj.position.x+=Math.sin(shard.phase+recall*TAU*2)*recall*(1-recall)*2.9;
        obj.position.z+=Math.cos(shard.phase+recall*TAU*2)*recall*(1-recall)*2.9;
      }
      obj.rotation.set(shard.phase+age*8,age*12,shard.phase+age*5);
      const size=shard.size*(1-smooth(p,.55,1));
      obj.scale.set(size*1.9,size*.53,size*.86);
      obj.updateMatrix();this.mesh.setMatrixAt(count,obj.matrix);
      this.mesh.setColorAt(count,this.tint.setHex(shard.color).multiplyScalar(1.04-p*.53));
      if(shard.trail){
        const direction=this.direction.copy(shard.velocity);
        direction.y-=7*age;
        if(shard.pull&&time>shard.pull.from)direction.copy(shard.pull.position).sub(obj.position);
        if(direction.lengthSq()>.0001){
          const length=size*(3.4+(1-p)*3.1);
          direction.normalize();
          obj.position.addScaledVector(direction,-length*.48);
          obj.quaternion.setFromUnitVectors(this.up,direction);
          obj.scale.set(size*.56,length,size*.56);
          obj.updateMatrix();
          this.trails.setMatrixAt(trailCount,obj.matrix);
          this.trails.setColorAt(trailCount++,this.tint.multiplyScalar(.82));
        }
      }
      this.items[count++]=shard;
    }
    this.items.length=count;this.mesh.count=count;
    this.mesh.instanceMatrix.needsUpdate=true;
    this.trails.count=trailCount;this.trails.instanceMatrix.needsUpdate=true;
    if(this.trails.instanceColor)this.trails.instanceColor.needsUpdate=true;
    if(this.mesh.instanceColor)this.mesh.instanceColor.needsUpdate=true;
  }
  clear(){this.items.length=0;this.mesh.count=this.trails.count=0;}
  dispose(){this.clear();for(const mesh of [this.mesh,this.trails]){releaseMesh(mesh);mesh.dispose();}}
}

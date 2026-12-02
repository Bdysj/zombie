import {FIREWORK,FIREWORK_SPRAY} from './bloom-skill.js';
import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
const vertex=`varying vec2 cloudUv;void main(){cloudUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const fragment=`precision highp float;
varying vec2 cloudUv;uniform float clock;uniform float opacity;uniform float seed;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
float fog(vec2 p){return .57*noise(p)+.28*noise(p*2.03)+.15*noise(p*4.07);}
void main(){vec2 p=(cloudUv-.5)*2.;float n=fog(p*2.8+vec2(clock*.065+seed,-clock*.04));float edge=1.-smoothstep(.43,1.04,length(p*vec2(.94,1.))+noise(p*4.+seed)*.19);float billow=smoothstep(.12,.82,n);float a=edge*billow*opacity;if(a<.006)discard;vec3 tint=mix(vec3(.31,.09,.47),vec3(.68,.38,.85),n);gl_FragColor=vec4(tint,a);}`;
export class ToxicVFX{
 constructor(world){this.world=world;this.scene=world.scene;this.fields=new Map();this.coveredCells=0;this.geometry=new T.PlaneGeometry(2,2);this.geometry.rotateX(-Math.PI/2);const positions=new Float32Array(500*3);this.mist=new T.Points(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(positions,3)),new T.PointsMaterial({color:0xc19be8,map:world.glow,size:9,transparent:true,opacity:.23,fog:false,blending:T.NormalBlending,depthWrite:false,toneMapped:false}));this.mist.visible=false;this.scene.add(this.mist);this.bursts=[];}
 create(zone){const xs=zone.cells.map(c=>cellX(c.col)),zs=zone.cells.map(c=>laneZ(c.lane)),x=(Math.min(...xs)+Math.max(...xs))/2,z=(Math.min(...zs)+Math.max(...zs))/2,rx=(Math.max(...xs)-Math.min(...xs))/2+RULES.cell*.95,rz=(Math.max(...zs)-Math.min(...zs))/2+RULES.laneGap*1.05,group=new T.Group();group.position.set(x,.13,z);this.scene.add(group);const material=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,uniforms:{clock:{value:0},opacity:{value:0},seed:{value:zone.id*.71}},transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,fog:false});const sheets=[];for(let i=0;i<4;i++){const mesh=new T.Mesh(this.geometry,material);mesh.position.set(Math.sin(i*2.4)*rx*.13,.08+i*.16,Math.cos(i*2.4)*rz*.12);mesh.scale.set(rx,1,rz);mesh.rotation.y=(i-1.5)*.18;group.add(mesh);sheets.push(mesh);}const field={group,material,sheets,zone,fade:1};this.fields.set(zone.id,field);return field;}
 event(e){
  if(e.type!=='toxicFirework'||this.world.reduced||this.bursts.length>=6)return;
  const n=this.world.quality==='light'?60:180,positions=new Float32Array(n*3),vel=[];
  const {height,slow,fast}=FIREWORK_SPRAY;
  for(let i=0;i<n;i++){
   const a=i*2.399963,r=.2+Math.sqrt(i/n)*2.8,speed=i===0?fast:slow+Math.random()*(fast-slow);
   positions.set([e.x,height,laneZ(e.lane)],i*3);
   vel.push(new T.Vector3(Math.cos(a)*r*1.9,-speed,Math.sin(a)*r*1.25));
  }
  const points=new T.Points(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(positions,3)),new T.PointsMaterial({color:0xc5a0ed,map:this.world.glow,size:29,transparent:true,opacity:.5,depthWrite:false,blending:T.NormalBlending,toneMapped:false,fog:false}));
  this.scene.add(points);this.bursts.push({points,vel,start:e.at,x:e.x,z:laneZ(e.lane)});
 }
 update(b,dt,time){const cells=new Map(),live=new Set();for(const zone of b.zones||[]){live.add(zone.id);for(const c of zone.cells)cells.set(c.lane+':'+c.col,c);const f=this.fields.get(zone.id)||this.create(zone);f.zone=zone;f.fade=1;}
  this.coveredCells=cells.size;const reduced=this.world.reduced,light=this.world.quality==='light';
  for(const [id,f] of this.fields){if(!live.has(id))f.fade=Math.max(0,f.fade-dt*2.5);const life=Math.max(0,b.time-(f.zone.until-FIREWORK.zone)),grow=reduced?1:Math.min(1,.72+life*.4);f.group.scale.setScalar(grow);f.material.uniforms.clock.value=reduced?0:time;f.material.uniforms.opacity.value=(f.zone.global?.34:.4)*f.fade;f.sheets.forEach((s,i)=>{s.visible=!light||i%2===0;s.material.uniforms.opacity.value=(f.zone.global?.34:.4)*f.fade*(light?1.5:1);if(!reduced)s.position.y=.13+i*.16+Math.sin(time*.65+i)*.06;});if(f.fade<=0)this.removeField(id,f);}
  const n=reduced?0:light?100:380,arr=[...cells.values()];this.mist.visible=arr.length>0&&n>0;if(this.mist.visible){const a=this.mist.geometry.attributes.position;for(let i=0;i<n;i++){const c=arr[i%arr.length],p=(i*.618+time*.22)%1,angle=i*2.399+time*.2;a.setXYZ(i,cellX(c.col)+Math.cos(angle)*.86,.2+p*1.25,laneZ(c.lane)+Math.sin(angle)*.68);}a.needsUpdate=true;this.mist.geometry.setDrawRange(0,n);}
  const {height,ground,gravity}=FIREWORK_SPRAY;
  this.bursts=this.bursts.filter(e=>{
   const age=Math.max(0,b.time-e.start);
   if(age>2.8||reduced){this.scene.remove(e.points);e.points.geometry.dispose();e.points.material.dispose();return false;}
   const a=e.points.geometry.attributes.position;
   for(let i=0;i<a.count;i++){
    const v=e.vel[i],y=Math.max(ground,height+v.y*age-.5*gravity*age*age);
    a.setXYZ(i,e.x+v.x*age,y,e.z+v.z*age);
   }
   a.needsUpdate=true;e.points.material.opacity=.5*(1-age/2.8);e.points.material.size=29+age*12;return true;
  });
 }
 removeField(id,f){this.scene.remove(f.group);f.material.dispose();this.fields.delete(id);}
 clear(){for(const [id,f] of this.fields)this.removeField(id,f);this.coveredCells=0;this.mist.visible=false;for(const e of this.bursts){this.scene.remove(e.points);e.points.geometry.dispose();e.points.material.dispose();}this.bursts=[];}
 dispose(){this.clear();this.geometry.dispose();this.scene.remove(this.mist);this.mist.geometry.dispose();this.mist.material.dispose();}
}

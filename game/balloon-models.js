import * as T from './three.js';
import {airMaterial,AIR_COLORS} from './balloon-air.js';

const TAU=Math.PI*2;

export class BalloonModels{
 constructor(){
  this.geometries={
   sphere:new T.SphereGeometry(1,28,20),small:new T.SphereGeometry(1,14,10),
   box:new T.BoxGeometry(1,1,1),ring:new T.TorusGeometry(1,.043,8,40),
   stone:new T.DodecahedronGeometry(1,0),tube:new T.CylinderGeometry(.76,1,1,10),
   cone:new T.ConeGeometry(1,1,8),flag:new T.CircleGeometry(1,3),
   field:new T.PlaneGeometry(2,2),canopy:new T.SphereGeometry(1,18,8,0,TAU,0,1.28)
  };
  this.materials=new Map();
 }
 material(color,metal=false){
  const key=color+':'+metal;
  if(!this.materials.has(key))this.materials.set(key,new T.MeshStandardMaterial({
   color,metalness:metal?.48:.04,roughness:metal?.38:.63,side:T.DoubleSide,
   emissive:metal?0x101b35:0x201006,emissiveIntensity:.24
  }));
  return this.materials.get(key);
 }
 part(parent,name,color,x,y,z,sx,sy,sz,metal=false){
  const mesh=new T.Mesh(this.geometries[name],this.material(color,metal));
  mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);parent.add(mesh);
  return mesh;
 }
 skin(parent,color,flavor='latex',geometry=this.geometries.sphere){
  const mesh=new T.Mesh(geometry,airMaterial(flavor,color));
  mesh.userData.uniqueMaterial=true;
  parent.add(mesh);return mesh;
 }
 field(parent,color){
  const mesh=this.skin(parent,color,'field',this.geometries.field);
  mesh.rotation.x=-Math.PI/2;
  mesh.renderOrder=1;
  return mesh;
 }
 cord(parent,from,to,sag=.14,color=0xfbd28c){
  const middle=from.clone().lerp(to,.5);
  middle.y-=sag;middle.z+=sag*.54;
  const curve=new T.QuadraticBezierCurve3(from,middle,to);
  const mesh=new T.Mesh(new T.TubeGeometry(curve,10,.016,4,false),this.material(color));
  mesh.userData.uniqueGeometry=true;
  parent.add(mesh);return mesh;
 }
 propeller(parent,x,y,z,size){
  const group=new T.Group();
  group.position.set(x,y,z);group.scale.setScalar(size);parent.add(group);
  for(let k=0;k<3;k++){
   const root=new T.Group();root.rotation.z=k*TAU/3;group.add(root);
   this.part(root,'box',k===1?0xffc66b:0xd4eeff,0,.28,0,.11,.58,.053,true).rotation.z=-.14;
  }
  this.part(group,'small',0xea8b53,0,0,0,.15,.15,.10,true);
  return group;
 }
 envelopes(body,color,bands,size){
  const bag=this.skin(body,color);
  bag.scale.copy(size);
  for(let k=0;k<bands;k++){
   const ring=this.part(body,'ring',k===0?0xffe3a1:0xd97f51,0,size.y*(k/bands-.28),0,size.x*.97,size.z*.97,.39,true);
   ring.rotation.x=-Math.PI/2;
   const q=Math.sqrt(1-(ring.position.y/size.y)**2);
   ring.scale.x*=q;ring.scale.y*=q;
  }
  return bag;
 }
 hotAir(parent,index,tower=false){
  const root=new T.Group();parent.add(root);
  const color=AIR_COLORS[index%AIR_COLORS.length];
  const bag=this.envelopes(root,color,2,new T.Vector3(.46,.55,.46));
  const skirt=this.part(root,'tube',0xba473e,0,-.42,0,.21,.26,.21);
  skirt.rotation.z=Math.PI;
  this.part(root,'box',0x7b4f3e,0,-.85,0,.35,.21,.29);
  this.part(root,'box',0xecb06a,0,-.76,0,.4,.08,.34);
  for(const x of [-1,1])for(const z of [-1,1])
   this.cord(root,new T.Vector3(x*.22,-.35,z*.21),new T.Vector3(x*.17,-.79,z*.14),.012);
  const props=[this.propeller(root,-.24,-.78,.16,.21)];
  const flag=this.part(root,'flag',color,.23,-.56,.12,.19,.12,1);flag.rotation.z=-Math.PI/2;
  if(tower){
   this.part(root,'tube',0xf1bf88,0,-1.03,0,.32,.44,.32,true);
   this.part(root,'ring',0xffd793,0,-1.0,0,.31,.31,.40,true).rotation.x=-Math.PI/2;
  }
  return {root,bag,props,flag};
 }
 ship(parent,index,large=false){
  const root=new T.Group();parent.add(root);
  const color=large?(index%2?0x546f96:0xac4a56):AIR_COLORS[(index+1)%AIR_COLORS.length];
  const bag=this.skin(root,color);
  bag.scale.set(.99,.38,.42);
  const props=[];
  this.part(root,'small',0x37425f,0,-.36,0,.74,.145,.27,true);
  this.part(root,'box',0xd49c59,-.18,-.40,.19,.6,.12,.14,true);
  this.part(root,'small',0x8be6f6,.5,-.31,.1,.32,.16,.24,true);
  for(const s of [-1,1]){
   const rim=this.part(root,'ring',0xf0ba6c,s*.57,0,0,.35,.36,.46,true);rim.rotation.y=Math.PI/2;
   this.part(root,'tube',0x4d5c79,-.4,-.29,s*.39,.13,.42,.13,true).rotation.z=Math.PI/2;
   this.part(root,'small',0xa7d6ea,-.19,-.29,s*.39,.09,.1,.1,true);
   props.push(this.propeller(root,-.67,-.29,s*.39,.28));
   this.part(root,'flag',color,-.81,s*.17,0,.26,.22,.12).rotation.z=s*.68;
  }
  for(let j=0;j<4;j++)this.part(root,'small',0xffe49f,-.42+j*.22,-.36,.275,.045,.047,.027);
  return {root,bag,props};
 }
 parachute(parent,i){
  const root=new T.Group();parent.add(root);
  const color=AIR_COLORS[i%AIR_COLORS.length];
  const canopy=this.part(root,'canopy',color,0,0,0,.35,.22,.35);
  for(let j=0;j<5;j++){
   const a=j*TAU/5;
   this.cord(root,new T.Vector3(Math.cos(a)*.33,.062,Math.sin(a)*.33),new T.Vector3(0,-.36,0),.024);
  }
  this.part(root,'box',0x805c43,0,-.39,0,.13,.12,.13);
  this.part(root,'flag',0xffdf97,.12,-.10,.04,.11,.054,1).rotation.z=-1.12;
  return {root,canopy};
 }
 turbine(parent,x,y,z,scale){
  const base=new T.Group();
  base.position.set(x,y,z);base.scale.setScalar(scale);parent.add(base);
  this.part(base,'tube',0x8ab5c2,0,.39,0,.07,.80,.07,true);
  this.part(base,'tube',0x364967,0,.06,0,.19,.13,.19,true);
  return this.propeller(base,0,.81,.044,.62);
 }
 island(parent,index){
  const root=new T.Group();parent.add(root);
  const props=[];
  this.part(root,'stone',index%3===0?0x7f6951:0x435870,0,-.32,0,.62,.57,.52);
  const rock=this.part(root,'stone',0x58788c,.23,-.59,.04,.31,.46,.30);
  this.part(root,'tube',0x367e82,0,-.06,0,.66,.15,.55);
  this.part(root,'tube',0xe3ab6c,0,.02,0,.61,.075,.52,true);
  const cells=[[-.30,.02],[.29,-.11],[0,.26]];
  for(const [j,[x,z]] of cells.entries()){
   const size=.23+j*.05;
   this.part(root,'box',j===1?0xe2925e:0x9ab3bf,x,size*.49,z,.17,size,.16,true);
   this.part(root,'cone',j%2?0x4c7bae:0xfdc161,x,size+.06,z,.13,.14,.13);
  }
  const balloon=this.hotAir(root,index,index%4===0);
  balloon.root.position.set(-.10,1.29,0);
  balloon.root.scale.setScalar(.82);
  props.push(...balloon.props,this.turbine(root,.31,.05,.13,.72));
  this.cord(root,new T.Vector3(-.22,.77,-.15),new T.Vector3(-.55,0,-.24),.06);
  this.cord(root,new T.Vector3(.08,.77,.20),new T.Vector3(.52,0,.23),.06);
  return {root,bag:balloon.bag,props,rock};
 }
 observatory(parent){
  const root=new T.Group();parent.add(root);
  const props=[];
  this.part(root,'stone',0x41496d,0,-.46,0,1.72,1.16,1.12);
  this.part(root,'tube',0x628384,0,-.11,0,1.7,.27,1.08,true);
  this.part(root,'tube',0xf1ac62,0,.03,0,1.61,.15,1.04,true);
  const dome=this.skin(root,0x9eeaff,'bubble');
  dome.position.y=.34;dome.scale.set(.79,.56,.63);
  this.part(root,'ring',0xffcb77,0,.21,0,.77,.61,.75,true).rotation.x=-Math.PI/2;
  this.part(root,'tube',0x90cfe0,0,.27,0,.45,.42,.40,true);
  for(const d of [-1,1]){
   props.push(this.turbine(root,d*1.12,.05,-.29,1.03));
   const tank=this.part(root,'small',0xe69670,d*.87,.17,.45,.30,.15,.17,true);tank.rotation.z=d*.19;
   const mast=this.hotAir(root,d+2,true);mast.root.position.set(d*1.62,1.02,-.12);mast.root.scale.setScalar(.86);
   props.push(...mast.props);
  }
  this.part(root,'tube',0xfed68b,.29,.79,.19,.052,.39,.051,true);
  const dish=this.part(root,'small',0x95c5d8,.29,1.05,.19,.29,.062,.22,true);dish.rotation.z=.44;
  this.part(root,'flag',0xff6771,.43,1.32,.20,.18,.11,1).rotation.z=-1.2;
  return {root,bag:dome,props};
 }
 bridge(parent,a,c){
  const root=new T.Group();parent.add(root);
  const span=a.distanceTo(c);
  const deck=[],ropes=[];
  for(let k=0;k<8;k++){
   const t=k/7;
   const plank=this.part(root,'box',k%2?0xeab475:0x93614b,(t-.5)*span,-.2*Math.sin(t*Math.PI),0,span/8*.82,.055,.28);
   deck.push({plank,y:plank.position.y,z:plank.position.z});
  }
  for(const z of [-.13,.13])ropes.push(this.cord(root,new T.Vector3(-span/2,.13,z),new T.Vector3(span/2,.13,z),.32));
  root.userData={deck,ropes};
  root.position.copy(a).lerp(c,.5);root.rotation.y=-Math.atan2(c.z-a.z,c.x-a.x);
  return root;
 }
 tornPanel(parent,index,count){
  const positions=[],uv=[],indices=[];
  const size=TAU/count;
  for(let row=0;row<=12;row++){
   const phi=.06+row/12*(Math.PI-.12);
   for(let side=0;side<=4;side++){
    const wave=.11*Math.sin(phi*6+index*2.19)+.045*Math.sin(phi*14+index);
    const theta=index*size+side/4*(size-.018)+wave;
    positions.push(Math.sin(phi)*Math.cos(theta),Math.cos(phi),Math.sin(phi)*Math.sin(theta));
    uv.push(theta/TAU,1-phi/Math.PI);
    if(row&&side){const id=row*5+side;indices.push(id-6,id-1,id-5,id-5,id-1,id);}
   }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
  const mesh=this.skin(parent,0xf12039,'latex',g);
  mesh.material.side=T.DoubleSide;mesh.userData.uniqueGeometry=true;
  return mesh;
 }
 clearGroup(group){
  group.removeFromParent();
  group.traverse(o=>{
   if(o.userData.uniqueGeometry)o.geometry.dispose();
   if(o.userData.uniqueMaterial)o.material.dispose();
  });
 }
 dispose(){
  for(const geometry of Object.values(this.geometries))geometry.dispose();
  for(const material of this.materials.values())material.dispose();
 }
}

export function prepareBalloonAtlas(material){
 const mask={value:0};
 const configure=material.onBeforeCompile;
 material.onBeforeCompile=function(shader,renderer){
  configure.call(this,shader,renderer);
  shader.uniforms.balloonMask=mask;
  shader.vertexShader='varying float balloonHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\nballoonHeight=position.y;');
  shader.fragmentShader='uniform float balloonMask; varying float balloonHeight;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',
   '#include <alphatest_fragment>\nif(balloonMask>.5 && balloonHeight>.65) discard;');
 };
 material.customProgramCacheKey=()=> 'balloon-atlas';
 return mask;
}

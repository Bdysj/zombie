import * as T from './three.js';
import {DIGGER_MOTION,excavationMaterial} from './digger-materials.js';

export const TAU=Math.PI*2;
export const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
export const ease=(t,a,b)=>T.MathUtils.smoothstep(t,a,b);
export const norm=(t,a,b)=>T.MathUtils.clamp((t-a)/(b-a),0,1);
export const lerp=T.MathUtils.lerp;
export const peak=(t,a,b,c,d)=>ease(t,a,b)*(1-ease(t,c,d));
const transform=(node,x,y,z,sx,sy,sz)=>{
 node.position.set(x,y,z);node.scale.set(sx,sy,sz);
 return node;
};

export class MineModels{
 constructor(world){
  this.bloom=world.bloom;
  this.geo={
   box:new T.BoxGeometry(1,1,1),rotor:new T.CylinderGeometry(1,1,1,26),cylinder:new T.CylinderGeometry(1,1,1,12),
   ring:new T.TorusGeometry(1,.045,6,25),cone:new T.ConeGeometry(1,1,13),rock:new T.DodecahedronGeometry(1,0),
   ore:new T.OctahedronGeometry(1,0),orb:new T.SphereGeometry(1,10,7),plane:new T.PlaneGeometry(2,2)
  };
  const iron=(color,roughness=.53,metalness=.54)=>new T.MeshStandardMaterial({color,metalness,roughness});
  const lit=color=>new T.MeshBasicMaterial({color,toneMapped:false});
  this.mat={
   iron:iron(0x949098,.30),gunmetal:iron(0x35323b,.46),copper:iron(0xa3512e,.41),brown:iron(0x6c3f2b,.92,.04),
   stone:iron(0x533831,.97,.03),coal:iron(0x232328,.90,.10),danger:iron(0xe6a23e,.59),plastic:iron(0x231d22,.77,.10),
   gold:iron(0xffbf46,.24,.49),azurite:iron(0x49898d,.25,.51),sleeve:iron(0x9b3524,.91,.02),fingers:iron(0x84945f,.84,.02),orange:lit(0xff8535),warm:lit(0xffd778),white:lit(0xffedbf),
   glass:new T.MeshPhysicalMaterial({color:0xffca69,roughness:.20,metalness:.28,clearcoat:.7,
    transparent:true,opacity:.84,depthWrite:false,emissive:0xae4c16,emissiveIntensity:.40})
  };
 }
 piece(parent,shape,paint,x,y,z,sx=1,sy=sx,sz=sx){
  const mesh=new T.Mesh(this.geo[shape],this.mat[paint]);
  transform(mesh,x,y,z,sx,sy,sz);parent.add(mesh);
  if(['orange','warm','white'].includes(paint))this.bloom.mark(mesh);
  return mesh;
 }
 steelBar(parent,from,to,width=.06,paint='iron'){
  const delta=to.clone().sub(from),pos=from.clone().lerp(to,.5);
  const bar=this.piece(parent,'box',paint,pos.x,pos.y,pos.z,width,delta.length(),width);
  bar.quaternion.setFromUnitVectors(v(0,1,0),delta.normalize());
  return bar;
 }
 wheel(parent,r,paint='gunmetal',teeth=10){
  const root=new T.Group();parent.add(root);
  this.piece(root,'rotor',paint,0,0,0,r,r*.23,r).rotation.x=Math.PI/2;
  this.piece(root,'ring','iron',0,0,r*.20,r,r,.65);
  for(let i=0;i<teeth;i++){
   const a=i/teeth*TAU;
   const t=this.piece(root,'box',i%3===0?'danger':'iron',
    Math.cos(a)*r,Math.sin(a)*r,0,r*.28,r*.30,r*.275);
   t.rotation.z=a;
  }
  this.piece(root,'cylinder','copper',0,0,r*.15,r*.29,r*.31,r*.29).rotation.x=Math.PI/2;
  this.piece(root,'orb','warm',0,0,r*.33,r*.12);
  return root;
 }
 cutter(parent,r,x,paint,teeth){
  const root=new T.Group(),wheel=this.wheel(root,r,paint,teeth);
  root.position.x=x;root.rotation.y=Math.PI/2;parent.add(root);
  return wheel;
 }
 shield(parent,large){
  const root=new T.Group(),housing=new T.Group(),drums=[],points=[],treads=[],pistons=[];
  root.add(housing);parent.add(root);
  this.piece(housing,'rotor','gunmetal',-.74,0,0,1.0,1.73,1.0).rotation.z=Math.PI/2;
  this.piece(housing,'rotor','iron',-.55,0,0,1.055,.69,1.055).rotation.z=Math.PI/2;
  for(const [i,[radius,x,paint]] of [[1.08,.18,'gunmetal'],[.81,.34,'copper'],[.51,.49,'iron']].entries()){
   const wheel=this.cutter(root,radius,x,paint,large?20-i*4:12-i*2);
   drums.push(wheel);
   const teeth=large?[16,12,8][i]:[7,5,2][i];
   for(let j=0;j<teeth;j++){
    const theta=j/teeth*TAU,r=radius*(i===0?.80:.72);
    const bit=this.piece(wheel,'cone',j%2?'gunmetal':'gold',r*Math.cos(theta),r*Math.sin(theta),.25,.104,.26,.104);
    bit.rotation.x=Math.PI/2;points.push({bit,index:j+i*7});
   }
  }
  for(const side of [-1,1]){
   this.piece(housing,'box','plastic',-.54,-.59,side*.86,1.54,.33,.40);
   for(let i=0;i<8;i++){
    const tread=this.piece(housing,'box',i%2?'gunmetal':'iron',-.15-i*.163,-.70,side*.89,.14,.061,.38);
    treads.push({tread,i,side});
   }
   const piston=this.piece(housing,'cylinder','iron',-.63,.53,side*.82,.112,1.26,.112);
   piston.rotation.z=Math.PI/2;pistons.push(piston);
   this.piece(housing,'cylinder','copper',-.70,.63,side*.62,.19,1.25,.19).rotation.z=Math.PI/2;
   this.piece(housing,'box','orange',-.63,.45,side*.95,.82,.05,.04);
   const arm=new T.Group();arm.position.set(-.32,.02,side*.92);housing.add(arm);
   this.piece(arm,'box','iron',.35,.16,side*.12,.84,.12,.23).rotation.z=.26;
   this.piece(arm,'box','copper',.76,.10,side*.22,.37,.14,.19).rotation.z=-.35;
   this.piece(arm,'cone','gold',.95,.05,side*.29,.17,.36,.14).rotation.z=-Math.PI/2;
   arm.userData.side=side;arm.userData.isArm=true;
  }
  this.piece(housing,'cylinder','gunmetal',-1.42,.20,.30,.22,.62,.22).rotation.z=Math.PI/2;
  this.piece(housing,'cylinder','copper',-1.46,.25,-.31,.15,.78,.15).rotation.z=Math.PI/2;
  this.piece(housing,'orb','warm',-.39,.97,.04,.21,.115,.20);
  return {root,housing,drums,points,treads,pistons};
 }
 runShield(machine,t,drive,divide=0){
  const {housing,drums,points,treads,pistons}=machine;
  housing.position.x=-divide*.96;housing.rotation.z=-divide*.93;
  for(const [i,rotor] of drums.entries()){
   rotor.rotation.z=t*DIGGER_MOTION.drillSpeed*(i%2?-1:1)*(1+i*.24);
   rotor.position.z=divide*(.55+i*.75);
   rotor.rotation.x=divide*(i-1)*.85;
  }
  for(const {bit,index} of points)bit.position.z=.25+.11*drive*Math.sin(t*DIGGER_MOTION.gearSpeed+index*.6);
  for(const {tread,i,side} of treads){
   const q=((i/8+t*.65)%1+1)%1;
   tread.position.set(.16-q*1.40,-.69+.19*Math.sin(q*TAU),side*.89);
  }
  for(const [i,piston] of pistons.entries())piston.position.x=-.63+.17*drive*Math.sin(t*DIGGER_MOTION.pistonSpeed+i);
  for(const arm of housing.children)if(arm.userData.isArm){
   arm.rotation.y=arm.userData.side*(.34+.38*drive*Math.sin(t*2.4));
   arm.rotation.z=.24*Math.cos(t*6+arm.userData.side);
  }
 }
 miningArm(parent,kind){
  const base=new T.Group(),upper=new T.Group(),lower=new T.Group(),head=new T.Group();parent.add(base);
  this.piece(base,'cylinder','gunmetal',0,.19,0,.43,.38,.43);
  this.piece(base,'cylinder','danger',0,.32,0,.36,.09,.36);
  upper.position.set(0,.32,0);base.add(upper);
  this.piece(upper,'box','iron',0,.52,0,.19,1.08,.23);
  this.steelBar(upper,v(.13,.05,0),v(.20,1.0,0),.073,'copper');
  this.piece(upper,'orb','gunmetal',0,1.03,0,.21,.21,.22);
  lower.position.y=1.03;upper.add(lower);
  this.piece(lower,'box','gunmetal',0,.46,0,.16,.92,.21);
  this.piece(lower,'box','danger',.01,.62,.12,.10,.48,.035);
  this.steelBar(lower,v(-.12,.09,0),v(-.19,.9,0),.054,'iron');
  head.position.y=.95;lower.add(head);
  const jaws=[];
  let rotor;
  if(kind===0){
   rotor=this.cutter(head,.27,0,'copper',9);rotor.parent.rotation.set(0,0,0);
   this.piece(rotor,'cone','gold',0,0,.43,.32,.88,.32).rotation.x=Math.PI/2;
  }else if(kind===1){
   for(const s of [-1,1]){
    const jaw=new T.Group();jaw.position.x=s*.13;head.add(jaw);
    this.piece(jaw,'box','iron',s*.083,.23,0,.13,.45,.12).rotation.z=-s*.34;
    this.piece(jaw,'box','copper',s*.104,.45,0,.15,.12,.15).rotation.z=s*.42;jaws.push(jaw);
   }
  }else if(kind===2){
   this.piece(head,'box','gunmetal',0,.20,0,.62,.37,.37);
   this.piece(head,'box','danger',0,.37,0,.63,.09,.38);
  }else if(kind===3)rotor=this.wheel(head,.32,'gunmetal',12);
  else{
   this.piece(head,'box','brown',0,.15,0,.12,.40,.14);
   const spike=this.piece(head,'cone','iron',.19,.37,0,.15,.54,.15);spike.rotation.z=-Math.PI*.64;
   this.piece(head,'cone','danger',-.14,.37,0,.14,.42,.14).rotation.z=Math.PI*.55;
  }
  return {base,upper,lower,head,rotor,jaws,kind};
 }
 tower(parent,h,index){
  const root=new T.Group(),lift=new T.Group(),hook=new T.Group(),bar=new T.Group();parent.add(root);
  for(const x of [-.45,.45])for(const z of [-.29,.29]){
   this.piece(root,'box','iron',x,h*.5,z,.069,h,.073);
   this.piece(root,'box','gunmetal',x,.055,z,.28,.12,.22);
  }
  for(let i=1;i<=4;i++){
   const y=i*h/4,prev=(i-1)*h/4;
   for(const s of [-1,1]){
    this.steelBar(root,v(-.45,y,s*.29),v(.45,prev,s*.29),.058,'copper');
    this.steelBar(root,v(-.45,prev,s*.29),v(.45,prev,s*.29),.042,'iron');
   }
  }
  this.piece(root,'box','gunmetal',0,h+.10,0,1.15,.24,.76);
  this.piece(root,'box','danger',0,h+.25,0,1.17,.10,.78);
  this.piece(root,'orb','warm',0,h+.28,.36,.10);
  root.add(lift,bar);bar.position.y=h+.27;
  this.piece(lift,'box','copper',0,0,0,.79,.14,.49);
  this.piece(lift,'ore','glass',.02,.18,0,.22,.26,.21);
  this.steelBar(bar,v(0,0,0),v(1.65,.22,0),.092,'iron');
  this.steelBar(bar,v(0,.25,0),v(1.7,.22,0),.047,'copper');
  bar.add(hook);hook.position.set(1.5,.10,0);
  const cable=this.piece(hook,'box','iron',0,-.49,0,.028,.99,.027);
  const cargo=this.piece(hook,'rock',index%2?'gold':'stone',0,-1.01,0,.28,.33,.23);
  return {root,lift,bar,hook,cable,cargo,h,index};
 }
 hazard(parent){
  const root=new T.Group();parent.add(root);
  for(const s of [-1,1]){
   this.piece(root,'box','iron',0,.70,s*.70,.27,1.40,.26);
   for(let i=0;i<4;i++)this.piece(root,'box',i%2?'coal':'danger',.149,.29+i*.22,s*.70,.032,.16,.27);
   this.piece(root,'orb','orange',0,1.56,s*.70,.10);
  }
  this.piece(root,'box','gunmetal',0,1.42,0,.31,.27,1.69);
  const wheels=[];
  for(const s of [-1,1]){
   const wheel=this.cutter(root,.40,.06,'copper',10);
   wheel.parent.position.set(.21,.59,s*.39);wheels.push(wheel);
  }
  return {root,wheels};
 }
 lantern(parent,x,y,z){
  const g=new T.Group();parent.add(g);g.position.set(x,y,z);
  this.piece(g,'box','gunmetal',0,.07,0,.073,.13,.08);
  this.piece(g,'orb','warm',0,0,0,.105,.135,.09);
  this.piece(g,'ring','iron',0,0,0,.125,.16,.55);
  return g;
 }
 dispose(){
  for(const item of [...Object.values(this.geo),...Object.values(this.mat)])item.dispose();
 }
}

const cartParts=[
 ['box','gunmetal',[0,.22,0,.80,.26,.46]],
 ['box','iron',[0,.39,.24,.79,.18,.061]],['box','iron',[0,.39,-.24,.79,.18,.061]],
 ['box','copper',[-.38,.39,0,.075,.23,.49]],
 ['box','danger',[.27,.35,0,.27,.13,.47]],
 ['cone','gunmetal',[.55,.27,0,.18,.31,.18],0,-Math.PI/2],
 ['cone','gold',[.67,.27,0,.11,.24,.11],0,-Math.PI/2],
 ['ore','glass',[-.09,.52,.04,.20,.28,.21],.3,.25],
 ['ore','gold',[.17,.51,-.05,.11,.24,.14],.6,-.40],
 ['cylinder','gunmetal',[-.26,.13,.257,.115,.095,.115],Math.PI/2,0],
 ['cylinder','gunmetal',[.22,.13,.257,.115,.095,.115],Math.PI/2,0],
 ['cylinder','gunmetal',[-.26,.13,-.257,.115,.095,.115],Math.PI/2,0],
 ['cylinder','gunmetal',[.22,.13,-.257,.115,.095,.115],Math.PI/2,0],
 ['box','iron',[.27,.32,.33,.28,.06,.06],0,.32],
 ['box','iron',[.27,.32,-.33,.28,.06,.06],0,-.32],
 ['orb','warm',[.39,.45,0,.057,.063,.052]]
];

export class MineCarts{
 constructor(world,models,parent,count){
  this.packs=cartParts.map(([shape,paint,pose,x=0,z=0])=>{
   const node=new T.InstancedMesh(models.geo[shape],models.mat[paint],count);
   node.count=0;node.frustumCulled=false;node.instanceMatrix.setUsage(T.DynamicDrawUsage);
   parent.add(node);if(paint==='warm')world.bloom.mark(node);
   const dummy=new T.Object3D();transform(dummy,...pose);dummy.rotation.set(x,0,z);dummy.updateMatrix();
   return {node,dummy,turn:shape==='cone'||shape==='cylinder'};
  });
  this.dummy=new T.Object3D();this.matrix=new T.Matrix4();
 }
 reset(){for(const {node} of this.packs)node.count=0;}
 put(p,tangent,size,roll,clock){
  const dir=tangent.clone().normalize();
  if(dir.lengthSq()<.1)dir.x=1;
  this.dummy.position.copy(p);
  this.dummy.quaternion.setFromUnitVectors(v(1,0,0),dir);
  this.dummy.rotateX(roll);this.dummy.scale.setScalar(size);this.dummy.updateMatrix();
  for(const {node,dummy,turn} of this.packs){
   if(turn){dummy.rotation.y=clock*11;dummy.updateMatrix();}
   node.setMatrixAt(node.count++,this.matrix.multiplyMatrices(this.dummy.matrix,dummy.matrix));
  }
 }
 submit(){for(const {node} of this.packs)if(node.count)node.instanceMatrix.needsUpdate=true;}
 dispose(){for(const {node} of this.packs){node.removeFromParent();node.dispose();}}
}

export function addMask(models,parent,mode,color,x,y,z,w,h){
 const material=excavationMaterial(mode,color),m=new T.Mesh(models.geo.plane,material);
 transform(m,x,y,z,w,h,1);m.rotation.x=-Math.PI/2;
 m.renderOrder=mode===4?-2:3;m.userData.disposable=true;parent.add(m);
 return m;
}

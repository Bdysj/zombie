import * as T from './three.js';
import {TAU,fieldMesh,luminous} from './stage-effects.js';
import {batch,gearGeometry,mesh,metal,setPose,showBatch} from './bucket-metal.js';
import {stream,waterPump} from './ducky-water.js';

export const AMBER=0xff9d25,WHITE=0xb4eeff,SEA=0x29aee9;
const rust=0x8e5240;
const physical=color=>new T.MeshPhysicalMaterial({color,roughness:.29,clearcoat:.72,clearcoatRoughness:.22,
  emissive:color,emissiveIntensity:.16});
export const group=(root)=>{const g=new T.Group();root.add(g);return g;};
export function box(root,material,x,y,z,w,h,d){
  return mesh(root,new T.BoxGeometry(w,h,d),material,x,y,z);
}
export function lamp(root,radius=.13){
  const g=group(root);
  mesh(g,new T.CylinderGeometry(radius*.82,radius*.82,radius*2.3,12),physical(0xff6c22));
  mesh(g,new T.TorusGeometry(radius*.93,radius*.15,5,16).rotateX(Math.PI*.5),luminous(0xffac6a,.69),0,radius*.4);
  const flares=group(g);
  for(const sign of [-1,1]){
    const cone=fieldMesh(new T.ConeGeometry(radius*4.8,radius*11,24,8,true),
      'void main(){float f=smoothstep(.03,.54,q.y)*(1.-smoothstep(.56,.99,q.y))*pow(abs(sin(q.x*6.2831)),2.);'+
      'gl_FragColor=vec4(tint,alpha*f);}',{color:0xff6733,alpha:.14});
    cone.position.x=sign*radius*5.5;cone.rotation.z=sign*Math.PI/2;flares.add(cone);
  }
  return {g,flares};
}

export function trafficCone(root,{buoy=false}={}){
  const g=group(root);
  const orange=physical(0xff7018),stripe=physical(0xffd275),rim=physical(0x4d2631);
  const form=[[.344,-.23],[.353,-.16],[.253,-.12],[.094,.43],[.055,.476],[0,.476]]
    .map(([x,y])=>new T.Vector2(x,y));
  mesh(g,new T.LatheGeometry(form,24),orange);
  mesh(g,new T.CylinderGeometry(.353,.374,.11,18),rim,0,-.23);
  mesh(g,new T.CylinderGeometry(.150,.194,.125,20,1,true),stripe,0,.15);
  mesh(g,new T.CylinderGeometry(.107,.131,.07,20,1,true),stripe,0,.322);
  if(buoy){
    mesh(g,new T.TorusGeometry(.32,.097,9,22).rotateX(Math.PI/2),physical(0xf6a312),0,-.229);
    mesh(g,new T.CylinderGeometry(.243,.159,.15,14),physical(0xd34721),0,-.26);
  }
  return g;
}

export function marineAnchor(root,env,material=metal(env,0x92acbf,.29)){
  const g=group(root),shape=new T.Shape();
  shape.moveTo(-.06,.53);shape.lineTo(.06,.53);shape.lineTo(.06,-.31);
  shape.quadraticCurveTo(.31,-.29,.45,-.09);shape.lineTo(.33,-.12);shape.lineTo(.52,.10);
  shape.lineTo(.61,-.18);shape.lineTo(.49,-.17);shape.quadraticCurveTo(.34,-.49,0,-.52);
  shape.quadraticCurveTo(-.34,-.49,-.49,-.17);shape.lineTo(-.61,-.18);shape.lineTo(-.52,.10);
  shape.lineTo(-.33,-.12);shape.lineTo(-.45,-.09);shape.quadraticCurveTo(-.31,-.29,-.06,-.31);shape.closePath();
  mesh(g,new T.ExtrudeGeometry(shape,{depth:.08,bevelThickness:.027,bevelSize:.033,bevelSegments:2,steps:1}).translate(0,0,-.04),material);
  box(g,material,0,.31,0,.44,.084,.103);
  mesh(g,new T.TorusGeometry(.115,.031,6,18),material,0,.56);
  return g;
}

export function turbine(root,env,radius=1,{industrial=false}={}){
  const g=group(root),rotor=group(g);
  const plate=metal(env,industrial?0xc27c36:0x627688,.38);
  mesh(g,new T.TorusGeometry(radius,.103*radius,8,28),plate);
  const blade=metal(env,industrial?0xffa43c:0x91b5ce,.27);
  for(let i=0;i<5;i++){
    const a=i*TAU/5;
    const node=mesh(rotor,new T.SphereGeometry(1,10,7),blade,Math.cos(a)*radius*.52,Math.sin(a)*radius*.52,0);
    node.scale.set(radius*.52,radius*.19,radius*.112);node.rotation.z=a+.45;
  }
  mesh(rotor,new T.SphereGeometry(radius*.22,16,10),metal(env,0xadd7e7,.21));
  return {g,rotor};
}

export class MarineChains{
  constructor(root,env,count,material,highlight=.16){
    this.iron=batch(root,new T.TorusGeometry(1,.18,5,10),material??metal(env,0x6d8396,.33),count);
    this.iron.material.emissiveIntensity=highlight;
    this.max=count;this.index=0;this.o=new T.Object3D();this.tangent=new T.Vector3();this.next=new T.Vector3();
  }
  begin(){this.index=0;}
  strand(a,b,links,{sag=.3,rattle=0,width=.068,tilt=0}={}){
    if(links<2||a.distanceToSquared(b)<.002)return;
    const o=this.o,distance=a.distanceTo(b),last=links-1;
    for(let i=0;i<=last&&this.index<this.max;i++){
      const p=i/last,next=Math.min(1,p+.025),prev=Math.max(0,p-.025);
      o.position.copy(a).lerp(b,p);o.position.y-=Math.sin(Math.PI*p)*(sag+rattle*Math.sin(p*12+tilt));
      this.tangent.copy(a).lerp(b,next);this.next.copy(a).lerp(b,prev);
      this.tangent.y-=(sag+rattle*Math.sin(next*12+tilt))*Math.sin(Math.PI*next);
      this.next.y-=(sag+rattle*Math.sin(prev*12+tilt))*Math.sin(Math.PI*prev);
      this.tangent.sub(this.next).normalize();
      o.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP,this.tangent);o.rotateY((i%2)*Math.PI*.5+tilt);
      o.scale.set(width,Math.min(.44,Math.max(width*1.25,distance/links*.72)),width);
      setPose(this.iron,this.index++,o);
    }
  }
  end(){showBatch(this.iron,this.index);}
}

export function platform(root,env,{steel=false}={}){
  const g=group(root),base=group(g);
  const dark=metal(env,steel?0x2c4962:0x575260,.41),plate=metal(env,steel?0x7995ae:0xe29337,.32),rails=metal(env,steel?0x9cbad0:0xffbd51,.27);
  for(const z of [-.35,.35]){
    const pontoon=mesh(base,new T.CapsuleGeometry(.22,1.02,5,12),plate,0,-.05,z);pontoon.rotation.z=Math.PI*.5;
    box(base,rails,0,.48,z*1.38,1.45,.05,.083);
    for(const x of [-.52,.55])box(base,rails,x,.37,z*1.38,.057,.28,.056);
  }
  box(base,dark,0,.19,0,1.52,.17,1.08);
  const motor=turbine(base,env,.27,{industrial:!steel});motor.g.position.set(.67,.18,0);motor.g.rotation.y=Math.PI*.5;
  const boom=group(g);boom.position.set(.21,.30,-.08);
  box(boom,plate,0,.40,0,.23,.80,.22);
  const joint=group(boom);joint.position.set(0,.76,0);
  const jib=box(joint,rails,-.36,.06,0,.89,.13,.16);jib.rotation.z=-.21;
  box(joint,plate,-.76,-.09,0,.13,.30,.13);
  const wheel=mesh(g,gearGeometry(13,.19,.27,.12),rails,-.44,.43,.11);
  const signal=lamp(g,.089);signal.g.position.set(.50,.55,-.29);
  const pump=waterPump();pump.g.position.set(-.31,.28,.28);pump.g.scale.setScalar(.45);g.add(pump.g);
  return {g,base,boom,joint,motor,wheel,signal,pump};
}

function ribHull(span,w0,w1,bow){
  const shape=new T.Shape();
  shape.moveTo(-span/2,-w0);shape.lineTo(span/2,-w1);
  shape.lineTo(span/2,w1);shape.lineTo(-span/2,w0);
  if(bow)shape.quadraticCurveTo(-span*.95,0,-span/2,-w0);else shape.lineTo(-span/2,-w0);
  const geo=new T.ExtrudeGeometry(shape,{depth:.32,bevelEnabled:true,bevelSegments:2,bevelThickness:.13,bevelSize:.115,steps:1});
  return geo.rotateX(Math.PI/2);
}

export function ghostHull(root,env,{large=false,sections=9}={}){
  const g=group(root),skin=metal(env,0x6b7b8e,.33),dark=metal(env,0x263447,.48);
  const corroded=metal(env,rust,.53),trim=metal(env,0x9baebc,.26),deckmat=metal(env,0x465966,.39);
  const emit=luminous(0x7fd6ff,.81);
  const bowTip=new T.Vector3(Infinity,0,0);
  const parts=Array.from({length:sections},(_,i)=>{
    const section=group(g),x=(i-(sections-1)/2)*.74;
    const width=.35+.51*Math.sin(Math.PI*(i+.58)/(sections+.08))**.53;
    section.position.x=x;
    const shell=mesh(section,ribHull(.73,width*(i===0?.55:.93),width,i===0),i%3===1?corroded:skin,0,.17);
    if(i===0){
      const vertices=shell.geometry.getAttribute('position');
      for(let k=0;k<vertices.count;k++){
        const tip=vertices.getX(k)+x;
        if(tip<bowTip.x)bowTip.set(tip,vertices.getY(k)+shell.position.y,vertices.getZ(k));
      }
    }
    box(section,deckmat,.015,.19,0,.70,.075,width*1.75);
    box(section,dark,0,-.24,0,.73,.26,width*1.42);
    for(const side of [-1,1]){
      box(section,trim,0,.19,side*width*.98,.68,.066,.105);
      box(section,emit,0,-.074,side*width*.986,.49,.025,.034);
      box(section,corroded,.27,-.081,side*width*.99,.073,.33,.077);
    }
    if(i===1||i===sections-2){
      mesh(section,new T.CylinderGeometry(.12,.17,.43,10),trim,0,.36,0);
      box(section,corroded,-.12,.57,0,.49,.14,.16);
    }
    return {section,x,i,width};
  });
  const bridge=group(g);bridge.position.set(large?.40:.2,.24,0);
  box(bridge,dark,0,.22,0,1.64,.44,1.08);
  box(bridge,deckmat,.11,.57,0,1.15,.30,.82);
  for(let j=0;j<5;j++)box(bridge,emit,-.30+j*.18,.56,.416,.104,.108,.028);
  for(const x of [-.09,.56]){
    const funnel=mesh(bridge,new T.CylinderGeometry(.17,.24,.64,12),corroded,x,.96,-.06);funnel.rotation.z=-.12;
    mesh(bridge,new T.CylinderGeometry(.19,.19,.08,12),dark,x+.039,1.27,-.06);
  }
  mesh(bridge,new T.CylinderGeometry(.022,.036,1.38,7),trim,-.50,1.01,0);
  box(bridge,trim,-.50,1.53,0,.05,.045,.78);
  const sidePanels=Array.from({length:8},(_,i)=>{
    const sign=i%2?1:-1,x=(Math.floor(i/2)-1.5)*1.14,g0=group(g);
    const node=box(g0,i%3?skin:corroded,0,0,0,.91,.41,.13);
    for(let k=0;k<3;k++)box(g0,trim,-.30+k*.29,0,sign*.082,.041,.34,.027);
    return {node,g:g0,sign,x};
  });
  const rotors=[-1,1].map(side=>{
    const rotor=turbine(g,env,large?.44:.31);
    rotor.g.position.set((sections-1)*.34,-.27,side*.53);rotor.g.rotation.y=Math.PI*.5;return rotor;
  });
  return {g,parts,bridge,sidePanels,rotors,bowTip};
}

export function blade(root,env,index=0){
  const g=group(root);
  const shape=new T.Shape();
  shape.moveTo(-.56,.06);shape.quadraticCurveTo(-.01,.30,.53,.11);shape.quadraticCurveTo(.27,-.18,-.37,-.155);shape.closePath();
  mesh(g,new T.ExtrudeGeometry(shape,{depth:.036,bevelEnabled:true,bevelThickness:.036,bevelSegments:1,bevelSize:.04,steps:1}),
    metal(env,index%2?0xb9d5eb:0x6f9fc9,.19));
  const edge=stream([new T.Vector3(-.65,.035,.02),new T.Vector3(-.25,.16,.023),new T.Vector3(.18,.173,.019),
    new T.Vector3(.64,.124,0)],.047,0xa5e9ff).mesh;g.add(edge);
  return {g,edge};
}

export function armTool(root,env,index){
  if(index===1)return marineAnchor(root,env);
  if(index===2||index===4){
    const drill=group(root),steel=metal(env,index===2?0x9ec8df:0x556778,.21);
    mesh(drill,new T.ConeGeometry(.31,.81,22),steel).rotation.z=Math.PI/2;
    for(let i=0;i<3;i++)mesh(drill,new T.TorusGeometry(.24-i*.043,.018,5,22),luminous(0xaee4ff,.82),i*-.15+.18)
      .rotation.y=Math.PI/2;
    return drill;
  }
  if(index===3)return blade(root,env,1).g;
  if(index===5)return turbine(root,env,.51).g;
  const g=group(root),metallic=metal(env,0x89a7ba,.24);
  if(index===7){
    mesh(g,new T.IcosahedronGeometry(.39,0),metallic);
    mesh(g,new T.TorusGeometry(.20,.048,6,14),metallic,.37,0).rotation.y=Math.PI/2;
    for(let i=0;i<7;i++){
      const a=i*TAU/7;
      const p=mesh(g,new T.ConeGeometry(.08,.23,6),metallic,0,Math.cos(a)*.38,Math.sin(a)*.38);p.rotation.x=a;
    }
    return g;
  }
  const center=mesh(g,new T.DodecahedronGeometry(.31),metallic);
  center.scale.set(1,.84,.75);
  for(let i=0;i<4;i++){
    const finger=mesh(g,new T.CapsuleGeometry(.079,.17,4,8),metallic,-.22,-.195+i*.13,0);
    finger.rotation.z=Math.PI*.49+(index===6?(i-1.5)*.31:0);
  }
  return g;
}

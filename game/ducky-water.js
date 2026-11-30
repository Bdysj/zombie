import * as T from './three.js';
import {seededRandom} from './config.js';
import {TAU,fieldMesh,luminous} from './stage-effects.js';
import {waterGlobe} from './water-vfx.js';

export const DUCK_QUALITY={
  full:{swarm:224,foam:256,detail:1,flash:1},
  light:{swarm:120,foam:135,detail:.7,flash:.59},
  still:{swarm:64,foam:76,detail:.42,flash:.35}
};
export const DUCK_WATER_MOTION={
  currentRate:1,reverseRate:1.32,
  track:{cells:7.42,braid:.57,drift:.63},
  chute:{height:5.73,drop:3.84,bore:.30},
  walls:{halfGap:6.16,height:4.34,crest:.89,span:1.20,closingCurve:1.34}
};
export const WATER=0x55dfff,FOAM=0xeaffff,YELLOW=0xffcd18;
const COLORS=[0xffbb13,0x38cfff,0xf668b1,0x61ed87,0xac80fa,0xff7648];
const rubber=(color)=>new T.MeshPhysicalMaterial({color,metalness:.025,roughness:.29,clearcoat:.76,
  clearcoatRoughness:.20,emissive:color,emissiveIntensity:.16});
function mesh(root,geo,color,x=0,y=0,z=0){
  const m=new T.Mesh(geo,rubber(color));
  m.position.set(x,y,z);root.add(m);return m;
}
function ball(root,color,x,y,z,sx,sy,sz,detail=16){
  const m=mesh(root,new T.SphereGeometry(1,detail,Math.max(7,detail*.7|0)),color,x,y,z);
  m.scale.set(sx,sy,sz);return m;
}
function face(root,detail){
  ball(root,YELLOW,-.42,.48,0,.34,.34,.29,detail);
  const bill=ball(root,0xff7717,-.72,.365,0,.24,.094,.205,detail);
  bill.rotation.z=-.12;
  for(const side of [-1,1]){
    ball(root,0x242035,-.48,.55,side*.254,.056,.067,.044,detail);
    ball(root,0xfffff0,-.50,.575,side*.281,.020,.023,.014,detail);
  }
}
export function rubberDuck(detail=16){
  const root=new T.Group();
  ball(root,YELLOW,.04,.04,0,.61,.32,.36,detail);
  ball(root,0xffb921,.49,.139,0,.28,.20,.22,detail).rotation.z=.40;
  for(const side of [-1,1])ball(root,0xffd82c,.09,.06,side*.29,.36,.19,.105,detail).rotation.z=-.18;
  face(root,detail);return root;
}
export function innerTube(color=YELLOW,withFace=false){
  const root=new T.Group();
  const ring=mesh(root,new T.TorusGeometry(.48,.17,10,32),color);ring.rotation.x=-Math.PI/2;
  if(withFace){
    face(root,18);
    ball(root,0xffbd16,.50,.09,0,.25,.15,.17);
    for(const side of [-1,1])ball(root,0xffd128,-.08,.02,side*.46,.22,.115,.13);
  }else{
    for(let i=0;i<4;i++){
      const x=Math.cos(i*TAU/4)*.53,z=Math.sin(i*TAU/4)*.53;
      ball(root,0xffefbd,x,.132,z,.061,.041,.061,9);
    }
  }
  return root;
}

export function rubberSwarm(root,count){
  const group=new T.Group();root.add(group);
  const geo=new T.SphereGeometry(1,8,6);
  const specs=[
    [YELLOW,.035,.02,0,.55,.30,.31],[0xffd237,-.36,.40,0,.30,.30,.25],
    [0xff791a,-.65,.30,0,.23,.083,.16],[0xffac20,.47,.14,0,.27,.16,.16]
  ];
  const meshes=specs.map(([color])=>{
    const m=new T.InstancedMesh(geo,rubber(color),count);m.frustumCulled=false;group.add(m);return m;
  });
  const pose=new T.Object3D(),local=new T.Object3D(),matrix=new T.Matrix4();
  const locals=specs.map(([,x,y,z,a,b,c])=>{
    local.position.set(x,y,z);local.scale.set(a,b,c);local.updateMatrix();return local.matrix.clone();
  });
  return {group,draw(get){
    let index=0;
    for(let i=0;i<count;i++){
      const item=get(i);
      if(!item)continue;
      const {x,y,z,size,turn=0,tilt=0,squeeze=1}=item;
      pose.position.set(x,y,z);pose.rotation.set(0,turn,tilt);pose.scale.set(size*squeeze,size/squeeze,size);pose.updateMatrix();
      meshes.forEach((m,j)=>m.setMatrixAt(index,matrix.multiplyMatrices(pose.matrix,locals[j])));
      index++;
    }
    for(const m of meshes){m.count=index;m.instanceMatrix.needsUpdate=true;}
  }};
}

export function waterMist(){
  const m=fieldMesh(new T.PlaneGeometry(2,2),
    'void main(){vec2 p=q*2.-1.;float a=atan(p.y,p.x),r=length(p);float n=sin(a*11.+r*33.-t*2.7)*sin(a*7.-r*23.+t);'+
    'float mask=1.-smoothstep(.39,1.,r+n*.065);'+
    'float flow=pow(.5+.5*sin(r*53.-t*5.+sin(a*6.)*.85),6.);'+
    'vec3 c=mix(tint,vec3(.68,.96,1.),flow*.65);gl_FragColor=vec4(c,alpha*mask*(.27+.33*flow+.15*n));}',
    {color:0x26b8f0});
  m.rotation.x=-Math.PI/2;m.position.y=.043;return m;
}

export function stream(points,width,color=WATER){
  const line=new T.CatmullRomCurve3(points);
  const m=fieldMesh(new T.TubeGeometry(line,Math.max(22,points.length*4),width,9,false),
    'uniform float reach;void main(){float cells=sin(q.x*34.-t*10.+sin(q.y*12.+q.x*31.)*1.2);'+
    'float foam=pow(.5+.5*sin(q.x*114.-t*19.+sin(q.y*34.)*.5),6.);'+
    'float curve=pow(.5+.5*cos(q.y*6.283185),2.);'+
    'float taper=smoothstep(0.,.07,q.x)*(1.-smoothstep(.88,1.,q.x));'+
    'taper*=1.-smoothstep(reach-.10,reach+.025,q.x);'+
    'gl_FragColor=vec4(mix(tint,vec3(.91,.99,1.),.68*foam+.20*curve),alpha*taper*(.3+.24*cells+.32*curve+.17*foam));}',
    {color,blending:T.NormalBlending,extra:{reach:{value:1.11}}});
  return {mesh:m,line};
}
export const waterMotion=(m,t,alpha)=>{
  m.visible=alpha>.002;
  m.material.uniforms.t.value=t*DUCK_WATER_MOTION.currentRate;
  m.material.uniforms.alpha.value=Math.max(0,alpha);
};
export function globe(size=1){
  const m=waterGlobe(0x59d9ff,{shell:true});m.scale.setScalar(size);return m;
}

export function wheel(root,detail=1,seats=12){
  const g=new T.Group();root.add(g);
  const rim=mesh(g,new T.TorusGeometry(1.16,.074,8,Math.round(36*detail+8)),0x72daff);
  rim.material.emissiveIntensity=.38;
  const rim2=mesh(g,new T.TorusGeometry(1.02,.038,6,32),0xffa333,0,0,.14);
  const pivot=ball(g,0xffb629,0,0,0,.23,.23,.26);
  for(let i=0;i<seats;i++){
    const a=TAU*i/seats,x=Math.cos(a),y=Math.sin(a);
    const spoke=mesh(g,new T.CylinderGeometry(.029,.04,1.12,6),0xeffeff,.55*x,.55*y,.05);
    spoke.rotation.z=a-Math.PI/2;
    const seat=innerTube(COLORS[i%COLORS.length]);seat.position.set(1.14*x,1.14*y,.12);seat.scale.setScalar(.38);g.add(seat);
    seat.rotation.x=.43;
  }
  return g;
}

export function inflatables(root){
  const castle=new T.Group(),island=new T.Group();
  root.add(castle,island);
  mesh(castle,new T.CapsuleGeometry(.51,1.22,5,12),0x45cdff,0,0,0).rotation.z=Math.PI/2;
  mesh(castle,new T.CapsuleGeometry(.38,1.02,5,12),0xf462ae,0,.47,0).rotation.z=Math.PI/2;
  for(const [x,z] of [[-.83,-.41],[.83,-.41],[-.83,.41],[.83,.41]]){
    mesh(castle,new T.CapsuleGeometry(.26,.84,4,12),0xffc32a,x,.52,z);
    mesh(castle,new T.ConeGeometry(.33,.50,14),0xf47352,x,1.30,z);
  }
  ball(island,0xffbe32,0,0,0,1.13,.28,.72);
  ball(island,0xff81b4,0,.17,0,.97,.15,.64);
  return {castle,island};
}

export function waterPump(){
  const g=new T.Group();
  mesh(g,new T.CylinderGeometry(.27,.35,1.09,16),0x399de5,0,.4,0);
  mesh(g,new T.TorusGeometry(.27,.07,8,20),0xff7629,0,.86,0).rotation.x=Math.PI/2;
  mesh(g,new T.CylinderGeometry(.31,.31,.20,12),0x82e8ff,0,.58,.31).rotation.x=Math.PI/2;
  const prop=waterRotor();prop.position.set(0,.58,.44);g.add(prop);
  return {g,prop};
}

export function waterRotor(){
  const prop=new T.Group();
  mesh(prop,new T.TorusGeometry(.27,.067,8,24),0xffc631);
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2;
    const blade=ball(prop,0xffa61a,Math.cos(a)*.13,Math.sin(a)*.13,0,.12,.044,.031);
    blade.rotation.z=a+.4;
  }
  return prop;
}

export function waterWall(side,{metallic=0}={}){
  const uniforms={t:{value:0},alpha:{value:0},curl:{value:0},sideSign:{value:side},metallic:{value:metallic}};
  const mat=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,
    vertexShader:'varying vec2 q;varying vec3 v;uniform float t,curl,sideSign;void main(){q=uv;vec3 pt=position;'+
      'float roll=pow(uv.y,3.2);pt.z=sideSign*(roll*(.4+curl*.85)+sin(uv.x*21.+t*3.)*.13+sin(uv.x*38.-uv.y*9.+t*5.)*.09);'+
      'pt.y*=.88+.19*sin(uv.x*15.+t*1.9)+.075*cos(uv.x*31.-t*4.);v=pt;'+
      'gl_Position=projectionMatrix*modelViewMatrix*vec4(pt,1.);}',
    fragmentShader:'varying vec2 q;varying vec3 v;uniform float t,alpha,metallic;void main(){'+
      'float x=q.x,y=q.y;float sides=smoothstep(0.,.12,x)*(1.-smoothstep(.88,1.,x));'+
      'float ripples=.5+.5*sin(x*129.+sin(y*23.+t*3.)*2.3-y*65.+t*10.);'+
      'float falls=pow(.5+.5*sin(x*227.+sin(y*7.-t*4.)*4.-y*15.),8.);'+
      'float crest=smoothstep(.68,1.,y+.05*sin(x*55.+t*4.));'+
      'float threshold=(1.-smoothstep(.955,1.,y))*smoothstep(.0,.15,y);'+
      'float lobe=pow(.5+.5*sin(x*57.+y*31.+t*9.+ripples*2.),8.);'+
      'vec3 col=mix(vec3(.016,.39,.70),vec3(.18,.88,1.),y*.61+ripples*.27);'+
      'vec3 iron=mix(vec3(.032,.064,.11),vec3(.66,.81,.92),.32*y+.24*ripples+.42*lobe);'+
      'col=mix(col,iron,metallic);'+
      'col=mix(col,vec3(.86,.98,1.),min(1.,crest*.9+falls*.47));'+
      'gl_FragColor=vec4(col,sides*threshold*alpha*(.38+.15*ripples+.24*crest+.13*falls));}'});
  const g=new T.Group(),panel=new T.Mesh(new T.PlaneGeometry(1,1,35,20),mat);
  panel.renderOrder=12;g.add(panel);
  const lip=stream(Array.from({length:13},(_,i)=>new T.Vector3(i/12-.5,.32+.06*Math.sin(i*1.8),side*.28)),.075,FOAM).mesh;
  lip.renderOrder=13;g.add(lip);
  return {g,panel,lip};
}

const PARTICLES=[
  [0x65d9ff,.67,false],[0xe9ffff,.81,false],[0xf5b1ff,.67,false],[0xffc718,1,true],
  [0x52c7ff,.27,false],[0x9df0ff,.6,false],[0xff668e,.89,true],[0xffffff,.80,true]
];
export function parkSpray(root,count,id){
  const random=seededRandom(id*19331);
  const parts=PARTICLES.map(([color,opacity,solid],j)=>{
    const geo=j===2?new T.TorusGeometry(1,.09,4,9):j===7?new T.OctahedronGeometry(1):new T.IcosahedronGeometry(1,0);
    const mat=solid?rubber(color):luminous(color,opacity,j===4?T.NormalBlending:T.AdditiveBlending);
    const items=Array.from({length:Math.ceil(count/PARTICLES.length)},()=>(
      {a:random()*TAU,b:random(),c:random(),d:random(),size:.036+random()*.108}));
    const m=new T.InstancedMesh(geo,mat,items.length);m.frustumCulled=false;m.visible=false;root.add(m);
    return {m,items,opacity,solid,j};
  });
  const o=new T.Object3D();
  return {draw(t,visible,locate){
    for(const {m,items,opacity,solid,j} of parts){
      m.visible=visible>.002;
      if(!m.visible)continue;
      if(!solid)m.material.opacity=opacity*visible;
      items.forEach((p,i)=>{
        const {x,y,z,stretch=1,fade=1}=locate(p,t,j,i);
        const size=p.size*visible*fade;o.position.set(x,y,z);
        o.rotation.set(p.a+t*3,p.c+t*4,p.d+t*(j%2?3:-3));
        o.scale.set(size,size*(j===5?4:stretch),size);o.updateMatrix();m.setMatrixAt(i,o.matrix);
      });
      m.instanceMatrix.needsUpdate=true;
    }
  }};
}

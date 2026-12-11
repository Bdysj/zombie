import * as T from './three.js';
import {RULES,cellX,laneZ,seededRandom} from './config.js';
import {SHELL_STARS,shellRollPosition,shellStormTurn,titanRollX} from './shell-zombie-skill.js';
import {TAU,energySurface,groundPoint,mix,progress,releaseMesh,setEnergy,smooth} from './melee-visuals.js';

const AMBER=0xf6a44b,PALE=0xffe3a1,STONE=0x8f7b58,DUST=0x907953,EMBER=0xfd7742;
const radians=T.MathUtils.degToRad;
const bow=(age,start,peak,end)=>smooth(age,start,peak)*(1-smooth(age,peak,end));
const centerX=cellX((RULES.cols-1)/2);

function shellGeometry(){
  const geometry=new T.IcosahedronGeometry(1,4),positions=geometry.getAttribute('position');
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
    const contour=1+Math.sin(x*16+y*13+z*22)*.035+Math.sin(x*10-y*18)*.023;
    const shoulder=.94+.12*y-.15*y*y;
    positions.setXYZ(i,x*.58*shoulder*contour,y*.63*contour,z*.43*shoulder*contour);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export class ShellAssets{
  constructor(){
    this.geometry=shellGeometry();
    this.rock=new T.DodecahedronGeometry(1,0);
    // 3D carved wall-nut face (eyes, pupils, brows, mouth crease) replacing the old nut.png decal.
    this.faceGeometry=new T.SphereGeometry(1,14,10);
  }
  make(world,parent){
    const heat={value:0},fracture={value:0},alpha={value:1};
    const material=new T.MeshStandardMaterial({color:0xe2a353,roughness:.83,metalness:.08,
      transparent:true,depthWrite:true,emissive:0x321904,emissiveIntensity:.26});
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{heat,fracture,shellAlpha:alpha});
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 crust;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\ncrust=position;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        varying vec3 crust;uniform float heat,fracture,shellAlpha;
        vec3 shellSeams(vec3 p){
          vec3 cell=floor(p),f=fract(p),best=vec3(9.);float runner=9.;
          for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
            vec3 q=vec3(float(x),float(y),float(z)),key=cell+q;
            vec3 id=fract(sin(vec3(dot(key,vec3(23.1,87.3,98.8)),dot(key,vec3(33.3,19.9,60.6)),
              dot(key,vec3(71.8,49.2,77.1))))*43758.5);
            vec3 d=q+id*.78+.12-f;float r=dot(d,d);
            if(r<best.x){runner=best.x;best=vec3(r,id.x,id.z);}else runner=min(runner,r);
          }
          return vec3(runner-best.x,best.yz);
        }`)
        .replace('#include <color_fragment>',`#include <color_fragment>
          vec3 seams=shellSeams(crust*vec3(8.,7.,8.)+vec3(sin(crust.y*20.)*.12));
          float fault=1.-smoothstep(.018,.092,seams.x);
          float grain=.90+.10*sin(crust.x*103.+crust.y*157.+sin(crust.z*55.)*2.1);
          diffuseColor.rgb*=grain*(.63+seams.y*.34+seams.z*.15)*(1.-fault*(.31+fracture*.27));
          diffuseColor.a*=shellAlpha;`)
        .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
          float molten=pow(fault,1.34)*heat;
          totalEmissiveRadiance+=mix(vec3(1.3,.29,.034),vec3(1.88,1.24,.66),fracture)*molten*(.56+seams.z*.8);`);
    };
    const root=new T.Group(),mesh=new T.Mesh(this.geometry,material);
    const face=new T.Group();
    const sclera=new T.MeshStandardMaterial({color:0xfff8e6,roughness:.35,transparent:true});
    const dark=new T.MeshStandardMaterial({color:0x2a1a0c,roughness:.6,transparent:true});
    const feature=(mat,x,y,z,sx,sy,sz,rz=0)=>{
      const node=new T.Mesh(this.faceGeometry,mat);node.position.set(x,y,z);node.scale.set(sx,sy,sz);node.rotation.z=rz;
      node.userData.borrowedGeometry=true;face.add(node);return node;
    };
    for(const s of [-1,1]){
      feature(sclera,s*.12,.1,.36,.085,.1,.05);
      feature(dark,s*.11,.09,.405,.04,.05,.02);
      feature(dark,s*.13,.22,.36,.1,.022,.03,s*.25);
    }
    feature(dark,0,-.13,.39,.11,.018,.02);
    face.position.set(0,.014,0);
    face.setOpacity=value=>{sclera.opacity=dark.opacity=value;};
    face.materials=[sclera,dark];
    root.add(mesh,face);parent.add(root);
    world.bloom.mark(mesh);
    return {root,mesh,face,heat,fracture,alpha,dispose(){root.removeFromParent();mesh.material.dispose();for(const m of face.materials)m.dispose();}};
  }
  dispose(){this.geometry.dispose();this.rock.dispose();this.faceGeometry.dispose();}
}

class RockOrbits{
  constructor(world,parent,geometry,size){
    const random=seededRandom(579);
    this.seeds=Array.from({length:size},(_,i)=>({band:i%3,phase:random()*TAU,jitter:random(),size:.034+random()*.101}));
    this.mesh=new T.InstancedMesh(geometry,new T.MeshStandardMaterial({color:0xffffff,roughness:.94,
      emissive:0x38270e,emissiveIntensity:.6,flatShading:true}),size);
    this.mesh.count=0;this.mesh.frustumCulled=false;this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.dummy=new T.Object3D();this.color=new T.Color();
    parent.add(this.mesh);
  }
  update(center,time,{count,radius,height,weight=1,spread=1,lean=.22}){
    const {dummy,mesh}=this;
    for(let i=0;i<count;i++){
      const item=this.seeds[i],band=item.band;
      const angle=item.phase+time*(band%2===0?1:-1)*(2.25+band*1.7);
      const ring=radius*(.69+band*.27+item.jitter*.33)*spread;
      dummy.position.set(center.x+Math.cos(angle)*ring,
        Math.max(.14,center.y+Math.sin(angle*1.1+band)*ring*lean+height*(band*.26+item.jitter*.62)-height*.40),
        center.z+Math.sin(angle)*ring*.83);
      const scale=item.size*weight*(.82+item.jitter*.46);
      dummy.scale.set(scale*(1+item.jitter*1.3),scale*.68,scale);
      dummy.rotation.set(angle+item.jitter,angle*.6+band,angle*1.7);
      dummy.updateMatrix();
      mesh.setMatrixAt(i,dummy.matrix);
      mesh.setColorAt(i,this.color.setHex(band===0?0x614b35:band===1?0xa37a45:0xca9a50));
    }
    mesh.count=count;mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }
  dispose(){this.mesh.removeFromParent();this.mesh.material.dispose();this.mesh.dispose();}
}

export class ShellChoreography{
  constructor(world,assets,cast,reduced){
    this.world=world;this.cast=cast;this.root=new T.Group();world.scene.add(this.root);
    this.shell=assets.make(world,this.root);
    this.spec=SHELL_STARS[cast.star-1];
    this.point=new T.Vector3();
    this.floor=new T.Vector3();
    this.fields=[];
    this.shadow=this.field(0x13100b,'shellShadow');
    this.drag=this.field(DUST,'haze');
    this.shear=this.field(AMBER,'arc');
    this.wake=cast.star===2||cast.star===5?Array.from({length:5},()=>this.field(DUST,'haze')):[];
    if(cast.star>=4){
      this.rocks=new RockOrbits(world,this.root,assets.rock,reduced?24:120);
      this.orbit=this.field(AMBER,'wave');
    }
    if(cast.star===5)this.echo=assets.make(world,this.root);
  }
  field(color,style){
    const result=energySurface(this.world,color,style);this.root.add(result);this.fields.push(result);return result;
  }
  update(unit,time,reduced){
    const {world,spec:s,shell,point,floor}=this,cast=unit.meleeCast;
    const age=time-cast.started,star=cast.star,home=cast.x-cast.direction*.43;
    const z=laneZ(cast.lane),dir=cast.direction;
    let size=1,heat=0,alpha=1,fracture=0,yaw=.15,roll=0,trail=0,active=true,clock=age,shadow=1;
    point.set(home,.51,z);
    if(star===1){
      const hit=s.hits[0],target=cast.targetX??cast.x+dir*.83;
      const flight=smooth(age,s.lift,hit),back=smooth(age,hit+.05,.94);
      point.x=mix(mix(home,target,flight),home,back);
      point.y=.51+.86*Math.sin(flight*Math.PI)-.17*flight*(1-back)+.064*Math.sin(back*Math.PI);
      roll=(flight*1.82-back*.98)*-dir;
      trail=bow(age,.27,.46,.66);
      active=age>.13&&age<.95;
    }else if(star===2){
      const flying=age>=s.launch,throwTurn=smooth(age,.12,s.launch);
      const flight=shellRollPosition(cast,age);
      const release=1-smooth(age,s.launch-.11,s.launch);
      point.x=flying?flight.x:cast.x-dir*Math.cos(TAU*throwTurn)*.43*release;
      point.y=flying?flight.y:.48+.25*throwTurn;
      point.z=z+(flying?0:Math.sin(TAU*throwTurn)*.36);
      roll=-dir*radians(s.spinPerSecond)*(flying?Math.max(0,age-s.launch-(cast.bounce&&flight.returning?2*(age-cast.bounce.at):0)):0);
      yaw=flying?.18:TAU*throwTurn;
      trail=flying?1-smooth(age,s.catchAt-.20,s.catchAt):.20;
      active=age>.12&&age<1.94;
      for(const [i,haze] of this.wake.entries()){
        const t=age-(i+1)*.044;
        const dust=shellRollPosition(cast,Math.max(s.launch,t));
        haze.position.set(dust.x,.18,z);
        haze.rotation.x=-Math.PI/2;haze.visible=t>s.launch&&age<s.catchAt+.12;
        setEnergy(haze,{width:.40+i*.12,height:.34+i*.068,strength:trail*(.65-i*.105),age:t});
      }
    }else if(star===3){
      const guard=bow(age,.11,.52,s.release+.26);
      const capacity=Math.max(.01,cast.power*(s.cap-s.power));
      const strike=cast.shakenAt===undefined?0:1-smooth(time-cast.shakenAt,0,.20);
      heat=smooth(age,.29,s.release)*(.42+(cast.stored??0)/capacity*.75)*(1-smooth(age,s.release,s.duration));
      point.x=mix(home,cast.x,guard);
      point.y=.49+.046*Math.sin(age*52)*strike;
      yaw=.14+Math.sin(age*63)*strike*.15;
      size=1+.21*guard+.064*strike;
      roll=.15*Math.sin(age*57)*strike;
      trail=guard*.31;
      active=age>.10&&age<s.duration-.10;
    }else if(star===4){
      const spin=progress(age,s.spinStart,s.spinEnd),orbit=radians(shellStormTurn(age));
      const lift=smooth(age,s.spinEnd,3.22),hit=s.hits.at(-1),slam=smooth(age,3.28,hit);
      const settle=smooth(age,hit+.11,s.duration);
      const arm=dir*mix(-.45,1.24,smooth(age,.21,s.spinStart));
      point.set(cast.x+Math.cos(orbit)*arm,.59+Math.sin(orbit*1.5)*.13,z+Math.sin(orbit)*arm);
      point.x=mix(mix(point.x,cast.x+dir*.58,lift),home,settle);
      point.y=mix(mix(point.y,2.00,lift),.63,slam);
      point.z=mix(point.z,z,lift);
      size=mix(1,mix(1,s.growth,smooth(spin,0,.58)),1-settle);
      yaw=-orbit+.21;roll=-orbit*.16+slam*.71;heat=.56*smooth(age,.46,1.52)*(1-settle);
      trail=bow(age,.42,1.66,s.spinEnd+.19);
      active=age>.13&&age<s.duration-.08;
      floor.set(cast.x,.33,z);
      this.rocks.update(floor,age,{count:Math.floor(this.rocks.seeds.length*.68*trail),radius:1.37+trail*.76,
        height:1.18+trail*.9,weight:1.06,lean:.34});
      this.orbit.position.set(cast.x,.28,z);this.orbit.rotation.x=-Math.PI/2;
      setEnergy(this.orbit,{width:3.50,height:2.47,age:.71,charge:spin,strength:trail*.96});
    }else{
      const launch=smooth(age,s.throwAt,s.land),rollPhase=progress(age,s.land,s.compress);
      const implode=smooth(age,s.compress,s.hold),fall=progress(age,s.drop,s.impact);
      const recall=smooth(age,s.recall,s.duration);
      const stageZ=laneZ(cast.rows[1]),mass=reduced?Math.min(8,s.growth):s.growth;
      const rise=Math.sin(Math.PI*launch);
      const rollSize=6.9;
      const groundSize=mix(rollSize,2.58,implode);
      point.x=mix(home,titanRollX(cast,s.land),launch);
      point.y=mix(.60,3.87,launch)+rise*3.4;
      point.z=mix(z,stageZ,launch);
      size=mix(1,mass,smooth(launch,0,.70))*mix(1,rollSize/mass,smooth(launch,.74,1));
      if(age>=s.land){
        point.x=mix(titanRollX(cast,age),centerX,implode);
        point.y=mix(groundSize*.56+.16+Math.sin(rollPhase*TAU*5)**2*.23,3.15,implode);
        point.y=mix(point.y,1.20,fall**2.8);
        size=groundSize;
      }
      clock=age<s.drop?Math.min(age,s.hold):age;
      roll=-(radians(s.turn)*launch+radians(s.rollTurn)*rollPhase+implode*.68)*dir;
      yaw=.28+rise*.70+implode*.42;
      heat=smooth(age,.20,1.86)*(.74+implode*.65);
      fracture=implode;
      trail=rise*.62+bow(age,s.land-.1,2.45,s.compress+.22)*.94+fall*.62*(1-smooth(age,s.impact,s.impact+.10));
      shadow=1+size*.18;
      if(age>=s.impact){
        alpha=1-smooth(age,s.impact,s.impact+.20);
        if(age>=s.recall){
          point.set(home+dir*(1-recall)*.68,.48+(1-recall)*.42,z);
          roll=(1-recall)*dir*2.5;size=.28+recall*.72;alpha=recall;heat=(1-recall)*.75;
        }
      }
      active=age>.11&&age<s.duration-.028&&alpha>.014;
      floor.copy(point);
      const suspension=smooth(age,.13,1.05)*(1-smooth(age,s.impact,s.impact+.27));
      const count=Math.floor(this.rocks.seeds.length*suspension);
      this.rocks.update(floor,clock,{count,radius:mix(.72+size*.50,1.34,implode)*(1+rise*.13),
        height:mix(.84+size*.25,.63,implode),weight:1.15+size*.13,lean:.23,spread:1+fall*.16});
      this.orbit.position.set(point.x,.171,point.z);this.orbit.rotation.x=-Math.PI/2;
      setEnergy(this.orbit,{width:1.27+size*.86,height:.77+size*.61,age:.51,charge:implode,
        strength:suspension*(.29+.24*trail)});
      for(const [i,dust] of this.wake.entries()){
        const t=age-.075*(i+1);
        dust.visible=t>=s.land&&age<s.compress+.34;
        dust.position.set(titanRollX(cast,t),.19,stageZ+(i%2?.58:-.58));
        dust.rotation.x=-Math.PI/2;
        setEnergy(dust,{width:1.22+i*.37,height:.82+i*.13,strength:(.70-i*.096)*(1-implode),age:t});
      }
      const ghost=bow(age,s.impact,s.impact+.18,s.recall+.13);
      this.echo.root.visible=ghost>.01;
      this.echo.root.position.set(centerX,1.60+ghost*1.27,stageZ);
      this.echo.root.scale.setScalar(4.75+ghost*1.07);
      this.echo.root.rotation.set(.16,-.25,ghost*.15);
      this.echo.heat.value=1.38;this.echo.fracture.value=1;
      this.echo.alpha.value=ghost*.56;
      this.echo.mesh.material.depthWrite=false;this.echo.face.visible=false;
    }
    shell.root.position.copy(point);shell.root.visible=active; shell.root.scale.setScalar(size);
    shell.root.rotation.set(.08*Math.sin(clock*4.5),yaw,roll);
    shell.heat.value=heat;shell.fracture.value=fracture;shell.alpha.value=alpha;
    shell.face.setOpacity((1-smooth(heat,.32,.83))*alpha*.82);
    shell.mesh.material.depthWrite=alpha>.92;
    this.shadow.position.set(point.x,.142,point.z);this.shadow.rotation.x=-Math.PI/2;
    setEnergy(this.shadow,{width:(.68+size*.56)*shadow,height:.50+size*.39,
      strength:active?alpha*(.69-.29*smooth(point.y,1,5)):0,age:clock*.19});
    this.drag.position.set(point.x,.164,point.z);this.drag.rotation.x=-Math.PI/2;
    setEnergy(this.drag,{width:.73+size*.54,height:.37+size*.29,age:clock*.43,strength:trail*.54});
    this.shear.position.copy(point);this.shear.quaternion.copy(world.camera.quaternion);
    this.shear.rotateZ((world.mirrored?-dir:dir)<0?Math.PI:0);
    setEnergy(this.shear,{width:.84+size*.42,height:.67+size*.37,age:clock*.25,
      strength:reduced?trail*.20:trail*.56});
  }
  dispose(){
    this.shell.dispose();this.echo?.dispose();this.rocks?.dispose();
    for(const field of this.fields)releaseMesh(field);
    this.root.removeFromParent();
  }
}

export function shellEvent(view,e,reduced){
  const {cue,star,x,lane,at,direction}=e,world=view.world,quality=reduced?.31:1;
  const effect=(style,color,width,opts={})=>view.surface(x,lane,at,style,color,{width,...opts});
  const wave=(width,opts={})=>effect('wave',AMBER,width,{height:width*.79,...opts});
  const dust=(width,opts={})=>effect('haze',DUST,width,{height:width*.68,strength:.68,life:.63,...opts});
  const burst=(color,count,speed,opts={})=>view.splinters.burst(groundPoint(x,lane,opts.y??.25),at,
    {color,count:Math.ceil(count*quality),speed,size:.072,...opts});
  const impact=(_strength,shake)=>{
    world.effects.shake=Math.max(world.effects.shake,shake);
  };
  switch(cue){
    case 'contact':{
      const actor=world.actors.entries.get(e.targetId);
      if(actor)actor.meleeContact={at,direction,pose:e.impact};
      if(e.impact==='shellCrush'||e.impact==='shellGravity'){
        effect('fissure',AMBER,.48,{air:true,height:.58,y:.51,life:.45,strength:.63});
      }
      if(e.impact!=='shellGravity')burst(STONE,5,1.8,{life:.39});
      break;
    }
    case 'shellSlam':
      wave(1.53);dust(1.28);burst(STONE,27,2.7);burst(PALE,12,3.2,{size:.038,trail:true});
      impact(.72,.045);break;
    case 'shellBounce':
      if(e.hit){wave(1.48);dust(1.15);burst(STONE,21,2.5);impact(.56,.036);}
      break;
    case 'shellCatch':
      dust(.77);burst(AMBER,12,1.45,{size:.034});break;
    case 'shellCharge':
      effect('arc',EMBER,.84,{air:true,y:.64,height:.61,life:.24,strength:.53});break;
    case 'shellWave':
      wave(2.50+e.index*.81,{life:.56+e.index*.06,strength:.76});
      effect('rift',EMBER,1.61+e.index*.55,{air:true,y:.59+e.index*.20,height:.31,life:.39,rotation:e.index*2.08});
      dust(2.15+e.index*.40);burst(e.index===2?PALE:STONE,19,2.5+e.index*.19,{size:.049});
      impact(.50+e.index*.105,.040+e.index*.009);break;
    case 'shellSpin':
      wave(2.35+e.index*.25,{life:.46,strength:.51});dust(1.85,{strength:.48});
      burst(STONE,14,2.9);break;
    case 'shellPull':{
      const center=groundPoint(x,lane,1.03);
      const point=groundPoint(e.shotX,e.shotLane,.72);
      view.splinters.burst(point,at,{count:Math.ceil(7*quality),color:0xf8d77d,speed:.27,life:.42,size:.053,
        pull:{position:center,from:at+.015,until:at+.34},trail:true});
      break;
    }
    case 'shellStormSlam':
      for(const [i,angle] of [-.59,0,.59].entries())effect('fan',i===1?PALE:AMBER,6.4,
        {height:3.24,rotation:(direction>0?0:Math.PI)+angle,delay:i*.032,life:.68,strength:.87});
      dust(3.06);effect('fissure',EMBER,3.62,{height:2.22,life:1.05,strength:.78});
      burst(STONE,51,4.4,{size:.077});burst(PALE,18,3.6,{size:.041,trail:true});
      impact(.94,.091);break;
    case 'shellTremor':
      wave(1.76,{life:.61,strength:.58});dust(1.68);burst(STONE,15,1.89,{life:.76});
      break;
    case 'shellLaunch':
      effect('rift',PALE,2.85,{air:true,y:1.6,height:.32,rotation:1.15*direction,life:.68});
      burst(EMBER,43,3.4,{size:.053,trail:true,life:.91});break;
    case 'shellLand':
    case 'shellRoll':{
      const first=cue==='shellLand';
      if(first)view.crown(at,x,lane,{width:4.85,height:3.02,life:.50,strength:.76});
      wave(first?5.1:3.31,{height:first?2.52:1.83,life:.62,strength:first?.87:.57});
      effect('fissure',AMBER,2.91,{height:1.94,life:1.6,strength:.69});
      effect('depression',0x33251b,2.86,{height:1.88,life:1.8,strength:.63});
      for(const row of [-1.23,1.20]){
        view.surface(x,lane+row,at,'rockfront',0xa48b6a,
          {width:2.75,height:1.04,rotation:row>0?Math.PI/2:-Math.PI/2,life:.76,strength:.70});
        view.splinters.burst(groundPoint(x,lane+row,.34),at,
          {color:STONE,count:Math.ceil((first?34:17)*quality),speed:first?4.0:2.9,life:.73,size:.096});
      }
      dust(first?4.5:3.22,{height:1.81});
      impact(first?.94:.31,first?.095:.033);break;
    }
    case 'shellCompress':
      burst(STONE,75,3.6,{life:1.13,pull:{position:groundPoint(x,lane,3.05),from:at+.04,until:at+.57}});
      break;
    case 'shellStill':
      break;
    case 'shellDrop':
      effect('rift',PALE,3.58,{air:true,y:1.87,height:.56,rotation:1.55,life:.34});
      wave(3.83,{height:2.25,life:.38,strength:.64});break;
    case 'shellCollapse':{
      view.crown(at,x,lane,{width:8.2,height:5.16,life:.54,strength:.94});
      for(let i=0;i<3;i++)effect('wave',i===1?AMBER:PALE,8.65+i*.71,
        {height:3.35+i*.41,delay:i*.072,life:.51+i*.13,strength:.91-i*.14});
      for(let i=0;i<6;i++){
        const theta=(i+.28)*TAU/6;
        effect('rockfront',0xad8e64,6.68,{height:3.5,rotation:theta,delay:i*.018,life:.83,strength:.70});
        view.surface(x+Math.cos(theta)*3.05,lane+Math.sin(theta)*1.31,at,'rift',AMBER,
          {air:true,y:.74,width:1.03+i*.12,height:.22,rotation:1.52+Math.cos(theta)*.30,delay:.24+(i%3)*.075,life:.39,strength:.81});
        view.splinters.burst(groundPoint(x+Math.cos(theta)*1.61,lane+Math.sin(theta)*.70,.51),at,
          {color:i%2?AMBER:STONE,count:Math.ceil(47*quality),speed:5.3+i%3*.66,size:.123,trail:true,life:1.21,
            pull:{position:groundPoint(e.centerX-direction*.43,e.centerLane,.61),from:at+.53,until:at+1.04}});
      }
      effect('fissure',EMBER,8.8,{height:4.01,life:1.34,strength:.86});
      dust(7.51,{height:3.59,life:1.30});impact(1,.151);break;
    }
    case 'verdict':
      for(const mark of e.victims)view.shatter(mark,at,'earth',quality);
      break;
    case 'end':
      if(star===5){dust(1.04);burst(AMBER,14,1.18,{life:.42,size:.049});}
      break;
  }
}

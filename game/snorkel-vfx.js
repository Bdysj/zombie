import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {SNORKEL,SNORKEL_SKILLS,snorkelBlastAt,snorkelDecoyPosition,snorkelProgress as p} from './snorkel-skill.js';
import {snorkelPose} from './snorkel-pose.js';
import {TAU,StageBursts,fieldMesh,luminous,releaseStage} from './stage-effects.js';
import {makeGlow,ring} from './visuals.js';
import {waterGlobe} from './water-vfx.js';

const AQUA=0x5bdfff,ICE=0xc5f6ff,DEEP=0x0966bb;
const WIDTH=RULES.cols*RULES.cell,CENTER=(cellX(0)+cellX(RULES.cols-1))*.5;
const SWIM='classic-snorkel-walk';
const limitRows=(lane,reach)=>{
  const rows=[];
  for(let row=Math.max(0,Math.round(lane)-reach);row<=Math.min(RULES.lanes-1,Math.round(lane)+reach);row++)rows.push(row);
  return rows;
};

function waterSpiral(width,depth){
  const water=fieldMesh(new T.PlaneGeometry(width,depth),`void main(){
    vec2 uv=(q-.5)*2.;float r=length(uv),a=atan(uv.y,uv.x);
    float edge=1.-smoothstep(.74,1.,r);
    float wings=pow(.5+.5*sin(a*5.+r*22.-t*11.),5.);
    float breaks=pow(.5+.5*sin(r*82.-t*12.+sin(a*6.)*1.9),9.);
    float funnel=1.-smoothstep(.06,.43,r);
    vec3 color=mix(tint,vec3(.64,.90,1.),clamp(.76*wings+.39*breaks,0.,1.));
    gl_FragColor=vec4(color,alpha*edge*(.17+.62*wings+.31*breaks+.25*funnel));}`,{color:0x125cb5});
  water.rotation.x=-Math.PI/2;water.position.y=.126;
  return water;
}

function crack(){
  const mesh=fieldMesh(new T.PlaneGeometry(WIDTH,.99),`void main(){
    float band=q.y-.5-sin(q.x*34.+sin(q.x*91.)*1.3)*.11;
    float fork=q.y-.5-sin(q.x*41.+2.)*.21;
    float glow=exp(-abs(band)*13.)*.62,core=exp(-abs(band)*83.);
    float ribs=pow(.5+.5*sin(q.x*95.+t*19.),4.)*exp(-abs(fork)*24.);
    gl_FragColor=vec4(mix(tint,vec3(.70,.96,1.),core),alpha*(glow+core*.8+ribs*.47));}`,{color:0x329eff});
  mesh.rotation.x=-Math.PI/2;mesh.position.y=.157;
  return mesh;
}

function drawnSurge(depth){
  const geometry=new T.PlaneGeometry(depth,1,28,12),pos=geometry.attributes.position,uv=geometry.attributes.uv;
  for(let i=0;i<pos.count;i++){
    const u=uv.getX(i),v=uv.getY(i),roll=.53*Math.sin(v*Math.PI)-.67*(1-v)**2;
    pos.setXYZ(i,roll+.16*Math.sin(u*TAU*2+v)*v,Math.sin(v*Math.PI*.52)*(1+.29*Math.sin(u*TAU*2)),(u-.5)*depth);
  }
  pos.needsUpdate=true;geometry.computeBoundingSphere();
  return fieldMesh(geometry,`void main(){
    float crest=pow(q.y,8.);
    float foam=pow(.5+.5*sin(q.x*153.+q.y*38.+sin(q.x*48.+t*24.)*2.),5.);
    float bands=pow(.5+.5*sin(q.y*74.+t*19.+sin(q.x*29.)*4.),8.);
    vec3 color=mix(tint,vec3(.83,.97,1.),clamp(crest+foam*.46+bands*.21,0.,1.));
    gl_FragColor=vec4(color,alpha*(.57+.36*crest+.16*foam));}`,{color:0x1289d7,blending:T.NormalBlending});
}

function lineBetween(mesh,a,b,thickness){
  const axis=b.clone().sub(a);
  mesh.position.copy(a).addScaledVector(axis,.5);
  mesh.scale.set(thickness,Math.max(.01,axis.length()),thickness);
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());
}

export class SnorkelVFX{
  actors=new Map();
  shots=new Map();
  pointer=new T.Object3D();
  size=new T.Vector2();
  constructor(world){
    this.world=world;
    this.bursts=new StageBursts(world);
    this.bubbleGeometry=new T.RingGeometry(.71,1,11);
    this.refraction=new T.WebGLRenderTarget(1,1,{depthBuffer:true});
  }

  bubbles(count){
    const mesh=new T.InstancedMesh(this.bubbleGeometry,luminous(0x9eeaff,.8),count);
    mesh.frustumCulled=false;mesh.userData.borrowedGeometry=true;
    return mesh;
  }

  drawBubbles(mesh,age,width,depth,height,opacity,reduced){
    const count=mesh.instanceMatrix.count;
    mesh.count=reduced?Math.ceil(count/3):count;
    mesh.material.opacity=opacity;
    for(let i=0;i<mesh.count;i++){
      const rise=(i*.173+age*(.52+(i%4)*.035))%1,angle=i*2.399-age*3.2;
      const spread=.32+.68*(i%17)/16;
      this.pointer.position.set(Math.cos(angle)*width*spread,.06+rise*height,Math.sin(angle)*depth*spread);
      this.pointer.quaternion.copy(this.world.camera.quaternion);
      this.pointer.scale.setScalar((.037+.072*rise)*(1+(i%4)*.21));
      this.pointer.updateMatrix();mesh.setMatrixAt(i,this.pointer.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
  }

  makeDecoy(){
    const geo=new T.PlaneGeometry(1,1);geo.translate(0,.5,0);
    const sprite=new T.Mesh(geo,luminous(0x78ccfc,.42,T.NormalBlending));
    sprite.material.alphaTest=.04;
    sprite.material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        #ifdef USE_MAP
          vec2 gap=max(fwidth(vMapUv)*1.7,vec2(.0003));
          float around=min(texture2D(map,vMapUv+gap).a,texture2D(map,vMapUv-gap).a);
          float edge=smoothstep(.04,.66,diffuseColor.a-around);
          float shade=dot(diffuseColor.rgb,vec3(.25,.55,.20));
          diffuseColor.rgb=mix(mix(vec3(.035,.15,.26),vec3(.26,.68,.81),shade*.92),
            vec3(.34,.82,1.),edge*.73);
        #endif`);
    };
    const wake=waterSpiral(1.72,.88);
    const root=new T.Group();root.add(wake,sprite);
    return {root,sprite,wake};
  }

  create(unit){
    const root=new T.Group(),wake=waterSpiral(3.45,1.9),dots=this.bubbles(37);
    const pipe=new T.Group(),material=luminous(0xff8739,.97,T.NormalBlending);
    const hooked=new T.CurvePath();
    hooked.add(new T.LineCurve3(new T.Vector3(0,.02,0),new T.Vector3(0,.23,0)));
    hooked.add(new T.QuadraticBezierCurve3(new T.Vector3(0,.23,0),new T.Vector3(0,.39,0),new T.Vector3(.19,.39,0)));
    pipe.add(new T.Mesh(new T.TubeGeometry(hooked,18,.037,8,false),material));
    const mouth=new T.Mesh(new T.TorusGeometry(.040,.013,6,12),luminous(0xffe780,1,T.NormalBlending));
    mouth.position.set(.19,.39,0);mouth.rotation.y=Math.PI/2;pipe.add(mouth);
    const hands=[-1,1].map(()=>{
      const arm=new T.Mesh(new T.CylinderGeometry(.044,.071,1,8),luminous(0x496c43,.97,T.NormalBlending));
      const palm=new T.Mesh(new T.SphereGeometry(.089,9,7),luminous(0xa4b97a,1,T.NormalBlending));
      arm.renderOrder=palm.renderOrder=5;
      root.add(arm,palm);
      return {arm,palm};
    });
    root.add(wake,pipe,dots);this.world.scene.add(root);
    this.world.bloom.mark(wake);
    const entry={root,wake,dots,pipe,hands,star:unit.snorkelCast?.star??0};
    if(entry.star===3){
      entry.decoys=unit.snorkelCast.decoys.map(()=>this.makeDecoy());
      for(const ghost of entry.decoys)root.add(ghost.root);
    }
    if(entry.star===4||entry.star===5){
      entry.globe=waterGlobe(AQUA);root.add(entry.globe);
      entry.glow=makeGlow(this.world.glow,AQUA,2.3,.51);root.add(entry.glow);
      this.world.bloom.mark(entry.globe);this.world.bloom.mark(entry.glow);
    }
    if(entry.star===5)this.makeDomain(entry,unit.snorkelCast);
    this.actors.set(unit.id,entry);
    return entry;
  }

  makeDomain(entry,cast){
    const {root}=entry,spec=SNORKEL_SKILLS[5],rows=limitRows(cast.domainLane,spec.rows),depth=rows.length*RULES.laneGap;
    const center=laneZ((rows[0]+rows.at(-1))*.5)-laneZ(cast.lane);
    const domain=fieldMesh(new T.PlaneGeometry(WIDTH,depth),`uniform sampler2D sceneMap;
      uniform vec2 screen;uniform float hasScene;
      void main(){
        vec2 uv=gl_FragCoord.xy/screen;
        float wave=sin(q.x*13.+q.y*26.+t*4.)+sin(q.y*47.-q.x*19.-t*5.)*.45;
        vec2 warp=vec2(sin(q.y*69.+t*6.),wave)*.0037;
        float a=sin(q.x*71.+q.y*39.+wave*1.5)+sin(q.x*67.-q.y*48.-wave*1.3);
        float caustic=pow(max(0.,1.-abs(a)*.68),5.);
        float edge=smoothstep(0.,.12,q.y)*smoothstep(0.,.12,1.-q.y)*smoothstep(0.,.055,min(q.x,1.-q.x));
        vec3 deep=mix(vec3(.010,.062,.135),vec3(.041,.136,.24),.5+.5*sin(q.y*9.+wave));
        vec3 color=deep+caustic*vec3(.075,.31,.43);
        if(hasScene>.5){vec3 scene=texture2D(sceneMap,clamp(uv+warp,vec2(.0),vec2(1.))).rgb;
          color=mix(color,scene*vec3(.35,.69,.96),.52);}
        gl_FragColor=vec4(color,alpha*edge);
      }`,{blending:T.NormalBlending,extra:{sceneMap:{value:this.refraction.texture},screen:{value:new T.Vector2(1,1)},hasScene:{value:0}}});
    domain.rotation.x=-Math.PI/2;domain.position.set(CENTER-cast.x,.131,center);domain.renderOrder=-3;
    const dark=new T.Mesh(new T.PlaneGeometry(15,11.7),luminous(0x021736,0,T.NormalBlending));
    dark.rotation.x=-Math.PI/2;dark.position.set(-cast.x,.11,-laneZ(cast.lane));dark.renderOrder=-6;
    const shadow=this.makeDecoy();shadow.wake.visible=false;shadow.sprite.material.color.setHex(0x6099c5);
    shadow.sprite.renderOrder=-2;shadow.sprite.material.depthTest=false;
    const cracks=rows.map(row=>{
      const fissure=crack();fissure.position.x=CENTER-cast.x;fissure.position.z=laneZ(row)-laneZ(cast.lane);
      this.world.bloom.mark(fissure);root.add(fissure);return fissure;
    });
    const floats=this.bubbles(52);floats.position.set(CENTER-cast.x,0,center);root.add(floats);
    const tendrils=rows.flatMap((row,i)=>[i%2?-1:1,i%2?1:-1].map(side=>{
      const beam=fieldMesh(new T.CylinderGeometry(.11,.52,1,18,1,true),`void main(){
        float water=pow(.5+.5*sin(q.x*58.+q.y*49.+t*29.),5.);
        gl_FragColor=vec4(mix(tint,vec3(.77,.98,1.),water),alpha*(.31+.60*water));}`,{color:0x24beff});
      root.add(beam);this.world.bloom.mark(beam);return {row,side,beam};
    }));
    const wave=[drawnSurge(depth),drawnSurge(depth)];
    for(const node of wave){node.renderOrder=7;this.world.bloom.mark(node);root.add(node);}
    const ringOut=ring(ICE,1,.022);
    root.add(dark,domain,shadow.root,ringOut);this.world.bloom.mark(ringOut);
    Object.assign(entry,{rows,center,domain,dark,shadow,cracks,floats,tendrils,wave,ringOut,undertow:new Map()});
  }

  animateCopy(entry,age,direction,scale,opacity){
    const {sprite}=entry,actors=this.world.actors,meta=actors.meta[SWIM];
    sprite.visible=Boolean(meta);
    if(!meta)return;
    actors.frame(sprite,SWIM,age*1260);
    sprite.quaternion.copy(this.world.camera.quaternion);
    sprite.scale.set(-direction*scale*meta.width/meta.height,scale,1);
    sprite.material.opacity=opacity;
  }

  drawHands(entry,u,actor,age,spec,pose){
    const grab=(entry.star===1||entry.star===3)?p(age,spec.surface,spec.hit)*(1-p(age,spec.hit+.06,spec.duration)):0;
    const adjust=u.star===5?(pose?.adjust??0):0;
    const handPower=Math.max(grab,adjust);
    const anchor=(x,y,z)=>entry.root.worldToLocal(actor.sprite.localToWorld(new T.Vector3(x,y,z)));
    for(const [index,{arm,palm}] of entry.hands.entries()){
      arm.visible=palm.visible=Boolean(actor)&&handPower>.13;
      if(!arm.visible)continue;
      const side=index*2-1;
      const shoulder=grab?new T.Vector3(u.direction*.16,.68+(pose?.lift??0),side*.17):anchor(.055+side*.143,.55,.08);
      const grip=grab?new T.Vector3(u.direction*(.40+grab*.36),.61+grab*.16,side*.26):anchor(
        (side<0?-.278:.055)+side*.105*(1-adjust),.713-.15*(1-adjust),.12);
      palm.scale.setScalar(grab?1:.58);
      lineBetween(arm,shoulder,grip,.75);palm.position.copy(grip);
    }
  }

  drawActor(entry,unit,time,reduced){
    const cast=unit.snorkelCast,age=cast?time-cast.start:time,spec=cast&&SNORKEL_SKILLS[cast.star];
    const pose=snorkelPose(unit,time);
    const {root,wake,pipe,dots}=entry;
    root.position.set(unit.x,0,laneZ(unit.lane));
    wake.material.uniforms.t.value=age;
    const actor=this.world.actors.entries.get(unit.id);
    const spout=pose?.spout&&actor?.sprite.visible;
    pipe.visible=Boolean(pose?.pipe||spout);
    pipe.position.set(unit.direction*.14,.03+Math.sin(age*14)*.035,0);
    pipe.scale.set(unit.direction,1,1);pipe.rotation.z=0;
    if(spout){
      const mount=actor.sprite.localToWorld(new T.Vector3(-.22,.54,.13));
      pipe.position.copy(root.worldToLocal(mount));
      pipe.scale.multiplyScalar(.72);pipe.rotation.z=-unit.direction*.36;
    }
    entry.spout=spout;
    let current=cast?.star===4?p(age,0,spec.fire)*(1-p(age,spec.fire+.12,spec.duration)):1;
    if(cast?.star===1||cast?.star===3)current=1-.76*p(age,spec.surface,spec.surface+.14);
    if(cast?.star===5)current=p(age,.14,.88)*(1-p(age,spec.converge,spec.collapse));
    wake.scale.setScalar(cast?.star===4?.44+current*.73:cast?.star===5?.78+current*1.60:.72);
    const clearSwim=cast?.star===5?p(age,spec.ghostIn,spec.ghostIn+.16)*(1-p(age,spec.ghostOut-.16,spec.ghostOut)):0;
    wake.material.uniforms.alpha.value=current*(reduced?.48:.83)*(1-clearSwim*.55);
    this.drawBubbles(dots,age,cast?.star===5?2.6:1.22,cast?.star===5?1.7:.59,cast?.star>=4?2.04:.69,current*.77,reduced);
    if(entry.decoys)entry.decoys.forEach((ghost,i)=>{
      const route=snorkelDecoyPosition(cast,i,time);
      ghost.root.visible=cast.decoys[i].active&&age>=spec.dive+.08&&age<spec.decoyEnd;
      if(!ghost.root.visible)return;
      ghost.root.position.set(route.x-unit.x,.03,route.z-laneZ(unit.lane));
      ghost.wake.material.uniforms.t.value=age;
      ghost.wake.material.uniforms.alpha.value=.45;
      this.animateCopy(ghost,age+i*.12,cast.direction,1.22,.78*(1-.49*route.phase));
    });
    if(entry.star===4){
      const power=p(age,spec.dive+.21,spec.fire)*(1-p(age,spec.fire,spec.fire+.16));
      const globe=entry.globe;
      globe.visible=power>.02;globe.position.set(cast.direction*.26,.34+power*.44,0);
      globe.scale.setScalar(.10+power*.54);globe.rotation.y=age*13;
      globe.material.uniforms.t.value=age;globe.material.uniforms.alpha.value=power;
      entry.glow.position.copy(globe.position);entry.glow.material.opacity=power*.65;
    }
    this.drawHands(entry,unit,actor,age,spec,pose);
    if(entry.domain)this.drawDomain(entry,cast,age,spec,reduced);
  }

  drawDomain(entry,cast,age,spec,reduced){
    const {root,domain,dark,shadow,cracks,floats,tendrils,wave,ringOut,globe,glow,center,undertow}=entry;
    const blast=snorkelBlastAt(spec);
    root.position.set(cast.x,0,laneZ(cast.lane));
    const live=p(age,spec.field-.16,spec.field+.37)*(1-p(age,spec.surface,spec.duration));
    domain.visible=live>.006;domain.material.uniforms.alpha.value=live*.89;domain.material.uniforms.t.value=age;
    dark.material.opacity=.55*p(age,.03,spec.field)*(1-p(age,spec.surface,spec.duration));
    const swim=p(age,spec.ghostIn,spec.ghostOut);
    shadow.root.visible=swim>0&&swim<1;
    const shadowSize=1.10*spec.ghostScale;
    shadow.root.position.set(CENTER-cast.x+cast.direction*(-4.8+swim*9.6),-.10+.12*Math.sin(swim*Math.PI),center+.29);
    this.animateCopy(shadow,age,cast.direction,shadowSize,.80*Math.sin(Math.PI*swim)**.58);
    shadow.sprite.rotateZ(-cast.direction*(1.52+.034*Math.sin(age*5)));
    shadow.sprite.position.set(0,-shadowSize*.51,0).applyQuaternion(shadow.sprite.quaternion);
    this.drawBubbles(floats,age,WIDTH*.53,1.58,2.43,live*.65,reduced);
    const affected=new Set(cast.affected);
    for(const [id,bubbles] of undertow)if(!affected.has(id)){
      releaseStage(bubbles);undertow.delete(id);
    }
    for(const id of affected){
      const actor=this.world.actors.entries.get(id);
      if(!actor?.root.visible||actor.data.hp<=0)continue;
      let bubbles=undertow.get(id);
      if(!bubbles){
        bubbles=this.bubbles(8);undertow.set(id,bubbles);root.add(bubbles);
        bubbles.scale.setScalar(.79);
      }
      bubbles.position.copy(actor.root.position).sub(root.position);
      this.drawBubbles(bubbles,age+id*.071,.49,.36,actor.height*1.30,live*.61,reduced);
    }
    for(const [i,fissure] of cracks.entries()){
      const pulses=spec.jets.map(at=>p(age,at-.08+i*spec.jetSpacing,at+.045+i*spec.jetSpacing)*
        (1-p(age,at+.08+i*spec.jetSpacing,at+.34+i*spec.jetSpacing)));
      fissure.material.uniforms.t.value=age;
      fissure.material.uniforms.alpha.value=Math.max(...pulses)*.95;
    }
    const gather=p(age,spec.converge,spec.collapse);
    const ballCenter=new T.Vector3(CENTER-cast.x,.77+1.48*Math.sin(gather*Math.PI*.76),center);
    const form=p(age,spec.converge,spec.converge+.26),implode=p(age,spec.collapse-.23,spec.collapse);
    const holdFade=1-p(age,blast,blast+.13);
    const size=T.MathUtils.lerp(.12+form*1.22,.24,implode);
    globe.visible=form>0&&holdFade>0;
    globe.position.copy(ballCenter);globe.scale.setScalar(size);
    globe.rotation.y=Math.min(age,spec.collapse)*17;
    globe.material.uniforms.t.value=Math.min(age,spec.collapse);globe.material.uniforms.alpha.value=form*holdFade;
    glow.position.copy(ballCenter);glow.scale.setScalar(1.4+size*2.2);glow.material.opacity=form*holdFade*(.48+.13*Math.sin(Math.min(age,spec.collapse)*40));
    for(const {row,side,beam} of tendrils){
      beam.visible=gather>0&&gather<1;
      if(!beam.visible)continue;
      const from=new T.Vector3(CENTER-cast.x+side*(2.8-gather*2.4),.30+.88*gather,laneZ(row)-laneZ(cast.lane));
      lineBetween(beam,from,ballCenter,.77+(1-gather)*.57);
      beam.material.uniforms.t.value=age;beam.material.uniforms.alpha.value=Math.sin(gather*Math.PI)*.86;
    }
    const surge=p(age,blast,blast+spec.surgeTime);
    wave.forEach((sheet,index)=>{
      sheet.visible=age>=blast&&surge<1;
      sheet.position.set(CENTER-cast.x+(index*2-1)*surge*WIDTH*.54,.12,center);
      sheet.rotation.y=index?0:Math.PI;
      sheet.scale.y=(reduced?.73:1.26)+Math.sin(surge*Math.PI)*.82;
      sheet.material.uniforms.t.value=age;sheet.material.uniforms.alpha.value=(1-surge)**.70*.92;
    });
    const primary=age<spec.converge;
    const pulse=primary?p(age,spec.field,spec.field+.61):surge;
    ringOut.visible=primary?age>=spec.field&&pulse<1:age>=blast&&surge<1;
    ringOut.position.set(primary?0:CENTER-cast.x,.184,primary?0:center);
    ringOut.scale.set(.25+pulse*(primary?3.01:6.2),.24+pulse*(primary?1.78:2.92),1);
    ringOut.material.opacity=(1-pulse)**1.2*.89;
  }

  drawShot(shot,time){
    let entry=this.shots.get(shot.id);
    const bubble=shot.kind==='bubble';
    if(!entry){
      const globe=waterGlobe(bubble?0x6ee3ff:0x1394e5,{shell:bubble});
      const wake=waterSpiral(bubble?1.0:2.6,bubble?.65:1.72),root=new T.Group();
      root.add(globe,wake);this.world.scene.add(root);
      this.world.bloom.mark(globe);
      this.shots.set(shot.id,entry={root,globe,wake});
    }
    const age=time-shot.start,t=p(time,shot.start,shot.until);
    entry.root.position.set(shot.x,0,laneZ(shot.lane));
    const size=bubble?.27+t*.12:.28+t*.57;
    entry.globe.position.set(0,bubble?.69+t*.16+.08*Math.sin(age*11):.36+size,0);
    const wearer=this.actors.get(shot.source);
    if(wearer?.spout&&age<.21){
      const outlet=this.world.scene.worldToLocal(wearer.pipe.localToWorld(new T.Vector3(.19,.39,0)));
      const blend=1-p(age,0,.21);
      entry.globe.position.addScaledVector(outlet.sub(entry.root.position).sub(entry.globe.position),blend);
    }
    entry.globe.scale.set(size*(bubble?1:1.14),size,size*(bubble?1:1.36));
    entry.globe.material.uniforms.t.value=age;
    entry.globe.rotation.set(age*.8,age*(bubble?1.1:11),-.17*Math.sin(age*5));
    entry.wake.material.uniforms.t.value=age;entry.wake.material.uniforms.alpha.value=bubble?.36:.8;
  }

  event(e,reduced){
    const pop=e.type==='snorkelDecoyHit'||e.type==='snorkelBubblePop'||e.type==='statusEnd'&&e.status==='suffocation';
    let params;
    if(pop||e.type==='snorkelAbsorb'||e.type==='snorkelWrap')params={color:ICE,life:.38,radius:pop?1.03:.59,rings:pop,count:reduced?5:19};
    else if(e.type==='snorkelSurface'&&e.star===5)
      params={color:AQUA,life:.22,radius:.83,jet:0,count:reduced?5:17};
    else if(e.type==='snorkelSurface'||e.type==='snorkelBite')
      params={color:AQUA,life:e.type==='snorkelBite'?.32:.48,radius:e.star===3?2.14:1.17,
        jet:e.type==='snorkelBite'?0:e.star===3?2.65:1.28,count:reduced?6:e.type==='snorkelBite'?12:26};
    else if(e.type==='snorkelPressureBlast')
      params={color:ICE,life:.56,radius:2.68,jet:2.7,blades:true,count:reduced?13:48};
    else if(e.type==='snorkelJet'){
      const spec=SNORKEL_SKILLS[5];
      for(const side of [-1,1])this.bursts.spawn({...e,id:e.id*37+e.lane*2+side,
        x:CENTER+side*(2.35+(e.row-1)*.62)+Math.sin(e.index*2.4+e.lane)*.48},
      {color:e.row===1?ICE:AQUA,jet:2.65+(2-e.row)*.33,radius:1.27,life:spec.jetSpacing*2.45,count:reduced?4:13});
      return;
    }else if(e.type==='snorkelBlast'){
      for(const [index,row] of limitRows(e.lane,SNORKEL_SKILLS[5].rows).entries()){
        this.bursts.spawn({...e,lane:row,x:CENTER+(index-1)*.82},{color:AQUA,jet:3.35,life:.46,radius:2.63,count:reduced?9:27});
      }
      params={color:ICE,life:.49,radius:5.5,count:reduced?13:48};
    }
    if(params)this.bursts.spawn(e,params);
  }

  update(b,reduced){
    const actors=new Set(),shots=new Set();
    for(const unit of b.units)if(unit.hp>0&&unit.type===SNORKEL&&(unit.snorkelCast||unit.reserveSubmerged)){
      actors.add(unit.id);
      let entry=this.actors.get(unit.id);
      if(entry&&entry.star!==(unit.snorkelCast?.star??0)){releaseStage(entry.root);entry=null;}
      this.drawActor(entry??this.create(unit),unit,b.time,reduced);
    }
    for(const shot of b.snorkelWater??[]){shots.add(shot.id);this.drawShot(shot,b.time);}
    for(const [id,entry] of this.actors)if(!actors.has(id)){releaseStage(entry.root);this.actors.delete(id);}
    for(const [id,entry] of this.shots)if(!shots.has(id)){releaseStage(entry.root);this.shots.delete(id);}
    this.bursts.update(b.time,reduced);
  }

  capture(renderer,scene,camera,reduced){
    const planes=[...this.actors.values()].flatMap(entry=>entry.domain?.visible?[entry.domain]:[]);
    if(!planes.length)return;
    for(const plane of planes)plane.material.uniforms.hasScene.value=reduced?0:1;
    if(reduced)return;
    renderer.getDrawingBufferSize(this.size);
    const width=Math.max(1,Math.round(this.size.x*.46)),height=Math.max(1,Math.round(this.size.y*.46));
    if(this.refraction.width!==width||this.refraction.height!==height)this.refraction.setSize(width,height);
    const previous=renderer.getRenderTarget();
    for(const plane of planes){
      plane.material.uniforms.screen.value.copy(this.size);
      plane.visible=false;
    }
    try{
      renderer.setRenderTarget(this.refraction);
      renderer.render(scene,camera);
    }finally{
      renderer.setRenderTarget(previous);
      for(const plane of planes)plane.visible=true;
    }
  }

  get lit(){return this.actors.size||this.shots.size||this.bursts.live.length;}
  clear(){for(const entry of [...this.actors.values(),...this.shots.values()])releaseStage(entry.root);this.actors.clear();this.shots.clear();this.bursts.clear();}
  dispose(){this.clear();this.bubbleGeometry.dispose();this.refraction.dispose();this.bursts.dispose();}
}

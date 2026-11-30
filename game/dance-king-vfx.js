import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {KING,concertPlatform,kingProgress as p} from './dance-king-skill.js';
import {makeGlow,ring} from './visuals.js';
import {TAU,StageBursts,fieldMesh,luminous,releaseStage} from './stage-effects.js';

const GOLD=0xffcb66,VIOLET=0xb56fff,BLUE=0x59a7ff,PINK=0xff7aca;
const BOARD=(cellX(0)+cellX(RULES.cols-1))*.5;
const BACKUP_CLIP='classic-backup-dancer-idle';
const COLOR_BEAMS=[0xb15cff,BLUE,PINK,GOLD,0x8cf8e9];
const rearOffset=x=>T.MathUtils.clamp(6.05-Math.abs(x),1.05,2.02);
const PHANTOM_DEPTH=-.51;

function sigil(radius){
  const object=fieldMesh(new T.PlaneGeometry(radius*2,radius*2),`void main(){
    vec2 uv=(q-.5)*2.;float r=length(uv),a=atan(uv.y,uv.x);
    float ring=pow(max(0.,1.-abs(r-.76)*23.),2.)+pow(max(0.,1.-abs(r-.49)*35.),2.);
    float rune=pow(.5+.5*sin(a*11.+t),6.)*smoothstep(.18,.8,r);
    float core=pow(max(0.,1.-r),3.);
    gl_FragColor=vec4(mix(tint,vec3(.90,.72,1.),ring*.75),alpha*(ring*.72+rune*.32+core*.46)*(1.-smoothstep(.90,1.,r)));}`,{color:VIOLET});
  object.rotation.x=-Math.PI/2;object.position.y=.12;return object;
}

function discoBall(){
  const globe=fieldMesh(new T.SphereGeometry(KING[5].concert.ballRadius,32,22),`void main(){
    vec2 cells=q*vec2(23.,13.);vec2 frame=fract(cells);vec2 id=floor(cells);
    float line=smoothstep(.02,.10,min(min(frame.x,1.-frame.x),min(frame.y,1.-frame.y)));
    float glint=.35+.65*pow(.5+.5*sin(id.x*2.84+id.y*1.13+t*7.),3.);
    vec3 blue=vec3(.20,.63,1.),rose=vec3(1.,.37,.84);
    vec3 color=mix(mix(tint,blue,.5+.5*sin(id.y*2.+t*3.)),rose,.60+.40*sin(id.x+t));
    vec3 chips=mix(color*.52,color*.79+glint*.28,line);
    gl_FragColor=vec4(chips,alpha*(.79+.21*line));}`,{color:VIOLET,blending:T.NormalBlending});
  globe.material.side=T.FrontSide;
  return globe;
}

function traceLight(root,start,end,tint,radius){
  const shape=new T.Mesh(new T.CylinderGeometry(radius*.50,radius,1,7,1,true),luminous(tint,.77));
  root.add(shape);aimLight(shape,start,end);return shape;
}

function aimLight(shape,start,end){
  const vector=end.clone().sub(start);
  shape.position.copy(start).addScaledVector(vector,.5);
  shape.scale.y=Math.max(.001,vector.length());
  shape.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),vector.normalize());
}

function saluteRig(){
  const root=new T.Group(),shapes=new T.Group();
  root.matrixAutoUpdate=false;root.visible=false;root.add(shapes);
  const plate=(geometry,color,x,y,z)=>{
    const mesh=new T.Mesh(geometry,luminous(color,1,T.NormalBlending));
    mesh.material.depthTest=false;mesh.renderOrder=23;mesh.position.set(x,y,z);
    return mesh;
  };
  const segment=(edge,fill,width)=>{
    const group=new T.Group();
    group.add(plate(new T.PlaneGeometry(1.12,width),edge,0,0,0),
      plate(new T.PlaneGeometry(1,width*.64),fill,0,0,.004));
    return group;
  };
  const sleeve=segment(0x260d21,0xbd2938,.099),forearm=segment(0x242731,0x9aaf78,.065);
  const pointArm=segment(0x242731,0xa7be87,.071);
  const point=new T.Group();
  const outline=new T.Shape();
  outline.moveTo(-.047,-.019);outline.lineTo(-.054,.036);outline.lineTo(-.052,.114);
  outline.quadraticCurveTo(-.036,.142,-.015,.122);outline.lineTo(-.008,.048);
  outline.quadraticCurveTo(.018,.068,.040,.040);outline.lineTo(.053,.001);
  outline.quadraticCurveTo(.040,-.044,-.024,-.041);outline.closePath();
  const silhouette=new T.ShapeGeometry(outline);
  const edge=plate(silhouette,0x222333,0,0,.004);
  const glove=plate(silhouette,0xf3eed8,0,0,.009);glove.scale.set(.73,.86,1);
  point.add(edge,glove,plate(new T.PlaneGeometry(.043,.010),0x897f70,.014,.026,.013));
  const grip=new T.Group();
  for(const [x,y,width] of [[.013,0,.066],[-.023,.023,.069],[-.024,-.013,.057]]){
    const finger=plate(new T.CircleGeometry(1,12),0x262738,x,y,.012);
    finger.scale.set(width*.62,.024,1);
    const face=plate(new T.CircleGeometry(1,12),0xe8e6cd,x-.004,y+.004,.016);
    face.scale.set(width*.48,.014,1);
    grip.add(finger,face);
  }
  const lenses=new T.Group();
  for(const x of [-.17,.053]){
    const rim=plate(new T.CircleGeometry(1,18),0xe6af6a,x,.744,0);
    const lens=plate(new T.CircleGeometry(1,18),0x1a1228,x,.744,.006);
    const shine=plate(new T.PlaneGeometry(.071,.008),0xfce7bd,x-.015,.760,.012);
    rim.scale.set(.097,.039,1);lens.scale.set(.084,.029,1);shine.rotation.z=.11;
    lenses.add(rim,lens,shine);
  }
  lenses.add(plate(new T.PlaneGeometry(.072,.013),0xd8a476,-.059,.752,.002));
  shapes.add(sleeve,forearm,pointArm,point,lenses,grip);
  return {root,sleeve,forearm,pointArm,point,lenses,grip};
}

function poseSalute(entry,source,amount){
  const {root,sleeve,forearm,pointArm,point,lenses,grip}=entry.salute;
  root.visible=Boolean(source?.visible)&&amount>.14;
  if(!root.visible)return;
  source.updateWorldMatrix(true,false);entry.root.updateWorldMatrix(true,false);
  root.matrix.copy(entry.root.matrixWorld).invert().multiply(source.matrixWorld);root.matrixWorldNeedsUpdate=true;
  const raised=T.MathUtils.smoothstep(amount,.14,.96);
  const shoulder=new T.Vector2(.278,.555);
  const elbow=new T.Vector2(.29+.150*raised,.44+.164*raised);
  const wrist=new T.Vector2(.29-.124*raised,.344+.393*raised);
  const pose=(arm,from,to,z)=>{
    arm.position.set((from.x+to.x)*.5,(from.y+to.y)*.5,z);
    arm.rotation.z=Math.atan2(to.y-from.y,to.x-from.x);
    arm.scale.x=from.distanceTo(to);
  };
  pose(sleeve,shoulder,elbow,.042);pose(forearm,elbow,wrist,.059);
  lenses.position.z=.078;
  grip.position.set(wrist.x,wrist.y,.092);grip.rotation.z=.34*raised;
  pointArm.visible=point.visible=amount>.77;
  const reach=T.MathUtils.smoothstep(amount,.77,1);
  const pointingWrist=new T.Vector2(-.41-.070*reach,.870+.111*reach);
  pose(pointArm,new T.Vector2(-.362,.757),pointingWrist,.057);
  point.position.set(pointingWrist.x,pointingWrist.y,.078);point.rotation.z=.13;
}

export class DanceKingVFX{
  entries=new Map();
  constructor(world){
    this.world=world;this.bursts=new StageBursts(world);
    this.glove=new T.TextureLoader().load(new URL('./assets/character-catalog/classic-zombies/dance-king-glove.png',import.meta.url).href);
    this.glove.colorSpace=T.SRGBColorSpace;
  }

  create(cast,u){
    const root=new T.Group();root.position.set(cast.x,0,laneZ(cast.lane));
    const entry={root,star:cast.star};
    if(cast.star===1){
      entry.circles=cast.targets.map(tile=>{
        const light=sigil(.71),edge=ring(0xc070ff,.58,.026);
        const group=new T.Group();group.position.set(cellX(tile.col)-cast.x,0,laneZ(tile.lane)-laneZ(cast.lane));
        edge.position.y=.151;group.add(light,edge);root.add(group);this.world.bloom.mark(light);
        return {light,edge,group};
      });
    }
    if(cast.star===2){
      entry.rings=Array.from({length:3},(_,i)=>{
        const wave=ring(i%2?0xffae4f:0xffe687,1,.045);wave.position.y=.13+i*.015;
        root.add(wave);this.world.bloom.mark(wave);return wave;
      });
    }
    if(cast.star===3||cast.star===5){
      entry.ball=discoBall();entry.halo=makeGlow(this.world.glow,VIOLET,2.6,.7);
      root.add(entry.ball,entry.halo);this.world.bloom.mark(entry.halo);
      entry.beams=cast.rows.map((_,i)=>{
        const light=traceLight(root,new T.Vector3(0,2,0),new T.Vector3(2,.1,0),COLOR_BEAMS[i],.13);
        this.world.bloom.mark(light);return light;
      });
    }
    if(cast.star===4){
      entry.circle=sigil(2.7);root.add(entry.circle);this.world.bloom.mark(entry.circle);
      entry.souls=cast.targets.map(()=>{
        const geo=new T.PlaneGeometry(1,1);geo.translate(0,.5,0);
        const node=new T.Mesh(geo,luminous(0xdf95ff,.8,T.NormalBlending));
        node.material.alphaTest=.045;
        const glow=makeGlow(this.world.glow,VIOLET,1.5,.36);glow.position.y=.68;
        const group=new T.Group();group.add(node,glow);root.add(group);this.world.bloom.mark(glow);
        return {node,group,glow};
      });
      this.world.actors.ensureCatalogPack('classic-backup-dancer');
    }
    if(cast.star===5)this.makeConcert(entry,cast);
    if(cast.star===4){
      const glasses=new T.Group();
      for(const x of [-.053,.051]){
        const lens=new T.Mesh(new T.CircleGeometry(1,12),luminous(0x182039,1,T.NormalBlending));
        lens.scale.set(.071,.039,1);lens.position.x=x;glasses.add(lens);
        const flash=new T.Mesh(new T.PlaneGeometry(.079,.012),luminous(GOLD,.85));
        flash.position.set(x,.012,.004);flash.rotation.z=-.23;glasses.add(flash);
      }
      const glove=new T.Mesh(new T.PlaneGeometry(.13,.11),new T.MeshBasicMaterial({map:this.glove,
        transparent:true,alphaTest:.08,depthWrite:false,toneMapped:false,side:T.DoubleSide}));
      glove.renderOrder=9;glove.rotation.z=.39;glasses.add(glove);
      root.add(glasses);entry.glasses=glasses;entry.glove=glove;
    }
    this.world.scene.add(root);this.entries.set(u.id,entry);return entry;
  }

  makeConcert(entry,cast){
    const {root}=entry;
    const depth=cast.rows.length*RULES.laneGap,width=RULES.cols*RULES.cell;
    entry.dark=new T.Mesh(new T.PlaneGeometry(16,12.8),luminous(0x0a031c,0,T.NormalBlending));
    entry.dark.rotation.x=-Math.PI/2;entry.dark.position.set(-cast.x,.100,-laneZ(cast.lane));
    entry.dark.renderOrder=-5;
    const floor=fieldMesh(new T.PlaneGeometry(width,depth),`void main(){
      vec2 id=q*vec2(28.,10.); vec2 cell=abs(fract(id)-.5);
      float frame=smoothstep(.44,.493,max(cell.x,cell.y));
      float bands=.5+.5*sin(floor(id.x)*1.19+floor(id.y)*.98-t*9.);
      float wall=smoothstep(.46,.50,max(abs(q.x-.5),abs(q.y-.5)));
      vec3 color=mix(vec3(.28,.08,.96),vec3(.89,.18,.55),bands);
      color=mix(color,vec3(.98,.72,.30),wall*.77);
      gl_FragColor=vec4(color,alpha*(.12+frame*.64+bands*.42+wall*.42));}`,{color:VIOLET});
    floor.rotation.x=-Math.PI/2;floor.position.set(BOARD-cast.x,.126,laneZ((cast.rows[0]+cast.rows.at(-1))*.5)-laneZ(cast.lane));
    floor.renderOrder=-4;
    const origin=(cast.x-BOARD)/width+.5;
    const lasers=cast.rows.map((row,i)=>{
      const lane=fieldMesh(new T.PlaneGeometry(width,.31),`void main(){
        float distance=(q.x-${origin.toFixed(4)})*${cast.direction.toFixed(1)};
        float head=1.-smoothstep(.018,.13,abs(distance-t));
        float trail=step(0.,distance)*(1.-smoothstep(t-.16,t+.04,distance));
        float core=exp(-abs(q.y-.5)*10.);
        gl_FragColor=vec4(mix(tint,vec3(1.,.96,.91),head*.45),alpha*(head+trail*.76)*core);}`,{color:COLOR_BEAMS[i]});
      lane.rotation.x=-Math.PI/2;lane.position.set(BOARD-cast.x,.17,laneZ(row)-laneZ(cast.lane));
      root.add(lane);this.world.bloom.mark(lane);return lane;
    });
    const platform=new T.Group();
    const base=new T.Mesh(new T.CylinderGeometry(1.79,2.08,.27,42),luminous(0x5924a1,.86,T.NormalBlending));
    const trim=ring(GOLD,1.81,.047),inset=ring(VIOLET,1.57,.034);
    trim.position.y=.15;inset.position.y=.16;platform.add(base,trim,inset);
    base.renderOrder=-2;trim.renderOrder=inset.renderOrder=-1;
    const parts=Array.from({length:35},(_,i)=>{
      const dot=new T.Mesh(new T.BoxGeometry(.11,1,.11),luminous(i%3===0?GOLD:VIOLET,.82));
      dot.position.x=(i%7-3)*width/7;
      dot.position.z=laneZ(cast.rows[Math.floor(i/7)])-laneZ((cast.rows[0]+cast.rows.at(-1))*.5);
      this.world.bloom.mark(dot);return dot;
    });
    const eq=new T.Group();eq.position.copy(floor.position);eq.add(...parts);
    const lights=Array.from({length:5},(_,i)=>{
      const spot=fieldMesh(new T.CylinderGeometry(.05,.98,5.25,28,1,true),`void main(){
        float bars=.36+.59*sin(q.x*59.+q.y*23.-t*2.);
        gl_FragColor=vec4(tint,alpha*(.29+bars*.46)*(1.-q.y*.72));}`,{color:i%2?GOLD:VIOLET});
      spot.position.set(BOARD-cast.x+(i-2)*1.86,2.70,laneZ(cast.rows[i])-laneZ(cast.lane));
      spot.rotation.z=(2-i)*.13;this.world.bloom.mark(spot);return spot;
    });
    const phantomGeo=new T.PlaneGeometry(1,1);phantomGeo.translate(0,.5,0);
    const phantom=new T.Mesh(phantomGeo,luminous(0xffce66,.68,T.NormalBlending));
    phantom.material.alphaTest=.045;phantom.renderOrder=1;
    phantom.material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        float shade = dot(diffuseColor.rgb, vec3(.46,.43,.11));
        diffuseColor.rgb = mix(vec3(.34,.13,.025),vec3(1.,.83,.42),smoothstep(.025,.67,shade));`);
    };
    const golden=makeGlow(this.world.glow,GOLD,3.95,.44);
    const fallTrail=fieldMesh(new T.CylinderGeometry(.22,.83,1,24,1,true),`void main(){
      float strand=pow(.5+.5*sin(q.x*87.+q.y*16.-t*42.),5.);
      float edge=pow(1.-q.y,2.);
      gl_FragColor=vec4(mix(tint,vec3(.97,.82,1.),strand*.64),alpha*edge*(.13+.87*strand));}`,{color:VIOLET});
    const landingRing=ring(0xffe8a5,1,.028);
    const salute=saluteRig();
    root.add(entry.dark,floor,platform,eq,...lights,phantom,golden);
    root.add(fallTrail,landingRing,salute.root);
    for(const node of [floor,trim,inset,golden,fallTrail,landingRing])this.world.bloom.mark(node);
    Object.assign(entry,{floor,platform,platformEdges:[trim,inset],parts,lights,phantom,golden,lasers,fallTrail,landingRing,salute});
  }

  drawBall(entry,cast,age,spec,reduced){
    const concert=cast.star===5,rise=p(age,0,concert?.96:.48);
    if(concert){
      const cue=spec.concert,{deck}=concertPlatform(age);
      const fall=p(age,spec.drop,spec.blast),impact=p(age,spec.blast,spec.blast+cue.impactHold);
      const size=1.12+rise*.58+p(age,spec.solo,spec.drop)*.32;
      const squash=Math.sin(Math.PI*impact),heightScale=size*(1-.25*squash);
      const touch=deck+cue.ballRadius*heightScale;
      const ceiling=3.46+Math.min(0,laneZ(cast.lane))*.40;
      const high=Math.max(touch+.83,ceiling)*(reduced?.92:1);
      const height=T.MathUtils.lerp(T.MathUtils.lerp(touch,high,rise),touch,fall**2);
      entry.ball.position.set(cast.direction*cue.landingX,height,cue.landingZ);
      entry.ball.rotation.set(.13,age*8,age*.19);
      entry.ball.scale.set(size*(1+.16*squash),heightScale,size*(1+.16*squash));
      entry.ball.visible=age<spec.blast+cue.impactHold;
      entry.ball.material.uniforms.alpha.value=rise*.98*(1-impact);
      const trail=entry.fallTrail,reach=(.52+fall*1.65)*(reduced?.71:1);
      trail.visible=fall>0&&impact<1&&age<spec.blast+cue.impactHold;
      trail.position.set(entry.ball.position.x,height+cue.ballRadius*heightScale+reach*.30,cue.landingZ);
      trail.scale.y=reach;
      trail.material.uniforms.t.value=age;
      trail.material.uniforms.alpha.value=fall**.72*(1-impact)*.87;
      const marker=entry.landingRing;
      marker.visible=age>=spec.drop&&age<spec.blast;
      marker.position.set(entry.ball.position.x,deck+.024,cue.landingZ);
      marker.scale.setScalar(1.41-.71*fall);
      marker.material.opacity=fall*.76;
    }else{
      entry.ball.position.set(0,(.39+2.08*rise)*(reduced?.62:1),0);
      entry.ball.rotation.set(.13,TAU*2*p(age,spec.in,spec.in+spec.spin),age*.19);
      entry.ball.scale.setScalar(.72+rise*.28);
      entry.ball.visible=age<spec.duration-.14;
      entry.ball.material.uniforms.alpha.value=rise*.98;
    }
    entry.ball.material.uniforms.t.value=age;
    entry.halo.position.copy(entry.ball.position);
    entry.halo.material.opacity=(entry.ball.visible?entry.ball.material.uniforms.alpha.value:0)*(concert?.29:.45);
    entry.halo.scale.setScalar(concert?3.1+rise*1.24:1.68+rise*.63);
    const sweep=concert?age>=spec.laser-.17&&age<spec.spectrum[0]:age>=spec.in&&age<spec.in+spec.spin;
    entry.beams.forEach((beam,i)=>{
      beam.visible=sweep;
      if(!sweep)return;
      const x=concert?T.MathUtils.lerp(cast.x,cellX(cast.direction<0?0:RULES.cols-1),p(age,spec.laser-.16,spec.laser+.46)):
        BOARD+Math.sin(age*11+i*2.05)*(RULES.cols*RULES.cell*.46);
      const impact=new T.Vector3(x-cast.x,.17,laneZ(cast.rows[i])-laneZ(cast.lane));
      aimLight(beam,entry.ball.position,impact);
      beam.material.opacity=(.44+.34*Math.sin(age*15+i)**2)*(reduced?.70:1);
    });
  }

  drawSouls(entry,cast,age,spec,reduced){
    entry.circle.rotation.z=-age*1.9;
    entry.circle.material.uniforms.t.value=age;entry.circle.material.uniforms.alpha.value=.81*p(age,0,.46)*(1-p(age,spec.revive,spec.duration));
    const raised=p(age,spec.raise,spec.orbit),orbit=p(age,spec.orbit,spec.return),rest=p(age,spec.return,spec.revive);
    const actors=this.world.actors;
    entry.souls.forEach((soul,i)=>{
      const tile=cast.targets[i],sx=tile.x-cast.x,sz=laneZ(tile.lane)-laneZ(cast.lane);
      soul.group.visible=age>=spec.raise&&age<spec.revive;
      soul.node.visible=Boolean(actors.meta[BACKUP_CLIP]);
      if(!soul.group.visible)return;
      const angle=i*TAU/Math.max(1,cast.targets.length)-orbit*TAU;
      const x=T.MathUtils.lerp(T.MathUtils.lerp(sx,Math.cos(angle)*1.76,raised),sx,rest);
      const z=T.MathUtils.lerp(T.MathUtils.lerp(sz,Math.sin(angle)*1.23,raised),sz,rest);
      soul.group.position.set(x,.14+(reduced?.37:.69)*raised*(1-.80*rest),z);
      const meta=actors.meta[BACKUP_CLIP];
      if(meta){
        actors.frame(soul.node,BACKUP_CLIP,age*710);
        soul.node.scale.set(-cast.direction*1.12*meta.width/meta.height,1.12,1);
      }
      soul.node.quaternion.copy(this.world.camera.quaternion);soul.node.rotateZ(.16*Math.sin(angle));
      soul.node.material.opacity=.83*raised*(1-rest*.27);
      soul.glow.material.opacity=.52*raised;
    });
  }

  drawConcert(entry,cast,actor,age,spec,reduced){
    const {rise:open,y}=concertPlatform(age),cue=spec.concert;
    const shatter=p(age,spec.blast+.19,spec.blast+.58);
    const dim=1-.93*p(age,spec.blast+.33,cue.bow);
    const impactContrast=p(age,spec.drop-.09,spec.blast-.08);
    entry.dark.material.opacity=.88*open;
    entry.floor.material.uniforms.t.value=age;
    entry.floor.material.uniforms.alpha.value=.77*open*dim*(1-.48*impactContrast);
    const firing=p(age,spec.laser-.14,spec.laser+.55);
    for(const laser of entry.lasers){
      laser.visible=firing>0&&firing<1;
      laser.material.uniforms.t.value=firing*.84;
      laser.material.uniforms.alpha.value=(1-firing**3)*.87;
    }
    entry.platform.position.y=y;
    entry.platform.scale.set(.37+.63*open,Math.max(.01,open),.37+.63*open);
    entry.platform.rotation.y=age*.65;
    for(const edge of entry.platformEdges)edge.material.opacity=.75*(.28+.72*dim);
    entry.lights.forEach((spot,i)=>{
      spot.material.uniforms.t.value=age+i*.7;
      spot.material.uniforms.alpha.value=open*(reduced?.26:.60)*dim*(1-.77*impactContrast);
      spot.rotation.x=Math.sin(age*2+i)*.095;
    });
    const power=age>=spec.spectrum[0]-.10&&age<spec.solo+.20?1:.28;
    entry.parts.forEach((bar,i)=>{
      const band=.15+.85*Math.abs(Math.sin(age*(5.5+power*8)+i*.67));
      bar.scale.y=(.11+band*power*1.36)*open;
      bar.position.y=bar.scale.y*.51;
      bar.material.opacity=open*(.22+power*.70)*dim;
    });
    const source=actor?.sprite;
    entry.phantom.visible=Boolean(source?.material.map)&&age>.57&&shatter<1;
    if(entry.phantom.visible){
      entry.phantom.material.map=source.material.map;
      entry.phantom.geometry.attributes.uv.array.set(source.geometry.attributes.uv.array);
      entry.phantom.geometry.attributes.uv.needsUpdate=true;
      entry.phantom.scale.copy(source.scale).multiplyScalar(3);
      entry.phantom.quaternion.copy(source.quaternion);
      entry.phantom.position.set(-cast.direction*rearOffset(cast.x)+source.position.x*.58,source.position.y*.14-.28,PHANTOM_DEPTH);
      entry.phantom.material.opacity=.72*p(age,.57,.98)*(1-shatter);
    }
    entry.golden.position.copy(entry.phantom.position);entry.golden.position.y+=1.67;
    entry.golden.material.opacity=.42*p(age,.57,.98)*(1-shatter);
    poseSalute(entry,source,p(age,cue.bow,cue.bowReady));
  }

  draw(entry,u,b,reduced){
    const cast=u.kingCast,spec=KING[cast.star],age=b.time-cast.start,actor=this.world.actors.entries.get(u.id);
    if(entry.circles)entry.circles.forEach(({light,edge,group},i)=>{
      const fire=spec.calls[i],pulse=p(age,fire-.46,fire)*(1-p(age,fire,fire+.35));
      group.rotation.y=-age*3;
      light.material.uniforms.t.value=age;light.material.uniforms.alpha.value=pulse*.85;
      edge.material.opacity=pulse*.93;edge.scale.setScalar(.64+pulse*.40);
    });
    if(entry.rings)entry.rings.forEach((ring,i)=>{
      const start=spec.command-.2+i*.14;
      const t=p(age,start,start+.52);ring.visible=age>=start&&t<1;
      ring.scale.set(1.24+t*3.1,.82+t*1.97,1);
      ring.material.opacity=(1-t)**1.5;
    });
    if(entry.ball)this.drawBall(entry,cast,age,spec,reduced);
    if(entry.souls)this.drawSouls(entry,cast,age,spec,reduced);
    if(entry.floor)this.drawConcert(entry,cast,actor,age,spec,reduced);
    if(entry.glasses){
      const source=actor?.sprite;
      entry.glasses.visible=Boolean(source?.visible)&&age<.72;
      if(entry.glasses.visible){
        const anchor=source.localToWorld(new T.Vector3(-.12,.79,.063));
        entry.glasses.position.copy(entry.root.worldToLocal(anchor));
        entry.glasses.quaternion.copy(this.world.camera.quaternion);
        const t=p(age,0,.35);
        entry.glove.position.set(cast.direction*(.11+(1-t)*.14),.022-.13*(1-t),.027);
      }
    }
  }

  event(e,reduced){
    const type=e.type;
    if(type==='kingSummoned'||type==='kingRevive'){
      this.bursts.spawn(e,{color:VIOLET,radius:type==='kingRevive'?2.06:1.25,jet:type==='kingRevive'?2.7:.0,notes:true,dirt:true,
        lightning:type==='kingRevive',count:reduced?9:29});
    }else if(type==='kingCommand'||type==='kingDisco'||type==='kingSpectrum'){
      const rows=type==='kingSpectrum'?e.rows:[e.lane];
      rows.forEach((row,i)=>this.bursts.spawn({...e,lane:row,x:e.x+Math.sin((i+1)*(e.index??1))*.9},
        {color:type==='kingCommand'?GOLD:COLOR_BEAMS[(i+(e.index??0))%COLOR_BEAMS.length],radius:type==='kingCommand'?2.6:1.83,
          jet:type==='kingSpectrum'?2.75:0,life:.51,count:reduced?6:19,notes:true,rings:type!=='kingCommand'}));
    }else if(type==='kingBlast'){
      const spec=KING[5],cue=spec.concert,deck=concertPlatform(spec.blast).deck;
      this.bursts.spawn({...e,x:e.x+e.direction*cue.landingX},
        {height:deck,depth:cue.landingZ,color:0xffe098,radius:3.05,life:cue.impactLife,notes:true,count:reduced?12:45});
      const lastX=e.x+e.direction*(1.05+.61*(e.rows.length-1));
      const spread=lastX>=cellX(0)&&lastX<=cellX(RULES.cols-1)?e.direction:-e.direction;
      e.rows.forEach((row,i)=>{
        const x=T.MathUtils.clamp(e.x+spread*(1.05+i*.61),cellX(0),cellX(RULES.cols-1));
        this.bursts.spawn({...e,id:e.id+i*51,lane:row,at:e.at+cue.columnDelay+i*cue.columnGap,x},
          {color:i%2?VIOLET:GOLD,radius:1.55,jet:3.46+i*.13,life:cue.columnLife,notes:true,lightning:true,count:reduced?8:23});
      });
      this.bursts.spawn({...e,at:e.at+.38,x:e.x-e.direction*rearOffset(e.x)},
        {color:GOLD,radius:1.29,life:.19,notes:true,count:reduced?4:13,rings:false,height:1.10,depth:PHANTOM_DEPTH});
    }
  }

  slowMotion(b){
    const {blast,slowMotion}=KING[5];
    return b.units.some(u=>u.kingCast?.star===5&&b.time-u.kingCast.start>=blast&&b.time-u.kingCast.start<blast+slowMotion)?.34:1;
  }

  update(b,reduced){
    const live=new Set();
    for(const u of b.units)if(u.kingCast){
      live.add(u.id);let e=this.entries.get(u.id);
      if(e&&e.star!==u.kingCast.star){releaseStage(e.root);e=null;}
      this.draw(e??this.create(u.kingCast,u),u,b,reduced);
    }
    for(const [id,e] of this.entries)if(!live.has(id)){releaseStage(e.root);this.entries.delete(id);}
    this.bursts.update(b.time,reduced);
  }

  get lit(){return this.entries.size||this.bursts.live.length;}
  clear(){for(const entry of this.entries.values())releaseStage(entry.root);this.entries.clear();this.bursts.clear();}
  dispose(){this.clear();this.glove.dispose();this.bursts.dispose();}
}

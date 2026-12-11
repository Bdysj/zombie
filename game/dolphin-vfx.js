import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {DOLPHIN,dolphinOrbit,dolphinPhantomPosition,dolphinProgress as p} from './dolphin-skill.js';
import {riderPose} from './rider-and-king-pose.js';
import {makeGlow,ring} from './visuals.js';
import {TAU,StageBursts,fieldMesh,luminous,releaseStage} from './stage-effects.js';

const BLUE=0x407cff,AQUA=0x4adfff,ICE=0xcafaff;
const CENTER=(cellX(0)+cellX(RULES.cols-1))*.5;
const DOTS=36;

function foam(w,d){
  const mesh=fieldMesh(new T.PlaneGeometry(w,d),`void main(){
    vec2 v=(q-.5)*vec2(2.,2.);float r=length(v);float g=1.-smoothstep(.60,1.,r);
    float a=atan(v.y,v.x);float ribs=pow(.5+.5*sin(r*53.-a*3.+t*12.),5.);
    float glint=pow(.5+.5*sin(v.x*240.+v.y*158.+t*7.),12.);
    gl_FragColor=vec4(mix(tint,vec3(.55,.92,1.),ribs),alpha*g*(.18+ribs*.58+glint*.15));}`,{color:AQUA});
  mesh.rotation.x=-Math.PI/2;return mesh;
}

function dorsal(){
  const outline=new T.Shape();outline.moveTo(-.42,0);outline.bezierCurveTo(-.18,.083,-.01,.52,.34,.46);
  outline.bezierCurveTo(.14,.27,.18,.11,.48,0);outline.lineTo(-.42,0);
  const root=new T.Group();
  const fin=new T.Mesh(new T.ShapeGeometry(outline),luminous(0x0b5f95,1,T.NormalBlending));fin.renderOrder=4;
  const edge=new T.Line(new T.BufferGeometry().setFromPoints(outline.getPoints(24)),new T.LineBasicMaterial({color:0x80f8ff,
    transparent:true,depthWrite:false,toneMapped:false}));edge.position.z=.008;edge.renderOrder=5;
  root.add(fin,edge);return root;
}

function breakerGeometry(depth,direction){
  const vertices=[],uv=[],indices=[],span=30,height=11;
  for(let y=0;y<=height;y++)for(let x=0;x<=span;x++){
    const u=x/span,v=y/height,z=(u-.5)*depth;
    const roll=-.92*(1-v)**1.23+.31*Math.sin(v*Math.PI*.85)+.12*Math.sin(u*TAU*1.5)*v;
    const crest=.92+.19*Math.sin(u*TAU*1.47)+.10*Math.sin(u*TAU*3.1);
    vertices.push(direction*roll,.05+crest*Math.sin(v*Math.PI*.55),z);
    uv.push(u,v);
    if(x===span||y===height)continue;
    const a=y*(span+1)+x,b=a+span+1;
    indices.push(a,a+1,b,a+1,b+1,b);
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);return geo;
}

// Procedural 3D water-dolphin body (faces +X), shared by all phantoms.
function dolphinGeometries(){
  const body=new T.SphereGeometry(1,24,16);
  const beak=new T.ConeGeometry(1,1,14);beak.rotateZ(-Math.PI/2);
  const fin=new T.ConeGeometry(1,1,10);
  const fluke=new T.SphereGeometry(1,12,8);
  return {body,beak,fin,fluke};
}

const WATER_VERTEX=`varying vec3 vN;varying vec3 vP;
  void main(){vN=normalize(normalMatrix*normal);vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;}`;
const WATER_FRAGMENT=`varying vec3 vN;varying vec3 vP;uniform float t,alpha;uniform vec3 tint;
  void main(){float fres=pow(1.-abs(vN.z),2.);
  float current=pow(.5+.5*sin(vP.x*9.+vP.y*7.+vP.z*5.+t*12.),3.);
  vec3 light=mix(tint,vec3(.80,.98,1.),clamp(fres*.85+current*.35,0.,1.));
  gl_FragColor=vec4(light,alpha*(.38+.62*max(fres,current)));}`;

export class DolphinVFX{
  actors=new Map();
  waters=new Map();
  dummy=new T.Object3D();
  constructor(world){
    this.world=world;this.bursts=new StageBursts(world);
    this.droplet=new T.IcosahedronGeometry(1,0);
    this.dolphin=dolphinGeometries();
  }

  // 3D translucent water dolphin. The Group carries `.material` (shared ShaderMaterial with
  // t/alpha/tint uniforms) so drawGhost/releaseStage keep working as before.
  phantom(){
    const material=new T.ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,blending:T.NormalBlending,
      uniforms:{t:{value:0},alpha:{value:0},tint:{value:new T.Color(0x1977f2)}},
      vertexShader:WATER_VERTEX,fragmentShader:WATER_FRAGMENT});
    const root=new T.Group(),g=this.dolphin;
    const add=(geo,pos,scale,rot=[0,0,0])=>{
      const m=new T.Mesh(geo,material);m.position.set(...pos);m.scale.set(...scale);m.rotation.set(...rot);
      m.userData.borrowedGeometry=true;root.add(m);return m;
    };
    add(g.body,[0,0,0],[.6,.22,.22]);
    add(g.body,[.36,.06,0],[.24,.17,.17]);
    add(g.beak,[.68,.02,0],[.2,.07,.07]);
    add(g.fin,[-.05,.27,0],[.09,.22,.035],[0,0,.55]);
    for(const s of [-1,1])add(g.fin,[.2,-.12,s*.17],[.06,.16,.025],[s*.9,0,2.2]);
    add(g.body,[-.56,.02,0],[.14,.09,.09]);
    for(const s of [-1,1])add(g.fluke,[-.74,.05,s*.12],[.13,.03,.11],[0,s*.5,.25]);
    root.material=material;
    return root;
  }

  droplets(){
    const dots=new T.InstancedMesh(this.droplet,luminous(0xcceeff,.82),DOTS);
    dots.userData.borrowedGeometry=true;dots.frustumCulled=false;return dots;
  }

  swirlDots(dots,age,radius,height,power,reduced,travel=0){
    dots.count=reduced?12:DOTS;
    dots.material.opacity=power;
    for(let i=0;i<dots.count;i++){
      const flow=(i*.173+age*(travel?.72:.99))%1,a=i*2.39-age*6.6,r=radius*(.30+.70*flow);
      this.dummy.position.set(Math.cos(a)*r+(1-flow)*travel,.07+flow*height,Math.sin(a)*r*.89);
      this.dummy.scale.set(.031+flow*.045,.057+(1-flow)*.098,.035+flow*.021);
      this.dummy.rotation.set(a,age+i,age*5);
      this.dummy.updateMatrix();dots.setMatrixAt(i,this.dummy.matrix);
    }
    dots.instanceMatrix.needsUpdate=true;
  }

  createActor(unit){
    const root=new T.Group(),wake=foam(2.95,1.76),trail=this.droplets();
    wake.position.y=.119;root.add(wake,trail);
    const fins=unit.dolphinCast.star===3?dorsal():null;
    if(fins)root.add(fins);
    let spectacle=null;
    if(unit.dolphinCast.star===5){
      const night=new T.Mesh(new T.PlaneGeometry(15.5,12.7),luminous(0x040f36,0,T.NormalBlending));
      night.rotation.x=-Math.PI/2;night.position.y=.096;root.add(night);
      const cyclone=fieldMesh(new T.CylinderGeometry(1.65,.57,3.55,42,1,true),`void main(){
        float streak=pow(.5+.5*sin(q.x*58.+q.y*35.+t*10.),7.);
        float fade=smoothstep(0.,.12,q.y)*(1.-smoothstep(.80,1.,q.y));
        gl_FragColor=vec4(mix(tint,vec3(.58,.94,1.),streak),alpha*fade*(.10+streak*.51));}`,{color:BLUE});
      cyclone.position.y=1.79;root.add(cyclone);
      const ghosts=DOLPHIN[5].ghosts.map(()=>this.phantom()),giant=this.phantom(),halo=makeGlow(this.world.glow,0x6aaaff,3.0,.58);
      root.add(...ghosts,giant,halo);
      this.world.bloom.mark(cyclone);this.world.bloom.mark(halo);
      const sphere=fieldMesh(new T.SphereGeometry(1,38,20,0,TAU,0,Math.PI*.58),`void main(){
        float wave=pow(.5+.5*sin(q.x*77.+q.y*29.-t*11.),4.);
        float dome=pow(1.-q.y,1.9);gl_FragColor=vec4(mix(tint,vec3(.9,1.,1.),dome),alpha*(wave*.46+dome*.62));}`,{color:AQUA});
      this.world.bloom.mark(sphere);root.add(sphere);
      spectacle={night,cyclone,ghosts,giant,halo,sphere};
    }
    this.world.bloom.mark(wake);
    this.world.scene.add(root);
    const entry={root,wake,trail,fins,spectacle};this.actors.set(unit.id,entry);return entry;
  }

  drawGhost(node,x,y,z,direction,size,alpha,time,roll=0,yaw=0){
    node.position.set(x,y,z);
    node.rotation.set(0,(direction<0?Math.PI:0)+yaw,0);node.rotateZ(roll);
    node.scale.setScalar(size);
    node.material.uniforms.alpha.value=alpha;node.material.uniforms.t.value=time;
  }

  drawActor(entry,unit,time,reduced){
    const cast=unit.dolphinCast,age=time-cast.start,spec=DOLPHIN[cast.star],pose=riderPose(unit,time);
    const {wake,trail,fins,spectacle}=entry,sub=Boolean(unit.dolphinSubmerged),air=pose?.lift??0;
    entry.root.position.set(unit.x,0,laneZ(unit.lane));
    wake.rotation.z=age*1.2;wake.scale.setScalar(cast.star===5?2.24:1+.3*sub);
    wake.material.uniforms.t.value=age;wake.material.uniforms.alpha.value=cast.star===5?.84:sub?.78:.51;
    if(fins){
      fins.visible=sub;
      fins.position.set(0,.155,.066);fins.quaternion.copy(this.world.camera.quaternion);
      fins.scale.set(-cast.direction*.93,.78,1);fins.rotateZ(Math.sin(age*13)*.09);
    }
    trail.position.set(-cast.direction*(.41+Math.max(0,air)*.36),Math.max(0,air*.61),0);
    this.swirlDots(trail,age,cast.star===5?1.7:.69,sub?.36:1.25,sub?.52:.75,reduced,-cast.direction*1.12);
    if(!spectacle)return;
    const {night,cyclone,ghosts,giant,halo,sphere}=spectacle;
    const up=p(age,spec.lift,spec.apex),form=p(age,spec.giant,spec.dive),down=p(age,spec.dive,spec.slam),impact=p(age,spec.slam,spec.duration);
    const cover=p(age,0,.65)*(1-p(age,spec.slam,spec.duration));
    night.position.set(CENTER-cast.x,.101,-laneZ(cast.lane));night.material.opacity=.81*cover;
    cyclone.visible=age<spec.slam;
    cyclone.rotation.y=-age*4.8;cyclone.scale.set(.65+up*.42,.47+up*.75,.65+up*.42);
    cyclone.material.uniforms.t.value=age;cyclone.material.uniforms.alpha.value=.84*cover;
    ghosts.forEach((node,i)=>{
      node.visible=age>=spec.lift+.14&&age<spec.ghosts[i];
      const loc=dolphinOrbit(i,age);
      this.drawGhost(node,loc.x,loc.y*(reduced?.60:1),loc.z,Math.sin(loc.angle)<0?1:-1,.94,.93,age,.2,Math.sin(loc.angle)*.38);
    });
    giant.visible=age>=spec.giant&&age<spec.slam+.19;
    const giantY=(3.14-2.87*down**2)*(reduced?.64:1);
    const giantX=cast.direction*down*1.66;
    this.drawGhost(giant,giantX,giantY,-.38,cast.direction,1+(spec.giantScale-1)*form,
      .96*p(age,spec.giant,spec.giant+.18)*(1-p(age,spec.slam,spec.slam+.19)),age,-1.11*down);
    halo.position.set(giantX,giant.visible?giantY:air,.12);
    halo.material.opacity=cover*(.21+.28*form);
    sphere.visible=age>=spec.slam;
    sphere.position.set(cast.direction*RULES.cell*1.55,.125,0);
    sphere.scale.setScalar(.56+4.77*(1-(1-impact)**2));
    sphere.material.uniforms.t.value=age;sphere.material.uniforms.alpha.value=(1-impact)**1.9*.68;
  }

  createWater(effect){
    const root=new T.Group(),dots=this.droplets();root.add(dots);
    let focus,secondary;
    if(effect.kind==='phantom'){
      focus=this.phantom();secondary=makeGlow(this.world.glow,AQUA,1.42,.46);
    }else if(effect.kind==='blade'){
      focus=new T.Mesh(new T.RingGeometry(.39,.55,38,1,-1.33,Math.PI*1.67),luminous(0xaeeaff,.89));
      secondary=new T.Mesh(new T.RingGeometry(.49,.67,36,1,-1.25,Math.PI*1.39),luminous(BLUE,.64));
    }else if(effect.kind==='wave'){
      const depth=(1+(effect.lane>0)+(effect.lane<RULES.lanes-1))*RULES.laneGap;
      focus=fieldMesh(breakerGeometry(depth,effect.direction),`void main(){
        float edge=.85+.09*sin(q.x*21.+t*13.)+.06*sin(q.x*47.-t*9.);
        float head=step(edge,q.y);float foam=.30+.70*pow(.5+.5*sin(q.x*188.+q.y*159.-t*14.),7.);
        float flow=pow(.5+.5*sin(q.y*22.+q.x*23.-t*16.),2.1);
        float border=smoothstep(0.,.036,q.x)*(1.-smoothstep(.965,1.,q.x));
        gl_FragColor=vec4(mix(tint,vec3(.82,.98,1.),min(1.,head*.78+flow*.42)),
          alpha*border*(.52+flow*.30+head*foam*.61));}`,{color:0x238bd9});
      focus.position.y=.084;
      secondary=foam(.98,depth);secondary.position.y=.102;
    }else{
      const depth=(1+(effect.lane>0)+(effect.lane<RULES.lanes-1))*RULES.laneGap;
      focus=foam(effect.cells*RULES.cell,depth);
      focus.position.y=.11;
      secondary=ring(BLUE,1,.047);secondary.position.y=.15;
    }
    root.add(focus,secondary);focus.traverse(node=>this.world.bloom.mark(node));this.world.scene.add(root);
    const entry={root,focus,secondary,dots};this.waters.set(effect.id,entry);return entry;
  }

  drawWater(entry,water,time,reduced){
    const age=time-water.start,phase=p(time,water.start,water.until),{focus,secondary,dots,root}=entry;
    const midpoint=laneZ((Math.max(0,water.lane-1)+Math.min(RULES.lanes-1,water.lane+1))*.5);
    if(water.kind==='phantom'){
      const from=dolphinPhantomPosition(water,time),to=dolphinPhantomPosition(water,time+.02);
      root.position.set(from.x,from.y*(reduced?.61:1),from.z);
      const direction=Math.sign(to.x-from.x)||water.direction;
      this.drawGhost(focus,0,0,0,direction,.96,.98,age,Math.atan2(to.y-from.y,Math.max(.01,Math.abs(to.x-from.x))));
      secondary.material.opacity=.46;
    }else{
      const distance=water.cells*RULES.cell;
      if(water.kind==='vortex'){
        root.position.set(water.x+water.direction*distance*.50,.015,midpoint);
        focus.material.uniforms.t.value=age*1.7;focus.material.uniforms.alpha.value=.89*(1-phase**4);
        secondary.rotation.y=-age*3.2;secondary.scale.set(1.7+phase*.25,1.14,1);
        secondary.material.opacity=.85*(1-phase**4);
      }else{
        root.position.set(water.x+water.direction*distance*phase,0,water.kind==='blade'?laneZ(water.lane):midpoint);
        if(water.kind==='blade'){
          focus.position.y=.73;secondary.position.y=.64;
          for(const [i,node] of [focus,secondary].entries()){
            node.quaternion.copy(this.world.camera.quaternion);node.rotateZ(water.direction*(age*5+i*.38));
            node.scale.set(1.16,.68,1);node.material.opacity=(1-phase**5)*(i?.58:.95);
          }
        }else{
          focus.scale.y=1.15+water.index*.13;
          for(const node of [focus,secondary]){
            node.material.uniforms.t.value=age;node.material.uniforms.alpha.value=(1-phase**6)*.84;
          }
        }
      }
    }
    this.swirlDots(dots,age,water.kind==='vortex'?1.45:.57,water.kind==='wave'?1.42:.74,.75*(1-phase**5),reduced,-water.direction*.92);
  }

  event(e,reduced){
    if(!['dolphinLand','dolphinBlade','dolphinDive','dolphinSurface','dolphinRam','dolphinWave','dolphinPhantomHit','dolphinSlam'].includes(e.type))return;
    const slam=e.type==='dolphinSlam',phantom=e.type==='dolphinPhantomHit',surface=e.type==='dolphinSurface';
    const jet=slam?4.1:phantom?3.4:surface?2.95:e.type==='dolphinWave'?1.7:0;
    this.bursts.spawn(e,{count:reduced?9:slam?68:phantom?35:24,radius:slam?4.2:phantom?2.1:1.63,life:slam?.89:.64,jet,color:ICE});
    if(slam)for(const row of [-1,1])if(e.lane+row>=0&&e.lane+row<RULES.lanes)
      this.bursts.spawn({...e,id:e.id+row*31,lane:e.lane+row,x:e.x+e.direction*RULES.cell*1.5,at:e.at+.11},
        {count:reduced?8:31,radius:2.62,life:.79,jet:3.5,color:AQUA});
  }

  update(b,reduced){
    const actors=new Set(),waters=new Set();
    for(const unit of b.units)if(unit.dolphinCast){actors.add(unit.id);this.drawActor(this.actors.get(unit.id)??this.createActor(unit),unit,b.time,reduced);}
    for(const water of b.dolphinWater??[]){waters.add(water.id);this.drawWater(this.waters.get(water.id)??this.createWater(water),water,b.time,reduced);}
    for(const [map,active] of [[this.actors,actors],[this.waters,waters]])for(const [id,e] of map)
      if(!active.has(id)){releaseStage(e.root);map.delete(id);}
    this.bursts.update(b.time,reduced);
  }

  get lit(){return this.actors.size||this.waters.size||this.bursts.live.length;}
  clear(){for(const map of [this.actors,this.waters]){for(const e of map.values())releaseStage(e.root);map.clear();}this.bursts.clear();}
  dispose(){this.clear();this.bursts.dispose();this.droplet.dispose();for(const geo of Object.values(this.dolphin))geo.dispose();}
}

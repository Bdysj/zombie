import * as T from './three.js';
import {RULES,laneZ} from './config.js';
import {SHIELD_STARS,shieldFlight} from './shield-zombie-skill.js';
import {TAU,energySurface,groundPoint,mix,progress,releaseMesh,setEnergy,smooth} from './melee-visuals.js';

const SILVER=0xa9cae0,GOLD=0xffb94f,HOT=0xffdf8b,BLUE=0x79d7ff;
const radians=T.MathUtils.degToRad;

function shieldShape(){
  const shape=new T.Shape();
  shape.moveTo(-.25,.26);
  shape.lineTo(.25,.26);
  shape.lineTo(.25,-.02);
  shape.quadraticCurveTo(.24,-.26,0,-.35);
  shape.quadraticCurveTo(-.24,-.26,-.25,-.02);
  shape.closePath();
  return shape;
}

export class ShieldModels{
  constructor(world){
    this.world=world;
    const shape=shieldShape();
    this.geometries=[
      new T.ExtrudeGeometry(shape,{depth:.035,bevelSize:.025,bevelThickness:.02,bevelSegments:2,steps:1}),
      new T.ShapeGeometry(shape).scale(.83,.84,1).translate(0,-.005,.057),
      new T.SphereGeometry(.074,8,5).scale(1,1,.33).translate(0,.02,.065),
      new T.SphereGeometry(.023,6,4).scale(1,1,.44).translate(-.178,.185,.062),
      new T.SphereGeometry(.023,6,4).scale(1,1,.44).translate(.178,.185,.062)
    ];
  }
  batch(parent,capacity,{spectral=false}={}){
    const surfaces=this.geometries.map((geometry,i)=>{
      const material=new T.MeshStandardMaterial({color:0xffffff,emissive:i===1?0x332916:0x554638,
        emissiveIntensity:.58,roughness:i===1?.38:.24,metalness:i===1?.53:.68,
        transparent:spectral,opacity:spectral?.67:1,side:T.DoubleSide,depthWrite:!spectral});
      const mesh=new T.InstancedMesh(geometry,material,capacity);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled=false;mesh.count=0;
      if(spectral)this.world.bloom.mark(mesh);
      parent.add(mesh);
      return mesh;
    });
    return {surfaces,dummy:new T.Object3D(),color:new T.Color(),
      set(index,position,angles,scale,hex){
        const {dummy,color}=this;
        dummy.position.copy(position);dummy.rotation.set(...angles);dummy.scale.setScalar(scale);dummy.updateMatrix();
        for(const [i,mesh] of surfaces.entries()){
          mesh.setMatrixAt(index,dummy.matrix);
          mesh.setColorAt(index,color.set(hex).multiplyScalar(i===1?.62:i>1?1.23:1));
        }
      },
      show(count,opacity){
        for(const mesh of surfaces){
          mesh.count=count;mesh.instanceMatrix.needsUpdate=true;
          if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
          if(opacity!==undefined)mesh.material.opacity=opacity;
        }
      },
      dispose(){for(const mesh of surfaces){mesh.removeFromParent();mesh.material.dispose();mesh.dispose();}}
    };
  }
  glyph(parent){
    const geometry=new T.ShapeGeometry(shieldShape());
    const material=new T.ShaderMaterial({
      uniforms:{heat:{value:0},intensity:{value:1}},
      vertexShader:`varying vec2 plate;void main(){plate=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`
        varying vec2 plate;uniform float heat,intensity;
        void main(){
          vec2 p=(plate-vec2(0.,.013))*4.6;
          float edge=1.-smoothstep(.62,1.13,length(p));
          float dome=1.-smoothstep(.38,.41,length((p-vec2(0.,.15))*vec2(1.,.89)));
          float jaw=(1.-smoothstep(.205,.22,abs(p.x)))*(smoothstep(-.42,-.40,p.y)-smoothstep(-.105,-.085,p.y));
          float teeth=step(.1,cos(p.x*55.))*step(p.y,-.23);
          float eyes=(1.-smoothstep(.105,.116,length((abs(p.x)-.145)*vec2(1.,0.)+vec2(0.,(p.y-.117)*1.3))));
          float nose=(1.-smoothstep(.06,.074,abs(p.x)+abs(p.y+.08)*.7));
          float skull=clamp(dome+jaw*(.49+teeth*.51)-eyes-nose,0.,1.);
          float warping=sin(p.y*28.)*.19+sin(p.x*23.+p.y*10.)*.22;
          float cracks=exp(-abs(sin(atan(p.y,p.x)*8.+warping+length(p)*8.))*32.);
          vec3 tint=mix(vec3(.50,.64,.83),vec3(1.35,.53,.10),heat);
          gl_FragColor=vec4(tint*(.62+skull*.85+cracks*heat*1.4),
            (skull*.46+cracks*heat*.66+.06)*edge*intensity);
        }`,
      side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
    const glyph=new T.Mesh(geometry,material);
    this.world.bloom.mark(glyph);parent.add(glyph);
    return glyph;
  }
  dispose(){for(const geometry of this.geometries)geometry.dispose();}
}

class ShieldLinks{
  constructor(world,parent,max){
    const geometry=new T.BufferGeometry(),positions=new Float32Array(max*12*3);
    geometry.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
    const material=new T.LineBasicMaterial({color:GOLD,transparent:true,opacity:.6,depthWrite:false,
      blending:T.AdditiveBlending,toneMapped:false});
    this.mesh=new T.LineSegments(geometry,material);this.mesh.frustumCulled=false;
    world.bloom.mark(this.mesh);parent.add(this.mesh);
    this.point=new T.Vector3();this.previous=new T.Vector3();
  }
  update(nodes,age,visible,color,stride=1){
    const {mesh,point,previous}=this;
    const attribute=mesh.geometry.attributes.position;
    let count=0;
    for(let i=0;visible&&i<nodes.length;i+=stride){
      previous.copy(nodes[i]);
      const next=nodes[(i+stride)%nodes.length];
      for(let j=1;j<=6;j++){
        point.copy(nodes[i]).lerp(next,j/6);
        if(j<6){
          point.y+=Math.sin(i*81+j*117+age*28)*.16;
          point.z+=Math.cos(i*21+j*97+age*31)*.11;
        }
        attribute.setXYZ(count++,previous.x,previous.y,previous.z);
        attribute.setXYZ(count++,point.x,point.y,point.z);
        previous.copy(point);
      }
    }
    attribute.needsUpdate=true;mesh.geometry.setDrawRange(0,count);
    mesh.material.color.setHex(color);
    mesh.material.opacity=.54+Math.sin(age*12)*.11;
  }
  dispose(){releaseMesh(this.mesh);}
}

export class ShieldChoreography{
  constructor(world,models,cast,reduced){
    this.world=world;this.cast=cast;this.root=new T.Group();world.scene.add(this.root);
    this.spec=SHIELD_STARS[cast.star-1];
    const star=cast.star;
    const plateCount=star===4?this.spec.plates:star===5?(reduced?24:64):1;
    this.nodes=Array.from({length:plateCount},()=>new T.Vector3());
    this.plates=models.batch(this.root,plateCount,{spectral:star>=4});
    this.surfaces=[];
    if(star===1||star===2){
      this.blade=this.field(star===1?0xdaefff:0xffa638,'arc');
      if(star===2)this.spinEdge=this.field(0xffaa38,'wave');
    }
    if(star===3)this.lattice=Array.from({length:3},()=>this.field(BLUE,'lattice'));
    if(star>=4)this.links=new ShieldLinks(world,this.root,plateCount);
    if(star===5){
      this.god=models.batch(this.root,2,{spectral:true});
      this.glyph=models.glyph(this.root);
      this.skyEcho=models.glyph(this.root);
      this.rift=this.field(GOLD,'rift');
      this.flames=Array.from({length:8},(_,i)=>this.field(i%2?HOT:SILVER,'rift'));
      this.compression=this.field(HOT,'arc');
      this.shear=this.field(0xfff0c8,'wave');
    }
    this.shieldColor=new T.Color();
    this.hotColor=new T.Color(0xff8228);
    this.coldColor=new T.Color(SILVER);
  }
  field(color,style){
    const mesh=energySurface(this.world,color,style);this.root.add(mesh);this.surfaces.push(mesh);return mesh;
  }
  update(u,time,reduced){
    const {spec:s,world}=this,cast=u.meleeCast;
    const age=time-cast.started,star=cast.star,home=groundPoint(cast.x,cast.lane,.77);
    const plate=this.nodes[0];
    const side=world.mirrored?-1:1;
    this.shieldColor.copy(this.coldColor);
    if(star===1){
      const swipe=smooth(age,.24,s.hits[0])*(1-smooth(age,s.hits[0],.79));
      const lead=cast.direction*(.30+swipe*.66);
      plate.copy(home);plate.x+=lead;plate.y-=swipe*.15;
      this.plates.set(0,plate,[.10,-cast.direction*(.38+swipe*1.12),-cast.direction*swipe*.7],.81,SILVER);
      this.plates.show(swipe>.06?1:0);
      this.blade.position.copy(plate);this.blade.quaternion.copy(world.camera.quaternion);
      this.blade.rotateZ((cast.direction*side<0?Math.PI:0)-.13);
      setEnergy(this.blade,{width:1.12,height:.74,strength:swipe*.91});
      return;
    }
    if(star===2){
      const flying=age>=s.launch&&age<s.catchAt;
      this.plates.show(flying?1:0);
      this.blade.visible=this.spinEdge.visible=flying;
      if(!flying)return;
      const flight=shieldFlight(cast,age);
      plate.set(flight.x,.81+flight.lift,laneZ(cast.lane)+flight.depth);
      const spin=radians(s.spinPerSecond)*(age-s.launch)*(reduced?.35:1);
      this.plates.set(0,plate,[.19,.24,spin],1.21,GOLD);
      for(const aura of [this.blade,this.spinEdge]){
        aura.position.copy(plate);aura.quaternion.copy(world.camera.quaternion);aura.rotateZ(spin);
      }
      setEnergy(this.blade,{size:.83,strength:.83});
      setEnergy(this.spinEdge,{size:.69,strength:.62,age:.64});
      return;
    }
    if(star===3){
      const release=s.hits[0],block=smooth(age,.02,.37)*(1-smooth(age,release,release+.26));
      const energy=(cast.stored??0)/Math.max(.0001,cast.power*Math.max(0,s.ratios[0]-s.wavePower));
      const glow=age>release?smooth(age,release,release+.12):energy;
      this.shieldColor.lerp(this.hotColor,energy);
      plate.copy(home);plate.x+=cast.direction*(.42+.19*glow);plate.y-=.1;
      this.plates.set(0,plate,[.02,-cast.direction*.6,-cast.direction*glow*.34],1.22,this.shieldColor);
      this.plates.show(block>.03?1:0);
      for(const [i,lattice] of this.lattice.entries()){
        lattice.position.copy(plate);
        lattice.position.x+=cast.direction*i*.13;lattice.position.z+=i*.043;
        lattice.quaternion.copy(world.camera.quaternion);lattice.rotateY(-cast.direction*.35);
        const ripple=progress(age,this.absorbAt??-.8,(this.absorbAt??-.8)+.48);
        setEnergy(lattice,{width:.69+i*.09,height:.82+i*.10,strength:block*(.40-i*.085),age:ripple,
          charge:energy,color:new T.Color(BLUE).lerp(this.hotColor,energy)});
      }
      return;
    }
    if(star===4){
      this.fortress(home,age,reduced);
      return;
    }
    this.absolute(home,age,reduced,cast);
  }
  fortress(home,age,reduced){
    const {spec:s,cast,plates,nodes}=this;
    const open=smooth(age,s.deploy,s.orbitEnd),join=smooth(age,s.hits[2]+.13,s.hits[3]);
    const fade=(1-smooth(age,s.hits[3]+.07,s.duration))*.83;
    for(const [i,point] of nodes.entries()){
      const around=i/nodes.length*TAU+radians(s.orbitTurn)*open*(reduced?.52:1);
      const ramAt=s.hits[i%3]+Math.floor(i/3)*.062-.062;
      const ram=smooth(age,ramAt-.27,ramAt)*(1-smooth(age,ramAt,ramAt+.29));
      const staging=smooth(age,s.orbitEnd-.23,s.orbitEnd+.25);
      const row=[-.97,0,.97][i%3]*RULES.laneGap;
      const xShift=cast.direction*(.60+(i%2)*.47+ram*(s.reach*RULES.cell-.96));
      point.set(home.x+mix(Math.cos(around)*1.5*open,xShift,staging),.88+Math.sin(around*2)*.26*(1-staging)+ram*.12,
        home.z+mix(Math.sin(around)*1.48*open,row,staging));
      point.lerp(groundPoint(home.x+cast.direction*.7,cast.lane,.69),join);
      const scale=smooth(age,s.deploy-.10,s.deploy+.18)*mix(1.8+ram*.55,1.08,join);
      plates.set(i,point,[.13+ram*.32,around*(1-staging)-cast.direction*.71,Math.sin(around)*.28*(1-staging)],scale,
        this.shieldColor.copy(this.coldColor).lerp(this.hotColor,ram*.65+join*.36));
    }
    plates.show(age>s.deploy-.10&&join<.99?nodes.length:0,fade);
    this.links.update(nodes,age,open>.62&&join<.80,GOLD);
    if(join>.89){
      const drop=smooth(age,s.hits[3]-.10,s.hits[3]);
      const center=nodes[0].clone();
      center.y+=.79*(1-drop)-.33*drop;
      plates.set(0,center,[.12+drop*.53,-cast.direction*.52,0],3.4,HOT);
      plates.show(1,fade);
    }
  }
  absolute(home,age,reduced,cast){
    const {spec:s,plates,god,glyph,nodes,rift,compression,shear,skyEcho,world}=this;
    const awaken=smooth(age,.38,.94),fall=progress(age,s.drop,s.impact),join=smooth(age,s.compress,s.hold);
    const orbit=progress(age,s.orbitStart,s.compress),heat=smooth(age,s.orbitStart,s.hold);
    const recall=smooth(age,s.recall,s.duration);
    const center=new T.Vector3(0,mix(2.2,3.65,join),-.3);
    const tint=this.shieldColor.copy(this.coldColor).lerp(this.hotColor,heat);
    const trails=age>=s.deploy&&age<s.orbitStart+.12;
    const dropTrails=age>=s.drop&&age<s.impact;
    for(const flame of this.flames)flame.visible=false;
    let count=0;
    if(age<s.deploy){
      const shield=home.clone();shield.x+=cast.direction*.43;shield.y-=.25;
      plates.set(count++,shield,[.17,-cast.direction*.55,.08],mix(1,s.growth,awaken),tint);
    }else if(age<s.impact){
      for(const [i,point] of nodes.entries()){
        const strand=i%4, angle=i/nodes.length*TAU+radians(s.orbitTurn)*orbit*(reduced?.55:1);
        const start=s.deploy+(i/nodes.length)*.65;
        if(age<start)continue;
        const arrive=smooth(age,start,start+.62);
        const periphery=1+strand*.035;
        const radius=1-smooth(age,s.orbitStart+.12,s.compress)*.24;
        const locked=new T.Vector3(Math.cos(angle)*7.25*periphery*radius,.67+strand*.66,Math.sin(angle)*5.68*radius);
        locked.y+=Math.sin(angle*2+strand)*.64*Math.sin(Math.PI*orbit);
        const sky=new T.Vector3(locked.x*.72-2.4,5.9+strand*.42,locked.z*.63-2.8);
        point.copy(sky).lerp(locked,arrive).lerp(center,join);
        point.y+=Math.sin(join*Math.PI)*(strand-1.5)*.92;
        const spin=radians(s.spinPerSecond)*Math.min(age-start,s.hold-start);
        if(trails&&i%8===0&&i/8<this.flames.length){
          const flame=this.flames[i/8],glare=Math.sin(arrive*Math.PI);
          flame.visible=glare>.015;
          flame.position.copy(point);flame.position.y+=glare*.46;
          flame.quaternion.copy(world.camera.quaternion);flame.rotateZ(1.22+Math.sin(i)*.36);
          setEnergy(flame,{width:.98,height:.20,strength:glare*.75,age:age%1});
        }
        plates.set(count++,point,[(1-arrive)*spin+join*strand*2, -angle+Math.PI/2-rotationForVortex(spin,orbit)+join*angle,spin*(1-arrive)+join*2.8],
          (1.26+strand*.32)*mix(.77,1.22,arrive)*mix(1,.75,join),tint);
      }
    }else if(recall>0){
      const shield=home.clone();shield.x+=cast.direction*.35;shield.y+=.60*(1-recall);
      plates.set(count++,shield,[.45*(1-recall),-cast.direction*.63,(1-recall)*1.4],Math.max(.02,1.03*recall),HOT);
    }
    plates.show(count,age<s.deploy?.94:age<s.impact?.79*(1-smooth(age,s.hold-.29,s.hold)):.9);
    this.links.update(nodes,age,age>=s.orbitStart&&age<s.hold,orbit>0&&orbit<1?BLUE:GOLD,2);
    const godIntro=smooth(age,s.deploy+.15,s.orbitStart+.1),godHide=smooth(age,s.impact,s.impact+.10);
    const traditionalHeight=1.1*s.divineHeight/.61;
    const staging=new T.Vector3(.12,mix(-1.1,4.15,join),mix(-10.2,-.3,join));
    staging.y=mix(staging.y,.65,fall**2.3);
    const height=mix(traditionalHeight,17,join);
    const aim=smooth(age,s.compress+.66,s.hold)*Math.PI/2;
    const clock=age<s.drop?Math.min(age,s.hold):age;
    const angles=[-aim,0,Math.sin(clock*1.6)*.025*(1-join)];
    if(dropTrails)for(const [i,flame] of this.flames.entries()){
      const spiral=fall*TAU*1.5+i*Math.PI;
      flame.visible=true;
      flame.position.set((i-3.5)*1.15,staging.y+.41+Math.sin(spiral)*.31,staging.z+.43+Math.cos(spiral)*.27);
      flame.quaternion.copy(world.camera.quaternion);flame.rotateZ(1.42+(i-3.5)*.11);
      setEnergy(flame,{width:1.8+fall*.91,height:.31,strength:(.39+.61*fall)*.82,age:fall});
    }
    god.set(0,staging,angles,height,tint);
    god.show(godIntro>.01&&godHide<1?1:0,godIntro*(1-godHide)*mix(.58,.91,join));
    glyph.position.copy(staging);glyph.rotation.set(...angles);
    glyph.translateZ(height*.071);glyph.scale.setScalar(height);
    glyph.material.uniforms.heat.value=heat;
    glyph.material.uniforms.intensity.value=godIntro*(1-godHide);
    glyph.visible=godIntro>.01&&godHide<1;
    const echo=smooth(age,s.impact+.07,s.impact+.21)*(1-smooth(age,s.judge,s.recall+.19));
    const omen=godIntro*(1-smooth(age,s.compress,s.compress+.28));
    skyEcho.position.set(0,omen>.01?1.6:2.5+echo*.58,omen>.01?-5.1:-4.7);
    skyEcho.quaternion.copy(world.camera.quaternion);skyEcho.rotateZ((1-echo)*.06);
    skyEcho.scale.setScalar(omen>.01?11:18+echo*5);
    skyEcho.visible=omen+echo>.01;
    skyEcho.material.uniforms.heat.value=echo>.01?1:heat;
    skyEcho.material.uniforms.intensity.value=echo*.73+omen*.60;
    rift.position.set(-.8,3.6,-4.9);rift.quaternion.copy(world.camera.quaternion);rift.rotateZ(.13);
    setEnergy(rift,{width:8.7,height:1.65,strength:godIntro*(1-smooth(age,s.orbitStart,s.orbitStart+.34))*.68,age:heat});
    compression.position.set(0,staging.y+.14,staging.z+.23);
    compression.rotation.set(-Math.PI/2-fall*.15,0,1.47);
    setEnergy(compression,{width:8.9+fall*2,height:6.7,strength:join*(1-godHide)*.86,age:fall});
    shear.position.set(0,.33,-.1);shear.rotation.set(-Math.PI/2,0,0);
    setEnergy(shear,{width:9,height:6.7,age:fall,strength:fall*(1-godHide)*.84});
  }
  dispose(){
    this.links?.dispose();
    this.plates.dispose();this.god?.dispose();
    if(this.glyph){releaseMesh(this.glyph);releaseMesh(this.skyEcho);}
    for(const surface of this.surfaces)releaseMesh(surface);
    this.root.removeFromParent();
  }
}

function rotationForVortex(spin,progress){
  return progress>0?-spin*.7:0;
}

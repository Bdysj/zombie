import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {ECONOMY_SPECS,ECONOMY_VERDICT,ECONOMY_VERDICT_AT,economyOnHold,
  SUNFLOWER,TWIN_SUNFLOWER,SUN_SHROOM,MARIGOLD,GOLD_MAGNET} from './economy-plants.js';
import {TAU,StageScene,fieldMesh,luminous,releaseStage,captureStageFragments,updateStageFragments,StageBursts} from './stage-effects.js';
import {sharedGeometry} from './vfx-pool.js';

const PALETTES={
  [SUNFLOWER]:{color:0xffc645,light:0xfff0b8,accent:0xffa938},
  [TWIN_SUNFLOWER]:{color:0xffad52,light:0xfff2ad,accent:0xff7b3b},
  [SUN_SHROOM]:{color:0xf7d26f,light:0xfff0b8,accent:0x66d2e8},
  [MARIGOLD]:{color:0xf2b538,light:0xffe8a3,accent:0xffcf63},
  [GOLD_MAGNET]:{color:0xe0bd68,light:0xffe7ab,accent:0x6ce8d0}
};
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const unitY=V(0,1),unitZ=V(0,0,1),dummy=new T.Object3D(),tint=new T.Color();
const center=V(cellX(3),.16,laneZ(4));
const clamp=(v)=>T.MathUtils.clamp(v,0,1);
const smooth=(v)=>T.MathUtils.smoothstep(v,0,1);
const between=(v,a,b)=>clamp((v-a)/(b-a));
const point=(m,y=.24)=>V(m.x,y,laneZ(m.lane));
const choose=(marks,i)=>marks[i%marks.length];

function curve(from,to,height,side=0,points=15){
  return Array.from({length:points},(_,i)=>{
    const q=i/(points-1),s=Math.sin(q*Math.PI);
    return from.clone().lerp(to,q).add(V(0,s*height,Math.sin(q*TAU)*s*side));
  });
}

function centerpieceGeometry(rim,count){
  const shape=new T.Shape();
  for(let i=0;i<=count*8;i++){
    const a=i*TAU/(count*8),r=rim*(.86+.14*Math.cos(a*count));
    if(i===0)shape.moveTo(r,0);else shape.lineTo(Math.cos(a)*r,Math.sin(a)*r);
  }
  return new T.ExtrudeGeometry(shape,{depth:.08,bevelEnabled:true,bevelThickness:.022,bevelSize:.026,bevelSegments:1,steps:1});
}

const sunRayShader=`
  void main(){
    float edge=sin(q.x*3.14159);
    float taper=smoothstep(0.,.18,q.y)*(1.-smoothstep(.75,1.,q.y));
    float rays=.55+.45*sin(q.x*26.-t*4.5+q.y*4.);
    gl_FragColor=vec4(mix(tint,vec3(1.,.98,.85),rays*.55),alpha*edge*taper*(.42+.58*rays));
  }`;

const floralSealShader=`
  void main(){
    vec2 p=q*2.-1.;float r=length(p);float a=atan(p.y,p.x);
    float petals=.5+.5*cos(a*8.+t*1.2);
    float rim=exp(-abs(r-(.56+.18*petals))*20.);
    float inner=exp(-abs(r-.26)*22.);
    float mask=1.-smoothstep(.45,.98,r);
    gl_FragColor=vec4(mix(tint,vec3(1.,.96,.78),rim*.65),alpha*mask*(.14+rim*.88+inner*.68));
  }`;

class EconomyScene extends StageScene{
  // Diagonal volumetric morning sunbeam shaft descending from sky
  sunShaft(key,groundAt,height,width,t,color,alpha){
    const node=this.use(key,()=>fieldMesh(sharedGeometry('economy-sunshaft',()=>new T.CylinderGeometry(.42,1.15,1,14,1,true)),sunRayShader,{color}),'economy:sunShaft');
    node.material.uniforms.tint.value.set(color);
    node.position.set(groundAt.x-.35,groundAt.y+height*.5,groundAt.z-.18);
    node.rotation.set(.18,0,-.24);
    node.scale.set(width,height,width);
    node.material.uniforms.t.value=t;node.material.uniforms.alpha.value=alpha;
  }

  // Embossed golden floral ground seal (Sunflower / Marigold)
  floralSeal(key,p,r,t,color,alpha){
    const node=this.use(key,()=>fieldMesh(sharedGeometry('economy-floral-seal',()=>new T.PlaneGeometry(2,2)),floralSealShader,{color}),'economy:floralSeal');
    node.material.uniforms.tint.value.set(color);
    node.position.set(p.x,.155,p.z);node.rotation.x=-Math.PI/2;
    node.scale.set(r,r*.82,1);node.renderOrder=-3;
    node.material.uniforms.t.value=t;node.material.uniforms.alpha.value=alpha;
  }

  // Sculpted Heliostat Sunflower Mirror Disc / Marigold Floral Mint Die
  disc(key,p,normal,scale,angle,palette,open=1,mold=false){
    const node=this.use(key,()=>{
      const root=new T.Group();
      const count=mold?8:12;
      const back=new T.Mesh(sharedGeometry(`economy-disc:${count}`,()=>centerpieceGeometry(.64,count)),
        new T.MeshPhysicalMaterial({color:mold?0xd89c2e:0xbf8424,emissive:0x52310a,emissiveIntensity:.35,roughness:.24,metalness:.52,clearcoat:.75,transparent:true,depthWrite:false,opacity:.86}));
      const pane=new T.Mesh(sharedGeometry('economy-disc-pane',()=>new T.CircleGeometry(.50,24)),luminous(palette.light,.46));
      const rim=new T.Mesh(sharedGeometry('economy-disc-rim',()=>new T.TorusGeometry(.54,.028,6,24)),luminous(palette.color,.92));
      pane.position.z=.13;rim.position.z=.14;
      const petals=new T.InstancedMesh(sharedGeometry('economy-disc-petal',()=>new T.OctahedronGeometry(.22)),luminous(palette.color,.78),count);
      const petal=new T.Object3D();
      petal.scale.set(1.15,.52,.22);
      for(let i=0;i<count;i++){
        const a=i*TAU/count;
        petal.position.set(Math.cos(a)*.66,Math.sin(a)*.66,.04);
        petal.rotation.z=a;petal.updateMatrix();
        petals.setMatrixAt(i,petal.matrix);
      }
      root.add(back,pane,rim,petals);
      if(mold){
        const die=new T.Mesh(sharedGeometry('economy-disc-die',()=>centerpieceGeometry(.34,8)),luminous(0xffc952,.78));
        const dieRim=new T.Mesh(sharedGeometry('economy-disc-die-rim',()=>new T.TorusGeometry(.34,.018,5,20)),luminous(palette.light,.82));
        die.position.z=.15;dieRim.position.z=.22;
        root.add(die,dieRim);
      }
      return root;
    },`economy:disc:${mold}:${palette.color}:${palette.light}`);
    node.position.copy(p);node.scale.setScalar(Math.max(.001,scale));
    node.quaternion.setFromUnitVectors(unitZ,normal);node.rotateZ(angle);
    node.children[1].material.opacity=.28+open*.32;
    node.children[3].scale.set(1+open*.14,1+open*.14,1);
    return node;
  }

  tower(key,ground,top,w,color,t,alpha){
    this.beam(key+'glass',ground,top,w,t,color,alpha*1.1);
    this.beam(key+'stem',ground,top,w*.34,t,0xffe8a8,alpha*.92);
    const p=ground.clone().lerp(top,.45);
    this.orbit(key+'joint',p,w*1.38,.15,t,color,alpha*1.1);
  }

  // Sculpted glowing translucent Sun-shroom projection with luminous spots
  fungus(key,p,size,t,palette,stage){
    const node=this.use(key,()=>{
      const group=new T.Group();
      const stem=new T.Mesh(new T.LatheGeometry([
        new T.Vector2(.22,0),new T.Vector2(.28,.14),new T.Vector2(.16,.62),new T.Vector2(.30,.88)
      ],12),new T.MeshStandardMaterial({color:0xf5dca6,emissive:0x63481b,emissiveIntensity:.38,roughness:.42,transparent:true,opacity:.84}));
      const cap=new T.Mesh(new T.LatheGeometry([
        new T.Vector2(0,.66),new T.Vector2(.48,.70),new T.Vector2(.82,.84),new T.Vector2(.78,1.02),
        new T.Vector2(.54,1.24),new T.Vector2(.22,1.38),new T.Vector2(0,1.42)
      ],18),new T.MeshPhysicalMaterial({color:palette.color,emissive:palette.color,emissiveIntensity:.42,roughness:.24,clearcoat:.70,transparent:true,opacity:.82}));
      group.add(stem,cap);
      for(let i=0;i<6;i++){
        const a=i*TAU/6;
        const speck=new T.Mesh(new T.SphereGeometry(.11,7,5),luminous(palette.light,.88));
        speck.position.set(Math.cos(a)*.55,1.12,Math.sin(a)*.55);speck.scale.y=.38;
        group.add(speck);
      }
      return group;
    },`economy:fungus:${palette.color}:${palette.light}`);
    node.position.copy(p);node.scale.set(size*(.64+.36*stage),size*(.59+.41*stage),size);
    node.rotation.set(.03*Math.sin(t*2),t*.35,.09*Math.sin(t*.85));
    node.children[1].scale.set(1+.065*Math.sin(t*3.2),1-.04*Math.sin(t*3.2),1+.065*Math.sin(t*3.2));
    return node;
  }

  shadow(key,actor,foot,side,palette,opacity){
    const sprite=actor?.sprite;
    if(!sprite?.material.map)return;
    const node=this.use(key,()=>{
      const m=luminous(palette,.34,T.NormalBlending);
      m.alphaTest=.055;m.map=sprite.material.map;
      return new T.Mesh(sprite.geometry.clone(),m);
    },`economy:shadow:${palette}:${sprite.uuid}`);
    node.material.map=sprite.material.map;node.material.opacity=opacity;
    refreshAtlasSource(node);
    node.geometry.attributes.uv.copy(sprite.geometry.attributes.uv);
    node.geometry.attributes.uv.needsUpdate=true;
    node.position.copy(foot).add(V(0,.018,0));
    node.rotation.set(-Math.PI/2,0,side*.91);
    node.scale.set(Math.abs(sprite.scale.x)*.72,sprite.scale.y*.66,1);
  }

  // Sculpted Horseshoe / Toroid Gold Magnet Ring with glowing dual-polarity tips
  magnet(key,p,size,angle,palette,flip){
    const node=this.use(key,()=>{
      const group=new T.Group();
      const body=new T.Mesh(new T.TorusGeometry(.48,.095,8,24,TAU*.76),
        new T.MeshPhysicalMaterial({color:0xd8b862,emissive:0x574018,emissiveIntensity:.42,
          metalness:.72,roughness:.22,clearcoat:.7,transparent:true,opacity:.88,depthWrite:false}));
      const ring=new T.Mesh(new T.TorusGeometry(.50,.028,6,26),luminous(palette.light,.82));
      group.add(body,ring);
      for(const a of [0,TAU*.76]){
        const tip=new T.Mesh(new T.BoxGeometry(.22,.20,.16),luminous(a?palette.accent:palette.color,.92));
        tip.position.set(Math.cos(a)*.48,Math.sin(a)*.48,.022);tip.rotation.z=a;group.add(tip);
      }
      return group;
    },`economy:magnet:${palette.light}:${palette.accent}:${palette.color}`);
    node.position.copy(p);node.rotation.set(.45+flip*.54,angle,angle*.36);node.scale.setScalar(size);
  }
}

export class EconomyPlantVFX{
  scenes=new Map();
  burstsAt=[];
  shards=[];
  constructor(world){
    this.world=world;this.bursts=new StageBursts(world);
    this.pool=new T.Group();world.scene.add(this.pool);
    const coin=new T.CylinderGeometry(1,1,.22,12);coin.rotateX(Math.PI/2);
    const petal=new T.OctahedronGeometry(1,0);
    this.meshes=[
      new T.InstancedMesh(coin,luminous(0xffffff,.92,T.NormalBlending),720),
      new T.InstancedMesh(petal,luminous(0xffffff,.82,T.AdditiveBlending),1400)
    ];
    for(const mesh of this.meshes){mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);this.pool.add(mesh);}
    world.bloom.mark(this.meshes[1]);
  }
  get glowing(){return this.scenes.size>0||this.shards.length>0;}
  dim(b){
    let level=0;
    for(const {skill:c} of b.units)if(c?.economyPlant&&c.star===5&&c.kind===SUN_SHROOM){
      const t=b.time-c.start;
      level=Math.max(level,.26*smooth(t/.8)*(1-smooth((t-5.1)/1.3)));
    }
    return level;
  }
  event(e){
    if(e.type===ECONOMY_VERDICT){
      const p=PALETTES[e.kind];
      captureStageFragments(this.world,e,this.shards,this.bursts,{color:p.color,accent:p.accent,reduced:this.world.reduced,
        crystal:e.kind===MARIGOLD||e.kind===GOLD_MAGNET,immediateShatter:true,burstScale:.86});
    }else if(e.type==='economyPlantImpact'||e.type==='economyPlantAid'||e.type==='economyGold'||
      e.type==='almanacGold'&&e.kind===GOLD_MAGNET)this.burstsAt.push(e);
  }
  scene(key){
    this.used.add(key);
    if(!this.scenes.has(key))this.scenes.set(key,new EconomyScene(this.world));
    return this.scenes.get(key);
  }
  particle(bin,p,size,angle,color,wide=1){
    const mesh=this.meshes[bin];if(mesh.count>=mesh.instanceMatrix.count||size<.004)return;
    dummy.position.copy(p);dummy.rotation.set(angle*.5,angle,angle*.70);dummy.scale.set(size*wide,size,size*.77);
    dummy.updateMatrix();mesh.setMatrixAt(mesh.count,dummy.matrix);mesh.setColorAt(mesh.count++,tint.setHex(color));
  }
  stream(key,scene,start,end,t,palette,alpha,{height=.32,side=.30,bin=1,quantity=6,width=.038,speed=.95}={}){
    const route=curve(start,end,height,side);
    scene.ribbon(key,route,t,palette.color,alpha,width);
    for(let i=0;i<quantity;i++){
      const q=((t*speed+i/quantity)%1+1)%1,pos=q*(route.length-1),lo=Math.floor(pos);
      this.particle(bin,route[lo].clone().lerp(route[Math.min(lo+1,route.length-1)],pos-lo),
        (.034+(i%3)*.010)*Math.min(1,alpha*3),t*7+i,palette.light,bin===1?1.5:1);
    }
  }
  emitter(c,side=0){
    const e=this.world.actors.entries.get(c.source),sprite=e?.ghostKind===c.kind?e.ghost:e?.sprite;
    if(sprite?.visible)return this.world.scene.worldToLocal(sprite.localToWorld(V(.02+side*.19,
      c.kind===SUN_SHROOM?.77:.81+side*.06,0)));
    return point(c,.70);
  }
  projectile(stage,c,style,index,t,from,to,palette,size){
    if(t<0||t>1)return;
    const reflected=style==='mirror'||style==='bridge'||style==='sweep';
    const reversing=style==='coinReturn'||style==='metalReturn';
    const high=style==='coinHigh'||style==='twinArc';
    const coin=c.kind===MARIGOLD||c.kind===GOLD_MAGNET;
    const loft=high?1.35:reflected?.30:style==='spore'?.86:.56;
    const path=curve(from,to,loft,reversing?.78:.24);
    if(style==='coinRoll'||style==='coinReturn')for(const [i,p] of path.entries()){
      const ph=i/(path.length-1);
      p.y=.24+.24*Math.abs(Math.sin(ph*3*Math.PI))+(1-ph)*(from.y-.24)+ph*(to.y-.24);
    }
    const at=stage.trace('shotTrail'+index,path,smooth(t),t,palette.color,.68,.052,.60);
    if(reflected)stage.beam('reflection'+index,from,at,.14,t,palette.light,.74);
    stage.halo('shotGlow'+index,at,size*3.2,palette.light,.62);
    this.particle(coin?0:1,at,size*1.15,t*11+index,palette.light,style==='metalReturn'?1.75:1);
  }

  lower(stage,c,b,age,s,p,density){
    const source=this.emitter(c),aimUnit=b.units.find(u=>u.id===c.aim.id&&u.hp>0),aim=point(aimUnit??c.aim,.56);
    const glyph=point(c),grow=smooth(age/.60),tail=1-smooth((age-s.duration+.40)/.40),fade=grow*tail;
    stage.field('skillGround',glyph,c.star===4?5.2:c.star===3?3.1:1.65,c.star>=3?2.45:1.15,age,p.accent,fade*.46);

    // Card-specific bespoke 1–4★ staging!
    if(c.kind===SUNFLOWER){
      if(c.star===1){
        // 1★ Morning sunbeam descending onto Sunflower, condensing golden dewdrop!
        const beamFade=smooth(age/.28)*(1-smooth((age-.68)/.30));
        stage.sunShaft('morningRay',glyph,3.0,.52,age,p.light,beamFade*.72);
        stage.halo('dewCore',source,.42*beamFade,p.light,.82*beamFade);
      }else if(c.star===2){
        // 2★ Twin left/right golden leaf-mirrors reflecting staggered beams into a double halo!
        for(const side of [-1,1]){
          const pnt=source.clone().add(V(side*.56,.14,side*.42));
          stage.disc('mirror'+side,pnt,aim.clone().sub(pnt).normalize(),.42*fade,side*age,p,fade);
          stage.sunShaft('ray'+side,pnt.clone().setY(.20),2.6,.32,age+side,p.light,fade*.46);
        }
        stage.floralSeal('aimHalo',aim,1.05*fade,age,p.color,fade*.68);
      }else if(c.star===3){
        // 3★ Three advancing glowing solar discs sweeping 3 lanes & converging at center!
        const sweep=smooth(between(age,.52,2.45)),merge=smooth(between(age,2.20,2.65));
        for(let i=0;i<3;i++){
          const discPos=V(c.x+c.direction*(.55+sweep*3.45),.62+.18*Math.sin(age*3.5+i),T.MathUtils.lerp(laneZ(c.lane+i-1),laneZ(c.lane),merge));
          stage.disc('solarDisc'+i,discPos,V(c.direction,.35,.2).normalize(),.56*fade,age*1.4+i,p,fade);
          this.stream('canal'+i,stage,source,discPos,age+i*.2,p,.52*fade,{height:.24,side:.22,quantity:5,width:.044});
        }
      }else if(c.star===4){
        // 4★ Six unfolding waterwheel sun-mirrors relaying beams into a high central collector disc before snapping down!
        const highHub=V(c.x+c.direction*2.3,2.05,laneZ(c.lane));
        const tiltDown=smooth(between(age,3.55,4.15));
        stage.sunShaft('skyCollector',highHub.clone().setY(.20),3.8,.85,age,p.light,fade*.54);
        stage.disc('collector',highHub,V(0,.65,.75).normalize(),.95*fade,age*.8,p,fade);
        for(let i=0;i<6;i++){
          const a=i*TAU/6,spot=V(c.x+c.direction*(1.1+(i%3)*1.35),.48+fade*.35,laneZ(c.lane+(i<3?-1:1)));
          const face=highHub.clone().lerp(V(spot.x,.1,spot.z),tiltDown).sub(spot).normalize();
          stage.disc('fieldMirror'+i,spot,face,.58*fade,a+age*.6,p,fade);
          this.stream('relay'+i,stage,spot,tiltDown>.5?V(spot.x,.2,spot.z):highHub,age+i*.15,p,.54*fade,{height:.25,side:.16,quantity:5,width:.038});
        }
      }
    }else if(c.kind===TWIN_SUNFLOWER){
      if(c.star===3){
        // 3★ Twin high/low luminous energy bridges (upper golden ally shield bridge + lower orange enemy sweep bridge!)
        const far=V(c.x+c.direction*3.8,.28,laneZ(c.lane));
        this.stream('shieldBridge',stage,this.emitter(c,1),far.clone().setY(1.25),age,PALETTES[SUNFLOWER],.68*fade,{height:.52,side:.65,quantity:8,width:.055});
        this.stream('sweepBridge',stage,far,this.emitter(c,-1),age,p,.68*fade,{height:.12,side:-.65,quantity:8,width:.055});
      }else if(c.star===4){
        // 4★ Sculpted Day & Night Twin Solar Towers flanking the battlefield!
        for(const [i,side] of [-1,1].entries()){
          const top=V(c.x+c.direction*(i?4.2:.8),1.88,laneZ(c.lane)+side*1.55);
          const col=i?p.light:p.accent;
          stage.tower('dayNight'+i,top.clone().setY(.18),top,.24,col,age,.72*fade);
          stage.orb('towerCore'+i,top,.44*fade,age*side*2,col,.88*fade);
          stage.disc('towerHalo'+i,top,V(0,.5,.85).normalize(),.68*fade,side*age,i?PALETTES[SUNFLOWER]:p,fade);
        }
        this.stream('towerRelay',stage,V(c.x+c.direction*.8,1.88,laneZ(c.lane)-1.55),V(c.x+c.direction*4.2,1.88,laneZ(c.lane)+1.55),age,p,.65*fade,{height:.45,side:.4,quantity:8,width:.048});
      }
    }else if(c.kind===SUN_SHROOM){
      if(c.star===2){
        // 2★ Glowing ground mycelium runners budding into 2 floor lantern spores!
        for(const side of [-1,1]){
          const bud=glyph.clone().lerp(aim,.65).add(V(0,.12,side*.85));
          this.stream('mycelium'+side,stage,glyph,bud,age+side,p,.58*fade,{height:.04,side:side*.3,quantity:5,width:.042});
          stage.orb('lantern'+side,bud.clone().add(V(0,.18+Math.sin(age*6)*.08,0)),.18*fade,age,p.light,.88*fade);
        }
      }else if(c.star>=3){
        // 3★–4★ Blue-to-gold mycelium network + 3 growth-stage translucent mushrooms catching dawn shafts!
        const nodes=3;
        for(let i=0;i<nodes;i++){
          const pos=V(c.x+c.direction*(1.1+i*1.35),.18,laneZ(c.lane+(i-1)));
          stage.fungus('stageShroom'+i,pos,(.52+i*.22)*fade,age+i,p,i/2);
          this.stream('net'+i,stage,glyph,pos,age+i*.2,{...p,color:p.accent},.54*fade,{height:.04,side:.32*(i-1),quantity:5,width:.040});
          if(c.star===4)stage.sunShaft('dawnBeam'+i,pos,2.8,.45,age+i,p.light,fade*.48);
        }
      }
    }else if(c.kind===MARIGOLD){
      if(c.star===1||c.star===2){
        stage.floralSeal('coinSeal',aim,1.15*fade,age,p.color,fade*.76);
      }else if(c.star===3){
        // 3★ Three curled golden petal-gutter tracks on the ground!
        for(let row=-1;row<=1;row++){
          const z=laneZ(c.lane+row);
          const start=V(c.x,.20,z),end=V(c.x+c.direction*4.2,.20,z);
          this.stream('gutter'+row,stage,start,end,age+row*.2,p,.68*fade,{height:.06,side:.14*row,bin:0,quantity:6,width:.062});
          stage.disc('bumper'+row,end.clone().add(V(0,.14,0)),V(-c.direction,.3,0).normalize(),.40*fade,age+row,p,fade,true);
        }
      }else if(c.star===4){
        // 4★ Six golden press-dies fed by spiral gold-foil conveyor ribbons!
        for(let i=0;i<6;i++){
          const a=i*TAU/6,pos=V(c.x+c.direction*(1.0+(i%3)*1.45),.24,laneZ(c.lane+(i<3?-1:1)));
          const clampP=smooth(between(age,3.65,4.18));
          const at=pos.clone().lerp(aim.clone().setY(.24),clampP*.48);
          stage.disc('pressDie'+i,at,unitY,.54*fade,a+age*.7,p,fade,true);
          this.stream('foilBelt'+i,stage,source,at,age+i*.16,p,.52*fade,{height:.38,side:.35,bin:0,quantity:5,width:.040});
        }
      }
    }else if(c.kind===GOLD_MAGNET){
      if(c.star===1||c.star===2){
        // 1★–2★ Dual-polarity glowing arcs
        const arcCount=c.star===2?2:1;
        for(let i=0;i<arcCount;i++){
          const col=i?p.accent:p.color;
          stage.orbit('magArc'+i,source.clone().lerp(aim,.5).setY(.45+i*.32),1.15+i*.35,.22,age*(i?-4:4),col,.62*fade);
        }
      }else if(c.star>=3){
        // 3★–4★ Four rising metallic beacon pylons / hollow magnet pillars with dual-altitude tracks!
        for(let i=0;i<4;i++){
          const a=i*TAU/4+age*.45,rad=c.star===4?2.35:1.55;
          const pos=source.clone().lerp(aim,.48).add(V(Math.cos(a)*rad,.45+(i%2)*.42,Math.sin(a)*rad*.78));
          const flip=c.star===4?smooth(between(age,2.45,3.1)):Math.sin(age*3);
          stage.magnet('magPillar'+i,pos,.66*fade,age*1.8+i,p,flip);
          this.stream('magLoop'+i,stage,pos,aim,age+i*.2,p,.52*fade,{height:.28+(i%2)*.38,side:.34,bin:0,quantity:5,width:.038});
        }
      }
    }

    for(const [i,beat] of s.beats.entries()){
      const lead=Math.min(.44,(i?beat.at-s.beats[i-1].at:beat.at)*.88);
      const q=(age-beat.at+lead)/lead;
      const twinSide=c.kind===TWIN_SUNFLOWER?(i%2?1:-1):0;
      const start=twinSide?this.emitter(c,twinSide):source.clone();
      const end=aim.clone();
      if(beat.shape==='coinReturn'||beat.shape==='metalReturn'){
        start.copy(end).add(V(.96*c.direction,.14,-.32));end.y=.44;
      }
      this.projectile(stage,c,beat.shape,i,q,start,end,i%2&&twinSide?PALETTES[SUNFLOWER]:p,c.star===4?.19:.13);
    }
  }

  rings(stage,c,t,s,p,density){
    const lift=smooth(between(t,.8,s.edges[1])),sweep=between(t,s.edges[1],s.edges[2]);
    const pull=smooth(between(t,s.edges[2],s.hold)),snap=between(t,s.resume,ECONOMY_VERDICT_AT);
    const tail=1-smooth(between(t,ECONOMY_VERDICT_AT,s.duration));
    const caster=this.emitter(c),marks=c.rite.targets;
    const magnet=c.kind===GOLD_MAGNET,mold=c.kind===MARIGOLD,count=magnet?8:12;
    const hub=center.clone().setY(mold?1.76:1.92).add(V(0,0,-.92));
    const contact=t>=s.resume&&t<=ECONOMY_VERDICT_AT+.12;
    const pulse=1-between(t,ECONOMY_VERDICT_AT,ECONOMY_VERDICT_AT+.12);
    if(lift>.01){
      if(!magnet&&!mold)stage.sunShaft('celestialRay',hub.clone().setY(.20),4.2,1.15,t,p.light,.46*lift*tail);
      for(let i=0;i<count;i++){
        const a=i*TAU/count,travel=magnet?(t<3.7?t*.38:1.406-(t-3.7)*.54):0;
        const spot=V(Math.cos(a+travel)*(5.8-pull*(magnet?1.18:.32)),
          .50+lift*(.30+i%3*.38),Math.sin(a+travel)*(3.68-pull*.28)+.24);
        if(mold){
          const tier=Math.floor(i/4),slot=i%4;
          spot.set(center.x+(slot-1.5)*(3.35-pull*.32)+(tier-1)*.52,
            .64+lift*(.28+tier*.48+(slot%2)*.26),-2.76+tier*2.52);
        }
        const rise=smooth(lift*(1.32+i%3*.18)-i*.017)*tail;
        const dst=point(choose(marks,i),.70);
        if(magnet)stage.magnet('magnetRing'+i,spot,rise*.82,t*.65+a+Math.PI*snap*(i%2?1:-1),p,pull+snap);
        else{
          const face=mold?V(0,1-.78*snap,.28+snap).normalize():hub.clone().lerp(dst,pull+snap*.12).sub(spot).normalize();
          stage.disc((mold?'mold':'heliostat')+i,spot,face,rise*(mold?.70:.72),a+t*.22,p,(1-pull*.58)*(1-snap*.42),mold);
        }
        if(sweep>.01){
          const from=magnet?hub:spot,to=magnet?spot:hub;
          if(density>.5||i%2===0)this.stream('mainFeed'+i,stage,from,to,t+i*.11,p,rise*(.48-pull*.12)*tail*(1-snap*.68),
            {height:.42+i%3*.18,side:.42,quantity:density>.75?7:4,bin:mold?0:1,width:.036});
        }
      }
      if(!magnet){
        stage.disc('hub',hub,V(0,.69,.72),lift*tail*(mold?1.08:1.18),t*.62,p,1-.48*pull,mold);
        stage.tower('hubColumn',hub.clone().setY(.22),hub,.22,p.color,t,lift*tail*.48);
      }
    }
    for(const m of marks){
      if(t>ECONOMY_VERDICT_AT+.12)break;
      const head=point(m,m.airborne?1.40:1.16),foot=point(m);
      stage.floralSeal('targetMark'+m.id,foot,.68+lift*.24,t,p.color,(.28+.48*lift)*pulse);
      if(sweep<=0)continue;
      if(magnet){
        for(const side of [-1,1]){
          const start=head.clone().add(V(side*(1.18-pull*.52),.20,.18*side));
          if(!contact)this.stream('chain'+m.id+side,stage,start,head,t+m.id*.01,p,.48,{height:.18,quantity:4,width:.052});
          else{
            const path=curve(start,head,.18,side*.16);
            const tip=stage.trace('chainClamp'+m.id+side,path,snap,t,p.light,.82*pulse,.064,.66);
            this.particle(1,tip,.10*pulse,t*7,p.light,1.6);
          }
        }
      }else{
        const tile=head.clone().add(V(0,mold?(1-pull*.76)*.48:.34,0));
        if(mold)tile.lerp(foot.clone().add(V(0,.12,0)),snap*snap);
        stage.disc('aimDisk'+m.id,tile,V(0,1,.20).normalize(),(.36+pull*.10)*pulse,t*.50+m.id,p,snap,mold);
        if(mold)stage.disc('stampBase'+m.id,foot,V(0,1,.10).normalize(),(.34+pull*.12)*pulse,-t*.38,p,.34,true);
        if(contact){
          const path=mold?curve(tile,foot,.06,.07):curve(hub,foot,.16,.32);
          const arcPt=stage.trace('daylightContact'+m.id,path,snap,t,p.light,.86*pulse,.070,.68);
          if(!mold)this.particle(1,arcPt,.095*pulse,t*6,p.light,1.6);
        }else stage.beam('focus'+m.id,tile,foot,.17,t,p.light,.34*sweep);
      }
    }
    if(c.kind===SUNFLOWER&&sweep>.01&&t<s.hold)for(const u of stage.allies??[]){
      const end=point(u,.24);
      stage.trace('warmth'+u.id,curve(hub,end,.42,.30),(sweep*1.9+u.id*.13)%1,t,p.light,.52*sweep,.042,.48);
    }
    if(magnet&&lift>.01)stage.orbit('lowTrack',center,2.15*lift,.036,t,p.accent,.58*tail);
    if(snap>.005)stage.halo('casterGlint',caster,.68+snap*.28,p.light,.42*tail);
  }

  twinSuns(stage,c,t,s,p,density){
    const lift=smooth(between(t,.8,s.edges[1])),spin=between(t,s.edges[1],s.edges[2]);
    const align=smooth(between(t,s.edges[2],s.hold)),snap=smooth(between(t,s.resume,ECONOMY_VERDICT_AT));
    const fade=1-smooth(between(t,ECONOMY_VERDICT_AT,s.duration));
    const suns=[];
    for(const [i,side] of [-1,1].entries()){
      const castFrom=this.emitter(c,side);
      const q=lift*fade,a=side*(t*1.6),color=i?p.light:p.accent;
      const top=V(side*(4.82-align*4.50),.54+lift*(1.12+side*.34),-.72+side*(.55-align*.35));
      const returnArc=between(t,6.1,s.duration);
      top.lerp(castFrom,smooth(returnArc));
      top.y+=Math.sin(returnArc*Math.PI)*.68;
      top.z+=side*Math.sin(returnArc*Math.PI)*.80;
      suns.push(top);
      if(lift<.02)continue;
      const base=V(side*5.15,.17,side*.71);
      stage.tower('solarTower'+i,base,top,.28,color,t,q*.65);
      stage.orb('dualSun'+i,top,.68*q,t*side,color,.86*fade);
      stage.halo('sunCorona'+i,top,1.65*q,color,.48*fade);
      stage.disc('petalCrown'+i,top,V(side*.22,.62,.76).normalize(),q*.96,a,i?p:PALETTES[SUNFLOWER],.68);
      stage.orbit('solarArc'+i,top,(.82+.18*spin)*q,.24*q,t,color,fade*.66,side*.15);
      if(density>.4)this.stream('supply'+i,stage,castFrom,top,t,p,.48*q,{height:.84,quantity:6,width:.038});
    }
    if(spin>0&&t<=ECONOMY_VERDICT_AT+.12)for(const m of c.rite.targets){
      const head=point(m,m.airborne?1.14:.65);
      const glow=1-between(t,ECONOMY_VERDICT_AT,ECONOMY_VERDICT_AT+.12);
      stage.floralSeal('twinMark'+m.id,point(m),.74,t,p.color,.46*lift*glow);
      for(const [i,side] of [-1,1].entries()){
        const edge=head.clone().add(V(side*(.76-align*.22)*(1-snap),0,.15));
        const color=i?p.light:p.accent;
        stage.shadow('shadow'+m.id+side,this.world.actors.entries.get(m.id),edge.clone().setY(.18),side,color,.44*glow);
        if(t>=s.resume)stage.trace('converge'+m.id+side,curve(suns[i],edge,.26,.14),snap,t,color,.78*glow,.064,.62);
        else if(align>.01)stage.ribbon('align'+m.id+side,curve(suns[i],edge,.26,.14),t,color,.36*align,.034);
      }
    }
  }

  mushroomDawn(stage,c,t,s,p,density){
    const rise=smooth(between(t,.8,s.edges[1])),mist=between(t,s.edges[1],s.edges[2]);
    const fold=smooth(between(t,s.edges[2],s.hold)),flash=between(t,s.resume,ECONOMY_VERDICT_AT);
    const tail=1-smooth(between(t,ECONOMY_VERDICT_AT,s.duration)),root=this.emitter(c).setY(.22);
    for(let i=0;i<9&&rise>.01;i++){
      const a=i*TAU/9,pnt=V(Math.cos(a)*5.38,.19,Math.sin(a)*3.50+.04);
      const slot=i%3,birth=smooth(rise*1.32-(slot*.175+i*.017));
      stage.fungus('grove'+i,pnt,(.62+slot*.38)*birth*tail,t+i,p,slot/2);
      this.stream('rootFlow'+i,stage,root,pnt,t+i*.14,{...p,color:p.accent},.46*rise*tail,{height:.03,side:.45,
        quantity:density>.60?5:3,width:.040});
      if(mist>0){
        const high=pnt.clone().lerp(center,.31).setY(.95+slot*.42+Math.sin(t+i)*.19);
        this.stream('sporeFlow'+i,stage,pnt.clone().setY(.76),high,-t,p,.38*rise*tail,
          {height:.60,side:.48,quantity:density>.65?7:4,width:.028});
      }
    }
    if(rise>.04){
      const giant=stage.fungus('primalCap',V(center.x,.38,-2.32),rise*tail*1.52,t,p,.99);
      giant.children[1].scale.y*=1-.36*fold+.30*flash;
      giant.children[1].scale.x*=1+.15*fold;
      stage.sunShaft('dawnShaft',V(center.x,.25,-2.32),3.8,1.1,t,p.light,.45*fold*tail);
    }
    if(t<=ECONOMY_VERDICT_AT+.12)for(const m of c.rite.targets){
      const foot=point(m),head=point(m,m.airborne?1.14:.70);
      const glow=1-between(t,ECONOMY_VERDICT_AT,ECONOMY_VERDICT_AT+.12);
      stage.floralSeal('sproutMark'+m.id,foot,.66,t,p.accent,(.32+.32*rise)*glow);
      if(mist>.04)for(let i=0;i<3;i++){
        const a=i*TAU/3+m.id,r=.42-fold*.15+flash*.38;
        const twig=foot.clone().add(V(Math.cos(a)*r,.24+mist*.58+flash*.30,Math.sin(a)*r*.60));
        stage.ribbon('crown'+m.id+i,curve(foot,twig,.20,.19),t,p.light,(.46+flash*.34)*glow,.032+flash*.014);
      }
      if(flash>.02){
        const tip=stage.trace('rootFront'+m.id,curve(root,foot,.08,.48),flash,t,p.light,.84*glow,.054,.64);
        this.particle(1,tip,.082*glow,t*5,p.light);
        stage.beam('daybreak'+m.id,foot,head,.14*flash,t,p.light,.48*flash*glow);
      }
    }
  }

  finale(stage,c,age,s,p,density){
    const t=economyOnHold(c,age)?s.hold:age;
    const gain=smooth(t/.8),tail=1-smooth(between(age,ECONOMY_VERDICT_AT,s.duration));
    stage.field('finalField',center,7.15,4.89,t,p.accent,gain*tail*.46);
    if(c.kind===TWIN_SUNFLOWER)this.twinSuns(stage,c,t,s,p,density);
    else if(c.kind===SUN_SHROOM)this.mushroomDawn(stage,c,t,s,p,density);
    else this.rings(stage,c,t,s,p,density);
    if(age>=ECONOMY_VERDICT_AT){
      const q=between(age,ECONOMY_VERDICT_AT,6.55);
      stage.field('finalWake',center,2.2+q*5.15,1.18+q*3.52,age,p.light,(1-q)*.58);
    }
  }

  eventVisual(stage,e,age,density){
    const p=PALETTES[e.kind],fade=1-smooth(age/.76);
    if(e.type==='almanacGold'||e.type==='economyGold'){
      const to=point(e,.78),from=e.fromX===undefined?point(e,.26):point({x:e.fromX,lane:e.fromLane},.32);
      const count=Math.min(8,e.amount);
      for(let i=0;i<count;i++){
        const q=between(age,i*.034,.63+i*.034),orb=from.clone().lerp(to,smooth(q));
        orb.add(V(Math.sin(i*2.4)*Math.sin(Math.PI*q)*.70,Math.sin(q*Math.PI)*.72,Math.cos(i*2.4)*Math.sin(q*Math.PI)*.36));
        this.particle(0,orb,fade*.13,age*10+i,p.light);
      }
      if(e.fromX!==undefined)stage.ribbon('return',curve(from,to,.40,.42),age,p.color,.62*fade,.044);
      return;
    }
    const marks=e.victims??[e];
    for(const t of marks){
      const ground=point(t),head=point(t,t.airborne?1.26:.58);
      stage.halo('flash'+t.id,head,.48+age*.26,p.light,.46*fade);
      if(e.type==='economyPlantAid'){
        // Warm rising stem-light ribbon on healed/shielded/hastened allies!
        stage.beam('allyRise'+t.id,ground,head.clone().add(V(0,.65,0)),.22,age,p.light,.58*fade);
      }
      const circleRise=e.type==='economyPlantAid'||['sunRing','eclipse','bloomMushroom','coin','coinHigh','coinRoll','coinReturn','stamp','metalReturn'].includes(e.style);
      if(circleRise)stage.floralSeal('ring'+t.id,ground,.62+age*.72,age,p.color,fade*.68);
      const count=density>.65?10:density>.4?6:3;
      for(let i=0;i<count;i++){
        const a=i*2.399963+t.id,r=age*(.75+i%3*.26),height=.34+age*(.74+i%4*.20)-age*age;
        this.particle(e.kind===MARIGOLD?0:1,ground.clone().add(V(Math.cos(a)*r,height,Math.sin(a)*r)),
          fade*.048,a+age*7,i%2?p.color:p.light,1.5);
      }
    }
  }

  update(b){
    this.used=new Set();
    for(const scene of this.scenes.values())scene.reset();
    for(const mesh of this.meshes)mesh.count=0;
    const active=b.units.filter(u=>u.skill?.economyPlant);
    const density=(this.world.reduced||this.world.quality==='still'?.27:this.world.quality==='light'?.59:1)/(active.length>1?1.4:1);
    for(const {skill:c} of active){
      const stage=this.scene('cast'+c.id),age=b.time-c.start,s=ECONOMY_SPECS[c.kind].stars[c.star-1],p=PALETTES[c.kind];
      if(c.star===5&&c.kind===SUNFLOWER)stage.allies=b.units.filter(u=>u.id!==c.source&&u.hp>0&&u.team===c.team);
      if(c.star===5)this.finale(stage,c,age,s,p,density);
      else this.lower(stage,c,b,age,s,p,density);
    }
    const marked=b.rush?[]:b.units.filter(t=>t.hp>0&&t.economyLoot?.some(m=>m.until>b.time&&m.ledger.remaining>0));
    if(marked.length){
      const stage=this.scene('lootMarks'),p=PALETTES[GOLD_MAGNET];
      for(const t of marked)stage.orbit('loot'+t.id,point(t,.59),.45,.26,b.time,p.accent,.28,.16);
    }
    this.burstsAt=this.burstsAt.filter(e=>b.time-e.at<.76);
    for(const e of this.burstsAt)this.eventVisual(this.scene(`${e.type}-${e.castId}-${e.at}-${e.defeatId??e.target??e.id}-${e.beat??0}`),
      e,Math.max(0,b.time-e.at),density);
    for(const [id,scene] of this.scenes)if(!this.used.has(id)){scene.dispose();this.scenes.delete(id);}
    for(const mesh of Object.values(this.meshes))if(mesh.count){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;}
    updateStageFragments(this.shards,b.time);this.bursts.update(b.time,this.world.reduced);
  }
  clear(){
    for(const scene of this.scenes.values())scene.dispose();
    for(const shard of this.shards)releaseStage(shard.root);
    this.scenes.clear();this.shards=[];this.burstsAt=[];this.bursts.clear();
    for(const mesh of this.meshes)mesh.count=0;
  }
  dispose(){this.clear();this.bursts.dispose();releaseStage(this.pool);}
}
import {refreshAtlasSource} from './atlas-sources.js';

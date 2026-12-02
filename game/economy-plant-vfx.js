import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {ECONOMY_SPECS,ECONOMY_VERDICT,ECONOMY_VERDICT_AT,economyOnHold,
  SUNFLOWER,TWIN_SUNFLOWER,SUN_SHROOM,MARIGOLD,GOLD_MAGNET} from './economy-plants.js';
import {TAU,StageScene,luminous,releaseStage,captureStageFragments,updateStageFragments,StageBursts} from './stage-effects.js';

const PALETTES={
  [SUNFLOWER]:{base:0x744622,color:0xe9b347,light:0xffdeb0,accent:0xffbd53},
  [TWIN_SUNFLOWER]:{base:0x773b22,color:0xffae63,light:0xffe9a7,accent:0xf98b57},
  [SUN_SHROOM]:{base:0x594c38,color:0xf0c875,light:0xffe6ac,accent:0x7fbbce},
  [MARIGOLD]:{base:0x6d481d,color:0xdca33f,light:0xffdf97,accent:0xe0b761},
  [GOLD_MAGNET]:{base:0x555347,color:0xc2a36a,light:0xffdfa7,accent:0x8ed4c1}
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
    const a=i*TAU/(count*8),r=rim*(.87+.13*Math.cos(a*count));
    if(i===0)shape.moveTo(r,0);else shape.lineTo(Math.cos(a)*r,Math.sin(a)*r);
  }
  return new T.ExtrudeGeometry(shape,{depth:.08,bevelEnabled:true,bevelThickness:.021,bevelSize:.025,bevelSegments:1,steps:1});
}

class EconomyScene extends StageScene{
  disc(key,p,normal,scale,angle,palette,open=1,mold=false){
    const node=this.use(key,()=>{
      const root=new T.Group(),petals=new T.Group();
      const back=new T.Mesh(centerpieceGeometry(.64,mold?6:12),
        new T.MeshStandardMaterial({color:mold?0xc88d30:0x9e742f,roughness:.34,metalness:.23,transparent:true,depthWrite:false,opacity:.73}));
      const pane=new T.Mesh(new T.CircleGeometry(.49,26),luminous(palette.light,.31,T.NormalBlending));
      const rim=new T.Mesh(new T.TorusGeometry(.53,.022,6,25),luminous(palette.color,.8));
      pane.position.z=.14;rim.position.z=.14;
      for(let i=0;i<(mold?6:12);i++){
        const a=i*TAU/(mold?6:12);
        const petal=new T.Mesh(new T.SphereGeometry(1,8,5),luminous(palette.color,.60,T.NormalBlending));
        petal.position.set(Math.cos(a)*.65,Math.sin(a)*.65,.02);
        petal.scale.set(.23,.11,.048);petal.rotation.z=a;
        petals.add(petal);
      }
      root.add(back,pane,rim,petals);
      if(mold){
        const die=new T.Mesh(centerpieceGeometry(.32,6),luminous(0xa56f2c,.69,T.NormalBlending));
        const dieRim=new T.Mesh(new T.TorusGeometry(.32,.013,5,18),luminous(palette.light,.61));
        die.position.z=.145;dieRim.position.z=.23;
        root.add(die,dieRim);
      }
      return root;
    });
    node.position.copy(p);node.scale.setScalar(Math.max(.001,scale));
    node.quaternion.setFromUnitVectors(unitZ,normal);node.rotateZ(angle);
    node.children[1].material.opacity=.22+open*.20;
    node.children[3].scale.set(1+open*.13,1+open*.13,1);
    return node;
  }
  tower(key,ground,top,w,color,t,alpha){
    this.beam(key+'glass',ground,top,w,t,color,alpha);
    this.beam(key+'stem',ground,top,w*.29,t,0xc18645,alpha*.90);
    const p=ground.clone().lerp(top,.4);
    this.orbit(key+'joint',p,w*1.28,.13,t,color,alpha);
  }
  fungus(key,p,size,t,palette,stage){
    const node=this.use(key,()=>{
      const group=new T.Group();
      const stem=new T.Mesh(new T.LatheGeometry([
        new T.Vector2(.22,0),new T.Vector2(.29,.13),new T.Vector2(.16,.62),new T.Vector2(.30,.87)
      ],13),luminous(0xe7c99b,.72,T.NormalBlending));
      const cap=new T.Mesh(new T.LatheGeometry([
        new T.Vector2(0,.65),new T.Vector2(.48,.68),new T.Vector2(.79,.83),new T.Vector2(.77,.99),
        new T.Vector2(.54,1.21),new T.Vector2(.22,1.36),new T.Vector2(0,1.40)
      ],20),luminous(palette.color,.65,T.NormalBlending));
      group.add(stem,cap);
      for(let i=0;i<6;i++){
        const a=i*TAU/6;
        const speck=new T.Mesh(new T.SphereGeometry(.11,7,5),luminous(palette.light,.64));
        speck.position.set(Math.cos(a)*.54,1.11,Math.sin(a)*.54);speck.scale.y=.36;
        group.add(speck);
      }
      return group;
    });
    node.position.copy(p);node.scale.set(size*(.64+.36*stage),size*(.59+.41*stage),size);
    node.rotation.set(.03*Math.sin(t*2),t*.32,.10*Math.sin(t*.8));
    node.children[1].scale.set(1+.065*Math.sin(t*3),1-.04*Math.sin(t*3),1+.065*Math.sin(t*3));
    return node;
  }
  shadow(key,actor,foot,side,palette,opacity){
    const sprite=actor?.sprite;
    if(!sprite?.material.map)return;
    const node=this.use(key,()=>{
      const m=luminous(palette,.28,T.NormalBlending);
      m.alphaTest=.055;m.map=sprite.material.map;
      return new T.Mesh(sprite.geometry.clone(),m);
    });
    node.material.map=sprite.material.map;node.material.opacity=opacity;
    node.geometry.attributes.uv.copy(sprite.geometry.attributes.uv);
    node.geometry.attributes.uv.needsUpdate=true;
    node.position.copy(foot).add(V(0,.016,0));
    node.rotation.set(-Math.PI/2,0,side*.91);
    node.scale.set(Math.abs(sprite.scale.x)*.68,sprite.scale.y*.62,1);
  }
  magnet(key,p,size,angle,palette,flip){
    const node=this.use(key,()=>{
      const group=new T.Group();
      const body=new T.Mesh(new T.TorusGeometry(.48,.091,8,22,TAU*.76),
        new T.MeshPhysicalMaterial({color:0xa1976d,emissive:0x4a3a26,emissiveIntensity:.32,
          metalness:.55,roughness:.28,transparent:true,opacity:.76,depthWrite:false}));
      const ring=new T.Mesh(new T.TorusGeometry(.49,.023,6,25),luminous(palette.light,.62));
      group.add(body,ring);
      for(const a of [0,TAU*.76]){
        const tip=new T.Mesh(new T.BoxGeometry(.22,.19,.15),luminous(a?palette.accent:palette.color,.74,T.NormalBlending));
        tip.position.set(Math.cos(a)*.48,Math.sin(a)*.48,.022);tip.rotation.z=a;group.add(tip);
      }
      return group;
    });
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
    const coin=new T.CylinderGeometry(1,1,.21,12);coin.rotateX(Math.PI/2);
    const petal=new T.IcosahedronGeometry(1,0);
    this.meshes=[
      new T.InstancedMesh(coin,luminous(0xffffff,.81,T.NormalBlending),720),
      new T.InstancedMesh(petal,luminous(0xffffff,.66,T.NormalBlending),1400)
    ];
    for(const mesh of this.meshes){mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);this.pool.add(mesh);}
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
      captureStageFragments(this.world,e,this.shards,this.bursts,{...p,reduced:this.world.reduced,
        crystal:e.kind===MARIGOLD||e.kind===GOLD_MAGNET,immediateShatter:true,burstScale:.81});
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
  stream(key,scene,start,end,t,palette,alpha,{height=.32,side=.30,bin=1,quantity=6,width=.031,speed=.9}={}){
    const route=curve(start,end,height,side);
    scene.ribbon(key,route,t,palette.color,alpha,width);
    for(let i=0;i<quantity;i++){
      const q=((t*speed+i/quantity)%1+1)%1,pos=q*(route.length-1),lo=Math.floor(pos);
      this.particle(bin,route[lo].clone().lerp(route[Math.min(lo+1,route.length-1)],pos-lo),
        (.029+(i%3)*.009)*Math.min(1,alpha*3),t*7+i,palette.light,bin===1?1.46:1);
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
    const loft=high?1.28:reflected?.26:style==='spore'?.83:.56;
    const path=curve(from,to,loft,reversing?.73:.24);
    if(style==='coinRoll'||style==='coinReturn')for(const [i,p] of path.entries()){
      const phase=i/(path.length-1);
      p.y=.23+.21*Math.abs(Math.sin(phase*3*Math.PI))+(1-phase)*(from.y-.23)+phase*(to.y-.23);
    }
    const at=stage.trace('shotTrail'+index,path,smooth(t),t,palette.color,.52,.042,.55);
    if(reflected)stage.beam('reflection'+index,from,at,.128,t,palette.light,.65);
    this.particle(coin?0:1,at,size,t*10+index,palette.light,style==='metalReturn'?1.65:1);
  }
  lower(stage,c,b,age,s,p,density){
    const source=this.emitter(c),aimUnit=b.units.find(u=>u.id===c.aim.id&&u.hp>0),aim=point(aimUnit??c.aim,.58);
    const glyph=point(c),grow=smooth(age/.72),tail=1-smooth((age-s.duration+.43)/.43),fade=grow*tail;
    stage.field('skillGround',glyph,c.star===4?5.2:2.05,c.star>=3?2.42:1.22,age,p.accent,fade*.47);
    if(c.star>=3){
      const nodes=c.star===3?(c.kind===GOLD_MAGNET?4:3):(c.kind===TWIN_SUNFLOWER?2:c.kind===SUN_SHROOM?3:c.kind===GOLD_MAGNET?4:6);
      let previous;
      for(let i=0;i<nodes;i++){
        const a=i*TAU/nodes,far=c.star===4?1:0;
        const world=source.clone().lerp(aim,.47).add(V(Math.cos(a)*(1.05+far*1.31),.41+far*(i%3)*.34,Math.sin(a)*(1.42+far*.24)));
        if(c.kind===SUNFLOWER&&c.star===3){
          const sweep=smooth(between(age,.62,2.56));
          world.set(c.x+c.direction*(.48+sweep*3.17),.58+.20*Math.sin(age*3+i),laneZ(c.lane+i-1));
        }
        if(c.kind===SUN_SHROOM){
          world.y=.19;
          stage.fungus('station'+i,world,(.55+i*.18)*fade,age+i,p,i/Math.max(1,nodes-1));
        }else if(c.kind===GOLD_MAGNET)stage.magnet('station'+i,world,.58*fade,age*2+i,p,Math.sin(age*4));
        else {
          const mold=c.kind===MARIGOLD;
          const normal=mold?unitY:aim.clone().sub(world).normalize();
          stage.disc('station'+i,world,normal,fade*(mold?.45:.58),age*.53+i,p,fade,mold);
          if(c.kind===TWIN_SUNFLOWER&&c.star===4)stage.tower('twinTower'+i,world.clone().setY(.20),world,.16,p.color,age,.48*fade);
        }
        const to=previous??source;
        this.stream('channel'+i,stage,to,world,age+i*.19,p,.40*fade,{height:c.kind===SUN_SHROOM?.039:.27,
          side:.29,quantity:density>.55?5:3,width:.035,bin:c.kind===MARIGOLD?0:1});
        previous=world.clone();
      }
    }
    if(c.kind===SUNFLOWER&&c.star===2)for(const side of [-1,1]){
      const pnt=source.clone().add(V(side*.56,.12,side*.35));
      stage.disc('mirror'+side,pnt,aim.clone().sub(pnt).normalize(),.34*fade,side*age,p,fade);
    }
    for(const [i,beat] of s.beats.entries()){
      const lead=Math.min(.42,(i?beat.at-s.beats[i-1].at:beat.at)*.87);
      const q=(age-beat.at+lead)/lead;
      const twinSide=c.kind===TWIN_SUNFLOWER?(i%2?1:-1):0;
      const start=twinSide?this.emitter(c,twinSide):source.clone();
      const end=aim.clone();
      if(beat.shape==='coinReturn'||beat.shape==='metalReturn'){
        start.copy(end).add(V(.88*c.direction,.1,-.30));end.y=.43;
      }
      this.projectile(stage,c,beat.shape,i,q,start,end,i%2&&twinSide?PALETTES[SUNFLOWER]:p,c.star===4?.18:.115);
    }
  }
  rings(stage,c,t,s,p,density){
    const lift=smooth(between(t,.8,s.edges[1])),sweep=between(t,s.edges[1],s.edges[2]);
    const pull=smooth(between(t,s.edges[2],s.hold)),snap=between(t,s.resume,ECONOMY_VERDICT_AT);
    const tail=1-smooth(between(t,ECONOMY_VERDICT_AT,s.duration));
    const caster=this.emitter(c),marks=c.rite.targets;
    const magnet=c.kind===GOLD_MAGNET,mold=c.kind===MARIGOLD,count=magnet?8:12;
    const hub=center.clone().setY(mold?1.74:1.89).add(V(0,0,-.92));
    const contact=t>=s.resume&&t<=ECONOMY_VERDICT_AT+.11;
    const pulse=1-between(t,ECONOMY_VERDICT_AT,ECONOMY_VERDICT_AT+.11);
    if(lift>.01){
      for(let i=0;i<count;i++){
        const a=i*TAU/count,travel=magnet?(t<3.7?t*.37:1.369-(t-3.7)*.52):0;
        const spot=V(Math.cos(a+travel)*(5.8-pull*(magnet?1.17:.32)),
          .49+lift*(.29+i%3*.36),Math.sin(a+travel)*(3.69-pull*.27)+.24);
        if(mold){
          const tier=Math.floor(i/4),slot=i%4;
          spot.set(center.x+(slot-1.5)*(3.35-pull*.31)+(tier-1)*.52,
            .62+lift*(.26+tier*.46+(slot%2)*.25),-2.78+tier*2.53);
        }
        const rise=smooth(lift*(1.32+i%3*.18)-i*.017)*tail;
        const dst=point(choose(marks,i),.70);
        if(magnet)stage.magnet('magnetRing'+i,spot,rise*.78,t*.62+a+Math.PI*snap*(i%2?1:-1),p,pull+snap);
        else{
          const face=mold?V(0,1-.79*snap,.27+snap).normalize():hub.clone().lerp(dst,pull+snap*.1).sub(spot).normalize();
          stage.disc((mold?'mold':'heliostat')+i,spot,face,rise*(mold?.68:.67),a+t*.21,p,(1-pull*.62)*(1-snap*.44),mold);
        }
        if(sweep>.01){
          const from=magnet?hub:spot,to=magnet?spot:hub;
          if(density>.52||i%2===0)this.stream('mainFeed'+i,stage,from,to,t+i*.11,p,rise*(.39-pull*.13)*tail*(1-snap*.72),
            {height:.41+i%3*.18,side:.43,quantity:density>.75?7:4,bin:mold?0:1,width:.031});
        }
      }
      if(!magnet){
        stage.disc('hub',hub,V(0,.69,.72),lift*tail*(mold?1.04:1.12),t*.61,p,1-.5*pull,mold);
        stage.tower('hubColumn',hub.clone().setY(.22),hub,.20,p.color,t,lift*tail*.39);
      }
    }
    for(const m of marks){
      if(t>ECONOMY_VERDICT_AT+.11)break;
      const head=point(m,m.airborne?1.41:1.16),foot=point(m);
      stage.field('targetMark'+m.id,foot,.50+lift*.26,.42+lift*.09,t,p.color,(.15+.32*lift)*pulse);
      if(sweep<=0)continue;
      if(magnet){
        for(const side of [-1,1]){
          const start=head.clone().add(V(side*(1.15-pull*.52),.20,.18*side));
          if(!contact)this.stream('chain'+m.id+side,stage,start,head,t+m.id*.01,p,.35,{height:.18,quantity:3,width:.047});
          else{
            const path=curve(start,head,.17,side*.15);
            const tip=stage.trace('chainClamp'+m.id+side,path,snap,t,p.light,.69*pulse,.056,.61);
            this.particle(1,tip,.09*pulse,t*7,p.light,1.5);
          }
        }
      }else {
        const tile=head.clone().add(V(0,mold?(1-pull*.75)*.47:.33,0));
        if(mold)tile.lerp(foot.clone().add(V(0,.12,0)),snap*snap);
        stage.disc('aimDisk'+m.id,tile,V(0,1,.20).normalize(),(.32+pull*.09)*pulse,t*.48+m.id,p,snap,mold);
        if(mold)stage.disc('stampBase'+m.id,foot,V(0,1,.10).normalize(),(.30+pull*.11)*pulse,-t*.37,p,.28,true);
        if(contact){
          const path=mold?curve(tile,foot,.06,.07):curve(hub,foot,.16,.33);
          const arc=stage.trace('daylightContact'+m.id,path,snap,t,p.light,.72*pulse,.062,.63);
          if(!mold)this.particle(1,arc,.083*pulse,t*6,p.light,1.54);
        }else stage.beam('focus'+m.id,tile,foot,.155,t,p.light,.24*sweep);
      }
    }
    if(c.kind===SUNFLOWER&&sweep>.01&&t<s.hold)for(const u of stage.allies??[]){
      const end=point(u,.23);
      stage.trace('warmth'+u.id,curve(hub,end,.41,.30),(sweep*1.9+u.id*.13)%1,t,p.light,.39*sweep,.036,.43);
    }
    if(magnet&&lift>.01)stage.orbit('lowTrack',center,2.06*lift,.033,t,p.accent,.46*tail);
    if(snap>.005)stage.halo('casterGlint',caster,.62+snap*.24,p.light,.29*tail);
  }
  twinSuns(stage,c,t,s,p,density){
    const lift=smooth(between(t,.8,s.edges[1])),spin=between(t,s.edges[1],s.edges[2]);
    const align=smooth(between(t,s.edges[2],s.hold)),snap=smooth(between(t,s.resume,ECONOMY_VERDICT_AT));
    const fade=1-smooth(between(t,ECONOMY_VERDICT_AT,s.duration));
    const suns=[];
    for(const [i,side] of [-1,1].entries()){
      const castFrom=this.emitter(c,side);
      const q=lift*fade,a=side*(t*1.5),color=i?p.light:p.accent;
      const top=V(side*(4.84-align*4.48),.51+lift*(1.1+side*.32),-.72+side*(.55-align*.34));
      const returnArc=between(t,6.1,s.duration);
      top.lerp(castFrom,smooth(returnArc));
      top.y+=Math.sin(returnArc*Math.PI)*.68;
      top.z+=side*Math.sin(returnArc*Math.PI)*.80;
      suns.push(top);
      if(lift<.02)continue;
      const base=V(side*5.17,.17,side*.71);
      stage.tower('solarTower'+i,base,top,.27,color,t,q*.55);
      stage.orb('dualSun'+i,top,.64*q,t*side,color,.75*fade);
      stage.disc('petalCrown'+i,top,V(side*.22,.62,.76).normalize(),q*.90,a,i?p:PALETTES[SUNFLOWER],.6);
      stage.orbit('solarArc'+i,top,(.78+.17*spin)*q,.22*q,t,color,fade*.53,side*.15);
      if(density>.4)this.stream('supply'+i,stage,castFrom,top,t,p,.41*q,{height:.83,quantity:6,width:.033});
    }
    if(spin>0&&t<=ECONOMY_VERDICT_AT+.10)for(const m of c.rite.targets){
      const head=point(m,m.airborne?1.14:.65);
      const glow=1-between(t,ECONOMY_VERDICT_AT,ECONOMY_VERDICT_AT+.10);
      stage.field('twinMark'+m.id,point(m),.66,.45,t,p.color,.35*lift*glow);
      for(const [i,side] of [-1,1].entries()){
        const edge=head.clone().add(V(side*(.73-align*.22)*(1-snap),0,.15));
        const color=i?p.light:p.accent;
        stage.shadow('shadow'+m.id+side,this.world.actors.entries.get(m.id),edge.clone().setY(.18),side,color,.34*glow);
        if(t>=s.resume)stage.trace('converge'+m.id+side,curve(suns[i],edge,.26,.14),snap,t,color,.63*glow,.056,.56);
        else if(align>.01)stage.ribbon('align'+m.id+side,curve(suns[i],edge,.26,.14),t,color,.25*align,.029);
      }
    }
  }
  mushroomDawn(stage,c,t,s,p,density){
    const rise=smooth(between(t,.8,s.edges[1])),mist=between(t,s.edges[1],s.edges[2]);
    const fold=smooth(between(t,s.edges[2],s.hold)),flash=between(t,s.resume,ECONOMY_VERDICT_AT);
    const tail=1-smooth(between(t,ECONOMY_VERDICT_AT,s.duration)),root=this.emitter(c).setY(.23);
    for(let i=0;i<9&&rise>.01;i++){
      const a=i*TAU/9,pnt=V(Math.cos(a)*5.39,.19,Math.sin(a)*3.52+.04);
      const slot=i%3,birth=smooth(rise*1.33-(slot*.177+i*.017));
      stage.fungus('grove'+i,pnt,(.60+slot*.37)*birth*tail,t+i,p,slot/2);
      this.stream('rootFlow'+i,stage,root,pnt,t+i*.14,{...p,color:p.accent},.36*rise*tail,{height:.03,side:.46,
        quantity:density>.60?5:3,width:.034});
      if(mist>0){
        const high=pnt.clone().lerp(center,.31).setY(.94+slot*.41+Math.sin(t+i)*.19);
        this.stream('sporeFlow'+i,stage,pnt.clone().setY(.75),high,-t,p,.29*rise*tail,
          {height:.59,side:.49,quantity:density>.65?7:4,width:.022});
      }
    }
    if(rise>.04){
      const giant=stage.fungus('primalCap',V(center.x,.38,-2.32),rise*tail*1.48,t,p,.99);
      giant.children[1].scale.y*=1-.36*fold+.29*flash;
      giant.children[1].scale.x*=1+.14*fold;
    }
    if(t<=ECONOMY_VERDICT_AT+.11)for(const m of c.rite.targets){
      const foot=point(m),head=point(m,m.airborne?1.14:.70);
      const glow=1-between(t,ECONOMY_VERDICT_AT,ECONOMY_VERDICT_AT+.11);
      stage.field('sproutMark'+m.id,foot,.56,.48,t,p.accent,(.22+.24*rise)*glow);
      if(mist>.04)for(let i=0;i<3;i++){
        const a=i*TAU/3+m.id,r=.40-fold*.15+flash*.37;
        const twig=foot.clone().add(V(Math.cos(a)*r,.22+mist*.57+flash*.29,Math.sin(a)*r*.60));
        stage.ribbon('crown'+m.id+i,curve(foot,twig,.20,.19),t,p.light,(.36+flash*.25)*glow,.027+flash*.012);
      }
      if(flash>.02){
        const tip=stage.trace('rootFront'+m.id,curve(root,foot,.08,.48),flash,t,p.light,.69*glow,.046,.60);
        this.particle(1,tip,.070*glow,t*5,p.light);
        stage.beam('daybreak'+m.id,foot,head,.12*flash,t,p.light,.36*flash*glow);
      }
    }
  }
  finale(stage,c,age,s,p,density){
    const t=economyOnHold(c,age)?s.hold:age;
    const gain=smooth(t/.8),tail=1-smooth(between(age,ECONOMY_VERDICT_AT,s.duration));
    stage.field('finalField',center,7.15,4.89,t,p.accent,gain*tail*.49);
    if(c.kind===TWIN_SUNFLOWER)this.twinSuns(stage,c,t,s,p,density);
    else if(c.kind===SUN_SHROOM)this.mushroomDawn(stage,c,t,s,p,density);
    else this.rings(stage,c,t,s,p,density);
    if(age>=ECONOMY_VERDICT_AT){
      const q=between(age,ECONOMY_VERDICT_AT,6.55);
      stage.field('finalWake',center,2.2+q*5.12,1.17+q*3.51,age,p.light,(1-q)*.52);
    }
  }
  eventVisual(stage,e,age,density){
    const p=PALETTES[e.kind],fade=1-smooth(age/.76);
    if(e.type==='almanacGold'||e.type==='economyGold'){
      const to=point(e,.76),from=e.fromX===undefined?point(e,.26):point({x:e.fromX,lane:e.fromLane},.31);
      const count=Math.min(8,e.amount);
      for(let i=0;i<count;i++){
        const q=between(age,i*.034,.63+i*.034),orb=from.clone().lerp(to,smooth(q));
        orb.add(V(Math.sin(i*2.4)*Math.sin(Math.PI*q)*.70,Math.sin(q*Math.PI)*.72,Math.cos(i*2.4)*Math.sin(q*Math.PI)*.36));
        this.particle(0,orb,fade*.12,age*10+i,p.light);
      }
      if(e.fromX!==undefined)stage.ribbon('return',curve(from,to,.40,.42),age,p.color,.52*fade,.039);
      return;
    }
    const marks=e.victims??[e];
    for(const t of marks){
      const ground=point(t),head=point(t,t.airborne?1.27:.58);
      stage.halo('flash'+t.id,head,.43+age*.21,p.light,.35*fade);
      const circleRise=e.type==='economyPlantAid'||['sunRing','eclipse','bloomMushroom','coin','coinHigh','coinRoll','coinReturn','stamp','metalReturn'].includes(e.style);
      if(circleRise)stage.field('ring'+t.id,ground,.52+age*.65,.39+age*.38,age,p.color,fade*.57);
      const count=density>.65?9:density>.4?5:3;
      for(let i=0;i<count;i++){
        const a=i*2.399963+t.id,r=age*(.71+i%3*.24),height=.34+age*(.71+i%4*.19)-age*age;
        this.particle(e.kind===MARIGOLD?0:1,ground.clone().add(V(Math.cos(a)*r,height,Math.sin(a)*r)),
          fade*.044,a+age*7,i%2?p.color:p.light,1.45);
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
      for(const t of marked)stage.orbit('loot'+t.id,point(t,.59),.45,.26,b.time,p.accent,.24,.16);
    }
    this.burstsAt=this.burstsAt.filter(e=>b.time-e.at<.76);
    for(const e of this.burstsAt)this.eventVisual(this.scene(`${e.type}-${e.castId}-${e.at}-${e.defeatId??e.target??e.id}-${e.beat??0}`),
      e,Math.max(0,b.time-e.at),density);
    for(const [id,scene] of this.scenes)if(!this.used.has(id)){scene.dispose();this.scenes.delete(id);}
    for(const mesh of this.meshes)if(mesh.count){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;}
    this.shards=updateStageFragments(this.shards,b.time);this.bursts.update(b.time,this.world.reduced);
  }
  clear(){
    for(const scene of this.scenes.values())scene.dispose();
    for(const shard of this.shards)releaseStage(shard.root);
    this.scenes.clear();this.shards=[];this.burstsAt=[];this.bursts.clear();
    for(const mesh of this.meshes)mesh.count=0;
  }
  dispose(){this.clear();this.bursts.dispose();releaseStage(this.pool);}
}

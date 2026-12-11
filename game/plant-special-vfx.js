import * as T from './three.js';
import {RULES,PLANTS,cellX,laneZ,seededRandom} from './config.js';
import {fieldMesh,luminous,releaseStage,StageBursts,captureStageFragments,updateStageFragments,TAU} from './stage-effects.js';
import {sharedGeometry} from './vfx-pool.js';
import {SPECIAL_SPECS,SPECIAL_VERDICT,specialRank,borrowedMelee} from './plant-special-specs.js';
import {beatGesture,finaleGesture,finaleContact,smooth,clamp01 as clamp} from './plant-special-choreography.js';
import {v,makeRoute,poseRoute,groundShader,surfaceShader,makeLaneSweep,poseLaneSweep,makeVerticalFlame,shapeMesh,glowing,loop,makeProp} from './plant-special-props.js';

const center=cellX((RULES.cols-1)/2);
const point=(u,y=.10)=>v(u.x,y,laneZ(u.lane));
const moving=(c,age,s)=>c.star===5?Math.min(s.hold,age)+Math.max(0,age-s.resume):age;

const themes={
  water:{counts:[1,2,4,6,8],shape:'leaf',layout:'water',specks:'drops',groundMode:0},
  ember:{counts:[1,2,3,6,12],shape:'furnace',layout:'perimeter',specks:'ash',groundMode:2},
  steam:{counts:[1,2,3,6,8],shape:'valve',layout:'above',specks:'mist',groundMode:3},
  steel:{counts:[1,2,3,4,8],shape:'magnet',layout:'perimeter',specks:'shards',groundMode:3},
  canopy:{counts:[1,2,3,6,12],shape:'canopy',layout:'above',specks:'leaves',groundMode:3},
  mirror:{counts:[1,2,3,6,6],shape:'mirror',layout:'above',specks:'shards',groundMode:3},
  wind:{counts:[3,3,3,3,3],shape:'sail',layout:'water',specks:'leaves',groundMode:3},
  quake:{counts:[1,2,3,4,10],shape:'gourd',layout:'fall',specks:'stones',groundMode:2},
  fruit:{counts:[2,2,6,6,2],shape:'fruit',layout:'opposed',specks:'drops',groundMode:2},
  blaze:{counts:[1,2,3,6,2],shape:'wall',layout:'opposed',specks:'ash',groundMode:2},
  vine:{counts:[1,2,3,6,12],shape:'vine',layout:'perimeter',specks:'drops',groundMode:0},
  stone:{counts:[1,2,3,3,6],shape:'jaw',layout:'water',specks:'stones',groundMode:2},
  dream:{counts:[1,2,3,6,12],shape:'prism',layout:'above',specks:'mist',groundMode:3},
  frost:{counts:[1,2,3,4,3],shape:'frostNode',layout:'concentric',specks:'frost',groundMode:1},
};
const quake=new Set(['quake','fruit','blaze','stone','frost']);
const feeds={
  water:[.38,.24],ember:[.18,.18],steam:[1.02,.24],steel:[.60,.12],canopy:[1.28,.12],
  mirror:[.75,.10],wind:[.84,.28],fruit:[.14,.18],blaze:[.22,.22],vine:[.60,.14],stone:[.38,.15],
  dream:[.64,.11],frost:[.30,.12],
};
const finaleBursts={
  water:[.91,0,true],ember:[.68,0,false],steam:[.72,.92,false],steel:[.81,0,false],
  canopy:[.65,0,true],mirror:[.50,0,false],wind:[.89,0,true],quake:[1.45,0,false],
  fruit:[1.30,0,false],blaze:[1.13,.95,false],vine:[.55,0,false],stone:[1.18,0,false],
  dream:[.51,0,false],frost:[.74,0,true],
};

// Accurate, volume-preserving, multi-hop pose for Squash & all 14 special plants!
export function specialPose(c,age){
  const s=specialRank(c.kind,c.star),theme=SPECIAL_SPECS[c.kind].theme;
  const clock=c.star===5&&age>=s.hold&&age<s.resume?s.hold:age;
  const impact=c.star===5?s.verdict:s.hits.at(-1).at;
  if(theme==='quake'&&c.star<5){
    if(c.star===1){
      const crouch=smooth(clock,.04,.24)*(1-smooth(clock,.24,.36));
      const hop=clamp((clock-.26)/.46),squeeze=1-smooth(Math.abs(clock-.72),.01,.16);
      const back=1-smooth(clock,.88,s.duration);
      return {frame:.12+hop*.85,dx:(c.aim.x-c.x)*smooth(clock,.26,.72)*back,
        dz:(c.aim.lane-c.lane)*RULES.laneGap*smooth(clock,.26,.72)*back,
        dy:Math.sin(Math.PI*hop)*.72,stretch:1-crouch*.24-squeeze*.28+Math.sin(Math.PI*hop)*.10};
    }
    if(c.star===2){
      // 2★: Grounded slam 1 (.69) -> squash -> crisp in-lane rebound hop -> angled dive slam 2 (1.43)
      const h1=clamp((clock-.22)/.47),sq1=1-smooth(Math.abs(clock-.69),.01,.14);
      const h2=clamp((clock-.80)/.63),sq2=1-smooth(Math.abs(clock-1.43),.01,.16);
      const go1=smooth(clock,.22,.69),back=1-smooth(clock,1.62,s.duration);
      const sideHop=Math.sin(Math.PI*h2)*.48;
      return {frame:.15+(clock<.78?h1:h2)*.82,
        dx:((c.aim.x-c.x)*go1-c.direction*sideHop*.42)*back,
        dz:((c.aim.lane-c.lane)*RULES.laneGap*go1+sideHop*.12)*back,
        dy:Math.sin(Math.PI*h1)*.68+Math.sin(Math.PI*h2)*.88,
        tilt:Math.sin(Math.PI*h2)*.22,
        stretch:1-sq1*.28-sq2*.30+(Math.sin(Math.PI*h1)+Math.sin(Math.PI*h2))*.08};
    }
    if(c.star===3){
      // 3★: Three escalating grounded parabolic hops (.64, 1.16, 1.70) stepping toward aim!
      const hops=[[0,.64,.58],[.66,1.16,.80],[1.18,1.70,1.02]];
      let dy=0,sq=0,prog=0,frame=.15;
      for(const [i,[a,b,ht]] of hops.entries()){
        if(clock>=a&&clock<=b+.14){
          const u=clamp((clock-a)/(b-a));
          dy=Math.sin(Math.PI*u)*ht;
          sq=1-smooth(Math.abs(clock-b),.01,.13);
          prog=(i+smooth(clock,a,b))/3;
          frame=.15+u*.82;
        }else if(clock>b+.14)prog=(i+1)/3;
      }
      const back=1-smooth(clock,2.60,s.duration);
      return {frame,dx:(c.aim.x-c.x)*prog*back,dz:(c.aim.lane-c.lane)*RULES.laneGap*prog*back,
        dy,stretch:1-sq*.28+dy*.05};
    }
    // 4★: Watch 4 shadows then giant main Squash leaps high & swells!
    const jump=clamp((clock-2.75)/1.11),sq=1-smooth(Math.abs(clock-3.86),.01,.18);
    const move=smooth(clock,2.75,3.86),back=1-smooth(clock,4.10,s.duration);
    return {frame:.15+jump*.82,dx:(c.aim.x-c.x)*move*back,dz:(c.aim.lane-c.lane)*RULES.laneGap*move*back,
      dy:Math.sin(Math.PI*jump)*1.22,scale:1+.34*Math.sin(Math.PI*jump)*back,stretch:1-sq*.32};
  }
  if(c.star===5)return finaleGesture(theme,age,s);
  const next=s.hits.findIndex(h=>h.at>=age);
  const current=next<0?s.hits.at(-1):s.hits[next];
  const previous=next>0?s.hits[next-1]:null;
  const active=previous&&age<previous.at+.12?previous:current;
  const motion=beatGesture(theme,age,c.earlyBeat!==undefined&&age>=c.earlyBeat&&age<c.earlyBeat+.20?c.earlyBeat:active.at);
  if(theme==='steam'&&c.star===1&&c.wakeAim){
    const jump=smooth(age,.16,impact);
    motion.dx=(c.wakeAim.x-c.x)*jump*(1-smooth(age,impact+.12,s.duration));
    motion.dz=(c.wakeAim.lane-c.lane)*RULES.laneGap*jump*(1-smooth(age,impact+.12,s.duration));
    motion.dy+=Math.sin(jump*Math.PI)*.68;
  }
  return motion;
}

export class SpecialPlantVFX{
  casts=new Map();
  shards=[];
  flights=new Map();
  constructor(world){this.world=world;this.bursts=new StageBursts(world);}
  get glowing(){return this.casts.size>0||this.bursts.live.length>0||this.shards.length>0;}
  get detail(){return this.world.reduced?.22:this.world.quality==='light'?.56:1;}
  dim(){return [...this.casts.values()].reduce((v,c)=>Math.max(v,c.dim??0),0);}

  stage(c){
    const p=SPECIAL_SPECS[c.kind],theme=themes[p.theme],root=new T.Group();
    const field=fieldMesh(sharedGeometry('special-floor',()=>new T.PlaneGeometry(2,2)),groundShader,{color:p.palette[0],extra:{mode:{value:theme.groundMode}}});
    field.position.set(c.star===5?center:c.x,.155,c.star===5?0:laneZ(c.lane));
    field.rotation.x=-Math.PI/2;
    field.scale.set(c.star===5?RULES.cell*4.2:2.4,c.star===5?RULES.lanes*.60:1.65,1);
    field.renderOrder=-5;
    root.add(field);this.world.scene.add(root);

    // For Ice-shroom: 1–4★ use crystalline frost nodes/wheels (NOT stacked hula-hoops!); 5★ uses grand perimeter frost bells!
    const propShape=p.theme==='frost'&&c.star===5?'bell':theme.shape;
    const squashTargets=c.star===5&&p.theme==='quake'?c.rite.targets:null;
    const nodes=Array.from({length:squashTargets?.length??theme.counts[c.star-1]},(_,i)=>{
      const part=new T.Group();root.add(part);
      const core=makeProp[propShape](this.world,part,p.palette);
      if(squashTargets)for(const item of part.children){
        item.material.transparent=true;item.material.depthWrite=false;
      }
      return {part,core,target:squashTargets?.[i]};
    });

    // Dedicated full-lane sweeping ribbons/curtains for Jalapeno, Torchwood, Lily Pad, Blover, Ice-shroom!
    const sweeps=[];
    const laneFlames=[];
    if(c.star<5&&['blaze','ember','water','wind','frost'].includes(p.theme)){
      const sweepCount=c.star>=3?(p.theme==='frost'&&c.star===3?5:3):c.star===2&&p.theme==='blaze'?2:1;
      const sweepStyle=p.theme==='water'||p.theme==='frost'?1:p.theme==='wind'?2:0;
      for(let i=0;i<sweepCount;i++){
        sweeps.push(makeLaneSweep(root,p.palette[i%2],p.palette[2],sweepStyle));
        if(p.theme==='blaze')laneFlames.push(makeVerticalFlame(root,p.palette[i%2],p.palette[2]));
      }
    }

    // Dedicated ground landing craters for Squash 1–4★
    const craters=c.star<5&&p.theme==='quake'?Array.from({length:c.star===4?5:c.star},()=>{
      const m=fieldMesh(sharedGeometry('special-floor',()=>new T.PlaneGeometry(2,2)),groundShader,{color:p.palette[1],extra:{mode:{value:2}}});
      m.rotation.x=-Math.PI/2;m.position.y=.162;m.visible=false;m.renderOrder=-3;root.add(m);return m;
    }):[];

    // Bespoke 1–4★ energy routes (e.g. Kelp tendrils, Magnet pull-arcs, Coffee steam ribbons, Torchwood ember channels, Umbrella deflection arcs)
    const lowerRoutes=c.star<5&&['water','ember','steam','steel','canopy','wind','vine','stone','dream','frost'].includes(p.theme)?
      Array.from({length:Math.min(6,c.star+2)},(_,i)=>makeRoute(root,p.palette[i%2?2:1],i*1.17,.36,.24)):[];

    // 5★ Target seals: crisp theme-matched ground glyphs + energy routes (NO ugly generic 2-torus cages!)
    const markers=(c.rite?.targets??[]).map(t=>{
      const m=fieldMesh(sharedGeometry('special-mark',()=>new T.PlaneGeometry(1.24,.96)),groundShader,{color:p.palette[1],extra:{mode:{value:theme.groundMode}}});
      m.position.copy(point(t,.168));m.rotation.x=-Math.PI/2;m.renderOrder=-3;root.add(m);
      const [arc,spread]=feeds[p.theme]??[0,0];
      const route=spread?makeRoute(root,p.palette[1],t.id*.71,arc,spread):null;
      // Subtle translucent vertical containment aura (only for entrapment themes, sleek low-alpha ribbon instead of 2 bulky hoops)
      let aura=null;
      if(['water','steam','steel','vine','stone','frost','ember','blaze'].includes(p.theme)){
        aura=fieldMesh(sharedGeometry('special-aura',()=>new T.CylinderGeometry(.42,.48,1.18,16,1,true)),surfaceShader,{color:p.palette[1]});
        aura.visible=false;root.add(aura);
      }
      return {id:t.id,mesh:m,aura,route,last:t};
    });

    const bridge=c.star===5&&['water','ember','steam','fruit','blaze'].includes(p.theme)?
      nodes.map((_,i)=>makeRoute(root,p.palette[1],i*.73,p.theme==='steam'?.85:.20,p.theme==='fruit'?.24:.16)):[];
    const allies=new Map();
    const dustShape=theme.specks==='drops'?sharedGeometry('special-drop',()=>new T.SphereGeometry(1,6,4)):
      sharedGeometry('special-shard',()=>new T.OctahedronGeometry(1,0));
    const dust=new T.InstancedMesh(dustShape,luminous(p.palette[1],.68),170);
    dust.count=0;dust.frustumCulled=false;root.add(dust);
    const rng=seededRandom(c.id*4913),noise=Array.from({length:170},()=>[rng(),rng(),rng(),rng()]);
    return {root,field,nodes,sweeps,laneFlames,craters,lowerRoutes,markers,bridge,allies,dust,noise,p,theme,actorCopies:new Map(),dummy:new T.Object3D()};
  }

  // Properly grounded monochrome clone alignment for BOTH 240×136 staged/almanac sprites AND reserve sprites!
  copiedPlant(entry,c,i,phase){
    const target=c.samples?.[c.star===4?i%c.samples.length:i]??{id:c.source,kind:c.kind};
    const source=this.world.actors.entries.get(target.id)?.sprite;
    if(!source?.material.map)return;
    let copy=entry.actorCopies.get(i);
    if(!copy){
      const material=luminous(0xf7f6e0,.86,T.NormalBlending);material.map=source.material.map;material.alphaTest=.04;
      material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
          '#include <map_fragment>\nfloat gray=dot(diffuseColor.rgb,vec3(.26,.65,.09));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(gray)*.80+vec3(.16,.18,.20),.76);');
      };
      copy=new T.Mesh(source.geometry.clone(),material);
      copy.scale.copy(source.scale);copy.scale.z=1;
      entry.root.add(copy);entry.actorCopies.set(i,copy);
    }
    const actor=this.world.actors,kind=target.kind;
    const clip=[PLANTS[kind]?.clips?.attack,'completed-'+kind+'-attack',kind+'-attack'].find(k=>actor.meta[k]);
    if(clip)actor.frame(copy,clip,actor.meta[clip].totalMs*Math.min(.995,phase),true);
    const part=entry.nodes[i].part;
    const padOffset=source.userData.staged||source.userData.spriteFrame?.height===136?-(30/136)*source.scale.y:0;
    copy.position.copy(part.position).add(v(0,-.42+padOffset,.14));
    copy.quaternion.copy(this.world.camera.quaternion);
    copy.scale.copy(source.scale).multiplyScalar(Math.min(1.12,Math.max(.35,part.scale.y*1.08)));
  }

  buildFlight(e,p){
    const root=new T.Group();
    shapeMesh(root,new T.IcosahedronGeometry(.22,1),p.palette[e.style==='seed'?2:1]);
    const shell=loop(this.world,root,p.palette[2],.32,Math.PI*1.25);shell.rotation.x=Math.PI/3;
    this.world.scene.add(root);this.flights.set(e.shotId,{e,root});
  }

  mirrorTarget(mark,actor,motion,clock,alpha){
    if(!actor?.sprite.material.map)return;
    const source=actor.sprite;
    if(!mark.reflection){
      const material=luminous(0xe6a0ff,.1,T.NormalBlending);
      material.map=source.material.map;material.alphaTest=.045;
      mark.reflection=new T.Mesh(source.geometry.clone(),material);
      mark.mesh.parent.add(mark.reflection);
    }
    const copy=mark.reflection;
    copy.visible=alpha>.02;
    copy.geometry.attributes.uv.copy(source.geometry.attributes.uv);copy.geometry.attributes.uv.needsUpdate=true;
    copy.quaternion.copy(source.quaternion);
    copy.scale.copy(source.scale);copy.scale.x*=-1;
    copy.position.copy(actor.root.position).add(source.position);
    copy.position.x+=(source.scale.x>0?-1:1)*motion*.76;
    copy.position.y+=Math.sin(clock*5)*motion*.12;
    copy.position.z-=motion*.16;
    copy.material.opacity=alpha;
  }

  iceTarget(mark,actor,alpha){
    if(!actor?.sprite.material.map)return;
    const source=actor.sprite;
    if(!mark.frost){
      const material=luminous(0xb2e6ff,.1,T.NormalBlending);
      material.alphaTest=.05;material.map=source.material.map;
      material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
          vec2 facet=gl_FragCoord.xy*.095;
          float frost=.5+.5*sin(facet.x*.7+facet.y*.49);
          float crack=pow(1.-abs(sin(facet.x*.93+facet.y*.63+sin(facet.y*1.4)*.44)),14.);
          diffuseColor.rgb=vec3(.30,.64,.86)+vec3(.42,.52,.56)*(crack+frost*.26);`);
      };
      mark.frost=new T.Mesh(source.geometry.clone(),material);
      mark.frost.renderOrder=2;
      mark.mesh.parent.add(mark.frost);
    }
    const copy=mark.frost;
    copy.visible=alpha>.015;
    copy.geometry.attributes.uv.copy(source.geometry.attributes.uv);
    copy.geometry.attributes.uv.needsUpdate=true;
    copy.material.map=source.material.map;copy.material.opacity=alpha;
    copy.quaternion.copy(source.quaternion);copy.scale.copy(source.scale);
    copy.position.copy(actor.root.position).add(source.position).add(v(0,.018,.047));
  }

  burst(e,p,pt,color=p.palette[1],power=1){
    const t=themes[p.theme],count=Math.max(3,Math.round(42*power*this.detail));
    this.bursts.spawn({...e,...pt,id:pt.id??e.id},{color,count,radius:1.15*power,life:.68+power*.14,
      height:t.layout==='above'?.42:.22,blades:t.specks==='leaves'||t.specks==='frost',
      dirt:t.specks==='stones'||t.specks==='ash',lightning:p.theme==='steel'&&e.star>=4&&!this.world.reduced,
      rings:['water','frost','quake'].includes(p.theme),
      jet:['steam','frost','blaze','water'].includes(p.theme)&&power>1.1?1.30*power:0});
  }

  event(e){
    if(!e.type.startsWith('special')||!SPECIAL_SPECS[e.kind])return;
    const p=SPECIAL_SPECS[e.kind];
    if(e.type==='specialPlantLaunch'){this.buildFlight(e,p);return;}
    if(e.type===SPECIAL_VERDICT){
      captureStageFragments(this.world,e,this.shards,this.bursts,{
        color:p.palette[1],reduced:this.world.reduced,burstScale:.96+this.detail*.54,
        crystal:p.theme==='frost'||p.theme==='steel',immediateShatter:true,accent:p.palette[2]});
      const [size,jet,rings]=finaleBursts[p.theme];
      this.bursts.spawn({...e,x:center,lane:(RULES.lanes-1)/2},{
        color:p.palette[0],count:Math.max(5,Math.round(48*this.detail*size)),radius:size*2.7,life:.96,
        jet,rings,blades:['mirror','wind','frost','canopy'].includes(p.theme),
        dirt:['fruit','blaze','quake','stone'].includes(p.theme),
      });
      if(p.theme==='blaze'||p.theme==='steam')for(const target of e.victims){
        this.bursts.spawn({...e,...target},{color:p.palette[0],count:4,radius:.39,life:.62,jet:1.07,rings:false});
      }
      if(quake.has(p.theme)&&!this.world.reduced)this.world.effects.shake=Math.max(this.world.effects.shake,.136*this.detail);
      return;
    }
    if(e.type==='specialPlantBeat'){
      const pt=e.point??e;
      this.burst(e,p,pt,p.palette[e.index%2],e.star>=4?1.22:.80);
      for(const victim of (e.victims??[]).slice(0,15))this.burst(e,p,victim,p.palette[1],this.world.reduced?.24:.38);
      for(const proxy of e.proxies??[])this.burst(e,p,proxy,p.palette[2],.66);
    }else if(e.type==='specialTreat'||e.type==='specialPlantIntercept'){
      this.burst(e,p,e.point??e,p.palette[2],.64);
    }
  }

  // Bespoke 1–4★ card-accurate visual choreography for ALL 14 special plants!
  poseLower(entry,c,b,age,s,rise,close,hit,fade){
    const {p,nodes,sweeps,laneFlames,craters,lowerRoutes}=entry;
    const dir=c.direction,farEdge=dir>0?RULES.spawnX:RULES.defenseX,nearEdge=dir>0?RULES.defenseX:RULES.spawnX;
    const caster=v(c.x,.36,laneZ(c.lane)),aim=v(c.aim.x,.42,laneZ(c.aim.lane));

    // Hide generic sweeps/routes by default; each theme turns on exactly what its card describes
    for(const sw of sweeps)sw.visible=false;
    for(const lf of laneFlames)lf.visible=false;
    for(const lr of lowerRoutes)lr.visible=false;

    if(p.theme==='blaze'){
      // 19 火爆辣椒 1–4★: FULL-LANE blazing fire waves & opposing molten tides!
      nodes.forEach(({part})=>{part.visible=false;});
      const lanes=c.star>=3?[c.lane-1,c.lane,c.lane+1].filter(l=>l>=0&&l<RULES.lanes):[c.lane];
      if(c.star===1){
        const front=smooth(age,.14,.85),back=smooth(age,.52,1.15);
        poseLaneSweep(sweeps[0],nearEdge,farEdge,laneZ(c.lane),.92,front,back,age,.94*fade);
        const lf=laneFlames[0];lf.visible=front>.02&&fade>.02;
        lf.position.set(T.MathUtils.lerp(nearEdge,farEdge,(front+back)*.5),.78,laneZ(c.lane));
        lf.scale.set(Math.max(.5,Math.abs(farEdge-nearEdge)*(front-back)*.95),1.15*fade,1);
        lf.material.uniforms.t.value=age;lf.material.uniforms.alpha.value=.88*fade;
      }else if(c.star===2){
        // Primary wave sweeps ALL THE WAY across the full lane, then deeper crimson back-burn sweeps back!
        const f1=smooth(age,.12,.92),b1=smooth(age,.58,1.35);
        poseLaneSweep(sweeps[0],nearEdge,farEdge,laneZ(c.lane),.98,f1,b1,age,.94*fade);
        const lf0=laneFlames[0];lf0.visible=f1>b1+.02;
        lf0.position.set(T.MathUtils.lerp(nearEdge,farEdge,(f1+b1)*.5),.76,laneZ(c.lane));
        lf0.scale.set(Math.max(.6,Math.abs(farEdge-nearEdge)*(f1-b1)),1.12*(1-b1*.5),1);
        lf0.material.uniforms.t.value=age;lf0.material.uniforms.alpha.value=.86*fade;
        const f2=smooth(age,.92,1.76),b2=smooth(age,1.38,1.98);
        poseLaneSweep(sweeps[1],farEdge,nearEdge,laneZ(c.lane),1.10,f2,b2,age,.96*fade);
        const lf1=laneFlames[1];lf1.visible=f2>b2+.02;
        lf1.position.set(T.MathUtils.lerp(farEdge,nearEdge,(f2+b2)*.5),.84,laneZ(c.lane));
        lf1.scale.set(Math.max(.6,Math.abs(farEdge-nearEdge)*(f2-b2)),1.26*fade,1);
        lf1.material.uniforms.t.value=age*1.2;lf1.material.uniforms.alpha.value=.92*fade;
      }else{
        // 3★ 3-lane branching fire veins; 4★ 6 volcanic vents + opposing molten tides across 3 full lanes!
        lanes.forEach((lane,idx)=>{
          const sw=sweeps[idx],lf=laneFlames[idx];if(!sw)return;
          const st=idx*.14,front=smooth(age,.24+st,c.star===4?2.6+st:1.65+st),back=smooth(age,s.duration-.95,s.duration-.05);
          poseLaneSweep(sw,nearEdge,farEdge,laneZ(lane),1.05,front,back,age+idx,.90*fade);
          lf.visible=front>back+.02;
          lf.position.set(T.MathUtils.lerp(nearEdge,farEdge,(front+back)*.5),.80,laneZ(lane));
          lf.scale.set(Math.max(.8,Math.abs(farEdge-nearEdge)*(front-back)),1.18*fade,1);
          lf.material.uniforms.t.value=age+idx*.3;lf.material.uniforms.alpha.value=.80*fade;
        });
      }
      return;
    }

    if(p.theme==='frost'){
      // 23 寒冰菇 1–4★: Dendritic branching frost carpet + crystalline frost nodes + altitude-tiered frost time-wheels (ZERO hula-hoops!)
      const lanes=c.star===1?[c.lane]:c.star===2?[c.lane-1,c.lane,c.lane+1]:
        [c.lane-2,c.lane-1,c.lane,c.lane+1,c.lane+2].filter(l=>l>=0&&l<RULES.lanes);
      if(c.star===1){
        nodes[0].part.visible=false;
        entry.field.scale.set(3.2*rise,2.8*rise,1);
      }else if(c.star===2){
        // Dual cold tides: low frost carpet + higher arctic wind ribbon across 3 lanes
        nodes.forEach(({part})=>{part.visible=false;});
        const f1=smooth(age,.15,1.05),f2=smooth(age,.80,1.72);
        poseLaneSweep(sweeps[0],nearEdge,farEdge,laneZ(c.lane),RULES.laneGap*2.8,f1,0,age,.74*fade);
        poseRoute(lowerRoutes[0],v(nearEdge,1.15,laneZ(c.lane)),v(farEdge,1.15,laneZ(c.lane)),f2,age,.82*fade);
      }else if(c.star===3){
        // 3★ 3 planted frost nodes along lanes spreading dendritic frost carpets & curling frost tendrils back!
        nodes.forEach(({part},i)=>{
          const row=c.lane+(i-1),x=c.x+dir*(1.6+i*1.3);
          const grow=smooth(age,.15+i*.18,.55+i*.18)*fade;
          part.visible=grow>.02;
          part.position.set(x,.18,laneZ(Math.max(0,Math.min(RULES.lanes-1,row))));
          part.rotation.set(0,age*1.4*(i%2?1:-1),0);part.scale.setScalar(.72*grow);
          poseRoute(lowerRoutes[i],caster,part.position.clone().add(v(0,.22,0)),smooth(age,.15+i*.18,.95+i*.18),age,.78*fade);
        });
        lanes.forEach((lane,idx)=>{
          const sw=sweeps[idx];if(!sw)return;
          poseLaneSweep(sw,nearEdge,farEdge,laneZ(lane),.92,smooth(age,.32+idx*.08,2.1),smooth(age,2.45,3.0),age,.68*fade);
        });
      }else{
        // 4★ Four altitude-tiered hexagonal frost time-wheels sweeping across the full board & reversing!
        nodes.forEach(({part},i)=>{
          const rev=smooth(age,2.35,3.45),dirW=i%2?1:-1;
          const x=T.MathUtils.lerp(center-dirW*4.2,center+dirW*3.8,smooth(age,.55,2.40)*(1-rev*.65));
          part.visible=rise*fade>.02;
          part.position.set(x,.32+i*.46,laneZ(Math.max(0,Math.min(RULES.lanes-1,c.lane+(i-1.5)*1.4))));
          part.rotation.set(.18,age*(rev?-2.6:2.2)*dirW,0);
          part.scale.setScalar((1.25+i*.15)*rise*fade);
        });
        entry.field.scale.set(RULES.cell*4.2*rise,RULES.lanes*.58*rise,1);
      }
      return;
    }

    if(p.theme==='quake'){
      // 17 窝瓜 1–4★: Ground craters right at landing points + 4★ staggered leaping shadows!
      if(c.star<4){
        nodes.forEach(({part})=>{part.visible=false;});
        const hits=c.star===3?s.hits.slice(0,3):s.hits;
        hits.forEach((h,i)=>{
          const cr=craters[i];if(!cr)return;
          const born=smooth(age,h.at-.03,h.at+.08)*(1-smooth(age,s.duration-.35,s.duration));
          cr.visible=born>.01;
          const frac=c.star===3?(i+1)/3:1;
          cr.position.set(T.MathUtils.lerp(c.x,c.aim.x,frac),.165,laneZ(T.MathUtils.lerp(c.lane,c.aim.lane,frac)));
          cr.scale.setScalar((1.15+i*.22)*born);
          cr.material.uniforms.t.value=age;cr.material.uniforms.alpha.value=.86*born;
        });
      }else{
        // 4★ Four translucent squash shadows leaping onto staggered targets before enlarged main Squash slams!
        nodes.forEach(({part},i)=>{
          const at=s.hits[i]?.at??2.0;
          const pre=smooth(age,at-.72,at-.24),drop=smooth(age,at-.22,at)**2.2;
          const after=1-smooth(age,at+.22,at+.58);
          part.visible=pre*after>.01;
          const x=c.x+dir*(1.05+i*1.05),z=laneZ(Math.max(0,Math.min(RULES.lanes-1,c.lane+(i%3-1))));
          part.position.set(x,.18+pre*(1-drop)*(1.65+(i%2)*.55)+.45,z);
          part.scale.set(.78*pre*after,(.78-drop*.22)*pre*after,.78*pre*after);
          if(craters[i]){
            const cb=smooth(age,at-.02,at+.08)*fade;
            craters[i].visible=cb>.01;craters[i].position.set(x,.165,z);
            craters[i].scale.setScalar(1.25*cb);craters[i].material.uniforms.t.value=age;craters[i].material.uniforms.alpha.value=.78*cb;
          }
        });
        if(craters[4]){
          const mainAt=s.hits[4]?.at??3.86,mb=smooth(age,mainAt-.03,mainAt+.08)*fade;
          craters[4].visible=mb>.01;craters[4].position.set(c.aim.x,.165,laneZ(c.aim.lane));
          craters[4].scale.setScalar(2.1*mb);craters[4].material.uniforms.t.value=age;craters[4].material.uniforms.alpha.value=.92*mb;
        }
      }
      return;
    }

    if(p.theme==='ember'){
      // 11 火炬树桩 1–4★: 1★/2★ coal charge & lane flame streak; 3★ 3 ember trenches; 4★ 6 furnace towers!
      if(c.star<=2){
        nodes.forEach(({part})=>{part.visible=false;});
        if(c.star===2){
          const front=smooth(age,.85,1.52),back=smooth(age,1.35,1.95);
          poseLaneSweep(sweeps[0],c.x,c.x+dir*RULES.cell*5,laneZ(c.lane),.72,front,back,age,.92*fade);
        }
        poseRoute(lowerRoutes[0],caster.clone().add(v(0,.35,0)),aim,smooth(age,.15,.70),age,.85*fade);
      }else if(c.star===3){
        nodes.forEach(({part},i)=>{
          const row=Math.max(0,Math.min(RULES.lanes-1,c.lane+i-1));
          const lit=smooth(age,.25+i*.32,.65+i*.32)*fade;
          part.visible=lit>.02;
          part.position.set(c.x+dir*(1.4+i*1.15),.18,laneZ(row));
          part.scale.setScalar(.58*lit);
          poseLaneSweep(sweeps[i],c.x,c.x+dir*RULES.cell*5,laneZ(row),.64,smooth(age,.25+i*.35,1.8+i*.25),smooth(age,2.55,3.0),age,.82*fade);
        });
      }else{
        nodes.forEach(({part},i)=>{
          const row=Math.max(0,Math.min(RULES.lanes-1,c.lane+(i%3)-1)),colOff=i<3?1.5:3.8;
          part.visible=rise*fade>.02;
          part.position.set(c.x+dir*colOff,.20,laneZ(row));part.scale.setScalar(.72*rise*fade);
          if(i<lowerRoutes.length)poseRoute(lowerRoutes[i],caster.clone().add(v(0,.4,0)),part.position.clone().add(v(0,.55,0)),smooth(age,.4+i*.15,1.8+i*.15),age,.76*fade);
        });
        [c.lane-1,c.lane,c.lane+1].filter(l=>l>=0&&l<RULES.lanes).forEach((lane,idx)=>{
          if(sweeps[idx])poseLaneSweep(sweeps[idx],nearEdge,farEdge,laneZ(lane),.82,smooth(age,2.2+idx*.18,3.9),smooth(age,4.1,4.6),age,.86*fade);
        });
      }
      return;
    }

    if(p.theme==='water'){
      // 10 睡莲 1–4★: Ripples, twin floating shields, 4 reel-back ribbons, 4★ 6-leaf floating bridge pressing 3 waves!
      nodes.forEach(({part},i)=>{
        const open=smooth(age,.08+i*.07,.48+i*.07)*fade;
        part.visible=c.star>=2&&open>.02;
        if(!part.visible)return;
        if(c.star===2){
          const side=i?1:-1;
          part.position.set(c.x+side*.72,.18+.06*Math.sin(age*5+i),laneZ(c.lane)+side*.62);
          part.scale.setScalar(.58*open);part.rotation.set(0,age*side,0);
        }else if(c.star===3){
          const a=i*TAU/4,sweep=smooth(age,.15,1.35)*(1-smooth(age,1.35,2.45)*.55);
          part.position.set(c.x+Math.cos(a)*2.2*sweep,.20,laneZ(c.lane)+Math.sin(a)*1.6*sweep);
          part.scale.setScalar(.54*open);part.rotation.y=-a;
          poseRoute(lowerRoutes[i],part.position,caster,smooth(age,1.1,2.4),age,.72*fade);
        }else{
          const row=Math.max(0,Math.min(RULES.lanes-1,c.lane+(i%3)-1)),step=i<3?1.5:3.6;
          part.position.set(c.x+dir*step,.22+.18*Math.sin(age*5-i*.8),laneZ(row));
          part.scale.setScalar(.82*open);part.rotation.y=0;
        }
      });
      if(c.star===4)[c.lane-1,c.lane,c.lane+1].filter(l=>l>=0&&l<RULES.lanes).forEach((lane,idx)=>{
        if(sweeps[idx])poseLaneSweep(sweeps[idx],nearEdge,farEdge,laneZ(lane),.92,smooth(age,2.2+idx*.22,3.85),smooth(age,4.0,4.5),age,.82*fade);
      });
      return;
    }

    if(p.theme==='wind'){
      // 16 三叶草 1–4★: Twisted 3-leaf wind fins driving crisp sweeping emerald wind gusts!
      nodes.forEach(({part},i)=>{
        const a=i*TAU/3+age*(c.star>=3?7.2:5.4);
        part.visible=rise*fade>.02;
        part.position.set(c.x+Math.cos(a)*.75,.52+.12*i,laneZ(c.lane)+Math.sin(a)*.62);
        part.rotation.set(.25,-a,.35);part.scale.setScalar((.54+c.star*.08)*rise*fade);
      });
      const lanes=c.star===1?[c.lane]:[c.lane-1,c.lane,c.lane+1].filter(l=>l>=0&&l<RULES.lanes);
      lanes.forEach((lane,idx)=>{
        const sw=sweeps[idx];if(!sw)return;
        const reachX=c.star===4?farEdge:c.x+dir*RULES.cell*(c.star+3);
        poseLaneSweep(sw,c.x,reachX,laneZ(lane),1.05,smooth(age,.18+idx*.12,s.duration-.35),smooth(age,s.duration-.65,s.duration),age+idx,.84*fade);
      });
      if(c.star>=2){
        for(let i=0;i<Math.min(lowerRoutes.length,c.star);i++){
          const side=i%2?1:-1;
          poseRoute(lowerRoutes[i],caster.clone().add(v(0,.3+.22*i,0)),v(c.x+dir*4.2,.55+.35*i,laneZ(c.lane)+side*1.2),smooth(age,.2+i*.2,s.duration-.3),age,.76*fade);
        }
      }
      return;
    }

    if(p.theme==='vine'){
      // 20 缠绕水草 1–4★: Creeping dark-teal vines reaching directly to targets & coiling taut!
      nodes.forEach(({part},i)=>{
        const open=smooth(age,.10+i*.08,.55+i*.08)*fade;
        part.visible=open>.02;
        const row=c.star>=2?Math.max(0,Math.min(RULES.lanes-1,c.lane+(i%3)-1)):c.lane;
        const tx=c.star===1?aim.x:c.x+dir*(1.1+(i%3)*1.15);
        part.position.set(tx,.16,laneZ(row));
        part.rotation.set(0,age*2.2*(i%2?1:-1)+i,-.25*close);
        part.scale.setScalar((.62+c.star*.07)*open);
        if(lowerRoutes[i])poseRoute(lowerRoutes[i],caster,v(tx,.28,laneZ(row)),smooth(age,.10+i*.1,s.duration-.35),age,.80*fade);
      });
      return;
    }

    // Remaining lower-star themes (steam, steel, canopy, mirror, fruit, stone, dream) with crisp card-aligned staging!
    const trim=nodes.length;
    for(const [i,{part,core}] of nodes.entries()){
      const k=i/trim,side=i%2?1:-1;
      const open=smooth(age,.08+i*.07,.48+i*.07);
      const a=k*TAU+age*(i%2?.65:-.45);
      let x=c.x+dir*(.85+i*.75),z=laneZ(c.lane)+(c.star>=3?((i%3)-1)*RULES.laneGap*.85:side*.42);
      let y=.26+open*(.28+(i%2)*.24),rx=.06,ry=dir<0?Math.PI:0,rz=.16*side*Math.sin(age*4+i);
      if(p.theme==='steam'){
        const dest=c.star===1&&c.wakeAim?v(c.wakeAim.x,.22,laneZ(c.wakeAim.lane)):v(c.x+Math.cos(a)*1.4,.22,laneZ(c.lane)+Math.sin(a)*1.1);
        x=dest.x;y=dest.y;z=dest.z;ry=age*1.4;
        if(lowerRoutes[i])poseRoute(lowerRoutes[i],caster.clone().add(v(0,.3,0)),aim,smooth(age,.15+i*.14,s.duration-.3),age,.76*fade);
      }else if(p.theme==='steel'){
        x=c.x+Math.cos(a)*(1.1+c.star*.45);z=laneZ(c.lane)+Math.sin(a)*(1.0+c.star*.35);y=.68+(i%2)*.42;ry=age*2.5*side;
        if(lowerRoutes[i])poseRoute(lowerRoutes[i],v(x,y,z),aim,smooth(age,.18+i*.15,s.duration-.25),age,.78*fade);
      }else if(p.theme==='canopy'){
        x=c.x+Math.cos(a)*1.15;z=laneZ(c.lane)+Math.sin(a)*1.05;y=1.18+(i%3)*.28;rx=.32*Math.sin(age*5+i);ry=-a;
        if(lowerRoutes[i])poseRoute(lowerRoutes[i],v(x,y,z),aim,smooth(age,.2+i*.15,s.duration-.25),age,.74*fade);
      }else if(p.theme==='mirror'){
        const at=s.hits[i]?.at??s.hits.at(-1).at;
        if(c.star===1){
          const melee=borrowedMelee(c.samples?.[0]?.kind);
          const lunge=melee?smooth(age,at-.26,at)*(1-smooth(age,at+.08,s.duration)):0;
          x=c.x+(c.aim.x-c.x)*lunge;y=.54;z=laneZ(c.lane);
        }else{
          x=c.x+dir*(.75+(i%3)*1.15);z=laneZ(Math.max(0,Math.min(RULES.lanes-1,c.lane+(i%3)-1)));y=.72+(i>>1)*.32;
        }
        ry=0;rx=0;rz=0;
      }else if(p.theme==='fruit'){
        const spread=c.star===1?.45*(1-close*.95):c.star===2?.55:1.15;
        x=c.x+side*spread*(1-close*.45);
        y=c.star===2&&i===1?.42+smooth(age,.52,1.18)*.88:.42+(i%2)*.36;
        z=laneZ(c.lane)+(c.star>=3?(i%3-1)*.95:0);
      }else if(p.theme==='stone'){
        x=c.star===1?aim.x:c.x+dir*(1.1+i*1.1);z=laneZ(c.star>=3?Math.max(0,Math.min(RULES.lanes-1,c.lane+(i%3)-1)):c.lane);
        y=.48;ry=dir<0?Math.PI:0;
      }else if(p.theme==='dream'){
        x=c.x+dir*(1.05+(i%3)*1.15);z=laneZ(Math.max(0,Math.min(RULES.lanes-1,c.lane+(i%3)-1)));
        y=.82+.22*Math.sin(age*3.5+i);ry=side*.38;
      }
      const scale=Math.max(.001,open*fade*(.55+c.star*.11));
      part.visible=scale>.01;
      part.position.set(x,y,z);part.rotation.set(rx,ry,rz);part.scale.setScalar(scale);
      if(core.material?.uniforms?.alpha){
        core.material.uniforms.t.value=age;core.material.uniforms.alpha.value=scale*(this.world.reduced?.46:.78);
      }
      if(entry.theme.shape==='jaw'){
        const gap=.24+.42*(1-hit)*(.76+.24*Math.sin(age*7+i));
        part.userData.jaws[0].position.y=gap;part.userData.jaws[1].position.y=-gap*.64;
      }
      if(p.theme==='mirror'){
        const at=s.hits[i]?.at??s.hits.at(-1).at;
        this.copiedPlant(entry,c,i,beatGesture('mirror',age,at).frame);
      }
    }
  }

  pose(entry,c,b){
    const s=specialRank(c.kind,c.star),{p,theme}=entry;
    const age=b.time-c.start,clock=moving(c,age,s),full=c.star===5;
    const end=full?s.verdict:s.hits.at(-1).at;
    const rise=smooth(age,.07,full?s.edges[1]:s.duration*.36);
    const close=full?smooth(clock,s.edges[2],s.hold):smooth(age,s.duration*.52,end);
    const hit=smooth(age,end-.12,end),fade=1-smooth(age,Math.max(end+.18,s.duration-.68),s.duration);
    entry.field.material.uniforms.t.value=clock;
    entry.field.material.uniforms.alpha.value=(full?.62:.48)*rise*fade;
    entry.dim=full?rise*fade*(p.theme==='dream'||p.theme==='frost'?.18:.10):0;

    if(!full){
      this.poseLower(entry,c,b,age,s,rise,close,hit,fade);
    }else{
      const contact=finaleContact(age,s);
      const trim=entry.nodes.length,units=new Map(b.units.map(t=>[t.id,t]));
      for(const [i,{part,core,target}] of entry.nodes.entries()){
        const k=i/trim,side=i%2?1:-1;
        const a=k*TAU+clock*(i%2?.42:-.28);
        const stagger=target?i%3:i;
        const open=smooth(age,.10+stagger*.065,Math.max(.32,1.38+stagger*.115));
        const r=(1-close*.30)*(2.55+(i%3)*.85);
        let x=center+Math.cos(a)*r,z=Math.sin(a)*r*.86;
        let y=.24+open*(.24+(i%3)*.28),rx=.04,ry=-a,rz=.16*side*Math.sin(clock*4+i);
        if(theme.layout==='above'){y+=open*(.92+.44*(i%3));ry+=clock*.30;}
        if(theme.layout==='perimeter'){z=side*r;y+=open*.62;}
        if(theme.layout==='water'){y+=.34*Math.sin(clock*4.8-i*.75)*open;rx=close*.68*side;}
        if(theme.layout==='opposed'){
          const d=3.92*open*(1-close*.70);
          x=center+d*side;z=(i>>1)*.66;
          y+=1.32+Math.sin(clock*3.4+i)*.14;rz+=side*close*.24;
        }
        if(theme.layout==='fall'){
          const t=units.get(target?.id)??entry.markers[i]?.last??c.aim;
          const tier=i%3,pre=smooth(clock,.95+tier*.16,1.86+tier*.14);
          const drop=contact.reach**2.1,bump=Math.sin(contact.rebound*Math.PI)*.38;
          x=t.x;z=laneZ(t.lane);y=pre*(1-drop)*(1.48+tier*.60)+bump;rz=side*drop*.08;
        }
        if(theme.layout==='concentric'){
          // 5★ Ice-shroom grand frost bells framing the OUTER arena cleanly!
          x=center;z=0;y=.78+i*.34;
          rx=-.18+i*.14;ry=clock*(.78+i*.22)*side;
        }
        const {snap,rebound}=contact;
        switch(p.theme){
          case 'water': rx+=side*(-1.22*snap+.56*rebound); y-=.34*snap*(1-rebound);break;
          case 'ember': y-=close*.38;part.children[0].material.emissiveIntensity=.18+.68*snap*(1-rebound);break;
          case 'steam': y+=.26*Math.sin(clock*4+i)*(1-close)-close*.30;rx-=snap*.42;break;
          case 'steel': ry+=side*Math.PI*snap;rx+=side*.62*snap;break;
          case 'canopy':rx+=side*(close*.72-1.60*snap);y+=.86*snap*(1-rebound);break;
          case 'mirror':
            x=center+((i%3)-1)*2.15;z=(i<3?-1.48:1.68)+side*.30;
            y=1.42+(i%3)*.22+(i<3?.52:0);ry=side*(.30+.42*close-.50*snap);rx=.18+side*.40*snap;break;
          case 'wind': {
            const lift=smooth(contact.reach,i*.18,.54+i*.21);
            x=center+Math.cos(i*TAU/3)*r*.68;z=Math.sin(i*TAU/3)*r*.78;
            y=.42+i*.70+.74*lift;rx=side*(-.34-close*.62+lift*2.20);break;
          }
          case 'fruit': {
            const split=smooth(clock,s.edges[1]+i*.24,s.edges[2]-.21+i*.09);
            x=center+side*(3.80-2.68*close-.11*snap+1.88*rebound);
            const skin=part.userData.skin;
            skin.position.set(side*(split*.62+rebound*.92),split*.32+rebound*.34,0);
            skin.rotation.z=side*(split*.82+rebound*1.36);
            core.scale.set(1-.18*close-.14*snap,1+.14*close+.22*snap,1+.08*close);break;
          }
          case 'blaze':
            y=.22;ry=side*Math.PI*.5;rx=.02;rz=side*(.09*close-.18*snap);
            x=center+side*(3.55-2.08*close+.88*rebound);break;
          case 'vine':ry-=side*close*.90;rz-=snap*.52;y-=snap*.70;break;
          case 'stone': y-=.26*snap;break;
          case 'dream':ry+=side*(.70*close-1.20*snap);y-=snap*.40;break;
          case 'frost':ry+=side*(1-i*.33)*snap*.72;rx-=snap*.14;break;
        }
        const radius=theme.layout==='concentric'?(2.35+i*1.15):1;
        const width=(p.theme==='fruit'?1.48:p.theme==='wind'?1.86:1)*radius;
        const scale=Math.max(.001,open*fade);
        part.visible=scale>.01;
        part.scale.set(scale*width*(1+hit*.14),scale*(1-close*.18+hit*.10),scale*width);
        if(p.theme==='blaze')part.scale.set(scale*RULES.lanes*.60,scale*(1.38-.28*close),scale);
        if(theme.layout==='fall'){
          part.scale.y*=1-.22*contact.snap*contact.falloff;
          y+=.10+.78*part.scale.y;
          for(const gourd of part.children)if(gourd.material)gourd.material.opacity=fade*(.58+.36*contact.snap);
        }
        part.position.set(x,y,z);part.rotation.set(rx,ry,rz);
        if(core.material?.uniforms?.alpha){
          core.material.uniforms.t.value=clock;core.material.uniforms.alpha.value=scale*(this.world.reduced?.46:.74);
        }
        if(p.theme==='blaze'){
          for(const [layer,sheet] of part.children.entries()){
            sheet.material.uniforms.t.value=clock+layer*.18;
            sheet.material.uniforms.alpha.value=scale*(this.world.reduced?.48:.80)*(1-layer*.24);
          }
        }
        if(theme.shape==='jaw'){
          const gap=.26+(.28+(1-close)*(.44+Math.sin(clock*7+i)*.16))*(1-contact.snap)+.36*contact.rebound;
          part.userData.jaws[0].position.y=gap;part.userData.jaws[1].position.y=-gap*.64;
        }
        if(p.theme==='mirror'){
          const intro=smooth(clock,.42+i*.10,1.54+i*.14);
          const phase=age<s.resume?intro*(.60-.26*close):.35+.58*contact.snap;
          this.copiedPlant(entry,c,i,phase);
        }
      }

      entry.bridge.forEach((link,i)=>{
        const source=entry.nodes[i].part.position,next=entry.nodes[(i+1)%entry.nodes.length].part.position;
        const base=p.theme==='steam'?1.30:.16;
        const at=(clock+(i%3)*.32)%1.26,phase=contact.reach>0?contact.reach:Math.max(.08,at/1.26);
        poseRoute(link,v(source.x,base,source.z),v(next.x,base,next.z),phase,clock,.72*rise*fade*(1-contact.rebound));
      });

      for(const marker of entry.markers){
        const {id,mesh,aura,route}=marker,t=units.get(id);
        if(t)marker.last={x:t.x,lane:t.lane};
        mesh.position.copy(point(marker.last,.168));
        const actor=this.world.actors.entries.get(id),height=actor?.height??1.1;
        mesh.material.uniforms.t.value=clock+id*.06;
        mesh.material.uniforms.alpha.value=rise*fade*(age<=end?.78:.26)*(this.world.reduced?.67:1);
        if(aura){
          aura.visible=Boolean(t&&age<end&&age>s.edges[1]-.25);
          if(aura.visible){
            const factor=smooth(clock,s.edges[1]-.25,s.edges[2])*(1-close*.15);
            const squeeze=contact.snap*.32;
            aura.position.copy(point(t,.56*height));
            aura.scale.set((1-squeeze)*factor,height*.85*factor,(1-squeeze)*factor);
            aura.material.uniforms.t.value=clock+id*.2;
            aura.material.uniforms.alpha.value=factor*.36*(this.world.reduced?.65:1);
          }
        }
        if(route){
          const k=id%entry.nodes.length,source=entry.nodes[k]?.part.position??v(center,.12,0);
          const from=p.theme==='ember'||p.theme==='blaze'?v(source.x,.14,source.z):source;
          const progress=contact.reach||smooth(clock,s.edges[1]+(id%3)*.11,s.edges[2])*.84;
          const alpha=fade*rise*(contact.reach||.52)*(1-contact.rebound)*.88;
          let y=.24;
          if(p.theme==='vine')y+=height*.36*(1-contact.snap);
          if(p.theme==='blaze'||p.theme==='frost')y+=height*.80*contact.snap;
          poseRoute(route,from,point(marker.last,y),progress,clock,alpha);
        }
        if(p.theme==='dream'&&actor&&!actor.dead){
          const motion=smooth(clock,s.edges[1],s.edges[1]+.82)*(1-smooth(clock,s.edges[2]-.55,s.hold));
          this.mirrorTarget(marker,actor,motion,clock,fade*.40*smooth(clock,s.edges[1],s.edges[1]+.38)*(1-contact.snap));
        }else if(marker.reflection)marker.reflection.visible=false;
        if(p.theme==='frost'&&actor&&!actor.dead){
          const frozen=smooth(clock,s.edges[1],s.edges[2]);
          this.iceTarget(marker,actor,frozen*(.28+.24*contact.snap)*(1-contact.rebound));
        }else if(marker.frost)marker.frost.visible=false;
      }

      if(p.theme==='water'||p.theme==='steam'){
        const warm=p.theme==='steam';
        for(const t of b.units){
          if(t.team!==c.team||t.hp<=0||t.id===c.source)continue;
          if(!entry.allies.has(t.id)){
            const shield=fieldMesh(sharedGeometry('special-shield',()=>new T.CylinderGeometry(.34,.58,1.42,16,1,true)),surfaceShader,{color:p.palette[2]});
            entry.root.add(shield);entry.allies.set(t.id,shield);
          }
          const shield=entry.allies.get(t.id),height=this.world.actors.entries.get(t.id)?.height??1.1;
          shield.position.copy(point(t,.18+height*.36));shield.scale.y=height*.80;
          shield.material.uniforms.t.value=clock+t.id*.20;
          shield.material.uniforms.alpha.value=fade*(.20*smooth(clock,s.edges[1],s.edges[2])*(1-close*.70)+
            .40*Math.sin(contact.rebound*Math.PI)+Number(warm)*.20*contact.snap*(1-contact.rebound));
        }
        for(const [id,shield] of entry.allies)shield.visible=units.get(id)?.hp>0;
      }
    }

    const count=Math.ceil(165*this.detail*(full?1:.42)*rise*fade),extent=full?4.85:2.25;
    for(let i=0;i<count;i++){
      const [h,w,d,f]=entry.noise[i],a=i*2.3999+clock*(h>.5?1.7:-1.4),radius=extent*(.14+.86*w)*(1-close*.72);
      const y=.14+((d+clock*(p.theme==='steam'?.70:.28))%1)*(full?2.22:.84);
      entry.dummy.position.set((full?center:c.x)+Math.cos(a)*radius,y,
        (full?0:laneZ(c.lane))+Math.sin(a)*radius*.80);
      entry.dummy.rotation.set(clock*1.4+i*.12,h*TAU,d*TAU);
      const size=(.026+f*.054)*fade;
      entry.dummy.scale.set(size*(theme.specks==='leaves'?2.6:1),size*(theme.specks==='drops'?1.72:.78),size);
      entry.dummy.updateMatrix();entry.dust.setMatrixAt(i,entry.dummy.matrix);
    }
    entry.dust.count=count;entry.dust.instanceMatrix.needsUpdate=true;
  }

  update(b){
    const current=new Set();
    for(const u of b.units){
      const c=u.skill;
      if(!c?.specialPlant)continue;
      current.add(c.id);
      if(!this.casts.has(c.id))this.casts.set(c.id,this.stage(c));
      this.pose(this.casts.get(c.id),c,b);
    }
    for(const [id,entry] of this.casts)if(!current.has(id)){releaseStage(entry.root);this.casts.delete(id);}
    for(const [id,{e,root}] of this.flights){
      const shot=b.projectiles.find(s=>s.id===id);
      if(!shot){releaseStage(root);this.flights.delete(id);continue;}
      const f=clamp(shot.t/e.duration);
      root.position.set(shot.x,.34+Math.sin(Math.PI*f)*(e.style==='reflect'?.94:.38),shot.z);
      root.rotation.set(e.at+f*5,f*8,f*10);
    }
    updateStageFragments(this.shards,b.time);this.bursts.update(b.time,this.world.reduced);
  }
  clear(){
    for(const {root} of this.casts.values())releaseStage(root);
    for(const {root} of this.flights.values())releaseStage(root);
    for(const {root} of this.shards)releaseStage(root);
    this.casts.clear();this.flights.clear();this.shards.length=0;this.bursts.clear();
  }
  dispose(){this.clear();this.bursts.dispose();}
}

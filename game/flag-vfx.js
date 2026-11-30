import * as T from './three.js';
import {RULES,cellX,laneZ,seededRandom} from './config.js';
import {FLAG,FLAG_SKILLS,flagFinaleMotion,flagProgress as p} from './flag-skill.js';
import {StageBursts,TAU,fieldMesh,column,luminous,releaseStage,captureStageFragments,updateStageFragments} from './stage-effects.js';
import {makeGlow,ring} from './visuals.js';

const CENTER=(cellX(0)+cellX(RULES.cols-1))*.5, WIDTH=RULES.cols*RULES.cell;
const RED=0xf43129, BLOOD=0x9a162a, GOLD=0xffa04e, CORE=0xffdfb0;
const WALK='reanim-classic-flag-zombie-walk';
const lerp=T.MathUtils.lerp;
const shaders=(node,age,opacity)=>{node.material.uniforms.t.value=age;node.material.uniforms.alpha.value=opacity;};
const bump=(age,a,b,c)=>p(age,a,b)*(1-p(age,b,c));
const standardAt=(stage,i)=>stage.standardImpact+i*stage.standardGap;
const standardPlace=(i,direction)=>({x:CENTER+direction*((i%3)-1)*2.85+(Math.floor(i/3)-2)*.28,row:i%5-2});
const fieldCode=`
  float cloud(vec2 q){return .56+.24*sin(q.x*17.+q.y*23.+t*2.)+.14*sin(q.y*64.-q.x*28.-t);}
  void main(){
    vec2 v=(q-.5)*2.;float r=length(v),a=atan(v.y,v.x);
    float n=cloud(v);float edge=1.-smoothstep(.32,.92+n*.08,r);
    float bands=pow(.5+.5*sin(r*27.-t*5.+n*2.4),7.);
    float split=exp(-abs(sin(a*8.+sin(r*44.)*.31))*30.)*
      pow(max(0.,1.-r),.45)*smoothstep(.10,.25,r);
    vec3 red=mix(tint,vec3(.95,.22,.047),split*.83+bands*.14);
    gl_FragColor=vec4(red,alpha*edge*(n*.53+.26*bands+.50*split));
  }`;

function ground(w,d,color=BLOOD){
  const mesh=fieldMesh(new T.PlaneGeometry(w,d),fieldCode,{color});
  mesh.rotation.x=-Math.PI/2;mesh.position.y=.133;
  return mesh;
}

function veil(w,h){
  return fieldMesh(new T.PlaneGeometry(w,h),`void main(){
    vec2 v=(q-.5)*2.;
    float r=length(v);
    float fog=.57+.24*sin(v.x*12.+sin(v.y*23.-t*3.))+.17*sin(v.x*31.-v.y*28.+t*1.45);
    float storm=exp(-abs(sin(v.x*9.-v.y*7.+sin(v.y*35.)*.34))*67.);
    float fringe=1.-smoothstep(.31,1.04,r);
    vec3 color=mix(vec3(.048,.003,.017),vec3(.47,.025,.043),fog*fog);
    color=mix(color,vec3(.98,.42,.15),storm*pow(.5+.5*sin(t*4.+v.x*7.),4.)*.77);
    gl_FragColor=vec4(color,alpha*fringe*(.72+.28*fog));
  }`,{blending:T.NormalBlending});
}

function warRift(){
  return fieldMesh(new T.PlaneGeometry(5.8,7.1),`void main(){
    vec2 v=(q-.5)*2.;
    float jagged=.15*sin(v.y*6.)+.08*sin(v.y*18.)+.032*sin(v.y*47.);
    float cut=abs(v.x-jagged);
    float taper=1.-smoothstep(.54,1.,abs(v.y));
    float width=.21*taper;
    float opening=1.-smoothstep(width*.78,width+.035,cut);
    float rim=exp(-abs(cut-width)*42.);
    float cloud=(1.-smoothstep(.05,.68,cut))*(.5+.5*sin(v.x*36.+sin(v.y*33.)-t*4.));
    vec3 color=mix(vec3(.08,.004,.017),vec3(1.,.22,.095),rim*.86+cloud*.13);
    gl_FragColor=vec4(color,alpha*taper*clamp(opening*.84+rim*.75+cloud*.17,0.,1.));
  }`,{blending:T.NormalBlending});
}

function makeBanner(){
  const root=new T.Group();
  const pole=new T.Mesh(new T.CylinderGeometry(.046,.062,2.12,12),
    new T.MeshStandardMaterial({color:0x392129,metalness:.56,roughness:.4,emissive:0x6d1b14,emissiveIntensity:.38}));
  pole.position.y=.94;
  const tip=new T.Mesh(new T.ConeGeometry(.097,.29,8),luminous(GOLD,.91,T.NormalBlending));
  tip.position.y=2.08;
  const fabric=fieldMesh(new T.PlaneGeometry(1.82,1.03,24,12),`
    void main(){
      vec2 v=q-.5;vec2 skull=vec2(v.x*2.1,v.y);
      float face=1.-smoothstep(.26,.282,length(skull*vec2(1.,1.05)+vec2(0.,-.026)));
      float jaw=(1.-smoothstep(.126,.147,abs(skull.x)))*(1.-smoothstep(.118,.153,abs(skull.y+.20)));
      float socket=1.-smoothstep(.046,.065,min(length(skull-vec2(.102,.065)),length(skull-vec2(-.102,.065))));
      float nose=1.-smoothstep(.025,.049,length((skull-vec2(0.,-.026))*vec2(1.,1.2)));
      float teeth=step(.76,sin(skull.x*76.))*jaw;
      float bone=clamp(max(face,jaw)-socket-nose-teeth*.48,0.,1.);
      float thread=.66+.34*sin(q.x*173.+q.y*259.+t);
      float border=smoothstep(.450,.473,abs(v.y))+smoothstep(.456,.479,abs(v.x));
      float flame=pow(.5+.5*sin(q.x*34.+sin(q.y*23.-t*6.)*2.8-t*3.),9.);
      vec3 cloth=mix(vec3(.16,.006,.032),vec3(.60,.033,.047),thread*.48+flame*.34);
      vec3 pigment=mix(cloth,vec3(.95,.71,.42),clamp(bone*.91+border*.49,0.,1.));
      float hem=smoothstep(.0,.024,1.-q.x+.026*sin(q.y*22.));
      gl_FragColor=vec4(pigment,alpha*hem);
    }`,{blending:T.NormalBlending,extra:{force:{value:.2}}});
  fabric.material.vertexShader=`uniform float t,force;varying vec2 q;
    void main(){
      q=uv;vec3 v=position;
      v.z=pow(q.x,1.35)*(sin(q.x*10.-t*7.)*.22+sin(q.x*19.+q.y*5.-t*10.)*.095)*force;
      v.y-=pow(q.x,1.5)*(.075+.10*sin(q.x*6.-t*4.))*force;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);
    }`;
  fabric.position.set(.94,1.48,.015);root.add(pole,tip,fabric);
  return {root,pole,tip,fabric};
}

function bannerPose(banner,age,{x=0,y=0,z=0,scale=1,roll=0,yaw=0,face=1,force=1,alpha=1}={}){
  banner.root.visible=alpha>.005;
  if(!banner.root.visible)return;
  banner.root.position.set(x,y,z);banner.root.rotation.set(0,yaw,roll);
  banner.root.scale.set(scale*face,scale,scale);
  shaders(banner.fabric,age,alpha);banner.fabric.material.uniforms.force.value=force;
  banner.pole.visible=banner.tip.visible=alpha>.18;
  banner.tip.material.opacity=alpha;
}

function sprites(count,color,colossus=false){
  const geo=new T.PlaneGeometry(1,1);geo.translate(0,.5,0);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,side:T.DoubleSide,toneMapped:false,
    uniforms:{atlas:{value:null},uvBox:{value:new T.Vector4(0,0,1,1)},tone:{value:new T.Color(color)},alpha:{value:0},t:{value:0},
      colossus:{value:colossus?1:0}},
    vertexShader:`varying vec2 q;varying float tint;
      void main(){q=uv;tint=instanceMatrix[3].x;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;varying float tint;uniform sampler2D atlas;uniform vec4 uvBox;uniform vec3 tone;
      uniform float alpha,t,colossus;
      void main(){
        vec4 art=texture2D(atlas,uvBox.xy+uvBox.zw*q);
        if(art.a<.04)discard;
        float glint=.52+.48*sin(q.y*28.+q.x*20.-t*7.+tint);
        float light=dot(art.rgb,vec3(.32,.53,.15));
        vec3 color=mix(vec3(.029,.008,.022),tone,clamp(light*.8+glint*.34,0.,1.));
        float eye=min(length((q-vec2(.276,.654))*vec2(.91,1.)),length((q-vec2(.438,.654))*vec2(.91,1.)));
        float ember=1.-smoothstep(.006,.085,eye);
        float plate=smoothstep(.06,.27,max(art.r-art.b,0.))*glint;
        vec3 giant=mix(color*1.46,vec3(1.,.45,.17),plate*.42);
        giant+=vec3(1.28,.17,.022)*ember*.88;
        gl_FragColor=vec4(mix(color,giant,colossus),alpha*art.a*mix(1.,smoothstep(.26,.53,q.y),colossus));
      }`
  });
  const mesh=new T.InstancedMesh(geo,material,count);
  mesh.frustumCulled=false;return mesh;
}

function atlasFrame(mesh,actors,age,colorAlpha){
  const info=actors.meta[WALK];
  const uniforms=mesh.material.uniforms;
  mesh.visible=Boolean(info)&&colorAlpha>.005;
  if(!mesh.visible)return null;
  const frame=(info.firstFrame??0)+Math.floor(Math.max(0,age)*17)%info.frameCount;
  const w=info.cols*info.cellWidth,h=info.rows*info.cellHeight;
  const x=(frame%info.cols)*info.cellWidth+info.padding+(info.cropX??0),
    y=Math.floor(frame/info.cols)*info.cellHeight+info.padding+(info.cropY??0);
  uniforms.atlas.value=actors.textures[WALK];
  uniforms.uvBox.value.set((x+.4)/w,1-(y+info.height-.4)/h,(info.width-.8)/w,(info.height-.8)/h);
  uniforms.t.value=age;uniforms.alpha.value=colorAlpha;
  return info;
}

export class FlagVFX{
  entries=new Map();
  shards=[];
  dummy=new T.Object3D();
  constructor(world){
    this.world=world;this.bursts=new StageBursts(world);
  }

  create(u){
    const cast=u.flagCast,root=new T.Group(),banner=makeBanner();
    const stain=ground(cast.star>=4?13.06:8.72,cast.star>=4?6.65:5.1),wave=ring(RED,1,.044);
    if(cast.star===1){wave.geometry.dispose();wave.geometry=new T.TorusGeometry(1,.044,6,48,Math.PI);}
    root.add(stain,banner.root,wave);wave.position.y=.159;
    this.world.bloom.mark(wave);
    const entry={root,banner,stain,wave,star:cast.star};
    if(cast.star===2){
      entry.echo=sprites(5,0xb92a38);root.add(entry.echo);
      const slash=new T.Mesh(new T.TorusGeometry(.95,.071,7,46,Math.PI*1.43),luminous(CORE));
      slash.rotation.set(Math.PI/2,0,.2);root.add(slash);this.world.bloom.mark(slash);entry.slash=slash;
    }
    if(cast.star>=4)this.createArmy(entry,cast);
    this.world.scene.add(root);this.entries.set(u.id,entry);
    return entry;
  }

  createArmy(entry,cast){
    const {root}=entry,s=FLAG_SKILLS[cast.star],big=cast.star===5;
    const sky=veil(14.8,9.2),rift=warRift();
    sky.renderOrder=-8;rift.renderOrder=-5;root.add(sky,rift);
    sky.material.depthTest=rift.material.depthTest=false;
    const divisions=big?s.formations:[s.army],levels=big?[0x69303c,0xa83a39,0xeb5737]:[0xda5939];
    const army=divisions.map((count,level)=>{
      const mesh=sprites(count,levels[level]);
      mesh.renderOrder=level-3;root.add(mesh);
      const random=seededRandom(2143+level*917);
      const columns=Array.from({length:count},(_,i)=>({i,row:i%5-2,rank:Math.floor(i/5),
        delay:random()*.57,rear:random()*.88,drift:(random()-.5)*.52,pace:.81+random()*.39}));
      return {mesh,columns};
    });
    const weapons=new T.InstancedMesh(new T.ConeGeometry(.13,.86,6),luminous(GOLD,.74),divisions.at(-1));
    weapons.frustumCulled=false;root.add(weapons);this.world.bloom.mark(weapons);
    Object.assign(entry,{sky,rift,army,weapons});
    if(!big)return;
    const giant=sprites(1,0xcc6750,true);giant.renderOrder=-4;
    const giantFlag=makeBanner(),sunFlag=makeBanner();
    giantFlag.fabric.renderOrder=-2;sunFlag.fabric.renderOrder=10;
    root.add(giant,giantFlag.root,sunFlag.root);
    const core=makeGlow(this.world.glow,CORE,2,.01);
    const marks=cast.rite.targets.map(mark=>{
      const sigil=ground(1.75,1.37,RED);
      sigil.position.set(mark.x-cast.x,.148,laneZ(mark.lane)-laneZ(cast.lane));
      root.add(sigil);return sigil;
    });
    const spheres=[RED,CORE,BLOOD].map((color,i)=>{
      const node=new T.Mesh(new T.SphereGeometry(1,28,18),luminous(color,0));
      node.material.wireframe=i!==1;
      root.add(node);this.world.bloom.mark(node);return node;
    });
    const pillars=Array.from({length:5},(_,i)=>{
      const node=column(i%2?RED:0xff5944,.48,4.05);
      node.position.x=CENTER-cast.x+(i-2)*.61;
      node.position.z=laneZ(cast.stageLane+i-2)-laneZ(cast.lane);
      root.add(node);this.world.bloom.mark(node);return node;
    });
    const pennant=new T.Shape().moveTo(-.045,-.82).lineTo(.04,-.82).lineTo(.04,.34)
      .lineTo(.80,.31).lineTo(.51,.54).lineTo(.84,.79).lineTo(.04,.80).lineTo(.04,.92).lineTo(-.045,.86).closePath();
    const standards=new T.InstancedMesh(new T.ShapeGeometry(pennant),luminous(RED,.84),s.stage.standards);
    const flames=new T.InstancedMesh(new T.ConeGeometry(.16,1,5),luminous(GOLD,.82),s.stage.standards);
    standards.material.side=T.DoubleSide;standards.frustumCulled=false;root.add(standards,core);
    flames.frustumCulled=false;root.add(flames);
    this.world.bloom.mark(core);this.world.bloom.mark(standards);this.world.bloom.mark(flames);
    Object.assign(entry,{giant,giantFlag,sunFlag,core,marks,spheres,pillars,standards,flames});
  }

  drawRank(entry,u,cast,age,reduced){
    const s=FLAG_SKILLS[cast.star],face=-cast.direction,{banner,root,stain,wave}=entry;
    root.position.set(cast.star===2?u.x:cast.x,0,laneZ(cast.lane));
    const star=cast.star;
    if(star>=4){this.drawArmy(entry,cast,s,age,reduced);return;}
    let plant=star===3?p(age,s.plantAt,s.plantAt+.21):0;
    const raise=star===1?p(age,.02,.27):star===3?p(age,.02,.31):1;
    let roll=star===1?face*lerp(-.96,1.96,p(age,s.release-.14,s.release+.17)):
      star===2?face*(1.1-2.72*p(age,s.impact-.17,s.impact+.19)):face*(-.90*(1-plant));
    const scale=star===3?lerp(.69,s.flagScale*.69,plant):.69;
    bannerPose(banner,age,{x:cast.direction*.57*(1-plant),y:.30+.53*raise*(1-plant),z:.22,face,scale,roll,force:star===2?1.78:1.1});
    const blood=star===3?plant*(1-p(age,s.duration-.50,s.duration)):0;
    shaders(stain,age,blood*.87);
    const range=star===1?p(age,s.release,s.waveUntil):star===3?((age-s.plantAt)%1+1)%1:p(age,s.impact,s.impact+.58);
    wave.visible=star===1?age>=s.release&&age<s.duration:star===3?age>=s.plantAt&&range<.92:age>=s.impact&&range<1;
    wave.position.x=star===1?cast.direction*s.cells*RULES.cell*range:0;
    if(star===1)wave.rotation.z=-cast.direction*Math.PI/2;
    wave.scale.set(star===1?.55+range*.38:.33+range*(star===3?4.5:2.1),star===1?.64+range*.49:.29+range*(star===3?2.5:1.55),1);
    wave.material.opacity=(1-range)*.91;
    if(star===2){
      const start=cast.x-u.x,info=atlasFrame(entry.echo,this.world.actors,age,
        bump(age,s.dashAt,s.dashAt+.29,s.impact+.16)*.57);
      if(info){
        entry.echo.count=reduced?2:5;
        for(let i=0;i<entry.echo.count;i++){
          const offset=start*(i+1)/6;
          this.dummy.position.set(offset,.06,(i%2-.5)*.14);
          this.dummy.quaternion.copy(this.world.camera.quaternion);
          this.dummy.scale.set(face*info.width/info.height,1.15,1);
          this.dummy.updateMatrix();entry.echo.setMatrixAt(i,this.dummy.matrix);
        }
        entry.echo.instanceMatrix.needsUpdate=true;
      }
      const sweep=p(age,s.impact-.04,s.impact+.41);
      entry.slash.visible=sweep>0&&sweep<1;
      entry.slash.position.set(cast.direction*.50,.54,.03);entry.slash.rotation.z=sweep*TAU;
      entry.slash.scale.setScalar(.53+1.5*sweep);entry.slash.material.opacity=(1-sweep)*.88;
    }
  }

  drawArmy(e,cast,s,age,reduced){
    const {sky,rift,banner,wave,stain}=e,big=cast.star===5,face=-cast.direction;
    const laneCenter=laneZ(cast.stageLane)-laneZ(cast.lane),center=CENTER-cast.x;
    const end=1-p(age,s.duration-.60,s.duration),rage=p(age,.12,1.17);
    const localTime=big&&age>=s.hold&&age<s.slam?s.hold:age;
    const clothTime=localTime+(age-localTime)*(s.stage?.clothDrift??1);
    const rally=big?s.rally:s.march,leave=big?s.silence:s.edge;
    const march=p(age,rally,leave),gather=big?p(age,s.silence,s.hold):0,burst=big?p(age,s.slam,s.verdict):0;
    const ignite=big?bump(age,s.slam,s.slam+.11,s.stage.afterglow):0;
    sky.quaternion.copy(this.world.camera.quaternion);
    sky.position.set(center,2.12,laneCenter-2.82);
    shaders(sky,localTime,rage*end*(big?.97:.70)*(reduced?.76:1));
    const gateX=center-cast.direction*(big?5.7:5.15);
    rift.quaternion.copy(this.world.camera.quaternion);
    rift.position.set(gateX,1.62,laneCenter-.18);rift.rotation.z+=.11*cast.direction;
    rift.scale.set(1+.33*rage,1+.26*march,1);
    shaders(rift,localTime,rage*end*(1-gather*.85)*.91);
    const raise=big?p(age,.06,.64):p(age,.06,s.march*.88);
    const signal=big?(1-p(age,s.rally-.12,s.rally+.22))*(1-p(age,s.slam-.14,s.slam+.12)):1-p(age,s.march-.12,s.march+.19);
    const motion=big?flagFinaleMotion(age):null;
    const scale=.78;
    let flagRoll=face*(-.77*signal+.95*(1-signal)*raise),flagY=.25+raise*.66;
    if(motion){
      const {drive,retrieval,lift}=motion;
      const cock=p(age,s.hold,s.stage.flagDrive);
      flagY=lerp(lerp(flagY+cock*.60,.133+.12*scale,drive),.68,retrieval)+lift*.36;
      flagRoll=lerp(lerp(flagRoll*(1-cock)-face*.63*cock,0,drive),face*.39,retrieval);
    }
    bannerPose(banner,clothTime,{x:cast.direction*.64,y:flagY,z:.28,face,scale,roll:flagRoll,
      force:big&&gather>=1&&age<s.slam?.27:1.4,alpha:big?1-p(age,s.stage.shoulder,s.duration):1-p(age,s.duration-.36,s.duration)});
    stain.position.x=center;stain.position.z=laneCenter;
    shaders(stain,localTime,(rage*.42+march*.28+ignite*.75)*end*(1-gather*.73*(1-ignite)));
    const horn=big?p(age,s.horn,s.horn+.55):p(age,s.march,s.edge);
    wave.visible=big?age>=s.horn&&horn<1:age>=s.march&&horn<1;
    wave.scale.set(.35+horn*6.3,.32+horn*3.5,1);wave.material.opacity=(1-horn)*.84;
    const groundStart=big?s.rally-.17:s.march-.56;
    e.weapons.visible=false;
    e.army.forEach(({mesh,columns},level)=>{
      const arrival=big?[groundStart-.52,s.waves[1]-.12,rally-.15][level]:groundStart;
      const departure=big?[leave,s.stage.titanEnd+.15,s.stage.vanguardEnd+.18][level]:leave;
      const fade=age<leave?p(age,arrival,arrival+.21)*(big?1-p(age,departure-.10,departure)*.92:1):big?
        (age<s.slam?(level===0?1:.11)*(1-gather*.91):(burst<1?1-burst:0)):1-p(age,leave,leave+.3);
      const info=atlasFrame(mesh,this.world.actors,localTime*(big?[.58,.56,1.21][level]:1),(big?[.31,.84,.88][level]:.89)*fade);
      if(!info)return;
      const perView=level===0&&big?Math.ceil(columns.length*.53):columns.length;
      mesh.count=reduced?perView:columns.length;
      const frontTime=big?Math.min(age,s.silence):age;
      for(let i=0;i<mesh.count;i++){
        const member=columns[i],rear=big?(level===0?member.rank*.20:member.rank*.41):member.rank*.85;
        const launch=big?([rally,s.waves[1],rally][level]+member.delay*[.46,.31,.24][level]):rally;
        const laneEnd=big?[leave,s.stage.titanEnd,s.stage.vanguardEnd][level]:leave;
        const progress=p(frontTime,launch,laneEnd);
        const travel=big?progress*member.pace:progress**(1+member.rank*.18);
        let x=big?gateX+cast.direction*(travel*([5.8,7.7,11.2][level]+rear)-rear+[0,2.25,1.45][level]):
          lerp(gateX-cast.direction*rear,cellX(cast.direction>0?RULES.cols-1:0)-cast.x+cast.direction*(.73+.16*member.rank),travel);
        let z=laneCenter+member.row*RULES.laneGap*(big?[.72,.96,1][level]:1)+member.drift-(big?[2.25,.34,0][level]:0);
        let y=.06+Math.max(0,Math.sin(localTime*(big&&level===1?9:18)+i))*(big&&level===1?.22:.09);
        let height=big?[.64,3.35,1.26][level]*(.91+member.rear*.22):s.armyScale*1.08;
        if(big&&age>=s.silence&&age<s.slam){
          const a=gather*TAU*.88,dx=x-center,dz=z-laneCenter,r=1-gather;
          x=center+(dx*Math.cos(a)-dz*Math.sin(a))*r;z=laneCenter+(dz*Math.cos(a)+dx*Math.sin(a))*r;
          y=lerp(y,2.22,gather);height*=1-gather;
        }else if(big&&age>=s.slam){
          x=center+cast.direction*(burst*9.1-member.delay*.57);
          z=laneCenter+member.row*RULES.laneGap*p(age,s.slam,s.slam+.27);
        }
        this.dummy.position.set(x,y,z);
        this.dummy.quaternion.copy(this.world.camera.quaternion);
        this.dummy.scale.set(face*height*info.width/info.height,height,1);
        this.dummy.updateMatrix();mesh.setMatrixAt(i,this.dummy.matrix);
        if(level===e.army.length-1){
          this.dummy.position.set(x+cast.direction*height*.28,y+height*.42,z+.10);
          this.dummy.rotation.set(.19,0,-cast.direction*.99);
          this.dummy.scale.setScalar(height*.51);
          this.dummy.updateMatrix();e.weapons.setMatrixAt(i,this.dummy.matrix);
        }
      }
      mesh.instanceMatrix.needsUpdate=true;
      if(level===e.army.length-1){
        e.weapons.visible=fade>.04&&(!big||age<s.silence||age>=s.slam);
        e.weapons.count=mesh.count;e.weapons.material.opacity=fade*.63;e.weapons.instanceMatrix.needsUpdate=true;
      }
    });
    if(big)this.drawCataclysm(e,cast,s,age,{center,laneCenter,localTime,clothTime,gather,ignite,end,reduced});
  }

  drawCataclysm(e,cast,s,age,{center,laneCenter,localTime,clothTime,gather,ignite,end,reduced}){
    const rise=p(age,s.colossus,s.rally-.06),giantX=center-cast.direction*1.55;
    const {drive,retrieval,braced,lift}=flagFinaleMotion(age);
    const gi=atlasFrame(e.giant,this.world.actors,0,rise*end*.91);
    if(gi){
      const h=s.colossusScale*1.07;
      e.giant.material.uniforms.t.value=localTime;
      this.dummy.position.set(giantX,-h+(4.1+1.02*rise)*rise-.49*braced,laneCenter-1.42);
      this.dummy.quaternion.copy(this.world.camera.quaternion);
      this.dummy.scale.set(-cast.direction*h*gi.width/gi.height,h,1);
      this.dummy.updateMatrix();e.giant.setMatrixAt(0,this.dummy.matrix);e.giant.instanceMatrix.needsUpdate=true;
    }
    const scale=2.17+gather*.52;
    const flagY=lerp(lerp(rise*.46+p(age,s.hold,s.stage.flagDrive)*1.22,.133+.12*scale,drive),.91,retrieval)+lift*.69;
    const flagRoll=lerp(lerp(cast.direction*(.36+.43*Math.sin(localTime*4)*(1-gather)),0,drive),-cast.direction*.27,retrieval);
    bannerPose(e.giantFlag,clothTime,{x:giantX-cast.direction*.85,y:flagY,z:laneCenter-1.76,
      scale,face:-cast.direction,roll:flagRoll,
      force:gather>=1&&age<s.slam?.28:1.53,alpha:rise*end});
    const after=p(age,s.slam,s.slam+.59);
    const flame=bump(age,s.slam,s.slam+.18,s.stage.afterglow);
    bannerPose(e.sunFlag,localTime,{x:center-2.4,y:1.04,z:laneCenter-.88,scale:3.41,
      yaw:.09,roll:.15,force:2.19,alpha:flame*.69});
    e.core.position.set(center,age<s.slam?2.22:.84,laneCenter);
    e.core.scale.setScalar(age<s.slam?.52+gather*1.45:1+after*7.6);
    e.core.material.opacity=age<s.slam?gather*.84:(1-after)**1.8*(reduced?.41:.86);
    e.marks.forEach((mark,i)=>shaders(mark,localTime,age<s.verdict?
      p(age,.05,.37)*(.54+.16*Math.sin(localTime*7+i*.59)):0));
    e.spheres.forEach((sphere,i)=>{
      const start=s.slam+i*.075,t=p(age,start,start+.44+i*.05);
      sphere.visible=age>=start&&t<1;
      const radius=i===2?.42+7.28*p(age,start,s.verdict):.42+t*(5+i*1.03);
      sphere.position.set(center,.42,laneCenter);sphere.scale.set(radius,radius*.59,radius*.85);
      sphere.material.opacity=(1-t)**2*(reduced?.19:.34);
    });
    e.pillars.forEach((pillar,i)=>{
      const at=s.slam+s.stage.pillarDelay+i*s.stage.pillarGap;
      shaders(pillar,localTime,bump(age,at,at+.041,at+s.stage.pillarFade)*(reduced?.48:.81));
    });
    e.flames.visible=e.standards.visible=age>=s.waves[2]&&age<s.silence;
    if(e.standards.visible){
      e.flames.count=e.standards.count=reduced?10:s.stage.standards;
      e.standards.material.opacity=.88;e.flames.material.opacity=.71;
      for(let i=0;i<e.standards.count;i++){
        const at=standardAt(s.stage,i),fall=p(age,s.waves[2]+i*.006,at)**1.55;
        const place=standardPlace(i,cast.direction),x=place.x-cast.x-cast.direction*1.75*(1-fall),z=laneCenter+place.row*RULES.laneGap;
        this.dummy.position.set(x,.66+4.18*(1-fall),z);
        this.dummy.rotation.set(.13,-.18,-cast.direction*(.49-.29*fall));
        this.dummy.scale.set(.63,.73,.63).multiplyScalar(fall>0&&fall<1?1:0);
        this.dummy.updateMatrix();e.standards.setMatrixAt(i,this.dummy.matrix);
        this.dummy.position.set(x-cast.direction*.38,1.16+5.1*(1-fall),z-.10);
        this.dummy.scale.set(.74,1.92,.78).multiplyScalar(fall>0&&fall<1?1:0);
        this.dummy.updateMatrix();e.flames.setMatrixAt(i,this.dummy.matrix);
      }
      e.standards.instanceMatrix.needsUpdate=e.flames.instanceMatrix.needsUpdate=true;
    }
    e.stain.material.uniforms.alpha.value+=ignite*.45;
  }

  capture(event,reduced){
    if(event.type!=='flagVerdict')return;
    captureStageFragments(this.world,event,this.shards,this.bursts,{base:0x8a242d,light:0xffce82,color:GOLD,reduced});
  }

  event(e,reduced){
    if(e.type==='flagJudgment'){
      for(const foot of [{x:e.x+e.direction*.64,lane:e.casterLane+.28/RULES.laneGap},
        {x:CENTER-e.direction*2.40,lane:e.lane-1.76/RULES.laneGap}])
        this.bursts.spawn({...e,...foot},{color:GOLD,life:.40,radius:.94,count:reduced?4:11,dirt:true});
      this.bursts.spawn({...e,at:e.at+FLAG_SKILLS[5].stage.pillarDelay,x:CENTER},
        {color:CORE,life:.58,radius:5.87,count:reduced?7:34,dirt:true,lightning:!reduced});
      return;
    }
    if(e.type==='flagCataclysm'&&e.index>0){
      const {stage,waves}=FLAG_SKILLS[5];
      if(e.index===1)for(const [step,at] of stage.steps.entries())for(const row of [-2,0,2]){
        this.bursts.spawn({...e,id:e.id*13+step*5+row,at:e.at+at-waves[1],lane:e.lane+row,
          x:CENTER+e.direction*(step-1)*2.42},{color:GOLD,life:.47,radius:1.45,count:reduced?3:11,dirt:true});
      }
      else for(let i=0;i<(reduced?10:stage.standards);i++){
        const {x,row}=standardPlace(i,e.direction);
        this.bursts.spawn({...e,id:e.id*17+i,at:e.at+standardAt(stage,i)-waves[2],lane:e.lane+row,x},
          {color:i%3===0?CORE:RED,life:.40,radius:.76,count:reduced?3:8,dirt:true,blades:true});
      }
      return;
    }
    const options={
      flagOrder:{color:RED,life:.37,radius:1.36},
      flagCharge:{color:GOLD,life:.50,radius:2.14},
      flagBlood:{color:e.index%2?RED:BLOOD,life:.78,radius:3.19},
      flagHorn:{color:BLOOD,life:.70,radius:5.26},
      flagArmy:{color:e.index===2?GOLD:RED,life:.53,radius:2.52,dirt:true},
      flagCataclysm:{color:e.index===1?GOLD:RED,life:.60,radius:2.6,dirt:true}
    }[e.type];
    if(!options)return;
    const spread=e.type==='flagArmy'||e.type==='flagCataclysm';
    if(e.type==='flagArmy'&&e.index===2){
      const edge=cellX(e.direction>0?RULES.cols-1:0)+e.direction*.73;
      for(let i=0;i<FLAG_SKILLS[4].army;i++)this.bursts.spawn({...e,id:e.id*17+i,lane:e.lane+i%5-2,
        x:edge+e.direction*Math.floor(i/5)*.16},{...options,count:reduced?2:6,radius:.73,life:.44,
        color:i%3===0?CORE:RED,blades:true,rings:i<5});
    }else if(spread){
      for(let row=-2;row<=2;row++)this.bursts.spawn({...e,id:e.id*13+row,lane:e.lane+row,
        x:CENTER+e.direction*(e.index-1)*2.58-(row%2)*.63,at:e.at+Math.abs(row)*.042},
      {...options,count:reduced?4:14});
    }else this.bursts.spawn(e,{...options,count:reduced?7:34});
  }

  update(b,reduced){
    const alive=new Set();
    this.screen=null;
    for(const u of b.units)if(u.hp>0&&u.type===FLAG&&u.flagCast){
      const cast=u.flagCast,age=b.time-cast.start;
      alive.add(u.id);
      this.drawRank(this.entries.get(u.id)??this.create(u),u,cast,age,reduced);
      const s=FLAG_SKILLS[5];
      if(cast.star===5&&age>=s.slam&&age<s.slam+s.stage.blastDistortion){
        const pulse=(1-p(age,s.slam,s.slam+s.stage.blastDistortion))**1.45;
        if(!this.screen||this.screen.pulse<pulse)this.screen={id:u.id,pulse,gray:0,hold:false,x:CENTER,y:.56,lane:cast.stageLane};
      }
    }
    for(const [id,e] of this.entries)if(!alive.has(id)){releaseStage(e.root);this.entries.delete(id);}
    this.shards=updateStageFragments(this.shards,b.time);
    this.bursts.update(b.time,reduced);
  }

  quiet(b){
    const s=FLAG_SKILLS[5];
    return b.units.some(u=>u.flagCast?.star===5&&b.time-u.flagCast.start>=s.silence&&b.time-u.flagCast.start<s.slam);
  }

  get lit(){return this.entries.size||this.shards.length||this.bursts.live.length;}
  clear(){
    for(const entry of this.entries.values())releaseStage(entry.root);
    for(const entry of this.shards)releaseStage(entry.root);
    this.entries.clear();this.shards=[];this.bursts.clear();this.screen=null;
  }
  dispose(){this.clear();this.bursts.dispose();}
}

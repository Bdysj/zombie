import * as T from './three.js';
import {PIXEL_ZOMBIE,RULES,cellX,laneZ} from './config.js';
import {pixelProgress} from './pixel-zombie-skill.js';
import {makeGlow,ring} from './visuals.js';

const INK=0x82eeff;
const {lerp,smoothstep}=T.MathUtils;
const curve=t=>t*t*(3-2*t);
const FILAMENT_STEPS=10;
const basic=(geometry,color)=>new T.Mesh(geometry,new T.MeshBasicMaterial({
  color,transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide
}));

function foilFilm(){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,
    uniforms:{time:{value:0},power:{value:0},visibility:{value:1}},
    vertexShader:`varying vec2 p; void main(){
      p=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader:`varying vec2 p; uniform float time, power, visibility;
      float band(float x,float width){return 1.-smoothstep(width,width*2.3,abs(x));}
      void main(){
        vec2 uv=p-.5;
        float edge=min(.5-abs(uv.x),.5-abs(uv.y));
        float border=1.-smoothstep(.007,.020,edge);
        float inner=band(edge-.040,.0035)*(.62+.38*sin((p.x+p.y)*41.+time*8.));
        float folds=band(sin(uv.x*19.+uv.y*11.+floor(uv.y*8.)*.41),.028);
        folds=max(folds,band(sin(uv.x*8.-uv.y*23.+floor(uv.x*9.)*.32),.022)*.52);
        float r=length(uv*vec2(1.,.86));
        float pulse=band(r-fract(time*.52)*.78,.020)*power*(1.-smoothstep(.39,.71,r));
        float scanner=pow(max(0.,sin((uv.x+uv.y*.49)*15.-time*6.4)),11.);
        float stitch=step(.96,fract((floor(p.x*84.)*13.21+floor(p.y*59.)*39.37)*.137));
        float flare=clamp(border*.84+inner*.36+folds*.62+pulse*.95+scanner*.33+stitch*.24,0.,1.);
        vec3 deep=mix(vec3(.018,.11,.19),vec3(.078,.13,.31),.5+.5*cos(uv.y*10.+time*.7));
        vec3 pale=mix(vec3(.15,.79,.92),vec3(.66,.91,1.),clamp(border+pulse,0.,1.));
        gl_FragColor=vec4(mix(deep,pale,flare),visibility*(.31+flare*.56));
        #include <colorspace_fragment>
      }`
  });
}

function atlasMaterial(){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{atlas:{value:null},frame:{value:new T.Vector4()},grid:{value:44},noise:{value:0},
      clock:{value:0},outline:{value:0},opacity:{value:1}},
    vertexShader:`varying vec2 p; void main(){
      p=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
    }`,
    fragmentShader:`varying vec2 p; uniform sampler2D atlas; uniform vec4 frame;
      uniform float grid, noise, clock, outline, opacity;
      vec4 sampleAt(vec2 q) {
        if(min(q.x,q.y)<0.0||max(q.x,q.y)>1.0)return vec4(0.);
        return texture2D(atlas,mix(frame.xy,frame.zw,q));
      }
      void main(){
        vec2 cell=floor(p*grid);
        vec2 q=(cell+.5)/grid;
        q.x+=noise*(sin(cell.y*1.63+clock*29.)*.048+sin(cell.y*.47-clock*19.)*.041);
        vec4 col=sampleAt(q);
        if(col.a<.12)discard;
        float d=1./grid;
        float inner=min(min(sampleAt(q+vec2(d,0.)).a,sampleAt(q-vec2(d,0.)).a),
                        min(sampleAt(q+vec2(0.,d)).a,sampleAt(q-vec2(0.,d)).a));
        float lines=max(1.-inner,step(.91,fract(p.y*grid))*.7);
        vec3 ink=mix(vec3(.08,.25,.36),vec3(.67,.96,1.),lines);
        float glint=step(.81,fract(sin(dot(cell,vec2(12.21,7.36))+floor(clock*11.))*112.5));
        gl_FragColor=vec4(mix(col.rgb,ink,outline)+vec3(.13,.24,.29)*glint*noise,col.a*opacity);
        #include <colorspace_fragment>
      }`
  });
}

function foilPosition(foil,time){
  const up=pixelProgress(time,foil.tossAt,foil.landAt);
  const fade=pixelProgress(time,foil.disappearAt,foil.end);
  const skyLane=lerp(foil.lane,(RULES.lanes-1)/2+.63,curve(up));
  const skyX=T.MathUtils.clamp(foil.x+foil.direction*1.19,cellX(0)+.68,cellX(RULES.cols-1)-.68);
  return new T.Vector3(lerp(foil.x+foil.direction*.32,skyX,curve(up)),lerp(1.14,3.08,1-(1-up)**2)+fade*.44,
    laneZ(skyLane)-.12);
}

function transfer(foil,index,time){
  const delay=Math.min(.30,index*.05);
  return pixelProgress(time,foil.collectAt+delay,foil.disappearAt-.20+delay*.40);
}

function seatPoint(foil,index,root){
  const count=foil.marks.length,columns=Math.max(1,Math.ceil(Math.sqrt(count*1.6)));
  const rows=Math.ceil(count/columns);
  return {
    point:new T.Vector3(((index%columns+.5)/columns-.5)*.79,
      (.5-(Math.floor(index/columns)+.76)/rows)*.71,.041),
    width:Math.min(.63,root.scale.x*.68/columns),
    height:Math.min(.53,root.scale.y*.64/rows)
  };
}

export class PixelVFX{
  constructor(world){
    this.world=world;
    this.sheets=new Map();
    this.figures=new Map();
    this.motion=new Map();
    this.body=new T.PlaneGeometry(1,1).translate(0,.5,0);
    this.square=new T.PlaneGeometry(1,1);
    this.tilt=new T.Quaternion();
    this.flat=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI/2);
    this.rim=new T.BufferGeometry().setFromPoints([
      new T.Vector3(-.5,-.5,0),new T.Vector3(.5,-.5,0),new T.Vector3(.5,.5,0),new T.Vector3(-.5,.5,0)
    ]);
  }

  sheet(foil){
    const root=new T.Group(),screen=new T.Mesh(this.square,foilFilm());
    const rims=[1,1.034,1.076].map((size,i)=>{
      const frame=new T.LineLoop(this.rim,new T.LineBasicMaterial({
        color:[0xa7faff,0x589cef,0x8571c8][i],transparent:true,depthWrite:false,toneMapped:false
      }));
      frame.scale.set(size,size,1);
      frame.position.z=-.015*i;
      return frame;
    });
    const light=makeGlow(this.world.glow,INK,1.8,.51);
    const pressure=ring(0x86eeff,.52,.014);
    const echoes=Array.from({length:22},(_,i)=>basic(this.square,i%3===0?0xe1fcff:0x67baf3));
    root.add(screen,...rims,...echoes);
    this.world.scene.add(root,light,pressure);
    const entry={root,screen,rims,pressure,echoes,light,beams:new Map()};
    this.sheets.set(foil.id,entry);
    return entry;
  }

  beam(entry,id){
    if(entry.beams.has(id))return entry.beams.get(id);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(new Float32Array(FILAMENT_STEPS*3),3));
    const line=new T.Line(geo,new T.LineBasicMaterial({color:0xaceeff,transparent:true,toneMapped:false}));
    line.frustumCulled=false;
    const hit=basic(this.square,0xc8ffff);
    const glow=makeGlow(this.world.glow,INK,1,.44);
    const trail=Array.from({length:5},(_,i)=>basic(this.square,i%2?0x7ec8ff:0xc9faff));
    this.world.scene.add(line,hit,glow,...trail);
    const link={line,hit,glow,trail};
    entry.beams.set(id,link);
    return link;
  }

  showSheet(entry,foil,time,reduced){
    const {root,screen,rims,pressure,echoes,light}=entry;
    const charging=time<foil.tossAt;
    const charge=pixelProgress(time,foil.start,foil.tossAt);
    const up=pixelProgress(time,foil.tossAt,foil.landAt);
    const fade=1-smoothstep(time,foil.disappearAt,foil.end);
    const shock=pixelProgress(time,foil.landAt,foil.landAt+.82);
    const collecting=time>=foil.collectAt&&time<foil.disappearAt;
    root.position.copy(foilPosition(foil,time));
    root.quaternion.copy(this.world.camera.quaternion);
    root.rotateZ(-.62+.18*charge);
    this.tilt.setFromEuler(new T.Euler(-Math.PI/2+.25,.31,.13*foil.direction,'YXZ'));
    root.quaternion.slerp(this.tilt,curve(up));
    const growth=charging?.19+.25*charge:.44+3.82*curve(up);
    root.scale.set(growth,growth*.73,1);
    const strength=charging?.37+charge*.63:1;
    const film=screen.material.uniforms;
    film.time.value=time;
    film.power.value=collecting?1:charging?charge:.67;
    film.visibility.value=strength*fade;
    screen.material.opacity=strength*fade;
    for(const [i,rim] of rims.entries())rim.material.opacity=fade*(i===0?.91:.39)*strength;
    pressure.visible=time>=foil.landAt&&shock<1;
    pressure.position.set(root.position.x,.14,root.position.z);
    pressure.scale.setScalar(.52+shock*(reduced?4:9));
    pressure.material.opacity=(1-shock)**2*.69;
    for(const [i,shard] of echoes.entries()){
      const flow=(time*(collecting?.77:.36)+i*.141)%1;
      const angle=i*2.399+time*.62,reach=collecting?1.14-flow*.40:.83+flow*.41;
      shard.visible=!charging&&(!reduced||i<8);
      shard.position.set(Math.cos(angle)*reach*.61,Math.sin(angle)*reach*.59,.025+(1-flow)*.19);
      shard.rotation.z=angle+flow;
      shard.scale.set(.018+(i%3)*.009,.012+(i%4)*.008,1);
      shard.material.opacity=fade*Math.sin(Math.PI*flow)*.72;
    }
    light.position.copy(root.position);
    light.material.opacity=(charging?.34:.46)*fade;
    light.scale.setScalar(.55+growth*.66);
    if(charging)return;
    for(const [index,mark] of foil.marks.entries()){
      const casting=time>=mark.at-.30&&time<=mark.at+.26;
      const returnFlow=mark.captured&&collecting;
      if(!casting&&!returnFlow){
        const beam=entry.beams.get(mark.id);
        if(beam){
          beam.line.visible=beam.hit.visible=beam.glow.visible=false;
          for(const bit of beam.trail)bit.visible=false;
        }
        continue;
      }
      const beam=this.beam(entry,mark.id);
      const from=returnFlow?root.localToWorld(seatPoint(foil,index,root).point):root.position;
      if(returnFlow)this.world.scene.worldToLocal(from);
      const actor=this.world.actors.entries.get(mark.id);
      const goal=actor?.data?.hp>0?actor.root.position.clone():new T.Vector3(mark.x,.08,laneZ(mark.lane));
      goal.y+=.48;
      const t=returnFlow?transfer(foil,index,time):pixelProgress(time,mark.at-.25,mark.at);
      const leading=from.clone().lerp(goal,returnFlow?1-curve(t):t);
      const positions=beam.line.geometry.attributes.position;
      for(let i=0;i<FILAMENT_STEPS;i++){
        const p=i/(FILAMENT_STEPS-1),arc=Math.sin(Math.PI*p);
        const twitch=arc*(reduced?.035:.135)*Math.sin(p*21-time*22+index);
        positions.setXYZ(i,lerp(from.x,leading.x,p)+twitch,lerp(from.y,leading.y,p)+arc*.21,
          lerp(from.z,leading.z,p)-twitch*.45);
      }
      positions.needsUpdate=true;
      beam.line.visible=beam.hit.visible=beam.glow.visible=true;
      const strength=returnFlow?(1-smoothstep(t,.83,1))*.81:.78*(1-smoothstep(time,mark.at,mark.at+.27));
      beam.line.material.opacity=strength;
      beam.hit.position.copy(leading);
      beam.hit.quaternion.copy(this.world.camera.quaternion);
      beam.hit.rotateZ(.78+time*2);
      beam.hit.scale.setScalar(returnFlow?.098:.19);
      beam.hit.material.opacity=strength;
      beam.glow.position.copy(leading);
      beam.glow.material.opacity=strength*.50;
      for(const [i,bit] of beam.trail.entries()){
        bit.visible=!reduced&&strength>.01;
        const travel=(time*1.7+i*.21+index*.12)%1;
        bit.position.copy(leading).lerp(from,returnFlow?travel:1-travel);
        bit.quaternion.copy(this.world.camera.quaternion);
        bit.rotateZ(.78+travel);
        bit.scale.setScalar(.025+.075*Math.sin(Math.PI*travel));
        bit.material.opacity=strength*.74;
      }
    }
  }

  figure(id,actor,state){
    const sprite=actor.sprite,uv=sprite.geometry.attributes.uv;
    const mesh=new T.Mesh(this.body,atlasMaterial());
    mesh.material.uniforms.atlas.value=sprite.material.map;
    refreshAtlasSource(mesh);
    mesh.material.uniforms.frame.value.set(uv.getX(2),uv.getY(2),uv.getX(1),uv.getY(1));
    const bits=Array.from({length:24},(_,i)=>basic(this.square,[0x9ae7ff,0x72bfc4,0xcaf9ff,0x659c72][i%4]));
    this.world.scene.add(mesh,...bits);
    mesh.renderOrder=7;
    const entry={mesh,bits,state,x:actor.root.position.x,y:actor.root.position.y,z:actor.root.position.z,
      w:sprite.scale.x,h:sprite.scale.y};
    this.figures.set(id,entry);
    return entry;
  }

  showFigure(entry,id,foil,time,reduced){
    const {mesh,bits,state,w,h}=entry;
    const flat=curve(pixelProgress(time,state.start,state.flatAt));
    const index=foil?foil.marks.findIndex(mark=>mark.id===id):-1;
    const released=foil&&index>=0?transfer(foil,index,time):pixelProgress(time,state.flatAt,state.end);
    const uniforms=mesh.material.uniforms;
    const fading=foil?1-smoothstep(time,foil.disappearAt,foil.end):1;
    let width=w*(1+.25*flat),height=h*(1-.82*flat),alpha=1;
    mesh.position.set(entry.x,entry.y+.06,entry.z+.05);
    mesh.quaternion.copy(this.world.camera.quaternion);
    if(foil){
      mesh.quaternion.slerp(this.flat,smoothstep(flat,.28,.95));
      const seat=this.sheets.get(foil.id)?.root;
      if(seat&&index>=0&&released>0){
        const socket=seatPoint(foil,index,seat);
        this.world.scene.worldToLocal(seat.localToWorld(socket.point));
        mesh.position.lerp(socket.point,curve(released));
        mesh.quaternion.slerp(seat.quaternion,smoothstep(released,.28,1));
        width=lerp(width,socket.width*Math.sign(w),released);
        height=lerp(height,socket.height,released);
      }
      alpha=fading;
    }else alpha=1-smoothstep(released,.17,.91);
    uniforms.grid.value=lerp(lerp(46,14,flat),34,foil?released:0);
    uniforms.outline.value=foil?flat*.87-released*.22:.34*flat;
    uniforms.noise.value=(reduced?.25:1)*(foil?.73:.50)*flat*(1-released);
    uniforms.clock.value=time;
    uniforms.opacity.value=alpha;
    mesh.scale.set(width,height,1);
    for(const [i,bit] of bits.entries()){
      bit.visible=!foil&&released>0;
      if(!bit.visible)continue;
      const angle=i*2.399,radius=(.14+(i%7)*.10)*released;
      bit.position.set(entry.x+Math.cos(angle)*radius,entry.y+.14+(i%6)*.042+
        Math.sin(released*Math.PI)*(.19+(i%4)*.094),entry.z+Math.sin(angle)*radius*.77);
      bit.quaternion.copy(this.world.camera.quaternion);
      bit.rotateZ(i+released*5);
      bit.scale.setScalar((.072+(i%5)*.014)*(1-released*.6));
      bit.material.opacity=1-smoothstep(released,.49,1);
    }
  }

  showMotion(b,reduced){
    const active=new Set();
    for(const u of b.zombies){
      const cast=u.pixelCast;
      if(u.type!==PIXEL_ZOMBIE||!cast||cast.kind==='foil')continue;
      active.add(u.id);
      if(!this.motion.has(u.id)){
        const sparks=Array.from({length:reduced?4:11},(_,i)=>basic(this.square,i%3===0?0xddffff:0x79d9ab));
        this.motion.set(u.id,sparks);
        this.world.scene.add(...sparks);
      }
      const actor=this.world.actors.entries.get(u.id);
      if(!actor)continue;
      for(const [i,spark] of this.motion.get(u.id).entries()){
        const p=(i*.115+b.time*4)%1;
        spark.position.copy(actor.root.position);
        spark.position.x+=lerp(0,cast.fromX-u.x,p*.59);
        spark.position.z+=laneZ(cast.fromLane)-laneZ(cast.fromLane+(u.lane-cast.fromLane)*p*.52);
        spark.position.y+=.15+Math.sin(i*2.39)*.24-p*.23;
        spark.quaternion.copy(this.world.camera.quaternion);
        spark.scale.set(.17*(1-p),.09*(1-p),1);
        spark.material.opacity=.62*(1-p);
      }
    }
    for(const id of this.motion.keys())if(!active.has(id))this.removeMotion(id);
  }

  update(b,reduced){
    const foils=new Map((b.pixelFoils??[]).map(sheet=>[sheet.id,sheet]));
    for(const u of b.units)if(u.pixelCast?.kind==='foil'&&!u.pixelCast.released)foils.set(u.pixelCast.id,u.pixelCast);
    for(const foil of foils.values())this.showSheet(this.sheets.get(foil.id)??this.sheet(foil),foil,b.time,reduced);
    for(const id of this.sheets.keys())if(!foils.has(id))this.removeSheet(id);
    for(const u of b.units){
      const actor=this.world.actors.entries.get(u.id);
      if(!actor||!u.pixelCollapse)continue;
      if(!this.figures.has(u.id))this.figure(u.id,actor,u.pixelCollapse);
      actor.sprite.visible=false;
      actor.bars.visible=actor.level.visible=false;
    }
    for(const [id,entry] of this.figures){
      const foil=foils.get(entry.state.foil);
      if(b.time>=(foil?.end??entry.state.end)){this.removeFigure(id);continue;}
      this.showFigure(entry,id,foil,b.time,reduced);
    }
    this.showMotion(b,reduced);
  }

  removeFigure(id){
    const {mesh,bits}=this.figures.get(id);
    this.world.scene.remove(mesh,...bits);
    for(const part of [mesh,...bits])part.material.dispose();
    this.figures.delete(id);
  }

  removeSheet(id){
    const {root,light,pressure,beams}=this.sheets.get(id);
    this.world.scene.remove(root,light,pressure);
    root.traverse(node=>node.material?.dispose());
    light.material.dispose();
    pressure.geometry.dispose();pressure.material.dispose();
    for(const {line,hit,glow,trail} of beams.values()){
      this.world.scene.remove(line,hit,glow,...trail);
      line.geometry.dispose();
      for(const part of [line,hit,glow,...trail])part.material.dispose();
    }
    this.sheets.delete(id);
  }

  removeMotion(id){
    const sparks=this.motion.get(id);
    this.world.scene.remove(...sparks);
    for(const spark of sparks)spark.material.dispose();
    this.motion.delete(id);
  }

  clear(){
    for(const id of this.figures.keys())this.removeFigure(id);
    for(const id of this.sheets.keys())this.removeSheet(id);
    for(const id of this.motion.keys())this.removeMotion(id);
  }

  dispose(){this.clear();for(const geo of [this.body,this.square,this.rim])geo.dispose();}
}
import {refreshAtlasSource} from './atlas-sources.js';

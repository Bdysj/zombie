import * as T from './three.js';
import {laneZ,seededRandom} from './config.js';
import {makeGlow,ring} from './visuals.js';

export const TAU=Math.PI*2;

export function luminous(color,opacity=1,blending=T.AdditiveBlending){
  return new T.MeshBasicMaterial({color,opacity,blending,depthWrite:false,toneMapped:false,transparent:true,side:T.DoubleSide});
}

export function fieldMesh(geometry,fragment,{color=0xffffff,alpha=0,blending=T.AdditiveBlending,extra={}}={}){
  return new T.Mesh(geometry,new T.ShaderMaterial({
    side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false,blending,
    uniforms:{t:{value:0},alpha:{value:alpha},tint:{value:new T.Color(color)},...extra},
    vertexShader:`varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;uniform float t,alpha;uniform vec3 tint;${fragment}`,
  }));
}

export function column(color,radius,height){
  const beam=fieldMesh(new T.CylinderGeometry(radius*.49,radius,height,24,1,true),`
    void main(){float streak=.22+.64*pow(.5+.5*sin(q.x*120.+q.y*19.-t*14.),3.);
    float fading=pow(max(0.,1.-q.y),.68);gl_FragColor=vec4(tint,alpha*fading*streak);}`,{color});
  beam.position.y=height*.5;
  return beam;
}

export function releaseStage(root){
  root.removeFromParent();
  const materials=new Set(),geometry=new Set();
  root.traverse(node=>{
    if(node.geometry&&!node.userData.borrowedGeometry)geometry.add(node.geometry);
    if(node.material)materials.add(node.material);
    if(node.isInstancedMesh)node.dispose();
  });
  for(const item of geometry)item.dispose();
  for(const item of materials)item.dispose();
}

export function captureStageFragments(world,event,shards,bursts,{
  base,light,color,reduced,crystal=false,accent=0x9fb653,burstScale=1,poseFromMark=false,immediateShatter=false
}){
  const linger=crystal&&!immediateShatter;
  for(const mark of event.victims){
    const actor=world.actors.entries.get(mark.id);
    if(!actor?.sprite.material.map)continue;
    const source=actor.sprite,fade={value:0};
    const material=luminous(color,.96,T.NormalBlending);
    material.map=source.material.map;material.alphaTest=.05;
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{fragments:fade,shardBase:{value:new T.Color(base)},shardLight:{value:new T.Color(light)},
        warningCrystal:{value:crystal?1:0}});
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
        '#include <common>\nuniform float fragments,warningCrystal; uniform vec3 shardBase,shardLight;')
        .replace('#include <map_fragment>',`#include <map_fragment>
          float chip=fract(sin(dot(floor(gl_FragCoord.xy*.35),vec2(43.31,75.92)))*12894.45);
          if(chip<fragments)discard;
          float facets=fract(sin(dot(floor(gl_FragCoord.xy*.14),vec2(28.31,45.92)))*8532.71);
          float crack=exp(-abs(sin(gl_FragCoord.x*.19+gl_FragCoord.y*.35+sin(gl_FragCoord.y*.21)*.64))*10.);
          vec3 shatter=mix(shardBase,shardLight,chip*(.31+fragments*.59));
          vec3 warning=mix(shardBase,shardLight,clamp(.32+facets*.55+crack*.72,0.,1.));
          diffuseColor.rgb=mix(shatter,warning+crack*fragments*.4,warningCrystal);`);
    };
    const mesh=new T.Mesh(source.geometry.clone(),material),root=new T.Group();
    if(crystal)mesh.renderOrder=14;
    if(poseFromMark)root.position.set(mark.x,mark.y,mark.z);
    else root.position.copy(actor.root.position);
    mesh.position.copy(source.position);mesh.quaternion.copy(source.quaternion);mesh.scale.copy(source.scale);
    root.add(mesh);world.scene.add(root);shards.push({root,fade,start:event.at,hold:linger?.085:0});
    bursts.spawn({...event,id:mark.id,x:mark.x,lane:mark.lane,at:event.at+(linger?.09:0)},
      {color,count:reduced?3:Math.round(13*burstScale),radius:.94*burstScale,life:.54,rings:false,blades:true});
    if(crystal)bursts.spawn({...event,id:mark.id,x:mark.x,lane:mark.lane,at:event.at+.13},
      {color:accent,count:reduced?2:Math.round(6*burstScale),radius:.81*burstScale,life:.48,rings:false,blades:true});
  }
}

export function updateStageFragments(shards,time){
  return shards.filter(({root,fade,start,hold=0})=>{
    const age=time-start-hold,t=Math.max(0,age/.55);
    if(t>=1){releaseStage(root);return false;}
    fade.value=t**1.31;
    root.scale.set(1+.13*t,1+.27*t,1);
    return true;
  });
}

export class StageBursts{
  live=[];
  dummy=new T.Object3D();
  constructor(world){
    this.world=world;
    this.shape=new T.OctahedronGeometry(1,0);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';
    ctx.beginPath();ctx.ellipse(20,48,10,7,-.3,0,TAU);ctx.fill();ctx.fillRect(26,12,5,34);
    ctx.beginPath();ctx.moveTo(30,9);ctx.bezierCurveTo(33,22,55,20,48,40);ctx.bezierCurveTo(47,28,34,30,28,20);ctx.fill();
    this.note=new T.CanvasTexture(canvas);this.note.colorSpace=T.SRGBColorSpace;
  }

  spawn(event,{color=0x90eaff,count=24,radius=2.1,life=.65,jet=0,notes=false,dirt=false,lightning=false,slowFor=0,rings=true,height=.14,depth=0,blades=false}={}){
    const root=new T.Group();root.position.set(event.x,height,laneZ(event.lane)+depth);
    const scatter=new T.InstancedMesh(this.shape,luminous(color,.8),count);
    scatter.frustumCulled=false;scatter.userData.borrowedGeometry=true;
    const rng=seededRandom(event.id*4129+Math.round(event.at*199));
    const shards=Array.from({length:count},(_,i)=>{
      scatter.setColorAt(i,new T.Color(dirt&&i%4===0?0x805846:i%3===0?0xffffff:color));
      const angle=rng()*TAU;
      return {vx:Math.cos(angle)*(.45+rng()*radius*3),vz:Math.sin(angle)*(.48+rng()*radius*3),vy:1.45+rng()*(jet?5:2.35),size:.04+rng()*.085};
    });
    const wave=ring(color,1,.043),echo=ring(0xe6f6ff,1,.020),glow=makeGlow(this.world.glow,color,radius*1.80,.68);
    wave.visible=echo.visible=rings;
    wave.position.y=.024;echo.position.y=.033;glow.position.y=.48;
    const beam=jet?column(color,radius*.33,jet):null;
    const sprites=notes?shards.slice(0,Math.min(12,Math.round(count*.38))).map(()=>new T.Sprite(new T.SpriteMaterial({map:this.note,color,
      depthWrite:false,transparent:true,toneMapped:false}))):[];
    root.add(scatter,wave,echo,glow,...sprites);
    if(beam)root.add(beam);
    let bolt=null;
    if(lightning){
      const vertices=[];
      for(let i=0;i<4;i++){
        let previous=new T.Vector3((i-1.5)*.24,.17,0);
        for(let n=1;n<9;n++){
          const next=new T.Vector3((i-1.5)*.21+(rng()-.5)*.78,n*.43,(rng()-.5)*.60);
          vertices.push(previous,next);previous=next;
        }
      }
      bolt=new T.LineSegments(new T.BufferGeometry().setFromPoints(vertices),new T.LineBasicMaterial({
        color:0xeacaff,transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending}));
      root.add(bolt);this.world.bloom.mark(bolt);
    }
    for(const node of [wave,glow,beam])if(node)this.world.bloom.mark(node);
    this.world.scene.add(root);
    this.live.push({root,start:event.at,life,scatter,shards,wave,echo,beam,glow,radius,sprites,bolt,slowFor,blades});
  }

  update(time,reduced){
    this.live=this.live.filter(e=>{
      e.root.visible=time+1e-8>=e.start;
      if(!e.root.visible)return true;
      const elapsed=Math.max(0,time-e.start),age=elapsed-.65*Math.min(elapsed,e.slowFor),p=age/e.life;
      if(p>=1){releaseStage(e.root);return false;}
      const fade=(1-p)**1.65;
      e.wave.scale.setScalar(.14+e.radius*(1-(1-p)**2));e.wave.material.opacity=fade;
      e.echo.scale.setScalar(.11+e.radius*.73*p);e.echo.material.opacity=fade*.69;
      e.glow.material.opacity=fade*.63;
      if(e.beam){e.beam.material.uniforms.alpha.value=fade*.86;e.beam.material.uniforms.t.value=age;}
      if(e.bolt){e.bolt.rotation.y=age*8;e.bolt.material.opacity=fade*(.34+.66*Math.cos(age*36)**2);}
      e.scatter.material.opacity=fade;
      e.shards.forEach((v,i)=>{
        const speed=e.blades?1.19:.72;
        const x=v.vx*age*speed,y=.06+Math.max(0,v.vy*age-3.6*age*age),z=v.vz*age*speed;
        this.dummy.position.set(x,y,z);
        if(e.blades){
          this.dummy.rotation.set(i*.23,Math.atan2(-v.vz,v.vx),.20-p*.45);
          this.dummy.scale.set(v.size*4.4,v.size*.40,v.size*.91);
        }else{
          this.dummy.rotation.set(age*5+i,age*8-i*.21,i*.19);
          this.dummy.scale.setScalar(v.size*(1+.3*p));
        }
        this.dummy.updateMatrix();e.scatter.setMatrixAt(i,this.dummy.matrix);
        const sprite=e.sprites[i];
        if(sprite){sprite.position.set(x*1.11,y+.19,z*1.11);sprite.scale.setScalar(.14+v.size);sprite.material.opacity=fade;sprite.material.rotation=reduced?0:age*(i%2?3:-3);}
      });
      e.scatter.instanceMatrix.needsUpdate=true;
      return true;
    });
  }

  clear(){for(const {root} of this.live)releaseStage(root);this.live=[];}
  dispose(){this.clear();this.note.dispose();this.shape.dispose();}
}

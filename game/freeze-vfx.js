import * as T from './three.js';
import {sharedGeometry} from './vfx-pool.js';

const contours=new WeakMap();
let sampler;

function spriteGrid(source){
  if(source.mouthGrid){
    const {widthSegments,heightSegments}=source.geometry.parameters;
    return [widthSegments,heightSegments];
  }
  return source.geometry.attributes.position.count===4?[1,1]:null;
}

function outline(source,grid){
  const map=source.material.map,image=map?.image,uv=source.geometry.attributes.uv;
  if(!image?.width)return null;
  const [columnsWide,rowsHigh]=grid,lastRow=rowsHigh*(columnsWide+1);
  const width=image.width,height=image.height;
  const x=Math.round(Math.min(uv.getX(0),uv.getX(columnsWide))*width);
  const y=Math.round((1-Math.max(uv.getY(0),uv.getY(lastRow)))*height);
  const w=Math.min(width-x,Math.round(Math.abs(uv.getX(columnsWide)-uv.getX(0))*width)+1);
  const h=Math.min(height-y,Math.round(Math.abs(uv.getY(0)-uv.getY(lastRow))*height)+1);
  const key=[x,y,w,h].join(':');
  let cache=contours.get(map);
  if(!cache){cache=new Map();contours.set(map,cache);}
  if(cache.has(key))return cache.get(key);
  sampler??=document.createElement('canvas');
  const columns=Math.min(70,Math.max(12,w)),rows=Math.min(74,Math.max(12,h));
  sampler.width=columns;sampler.height=rows;
  const ctx=sampler.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,x,y,w,h,0,0,columns,rows);
  const rgba=ctx.getImageData(0,0,columns,rows).data;
  const alpha=(i,j)=>i>=0&&j>=0&&i<columns&&j<rows?rgba[((rows-j-1)*columns+i)*4+3]/255:0;
  const cut=.16,edges=[];
  for(let j=-1;j<rows;j++)for(let i=-1;i<columns;i++){
    const points=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]];
    const weights=points.map(([a,b])=>alpha(a,b));
    const intersections=[];
    for(let k=0;k<4;k++){
      const next=(k+1)%4,a=weights[k],b=weights[next];
      if((a<cut)===(b<cut))continue;
      const t=(cut-a)/(b-a);
      const p=points[k],q=points[next];
      intersections.push([
        T.MathUtils.clamp((T.MathUtils.lerp(p[0],q[0],t)+.5)/columns,0,1),
        T.MathUtils.clamp((T.MathUtils.lerp(p[1],q[1],t)+.5)/rows,0,1)
      ]);
    }
    for(let k=0;k+1<intersections.length;k+=2)edges.push([intersections[k],intersections[k+1]]);
  }
  const bounds={left:1,right:0,bottom:1,top:0};
  for(const [a,b] of edges){
    bounds.left=Math.min(bounds.left,a[0],b[0]);
    bounds.right=Math.max(bounds.right,a[0],b[0]);
    bounds.bottom=Math.min(bounds.bottom,a[1],b[1]);
    bounds.top=Math.max(bounds.top,a[1],b[1]);
  }
  const form={edges,bounds:edges.length?bounds:null};
  cache.set(key,form);
  return form;
}

export function spriteSilhouetteBounds(source){
  const grid=spriteGrid(source);
  return grid?outline(source,grid)?.bounds:null;
}

function writeWallVertices(walls,source,form,[wide,high],writeColors){
  const positions=source.geometry.attributes.position;
  const points=walls.getAttribute('position'),colors=walls.getAttribute('color');
  const lerp=T.MathUtils.lerp;
  const sample=(axis,i,j,x,y)=>lerp(lerp(axis(i),axis(i+1),x),lerp(axis(j),axis(j+1),x),y);
  const getX=positions.getX.bind(positions),getY=positions.getY.bind(positions);
  let index=0;
  for(const [a,b] of form.edges){
    const side=.47+.33*Math.abs(a[0]-b[0])/Math.max(.003,Math.hypot(a[0]-b[0],a[1]-b[1]));
    for(const [[u,v],back] of [[a,false],[b,false],[a,true],[b,false],[b,true],[a,true]]){
      const x=u*wide,y=(1-v)*high;
      const col=Math.min(wide-1,Math.floor(x)),row=Math.min(high-1,Math.floor(y));
      const i=row*(wide+1)+col,j=i+wide+1;
      const offsetX=back?.060-u*.028:0,offsetY=back?-.034-v*.019:0;
      points.setXYZ(index,sample(getX,i,j,x-col,y-row)+offsetX,sample(getY,i,j,x-col,y-row)+offsetY,back?-1:0);
      if(writeColors)colors.setXYZ(index,side*(back?.42:1.14),side*(back?.73:1.33),side*(back?.88:1.48));
      index++;
    }
  }
  points.needsUpdate=true;
}

function syncWalls(surface,source,entry,strength){
  const blocked=entry.mireCut.value>0||entry.lostParts.value.lengthSq()>0||
    Boolean(source.firework?.head.visible);
  const grid=blocked?null:spriteGrid(source);
  const form=grid?outline(source,grid):null;
  const walls=surface.walls;
  const newForm=form!==surface.form;
  if(newForm){
    walls.geometry.dispose();
    walls.geometry=new T.BufferGeometry();
    if(form){
      const components=form.edges.length*18;
      for(const name of ['position','color'])walls.geometry.setAttribute(name,new T.Float32BufferAttribute(new Float32Array(components),3));
    }
    surface.form=form;
  }
  const version=source.geometry.attributes.position.version;
  if(form&&(newForm||version!==surface.version))writeWallVertices(walls.geometry,source,form,grid,newForm);
  surface.version=version;
  walls.visible=!!form?.edges.length;
  walls.position.copy(source.position);
  walls.quaternion.copy(source.quaternion);
  walls.scale.copy(source.scale);
  walls.scale.z=Math.min(.24,Math.min(Math.abs(source.scale.x),source.scale.y)*.20);
  walls.material.opacity=Math.min(.69,.60*strength*source.material.opacity);
  walls.frustumCulled=source.frustumCulled;
  walls.renderOrder=source.renderOrder;
}

function iceSurface(source){
  const original=source.material;
  const compile=original.onBeforeCompile;
  const key=original.customProgramCacheKey();
  const material=original.clone();
  const strength={value:1};
  material.transparent=true;
  material.depthWrite=false;
  material.polygonOffset=true;
  material.polygonOffsetFactor=-1;
  material.polygonOffsetUnits=-1;
  material.toneMapped=false;
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(original,shader,renderer);
    shader.uniforms.iceStrength=strength;
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      varying vec3 iceLocal;`).replace('#include <begin_vertex>',`#include <begin_vertex>
      iceLocal=position;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 iceLocal;
      uniform float iceStrength;
      float iceLine(float wave,float width){return 1.-smoothstep(width,width*2.1,abs(wave));}`)
      .replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
        float iceEdge=0.;
        float bevel=0.;
        vec3 lens=diffuseColor.rgb;
        vec2 panel=iceLocal.xy+iceLocal.z*vec2(.41,.27);
        float slopeA=sin(panel.x*13.+panel.y*9.+sin(panel.y*15.)*.64);
        float slopeB=sin(panel.y*18.-panel.x*11.+sin(panel.x*14.)*.70);
        #ifdef USE_MAP
          vec2 grain=max(fwidth(vMapUv)*1.2,vec2(0.00006));
          float nearAlpha=min(min(texture2D(map,vMapUv+vec2(grain.x,0.)).a,
                                 texture2D(map,vMapUv-vec2(grain.x,0.)).a),
                              min(texture2D(map,vMapUv+vec2(0.,grain.y)).a,
                                  texture2D(map,vMapUv-vec2(0.,grain.y)).a));
          iceEdge=smoothstep(.20,.81,1.-nearAlpha);
          vec2 offset=grain*3.8;
          float lip=texture2D(map,vMapUv+vec2(-offset.x,offset.y)).a;
          float base=texture2D(map,vMapUv+vec2(offset.x,-offset.y)).a;
          bevel=smoothstep(.22,.95,max(0.,base-lip));
          vec2 bend=vec2(slopeA,slopeB)*grain*(3.75-iceEdge*2.35);
          vec4 bent=texture2D(map,vMapUv+bend);
          vec4 shifted=texture2D(map,vMapUv+bend*1.43);
          vec3 splitColor=vec3(shifted.r,bent.g,bent.b);
          lens=mix(lens,splitColor,smoothstep(.12,.70,min(bent.a,shifted.a))*.92);
        #endif
        float fracture=iceLine(sin((panel.x*2.6+panel.y*1.8)*6.),
          .038)*smoothstep(-.19,.43,panel.y);
        fracture=max(fracture,iceLine(sin((panel.x*.61-panel.y*1.45)*9.+cos(panel.x*8.)*.62),.027)*.67);
        float facet=.5+.5*sin(panel.x*10.-panel.y*5.+sin(panel.y*13.)*.65);
        float highlight=pow(max(0.,slopeA*.52+slopeB*.48),4.);
        float coldLight=clamp(iceEdge*.37+bevel*.52+fracture*.36+highlight*.76,0.,1.);
        vec3 glass=mix(lens*vec3(.87,1.10,1.19)+vec3(.025,.072,.094),
                      vec3(.78,.95,1.),coldLight*.83);
        diffuseColor.rgb=glass;
        diffuseColor.a*=min(.94,iceStrength*(.60+bevel*.15+fracture*.16+facet*.08));`);
  };
  material.customProgramCacheKey=()=>key+'-ice-surface';
  const mesh=new T.Mesh(source.geometry,material);
  mesh.userData.borrowedGeometry=true;
  const walls=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,opacity:.49
  }));
  return {mesh,walls,form:null,original,compile,strength};
}

export function syncIceSurface(group,entry,strength){
  if(entry.model3d){
    let prism=group.userData.icePrism3d;
    if(!prism){
      const shellGeo=sharedGeometry('freeze:shell',()=>new T.DodecahedronGeometry(.52,0));
      const shellMat=new T.MeshStandardMaterial({
        color:0x8be8ff,
        emissive:0x3bb8ea,
        emissiveIntensity:.38,
        roughness:.12,
        metalness:.18,
        transparent:true,
        opacity:.44,
        depthWrite:false,
        flatShading:true,
        side:T.DoubleSide,
      });
      const rimGeo=sharedGeometry('freeze:rim',()=>new T.CylinderGeometry(.56,.68,.14,7));
      const rimMat=new T.MeshStandardMaterial({
        color:0xc9f7ff,
        emissive:0x63d6ff,
        emissiveIntensity:.45,
        roughness:.18,
        transparent:true,
        opacity:.62,
        depthWrite:false,
        flatShading:true,
      });
      const shell=new T.Mesh(shellGeo,shellMat);
      const base=new T.Mesh(rimGeo,rimMat);
      shell.userData.borrowedGeometry=base.userData.borrowedGeometry=true;
      base.position.y=.07;
      shell.renderOrder=11;
      base.renderOrder=10;
      prism={shell,base};
      group.userData.icePrism3d=prism;
      group.add(base,shell);
    }
    const h=Math.max(.45,entry.height||1);
    const w=Math.max(.42,Math.min(1.25,h*.62));
    prism.shell.position.set(0,h*.52,0);
    prism.shell.scale.set(w,h*.98,w);
    prism.shell.material.opacity=Math.min(.62,.38*strength);
    prism.base.scale.set(w*1.05,1,w*1.05);
    prism.base.material.opacity=Math.min(.74,.52*strength);
    prism.shell.visible=prism.base.visible=entry.model3d.root.visible;
    return;
  }
  const body=entry.sprite;
  const frost=entry.data.kind==='frost'?entry.frostPose:null;
  const base=[body,body.firework?.head,entry.nutBody,frost?.stem,frost?.head];
  const visible=new Set(base.map(source=>source?.mouthMesh?.visible?source.mouthMesh:source)
    .filter(source=>source?.visible&&source.material.opacity>.05));
  const surfaces=group.userData.surfaces??=new Map();
  for(const [source,surface] of surfaces){
    if(visible.has(source)&&source.material===surface.original&&source.material.onBeforeCompile===surface.compile)continue;
    group.remove(surface.mesh,surface.walls);
    surface.mesh.material.dispose();
    surface.walls.geometry.dispose();
    surface.walls.material.dispose();
    surfaces.delete(source);
  }
  for(const source of visible){
    let surface=surfaces.get(source);
    if(!surface){
      surface=iceSurface(source);
      surfaces.set(source,surface);
      group.add(surface.walls,surface.mesh);
    }
    const mesh=surface.mesh;
    if(Boolean(mesh.material.map)!==Boolean(source.material.map))mesh.material.needsUpdate=true;
    mesh.material.map=source.material.map;
    refreshAtlasSource(mesh);
    mesh.material.opacity=source.material.opacity;
    surface.strength.value=strength;
    mesh.position.copy(source.position);
    mesh.quaternion.copy(source.quaternion);
    mesh.scale.copy(source.scale);
    mesh.frustumCulled=source.frustumCulled;
    mesh.renderOrder=source.renderOrder;
    syncWalls(surface,source,entry,strength);
  }
}
import {refreshAtlasSource} from './atlas-sources.js';

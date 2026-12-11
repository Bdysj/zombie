import * as T from './three.js';
import {RULES} from './config.js';
import {ARENA_FLOOR,BOARD_MID_X,ROOM_ARENA} from './arena-layout.js';

const vertexShader=`
  varying vec2 field;
  void main(){
    field=vec2(position.x,-position.y);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;
const outline=`
  varying vec2 field;
  uniform vec3 shape;
  float edge(vec2 p){
    vec2 q=abs(p)-shape.xy+shape.z;
    return length(max(q,0.))+min(max(q.x,q.y),0.)-shape.z;
  }
`;

function surfaceLayer({halfWidth,halfDepth,corner},y,fragmentShader,uniforms={},transparent=false){
  const material=new T.ShaderMaterial({
    uniforms:{shape:{value:new T.Vector3(halfWidth,halfDepth,corner)},...uniforms},
    vertexShader,fragmentShader,transparent,depthWrite:!transparent,toneMapped:false,
  });
  const mesh=new T.Mesh(new T.PlaneGeometry(halfWidth*2,halfDepth*2),material);
  mesh.rotation.x=-Math.PI/2;
  mesh.position.set(BOARD_MID_X,y,0);
  return mesh;
}

function roundedSlab(arena,margin,top,depth,color){
  const x=arena.halfWidth+margin,z=arena.halfDepth+margin,r=arena.corner+margin;
  const shape=new T.Shape();
  shape.moveTo(-x+r,-z);
  shape.lineTo(x-r,-z);
  shape.absarc(x-r,-z+r,r,-Math.PI/2,0);
  shape.lineTo(x,z-r);
  shape.absarc(x-r,z-r,r,0,Math.PI/2);
  shape.lineTo(-x+r,z);
  shape.absarc(-x+r,z-r,r,Math.PI/2,Math.PI);
  shape.lineTo(-x,-z+r);
  shape.absarc(-x+r,-z+r,r,Math.PI,Math.PI*1.5);
  const slab=new T.Mesh(
    new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:12}),
    new T.MeshStandardMaterial({color,roughness:.88}),
  );
  slab.rotation.x=-Math.PI/2;
  slab.position.set(BOARD_MID_X,top-depth,0);
  return slab;
}

export function createFormationVeil(){
  const veil=new T.Mesh(new T.PlaneGeometry(4.65,2.05),new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,
    uniforms:{time:{value:0}},
    vertexShader:`
      varying vec2 tex;
      void main(){
        tex=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 tex;
      uniform float time;
      float puff(vec2 p,vec2 center,vec2 radius){
        return 1.-smoothstep(.12,1.,length((p-center)/radius));
      }
      void main(){
        vec2 p=tex*2.-1.;
        float body=puff(p,vec2(-.26,-.28),vec2(.72,.57));
        body=max(body,puff(p,vec2(.26,-.29),vec2(.69,.53)));
        body=max(body,puff(p,vec2(0.,-.03),vec2(.56,.75)));
        float flow=.77+.12*sin(8.*p.x+4.*p.y-time*.86)+.08*sin(14.*p.y-3.*p.x+time*.63);
        vec3 shade=mix(vec3(.13,.28,.25),vec3(.49,.66,.61),body);
        gl_FragColor=vec4(shade,body*flow*.33);
        #include <colorspace_fragment>
      }`,
  }));
  veil.visible=false;
  return veil;
}

export function createArenaSurface(arena=ROOM_ARENA,{raised=false}={}){
  const root=new T.Group();
  const layer=(...args)=>surfaceLayer(arena,...args);
  const floor=layer(ARENA_FLOOR,`${outline}
    float grain(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    void main(){
      float d=edge(field);
      if(d>0.)discard;
      float light=1.-smoothstep(.4,7.9,length(field*vec2(.82,1.)));
      float noise=(grain(floor(field*118.))-.5)*.009;
      vec3 stone=mix(vec3(.024,.062,.053),vec3(.085,.169,.119),light);
      stone+=.004*sin(field.x*2.8+sin(field.y*1.7))*light+noise;
      ${raised?`
      float bevelLight=.016*(1.-smoothstep(-.46,-.17,d))*light;
      vec2 joints=abs(fract((field+vec2(.4,floor(field.x/3.8)*.65))/vec2(3.8,2.45))-.5);
      float paving=smoothstep(.480,.499,max(joints.x,joints.y));
      stone+=bevelLight-paving*.005*(1.-smoothstep(-.85,-.43,d));
      `:''}
      float frame=smoothstep(-.30,-.23,d)*(1.-smoothstep(-.065,-.018,d));
      stone=mix(stone,vec3(.044,.100,.085),frame*.86);
      float rail=(1.-smoothstep(.012,.041,abs(d+.14)))*frame;
      stone+=vec3(.10,.27,.20)*rail;
      gl_FragColor=vec4(stone,1.);
      #include <colorspace_fragment>
    }`);
  if(raised){
    root.add(
      roundedSlab(arena,.16,ARENA_FLOOR-.016,.14,0x4b7560),
      roundedSlab(arena,.19,ARENA_FLOOR-.156,.30,0x253c31),
      roundedSlab(arena,.28,ARENA_FLOOR-.456,.12,0x354f3d),
    );
  }else{
    const rim=layer(-.04,`${outline}
      void main(){
        float d=edge(field);
        if(d>0.)discard;
        gl_FragColor=vec4(.018,.040,.033,1.);
        #include <colorspace_fragment>
      }`);
    rim.scale.set(1.045,1.045,1);
    root.add(rim);
  }

  const divide=layer(ARENA_FLOOR+.006,`${outline}
    uniform float enemySide;
    void main(){
      float rim=1.-smoothstep(-.34,-.11,edge(field));
      float divider=1.-smoothstep(.018,.042,abs(field.x));
      float enemy=smoothstep(0.,.22,field.x*enemySide);
      vec3 tint=mix(vec3(.009,.024,.021),vec3(.34,.69,.53),divider);
      gl_FragColor=vec4(tint,rim*max(enemy*.22,divider*.49));
      #include <colorspace_fragment>
    }`,{enemySide:{value:1}},true);
  divide.visible=false;

  const guide=layer(ARENA_FLOOR+.016,`${outline}
    uniform vec2 cursor;
    uniform vec2 interval;
    uniform vec3 tint;
    uniform vec3 bodyTint;
    uniform float bodyRadius;
    uniform float rangeRadius;
    void main(){
      float border=1.-smoothstep(-.28,-.09,edge(field));
      if(border<.002)discard;
      float dist=length(field-cursor);
      float glow=1.-smoothstep(1.2,4.,dist);
      vec2 cell=abs(fract(field/interval)-.5)*interval;
      vec2 center=abs(fract(field/interval+.5)-.5)*interval;
      vec2 aa=fwidth(field)*1.1+.008;
      vec2 strokes=1.-smoothstep(vec2(.012),vec2(.023)+aa,cell);
      float cross=1.-smoothstep(.031,.087,max(center.x,center.y));
      float pulse=.96+.04*sin(field.y*17.);
      float grid=glow*pulse*(.025+max(strokes.x,strokes.y)*.42+cross*.32);
      float range=1.-smoothstep(.017,.051,abs(dist-rangeRadius));
      float body=1.-smoothstep(.018,.058,abs(dist-bodyRadius));
      float fill=1.-smoothstep(bodyRadius-.05,bodyRadius+.05,dist);
      gl_FragColor=vec4(mix(tint,bodyTint,max(fill,body)),border*max(grid,max(range*.47,body*.84+fill*.13)));
      #include <colorspace_fragment>
    }`,{
    cursor:{value:new T.Vector2()},
    interval:{value:new T.Vector2(RULES.cell,RULES.laneGap)},
    tint:{value:new T.Color(0x9deed6)},
    bodyTint:{value:new T.Color(0xc8ff75)},
    bodyRadius:{value:.52},
    rangeRadius:{value:5},
  },true);
  guide.visible=false;
  root.add(floor,divide,guide);
  return {root,divide,guide};
}

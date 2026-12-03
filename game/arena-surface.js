import * as T from './three.js';
import {RULES} from './config.js';
import {ARENA_CORNER,ARENA_FLOOR,ARENA_HALF_DEPTH,ARENA_HALF_WIDTH,BOARD_MID_X} from './arena-layout.js';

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

function layer(y,fragmentShader,uniforms={},transparent=false){
  const material=new T.ShaderMaterial({
    uniforms:{shape:{value:new T.Vector3(ARENA_HALF_WIDTH,ARENA_HALF_DEPTH,ARENA_CORNER)},...uniforms},
    vertexShader,fragmentShader,transparent,depthWrite:!transparent,toneMapped:false,
  });
  const mesh=new T.Mesh(new T.PlaneGeometry(ARENA_HALF_WIDTH*2,ARENA_HALF_DEPTH*2),material);
  mesh.rotation.x=-Math.PI/2;
  mesh.position.set(BOARD_MID_X,y,0);
  return mesh;
}

export function createArenaSurface(){
  const root=new T.Group();
  const floor=layer(ARENA_FLOOR,`${outline}
    float grain(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    void main(){
      float d=edge(field);
      if(d>0.)discard;
      float light=1.-smoothstep(.4,7.9,length(field*vec2(.82,1.)));
      float noise=(grain(floor(field*118.))-.5)*.009;
      vec3 stone=mix(vec3(.024,.062,.053),vec3(.085,.169,.119),light);
      stone+=.004*sin(field.x*2.8+sin(field.y*1.7))*light+noise;
      float frame=smoothstep(-.30,-.23,d)*(1.-smoothstep(-.065,-.018,d));
      stone=mix(stone,vec3(.044,.100,.085),frame*.86);
      float rail=(1.-smoothstep(.012,.041,abs(d+.14)))*frame;
      stone+=vec3(.10,.27,.20)*rail;
      gl_FragColor=vec4(stone,1.);
      #include <colorspace_fragment>
    }`);
  const rim=layer(-.04,`${outline}
    void main(){
      float d=edge(field);
      if(d>0.)discard;
      gl_FragColor=vec4(.018,.040,.033,1.);
      #include <colorspace_fragment>
    }`);
  rim.scale.set(1.045,1.045,1);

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
  root.add(rim,floor,divide,guide);
  return {root,divide,guide};
}

import * as T from './three.js';

export function waterGlobe(color=0x57cbff,{shell=false}={}){
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{t:{value:0},alpha:{value:1},tint:{value:new T.Color(color)},shell:{value:shell?1:0}},
    vertexShader:`varying vec3 n;varying vec3 eye;varying vec2 q;
      void main(){vec4 view=modelViewMatrix*vec4(position,1.);
        q=uv;n=normalize(normalMatrix*normal);eye=normalize(-view.xyz);gl_Position=projectionMatrix*view;}`,
    fragmentShader:`varying vec3 n;varying vec3 eye;varying vec2 q;
      uniform float t,alpha,shell;uniform vec3 tint;
      void main(){
        vec3 normal=normalize(n);float rim=pow(1.-abs(dot(normal,normalize(eye))),2.5);
        float current=pow(.5+.5*sin(q.y*57.+q.x*12.+sin(q.x*19.-t*5.)*2.-t*10.),7.);
        float refraction=pow(.5+.5*sin(q.y*112.+sin(q.x*24.+t*3.)*2.-t*4.),10.);
        float glint=pow(max(0.,dot(normal,normalize(vec3(-.52,.48,.75)))),17.);
        vec3 color=mix(tint,vec3(.80,.97,1.),clamp(rim*.70+glint+current*.46,0.,1.));
        float thickness=mix(.40,.055,shell)+rim*.64+glint*.74+current*mix(.36,.19,shell)+refraction*.07;
        gl_FragColor=vec4(color,alpha*min(.98,thickness));
      }`
  });
  return new T.Mesh(new T.SphereGeometry(1,32,22),material);
}

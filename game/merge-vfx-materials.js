import * as T from './three.js';

const UV_VERTEX = `
 varying vec2 tex;
 void main(){
   tex=uv;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`;

const NOISE = `
 float bell(float x){return exp(-x*x);}
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float noise(vec2 p){
   vec2 i=floor(p), f=fract(p);
   f=f*f*(3.-2.*f);
   return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
 }`;

export function mergeLight(color, opacity=.8) {
  return new T.MeshBasicMaterial({color,opacity,transparent:true,depthWrite:false,
    toneMapped:false,fog:false,blending:T.AdditiveBlending,side:T.DoubleSide});
}

export function starGeometry(points=5) {
  const shape = new T.Shape();
  for(let i=0;i<points*2;i++){
    const angle=Math.PI/2+i*Math.PI/points;
    const radius=i%2?(points===4?.29:.46):1;
    const x=Math.cos(angle)*radius, y=Math.sin(angle)*radius;
    if(i===0)shape.moveTo(x,y);
    else shape.lineTo(x,y);
  }
  shape.closePath();
  return new T.ExtrudeGeometry(shape,{depth:.16,bevelEnabled:true,bevelSize:.038,bevelThickness:.033,
    bevelSegments:2,curveSegments:1,steps:1}).translate(0,0,-.08);
}

// Small procedural studio environment for the gold bevels and crystal facets.
export function starReflections(){
  const width=64,height=32,pixels=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const at=(y*width+x)*4;
    const theta=x/width*Math.PI*2, elevation=y/height;
    const strip=Math.exp(-((elevation-.28)**2*66))*Math.pow(Math.max(0,Math.cos(theta-.4)),5);
    const rim=Math.exp(-((elevation-.61)**2*180))*Math.pow(Math.max(0,Math.cos(theta-3.9)),11);
    pixels[at]=Math.min(255,41+215*strip+95*rim);
    pixels[at+1]=Math.min(255,28+203*strip+147*rim);
    pixels[at+2]=Math.min(255,38+165*strip+209*rim);
    pixels[at+3]=255;
  }
  const texture=new T.DataTexture(pixels,width,height);
  texture.mapping=T.EquirectangularReflectionMapping;
  texture.colorSpace=T.SRGBColorSpace;
  texture.magFilter=texture.minFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

export function groundMaterial(mode, primary, secondary){
  return new T.ShaderMaterial({
    uniforms:{alpha:{value:0},clock:{value:0},band:{value:.58},mode:{value:mode},
      primary:{value:new T.Color(primary)},secondary:{value:new T.Color(secondary)}},
    vertexShader:UV_VERTEX,fragmentShader:`
      varying vec2 tex;
      uniform float alpha,clock,band,mode;
      uniform vec3 primary,secondary;
      ${NOISE}
      void main(){
        vec2 p=tex*2.-1.;
        float r=length(p), a=atan(p.y,p.x);
        float n=noise(p*7.+vec2(clock*.43,-clock*.28));
        float wisps=noise(p*13.+vec2(n*2.,clock*.2));
        float edge=1.-smoothstep(.76,.99,r+n*.035);
        float circle=bell((r-band+(n-.5)*.031)*17.);
        float arcs=.58+.42*sin(a*13.+clock*4.+n*4.);
        float teeth=smoothstep(.51,.89,sin(a*30.-clock*3.));
        float strength;
        vec3 color=mix(primary,secondary,clamp(n*.9+arcs*.21,0.,1.));
        if(mode<.5){
          strength=(circle*(.49+arcs*.38)+bell((r-band*.82)*36.)*teeth*.39)*edge;
        }else if(mode<1.5){
          float swirl=.5+.5*sin(a*3.-r*9.+clock+n*4.5);
          strength=edge*(.27+wisps*.65)*(.41+swirl*.41);
          color=mix(primary,secondary,clamp(swirl*.48+n*.63,0.,1.));
        }else{
          strength=(circle*.82+bell((r-band+.10)*7.)*.29)*edge*(.52+wisps*.63);
        }
        gl_FragColor=vec4(color,alpha*strength);
        #include <colorspace_fragment>
      }`,
    transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,
    blending:mode===1?T.NormalBlending:T.AdditiveBlending
  });
}

export function streamMaterial(color){
  return new T.ShaderMaterial({
    uniforms:{tint:{value:new T.Color(color)},head:{value:0},span:{value:.45},alpha:{value:0}},
    vertexShader:UV_VERTEX,fragmentShader:`
      varying vec2 tex;
      uniform vec3 tint;
      uniform float head,span,alpha;
      void main(){
        float tail=(head-tex.x)/span;
        float flow=smoothstep(-.02,.16,tail)*(1.-smoothstep(.42,1.,tail));
        float strand=.52+.48*cos((tex.y-.5)*6.283185);
        gl_FragColor=vec4(tint,flow*strand*alpha);
        #include <colorspace_fragment>
      }`,
    transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,blending:T.AdditiveBlending
  });
}

export function orbitMaterial(color){
  return new T.ShaderMaterial({
    uniforms:{alpha:{value:0},fracture:{value:0},tint:{value:new T.Color(color)}},
    vertexShader:UV_VERTEX,fragmentShader:`
      varying vec2 tex;
      uniform float alpha,fracture;
      uniform vec3 tint;
      ${NOISE}
      void main(){
        float segment=tex.x*38.;
        float seam=abs(fract(segment)-.5)*2.;
        float threshold=hash(vec2(floor(segment),3.5));
        float gap=1.-smoothstep(max(.0,1.-fracture*1.45),1.,seam);
        float shard=1.-smoothstep(threshold*.58+.20,threshold*.58+.41,fracture);
        gl_FragColor=vec4(tint,alpha*mix(1.,gap*shard,smoothstep(0.,.12,fracture)));
        #include <colorspace_fragment>
      }`,
    transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending
  });
}

export function beamMaterial(primary,secondary){
  return new T.ShaderMaterial({
    uniforms:{alpha:{value:0},clock:{value:0},primary:{value:new T.Color(primary)},secondary:{value:new T.Color(secondary)}},
    vertexShader:UV_VERTEX,fragmentShader:`
      varying vec2 tex;
      uniform float alpha,clock;
      uniform vec3 primary,secondary;
      ${NOISE}
      void main(){
        float y=tex.y;
        float n=noise(vec2(tex.x*18.,y*4.-clock*4.));
        float threads=.30+.70*pow(.5+.5*sin(tex.x*169.+y*17.+n*5.),2.);
        float veil=smoothstep(0.,.09,y)*(1.-smoothstep(.44,1.,y));
        vec3 color=mix(primary,secondary,.3+.7*n);
        gl_FragColor=vec4(color,veil*threads*(.50+.50*n)*alpha);
        #include <colorspace_fragment>
      }`,
    transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,blending:T.AdditiveBlending
  });
}

export function pressureMaterial(primary, secondary){
  return new T.ShaderMaterial({
    uniforms:{alpha:{value:0},clock:{value:0},primary:{value:new T.Color(primary)},secondary:{value:new T.Color(secondary)},
      sceneMap:{value:null},screen:{value:new T.Vector2(1,1)},hasScene:{value:false}},
    vertexShader:`
      varying vec3 nrm,eye;
      varying vec2 tex;
      void main(){
        tex=uv;
        vec4 view=modelViewMatrix*vec4(position,1.);
        nrm=normalize(normalMatrix*normal);
        eye=-view.xyz;
        gl_Position=projectionMatrix*view;
      }`,fragmentShader:`
      varying vec3 nrm,eye;
      varying vec2 tex;
      uniform float alpha,clock;
      uniform vec3 primary,secondary;
      uniform sampler2D sceneMap;
      uniform vec2 screen;
      uniform bool hasScene;
      ${NOISE}
      void main(){
        vec3 normal=normalize(nrm);
        float rim=pow(max(0.,1.-abs(dot(normal,normalize(eye)))),3.7);
        float n=noise(tex*13.+vec2(clock,-clock*.48));
        float shift=.5+.5*sin(tex.x*28.+tex.y*12.+n*4.);
        vec3 split=.5+.5*cos(vec3(0.,2.,4.)+shift*6.);
        vec3 color=mix(mix(primary,secondary,shift),split,.25);
        if(hasScene){
          vec2 uv=gl_FragCoord.xy/screen;
          vec2 shift=normal.xy*(.003+rim*.015)*(.55+.45*n);
          vec3 glass=vec3(texture2D(sceneMap,uv+shift*1.30).r,
            texture2D(sceneMap,uv+shift).g,texture2D(sceneMap,uv+shift*.73).b);
          color=mix(glass,color,rim*.60);
        }
        gl_FragColor=vec4(color,(rim*(.43+.57*n)+(hasScene ? .09 : 0.))*alpha);
        #include <colorspace_fragment>
      }`,
    transparent:true,depthWrite:false,side:T.FrontSide,toneMapped:false
  });
}

export function spriteEnergy(source=false){
  return new T.ShaderMaterial({
    uniforms:{atlas:{value:null},alpha:{value:0},clock:{value:0},cut:{value:0},
      tint:{value:new T.Color(0xffe4a0)},source:{value:source?1:0}},
    vertexShader:`
      varying vec2 tex,body;
      void main(){
        tex=uv;
        body=vec2(position.x+.5,position.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position+vec3(0.,0.,.015),1.);
      }`,fragmentShader:`
      varying vec2 tex,body;
      uniform sampler2D atlas;
      uniform vec3 tint;
      uniform float alpha,clock,cut,source;
      ${NOISE}
      void main(){
        vec4 pixel=texture2D(atlas,tex);
        if(pixel.a<.065)discard;
        float grain=noise(body*27.)*.8+noise(body*52.)*.2;
        if(source>.5){
          float boundary=body.y+(grain-.5)*.26-cut;
          if(boundary<0.)discard;
          float glowing=1.-smoothstep(0.,.145,boundary);
          gl_FragColor=vec4(mix(pixel.rgb,tint,glowing*.86+.10),pixel.a*alpha);
        }else if(source<-.5){
          gl_FragColor=vec4(tint,pixel.a*alpha*(.48+grain*.52));
        }else{
          float n=noise(body*10.+vec2(clock*.24,-clock*.7));
          float vein=pow(.5+.5*sin(n*11.+body.y*12.-clock*7.),13.);
          float sweep=bell((fract(body.y+clock*.56)-.5)*6.);
          gl_FragColor=vec4(tint,pixel.a*alpha*(.05+vein*.64+sweep*.20));
        }
        #include <colorspace_fragment>
      }`,
    transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide,
    blending:source?T.NormalBlending:T.AdditiveBlending
  });
}

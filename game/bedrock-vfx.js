import {RULES,laneZ} from './config.js';
import {BOARD,TAU,adjacentRows,between,clamp,close,polar,pulse,rise,v} from './spike-vfx-geometry.js';

const y0=.095;
const centre=(BOARD.left+BOARD.right)/2;
const heavy=(t,a,b)=>clamp((t-a)/(b-a))**2;
const accel=(t,a,b)=>1-(1-clamp((t-a)/(b-a)))**3;
const tremor=(t,k)=>Math.sin(t*k);
const RIG_COLUMNS=7;

function mineral(fx,p,w,h,d,angle,hot=0){
 fx.fragment('crystal',p,w,h,d,angle,.21);
 fx.fragment('steel',p.clone().add(v(w*.42,h*.18,-d*.44)),w*.27,h*.77,d*.19,angle+.42,.31);
 if(hot>0)fx.rod(hot>1?'platinum':'seam',p.clone().add(v(-w*.21,-h*.63,-d*.83)),
  p.clone().add(v(w*.37,h*.75,-d*.77)),w*(hot>1?.21:.15));
}

function body({fx,c,s,age,motion,impact,end}){
 const x=c.x,z=laneZ(c.lane),core=c.star===5?rise(age,0,1)*end:impact;
 const fold=c.star===5?rise(age,.16,1.1)*end:.29*impact;
 const slabs=c.star===3?3:1;
 for(let layer=0;layer<slabs;layer++){
  const sheath=c.star===3?rise(age,layer*.12,.56+layer*.15)*end:end;
  for(let i=0;i<7;i++){
   const a=i*TAU/7+.43*layer;
   const p=polar(x,.13+layer*.10*sheath,z,(.40-layer*.089)*(1+fold*.72),a);
   mineral(fx,p,.14*sheath,.105*sheath,.19*sheath,a,impact>.46?2:1);
  }
 }
 if(c.star===5){
  fx.fragment('gold',v(x,.10,z),.42*end,.18*end,.39*end,motion*1.2);
  fx.fragment('platinum',v(x,.12,z),.33*core,.51*core,.28*core,motion*2.5);
  for(let i=0;i<9;i++){
   const a=i*TAU/9;
   const a0=polar(x,.15,z,.15,a),tip=polar(x,.13,z,.72+.13*tremor(motion*19,i),a);
   fx.rod('seam',a0,tip,.071*core);
  }
 }else{
  const lift=c.star===1?accel(age,s.hits[0]-.10,s.hits[0]+.04)*(1-rise(age,.49,1)):(.18+impact)*end;
  fx.blade(true,v(x,.10,z),v(x+.06,.10+.40*(1+((s.stretch??2)-1)*lift),z),.39*end,impact>.55?2:1);
 }
}

function blackThrust({fx,marks,age,s,end}){
 const riseAt=s.hits[0];
 const force=accel(age,riseAt-.11,riseAt+.03)*(1-rise(age,riseAt+.19,s.duration));
 for(const mark of marks){
  const x=mark.x,z=laneZ(mark.lane);
  fx.blade(true,v(x-.08,y0,z),v(x+.09,y0+2.12*force,z+.056),.64*end,force>.52?2:1);
  for(let j=0;j<4;j++){
   const a=j*TAU/4+.87;
   const p=polar(x,y0,z,.31,a),q=polar(x,.13+force*.78,z,.67,a);
   fx.blade(true,p,q,.21*force,1);
   fx.fragment('soilRock',polar(x,.12,z,.39+force*.52,a),.16*force,.09*force,.16*force,a);
  }
 }
}

function vein({fx,entry,c,s,age,motion,end,marks}){
 const range=s.cells*RULES.cell,split=accel(age,1.51,1.71);
 const min=Math.max(BOARD.left,c.x-range),max=Math.min(BOARD.right,c.x+range);
 for(let i=0;i<s.pillars;i++){
  const site=entry.sites[i],mark=marks[i%marks.length],spread=between(min,max,(i+.24)/(s.pillars-.42));
  const x=mark?between(spread,mark.x,.62):spread,z=laneZ(c.lane)+(i%2?1:-1)*(.13+i*.035);
  const lift=accel(age,s.hits[i]-.12,s.hits[i]+.16)*end;
  const top=v(x+.16*site.angle/4,y0+lift*(1.35+site.size*.49)*(1-.37*split),z);
  fx.blade(true,v(x,y0,z),top,.42*lift*(1-.4*split),2);
  for(let k=0;k<4;k++){
   const a=k*TAU/4+site.angle;
   const shell=polar(x,y0+(.23+k*.27+split*.99)*lift,z,(.20+split*(.23+k*.11))*lift,a);
   mineral(fx,shell,.15*lift,.22*lift,.13*lift,a+split*7,1);
   if(split>0)fx.blade(true,shell,polar(shell.x,shell.y+split*.43,shell.z,split*1.47,a),.13*lift,1);
  }
 }
 if(age>1.42)fx.rod('seam',v(min,.123,laneZ(c.lane)),v(max,.123,laneZ(c.lane)),.15*end*split);
}

function counter({fx,c,s,age,motion,end,marks}){
 const charge=rise(age,.36,1.49),shoot=accel(age,1.69,2.04),slam=accel(age,2.18,2.72),z=laneZ(c.lane);
 const rebound=rise(age,2.65,2.86);
 for(let i=0;i<s.spears;i++){
  const a=i*TAU/s.spears+motion*.52,mark=marks[i%marks.length];
  const orbit=polar(c.x,.48+charge*(1.19+(i%3)*.38),z,.45+charge*.71,a);
  const x=mark?.x??c.x+Math.cos(a)*3.29,z2=mark?laneZ(mark.lane):z+Math.sin(a)*1.27;
  const airborne=v(x+Math.cos(a)*.58,1.56+(i%4)*.26,z2+Math.sin(a)*.42);
  const launch=close(orbit,airborne,shoot),base=close(launch,v(x,.21+rebound*.13,z2),slam);
  const tip=close(polar(base.x,base.y+.15,base.z,(.52+shoot*.76)*charge,a),v(x+.05,y0,z2),slam*.94);
  fx.blade(true,base,tip,(.24+.11*slam)*charge*end,2);
  if(shoot>.36&&slam<.96)fx.rod('platinum',close(base,orbit,.24),base,.13*end*charge);
  if(slam>.46)for(let j=0;j<4;j++){
   const b=a+j*TAU/4,p=polar(x,.17,z2,.29,b),q=polar(x,.21+end*.68,z2,.81,b);
   fx.blade(true,p,q,.23*end,1);
  }
 }
}

function gear(fx,p,r,rotation,depth=1){
 if(r<.036)return;
 mineral(fx,p,r*.69,r*.68,r*.25*depth,rotation,2);
 const teeth=10;
 for(let i=0;i<teeth;i++){
  const a=i*TAU/teeth+rotation;
  const b=v(p.x+Math.cos(a)*r*.51,p.y+Math.sin(a)*r*.51,p.z);
  const point=v(p.x+Math.cos(a-.14)*r*1.13,p.y+Math.sin(a-.14)*r*1.13,p.z);
  fx.blade(true,b,point,r*.42,2);
  fx.rod('seam',v(b.x,b.y,b.z+depth*.16),v(point.x,point.y,point.z+depth*.12),r*.08);
 }
}

function engine(fx,p,s,clock,direction,contact,throttle){
 if(s<.025)return;
 for(const side of [-1,1])gear(fx,p.clone().add(v(0,0,side*.38*s)),.50*s,-direction*clock,1.2);
 mineral(fx,p.clone().add(v(-.15*direction,.17*s,0)),.54*s,.34*s,.42*s,0,2);
 for(const side of [-1,1]){
  const jaw=v(p.x+direction*.77*s,p.y+.18*s,p.z+side*(.41-.21*contact)*s);
  const plate=v(p.x+direction*.36*s,p.y+.14*s,p.z+side*.27*s);
  fx.rod('steel',plate,jaw,.28*s);
  fx.blade(true,jaw,v(jaw.x+direction*(.42+.21*throttle)*s,p.y-.38*s,p.z+side*(.30-.61*contact)*s),.36*s,2);
 }
 fx.fragment('steam',v(p.x-direction*.32,p.y+.43+Math.sin(clock)*.08,p.z),.24*s,.31*s,.30*s,clock*1.4);
}

function grinder(ctx){
 const {fx,c,s,entry,age,motion,end,quality}=ctx;
 const assembly=rise(age,.82,1.92),roll=heavy(age,1.95,2.46)*rise(age,1.88,3.48),closing=accel(age,3.72,4.31);
 const contact=age<2?0:(.5+.5*tremor(motion*19,0))**3;
 const rows=adjacentRows(c.lane);
 for(const [i,site] of entry.sites.entries()){
  const lift=accel(age,.2+site.delay*.32,.69+site.delay*.22)*end,split=rise(age,.81+site.delay*.17,1.62);
  const p=v(site.x,y0,site.z),h=lift*(.8+site.size*.86),top=v(site.x+.15,h,site.z);
  fx.blade(true,p,top,.65*lift*(1-assembly*.92),2);
  const engineIndex=Math.floor(i/2),lane=rows[engineIndex%rows.length],z=laneZ(lane);
  const dir=engineIndex<3?1:-1,origin=dir>0?BOARD.left+.61:BOARD.right-.61;
  for(let k=0;k<4;k++){
   const target=v(origin+dir*.57*Math.sin(k),.53+k*.045,z+.22*dir);
   const from=polar(site.x,between(.23,h*.95,k/4)+split*.44,site.z,(.12+split*.6),site.angle+k*TAU/4);
   const block=from.lerp(target,assembly);
   mineral(fx,block,.21*lift*(1-roll),.34*lift*(1-roll),.19*lift*(1-roll),site.angle+motion*split*3,2);
  }
 }
 for(let i=0;i<s.engines;i++){
  const dir=i<3?1:-1,lane=rows[i%rows.length],z=laneZ(lane)+(dir*.29);
  const begin=dir>0?BOARD.left+.61:BOARD.right-.61,finish=dir>0?BOARD.right-.93:BOARD.left+.93;
  const inertia=roll*(1-.045*contact)+Math.sin(i*2.44)*.13*Math.sin(roll*Math.PI),x=between(begin,finish,inertia)+.07*contact*dir;
  const fade=(1-rise(age,4.15,s.duration));
  engine(fx,v(x,.68+.047*contact,z),assembly*fade,motion*(5+14*roll),dir,contact,roll);
  if(roll>0&&roll<.97)for(let j=0;j<3;j++){
   const p=v(x-dir*(.4+j*.33),.125,z+Math.sin(j*3.1)*.39);
   fx.rod('seam',p,v(x,p.y+.051,z+dir*.16),.11*fade);
  }
 }
 const volley=rise(age,1.93,2.15)*(1-rise(age,3.22,3.55));
 for(let i=0;i<27&&volley>.01;i++){
  const f=(i*.618034)%1,z=laneZ(rows[i%rows.length])+Math.sin(i*4.77)*.40;
  const x=between(BOARD.left,BOARD.right,f),a=(motion*1.46+f)%1;
  const height=volley*(1.03+.78*Math.sin(i)**2)*Math.sin(Math.PI*a)**2;
  fx.blade(true,v(x,y0,z),v(x+.57*(i%2?1:-1)*height,y0+height,z+(i%3-1)*.33),.26*volley,2);
 }
 const count=Math.round(quality.needles*.49);
 for(let i=0;i<count;i++){
  const f=i*.6180339887%1,depth=laneZ(c.lane)+(i*.39494%1-.5)*3.65;
  const x=between(BOARD.left,BOARD.right,f);
  const jet=i%3===0;
  const strike=jet?rise(age,3.75+f*.31,4.22):rise(age,3.45+f*.16,3.87+f*.13);
  if(strike<.01)continue;
  const dir=i%2?1:-1,h=.75+(i%6)*.26;
  const start=jet?v(x,y0,depth):v(between(dir===1?BOARD.left:BOARD.right,x,closing*.83),h*(1-rise(age,4.31,4.8)),depth);
  const tip=jet?v(x+dir*.33,h*.95*closing,depth):start.clone().add(v(dir*(.74+2.17*closing),-.37*h,.12));
  fx.blade(true,start,tip,(.19+f*.16)*strike*end,2);
 }
}

export function bedrockCage({fx,s,age,motion,impact},mark){
 const x=mark.x,z=laneZ(mark.lane),h=mark.height??1,form=rise(age,2.36,3.49),squeeze=accel(age,s.strike,s.verdict);
 for(let i=0;i<7;i++){
  const a=i*TAU/7+mark.id*.18,p=polar(x,y0,z,(.55+h*.10)*(1-squeeze*.58),a);
  const end=polar(x,.135,z,.73,a+.42);
  fx.rod('seam',p,end,.075*(.61+impact*.39));
  const top=polar(x,y0+(h+.30)*(1+.09*tremor(motion*18,i))*form,z,(.30-.19*squeeze)*form,a+.35);
  fx.blade(true,p,top,.34*form,i%2?1:2);
  if(form>.72)mineral(fx,close(p,top,.32),.22*form,.22*form,.16*form,a,age>5.5?2:1);
 }
}

function beast(fx,i,t,grow,forge){
 if(grow<.015)return;
 const dir=i%2?1:-1,theta=t*2.8+i*1.44;
 const travel=.5+.46*Math.sin(t*1.58+i*2.1);
 const x=between(BOARD.left,BOARD.right,travel),z=between(-BOARD.depth*.77,BOARD.depth*.77,i/4)+Math.sin(theta*.83)*.46;
 const stomp=(1-Math.abs(Math.sin(theta*3.8)))**3;
 const base=v(x,.76+(.27+.27*stomp)*grow+forge*2.3,z),s=grow;
 const toward=(ox,oy,oz)=>base.clone().add(v(ox*dir*s,oy*s,oz*s));
 for(let j=0;j<4;j++){
  const back=toward(.46-j*.44,.22+Math.sin(j*1.2)*.21+forge*j*.37,Math.sin(j*4)*.13);
  mineral(fx,back,(.62-j*.056)*s,.49*s,.52*s,theta*.3+j,2);
  fx.blade(true,back,back.clone().add(v(-dir*.37*s,.67*s,.07)),.35*s,1);
 }
 const nose=toward(1.05,.07+.21*Math.sin(theta*4),0);
 mineral(fx,nose,.46*s,.32*s,.41*s,theta*.27,2);
 fx.fragment('platinum',toward(1.22,.20,-.24),.108*s,.12*s,.09*s,theta);
 fx.fragment('platinum',toward(1.22,.20,.24),.108*s,.12*s,.09*s,theta);
 for(const side of [-1,1]){
  fx.blade(true,toward(1.19,-.18,side*.27),toward(1.82,.35+stomp*.15,side*.27),.30*s,2);
  for(const joint of [-1,1]){
   const a=theta*3.8+joint*.75+side*2.4;
   const shoulder=toward(joint*.47,-.13,side*.33),elbow=toward(joint*.47+Math.sin(a)*.30,-.62,side*.63);
   const foot=toward(joint*.51+Math.cos(a)*.51,-.96+.21*Math.sin(a),side*.70);
   fx.rod('steel',shoulder,elbow,.22*s);
   fx.blade(true,elbow,foot,.43*s,1);
   if(i===4)fx.rod('seam',v(foot.x,.115,foot.z),v(foot.x+dir*1.2,.15,foot.z*.91),stomp*.18*s);
  }
 }
 const tail=Array.from({length:6},(_,j)=>toward(-.94-j*.27,.11+j*.045,
  Math.sin(j*.72+theta*(i===1?2:1))*(.12+j*.12)));
 fx.trail('steel',tail,.24*s);
 for(let j=2;j<tail.length;j++)fx.blade(true,tail[j],tail[j].clone().add(v(-dir*.28*s,.27*s,.14*s)),.27*s,1);
 if(i===2)gear(fx,toward(-.19,-.08,0),s*.53,theta*4);
 if(i===3)for(let j=0;j<4;j++)
  fx.blade(true,nose,toward(2.2+j*.22,-.51+j*.24,(j-1.5)*.40),.19*s,2);
}

function geology(ctx){
 const {fx,s,entry,age,motion,end,quality,hold,marks}=ctx;
 const riseWorld=rise(age,1,2.12),forge=rise(age,3.8,4.68);
 const pressure=heavy(age,5,5.7),closure=.34*accel(age,s.strike,s.strike+.24)+.66*accel(age,s.strike+.46,s.verdict);
 const fract=accel(age,s.verdict,7.17),drop=heavy(age,s.strike,7.38);
 const core=rise(age,3.64,4.62)*end*(1-.77*drop),seethe=Math.max(.05,core);
 const furnace=v(centre,4.57+forge*.56-drop*.67,-.41);
 if(core>.01){
  for(let i=0;i<3;i++){
   const r=(1.5+i*.40)*core,turn=motion*(.78+i*.32)*(i%2?1:-1),pieces=12;
   for(let j=0;j<pieces;j++){
    const a=j*TAU/pieces+turn;
    const p=polar(furnace.x,furnace.y+(i-1)*.40+Math.sin(a*2)*.29,furnace.z,r+drop*.63,a);
    mineral(fx,p,.40*seethe,.32*seethe,.49*seethe,a,2);
    if(j%2===0)fx.blade(true,p,polar(furnace.x,p.y-.25,furnace.z,r*.60,a+.22),.32*seethe,2);
   }
  }
  fx.fragment('ember',furnace,1.08*core,.55*core,.88*core,motion*3.24);
  fx.fragment('platinum',furnace,.56*core,.84*core,.49*core,motion*4);
  if(forge>.65)for(let i=0;i<24;i++){
   const point=polar(furnace.x,furnace.y+(.28+drop)*end,furnace.z,.33,i*TAU/24);
   const side=polar(furnace.x,furnace.y+.62+rise(age,4.2,5)*.91,furnace.z,(.95+(i%6)*.37)*(1+drop),i*TAU/24+drop*.35);
   fx.rod(drop>.2?'seam':'platinum',point,side,.09*end*(1-fract*.49));
  }
 }
 for(const [i,site] of entry.sites.entries()){
  const {x,z,size,angle,delay}=site,grow=rise(age,1+delay*.31,1.83+delay*.41)*end;
  const lift=grow*(1.65+size*.68)*(1-forge*.7);
  const base=v(x,y0,z),top=polar(x,y0+lift,z,.31*grow,angle);
  fx.blade(true,base,top,.63*grow*(1-fract*.84),2);
  if(i%2===0){
   const island=v(x,(1.32+delay*2.52)*grow-drop*(.75+size*.72),z*.93);
   const stone=close(island,furnace,forge*.72*(1-drop)).add(v(drop*.81*Math.cos(angle),0,drop*.69*Math.sin(angle)));
   if(stone.y>.05){
    mineral(fx,stone,.73*grow,.39*grow,.50*grow,angle+drop*3,2);
    fx.blade(true,stone,v(stone.x+.15,y0+(stone.y-y0)*.49,stone.z-.24),.76*grow*(1-fract*.72),1);
    if(i%4===0){
     const a=stone.clone().add(v(.40,-.2,.31)),b=v(a.x-.37*drop,Math.max(y0,a.y-1.2-fract),a.z+.27);
     fx.rod('seam',a,b,.24*grow);fx.rod('ember',a,b,.10*grow);
    }
   }
  }else if(i%4===1){
   gear(fx,v(x,.93+delay*1.45,z*.81),.52*grow,motion*(2.15+delay*2)+angle);
  }else{
   mineral(fx,v(x,2.1+delay*.85-drop*1.44,z*.91),.3*grow,.72*grow,.32*grow,motion*1.5,2);
  }
  if(i%2===1&&riseWorld>.08){
   const meet=v(between(x,centre,.23),between(2.91,1.35,pressure),z*.74),breakAt=rise(age,s.strike+.38,s.verdict);
   const links=Array.from({length:10},(_,j)=>{
    const t=j/9;
    return close(base,meet,t).add(v(Math.sin(t*4.3+angle)*t*breakAt*.88,-Math.sin(t*Math.PI)*(.23+.41*drop),Math.cos(j)*.07));
   });
   for(let j=1;j<links.length;j++){
    if(breakAt>.36&&j===5)continue;
    fx.rod(j%2?'steel':'gold',links[j-1],links[j],.175*grow*(1-fract*.66));
   }
  }
 }
 const herd=rise(age,2.24,2.62)*(1-rise(age,3.69,4.64));
 for(let i=0;i<s.beasts;i++)beast(fx,i,motion,herd,forge);
 const make=rise(age,3.94,4.91)*end,high=between(4.62,2.34,pressure*.53+closure*.47);
 const low=between(-.36,.33,pressure*.58+closure*.42);
 if(make>.01){
  const rows=RULES.lanes,columns=RIG_COLUMNS;
  for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
   const f=(i+.42)/(columns-.16),x=between(BOARD.left,BOARD.right,f),z=laneZ(j)+.15*Math.sin(i*5.2+j*3.8);
   const fault=Math.sin(i*7+j*2.53);
   const top=v(x+fract*fault*.55,high+fault*(.12+fract*2.11),z+fract*.38*fault);
   const bottom=v(x+.28+fract*fault*.39,y0+low*.45+fract*fault*.55,z+.26+fract*.39);
   const depth=.41*(.66+make*.34),layer=(.49+.29*make)*(1-fract*.57);
   mineral(fx,top,.68*make,layer,depth,fault*.39+fract*fault,2);
   if(pressure>.05)mineral(fx,bottom,.67*make,.22*(1-fract*.49),depth,fault*.44,1);
  }
 }
 for(let i=0;i<quality.needles;i++){
  const f=i*.6180339887%1,g=i*.732050808%1,dir=i%2?1:-1;
  const fault=Math.sin(i*5.4),mark=marks[i%marks.length];
  const guided=i%5===0&&mark;
  const x=guided?mark.x+(f-.5)*.44:between(BOARD.left,BOARD.right,f),z=guided?laneZ(mark.lane)+(g-.5)*.65:between(-BOARD.depth,BOARD.depth,g);
  const p=v(x+fract*fault*.67,dir===1?high+.17*Math.sin(i*5):low,z+dir*.15+fract*Math.cos(i)*.47);
  const extension=(.64+.29*g+pressure*.52+closure*.99)*make*(1-fract*.61);
  const tip=v(p.x+(f-.54)*.82+fract*.22,p.y-dir*extension,p.z+(g-.54)*.58);
  if(p.y>-.54)fx.blade(true,p,tip,(.24+g*.25)*make*(1-fract*.51),hold||pressure>.45?2:1);
  if(closure>.34&&i%5===0){
   const b=v(x+fault*fract*1.1,.58+fract*(.83+g*1.4),z+fract*.90);
   fx.rod(i%10?'seam':'platinum',close(p,tip,.85),b,.084*end*(1-fract*.77));
  }
 }
 const shock=pulse(age,6.67,6.90,7.62);
 if(shock>.005)for(let i=0;i<RULES.lanes;i++){
  const z=laneZ(i),points=Array.from({length:12},(_,j)=>{
   const t=j/11,x=between(BOARD.left,BOARD.right,t);
   return v(x,.13+.16*shock*Math.sin(j*2.7+i),z+(j%2?.32:-.22)*shock);
  });
  fx.trail('seam',points,.14*shock);
 }
 for(let i=0;i<quality.rain;i++){
  const g=i*.6180339887%1,f=i*.73205%1,t=hold?.34:(motion*(.26+g*.61)+f)%1;
  const x=between(BOARD.left,BOARD.right,f),z=between(-BOARD.depth,BOARD.depth,g),w=(.062+g*.12)*riseWorld*end;
  const p=v(x+tremor(motion*3,i)*.31+fract*Math.cos(i)*1.81,
   .19+3.72*(forge>0&&age<6?between(t,1,forge*.48):1-t),z+fract*Math.sin(i)*1.27);
  fx.fragment(i%4===0?'ember':i%3===0?'silvery':'soilRock',p,w,w*(.80+g+fract*.8),w*.71,motion*3+i,fract*5);
 }
}

export function drawBedrock(ctx){
 body(ctx);
 switch(ctx.c.star){
 case 1:blackThrust(ctx);break;
 case 2:vein(ctx);break;
 case 3:counter(ctx);break;
 case 4:grinder(ctx);break;
 case 5:geology(ctx);break;
 }
}

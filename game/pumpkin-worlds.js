import {RULES,laneZ} from './config.js';
import {TAU,GROUND,bounds,center,xyz,lerp,clip,grow,pulse,polar} from './pumpkin-layout.js';

const back=-4.55;
const sine=(t,n=1)=>Math.sin(t*n);
const laneList=lane=>[lane-1,lane,lane+1].filter(row=>row>=0&&row<RULES.lanes);

function wheel(fx,p,r,t,blade=false){
 if(r<.013)return;
 fx.stamp('tire',p,r,r,r*.83,0,.11,t);
 fx.stamp('rim',p,r*.76,r*.76,r*.58,0,.11,-t*.63);
 for(let j=0;j<7;j++){
  const a=j*TAU/7+t;
  const edge=xyz(p.x+Math.cos(a)*r,p.y+Math.sin(a)*r,p.z+.026);
  fx.rod('gold',p,edge,.078*r);
  if(blade)fx.rod('fire',edge,xyz(edge.x+Math.cos(a-.44)*r*.4,edge.y+Math.sin(a-.44)*r*.4,p.z+.035),r*.14);
 }
 fx.stamp('seed',p,.18*r,.18*r,.18*r);
}

function carriage(fx,p,r,t,dir,fire=0,dark=false){
 if(r<.014)return;
 const step=r*.65,x=p.x,y=p.y,z=p.z;
 const wagon=xyz(x,y+r*.26,z);
 fx.rod('gold',xyz(x-dir*.96*r,y-r*.15,z),xyz(x+dir*.91*r,y-r*.15,z),r*.19);
 for(const side of [-1,1]){
  const foot=xyz(x+step*side,y-r*.17,z+.48*r);
  wheel(fx,foot,r*.36,t*dir,fire>0);
  const chain=Array.from({length:6},(_,i)=>xyz(foot.x+dir*r*i*.15,
   y+r*(.15+.37*Math.sin(i/5*Math.PI)),z+r*.64));
  fx.chain('vine',chain,.12*r);
  if(!dark)fx.candle(xyz(x+side*r*.72,y+r*.81,z+.27*r),r*.34,fire>.6?'starlight':'spirit',-dir*.69);
 }
 fx.lantern(wagon,r*.77,{style:dark?'dark':fire>.6?'white':'jade',jaw:.41,roll:t*.09,pump:.7});
 const rider=xyz(x-dir*r*.15,y+r*.89,z-.13*r);
 fx.stamp('ghost',rider,r*.35,r*.86,r*.38,0,dir*.21,dir*.32);
 if(!dark)fx.stamp('jadeEyes',xyz(rider.x+dir*.10*r,rider.y+.41*r,rider.z+.35*r),.19*r,.12*r,.1*r,-.22);
 if(fire>.02){
  for(let j=0;j<5;j++){
   const tail=xyz(x-dir*r*(.57+j*.24),y-r*.53+j*.07,z+.25*r*sine(t+j));
   fx.flame(tail,r*(.28+j*.11)*fire,j%2?'spell':'fire',-dir*1.4);
  }
 }
}

function guardian(fx,p,r,t,attack,holy=false){
 if(r<.015)return;
 fx.stamp('ghost',xyz(p.x,p.y-r*.40,p.z),r*.44,r*.94,r*.40,0,0,sine(t)*.15);
 fx.lantern(p,r*.63,{style:holy?'white':'jade',jaw:attack,roll:t*.15,ghost:true});
 for(const side of [-1,1]){
  const joints=Array.from({length:7},(_,i)=>{
   const f=i/6;
   return xyz(p.x+side*r*f*(.46+attack*.99),p.y-r*.31+.64*r*f*sine(t+i*.61),p.z+r*f*.71);
  });
  fx.chain('vine',joints,r*.11);
  fx.flame(joints[6],r*(.34+attack*.6),'spirit',side*.48);
 }
}

function fans(fx,source,destination,count,deform,size,holy=false){
 if(size<.006)return;
 for(let j=0;j<count;j++){
  const f=j/count,a=j*2.399,begin=source.clone().lerp(destination,f*.76);
  begin.x+=Math.cos(a)*deform*f;begin.z+=Math.sin(a)*deform*f;
  begin.y+=.31*Math.sin(a+f);
  const tip=begin.clone().lerp(destination,.16+(1-f)*.11)
   .add(xyz(Math.cos(a+f)*deform*.29,Math.sin(a)*deform*.19,Math.sin(a+f)*deform*.31));
  fx.rod(holy&&j%2?'starlight':j%3===0?'spell':'spirit',begin,tip,size*(.59+f*.58));
 }
}

function ringPlanes(fx,c,s,age,fade){
 const x=c.x,z=laneZ(c.lane);
 for(const [i,at] of s.stages[0].hits.entries()){
  const t=clip((age-at+.12)/.42);
  if(t<=0||t>=1)continue;
  const radius=(.32+t*2.06)*fade,weight=1-t;
  fx.stamp('magicRing',xyz(x,.15+i*.095,z),radius,radius*.45,.075*weight,-Math.PI/2,0,t*1.4);
  for(let h=0;h<7;h++){
   const a=h*TAU/7+t*.75;
   const p=polar(x,.18+.37*sine(Math.PI*t),z,radius,a);
   fx.stamp('plate',p,.32*weight,.27*weight,.15*weight,.2,a,t*2.9);
   fx.rod('fire',polar(x,p.y,z,radius-.27,a-.12),p,.077*weight);
  }
 }
}

function flyPlates({fx,c,s,age,fade}){
 const z=laneZ(c.lane),origin=xyz(c.x,.74,z);
 for(let i=0;i<s.plates;i++){
  const a=age*8+i*TAU/s.plates,k=grow(age,.32+i*.037,.82+i*.045),q=grow(age,.74+i*.06,1.32+i*.06);
  const guard=c.guards[i%c.guards.length],mark=c.targets[i%c.targets.length];
  const landing=guard?xyz(guard.x,.62,laneZ(guard.lane)):origin;
  const target=mark?xyz(mark.x,.63,laneZ(mark.lane)):landing;
  const p=polar(c.x,.78+.23*Math.sin(a),z,.68+.16*Math.cos(a),a).lerp(landing,k).lerp(target,q);
  p.y+=Math.sin(k*Math.PI)*.8+Math.sin(q*Math.PI)*1.07;
  const size=.51*grow(age,.04,.26)*fade;
  fx.stamp('plate',p,size,size*.86,size*.73,age*7+i*.3,a,age*10);
  if(k>.29)fx.stamp('echoPlate',p.clone().lerp(origin,.19),size*.72,size*.66,size*.64,a,a+.58,age*9);
  for(let j=0;j<5;j++){
   const tail=polar(p.x,p.y-.09*j,p.z,j*.085,a+j*.44);
   fx.rod('fire',tail,p.clone().lerp(tail,.58),.092*fade*(1-j/6));
  }
 }
}

function lanternNetwork({fx,c,s,entry,age,time,fade,flash}){
 const tags=c.guards;
 for(const [i,site] of entry.sites.entries()){
  const height=grow(age,.12+site.seed*.19,.88+site.seed*.26)*fade;
  const host=tags[i%tags.length],z=laneZ(host.lane),a=time*1.65+site.a;
  const x=lerp(site.x,host.x,.66),band=lerp(site.z,z,.62);
  const p=polar(x,.14+height*(.98+(i%4)*.26),band,.26+.21*height,a);
  fx.lantern(p,.32*height*site.size,{style:'jade',jaw:flash,roll:a,pump:.51+flash*.49,ghost:i%3===0});
  const next=tags[(i+1)%tags.length];
  fx.rod('gold',p,xyz(next.x+.08,.23,laneZ(next.lane)),.042*height);
  fx.rod('spirit',p,xyz(host.x,p.y+.28+flash*.28,z),.043*height*(.45+.55*flash));
  if(flash>.04){
   const target=c.targets[i%c.targets.length];
   const end=target?xyz(target.x,.58,laneZ(target.lane)):xyz(p.x+Math.cos(a)*2,GROUND,p.z+Math.sin(a)*2);
   fans(fx,p,end,8,flash*.75,.095*flash*height);
  }
 }
}

function drift(ctx,wide=false){
 const {fx,age,time,fade,quality,hold,c}=ctx,ignition=grow(age,0,.78)*fade;
 const storm=wide?pulse(age,5.95,6.65,7.7):pulse(age,1.1,3.72,4.75);
 const count=quality.drift;
 for(let i=0;i<count;i++){
  const f=i*.6180339887%1,g=i*.7320508%1,s=(time*(.31+f*.39)+g)%1;
  const a=i*2.399+time*(.42+storm*1.8);
  const r=(wide?2.4:1.05)+(wide?3.9:3.05)*g;
  const z=wide?0:laneZ(c.lane);
  const p=polar(wide?center:c.x,.17+s*(wide?5.54:3.4),z,r,a);
  const k=(.045+f*.105)*ignition,w=k*(.47+.53*sine(Math.PI*s));
  if(hold&&i%4===0)continue;
  if(i%4===0)fx.flame(p,w*2.7,i%8?'fire':'spirit',sine(a));
  else fx.stamp(i%5===0?'leaf':i%3===0?'ash':'seed',p,w,w*.77,w*.49,time*2.9,a,time*4);
 }
}

function city({fx,c,s,age,time,entry,fade,flash,quality}){
 const avenues=laneList(c.lane),assemble=grow(age,3.5,3.93),finish=grow(age,3.95,4.20);
 for(const [i,site] of entry.sites.entries()){
  const lift=grow(age,.09+site.seed*.19,.67+site.seed*.26)*fade;
  const y=lift*(.62+site.size*.63+(i%2)*.18);
  fx.lantern(xyz(site.x,y,site.z),.56*lift*site.size,{style:i%3?'gold':'jade',jaw:.38+flash*.42,roll:time*.7});
  if(i%2===0)fx.candle(xyz(site.x+.27,y+.69,site.z+.13),.45*lift,finish>.25?'starlight':'spirit',finish*.9);
  if(age>=.52){
   const a=site.a+time*3.7;
   const body=polar(site.x,y+.85+Math.sin(a)*.15,site.z,.57,a);
   fx.stamp('shadowBat',body,.26*lift,.20*lift*(.7+.3*sine(time+i,26)),.05*lift,-.29,a*.25,a*.22);
  }
 }
 for(let i=0;i<s.coaches;i++){
  const row=avenues[i%avenues.length],dir=i%2?1:-1,t=grow(age,.77+i*.046,2.18+i*.046);
  const x=lerp(dir>0?bounds.left:bounds.right,dir>0?bounds.right:bounds.left,t),z=laneZ(row)+sine(t*Math.PI+i*.3)*.53;
  const lift=grow(age,.77,.99)*(1-grow(age,2.06,2.29))*fade,blade=grow(age,1.65,1.88)*(1-grow(age,2.26,2.72))*fade;
  carriage(fx,xyz(x,.57+.18*sine(t*Math.PI),z),lift*(.62+(i%3)*.06),time*13,dir,.63*lift);
  wheel(fx,xyz(x+(t-.4)*dir,.48,z+.41*blade),blade*.49,time*30,true);
  if(assemble>.16){
   const rest=(1-grow(age,4.03,4.63))*fade;
   const ghost=xyz(lerp(x,center,assemble*.77),.67+assemble*.55,z+(i%2?.14:-.14));
   carriage(fx,ghost,rest*assemble*.31,time*10,dir,.70);
  }
 }
 for(let i=0;i<s.guards;i++){
  const a=i*TAU/s.guards+time*.55;
  const lift=grow(age,1.81+i*.055,2.22+i*.055)*(1-assemble*.91)*fade;
  const start=polar(c.x,1.07+(i%3)*.4,laneZ(c.lane),1.55+sine(time+i)*.29,a);
  const p=start.clone().lerp(xyz(center,2.58,laneZ(c.lane)-1.01),assemble);
  guardian(fx,p,lift*.71,time+i,flash);
  if(lift>.3&&flash>.12){
   const victim=c.targets[i%c.targets.length];
   fans(fx,p,xyz(victim.x,.48,laneZ(victim.lane)),12,.58,.11*flash*lift);
  }
 }
 const lord=xyz(center,2.62+assemble*.26,laneZ(c.lane)-.86);
 fx.lantern(lord,1.65*assemble*fade,{style:finish>.45?'white':'gold',jaw:.12+finish*.85,unfold:finish*.21});
 if(finish>.02)for(let i=0;i<Math.floor(quality.drift*.31);i++){
  const f=(i*.618034)%1,x=lerp(bounds.left,bounds.right,f);
  const target=xyz(x,.22+(i%6)*.10,laneZ(avenues[i%avenues.length])+Math.cos(i)*.49);
  fans(fx,lord.clone().add(xyz(0,-.33,.45)),target,4,.39,.1*finish*fade,i%3===0);
 }
}

export function drawHarvest(ctx){
 const {fx,c,s,age,fade,flash}=ctx;
 if(c.star<=3){
  const heat=grow(age,0,.28)*fade;
  fx.flame(xyz(c.x,.16,laneZ(c.lane)),(.49+.31*flash)*heat,c.star===3?'spirit':'fire',.16);
 }
 if(c.star===1)ringPlanes(fx,c,s,age,fade);
 if(c.star===2)flyPlates(ctx);
 if(c.star===3)lanternNetwork(ctx);
 if(c.star===4){city(ctx);drift(ctx);}
}

function tower(fx,p,r,light,clock,dim){
 if(r<.024)return;
 const cap=xyz(p.x,p.y+r*1.33,p.z);
 fx.stamp('pillar',p,r*.97,r*2.12,r*.84);
 fx.stamp('trim',xyz(p.x,p.y+r*.87,p.z),r*1.13,r*.125,r*.95);
 fx.stamp('roof',cap,r*.70,r*1.02,r*.61,0,Math.PI/6,0);
 if(!dim)fx.flame(xyz(cap.x,cap.y+r*.53,cap.z),r*(.22+light*.33),light>.7?'starlight':'spirit',.12);
 if(!dim)for(let j=0;j<3;j++){
  const y=p.y-r*.55+j*r*.47,on=(.56+Math.sin(clock-j*.62)*.36)*light;
  fx.stamp(j===1?'soulWindow':'window',xyz(p.x+(j===1?r*.15:-r*.18),y,p.z+r*.439),r*.15,on*r*.40,.027);
 }
}

function castle({fx,entry,c,s,age,time,hold,fade,flash}){
 const swell=grow(age,.8,2.16)*fade,gate=grow(age,2.18,2.82),lit=.46+flash*.53;
 const litStyle=age>=s.release?'white':hold?'dark':'gold';
 const front=back+.58,moonSize=1.43*grow(age,0,.81)*fade;
 const moon=xyz(center+5.08,3.04,back+1.18);
 fx.stamp('halo',moon,moonSize*1.19,moonSize*1.16,.016,-.44);
 fx.stamp('moon',moon,moonSize,moonSize,.013,-.44);
 if(age>=s.release)fx.lantern(moon.clone().add(xyz(0,.11,.08)),moonSize*.7,{style:'dark',jaw:.62,flat:true});
 for(let i=0;i<11;i++){
  const f=i/10,xx=lerp(bounds.left-.7,bounds.right+.7,f),h=swell*(1.3+(i%3)*.54+(1-Math.abs(f-.5)*2)*.63);
  tower(fx,xyz(xx,h*.79,back+(i%2)*.33),h*.73,lit,time*5+i*1.09,hold);
  if(i%2===0)
   fx.lantern(xyz(xx,.55+h*.96,front+.20),.59*h,{style:litStyle,jaw:flash*.83,roll:time*.06});
 }
 const gateCenter=xyz(center,.97*swell,front+.49);
 for(const side of [-1,1]){
  const x=gateCenter.x+side*(.57+.91*gate)*swell;
  fx.stamp('pillar',xyz(x,gateCenter.y,gateCenter.z),.94*swell,1.58*swell,.24*swell,0,gate*side*1.09,0);
  fx.stamp('trim',xyz(x,gateCenter.y,.14+gateCenter.z),.081*swell,1.47*swell,.11*swell,0,gate*side,0);
  fx.lantern(xyz(x,gateCenter.y+.37*swell,gateCenter.z+.22),.35*swell,{style:litStyle,flat:true});
 }
 for(let i=0;i<9;i++){
  const a=(i/8)*Math.PI;
  const p=xyz(gateCenter.x+Math.cos(a)*1.61,gateCenter.y+Math.sin(a)*1.28,gateCenter.z-.16);
  fx.stamp('redBody',p,.44*swell,.56*swell,.42*swell,0,a,time*.08);
  if(!hold)fx.flame(p,.34*swell,'spirit',Math.cos(a));
 }
 const carousel=xyz(center-3.14,1.28,back+.90),carou=swell*.51*(1+flash*.20);
 fx.stamp('roof',carousel.clone().add(xyz(0,1.03,0)),1.48*carou,.82*carou,1.14*carou,0,time*1.45,0);
 for(let i=0;i<8;i++){
  const a=i*TAU/8+time*2.2,p=polar(carousel.x,.42+.21*Math.sin(a*2),carousel.z,1.18*carou,a);
  const pole=xyz(p.x,2.06*carou,p.z);
  fx.rod('gold',p,pole,.08*carou);
  fx.lantern(p,.34*carou,{style:litStyle,jaw:.21});
 }
 for(let i=0;i<10;i++){
  const site=entry.sites[i*3];
  const towerBase=xyz(site.x,.12,site.z),branch=xyz(site.x+.28*Math.sin(i),site.y*swell*.95,site.z+.19);
  const fork=Array.from({length:7},(_,j)=>towerBase.clone().lerp(branch,j/6).add(xyz(sine(j+i)*.34*swell,0,sine(j*1.2+i)*.28*swell)));
  fx.chain('vine',fork,.22*swell);
  for(let j=2;j<fork.length;j+=2){
   const p=fork[j],twist=i+j*.75;
   fx.rod('vine',p,p.clone().add(xyz(.44*Math.cos(twist),.64,.44*Math.sin(twist))),.17*swell);
  }
  if(i%2===0){
   fx.lantern(branch.clone().add(xyz(0,.67*swell,0)),.41*swell,{style:litStyle,ghost:true,jaw:.44});
   if(!hold)fx.candle(branch,.41*swell,'spirit',.24);
  }
 }
}

function parade(ctx){
 const {fx,c,s,entry,age,time,hold,fade,flash,quality}=ctx;
 const launch=grow(age,2.20,2.64),park=grow(age,4.94,5.66),dive=grow(age,6,6.93),flick=grow(age,5.98,6.18);
 for(let i=0;i<s.coaches;i++){
  const dir=i%2?1:-1,t=clip((time-2.19-i*.022)/1.58),row=i%RULES.lanes;
  const target=c.targets[i%c.targets.length],zt=target?laneZ(target.lane):laneZ(row);
  const x=lerp(center,lerp(dir>0?bounds.left:bounds.right,dir>0?bounds.right:bounds.left,t),launch);
  const sweep=xyz(x,.53+Math.sin(Math.PI*t)*.46+((i%4)*.20)*launch,lerp(back,laneZ(row),launch)+.47*Math.sin(t*TAU+i));
  const rest=xyz(lerp(bounds.left,bounds.right,(i+.55)/s.coaches),1.81+(i%5)*.42,zt*.77);
  const impact=xyz(target?.x??x,.56,zt-.26);
  const p=sweep.clone().lerp(rest,park).lerp(impact,dive*.91);
  const size=(.54+(i%4)*.065)*(1-grow(age,7.13,7.66))*fade*launch;
  carriage(fx,p,size,time*(12+dive*19),dir,hold?0:flick*.88,hold);
  if(dive>.01){
   fx.rod('spell',p.clone().lerp(rest,.43),p,.21*size);
   fx.rod('fire',p,p.clone().lerp(impact,.40),.17*size);
  }
 }
 const onto=grow(age,4.96,5.69),out=grow(age,7.05,7.83);
 for(const [i,site] of entry.sites.entries()){
  const show=grow(age,1.06+site.seed*.42,2.07+site.seed*.47)*fade;
  const target=c.targets[i%c.targets.length],a=time*(1.64+site.seed)+site.a;
  const zt=target?laneZ(target.lane):site.z,xt=target?.x??site.x;
  const travel=grow(age,2.22,3.27);
  const p=polar(lerp(site.x,xt,travel*.48),site.y*show+.31*Math.sin(a),lerp(site.z,zt,travel*.68),.39+travel*.76,a)
   .lerp(xyz(xt,1.67+(i%3)*.32,zt-.47-(i%2)*.35),onto);
  p.y+=Math.sin(Math.PI*dive)*.68+out*.47;
  const size=(1-out*.46)*.37*site.size*show;
  fx.lantern(p,size,{style:hold?'dark':flash>.14?'white':i%3?'gold':'jade',jaw:hold?.04:.29+dive*.7,
   roll:a*.16,ghost:i%5===0});
  if(age>2.26&&!hold&&i%2===0){
   if(age<3.88)guardian(fx,p.clone().add(xyz(.32,-.18,0)),size*.68,time+i,flash);
   if(age>6&&age<7.16)fans(fx,p,xyz(xt,.45,zt),Math.max(3,Math.round(quality.detail*7)),.42,.12*size,true);
  }
 }
}

function vaporLights(ctx){
 const {fx,age,time,hold,fade,quality}=ctx;
 const gather=grow(age,1.05,2.43)*fade,attack=grow(age,5.98,6.15),fadeOut=1-grow(age,7.22,7.8);
 const count=Math.floor(quality.bats*(.31+.69*attack));
 for(let i=0;i<count;i++){
  const f=i*.6180339887%1,g=i*.483715%1,a=(time*(.42+f*.31)+i*.27)*TAU;
  const batShape=Math.abs(f-.5),wave=Math.sin(Math.PI*f);
  const wing=xyz(center+(f-.5)*10.2,3.1+1.39*Math.sin(f*TAU)**2-g*.72,back+1.19+g*.53);
  const face=xyz(center+Math.sin(i*2.4)*(2.6+batShape*1.9),3.2+Math.sin(i*2.4+Math.PI/2)*1.35,back+1.74+(g-.5)*.59);
  const spiral=polar(center,1.05+4.28*((time*.72+g)%1),0,2.3+2.9*f,a);
  const trace=wing.lerp(face,pulse(age,2.98,3.56,4.16)).lerp(spiral,attack*.91);
  const size=(.089+wave*.14+f*.055)*gather*fadeOut;
  fx.stamp(attack>.1?(i%4?'spectralBat':'starBat'):'shadowBat',trace,size,size*(.47+.54*Math.abs(sine(time*17+i))),size*.44,-.34,a*.26,a*.15);
 }
 if(!hold)for(let i=0;i<11;i++){
  const x=lerp(bounds.left-1.4,bounds.right+1.4,(i+.5)/11),lift=.43*sine(time*.51+i),h=.2+(i%4)*.20;
  fx.stamp('mist',xyz(x,5.0+lift,back-.48+i%3*.20),gather*(.75+i%5*.4),gather*h,gather*.49,.07,i*2.1,0);
 }
}

function shellDome({fx,c,s,age,time,hold,fade,charge},king){
 const build=grow(age,3.74,4.73),breakup=grow(age,5.01,5.67),pulseOut=pulse(age,5.99,6.27,7.22);
 const dome=build*(1-breakup),sources=c.guards;
 const count=36;
 if(dome>.015){
  const span=(bounds.right-bounds.left)*.49,loft=3.11*dome;
  fx.stamp('echo',xyz(center,1.15,0),span*dome,loft,bounds.depth*dome,0,Math.PI,Math.PI);
  for(let i=0;i<12;i++){
   const a=i*TAU/12+time*.09,points=Array.from({length:12},(_,j)=>{
    const t=j/11,bulge=Math.cos(t*Math.PI/2),y=GROUND+loft*Math.sin(t*Math.PI/2);
    return xyz(center+Math.cos(a)*span*bulge,y,Math.sin(a)*bounds.depth*bulge);
   });
   fx.chain('gold',points,.106*dome);
   if(i%2===0)for(let j=1;j<points.length;j+=2)
    fx.flame(points[j],(.18+.12*charge)*dome,'spirit',sine(time+i+j));
  }
 }
 for(let i=0;i<count;i++){
  const a=i*TAU/count+time*(1.21+breakup*1.19),r=(.41+(i%5)*.22)+3.23*build;
  const aGuard=sources[i%sources.length],from=aGuard?xyz(aGuard.x,.57,laneZ(aGuard.lane)):king;
  const depart=polar(center,1.02+2.91*build+sine(a*3)*.45,0,r,a);
  const crown=polar(king.x,king.y+.95,king.z,1.57,a);
  const shard=from.clone().lerp(depart,build).lerp(crown,breakup*.94).lerp(depart,pulseOut*.89);
  const lev=build*fade*(1-.24*pulseOut);
  fx.stamp('echoPlate',shard,.37*lev,.43*lev,.31*lev,a,a*2.5,i*.41);
  if(!hold&&build>.13){
   const current=from.clone().lerp(king,(time*.58+i*.279)%1);
   fx.rod(pulseOut>.1?'starlight':'fire',current,current.clone().lerp(king,.12+.12*charge),lev*(.045+.084*charge));
   if(pulseOut>.1)fx.rod('spell',shard,polar(king.x,shard.y,king.z,2.7,a+.26),.14*pulseOut*fade);
  }
 }
}

function soulJudgment({fx,b,c,s,age,time,hold,fade,flash},king,kingRadius){
 const conjure=grow(age,4.92,5.66),fire=grow(age,6,6.41),bite=grow(age,6.65,s.verdict);
 const unravel=grow(age,s.verdict,7.34),source=king.clone().add(xyz(0,-.22*kingRadius,.69*kingRadius));
 for(const [i,t] of c.targets.entries()){
  const z=laneZ(t.lane),ground=xyz(t.x,GROUND+.03,z),a=i*2.399+.43;
  const halo=xyz(t.x,GROUND+.037,z);
  const active=grow(age,0,.63)*(1-grow(age,s.verdict,7.28));
  const glow=hold?.07:(.65+flash*.35)*active;
  for(let j=0;j<5;j++){
   const p=polar(halo.x,halo.y,halo.z,.37+.12*Math.sin(j*2.399+i),a+j*TAU/5);
   const tip=polar(p.x,p.y+.13+fire*.23,p.z,(.11+unravel*.41),a+j*.83);
   fx.rod(j%2?'spell':'spirit',p,tip,.057*glow);
  }
  if(age<5.0)continue;
  const actor=fx.world.actors.entries.get(t.id);
  const h=actor?.height??1,face=xyz(t.x,.55+h*.54,z-.40);
  const scale=(.48+h*.28)*conjure*(1-unravel)*fade;
  fx.stamp('ghost',face,.86*scale,scale,.54*scale,0,a*.056,0);
  fx.lantern(face,scale,{style:hold?'dark':fire>.26?'white':'jade',jaw:(.20+fire*.75)*(1-bite),flat:true,pump:1-bite});
  if(fire>.1&&age<7.23){
   const lantern=xyz(t.x,.79+h*.57,z-.29),val=fire*(1-unravel);
   const stream=source.clone().lerp(lantern,((time*1.49+i*.214)%1)*.9);
   fx.rod('spell',stream,stream.clone().lerp(lantern,.31),.092*val);
   fans(fx,lantern,ground,5,.42,.13*val,true);
  }
  if(unravel>.02&&unravel<.99)for(let k=0;k<5;k++){
   const d=k*TAU/5+a,v=polar(t.x,.44+.99*(1-unravel),z,.57+.63*unravel,d);
   fx.rod('starlight',v,ground,.074*(1-unravel));
  }
  if(age>=s.verdict){
   const ally=c.guards[i%c.guards.length],u=b.units.find(unit=>unit.id===ally?.id&&unit.hp>0);
   if(!u)continue;
   const end=xyz(u.x,.51,laneZ(u.lane)),begin=ground.clone().add(xyz(0,.12,0));
   for(let k=0;k<4;k++){
    const t=clip((age-s.verdict)*1.63+k*.087),point=begin.clone().lerp(end,t);
    point.y+=.46*Math.sin(t*Math.PI);
    fx.rod('spirit',point,point.clone().lerp(end,.082),.083*(1-t)*fade);
   }
  }
 }
}

export function drawHalloween(ctx){
 const {fx,c,s,age,time,fade,hold,flash}=ctx;
 castle(ctx);
 parade(ctx);
 vaporLights(ctx);
 drift(ctx,true);
 const coronate=grow(age,3.75,5.06),returning=grow(age,7.22,s.duration);
 const king=xyz(center,2.53,back+1.58).lerp(xyz(c.x,.42,laneZ(c.lane)),returning);
 const flare=grow(age,6,6.52),shut=grow(age,6.64,s.verdict);
 const size=s.kingScale*.169*coronate*fade;
 shellDome(ctx,king);
 if(size>.05){
  fx.lantern(king,size,{style:hold?'dark':age>=s.release?'white':'gold',
   jaw:hold?.035:(.25+.70*flare)*(1-shut),unfold:flare*(1-shut),pump:.80+flash*.20,roll:.04*Math.sin(time*2.21)});
  for(let j=0;j<11;j++){
   const a=j*TAU/11+.14,band=polar(king.x,king.y+size*.71,king.z,size*.51,a);
   const tip=polar(king.x,king.y+size*(.79+(j%2)*.13),king.z,size*.61,a+.08);
   fx.rod(hold?'gold':age>=6?'starlight':'gold',band,tip,size*.10);
   if(!hold)fx.stamp('seed',tip,size*.088,size*.146,size*.053,0,a,.1);
  }
  if(hold)for(const side of [-1,1]){
   const eye=xyz(king.x+side*.34*size,king.y+.28*size,king.z+.77*size+.027);
   fx.stamp('whiteEyes',eye,size*.165,size*.114,size*.10,-.25,0,side*.21);
  }
  if(flare>.08&&shut<.99)for(let j=0;j<11;j++){
   const a=j*2.399,heat=(.48+.41*Math.sin(a+time*9)**2)*flare*(1-shut);
   const p=polar(king.x,king.y-size*.30,king.z+size*.53,size*.31,a);
   fx.flame(p,size*.89*heat,j%3?'starlight':'spell',Math.cos(a)*.74);
  }
 }
 soulJudgment(ctx,king,size);
}

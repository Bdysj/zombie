import {RULES,laneZ} from './config.js';
import {BOARD,TAU,adjacentRows,between,clamp,close,polar,pulse,rise,v} from './spike-vfx-geometry.js';

const y0=.095;
const wave=(t,a)=>Math.sin(t+a);
const window=(age,hits)=>hits.reduce((n,t)=>Math.max(n,pulse(age,t-.11,t+.013,t+.20)),0);

function crooked(fx,points,width,barbs=1){
 fx.trail('vine',points,width);
 for(let i=2;i<points.length;i+=barbs){
  const p=points[i],prev=points[i-1],a=i*2.39;
  const tip=close(p,prev,.36).add(v(Math.cos(a)*width*1.24,width*.84,Math.sin(a)*width*1.24));
  fx.rod('hook',p,tip,width*.63);
  if(i%2===0)fx.rod('sap',close(prev,p,.18),tip,width*.16);
 }
}

function bud(fx,site,h,open,seed,clock){
 if(h<.055)return;
 const {x,z,angle,size}=site;
 const heart=v(x,h,z),mouth=v(x,h+.26*size,z);
 fx.rod('vine',v(x,y0,z),heart,.24*size);
 fx.fragment('rind',mouth,.27*size,(.19+.43*open)*size,.26*size,angle);
 fx.fragment('sap',v(x,h+.24*size,z),.115*size,.26*size,.12*size,clock*4);
 for(let j=0;j<5;j++){
  const a=j*TAU/5+angle;
  const shoulder=polar(x,h+(.28-.11*open)*size,z,(.24+.41*open)*size,a);
  const tip=polar(x,h+(.65-.45*open)*size,z,(.13+.79*open)*size,a+.24);
  fx.rod('rind',heart,shoulder,.33*size,.10*size);
  fx.blade(false,shoulder,tip,.32*size,1);
  fx.rod('hook',shoulder,close(shoulder,tip,.4).add(v(0,.21*size,0)),.15*size);
  if(seed)fx.rod(seed>1?'white':'sap',mouth,close(mouth,tip,seed*.45+.12),.09*size);
 }
}

function wheel(fx,p,r,t,tipped=0){
 if(r<.025)return;
 const spokes=10;
 let previous;
 for(let j=0;j<=spokes;j++){
  const a=j*TAU/spokes+t;
  const edge=v(p.x+r*Math.cos(a),p.y+r*Math.sin(a),p.z+tipped*Math.sin(a)*r);
  if(previous)fx.rod('vine',previous,edge,r*.18);
  const tooth=edge.clone().add(v(.43*r*Math.cos(a-.42),.43*r*Math.sin(a-.42),.24*r*Math.sin(a)));
  fx.blade(false,close(p,edge,.47),tooth,.27*r,j%2===0?2:1);
  previous=edge;
 }
 fx.fragment('sap',p,r*.25,r*.26,r*.22,t);
}

function body({fx,c,s,age,end}){
 const x=c.x,z=laneZ(c.lane),tap=c.star===1?window(age,s.hits):rise(age,0,c.star===5?1:.44)*end;
 const count=c.star===5?11:7,extension=s.stretch??1.85;
 for(let i=0;i<count;i++){
  const a=i*2.399,r=(i%4+1)*.102;
  const p=polar(x,.11,z,r,a),height=(.30+.045*(i%3))*(1+(extension-1)*tap);
  const tip=polar(p.x,p.y+height,p.z,.14*(1+(extension-1)*tap),a);
  fx.blade(false,p,tip,.10+tap*.045,tap>.66?2:1);
 }
 if(c.star>=4){
  for(let i=0;i<9;i++){
   const a=i*TAU/9;
   fx.rod('sap',polar(x,.17,z,.11,a),polar(x,.12,z,.54+.52*tap,a+.1*wave(age*16,i)),.067*tap);
  }
 }
}

function shortThorns(ctx){
 const {fx,c,s,age,marks}=ctx,depth=window(age,s.hits);
 for(const mark of marks){
  const z=laneZ(mark.lane);
  for(let j=0;j<5;j++){
   const a=j*TAU/5+mark.id*.38;
   const p=polar(mark.x,y0,z,.14+(j%2)*.23,a);
   const top=polar(mark.x,y0+depth*(.82+j*.21),z,.18+depth*.37,a+.44);
   fx.blade(false,p,top,.22*depth,j%2?2:1);
   if(depth>.36){
    fx.rod('sap',polar(p.x,.06,z,.35,a-.65),polar(top.x,top.y+.23,top.z,.40,a+.42),.09*depth);
    fx.fragment('soil',p,.14*depth,.06*depth,.18*depth,a);
   }
  }
 }
}

function barbedTrap(ctx){
 const {fx,c,s,age,marks,end}=ctx,z=laneZ(c.lane);
 const bite=window(age,s.hits);
 for(let i=0;i<s.roots;i++){
  const t=marks[i%marks.length],sign=i%2?1:-1;
  if(!t)continue;
  const zt=laneZ(t.lane),travel=rise(age,i*.016,.43+i*.009);
  const head=between(c.x,t.x,travel);
  const progress=rise(age,.23,.57)*end;
  const points=Array.from({length:10},(_,j)=>{
   const k=j/9,around=k**4;
   return v(between(c.x,head,k)+around*sign*(.43-.59*bite),
    y0+around*progress*(.8+(i%3)*.16),
    between(z,zt,k)+sign*(Math.sin(k*Math.PI)*.37+around*(.41-.41*bite)));
  });
  crooked(fx,points,.126*end,2);
  const tip=points.at(-1),curve=v(t.x-sign*.24,tip.y-.18,zt-sign*.16);
  fx.rod('hook',tip,close(tip,curve,travel),(.15+.075*bite)*end);
  if(bite>.33)fx.rod('red',close(tip,points[6],.67),v(t.x+sign*.35,.15,zt-sign*.29),.1*bite*end);
  if(age>1.43)fx.rod('sap',points[6],v(head,tip.y+.11,tip.z+sign*.42),.12*(1-end));
 }
}

function seeds(ctx){
 const {fx,c,s,age,marks,quality,b,end}=ctx,z=laneZ(c.lane);
 const launch=v(c.x,.29,z);
 for(let i=0;i<s.seeds;i++){
  const mark=marks[i%marks.length];
  if(!mark)continue;
  const t=clamp((age-i*.012)/(.53+i*.018));
  if(t<=0||t>=1)continue;
  const x=between(c.x,mark.x,t),zt=between(z,laneZ(mark.lane),t),
   y=.3+Math.sin(Math.PI*t)*(1.6+(i%4)*.31);
  const pos=v(x,y,zt),size=.105+.035*Math.sin(t*Math.PI);
  fx.fragment('rind',pos,size,size*1.8,size,i+t*TAU,t*6);
  fx.fragment('sap',pos,size*.44,size*1.5,size*.42,t*10);
  fx.rod('sap',close(pos,launch,.09),pos,size*.46);
 }
 for(const link of c.links??[]){
  const t=clamp((age-link.at)/.31);
  if(t<=0||t>=1)continue;
  const pos=v(between(link.from.x,link.to.x,t),.65+1.09*Math.sin(t*Math.PI),between(laneZ(link.from.lane),laneZ(link.to.lane),t));
  fx.fragment('sap',pos,.096,.21,.09,t*8);
  fx.rod('sap',v(link.from.x,.48,laneZ(link.from.lane)),pos,.066*(1-t));
 }
 const flare=window(age,s.hits);
 for(const id of c.infected??[]){
  const mark=b.units.find(t=>t.id===id&&t.hp>0);
  if(!mark)continue;
  const x=mark.x,zt=laneZ(mark.lane),n=quality.detail<.6?5:8;
  const grow=rise(age,.48,1.08)*end;
  const points=Array.from({length:n+1},(_,j)=>polar(x,.12+j/n*grow*1.25,zt,(.36-j*.011)*grow,age*9+j*1.17));
  crooked(fx,points,.10*grow);
  for(let j=0;j<n;j++){
   const a=j*TAU/n+age*5;
   const bottom=polar(x,.19+(j%3)*.23,zt,.32*grow,a);
   const tip=polar(x,bottom.y+(.34+flare*.45)*grow,zt,(.48+flare*.61)*grow,a);
   fx.blade(false,bottom,tip,.15*grow,flare>.48?2:1);
   if(age>=2.57)fx.fragment('pollen',polar(x,.24+(j%4)*.29,zt,.55+flare*.75,a),.06*end);
  }
 }
}

function forest(ctx){
 const {fx,entry,s,age,end,quality,c,motion,marks}=ctx;
 const expansion=rise(age,.79,1.94)*end,coil=rise(age,2,2.53)*(1-rise(age,3.32,3.94));
 const finish=rise(age,3.50,3.97),breakage=rise(age,3.95,4.38);
 for(const [i,site] of entry.sites.entries()){
  const growth=rise(age,.33+site.delay*.29,.89+site.delay*.32)*end;
  const open=(expansion*(1-coil*.78)-breakage*.4)*growth;
  const h=growth*(.55+site.size*.78);
  bud(fx,site,h,Math.max(0,open),finish,motion);
  for(let j=0;j<3;j++){
   const a=site.angle+j*TAU/3,t=motion*12+j;
   const nearest=marks[(i+j)%marks.length],targetX=nearest?.x??site.x,targetZ=nearest?laneZ(nearest.lane):site.z;
   const points=Array.from({length:8},(_,k)=>{
    const u=k/7,r=(1.16+site.size*.62)*u*expansion;
    const wild=polar(site.x,h+Math.sin(u*Math.PI)*(.48+j*.25)*expansion+wave(t,u*6)*.41*u*expansion,site.z,r,a+u*3.3+wave(t,0)*.35);
    return close(wild,polar(targetX,.22+u*.91,targetZ,.37,a+u*7.8),u*coil);
   });
   crooked(fx,points,.17*expansion,quality.detail<.6?3:2);
   if(age>.88&&age<3.88){
    const flutter=(age*1.7+site.delay+j*.28)%1;
    const out=polar(site.x,h+1.04+Math.sin(flutter*Math.PI)*.65,site.z,flutter*2.1,a+motion*3.4);
    fx.blade(false,out,polar(out.x,out.y-.29,out.z,.53,a),.13*expansion,1);
   }
  }
 }
 const rows=adjacentRows(c.lane);
 for(let i=0;i<s.wheels;i++){
  const dir=i%2?1:-1,t=rise(age,1.37+i*.05,2.33+i*.048);
  const roll=rise(age,2.13,3.43),z=laneZ(rows[i%rows.length])+dir*.29;
  const x=between(BOARD.left+.08,BOARD.right-.08,dir>0?roll:1-roll);
  wheel(fx,v(x,between(1.87,.55,roll)+t*.14,z),(.48+i%3*.094)*t*end,motion*(16+roll*16)*dir,.37);
  if(roll>0&&roll<1)fx.rod('sap',v(x-dir*1.2,.18,z-.2),v(x,.51,z),.11*end);
 }
 const count=Math.round(quality.needles*.78);
 for(let i=0;i<count;i++){
  const col=(i*0.6180339887)%1,delay=.53*col+(i%7)*.011;
  const x=between(BOARD.left,BOARD.right,col),z=laneZ(c.lane)+((i*.381966)%1-.5)*3.65;
  const growth=rise(age,3.48+delay,3.62+delay);
  if(growth<=0)continue;
  const height=(.57+(i%17)*.118)*growth*end;
  const p=v(x,y0,z),tip=v(x+Math.sin(i)*( .18+breakage*.89),y0+height,z+Math.cos(i)*breakage*.47);
  fx.blade(false,p,tip,(.10+(i%5)*.035)*end,finish>.6?2:1);
  if(breakage>0)fx.blade(false,close(p,tip,.87).add(v(0,breakage*.45,0)),tip.clone().add(v(Math.sin(i)*breakage*.76,breakage*.67,0)),.10*end,1);
 }
}

export function thornCage({fx,s,age,motion,impact},mark){
 const z=laneZ(mark.lane),x=mark.x,y=mark.height??1,form=rise(age,2.15,2.83),seal=rise(age,s.strike,s.verdict);
 const r=(.42+y*.15)*(1-.48*seal),sig=.19+.045*Math.sin(mark.id);
 for(let i=0;i<6;i++){
  const a=i*TAU/6+sig;
  fx.rod('sap',polar(x,.117,z,.63,a),polar(x,.131,z,.78,a+.53),.045+impact*.04);
  if(form<.01)continue;
  const points=Array.from({length:7},(_,j)=>{
   const t=j/6,lateral=(j===6?.09:r)*form;
   return polar(x,y0+t*(y+.55)*form,z,lateral,a+t*4.4+(1-seal)*Math.sin(motion*15+j)*.09);
  });
  crooked(fx,points,.12*form,2);
 }
}

function canopy(ctx){
 const {fx,entry,age,motion,s,end,marks,quality,hold}=ctx;
 const awakening=rise(age,.18,1.0),world=rise(age,.91,2.19),hunt=rise(age,2.21,3.13),weave=rise(age,3.72,4.68);
 const lash=pulse(age,s.strike,s.strike+.31,s.retreat+.07),fall=rise(age,s.strike,s.verdict);
 const platinum=hold||age>=s.strike;
 const xmid=(BOARD.left+BOARD.right)/2;
 for(const [i,site] of entry.sites.entries()){
  const grow=rise(age,.94+site.delay*.33,1.87+site.delay*.41)*end;
  if(grow<.01)continue;
  const sign=Math.sign(site.z),height=(2.01+site.size*1.81)*grow;
  const a=site.angle,t=motion*2.7+site.delay*TAU;
  const pivot=v(site.x+wave(t,0)*.47+lash*Math.cos(a)*1.70,height-lash*.36,site.z-sign*(1.0+site.value*.75));
  const points=Array.from({length:9},(_,j)=>{
   const u=j/8;
   return v(between(site.x,pivot.x,u)+.72*grow*wave(u*5,t)*u,
    between(y0,pivot.y,u)+Math.sin(u*Math.PI)*.99*grow,
    between(site.z,pivot.z,u)+Math.sin(u*TAU+a)*.48*u);
  });
  crooked(fx,points,(.22+site.size*.10)*grow,quality.detail<.6?3:2);
  const subtree=points[5];
  const fork=points.slice(4).map((p,j)=>p.clone().add(v((j+1)*.16*Math.cos(a),.25*j+lash*.18*j,-sign*.16*j)));
  crooked(fx,[subtree,...fork.slice(1)],.17*grow,2);
  if(i%2===0){
   bud(fx,{...site,x:pivot.x,z:pivot.z,size:site.size*.74},pivot.y,Math.max(.03,world*(1-lash)*(.78+wave(t*3,0)*.19)),lash,motion);
   const chain=Array.from({length:8},(_,j)=>polar(pivot.x,between(pivot.y,.18,j/8)*grow,pivot.z,.25*grow,a+j*1.12+motion*3));
   crooked(fx,chain,.092*grow,2);
  }else{
   const p=pivot.clone().add(v(wave(t,0)*lash*2.1,.39-lash*1.5,-sign*lash*1.6));
   fx.fragment(i%4===3?'resin':'rind',p,.31*grow,.56*grow,.34*grow,t*2);
   if(lash>.16&&i%4===3)for(let j=0;j<5;j++){
    const chip=polar(p.x,p.y-lash*.99*(j/4),p.z,lash*(.28+j*.18),a+j*2.39);
    fx.fragment('resin',chip,.105*grow,.19*grow,.089*grow,t*4+j);
   }
   fx.fragment('sap',p,.154*grow,.36*grow,.135*grow,t*1.7);
   if(i%4===1)wheel(fx,polar(pivot.x,pivot.y*.52,pivot.z,(.26+hunt*1.58),t*3),.45*grow,t*7,.67);
  }
  if(lash>0){
   const arc=Array.from({length:7},(_,j)=>polar(pivot.x,1.3+j*.28,pivot.z,1.65*lash+j*.19,a+j*.34));
   fx.trail('sap',arc,.21*lash*end);
  }
 }
 const archGrowth=rise(age,1.02,2.18)*end;
 for(let i=0;i<6&&archGrowth>.015;i++){
  const x=between(BOARD.left+.35,BOARD.right-.35,(i+.46)/6);
  const bend=Math.sin(motion*2.4+i*1.25)*(.23+lash*.97);
  const points=Array.from({length:17},(_,j)=>{
   const k=j/16,span=Math.sin(k*Math.PI);
   return v(x+span*bend,(.11+span*(2.86+.27*(i%3)))*archGrowth,
    between(-BOARD.depth,BOARD.depth,k)+span*.62*Math.cos(i*2.4));
  });
  crooked(fx,points,.24*archGrowth,2);
  if(lash>.13)fx.trail('sap',points.slice(3,14).map(p=>p.clone().add(v(bend*.65,-.12,0))),lash*.21*end);
 }
 const crownY=between(4.6,1.94,fall),turn=motion*.13+fall*1.47;
 const rings=2;
 for(let j=0;j<rings;j++){
  const sides=24,span=(.55+.45*weave)*(1-j*.16);
  const knots=Array.from({length:sides+1},(_,i)=>{
   const a=i*TAU/sides+turn+j*.11;
   return v(xmid+(BOARD.right-BOARD.left)*.47*span*Math.cos(a),
    crownY+.52*j+Math.sin(a*4+j)*weave*.41,BOARD.depth*.81*span*Math.sin(a));
  });
  if(weave>.006)crooked(fx,knots,.27*weave*end,2);
  for(let k=0;k<sides&&weave>.04;k+=2){
   fx.rod('sap',knots[k],close(knots[k],v(xmid,crownY-.31,0),.38+weave*.10),.14*weave*end);
  }
 }
 const count=quality.needles;
 for(let i=0;i<count;i++){
  const f=i*.6180339887%1,g=i*.4142135624%1,a=i*2.399+turn;
  const mark=marks[i%marks.length],mx=mark?.x??between(BOARD.left,BOARD.right,f),mz=mark?laneZ(mark.lane):between(-BOARD.depth,BOARD.depth,g);
  const down=i%2===0;
  const source=down?v(xmid+5.9*Math.cos(a)*(.54+.46*g),crownY+1.15*f,BOARD.depth*Math.sin(a)*(.43+.57*f)):
   v(mx+Math.cos(a)*(1+2.4*g),y0,mz+Math.sin(a)*(1+1.8*f));
  const target=v(mx+(g-.5)*1.01,(mark?.height??1)*(.39+.64*f),mz+(f-.5)*.92);
  const waveAt=s.strike+f*.22;
  const surge=rise(age,waveAt,waveAt+.17),rebound=rise(age,s.verdict+.025,s.retreat+.12);
  const reach=weave*(.18+.14*g)+surge*(1.18-.19*f);
  const progress=reach*(1-.79*rebound)*end;
  if(progress<=.01)continue;
  const tip=close(source,target,progress);
  const width=(.092+.17*g)*Math.min(1,progress*3)*end;
  fx.blade(false,source,tip,width,platinum?2:1);
  if(surge>0&&rebound<.88&&i%3===0)fx.rod('sap',tip,close(source,target,progress+.15),.075*end*(1-rebound));
  if(i%7===0&&lash>0)fx.rod('white',v(mx,y0,mz),v(mx+.12,1.7+lash*2.6,mz+.1),.19*lash*end);
 }
 for(let i=0;i<quality.rain;i++){
  const f=i*.6180339887%1,g=i*.3660254%1,t=(motion*(.50+g*.32)+f)%1;
  const a=i*2.399+motion*(2.2+lash*4),r=2.22+g*4.24;
  const scatter=world*(.76+lash*.21)*end;
  if(scatter<.01)continue;
  const p=polar(xmid,between(.18,5.32,t),0,r,a);
  fx.fragment(i%3?'leaf':'pollen',p,(.045+g*.070)*scatter,(.12+g*.09)*scatter,.023,a,motion*7);
  if(i%4===0&&hunt>0){
   const target=v(between(BOARD.left,BOARD.right,g),.16+4.3*(1-t),between(-BOARD.depth,BOARD.depth,f));
   fx.blade(false,target,target.clone().add(v(.24,-.63-hunt*.46,.1)),.11*hunt*end,i%8?1:2);
  }
 }
 if(awakening>.1)
  fx.fragment('sap',v(ctx.c.x,.17,laneZ(ctx.c.lane)),.22*end,.31*end,.18*end,motion*7);
}

export function drawThorns(ctx){
 body(ctx);
 switch(ctx.c.star){
 case 1:shortThorns(ctx);break;
 case 2:barbedTrap(ctx);break;
 case 3:seeds(ctx);break;
 case 4:forest(ctx);break;
 case 5:canopy(ctx);break;
 }
}

import * as T from './three.js';
import {DANCE,danceProgress as p} from './backup-dancer-skill.js';

const PI=Math.PI,TAU=PI*2;

// Fully 3D parts kit for the backup-dancer echo rigs (no 2D atlas). Indices keep the old layout:
// 0 head, 1 torso, 2 hips, 3 upper arm, 4 forearm, 5 fist, 6 pointing hand, 7 thigh, 8 shin, 9 shoe.
export function dancerParts(){
  const limb=new T.CapsuleGeometry(.32,.42,4,10);
  const geometry=[
    new T.SphereGeometry(.42,18,14),          // head
    new T.BoxGeometry(.8,.9,.55),             // torso (disco jacket)
    new T.BoxGeometry(.85,.8,.6),             // hips
    limb,                                     // upper arm
    limb.clone(),                             // forearm
    new T.SphereGeometry(.38,12,10),          // fist
    new T.ConeGeometry(.3,1,10),              // pointing hand
    limb.clone(),                             // thigh
    limb.clone(),                             // shin
    new T.BoxGeometry(.9,.55,.6),             // shoe
  ];
  // `map.image` stays null: the main dancer is drawn by its registered 3D model, so
  // backup-dancer-vfx only shows the tinted echo rigs built here.
  const map={image:null,dispose(){}};
  return {map,geometry,lens:new T.SphereGeometry(1,12,8),glint:new T.BoxGeometry(1,1,.2)};
}

function joint(parent,x=0,y=0,z=0){
  const node=new T.Group();node.position.set(x,y,z);parent.add(node);return node;
}

export function dancerRig(parts,color=0xffffff){
  const root=new T.Group(),facing=joint(root),body=joint(facing),hips=joint(body,0,.60);
  const torso=joint(hips,0,.12),head=joint(torso,-.027,.35,.023);
  const material=new T.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.55,roughness:.4,metalness:.2,
    transparent:true,depthWrite:false});
  const staticOrder=color===0xffffff?2:1;
  const part=(parent,id,w,h,x,y,z)=>{
    const node=new T.Mesh(parts.geometry[id],material);
    node.scale.set(w,h,Math.min(w,h)*.85);node.position.set(x,y,z);node.renderOrder=staticOrder;
    node.userData.borrowedGeometry=true;parent.add(node);return node;
  };
  part(hips,2,.31,.27,.011,-.025,0);
  part(torso,1,.39,.46,.034,.145,.012);
  part(head,0,.50,.55,-.038,.16,.04);
  const lenses=new T.MeshStandardMaterial({color:0x141529,roughness:.15,metalness:.6,transparent:true,depthWrite:false});
  const reflection=new T.MeshBasicMaterial({color:0xacbcf4,transparent:true,depthWrite:false,toneMapped:false});
  for(const [x,w] of [[-.197,.054],[-.071,.077]]){
    const node=new T.Mesh(parts.lens,lenses);node.scale.set(w,.039,.02);node.position.set(x+.1,.16,.21);node.renderOrder=staticOrder+1;
    node.userData.borrowedGeometry=true;head.add(node);
    const shine=new T.Mesh(parts.glint,reflection);shine.scale.set(w*.9,.009,.01);shine.position.set(x+.1,.173,.225);shine.rotation.z=.43;shine.renderOrder=staticOrder+1;
    shine.userData.borrowedGeometry=true;head.add(shine);
  }
  const arms=[0,1].map(i=>{
    const upper=joint(torso,i===0?.058:-.105,.25,i===0?-.022:.043);
    part(upper,3,.155,.23,.005,-.082,0);
    const lower=joint(upper,0,-.17);
    part(lower,4,.124,.22,0,-.08,0);
    const hand=joint(lower,0,-.18);
    const fist=part(hand,5,.165,.16,0,-.048,0),point=part(hand,6,.151,.22,0,-.087,.006);
    return {upper,lower,hand,fist,point};
  });
  const legs=[0,1].map(i=>{
    const upper=joint(hips,i===0?.10:-.095,-.07,i===0?-.025:.035);
    part(upper,7,.16,.27,0,-.099,0);
    const lower=joint(upper,0,-.23);
    part(lower,8,.17,.27,.017,-.117,0);
    const foot=joint(lower,0,-.23);
    part(foot,9,.22,.146,-.054,-.032,0);
    return {upper,lower,foot};
  });
  return {root,body,facing,hips,torso,head,arms,legs,material,lenses,reflection};
}

const smooth=(age,a,b)=>{const t=p(age,a,b);return t*t*(3-2*t);};
const accent=(age,a,b,c)=>smooth(age,a,b)*(1-smooth(age,b,c));

export function dancePose(star,age){
  const pose={yaw:0,lean:0,lift:0,shift:0,crouch:0,scale:1,head:0,pivot:0,point:false,
    arms:[.24,-.24],elbows:[-.35,-.37],legs:[.13,-.13],knees:[.14,.13]};
  const beat=DANCE[star].hits.map(hit=>hit.at);
  if(star===1){
    const swing=Math.sin(p(age,0,beat[0]-.10)*TAU)*.27;
    const punch=accent(age,beat[0]-.15,beat[0],.76);
    pose.lean=swing*(1-punch)-punch*.31;pose.shift=-.23*punch;pose.crouch=.07*punch;
    pose.arms[1]=-.30-punch*1.02;pose.elbows[1]=-1.45*(1-punch)*p(age,0,.24);
    pose.legs[1]=-.57*punch;pose.knees[1]=.45*punch;
  }else if(star===2){
    const sweep=accent(age,.17,.54,.97),stomp=accent(age,.90,DANCE[2].stomp,1.27);
    pose.pivot=.15;
    pose.crouch=.24*accent(age,0,.25,.56)+.12*stomp;pose.yaw=TAU*smooth(age,.26,.94);
    pose.lean=sweep*.36;pose.legs=[.18,.08-sweep*1.86];pose.knees=[.33,.21];
    pose.arms=[.67+sweep*.64,-.58-sweep*.61];pose.lift=.08*sweep+.14*accent(age,.86,.99,DANCE[2].stomp);
  }else if(star===3){
    const slide=DANCE[3].slide,glide=accent(age,.07,slide.start,slide.end+.07);
    const gait=Math.sin(p(age,slide.start,slide.end)*TAU*3)*glide;
    const kick=accent(age,1.04,beat[0],1.69);
    pose.lean=.38*glide-.23*kick;pose.head=-.22*glide;pose.yaw=TAU*smooth(age,1.04,1.51);
    pose.arms=[.42,-2.20*glide-1.37*kick];pose.elbows=[-.32,-.91*glide];
    pose.legs=[gait*.51,-gait*.51-1.75*kick];pose.knees=[Math.max(0,gait)*.34,.43*(1-kick)];
    pose.lift=.20*kick;
  }else if(star===4){
    const snap=accent(age,0,.27,.49),step=accent(age,.37,beat[0],.95),swing=accent(age,1.03,beat[1],1.79);
    const rotate=accent(age,1.86,beat[2],2.60);
    pose.lean=.24*snap-.26*step+.32*swing;pose.yaw=TAU*smooth(age,1.86,2.59);
    pose.arms=[.40+swing*1.45+rotate,-.38-snap*2.14-swing*1.37-rotate];
    pose.elbows=[-.34+swing*.5,-snap*.84];pose.legs=[.32*step,-.74*step-.55*rotate];
    pose.crouch=.12*step;pose.lift=.14*rotate;
  }else{
    const show=DANCE[5].show,split=smooth(age,0,show.split);
    const robot=accent(age,show.split,beat[0],1.22),slide=accent(age,1.15,beat[1],1.75),turn=accent(age,1.62,beat[2],show.orbit+.12);
    const orbit=accent(age,show.orbit,show.orbit+.40,show.merge),jump=p(age,show.leap,show.land);
    const bow=smooth(age,show.bow,show.bowPeak)*(1-smooth(age,show.bowHold,DANCE[5].duration));
    const bump=accent(age,show.land-.10,show.land,show.land+.21);
    pose.yaw=TAU*(split+smooth(age,1.62,2.11)+smooth(age,show.leap,show.land));
    pose.lift=split*.58*(1-smooth(age,show.orbit+.35,show.merge)) + 1.62*Math.sin(PI*jump);
    pose.shift=-.34*slide;pose.lean=.3*slide+.22*turn-.16*bow;
    pose.scale=1+(show.scale-1)*smooth(age,show.merge-.05,show.leap+.06)*(1-smooth(age,4.24,4.5));
    pose.crouch=bump*.25+bow*.32;
    pose.arms=[.26+robot*1.08+orbit*1.25+.42*bow,-.25-robot*1.07-slide*1.74-turn*.56-bow*2.60];
    pose.elbows=[-.30+.55*robot-.96*bow,-.36-.78*robot+.23*bow];
    pose.legs=[.38*slide+.41*bow,-.57*turn-.44*slide-1.35*bow];pose.knees=[.26+.93*bow,.16+1.20*bow];
    pose.point=bow>.50;
  }
  return pose;
}

export function applyDancePose(rig,pose,direction,opacity){
  rig.root.scale.setScalar(pose.scale);
  rig.facing.scale.x=-direction;
  rig.body.rotation.y=pose.yaw;
  rig.body.position.set(pose.pivot*(1-Math.cos(pose.yaw)),0,pose.pivot*Math.sin(pose.yaw));
  rig.hips.position.y=.60-pose.crouch;
  rig.torso.rotation.z=pose.lean;
  rig.head.rotation.z=pose.head;
  for(let i=0;i<rig.arms.length;i++){
    const {upper,lower,fist,point}=rig.arms[i];
    upper.rotation.z=pose.arms[i];lower.rotation.z=pose.elbows[i];
    fist.visible=i===0||!pose.point;point.visible=!fist.visible;
    rig.legs[i].upper.rotation.z=pose.legs[i];rig.legs[i].lower.rotation.z=pose.knees[i];
    rig.legs[i].foot.rotation.z=-.45*pose.knees[i];
  }
  rig.material.opacity=opacity;rig.lenses.opacity=opacity;rig.reflection.opacity=opacity*.78;
}

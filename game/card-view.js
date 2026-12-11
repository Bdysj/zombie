import {PLANTS} from './config.js';
import {getPortrait3D} from './models3d-index.js';

const CATEGORY_LABELS={
 spell:'瞬发奇袭',
 support:'护甲底座',
 unit:'召唤',
};

// Card/hand avatars are always baked from the live 3D model (render-to-texture via
// getPortrait3D). Any legacy 2D atlas <img> a caller might pass is ignored.
export function portrait3DMarkup(unit,label=''){
 let url='';
 try{url=unit?getPortrait3D(unit):'';}catch{url='';}
 if(url)return `<img class="portrait-3d" src="${url}" alt="" draggable="false">`;
 const ch=String(label||unit||'?').slice(0,1);
 return `<span class="portrait-fallback" aria-hidden="true">${ch}</span>`;
}

// The hand updates every animation frame; only touch the DOM when a value actually changes so
// the cards do not force style recalculation each frame.
function setVar(el,name,value){
 const cache=el._varCache??={};
 if(cache[name]===value)return;
 cache[name]=value;
 el.style.setProperty(name,value);
}
function setAttr(el,name,value){
 if(el.getAttribute(name)!==value)el.setAttribute(name,value);
}
function setProp(el,name,value){
 if(el[name]!==value)el[name]=value;
}

function portraitHtml(custom,unit,name){
 const html=typeof custom==='function'?String(custom(unit)??''):'';
 // Accept caller markup only if it is a baked 3D portrait (data URL) — never a 2D atlas PNG.
 if(html.includes('portrait-3d')&&html.includes('data:image'))return html;
 return portrait3DMarkup(unit,name);
}

export class CardView {
 constructor(host,{portrait,has3D,metaFor,onPointer,onKeyboard,onMulligan}){
  this.host=host;
  this.portrait=portrait;
  this.has3D=has3D||(()=>true);
  this.metaFor=metaFor||(()=>({cost:3,category:'unit',tagName:'战术'}));
  this.onPointer=onPointer;
  this.onKeyboard=onKeyboard;
  this.onMulligan=onMulligan;
  this.slots=[];
 }

 update(hand=[],{selected=-1,disabled=false,names={},energy=0,evolveMap=null,mulliganMode=false,canMulligan=false}={}){
  const total=hand.length||5;
  const mid=(total-1)/2;
  for(const [index,button] of this.slots.entries()){
   if(index>=hand.length){
    setProp(button,'hidden',true);
    setProp(button,'disabled',true);
   }
  }

  for(const [index,entry] of hand.entries()){
   const unit=typeof entry==='string'?entry:entry?.unit;
   if(!unit){
    if(this.slots[index]){setProp(this.slots[index],'hidden',true);setProp(this.slots[index],'disabled',true);}
    continue;
   }
   let button=this.slots[index];
   if(!button){
    button=document.createElement('button');
    button.type='button';
    button.className='plant-card clash-card';
    button.dataset.card=index;
    button.onpointerdown=event=>{
     const chip=event.target.closest('[data-mulligan]');
     if(chip){
      event.stopPropagation();
      event.preventDefault();
      this.onMulligan?.(index);
      return;
     }
     this.onPointer(event,index,button);
    };
    button.onclick=event=>{
     if(event.target.closest('[data-mulligan]'))return;
     if(event.detail===0)this.onKeyboard(index);
    };
    this.slots[index]=button;
    this.host.append(button);
   }

   const meta=this.metaFor(unit,entry)||{};
   const cost=Number(entry?.cost??meta.cost??3);
   const category=entry?.category??meta.category??'unit';
   const catLabel=CATEGORY_LABELS[category]||CATEGORY_LABELS.unit;
   const tagName=meta.tagName||meta.role||(PLANTS[unit]?.role??'主力战团');
   const name=names[unit]?.name||meta.name||unit;
   const ready3d=Boolean(this.has3D(unit));
   const face=`${unit}:${cost}:${category}:${tagName}:${ready3d?'3d':'2d'}`;

   const offset=index-mid;
   setVar(button,'--fan-angle',`${(offset*2.1).toFixed(2)}deg`);
   setVar(button,'--fan-drop',`${(Math.abs(offset)*Math.abs(offset)*1.6).toFixed(1)}px`);

   if(button.dataset.face!==face){
    button.dataset.face=face;
    const glow=PLANTS[unit]?.css||(category==='spell'?'#ff8b6a':category==='support'?'#ffd97d':'#b79cff');
    setVar(button,'--plant-glow',glow);
    const sparks=Array.from({length:12},(_,n)=>`<i style="--sx:${(n*29+11)%100}%;--delay:${(-n*.22).toFixed(2)}s"></i>`).join('');
    button.innerHTML=`
     <span class="card-charge-fill" aria-hidden="true"></span>
     <span class="card-sparks" aria-hidden="true">${sparks}</span>
     <span class="card-top-row">
      <span class="card-cost-gem" title="消耗 ${cost} 灵能"><i>⚡</i><b>${cost}</b></span>
      <span class="card-cat-tag cat-${category}">${catLabel}</span>
     </span>
     <span class="card-evolve-badge" hidden>可进化 ★+1</span>
     <span class="card-portrait-stage">${portraitHtml(this.portrait,unit,name)}</span>
     <strong class="card-title">${name}</strong>
     <span class="card-bottom">
      <span class="card-synergy-pill">${tagName}</span>
      <span class="shortcut" aria-hidden="true">${index+1}</span>
     </span>
     <span class="card-mulligan-chip" role="button" tabindex="-1" data-mulligan="${index}" title="花费 1⚡ 换牌重抽">↻ 1⚡</span>`;
   }

   const affordable=energy>=cost-1e-6;
   const pct=cost<=0?100:Math.max(0,Math.min(100,(energy/cost)*100));
   setVar(button,'--charge-pct',`${pct.toFixed(1)}%`);

   const evolveStar=category!=='spell'&&evolveMap?evolveMap.get(unit):null;
   const canEvolve=Boolean(evolveStar&&evolveStar<5);
   const evolveBadge=button.querySelector('.card-evolve-badge');
   if(evolveBadge){
    setProp(evolveBadge,'hidden',!canEvolve);
    if(canEvolve){
     setProp(evolveBadge,'textContent',`可进化 ★+1 (${evolveStar+1}★)`);
    }
   }

   const mulliganChip=button.querySelector('.card-mulligan-chip');
   if(mulliganChip){
    setProp(mulliganChip,'hidden',disabled||!canMulligan);
   }

   setProp(button,'hidden',false);
   setProp(button,'disabled',disabled);
   if(button.dataset.unit!==String(unit))button.dataset.unit=unit;
   if(button.dataset.category!==String(category))button.dataset.category=category;
   if(button.dataset.affordable!==String(String(affordable)))button.dataset.affordable=String(affordable);
   button.classList.toggle('is-affordable',!disabled&&affordable);
   button.classList.toggle('is-charging',!disabled&&!affordable);
   button.classList.toggle('can-evolve',!disabled&&canEvolve);
   button.classList.toggle('mulligan-armed',!disabled&&mulliganMode&&canMulligan);
   button.classList.toggle('selected',selected===index);
   setAttr(button,'aria-pressed',String(selected===index));
   setAttr(button,
    'aria-label',
    `${name}，${catLabel}，${cost} 灵能，${tagName}${canEvolve?`，场上同名可进化至 ${evolveStar+1} 星`:''}${affordable?'，灵能已满可出牌':'，灵能充能中'}`
   );
  }
 }
}

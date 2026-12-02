import {PLANTS,priceFor} from './config.js';

export class CardView {
 constructor(host,{portrait,onPointer,onKeyboard}){
  this.host=host;this.portrait=portrait;this.onPointer=onPointer;this.onKeyboard=onKeyboard;
  this.slots=[];
 }

 update(shop=[],selected,disabled,names,odds){
  for(const [index,button] of this.slots.entries())if(index>=shop.length){button.hidden=true;button.disabled=true;}
  for(const [index,{unit,star}] of shop.entries()){
   let button=this.slots[index];
   if(!button){
    button=document.createElement('button');
    button.className='plant-card';
    button.dataset.card=index;
    button.onpointerdown=event=>this.onPointer(event,index,button);
    button.onclick=event=>{if(event.detail===0)this.onKeyboard(index);};
    this.slots[index]=button;
    this.host.append(button);
   }
   const face=`${unit}:${star}`,price=priceFor(star),chance=`${odds[star-1]}%`;
   const name=names[unit].name;
   if(button.dataset.face!==face){
    button.dataset.face=face;
    delete button.dataset.chance;
    button.style.setProperty('--plant-glow',PLANTS[unit]?.css||'#d6bcff');
    const sparks=Array.from({length:8+star*5},(_,n)=>`<i style="--sx:${n*31%100}%;--delay:${-n*.2}s"></i>`).join('');
    button.innerHTML=`<span class="stars" aria-hidden="true">${'★'.repeat(star)}</span>
     <span class="card-sparks" aria-hidden="true">${sparks}</span>${this.portrait(unit)}
     <strong>${name}</strong><span class="card-bottom"><span class="card-price">◈ ${price}</span>
     <span class="card-odds" title="当前等级刷到 ${star} 星卡的概率"></span></span>`;
   }
   if(button.dataset.chance!==chance){
    button.dataset.chance=chance;
    button.querySelector('.card-odds').textContent=chance;
    button.setAttribute('aria-label',`${name}，${star} 星，${price} 金币，刷到该星级概率 ${chance}`);
   }
   button.hidden=false;button.disabled=disabled;
   button.classList.toggle('selected',selected===index);
   button.setAttribute('aria-pressed',String(selected===index));
  }
 }
}

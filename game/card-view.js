import {PLANTS,priceFor} from './config.js';
export class CardView{
 constructor(host,{portrait,onPointer,onKeyboard}){this.host=host;this.portrait=portrait;this.onPointer=onPointer;this.onKeyboard=onKeyboard;this.slots=[];}
 update(shop,selected,disabled,names){
  for(let i=0;i<shop.length;i++){
   let el=this.slots[i];if(!el){el=document.createElement('button');el.className='plant-card';el.dataset.card=i;el.onpointerdown=e=>this.onPointer(e,i,el);el.onclick=e=>{if(e.detail===0)this.onKeyboard(i);};el.addEventListener('animationend',()=>el.classList.remove('card-reveal'));this.slots[i]=el;this.host.append(el);}
   const c=shop[i],key=c.revealed?JSON.stringify([c.unit,c.star]):'back';
   if(el.dataset.face!==key){const flipped=el.dataset.face==='back'&&c.revealed;el.dataset.face=key;el.classList.remove('card-reveal');el.classList.toggle('card-back',!c.revealed);
    if(!c.revealed){el.innerHTML='<span class="card-sigil">✳</span><strong>未翻开的可能</strong><span class="card-back-note">点击翻牌 · 再拖放上场</span>';el.setAttribute('aria-label',`翻开第${i+1}张卡`);}
    else{el.removeAttribute('aria-label');el.style.setProperty('--plant-glow',PLANTS[c.unit]?.css||'#d6bcff');el.innerHTML=`<span class="stars">${'★'.repeat(c.star)}</span><span class="card-sparks" aria-hidden="true">${Array.from({length:8+c.star*5},(_,n)=>`<i style="--sx:${n*31%100}%;--delay:${-n*.2}s"></i>`).join('')}</span>${this.portrait(c.unit)}<strong>${names[c.unit].name}</strong><span class="card-bottom"><span>${c.star}星</span><span class="card-price">◈ ${priceFor(c.star)}</span></span>`;if(flipped)el.classList.add('card-reveal');}
   }
   el.disabled=disabled;el.classList.toggle('selected',selected===i);el.setAttribute('aria-pressed',String(selected===i));
  }
 }
}

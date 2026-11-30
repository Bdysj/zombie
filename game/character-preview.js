import {hasClosedEyes,mouthEnvelope,mouthProfile,mouthPulse,previewMouths,swellOffset} from './shooter-mouth.js';
import {shooterFrame} from './shooter-frames.js';
import {CACTUS,CACTUS_MUZZLE,CACTUS_RELEASE_FRAME} from './cactus-skill.js';

const ASSETS = new URL('./assets/character-catalog/', import.meta.url);

async function loadJson(file) {
  const response = await fetch(new URL(file, ASSETS));
  if (!response.ok) throw new Error(`无法读取 ${file}`);
  return response.json();
}

export function loadPreviewCharacters() {
  return loadJson('characters.json');
}

export function characterPortrait(character) {
  return new URL(character.portrait, ASSETS).href;
}

export class CharacterPreview {
  constructor(section) {
    this.section = section;
    this.name = section.querySelector('h3');
    this.canvas = section.querySelector('canvas');
    this.context = this.canvas.getContext('2d');
    this.portrait = section.querySelector('img');
    this.status = section.querySelector('[role="status"]');
    this.actions = [...section.querySelectorAll('[data-preview-action]')];
    this.actionLabels = Object.fromEntries(this.actions.map(button => [button.dataset.previewAction, button.textContent]));
    this.character = null;
    this.images = new Map();
    this.index = null;
    this.frame = 0;
    this.request = 0;
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion.addEventListener('change', () => {
      if (this.action === 'idle') this.play('idle');
    });
    for (const button of this.actions) {
      button.addEventListener('click', () => this.play(button.dataset.previewAction));
    }
  }

  select(character) {
    if (this.character === character) return;
    this.clear();
    this.character = character;
    this.name.textContent = character.name;
    this.section.hidden = false;
    this.portrait.src = characterPortrait(character);
    this.portrait.hidden = false;
    for (const button of this.actions) {
      const action = button.dataset.previewAction;
      button.hidden = !Object.hasOwn(character.clips, action);
      button.textContent = character.actionLabels?.[action] ?? this.actionLabels[action];
    }
    this.play('idle');
  }

  clear() {
    if (!this.character) return;
    cancelAnimationFrame(this.frame);
    this.request++;
    this.character = null;
    this.action = null;
    this.images = new Map();
    this.portrait.removeAttribute('src');
    this.canvas.hidden = true;
    this.section.hidden = true;
    this.setStatus('');
  }

  setStatus(message) {
    this.status.textContent = message;
    this.status.hidden = !message;
  }

  async loadClip(key) {
    this.index ??= loadJson('atlases.json').catch(error => {
      this.index = null;
      throw error;
    });
    const images = this.images;
    const meta = (await this.index)[key];
    if (!meta) throw new Error(`找不到动作 ${key}`);
    if (!images.has(meta.file)) {
      const image = new Image();
      image.src = new URL(meta.file, ASSETS).href;
      images.set(meta.file, image.decode().then(() => image).catch(error => {
        images.delete(meta.file);
        throw error;
      }));
    }
    return {image: await images.get(meta.file), meta};
  }

  async play(action) {
    const character = this.character;
    if (!character || !Object.hasOwn(character.clips, action)) return;
    cancelAnimationFrame(this.frame);
    const request = ++this.request;
    this.action = action;
    for (const button of this.actions) {
      button.setAttribute('aria-pressed', String(button.dataset.previewAction === action));
    }
    this.setStatus('正在加载动作…');
    try {
      const usesMouth=action==='attack'&&!!mouthProfile(character.id);
      const cactusAttack=action==='attack'&&character.id===CACTUS;
      const bodyOnly=(usesMouth&&character.id!=='bloom')||cactusAttack;
      const {image, meta} = await this.loadClip(bodyOnly?`completed-${character.id}-battle-attack`:character.clips[action]);
      if (request !== this.request) return;
      if (meta.nextAction) this.loadClip(character.clips[meta.nextAction]).catch(() => {});
      this.setStatus('');
      this.canvas.hidden = false;
      this.portrait.hidden = true;
      const start = performance.now();
      const release=cactusAttack?meta.durations.slice(0,CACTUS_RELEASE_FRAME).reduce((sum,ms)=>sum+ms,0):Infinity;
      let drawn = -1;
      const tick = now => {
        const elapsed = now - start;
        const ended = !meta.loop && elapsed >= meta.totalMs;
        if (ended && action !== 'death') {
          this.play(meta.nextAction ?? 'idle');
          return;
        }
        if (ended && meta.clearOnEnd) {
          this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
          return;
        }
        let remaining = ended ? meta.totalMs - 1 : elapsed % meta.totalMs;
        let frame = 0;
        while (frame < meta.frameCount - 1 && remaining >= meta.durations[frame]) {
          remaining -= meta.durations[frame++];
        }
        if(usesMouth&&hasClosedEyes(character.id))frame=0;
        if (frame !== drawn||usesMouth||(cactusAttack&&elapsed>=release)) {
          this.draw(image, meta, frame, character.pixelArt,usesMouth?previewMouths(character.id,elapsed):null,character.id,elapsed-release);
          drawn = frame;
        }
        if (!ended && (action !== 'idle' || !this.reducedMotion.matches)) {
          this.frame = requestAnimationFrame(tick);
        }
      };
      tick(start);
    } catch {
      if (request === this.request) this.setStatus('动作加载失败，点击动作按钮重试。');
    }
  }

  draw(image, meta, frame, pixelArt, mouths, kind, thornAge) {
    const {width, height, cols, cellWidth, cellHeight, padding, firstFrame = 0} = meta;
    const {width: canvasWidth, height: canvasHeight} = this.canvas;
    const tile = firstFrame + frame;
    let x = (tile % cols) * cellWidth + padding;
    let y = Math.floor(tile / cols) * cellHeight + padding;
    const fit = Math.min((canvasWidth - 24) / width, (canvasHeight - 24) / height);
    const scale = pixelArt && fit > 1 ? Math.floor(fit) : fit;
    const left = Math.round((canvasWidth - width * scale) / 2);
    const top = Math.round((canvasHeight - height * scale) / 2);
    this.context.clearRect(0, 0, canvasWidth, canvasHeight);
    this.context.imageSmoothingEnabled = !pixelArt;
    const eye=hasClosedEyes(kind)&&mouths?.some(mouth=>mouth.age>=mouth.duration&&mouth.age<mouth.duration+145);
    if(eye||kind==='bloom'&&mouths){
      image=shooterFrame(image,{x,y,width,height},kind);
      x=y=0;
    }
    const pulses=mouths?.filter(mouth=>mouth.profile.span&&mouth.age>=0&&mouth.age<mouth.duration).map(mouth=>({
      profile:mouth.profile,pulse:mouthPulse(mouth.profile,mouth.age/mouth.duration),
    }));
    if(pulses?.length)this.drawCheeks(image,{x,y,width,height,left,top,scale},pulses);
    else this.context.drawImage(image, x, y, width, height, left, top, width * scale, height * scale);
    if(thornAge>=0){
      const cx=left+width*scale*(CACTUS_MUZZLE.x+thornAge*.00115),cy=top+height*scale*CACTUS_MUZZLE.y;
      const ctx=this.context;
      ctx.fillStyle='#ceb476';
      ctx.beginPath();
      ctx.moveTo(cx,cy-2.5*scale);ctx.quadraticCurveTo(cx+8*scale,cy-3*scale,cx+17*scale,cy+.8*scale);
      ctx.quadraticCurveTo(cx+8*scale,cy+2.4*scale,cx,cy+2.8*scale);ctx.closePath();ctx.fill();
    }
    for(const mouth of mouths??[]){
      const t=(mouth.age-mouth.duration)/275;
      if(t<0||t>=1)continue;
      const cx=left+width*scale*(mouth.profile.lip+(mouth.reverse?-1:1)*t*.37);
      const cy=top+height*scale*(1-mouth.profile.y+(mouth.lane??0)*t*.14);
      this.context.globalAlpha=1-t*t;
      this.context.fillStyle=kind==='frost'?'#9fe7ff':kind==='bloom'?'#c485e8':'#a7df45';
      this.context.beginPath();
      this.context.ellipse(cx,cy,6*scale,5*scale,0,0,Math.PI*2);
      this.context.fill();
      this.context.fillStyle=kind==='frost'?'#e7fbff':kind==='bloom'?'#f3caff':'#e1f9a3';
      this.context.beginPath();
      this.context.ellipse(cx-1.5*scale,cy-1.5*scale,2.6*scale,2*scale,0,0,Math.PI*2);
      this.context.fill();
    }
    this.context.globalAlpha=1;
  }

  drawCheeks(image,{x,y,width,height,left,top,scale},pulses){
    const ctx=this.context;
    for(let col=0;col<width;col+=2){
      const strip=Math.min(2,width-col),u=(col+strip/2)/width;
      const active=pulses.find(({profile,pulse})=>Math.abs(u-pulse.x)<profile.span);
      if(!active){
        ctx.drawImage(image,x+col,y,strip,height,left+col*scale,top,strip*scale,height*scale);
        continue;
      }
      const {profile,pulse}=active;
      const swell=mouthEnvelope(u,pulse,profile.span)*(this.reducedMotion.matches?.38:1);
      const center=(1-pulse.y)*height,radius=profile.height*height;
      const boundaries=[0,center-radius,center-radius*.5,center,center+radius*.5,center+radius,height];
      for(let i=1;i<boundaries.length;i++){
        const a=boundaries[i-1],b=boundaries[i];
        const warp=p=>p+swellOffset(p-center,radius,swell);
        const dest=warp(a);
        ctx.drawImage(image,x+col,y+a,strip,b-a,left+col*scale,top+dest*scale,strip*scale,(warp(b)-dest)*scale);
      }
    }
  }
}

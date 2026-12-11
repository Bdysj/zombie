import {Vector3} from './three.js';
import {laneZ} from './config.js';
import {STATUS_TYPES} from './statuses.js';
import {ROSTER_VERDICT} from './final-roster-cards.js';

const LIFETIME = .88;
const CRITICAL_LIFETIME = 1.4;
const STATUS_MERGE_WINDOW = .18;
const RAPID_HITS={diggerPulse:.65,gatlingVolley:.82,dancerBeat:.96,threepeater:.77,repeaterStorm:.32,kingDisco:.60,dolphinVortex:.76,
  splitSweep:.77,splitShot:.67,puffShot:.66,puffRain:.77,puffShared:.77,puffDeath:.63,puffPoison:.77,puffFog:.76,
  snorkelBubble:.72,snorkelJet:1.25,jackLaser:1.45,jackBomb:.56,seaZap:.67,seaPressure:.67,flagBlood:1.12,flagArmy:.91,
  starBlade:.62,starMeteor:.66,starSweep:.70,chompChain:.62,gloomStorm:.68,gloomBomb:.80,gloomFog:.62,gloomWave:.56,gloomPoison:.58,cobImpact:.84,garlicScent:.68,
  pumpkinSkill:.82,pumpkinReflect:.50,spikeSkill:.82,spikeCounter:.54,cabbageSkill:.41,cabbagePrelude:.54,supportPrelude:.54,yetiSkill:1.17,
  'classic-ducky-tubeSkill':.45,'classic-cone-duckySkill':1.18,'classic-bucket-duckySkill':1.18};
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
// Hard ceiling on simultaneously floating labels; beyond it the oldest label is retired early.
export const MAX_DAMAGE_LABELS = 96;

function formatAmount(amount) {
  if (amount >= 1) return String(Math.round(amount));
  if (amount >= .1) return amount.toFixed(1);
  return '<0.1';
}

function clearPosition(x,y,halfWidth,labelHeight,width,height,regions){
  const boxes=regions.map(region=>({
    left:region.left*width-halfWidth-7,right:region.right*width+halfWidth+7,
    top:region.top*height-7,bottom:region.bottom*height+labelHeight+7
  }));
  const inside=(px,py)=>boxes.some(box=>px>box.left&&px<box.right&&py>box.top&&py<box.bottom);
  if(!inside(x,y))return {x,y};

  const choices=boxes.flatMap(box=>[
    {x:box.left,y},{x:box.right,y},{x,y:box.bottom},{x,y:box.top}
  ]).filter(point=>point.x>=halfWidth&&point.x<=width-halfWidth&&point.y>=labelHeight&&point.y<=height-5&&
    !inside(point.x,point.y));
  choices.sort((a,b)=>Math.abs(a.x-x)+1.2*Math.abs(a.y-y)-Math.abs(b.x-x)-1.2*Math.abs(b.y-y));
  return choices[0];
}

export class DamageNumbers {
  constructor(world) {
    this.world = world;
    this.layer = document.createElement('div');
    this.layer.className = 'damage-numbers';
    this.layer.setAttribute('aria-hidden', 'true');
    world.host.append(this.layer);
    this.targets = new Map();
    this.projected = new Vector3();
    this.lastSequence = 0;
    this.count = 0;
    this.spare = [];
    // Reading clientWidth after the HUD wrote to the DOM forces a synchronous layout every frame;
    // track the layer size with a ResizeObserver instead.
    this.size = null;
    if (typeof ResizeObserver === 'function') {
      this.resize = new ResizeObserver(() => { this.size = null; });
      this.resize.observe(this.layer);
    }
  }

  event(event) {
    if(['supportAid','economyPlantAid'].includes(event.type)&&event.heal>0){
      this.add({...event,id:event.target,sourceTeam:'plants',feedback:'soilHeal',damageAmount:event.heal});
      return;
    }
    if (!['hit', 'plantHit', 'damageNumber'].includes(event.type)) return;
    if(['seaVerdict','flagVerdict','starVerdict','chompVerdict','gloomVerdict','amberVerdict','mountainVerdict','melonVerdict','glacierVerdict','steelVerdict',
      'undeadVerdict','earthVerdict','danceVerdict','kingVerdict','bloomVerdict','coneVerdict','bucketVerdict','duckVerdict',
      'damVerdict','shipVerdict','sledVerdict','diggerVerdict','balloonVerdict','pogoVerdict','bungeeVerdict','cobVerdict','garlicVerdict','garlicSpent','thornVerdict','bedrockVerdict','pumpkinVerdict','kernelVerdict','plantOffenseVerdict','economyPlantVerdict',ROSTER_VERDICT].includes(event.feedback))return;
    if (event.seq !== undefined) {
      if (event.seq <= this.lastSequence) return;
      this.lastSequence = event.seq;
    }
    if (event.damageParts?.length) {
      for (const part of event.damageParts) this.add({...event, ...part});
    } else {
      this.add(event);
    }
  }

  add(event) {
    const amount = event.damageAmount ?? event.amount;
    if (!Number.isFinite(amount) || amount <= 0) return;
    const statusColor = STATUS_TYPES[event.damageStatus]?.damageColor;
    const team = event.sourceTeam ?? (event.type === 'plantHit' ? 'zombies' : 'neutral');
    const critical = Boolean(event.critical);
    const kind = statusColor ? 'status' : critical ? 'critical' : 'normal';
    let labels = this.targets.get(event.id);
    if (!labels) {
      labels = [];
      this.targets.set(event.id, labels);
    }
    if(['cabbageVerdict','planternVerdict','soilVerdict'].includes(event.feedback))for(let i=labels.length-1;i>=0;i--){
      if(!['cabbagePrelude','supportPrelude'].includes(labels[i].group)||labels[i].source!==event.source)continue;
      this.retire(labels[i]);labels.splice(i,1);
    }

    // Combine repeated damage from one source within the display window.
    const rapid=Object.hasOwn(RAPID_HITS,event.feedback);
    const infection=['puffRain','puffShared'].includes(event.feedback);
    const basic=event.basicAttackId!==undefined;
    const group=basic?`basic:${event.basicAttackId}`:kind==='status'?event.damageStatus:infection?'puffNetwork':rapid?event.feedback:null;
    const mergeWindow=basic?.36:rapid?RAPID_HITS[event.feedback]:STATUS_MERGE_WINDOW;
    const combined = group && labels.findLast(label =>
      label.source === event.source && label.group === group &&
      event.at >= label.at && event.at - label.at < mergeWindow && label.age < (rapid&&group!=='repeaterStorm'?.75:.5));
    if (combined) {
      combined.amount += amount;
      combined.text = formatAmount(combined.amount);
      combined.element.textContent = combined.text;
      if (critical) {
        combined.element.setAttribute('data-critical', '');
        combined.critical = true;
        if (combined.kind === 'normal') {
          combined.element.dataset.kind = 'critical';
          combined.kind = 'critical';
          combined.life = CRITICAL_LIFETIME;
        }
      }
      return;
    }

    if (this.count >= MAX_DAMAGE_LABELS) this.retireOldest();
    const element = this.spare.pop() ?? document.createElement('span');
    element.className = 'damage-number';
    element.removeAttribute('style');
    element.removeAttribute('data-status');
    element.dataset.kind = kind;
    element.dataset.team = team;
    if(event.feedback==='yetiVerdict')element.style.color='#dfffff';
    element.toggleAttribute('data-critical', critical);
    if (statusColor) {
      element.dataset.status = event.damageStatus;
      element.style.setProperty('--damage-color', statusColor);
    }
    const text = event.feedback==='soilHeal'?'+'+formatAmount(amount):formatAmount(amount);
    element.textContent = text;
    if(event.feedback==='soilHeal')element.style.setProperty('--damage-color','#c4ff9a');
    this.layer.append(element);
    this.count++;

    const actor = this.world.actors.entries.get(event.id);
    const finale=['dancerFinale','gatlingCollapse','threepeaterFinale','kingBlast','splitFinale','puffFinale'].includes(event.feedback);
    const height = clamp((actor?.root.position.y ?? 0) + (actor?.height ?? 1) + (finale?.92:.62), 1.55, 5.2);
    let slot = 0;
    while (labels.some(label => label.slot === slot)) slot++;
    labels.push({
      element, x: event.x, z: laneZ(event.lane), height, slot, age: 0, kind, critical, text, transform: '', opacity: '', hidden: false,
      amount, at: event.at, source: event.source, group, vertical:/^(puff|gloom|spike|pumpkin|yeti|classic-(?:cone|bucket)-ducky)/.test(event.feedback??''),
      life: kind === 'critical' ? CRITICAL_LIFETIME : event.feedback==='threepeater' ? .77 : LIFETIME
    });
  }

  retire(label) {
    label.element.remove();
    this.count = Math.max(0, this.count - 1);
    if (this.spare.length < 64) this.spare.push(label.element);
  }

  retireOldest() {
    let oldest = null, owner = null;
    for (const labels of this.targets.values()) for (const label of labels)
      if (!oldest || label.age / label.life > oldest.age / oldest.life) { oldest = label; owner = labels; }
    if (!oldest) return;
    this.retire(oldest);
    owner.splice(owner.indexOf(oldest), 1);
  }

  update(dt, reduced, keepClear=[]) {
    if (!this.targets.size) return;
    if (this.still !== reduced) { this.still = reduced; this.layer.classList.toggle('damage-numbers--still', reduced); }
    if (!this.size || !this.resize) this.size = {width: this.layer.clientWidth, height: this.layer.clientHeight};
    const {width, height} = this.size;
    for (const [id, labels] of this.targets) {
      let hasCritical = false;
      for (const label of labels) if (label.critical) { hasCritical = true; break; }
      for (let i = labels.length - 1; i >= 0; i--) {
        const label = labels[i];
        label.age += dt;
        if (label.age >= label.life) {
          this.retire(label);
          labels.splice(i, 1);
          continue;
        }
        const point = this.projected.set(label.x, label.height, label.z)
          .applyMatrix4(this.world.scene.matrixWorld).project(this.world.camera);
        const step = Math.floor((label.slot + 1) / 2);
        const spread = label.slot % 2 ? -1 : 1;
        const critical = label.critical;
        const font = critical ? 30 : label.kind === 'status' ? 15 : 18;
        const halfWidth = 7 + label.text.length * font * .36 + (critical ? font * .8 : 0);
        const labelHeight = font + (critical ? 14 : 6);
        const edge = Math.min(width / 2, Math.max(34, halfWidth));
        const spacing = label.vertical ? 13 : hasCritical ? 60 : 28;
        const x = clamp((point.x + 1) * width / 2 + spread * (step % 3) * spacing, edge, width - edge);
        const rise = reduced ? 0 : label.age * 36;
        const top = Math.max(28, labelHeight);
        const y = clamp((1 - point.y) * height / 2 - rise - (label.vertical?label.slot:Math.floor(step / 3)) * 15,
          top, Math.max(top, height - 5));
        const position=keepClear.length?clearPosition(x,y,halfWidth,labelHeight,width,height,keepClear):{x,y};
        if (label.hidden !== !position) { label.hidden = !position; label.element.style.visibility = position ? '' : 'hidden'; }
        if(!position)continue;
        const transform = `translate(${position.x}px, ${position.y}px) translate(-50%, -100%)`;
        if (transform !== label.transform) { label.transform = transform; label.element.style.transform = transform; }
        const opacity = String(reduced ? 1 : Math.min(1, (1 - label.age / label.life) * 3));
        if (opacity !== label.opacity) { label.opacity = opacity; label.element.style.opacity = opacity; }
      }
      if (!labels.length) this.targets.delete(id);
    }
  }

  clear() {
    this.targets.clear();
    this.layer.replaceChildren();
    this.lastSequence = 0;
    this.count = 0;
  }

  dispose() {
    this.clear();
    this.resize?.disconnect();
    this.layer.remove();
  }
}

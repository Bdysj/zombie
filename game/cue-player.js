import {renderCueBuffer} from './audio-synth.js';

export const cueLayer=(from,to,level,attack,decay,shape={})=>({from,to,level,attack,decay,...shape});
export const cueSound=(duration,gain,voices,tones,noise=[],fx={})=>({duration,gain,voices,tones,noise,...fx});

export class CuePlayer{
  constructor(audio,bus,cues){
    this.audio=audio;
    this.cues=cues;
    this.bus=audio.createDynamicsCompressor();
    this.bus.threshold.value=-13;
    this.bus.knee.value=11;
    this.bus.ratio.value=5.5;
    this.bus.attack.value=.003;
    this.bus.release.value=.095;
    this.bus.connect(bus);
    this.buffers=new Map();
    this.voices=[];
  }
  play(cue,e={},mirrored=false,{group=null,gain:scale=1,window=0,limit=1,pitch=1,variation=.022,loop=false,
    offset=0,fadeIn=0,panTo,travel=0}={}){
    const audio=this.audio;
    if(audio.state!=='running')return;
    const now=audio.currentTime;
    const spec=this.cues[cue];
    if(!spec)return;
    this.voices=this.voices.filter(voice=>voice.end>now);
    if(window&&this.voices.filter(voice=>voice.group===group&&now-voice.start<window).length>=limit)return;
    const same=this.voices.filter(voice=>voice.cue===cue&&voice.group===group);
    if(same.length>=spec.voices){
      if(loop)return;
      const oldest=same.reduce((a,b)=>a.start<b.start?a:b);
      if(now-oldest.start<.055)return;
      this.stop(oldest,.015);
    }

    if(!this.buffers.has(cue))this.buffers.set(cue,renderCueBuffer(audio,spec));
    const source=audio.createBufferSource(),gain=audio.createGain();
    const seed=e.tick??e.parentIndex??e.index??e.stage??e.id??0;
    const rate=Math.max(.25,pitch*(1+((((Number(seed)||0)*17)%9)-4)*variation));
    source.buffer=this.buffers.get(cue);
    source.playbackRate.value=rate;
    source.loop=loop;
    const targetGain=Math.min(1.4,spec.gain*scale);
    gain.gain.value=fadeIn?0:targetGain;
    if(fadeIn)gain.gain.linearRampToValueAtTime(targetGain,now+fadeIn);
    source.connect(gain);
    let pan;
    if(audio.createStereoPanner){
      pan=audio.createStereoPanner();
      const position=x=>Math.max(-.76,Math.min(.76,(Number.isFinite(x)?x:0)*.11*(mirrored?-1:1)));
      pan.pan.value=position(e.x??e.startX??0);
      if(panTo!==undefined&&travel>0)pan.pan.linearRampToValueAtTime(position(panTo),now+travel);
      gain.connect(pan).connect(this.bus);
    }else gain.connect(this.bus);
    source.onended=()=>{source.disconnect();gain.disconnect();pan?.disconnect();};
    source.start(now,offset%source.buffer.duration);
    const voice={cue,group,source,gain,pan,start:now,
      end:loop?Infinity:now+(source.buffer.duration-offset%source.buffer.duration)/rate};
    this.voices.push(voice);
    return voice;
  }
  stop(voice,fade=0){
    if(!voice||!this.voices.includes(voice))return;
    const now=this.audio.currentTime;
    if(voice.end>now){
      if(fade)voice.gain.gain.setTargetAtTime(0,now,fade/4);
      voice.source.stop(now+fade);
    }
    this.voices=this.voices.filter(active=>active!==voice);
  }
  stopGroup(group,fade=0){
    for(const voice of this.voices.filter(voice=>voice.group===group))this.stop(voice,fade);
  }
  clear(){
    for(const voice of this.voices)this.stop(voice);
  }
}

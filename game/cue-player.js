export const cueLayer=(from,to,level,attack,decay,shape={})=>({from,to,level,attack,decay,...shape});
export const cueSound=(duration,gain,voices,tones,noise=[])=>({duration,gain,voices,tones,noise});

function makeBuffer(audio,{duration,tones=[],noise=[]}){
  const rate=audio.sampleRate;
  const buffer=audio.createBuffer(1,Math.ceil(duration*rate),rate);
  const samples=buffer.getChannelData(0);
  let seed=12558341;
  for(const [layers,noisy] of [[tones,false],[noise,true]]){
    for(const {from,to,level,attack,decay,delay=0,length=duration-delay,modulation=0,flutter=0} of layers){
      const first=Math.round(delay*rate),end=Math.min(samples.length,first+Math.ceil(length*rate));
      const sweep=(to/from)**(1/(length*rate)),falloff=Math.exp(-decay/(length*rate));
      let phase=0,previous=0,band=0,frequency=from,decayGain=1,highPass=0,lowPass=0;
      for(let i=first;i<end;i++){
        const t=(i-first)/rate;
        const progress=t/length;
        const envelope=Math.min(t/attack,1)*decayGain*Math.min((1-progress)*15,1);
        const tremolo=flutter?1-flutter*(.5+.5*Math.sin(2*Math.PI*(19*t+11*t*t))):1;
        if(noisy){
          // At audio rate this short block still follows the sweep without two exponentials per sample.
          if((i-first)%8===0){
            highPass=1-Math.exp(-Math.PI*frequency/rate);
            lowPass=1-Math.exp(-Math.PI*4*frequency/rate);
          }
          seed=(Math.imul(seed,1664525)+1013904223)>>>0;
          const input=seed/0x80000000-1;
          previous+=(input-previous)*highPass;
          band+=(input-previous-band)*lowPass;
          samples[i]+=band*envelope*level*tremolo;
        }else{
          phase+=2*Math.PI*frequency/rate;
          const offset=modulation?Math.sin(phase*1.67)*modulation*(1-progress):0;
          samples[i]+=Math.sin(phase+offset)*envelope*level*tremolo;
        }
        frequency*=sweep;
        decayGain*=falloff;
      }
    }
  }
  return buffer;
}

export class CuePlayer{
  constructor(audio,bus,cues){
    this.audio=audio;
    this.cues=cues;
    this.bus=audio.createDynamicsCompressor();
    this.bus.threshold.value=-12;
    this.bus.knee.value=10;
    this.bus.ratio.value=6;
    this.bus.attack.value=.003;
    this.bus.release.value=.09;
    this.bus.connect(bus);
    this.buffers=new Map();
    this.voices=[];
  }
  play(cue,e,mirrored,{group=null,gain:scale=1,window=0,limit=1,pitch=1,variation=.022}={}){
    const audio=this.audio;
    if(audio.state!=='running')return;
    const now=audio.currentTime;
    const spec=this.cues[cue];
    if(!spec)return;
    this.voices=this.voices.filter(voice=>voice.end>now);
    if(this.voices.filter(voice=>voice.cue===cue&&voice.group===group).length>=spec.voices)return;
    if(window&&this.voices.filter(voice=>voice.group===group&&now-voice.start<window).length>=limit)return;

    if(!this.buffers.has(cue))this.buffers.set(cue,makeBuffer(audio,spec));
    const source=audio.createBufferSource(),gain=audio.createGain();
    const rate=pitch*(1+(((e.tick??e.index??e.stage??e.id??0)*17)%9-4)*variation);
    source.buffer=this.buffers.get(cue);
    source.playbackRate.value=rate;
    gain.gain.value=spec.gain*scale;
    source.connect(gain);
    if(audio.createStereoPanner){
      const pan=audio.createStereoPanner();
      pan.pan.value=Math.max(-.72,Math.min(.72,(e.x??e.startX??0)*.11*(mirrored?-1:1)));
      gain.connect(pan).connect(this.bus);
    }else gain.connect(this.bus);
    source.start(now);
    this.voices.push({cue,group,source,start:now,end:now+source.buffer.duration/rate});
  }
  clear(){
    for(const voice of this.voices)voice.source.stop();
    this.voices=[];
  }
}

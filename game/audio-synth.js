// Procedural Studio-Grade Game Audio Synthesizer (Zero External Assets)
// Features: multi-waveform & FM/modal synthesis, Paul Kellet pink noise,
// leaky brown rumble noise, crackle impulses, 2-pole Chamberlin SVF filters,
// analog tanh saturation, DC blocker, and stereo multi-tap echo + Schroeder reverb.

const TAU=Math.PI*2;

function lcg(seed){
  let s=seed>>>0;
  return ()=>{
    s=(Math.imul(s,1664525)+1013904223)>>>0;
    return s/0x80000000-1;
  };
}

// Fast smooth band-softened waveforms & character-archetype musical instruments (no harsh aliasing)
function oscSample(wave,phase,mod=0){
  const p=phase+mod;
  switch(wave){
    case 'tri':{
      const t=((p/TAU)%1+1)%1;
      return t<.25?t*4:t<.75?2-t*4:t*4-4;
    }
    case 'saw':{
      const t=((p/TAU)%1+1)%1;
      // Softened saw with rounded transition for warm brassy body
      return (2*t-1)*.78+Math.sin(p)*.28;
    }
    case 'sq':{
      // Warm pulse/square (band-softened tanh of sine for retro 8-bit punch without piercing fizz)
      return Math.tanh(Math.sin(p)*4.2);
    }
    case 'sub':{
      // Thick sub-bass: fundamental sine + subtle 2nd harmonic + gentle 3rd warmth
      return Math.sin(p)*.84+Math.sin(p*2)*.22+Math.sin(p*3)*.06;
    }
    case 'punch':{
      // Organic low-mid thump (for heavy shots, stomps, drum bodies)
      return Math.sin(p)*.74+Math.sin(p*2.02)*.26+Math.sin(p*3.14)*.10;
    }
    case 'taiko':{
      // Massive war-drum membrane: fundamental + stretched drumhead modes (1.59, 2.14, 2.65)
      return Math.sin(p)*.72+Math.sin(p*1.59)*.26+Math.sin(p*2.14)*.16+Math.sin(p*2.65)*.08;
    }
    case 'anvil':{
      // Heavy hammer-on-anvil forged steel clang with bright metallic overtones
      return Math.sin(p)*.42+Math.sin(p*2.41)*.30+Math.sin(p*3.89)*.22+Math.sin(p*5.73)*.14+Math.sin(p*7.11)*.08;
    }
    case 'brass':{
      // War-horn / contrabass tuba / heroic brass growl
      return Math.tanh((Math.sin(p)*.66+Math.sin(p*2)*.42+Math.sin(p*3)*.28+Math.sin(p*4)*.16+Math.sin(p*5)*.09)*1.35);
    }
    case 'marimba':{
      // Warm playful wooden bar (fundamental + clean 4th harmonic = 2 octaves up)
      return Math.sin(p)*.78+Math.sin(p*3.98)*.24+Math.sin(p*9.2)*.05;
    }
    case 'bubble':{
      // Liquid hollow water-droplet / elastic bubble formant
      return Math.sin(p)*.82+Math.sin(p*2.01)*.18+Math.sin(p*3.03)*.06;
    }
    case 'musicbox':{
      // Delicate toy-box / celesta metal tine shimmer
      return Math.sin(p)*.58+Math.sin(p*2.0)*.24+Math.sin(p*4.02)*.16+Math.sin(p*6.27)*.10;
    }
    case 'reed':{
      // Breathy stealth bamboo flute / odd-harmonic clarinet woodwind
      return Math.sin(p)*.64+Math.sin(p*3)*.26+Math.sin(p*5)*.12+Math.sin(p*2)*.06;
    }
    case 'effort':
      return Math.tanh((Math.sin(p)*.52+Math.sin(p*2)*.39+Math.sin(p*3)*.29+
        Math.sin(p*5)*.22+Math.sin(p*6)*.15)*1.2);
    case 'rubber':{
      // Comedic elastic spring / rubber ducky / pogo nasal twang
      return Math.sin(p)*.55+Math.sin(p*2.18)*.32+Math.sin(p*3.45)*.18+Math.sin(p*4.82)*.08;
    }
    case 'organ':{
      // Spooky dark cathedral pipe organ / undead drone
      return Math.sin(p)*.46+Math.sin(p*2)*.30+Math.sin(p*3)*.18+Math.sin(p*4)*.16+Math.sin(p*6)*.09;
    }
    case 'metal':{
      // Inharmonic metallic modal cluster (clang / armor / scissors)
      return Math.sin(p)*.46+Math.sin(p*2.756)*.28+Math.sin(p*4.07)*.18+Math.sin(p*5.404)*.11;
    }
    case 'wood':{
      // Hollow resonant wood/shell cavity modes
      return Math.sin(p)*.62+Math.sin(p*2.38)*.27+Math.sin(p*3.84)*.11;
    }
    case 'glass':{
      // Shimmering crystalline ice/glass modal harmonics
      return Math.sin(p)*.44+Math.sin(p*2.93)*.30+Math.sin(p*5.18)*.18+Math.sin(p*7.41)*.10;
    }
    case 'bell':{
      // Warm resonant brass/chime bell partials
      return Math.sin(p)*.52+Math.sin(p*2.0)*.26+Math.sin(p*2.99)*.15+Math.sin(p*4.19)*.09;
    }
    default:
      return Math.sin(p);
  }
}

// Compute 2x-oversampled Chamberlin 2-pole State Variable Filter coefficient (unconditionally stable 8kHz..96kHz)
function svfFreq(fc,rate){
  const clamped=Math.max(18,Math.min(rate*.44,fc));
  return Math.min(.92,2*Math.sin(Math.PI*clamped/(rate*2)));
}

// Synthesize a single rich stereo (or mock-mono-safe) AudioBuffer from a cue specification.
export function renderCueBuffer(audio,spec){
  const rate=audio.sampleRate;
  const {
    duration,tones=[],noise=[],
    drive=1.18,        // Analog soft-clip saturation warmth (>1 thickens bass & glues transients)
    reverb=0,          // Diffused stereo room/hall tail mix (0..1)
    reverbTime=.95,    // Tail decay seconds
    reverbTone=1400,   // Low-pass cutoff on reverb tail (Hz) for dark booming caves vs bright ice
    echo=null,         // Optional multi-tap echo: [{delay,gain,pan,lp}]
    width=.28,         // Stereo micro-spread across layers
    tail=0,            // Extra buffer tail seconds for reverb/echo ring-out
    seed=12558341,
  }=spec;

  const extraTail=tail||(reverb>0?Math.min(1.8,reverbTime*.85):0)+(echo?Math.max(...echo.map(t=>t.delay))*.65:0);
  const totalSec=Math.max(.04,duration+extraTail);
  const frames=Math.max(64,Math.ceil(totalSec*rate));
  const buffer=audio.createBuffer(2,frames,rate);
  const left=buffer.getChannelData(0);
  const rightRaw=buffer.numberOfChannels>1?buffer.getChannelData(1):left;
  const stereo=rightRaw!==left;
  const right=stereo?rightRaw:left;
  const rand=lcg(seed);

  let layerIdx=0;
  for(const [layers,isNoise] of [[tones,false],[noise,true]]){
    for(const layer of layers){
      layerIdx++;
      const {
        from,to,level,attack=.004,decay=4.5,
        delay=0,length=Math.max(.015,duration-delay),
        modulation=0,fmRatio=1.67,flutter=0,flutterRate=19,
        wave='sine',noiseType='pink',filter='bp',q=1.15,
        pan=0,punch=0,punchMs=.018,pitchLfo=0,pitchLfoRate=14,
      }=layer;
      const first=Math.max(0,Math.round(delay*rate));
      const lenSamples=Math.max(1,Math.ceil(length*rate));
      const end=Math.min(frames,first+lenSamples);
      if(first>=end)continue;

      const safeFrom=Math.max(16,from);
      const safeTo=Math.max(16,to);
      const sweep=(safeTo/safeFrom)**(1/lenSamples);
      const falloff=Math.exp(-decay/lenSamples);
      const attackSamples=Math.max(1,attack*rate);
      const damp=Math.max(.18,Math.min(1.9,1/Math.max(.35,q)));

      // Stereo spread per layer
      const layerPan=Math.max(-.85,Math.min(.85,pan+(layerIdx%2?1:-1)*width*.25));
      const gL=stereo?Math.cos((layerPan+1)*Math.PI*.25)*1.25:1;
      const gR=stereo?Math.sin((layerPan+1)*Math.PI*.25)*1.25:1;

      let phase=0,fmPhase=0,frequency=safeFrom,decayGain=1;
      // Pink noise (Paul Kellet 3-state) & Brown noise leaky integrator states
      let b0=0,b1=0,b2=0,brown=0;
      // 2-pole SVF states
      let svfLow=0,svfBand=0,svfF=svfFreq(safeFrom,rate);
      const punchSamples=Math.max(1,punchMs*rate);

      for(let i=first;i<end;i++){
        const idx=i-first;
        const t=idx/rate;
        const progress=idx/lenSamples;
        const envAttack=idx<attackSamples?idx/attackSamples:1;
        const envRelease=progress>.90?Math.max(0,(1-progress)*10):1;
        const envelope=envAttack*decayGain*envRelease;
        const tremolo=flutter?1-flutter*(.5+.5*Math.sin(TAU*(flutterRate*t+9*t*t))):1;
        let sample=0;

        if(isNoise){
          if((idx&7)===0)svfF=svfFreq(frequency,rate);
          const white=rand();
          let raw=white;
          if(noiseType==='pink'){
            b0=.99765*b0+white*.0990460;
            b1=.96300*b1+white*.2965164;
            b2=.57000*b2+white*1.0526913;
            raw=(b0+b1+b2+white*.1848)*.26;
          }else if(noiseType==='brown'){
            brown=(brown+white*.085)*.972;
            raw=Math.tanh(brown*3.4);
          }else if(noiseType==='crackle'){
            raw=Math.abs(white)>.88?white*2.4:white*.12;
          }
          // 2x-oversampled 2-pole SVF for smooth resonant response & unconditional stability
          let hp=raw-svfLow-damp*svfBand;
          svfBand+=svfF*hp;svfLow+=svfF*svfBand;
          hp=raw-svfLow-damp*svfBand;
          svfBand+=svfF*hp;svfLow+=svfF*svfBand;
          if(filter==='lp')sample=svfLow;
          else if(filter==='hp')sample=hp;
          else sample=svfBand;
        }else{
          // Optional fast chest-thump pitch punch in the opening milliseconds + pitch vibrato/wobble
          let instFreq=punch&&idx<punchSamples
            ?frequency*(1+punch*(1-idx/punchSamples)**2)
            :frequency;
          if(pitchLfo)instFreq*=1+pitchLfo*Math.sin(TAU*pitchLfoRate*t);
          phase+=TAU*Math.max(16,instFreq)/rate;
          let mod=0;
          if(modulation){
            fmPhase+=TAU*instFreq*fmRatio/rate;
            mod=Math.sin(fmPhase)*modulation*(1-progress*.82);
          }
          sample=oscSample(wave,phase,mod);
        }

        const out=sample*envelope*level*tremolo;
        if(stereo){
          left[i]+=out*gL;
          right[i]+=out*gR;
        }else{
          left[i]+=out;
        }
        frequency*=sweep;
        decayGain*=falloff;
      }
    }
  }

  // Optional multi-tap rhythmic / canyon echoes (great for Doom-shroom 5★, Cob orbital, Gargantuar, Yeti roar!)
  if(echo?.length){
    const srcL=new Float32Array(left);
    const srcR=stereo?new Float32Array(right):srcL;
    for(const tap of echo){
      const offset=Math.round((tap.delay??.22)*rate);
      if(offset<=0||offset>=frames)continue;
      const g=tap.gain??.32;
      const lpA=1-Math.exp(-TAU*Math.min(rate*.4,tap.lp??950)/rate);
      const p=tap.pan??0;
      const tL=stereo?g*Math.cos((p+1)*Math.PI*.25)*1.25:g;
      const tR=stereo?g*Math.sin((p+1)*Math.PI*.25)*1.25:g;
      let fL=0,fR=0;
      for(let i=offset;i<frames;i++){
        fL+=(srcL[i-offset]-fL)*lpA;
        if(stereo){
          fR+=(srcR[i-offset]-fR)*lpA;
          left[i]+=fL*tL;
          right[i]+=fR*tR;
        }else{
          left[i]+=fL*tL;
        }
      }
    }
  }

  // Optional stereo Schroeder diffused reverberation tail (prime comb delays + LP damping)
  if(reverb>.005){
    const wetL=new Float32Array(frames);
    const wetR=stereo?new Float32Array(frames):wetL;
    const combMsL=[29.7,37.1,43.7,53.3];
    const combMsR=[31.1,39.3,46.1,56.7];
    const lpCoeff=1-Math.exp(-TAU*Math.min(rate*.4,reverbTone)/rate);
    const runComb=(src,dst,msList)=>{
      for(const ms of msList){
        const d=Math.max(16,Math.round(ms*rate/1000));
        const fb=Math.min(.92,Math.pow(.001,ms/(Math.max(.18,reverbTime)*1000)));
        const ring=new Float32Array(d);
        let lp=0,pos=0;
        for(let i=0;i<frames;i++){
          const delayed=ring[pos];
          lp+=(delayed-lp)*lpCoeff;
          ring[pos]=src[i]+lp*fb;
          dst[i]+=delayed*.34;
          if(++pos>=d)pos=0;
        }
      }
    };
    runComb(left,wetL,combMsL);
    if(stereo)runComb(right,wetR,combMsR);
    const wetMix=reverb*.82;
    for(let i=0;i<frames;i++){
      const fadeEnd=i>frames-256?(frames-i)/256:1;
      left[i]=(left[i]+wetL[i]*wetMix)*fadeEnd;
      if(stereo)right[i]=(right[i]+wetR[i]*wetMix)*fadeEnd;
    }
  }

  // DC-blocking high-pass (18Hz) + Warm Analog Saturation + Safe Peak Ceiling
  const dcR=Math.exp(-TAU*18/rate);
  const norm=drive>1.01?1/Math.tanh(drive):1;
  const finish=(ch)=>{
    let xPrev=0,yPrev=0;
    for(let i=0;i<frames;i++){
      const x=ch[i];
      const y=x-xPrev+dcR*yPrev;
      xPrev=x;yPrev=y;
      let out=drive>1.01?Math.tanh(y*drive)*norm:Math.tanh(y*1.05);
      if(!Number.isFinite(out))out=0;
      ch[i]=Math.max(-.98,Math.min(.98,out));
    }
  };
  finish(left);
  if(stereo)finish(right);
  return buffer;
}

// Create a lush algorithmic stereo Impulse Response buffer for live ConvolverNode room ambiance
export function createRoomImpulse(audio,seconds=1.35,decay=2.9){
  const rate=audio.sampleRate;
  const frames=Math.max(128,Math.ceil(seconds*rate));
  const buf=audio.createBuffer(2,frames,rate);
  const rand=lcg(773311);
  for(let ch=0;ch<2;ch++){
    const data=buf.getChannelData(ch);
    let lp=0,lp2=0;
    for(let i=0;i<frames;i++){
      const t=i/frames;
      const env=Math.pow(1-t,decay)*Math.min(1,i/(rate*.008));
      const raw=rand();
      // Progressive high-frequency air absorption over time (darker tail = warmer cinematic reverb)
      const cut=.26*(1-t*.75)+.04;
      lp+=(raw-lp)*cut;
      lp2+=(lp-lp2)*(cut*1.4);
      data[i]=lp2*env*.72;
    }
  }
  return buf;
}

// Build a Master Studio Audio Bus on a live Web AudioContext:
// Input -> Warm Low-Shelf (+2.2dB @ 105Hz) -> Bus Compressor -> Peak Limiter -> Destination
//       \-> Parallel Stereo Room Reverb Send (ConvolverNode) -> Destination
export function createStudioBus(audio){
  const input=audio.createGain();
  input.gain.value=1;

  let head=input;
  if(audio.createBiquadFilter){
    const lowShelf=audio.createBiquadFilter();
    lowShelf.type='lowshelf';
    lowShelf.frequency.value=105;
    lowShelf.gain.value=2.4;
    const hiCut=audio.createBiquadFilter();
    hiCut.type='lowpass';
    hiCut.frequency.value=11800;
    head.connect(lowShelf).connect(hiCut);
    head=hiCut;
  }

  let tail=head;
  if(audio.createDynamicsCompressor){
    const comp=audio.createDynamicsCompressor();
    comp.threshold.value=-14;
    comp.knee.value=12;
    comp.ratio.value=4.5;
    comp.attack.value=.004;
    comp.release.value=.11;

    const limiter=audio.createDynamicsCompressor();
    limiter.threshold.value=-1.8;
    limiter.knee.value=2;
    limiter.ratio.value=18;
    limiter.attack.value=.001;
    limiter.release.value=.045;

    head.connect(comp).connect(limiter);
    tail=limiter;
  }
  tail.connect(audio.destination);

  // Parallel subtle room/arena reverb send so every battle hit breathes in a shared space
  let reverbSend=null;
  if(audio.createConvolver&&audio.createBiquadFilter){
    try{
      const convolver=audio.createConvolver();
      convolver.buffer=createRoomImpulse(audio,1.45,3.1);
      const sendGain=audio.createGain();
      sendGain.gain.value=.16;
      const sendLp=audio.createBiquadFilter();
      sendLp.type='lowpass';
      sendLp.frequency.value=2800;
      const sendHp=audio.createBiquadFilter();
      sendHp.type='highpass';
      sendHp.frequency.value=55;
      input.connect(sendHp).connect(sendLp).connect(convolver).connect(sendGain).connect(audio.destination);
      reverbSend=sendGain;
    }catch{
      reverbSend=null;
    }
  }

  return {input,reverbSend};
}

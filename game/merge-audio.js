import {CuePlayer,cueLayer as layer,cueSound as sound} from './cue-player.js';

// Studio-synthesized merge coronation cues: warm resonant bell chords + deep sub-bass swells + stereo hall reverb.
const mergeCues={
  s2a:sound(.32,.60,3,[layer(493.88,659.25,.42,.015,4.2,{wave:'bell'}),layer(246.94,329.63,.30,.018,4.6,{wave:'sub'})],[],{drive:1.18,reverb:.45,reverbTime:.85,reverbTone:2400}),
  s2b:sound(.42,.68,3,[layer(783.99,987.77,.42,.014,3.8,{wave:'bell'}),layer(1174.66,1174.66,.26,.016,4.2,{delay:.05,wave:'glass'}),layer(196,246.94,.34,.016,4.0,{wave:'sub'})],[],{drive:1.2,reverb:.52,reverbTime:1.05,reverbTone:2500}),
  s3a:sound(.42,.68,3,[layer(220,392,.48,.018,3.6,{wave:'sub'}),layer(523.25,659.25,.36,.018,4.0,{delay:.08,wave:'bell'})],[],{drive:1.25,reverb:.48,reverbTime:.95,reverbTone:2200}),
  s3b:sound(.58,.76,3,[layer(146.83,58,.62,.006,4.2,{wave:'sub',punch:1.3}),layer(659.25,880,.36,.016,3.6,{wave:'bell'}),layer(1046.5,1318.5,.32,.014,4.0,{delay:.08,wave:'glass'})],[layer(1680,420,.44,.008,4.8,{noiseType:'pink',filter:'lp'})],{drive:1.35,reverb:.56,reverbTime:1.25,reverbTone:2400}),
  s4a:sound(.58,.72,3,[layer(110,164.81,.54,.03,3.2,{wave:'sub'}),layer(329.63,493.88,.40,.025,3.4,{delay:.14,wave:'bell'})],[],{drive:1.28,reverb:.52,reverbTime:1.15,reverbTone:2100}),
  s4b:sound(.62,.76,3,[layer(220,311.13,.50,.025,3.2,{wave:'sub'}),layer(523.25,698.46,.38,.020,3.6,{delay:.14,wave:'bell'})],[],{drive:1.3,reverb:.56,reverbTime:1.25,reverbTone:2200}),
  s4c:sound(.78,.86,2,[layer(82,32,.84,.004,3.4,{wave:'sub',punch:1.65}),layer(277.18,246.94,.42,.012,3.6,{wave:'bell'}),layer(554.37,659.25,.36,.016,3.8,{wave:'bell'}),layer(830.61,1108.73,.30,.020,4.0,{delay:.048,wave:'glass'})],[layer(1480,290,.78,.006,4.0,{noiseType:'pink',filter:'lp'})],{drive:1.65,reverb:.64,reverbTime:1.55,reverbTone:2000}),
  s4d:sound(.48,.66,2,[layer(659.25,659.25,.32,.014,3.8,{wave:'bell'}),layer(987.77,987.77,.28,.014,4.2,{delay:.09,wave:'glass'})],[],{drive:1.18,reverb:.55,reverbTime:1.25,reverbTone:2600}),
  s5a:sound(.76,.78,2,[layer(73.42,98,.64,.04,2.8,{wave:'sub'}),layer(220,293.66,.44,.035,3.2,{delay:.09,wave:'bell'}),layer(440,440,.34,.025,3.6,{delay:.18,wave:'bell'})],[],{drive:1.35,reverb:.58,reverbTime:1.4,reverbTone:1950}),
  s5b:sound(.84,.82,2,[layer(146.83,233.08,.60,.04,2.8,{wave:'sub'}),layer(369.99,554.37,.44,.03,3.2,{delay:.10,wave:'bell'}),layer(739.99,880,.36,.024,3.6,{delay:.24,wave:'glass'})],[],{drive:1.4,reverb:.62,reverbTime:1.5,reverbTone:2100}),
  s5c:sound(.54,.74,2,[layer(233.08,311.13,.46,.024,3.4,{wave:'bell'}),layer(587.33,739.99,.38,.020,3.8,{delay:.09,wave:'glass'})],[],{drive:1.32,reverb:.54,reverbTime:1.25,reverbTone:2300}),
  s5d:sound(.28,.80,2,[layer(68,32,.78,.004,4.6,{wave:'sub',punch:1.4}),layer(118,294,.34,.012,4.4,{wave:'tri'})],[layer(980,320,.56,.008,4.8,{noiseType:'brown',filter:'lp'})],{drive:1.55,reverb:.44,reverbTime:.95}),
  s5e:sound(1.38,.94,2,[layer(82,25,.92,.002,3.0,{wave:'sub',punch:1.95}),layer(130.81,46,.56,.008,3.6,{wave:'sub'}),layer(293.66,293.66,.44,.012,3.2,{wave:'bell'}),layer(440,440,.40,.018,3.4,{delay:.024,wave:'bell'}),layer(587.33,880,.36,.022,3.6,{delay:.058,wave:'bell'}),layer(880,1174.66,.32,.024,3.8,{delay:.12,wave:'glass'}),layer(1174.66,1760,.26,.024,4.0,{delay:.22,wave:'glass'})],[layer(1950,280,.92,.003,3.6,{noiseType:'pink',filter:'lp'}),layer(460,64,1.02,.008,2.8,{noiseType:'brown',filter:'lp'})],{drive:1.88,reverb:.74,reverbTime:2.0,reverbTone:2200,echo:[{delay:.22,gain:.28,pan:-.48,lp:1800},{delay:.48,gain:.18,pan:.50,lp:1300}]}),
  s5f:sound(.82,.70,2,[layer(587.33,587.33,.28,.012,3.6,{wave:'bell'}),layer(739.99,739.99,.26,.012,3.8,{delay:.09,wave:'bell'}),layer(880,880,.24,.012,4.0,{delay:.18,wave:'glass'}),layer(1174.66,1174.66,.22,.012,4.2,{delay:.27,wave:'glass'}),layer(1479.98,1479.98,.22,.012,4.4,{delay:.36,wave:'glass'})],[],{drive:1.15,reverb:.64,reverbTime:1.55,reverbTone:2800}),
};

const CUES={
  2:[[0,'s2a'],[.28,'s2b']],
  3:[[0,'s3a'],[.53,'s3b']],
  4:[[0,'s4a'],[.55,'s4b'],[1,'s4c'],[1.63,'s4d']],
  5:[[0,'s5a'],[.56,'s5b'],[1.34,'s5c'],[1.8,'s5d'],[2,'s5e'],[2.61,'s5f']],
};

export class MergeAudio{
  constructor(effects){this.effects=effects;this.last=new Map();this.player=null;}
  ensurePlayer(){
    const {audio,studioBus,audioBus}=this.effects;
    if(!audio)return null;
    if(!this.player)this.player=new CuePlayer(audio,studioBus?.input??audioBus??audio.destination,mergeCues);
    return this.player;
  }
  update(show,previous){
    const {sound:enabled,audio,world}=this.effects;
    for(const [at,cue] of CUES[show.star]){
      if(!(previous<at&&show.age>=at))continue;
      if(!enabled||!audio||audio.state!=='running')continue;
      const key=show.star+':'+at,now=audio.currentTime;
      if(now-(this.last.get(key)??-1)<.10)continue;
      this.last.set(key,now);
      this.ensurePlayer()?.play(cue,{x:show.x??0},world?.mirrored??false,{variation:0});
    }
  }
  clear(){this.last.clear();this.player?.clear();}
}

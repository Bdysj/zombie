// Cues follow the visual clock so a paused battle never plays the coronation early.
const CUES={
  2:[
    [0,[[493.9,659.3,.17,.028]]],
    [.28,[[783.99,987.77,.22,.038],[1174.66,1174.66,.16,.024,.055]]],
  ],
  3:[
    [0,[[220,413,.29,.038,0,'triangle'],[523,659,.25,.025,.1]]],
    [.53,[[174,70,.29,.068,0,'triangle'],[659,880,.22,.032],[1046,1318,.33,.023,.087]]],
  ],
  4:[
    [0,[[110,164,.36,.035,0,'triangle'],[329,493,.62,.033,.17]]],
    [.55,[[220,311,.47,.04,0,'triangle'],[523,698,.36,.021,.16]]],
    [1,[[80,34,.51,.16,0,'triangle'],[277,246,.46,.055],[554,659,.45,.036],[830,1108,.43,.029,.05]]],
    [1.63,[[659,659,.26,.022],[988,988,.27,.017,.095]]],
  ],
  5:[
    [0,[[73,98,.64,.055,0,'triangle'],[220,293,.69,.04,.10],[440,440,.56,.024,.19]]],
    [.56,[[146,233,.76,.053,0,'triangle'],[369,554,.59,.036,.11],[740,880,.58,.023,.26]]],
    [1.34,[[233,311,.41,.043],[587,740,.40,.028,.095]]],
    [1.8,[[62,36,.16,.093,0,'triangle'],[112,280,.21,.023,0,'sine']]],
    [2,[[86,27,.64,.20,0,'triangle'],[130,49,.37,.08,0,'triangle'],[293,293,.58,.049],
      [440,440,.56,.037,.026],[587,880,.52,.036,.06],[880,1174,.48,.031,.13],[1174,1760,.39,.023,.23]]],
    [2.61,[[587,587,.29,.03],[740,740,.29,.029,.095],[880,880,.26,.025,.19],
      [1174,1174,.24,.021,.285],[1480,1480,.29,.017,.38]]],
  ]
};

export class MergeAudio{
  constructor(effects){this.effects=effects;this.last=new Map();}
  update(show,previous){
    const {sound,audio,audioBus}=this.effects;
    for(const [at,voices] of CUES[show.star]){
      if(!(previous<at&&show.age>=at))continue;
      if(!sound||!audio||audio.state!=='running')continue;
      const key=show.star+':'+at,now=audio.currentTime;
      if(now-(this.last.get(key)??-1)<.10)continue;
      this.last.set(key,now);
      const bus=show.star===5&&at>=1.8&&at<=2?audio.destination:audioBus;
      for(const [from,to,life,volume,delay=0,wave='sine'] of voices){
        const start=now+delay;
        const osc=audio.createOscillator(), gain=audio.createGain();
        osc.type=wave;
        osc.frequency.setValueAtTime(from,start);
        osc.frequency.exponentialRampToValueAtTime(to,start+life*.86);
        gain.gain.setValueAtTime(.0001,start);
        gain.gain.exponentialRampToValueAtTime(volume,start+.022);
        gain.gain.exponentialRampToValueAtTime(.0001,start+life);
        osc.connect(gain).connect(bus);
        osc.start(start);
        osc.stop(start+life+.005);
      }
    }
  }
  clear(){this.last.clear();}
}

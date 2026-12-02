const epsilon=1e-8;
const phases=['lift','travel','press','hold','release','settle'];

// Use the action timeline for both the local trial and authoritative multiplayer events.
export function stepPlantCardAudioPhase(b,c,s){
  const times=[...s.edges.slice(0,3),s.hold,s.resume,s.edges[4]];
  while((c.audioPhase??0)<phases.length){
    const index=c.audioPhase??0,at=c.start+times[index];
    if(b.time+epsilon<at)return;
    c.audioPhase=index+1;
    if(index===2&&times[index]>=s.hold-epsilon)continue;
    b.emit('plantCardAudioPhase',{id:c.source,castId:c.id,kind:c.kind,star:c.star,
      x:c.x,lane:c.lane,direction:c.direction,phase:phases[index],at});
  }
}

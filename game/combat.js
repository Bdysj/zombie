import {RULES} from './config.js';
// Simulation alone owns damage. Visual effects consume emitted facts.
export function directDamage(b,z,amount,{kind='single',front=true,source=null}={}){
 if(!z||z.hp<=0||z.escaped)return;
 const before=z.hp,absorbed=front?Math.min(z.shield,amount):0;
 z.shield-=absorbed;z.hp-=amount-absorbed;
 b.emit('hit',{id:z.id,x:z.x,lane:z.lane,amount:Math.round(amount),damageAmount:Math.min(amount,before+absorbed),shield:absorbed,kind,source,sourceTeam:'plants'});
 if(absorbed&&z.shield===0)b.emit('shieldBreak',{id:z.id,x:z.x,lane:z.lane});
 if(z.hp<=0)b.kill(z);
}
export function areaDamage(b,center,radius,amount,source,{front=true,freeze=0,filter=null,allLanes=false}={}){
 const victims=b.zombies.filter(z=>z.hp>0&&!z.escaped&&(allLanes||z.lane===center.lane)&&Math.abs(z.x-center.x)<=radius&&(!filter||filter(z))).sort((a,c)=>a.id-c.id);
 for(const z of victims)if(z.type==='shell'&&!z.shellUsed){z.shellUsed=true;z.shellUntil=b.time+2;z.shellCapacity=35;b.emit('shellOpen',{id:z.id,x:z.x,lane:z.lane});}
 const shells=b.zombies.filter(z=>z.hp>0&&!z.escaped&&z.type==='shell'&&z.shellUsed&&b.time<z.shellUntil&&z.shellCapacity>0);
 const own=new Map(victims.map(z=>[z.id,amount])),transfers=new Map();
 for(const z of victims){const shell=shells.filter(s=>s.id!==z.id&&s.lane===z.lane&&z.x>s.x&&z.x-s.x<=2*RULES.cell).sort((a,c)=>(z.x-a.x)-(z.x-c.x)||a.id-c.id)[0];
  if(shell){const n=Math.min(amount*.5,shell.shellCapacity);shell.shellCapacity-=n;own.set(z.id,amount-n);transfers.set(shell.id,(transfers.get(shell.id)||0)+n);b.emit('shellShare',{id:shell.id,x:shell.x,lane:shell.lane,amount:n});}
 }
 // Apply the snapshot as one batch: recipients can be protected by a shell killed in this hit.
 for(const z of b.zombies){const base=own.get(z.id)||0,transfer=transfers.get(z.id)||0;if(!base&&!transfer)continue;const before=z.hp,absorbed=front?Math.min(z.shield,base):0;z.shield-=absorbed;z.hp-=base-absorbed+transfer;
  if(base)b.emit('hit',{id:z.id,x:z.x,lane:z.lane,amount:Math.round(base),damageAmount:Math.min(base,before+absorbed),shield:absorbed,kind:'aoe',source,sourceTeam:'plants'});
  if(transfer)b.emit('hit',{id:z.id,x:z.x,lane:z.lane,amount:Math.round(transfer),damageAmount:Math.min(transfer,Math.max(0,before-base+absorbed)),shield:0,kind:'transfer',source,sourceTeam:'plants'});
  if(absorbed&&z.shield===0)b.emit('shieldBreak',{id:z.id,x:z.x,lane:z.lane});
  if(freeze&&own.has(z.id))z.frozenUntil=Math.max(z.frozenUntil,b.time+freeze);
  if(z.hp<=0)b.kill(z);
 }
}

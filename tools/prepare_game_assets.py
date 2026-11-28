"""Bake existing classic GIFs into compact RGBA atlases; preserve source provenance."""
from pathlib import Path
from PIL import Image
import hashlib,json,math
ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'assets/pvz1/raw/web-classic/663/images'
DEST=ROOT/'game/assets'
CLIPS={
 'pea':'Plants/Peashooter/Peashooter.gif',
 'frost':'Plants/SnowPea/SnowPea.gif',
 'bloom':'Plants/FumeShroom/FumeShroom.gif',
 'nut':'Plants/WallNut/WallNut.gif',
 'normal-walk':'Zombies/Zombie/Zombie.gif',
 'normal-bite':'Zombies/Zombie/ZombieAttack.gif',
 'normal-death':'Zombies/Zombie/ZombieDie.gif',
 'charger-walk':'Zombies/FootballZombie/FootballZombie.gif',
 'charger-bite':'Zombies/FootballZombie/FootballZombieAttack.gif',
 'charger-death':'Zombies/FootballZombie/Die.gif',
 'shield-walk':'Zombies/ScreenDoorZombie/ScreenDoorZombie.gif',
 'shield-bite':'Zombies/ScreenDoorZombie/ScreenDoorZombieAttack.gif',
}
DEST.mkdir(exist_ok=True)
manifest={}
for key,rel in CLIPS.items():
 path=SOURCE/rel
 frames=[];durations=[];box=None
 with Image.open(path) as gif:
  for i in range(gif.n_frames):
   gif.seek(i);f=gif.convert('RGBA');frames.append(f.copy())
   durations.append(max(20,gif.info.get('duration',100) or 100))
   b=f.getchannel('A').getbbox()
   if b:box=b if box is None else (min(box[0],b[0]),min(box[1],b[1]),max(box[2],b[2]),max(box[3],b[3]))
 if box is None:raise ValueError('Empty clip '+key)
 bw,bh=box[2]-box[0],box[3]-box[1]
 scale=min(1,140/bh,170/bw)
 w,h=max(1,round(bw*scale)),max(1,round(bh*scale))
 cols=math.ceil(math.sqrt(len(frames)));rows=math.ceil(len(frames)/cols)
 cw,ch=w+4,h+4
 atlas=Image.new('RGBA',(cols*cw,rows*ch))
 for i,f in enumerate(frames):
  f=f.crop(box).resize((w,h),Image.Resampling.LANCZOS)
  atlas.alpha_composite(f,((i%cols)*cw+2,(i//cols)*ch+2))
  if i==0 and key in ('pea','frost','bloom','nut'):f.save(DEST/(key+'.png'))
 atlas.save(DEST/(key+'-atlas.png'),optimize=True)
 manifest[key]=dict(file=key+'-atlas.png',cols=cols,rows=rows,width=w,height=h,cellWidth=cw,cellHeight=ch,padding=2,frameCount=len(frames),durations=durations,totalMs=sum(durations),source=path.relative_to(ROOT).as_posix(),sourceSha256=hashlib.sha256(path.read_bytes()).hexdigest())
 print(key,len(frames),'frames',atlas.size)
(DEST/'atlases.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')

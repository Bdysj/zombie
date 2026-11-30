"""Pack audited classic GIF frames for the zombie menu. Requires Pillow."""

import hashlib
import json
import math
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'assets/pvz1/raw/web-classic/663/images/Zombies'
CATALOG = ROOT / 'game/assets/character-catalog'
OUTPUT = CATALOG / 'classic-zombies'
ACTIONS = ('idle', 'walk', 'attack', 'death')
CHARACTERS = (
    ('classic-backup-dancer', '伴舞僵尸', 'BackupDancer',
     ('Dancing.gif', 'BackupDancer.gif', 'Attack.gif', 'Die.gif')),
    ('classic-dancing-zombie', '舞王僵尸', 'DancingZombie',
     ('Dancing.gif', 'SlidingStep.gif', 'Attack.gif', 'Die.gif')),
    ('classic-dolphin-rider', '海豚骑士僵尸', 'DolphinRiderZombie',
     ('1.gif', 'Walk4.gif', 'Attack.gif', 'Die2.gif')),
    ('classic-ducky-tube', '普通鸭子救生圈僵尸', 'DuckyTubeZombie1',
     ('1.gif', 'Walk1.gif', 'Attack.gif', 'Die.gif')),
    ('charger', '冲锋僵尸', 'FootballZombie',
     ('1.gif', 'FootballZombie.gif', 'FootballZombieAttack.gif', 'Die.gif')),
    ('classic-jack-in-the-box', '玩偶匣僵尸', 'JackinTheBoxZombie',
     ('1.gif', 'Walk.gif', 'Attack.gif', 'Die.gif')),
    ('classic-newspaper', '读报僵尸', 'NewspaperZombie',
     ('1.gif', 'HeadWalk1.gif', 'HeadAttack1.gif', 'Die.gif')),
    ('classic-pole-vaulting', '撑杆僵尸', 'PoleVaultingZombie',
     ('1.gif', 'PoleVaultingZombieWalk.gif', 'PoleVaultingZombieAttack.gif', 'PoleVaultingZombieDie.gif')),
    ('classic-snorkel', '潜水僵尸', 'SnorkelZombie',
     ('1.gif', 'Walk1.gif', 'Attack.gif', 'Die.gif')),
    ('normal', '普通僵尸', 'Zombie',
     ('3.gif', 'Zombie.gif', 'ZombieAttack.gif', 'ZombieDie.gif')),
)


def read_clip(path):
    frames, durations, bounds = [], [], []
    with Image.open(path) as image:
        for index in range(image.n_frames):
            image.seek(index)
            frame = image.convert('RGBA')
            frames.append(frame)
            durations.append(image.info.get('duration', 0))
            box = frame.getchannel('A').getbbox()
            if box:
                bounds.append(box)
    if len(frames) < 2 or not bounds or not all(durations):
        raise ValueError(f'Expected a visible, timed GIF animation in {path}')
    box = (min(b[0] for b in bounds), min(b[1] for b in bounds),
           max(b[2] for b in bounds), max(b[3] for b in bounds))
    return frames, durations, box


def pack_character(character_id, name, folder, filenames):
    actions = ACTIONS
    if character_id == 'classic-newspaper':
        actions += ('tear', 'rage-walk', 'rage-attack')
        filenames += ('LostNewspaper.gif', 'HeadWalk0.gif', 'HeadAttack0.gif')
    sources = [SOURCE / folder / filename for filename in filenames]
    clips = [read_clip(path) for path in sources]
    width = max(right - left for _, _, (left, _, right, _) in clips)
    height = max(bottom - top for _, _, (_, top, _, bottom) in clips)
    count = sum(len(frames) for frames, _, _ in clips)
    padding = 2
    cols = math.ceil(math.sqrt(count))
    rows = math.ceil(count / cols)
    cell_width, cell_height = width + 2 * padding, height + 2 * padding
    atlas = Image.new('RGBA', (cols * cell_width, rows * cell_height))
    atlas_path = OUTPUT / f'{character_id}-atlas.png'
    character = {
        'id': character_id, 'name': name, 'category': 'zombie', 'facing': 'left',
        'pixelArt': False, 'clips': {}, 'source': (SOURCE / folder).relative_to(ROOT).as_posix(),
    }
    portrait_path = OUTPUT / f'{character_id}.png'
    with Image.open(SOURCE / folder / '0.gif') as image:
        portrait = image.convert('RGBA')
        portrait.crop(portrait.getchannel('A').getbbox()).save(portrait_path, optimize=True)
    character['portrait'] = portrait_path.relative_to(CATALOG).as_posix()

    entries = {}
    first_frame = 0
    for action, path, (frames, durations, box) in zip(actions, sources, clips, strict=True):
        offset_x = (width - (box[2] - box[0])) // 2 + padding
        offset_y = height - (box[3] - box[1]) + padding
        for tile, frame in enumerate(frames, start=first_frame):
            x = tile % cols * cell_width + offset_x
            y = tile // cols * cell_height + offset_y
            atlas.alpha_composite(frame.crop(box), (x, y))
        key = f'{character_id}-{action}'
        character['clips'][action] = key
        entries[key] = dict(
            file=atlas_path.relative_to(CATALOG).as_posix(), cols=cols, rows=rows,
            width=width, height=height, cellWidth=cell_width, cellHeight=cell_height,
            padding=padding, firstFrame=first_frame, frameCount=len(frames),
            durations=durations, totalMs=sum(durations), loop=action in ('idle', 'walk', 'rage-walk'),
            origin='source', source=path.relative_to(ROOT).as_posix(),
            sourceSha256=hashlib.sha256(path.read_bytes()).hexdigest(),
        )
        first_frame += len(frames)
    atlas.save(atlas_path, optimize=True)
    return character, entries


def main():
    character_path = CATALOG / 'characters.json'
    atlas_path = CATALOG / 'atlases.json'
    characters = json.loads(character_path.read_text(encoding='utf-8'))
    atlases = json.loads(atlas_path.read_text(encoding='utf-8'))
    characters = [character for character in characters if not character['portrait'].startswith('classic-zombies/')]
    atlases = {key: clip for key, clip in atlases.items() if not clip['file'].startswith('classic-zombies/')}
    OUTPUT.mkdir(exist_ok=True)
    for definition in CHARACTERS:
        character, entries = pack_character(*definition)
        characters.append(character)
        atlases.update(entries)
    for path, data in ((character_path, characters), (atlas_path, atlases)):
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')


if __name__ == '__main__':
    main()

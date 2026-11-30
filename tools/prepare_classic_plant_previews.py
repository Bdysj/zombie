"""Pack the audited classic plant previews from their existing artwork."""

import hashlib
import json
import math

from PIL import Image

from prepare_classic_zombie_previews import CATALOG, ROOT, read_clip


SOURCE = ROOT / 'assets/pvz1/raw/web-classic/663/images/Plants'
OUTPUT = CATALOG / 'classic-plants'
CHARACTERS = (
    ('classic-coffee-bean', '咖啡豆', 'CoffeeBean', '唤醒', 'CoffeeBean.gif', 'CoffeeBeanEat.gif', 10),
    ('classic-doom-shroom', '毁灭菇', 'DoomShroom', '引爆', 'DoomShroom.gif', 'BeginBoom.gif', None),
    ('classic-squash', '窝瓜', 'Squash', '压击', 'Squash.gif', 'SquashAttack.gif', 2),
)


def read_blast_strip(path):
    with Image.open(path) as source:
        strip = source.convert('RGBA')
    frame_count = 10
    frame_width = strip.width // frame_count
    frames = [strip.crop((i * frame_width, 0, (i + 1) * frame_width, strip.height))
              for i in range(frame_count)]
    # The strip has no timing data. Use the same cadence as BeginBoom.gif.
    return frames, [100] * frame_count, (0, 0, frame_width, strip.height)


def write_atlas(key, path, clip, start=0, stop=None, *, output_dir=OUTPUT):
    all_frames, all_durations, box = clip
    frames = all_frames[start:stop]
    durations = all_durations[start:stop]
    width, height = box[2] - box[0], box[3] - box[1]
    cols = math.ceil(math.sqrt(len(frames)))
    rows = math.ceil(len(frames) / cols)
    padding = 2
    cell_width, cell_height = width + 2 * padding, height + 2 * padding
    atlas = Image.new('RGBA', (cols * cell_width, rows * cell_height))
    for index, frame in enumerate(frames):
        x = index % cols * cell_width + padding
        y = index // cols * cell_height + padding
        atlas.alpha_composite(frame.crop(box), (x, y))
    output = output_dir / f'{key}-atlas.png'
    atlas.save(output, optimize=True)
    return dict(
        file=output.relative_to(CATALOG).as_posix(), cols=cols, rows=rows,
        width=width, height=height, cellWidth=cell_width, cellHeight=cell_height,
        padding=padding, frameCount=len(frames), durations=durations, totalMs=sum(durations),
        loop=False, origin='source', source=path.relative_to(ROOT).as_posix(),
        sourceSha256=hashlib.sha256(path.read_bytes()).hexdigest(),
        sourceFrameStart=start,
    )


def pack_character(character_id, name, folder, attack_label, idle_file, attack_file, departure_start):
    source = SOURCE / folder
    portrait_path = OUTPUT / f'{character_id}.png'
    with Image.open(source / '0.gif') as image:
        portrait = image.convert('RGBA')
        portrait.crop(portrait.getchannel('A').getbbox()).save(portrait_path, optimize=True)

    keys = {action: f'{character_id}-{action}' for action in ('idle', 'attack', 'death')}
    idle_path = source / idle_file
    idle = write_atlas(keys['idle'], idle_path, read_clip(idle_path))
    idle['loop'] = True
    attack_path = source / attack_file
    attack_clip = read_clip(attack_path)
    attack = write_atlas(keys['attack'], attack_path, attack_clip, stop=departure_start)
    attack['nextAction'] = 'death'
    if departure_start is None:
        blast_path = source / 'Boom.png'
        departure = write_atlas(keys['death'], blast_path, read_blast_strip(blast_path))
    else:
        departure = write_atlas(keys['death'], attack_path, attack_clip, start=departure_start)
    departure['clearOnEnd'] = True

    character = dict(
        id=character_id, name=name, category='plant', facing='right', pixelArt=False,
        portrait=portrait_path.relative_to(CATALOG).as_posix(), clips=keys,
        actionLabels=dict(attack=attack_label, death='退场'), source=source.relative_to(ROOT).as_posix(),
    )
    return character, {keys['idle']: idle, keys['attack']: attack, keys['death']: departure}


def main():
    character_path = CATALOG / 'characters.json'
    atlas_path = CATALOG / 'atlases.json'
    characters = json.loads(character_path.read_text(encoding='utf-8'))
    atlases = json.loads(atlas_path.read_text(encoding='utf-8'))
    characters = [character for character in characters if not character['portrait'].startswith('classic-plants/')]
    atlases = {key: clip for key, clip in atlases.items() if not clip['file'].startswith('classic-plants/')}
    OUTPUT.mkdir(exist_ok=True)
    for definition in CHARACTERS:
        character, entries = pack_character(*definition)
        characters.append(character)
        atlases.update(entries)
    for path, data in ((character_path, characters), (atlas_path, atlases)):
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')


if __name__ == '__main__':
    main()

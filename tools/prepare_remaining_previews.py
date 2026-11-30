"""Package the remaining PC/macOS almanac characters from local assets."""
import json
import math

from PIL import Image, ImageChops

from prepare_classic_plant_previews import write_atlas
from prepare_classic_zombie_previews import read_clip
from prepare_completed_previews import FLOOR, SIZE, Plant, departure_frames, pack_character, stage_clip
from prepare_particle_previews import PARTICLES, render_effect
from prepare_reanim_previews import CATALOG, CLASSIC, ORIGINAL, ROOT, render_clip


OUTPUT = CATALOG / 'remaining-previews'
PLANTS = (
    ('magnet-shroom', '磁力菇', 'Magnetshroom', '吸取金属', 'shooting', 'shell', '#b585c7', 74),
    ('cabbage-pult', '卷心菜投手', 'Cabbagepult', '投掷卷心菜', 'shooting', 'fold', '#8cbb51', 75),
    ('kernel-pult', '玉米投手', 'Cornpult', '投掷玉米', 'shooting', 'recoil', '#e2bf54', 83),
    ('umbrella-leaf', '叶子保护伞', 'Umbrellaleaf', '撑伞格挡', 'block', 'fold', '#7bbc58', 82),
    ('marigold', '金盏花', 'Marigold', '产出金币', None, 'sun', '#f4ca61', 82),
    ('melon-pult', '西瓜投手', 'Melonpult', '投掷西瓜', 'shooting', 'fold', '#6aaf55', 79),
    ('cattail', '香蒲', 'Cattail', '发射尖刺', 'shooting', 'sink', '#84c8a1', 66),
    ('winter-melon', '冰瓜投手', 'WinterMelon', '投掷冰瓜', 'shooting', 'ice', '#82ccef', 79),
    ('gold-magnet', '吸金磁', 'GoldMagnet', '吸取金币', 'attract', 'sun', '#f4c94d', 69),
    ('cob-cannon', '玉米加农炮', 'CobCannon', '发射玉米炮', 'shooting', 'recoil', '#e8b951', 85),
    ('imitater', '模仿者', 'Imitater', '变身', 'explode', 'mist', '#dbd8ca', 83),
)
ZOMBIES = (
    ('bobsled-team', '雪橇僵尸小队', 'Zombie_bobsled', 'push', 'eat', 'death', '推雪橇', '啃咬'),
    ('balloon-zombie', '气球僵尸', 'Zombie_balloon', 'swing', 'eat', 'death', '飞行', '啃咬'),
    ('digger-zombie', '矿工僵尸', 'Zombie_digger', 'walk', 'eat', 'death', '行走', '啃咬'),
    ('pogo-zombie', '跳跳僵尸', 'Zombie_pogo', 'pogo', 'eat', 'death', '跳跃', '啃咬'),
    ('zombie-yeti', '雪人僵尸', 'Zombie_yeti', 'walk', 'eat', 'death', '行走', '啃咬'),
    ('bungee-zombie', '蹦极僵尸', 'Zombie_bungi', 'drop', 'grab', 'raise', '下降', '抓取'),
    ('ladder-zombie', '扶梯僵尸', 'Zombie_ladder', 'ladderwalk', 'placeladder', 'death', '携梯行走', '架梯'),
    ('catapult-zombie', '投石车僵尸', 'Zombie_catapult', 'walk', 'shoot', None, '行驶', '投掷'),
    ('gargantuar', '巨人僵尸', 'Zombie_gargantuar', 'walk', 'smash', 'death', '行走', '砸击'),
    ('dr-zomboss', '僵王博士及僵王机甲', 'Zombie_boss', 'enter', 'head_attack_1', 'death', '机甲进场', '喷吐'),
)


def canvas():
    return Image.new('RGBA', SIZE)


def placed(frame, box, scale, x=116, bottom=FLOOR):
    w, h = max(1, round(box[2] * scale)), max(1, round(box[3] * scale))
    sprite = frame.resize((w, h), Image.Resampling.LANCZOS)
    stage = canvas()
    stage.alpha_composite(sprite, (round(x - w / 2), bottom - h))
    return stage


def native(path, marker=None):
    (frames, durations, bounds), _ = render_clip(path, f'anim_{marker}' if marker else None)
    return frames, durations, bounds


def staged(clip, scale):
    frames, durations, box = clip
    scale = min(scale, (SIZE[0] - 12) / box[2], (FLOOR - 5) / box[3])
    return [placed(frame, box, scale) for frame in frames], durations


def bridge(a, b):
    return [Image.blend(a, b, .33), Image.blend(a, b, .67)]


def transparent_tail(frames, durations, end=None):
    end = canvas() if end is None else end
    return frames + bridge(frames[-1], end) + [end], durations + [48, 48, 48]


def alpha_distance(a, b):
    mask_a, mask_b = a.getchannel('A'), b.getchannel('A')
    return sum(i*n for i,n in enumerate(ImageChops.difference(mask_a, mask_b).histogram())) / max(
        1, sum(i*n for i,n in enumerate(mask_a.histogram())))


def loop_join(frames, durations):
    edge = alpha_distance(frames[-1], frames[0])
    if edge <= .32:
        return frames, durations
    join = [Image.blend(frames[-1], frames[0], i / 5) for i in range(1, 5)]
    return frames + join, durations + [40] * len(join)


def check(clips, cid):
    for action, (frames, durations, _, options) in clips.items():
        if len(frames) != len(durations) or not all(d > 0 for d in durations):
            raise ValueError(f'{cid}/{action}: incorrect timing')
        visible = [i for i, frame in enumerate(frames) if frame.getbbox()]
        if len(visible) < 2 or len({frames[i].tobytes() for i in visible}) < 2:
            raise ValueError(f'{cid}/{action}: no distinct body poses')
        if visible != list(range(visible[0], visible[-1] + 1)):
            raise ValueError(f'{cid}/{action}: empty frame inside playback')
        if options.get('loop') and alpha_distance(frames[-1], frames[0]) > .35:
            raise ValueError(f'{cid}/{action}: visible discontinuity at loop seam')


def menu_entry(cid, name, category, source, idle):
    trimmed = idle.crop(idle.getbbox())
    portrait = OUTPUT / f'{cid}.png'
    trimmed.save(portrait, optimize=True)
    return dict(id=cid, name=name, category=category, pixelArt=False, clips={},
                facing='right' if category == 'plant' else 'left',
                source=source.relative_to(ROOT).as_posix(), portrait=portrait.relative_to(CATALOG).as_posix())


def marigold_action(idle, coin_path):
    with Image.open(coin_path) as image:
        coin = image.convert('RGBA')
    coin.thumbnail((24, 24), Image.Resampling.LANCZOS)
    frames = []
    for n in range(20):
        t = n / 19
        energy = math.sin(math.pi * t)
        frame = idle[n % len(idle)].copy()
        token = coin.copy()
        token.putalpha(coin.getchannel('A').point(lambda a: round(a * energy)))
        frame.alpha_composite(token, (139 + round(10 * t), 56 - round(30 * t)))
        frames.append(frame)
    return frames, [48] * len(frames)


def stage_sprite(frame, height, max_width):
    sprite = frame.crop(frame.getbbox())
    scale = min(height / sprite.height, max_width / sprite.width)
    dims = (max(1, round(sprite.width * scale)), max(1, round(sprite.height * scale)))
    return sprite.resize(dims, Image.Resampling.LANCZOS)


def stage_boss(lower, upper, offset=0, lean=0):
    stage = canvas()
    legs = stage_sprite(lower, 72, 107)
    body = stage_sprite(upper, 69, 127)
    stage.alpha_composite(legs, (round(131 - legs.width / 2 + offset), FLOOR - legs.height))
    stage.alpha_composite(body, (round(117 - body.width / 2 + offset - 10 * lean), 13 - round(5 * lean)))
    return stage


def boss_phases(source, raw_idle, move, strike, exit_clip):
    upper, _, _ = native(source, 'head_idle')
    lower, idle_ms, _ = raw_idle
    idle = [stage_boss(frame, upper[i % len(upper)]) for i, frame in enumerate(lower)]
    move_frames, move_ms, _ = move
    travel = [stage_boss(frame, upper[i % len(upper)], offset=34 * (1 - i / (len(move_frames) - 1)))
              for i, frame in enumerate(move_frames)]
    hit_frames, contact_ms, _ = strike
    contact = [stage_boss(lower[i % len(lower)], frame, lean=math.sin(math.pi * i / (len(hit_frames) - 1)))
               for i, frame in enumerate(hit_frames)]
    departure, departure_ms = staged(exit_clip, .21)
    departure = [idle[0], *bridge(idle[0], departure[0]), *departure]
    departure_ms = [48] * 3 + departure_ms
    return (idle,idle_ms),(travel,move_ms),(contact,contact_ms),(departure,departure_ms)


def bobsled_motion(move, raw_idle):
    names = ('Zombie_bobsled_inside.png', 'Zombie_bobsled1.png')
    paths = [ORIGINAL.parent / 'images' / name for name in names]
    layers = []
    for path in paths:
        with Image.open(path) as image:
            layers.append(image.convert('RGBA').resize((170, 56), Image.Resampling.LANCZOS))
    frames, durations, _ = move
    riders = raw_idle[0]
    result = []
    for i, frame in enumerate(frames):
        tile = canvas()
        sway = round(2 * math.sin(math.tau * i / len(frames)))
        offset = (18, FLOOR - 53 + sway)
        tile.alpha_composite(layers[0], offset)
        for j, x in enumerate((90, 119, 148)):
            rider = stage_sprite(riders[(i + 4 * j) % len(riders)], 54, 40)
            tile.alpha_composite(rider, (x - rider.width // 2, FLOOR - 19 - rider.height + sway))
        tile.alpha_composite(layers[1], offset)
        pusher = stage_sprite(frame, 68, 51)
        tile.alpha_composite(pusher, (196 - pusher.width // 2, FLOOR - pusher.height))
        result.append(tile)
    return result, durations, paths


def vertically_travel(frames, starts_high):
    result = []
    for i, frame in enumerate(frames):
        t = i / (len(frames) - 1)
        shift = round(39 * ((1-t) if starts_high else t))
        tile = canvas()
        tile.alpha_composite(frame, (0, -shift))
        result.append(tile)
    return result


def add_plant(row, entries, atlases):
    slug, name, stem, label, marker, exit_type, color, height = row
    source = ORIGINAL / f'{stem}.reanim'
    raw_idle = native(source, 'idle')
    scale = height / raw_idle[2][3]
    idle, idle_ms = loop_join(*staged(raw_idle, scale))
    idle_pose = idle[0]
    dependencies = [source]
    if marker:
        attack, attack_ms = staged(native(source, marker), scale)
    else:
        coin = ORIGINAL / 'coin_gold2.png'
        attack, attack_ms = marigold_action(idle, coin)
        dependencies.append(coin)
    if slug == 'imitater':
        morph = PARTICLES / 'ImitaterMorph.xml'
        (puffs, _, _), sources = render_effect(morph, (140, 81), 76)
        reference = CLASSIC / 'Plants/Peashooter/0.gif'
        with Image.open(reference) as image:
            transformed = image.convert('RGBA')
        transformed = transformed.crop(transformed.getbbox())
        target = placed(transformed, (0, 0, *transformed.size), 82 / transformed.height)
        for i, frame in enumerate(attack):
            progress = i / (len(attack) - 1)
            mix = min(1, max(0, (progress - .57) / .28))
            frame = Image.blend(frame, target, mix)
            puff = puffs[min(len(puffs) - 1, round(i * (len(puffs) - 1) / (len(attack) - 1)))]
            frame.alpha_composite(puff.resize(SIZE, Image.Resampling.LANCZOS))
            attack[i] = frame
        dependencies.extend([morph, *sources, reference])
    attack = [idle_pose, *bridge(idle_pose, attack[0]), *attack, *bridge(attack[-1], idle_pose), idle_pose]
    attack_ms = [48] * 3 + attack_ms + [48] * 3
    sprite = idle_pose.crop(idle_pose.getbbox())
    plant = Plant('unused', name, stem, '', label, '', exit_type, color, height)
    exit_frames = departure_frames(plant, sprite, [], None)
    exit_frames[0] = idle_pose
    exit_frames[1:3] = bridge(idle_pose, exit_frames[3])
    clips = {
        'idle': (*stage_clip(idle, idle_ms), [source], dict(loop=True)),
        'attack': (*stage_clip(attack, attack_ms), dependencies, {}),
        'death': (*stage_clip(exit_frames), [source], dict(clearOnEnd=True)),
    }
    add_character('classic-' + slug, name, 'plant', source, clips,
                  dict(attack=label, death='退场'), entries, atlases)


def add_zombie(row, entries, atlases):
    slug, name, stem, walk, attack, death, walk_label, attack_label = row
    source = ORIGINAL / f'{stem}.reanim'
    exit_source = source if death else ORIGINAL / 'Zombie_charred_catapult.reanim'
    raw_idle = native(source, 'idle')
    move = native(source, walk)
    strike = native(source, attack)
    exit_clip = native(exit_source, death)
    # Preserve proportions across all four views. Long travel is fitted to the preview stage.
    longest = max(clip[2][2] for clip in (raw_idle, move, strike, exit_clip))
    tallest = max(clip[2][3] for clip in (raw_idle, move, strike, exit_clip))
    scale = min(88 / raw_idle[2][3], 225 / longest, 101 / tallest)
    idle, idle_ms = loop_join(*staged(raw_idle, scale))
    travel, travel_ms = staged(move, scale)
    contact, contact_ms = staged(strike, scale)
    departure, departure_ms = staged(exit_clip, scale)
    idle_sources = [source]
    motion_sources = [source]
    if slug == 'dr-zomboss':
        ((idle,idle_ms),(travel,travel_ms),(contact,contact_ms),(departure,departure_ms)) = boss_phases(
            source,raw_idle,move,strike,exit_clip)
        idle,idle_ms = loop_join(idle,idle_ms)
    if slug == 'bobsled-team':
        idle,idle_ms,dependencies = bobsled_motion(raw_idle,raw_idle)
        idle,idle_ms = loop_join(idle,idle_ms)
        idle_sources.extend(dependencies)
        travel,travel_ms,dependencies = bobsled_motion(move,raw_idle)
        motion_sources.extend(dependencies)
    if slug == 'bungee-zombie':
        travel = vertically_travel(travel, starts_high=True)
        departure = vertically_travel(departure, starts_high=False)
    repeats = slug not in ('dr-zomboss', 'bungee-zombie')
    if repeats:
        travel, travel_ms = loop_join(travel, travel_ms)
    if slug in ('bungee-zombie', 'balloon-zombie', 'bobsled-team'):
        # Join authored phase changes to the idle pose without abruptly replacing the silhouette.
        contact = [idle[0], *bridge(idle[0], contact[0]), *contact]
        contact_ms = [48] * 3 + contact_ms
    if slug == 'bungee-zombie':
        # The local timeline ends in a rope withdrawal rather than a floor collapse.
        departure = [idle[0], *bridge(idle[0], departure[0]), *departure]
        departure_ms = [48] * 3 + departure_ms
    departure, departure_ms = transparent_tail(departure, departure_ms)
    clips = {
        'idle': (*stage_clip(idle, idle_ms), idle_sources, dict(loop=True)),
        'walk': (*stage_clip(travel, travel_ms), motion_sources, dict(loop=repeats)),
        'attack': (*stage_clip(contact, contact_ms), [source], {}),
        'death': (*stage_clip(departure, departure_ms), [exit_source], dict(clearOnEnd=True)),
    }
    add_character('classic-' + slug, name, 'zombie', source, clips,
                  dict(walk=walk_label, attack=attack_label, death='撤离' if slug == 'bungee-zombie' else '死亡'),
                  entries, atlases)


def add_character(cid, name, category, source, clips, labels, entries, atlases):
    check(clips, cid)
    row = menu_entry(cid, name, category, source, clips['idle'][0][0])
    row['actionLabels'] = labels
    pack_character(row, clips, atlases, output_dir=OUTPUT, key_prefix='remaining')
    entries.append(row)
    print(f'{cid}: ' + ', '.join(f'{key}={len(clip[0])}' for key, clip in clips.items()))


def add_hypno_battle_clips(atlases):
    # Keep the menu's illustrative opponent off the real board.
    gif = CLASSIC / 'Plants/HypnoShroom/HypnoShroom.gif'
    frames, _, box = read_clip(gif)
    pose = frames[0].crop(box)
    action = []
    for n in range(14):
        energy = math.sin(math.pi * n / 13)
        size = (max(1, round(pose.width * (1 + .11 * energy))), max(1, round(pose.height * (1 - .10 * energy))))
        sprite = pose.resize(size, Image.Resampling.LANCZOS)
        stage = Image.new('RGBA', (pose.width + 12, pose.height))
        stage.alpha_composite(sprite, ((stage.width - size[0]) // 2, stage.height - size[1]))
        action.append(stage)
    particle = PARTICLES / 'MindControl.xml'
    (puffs, pace, _), _ = render_effect(particle, (140, 81), 100)
    solid = [i for i, puff in enumerate(puffs) if puff.getbbox()]
    puffs, pace = puffs[solid[0]:solid[-1] + 1], pace[solid[0]:solid[-1] + 1]
    for key, path, clip in [
        ('battle-classic-hypno-shroom-attack', gif, (action, [50]*len(action), (0, 0, *action[0].size))),
        ('battle-classic-hypno-shroom-death', particle, (puffs, pace, (0, 0, *puffs[0].size))),
    ]:
        atlases[key] = write_atlas(key, path, clip, output_dir=OUTPUT)


def main():
    OUTPUT.mkdir(exist_ok=True)
    char_path, atlas_path = (CATALOG / filename for filename in ('characters.json', 'atlases.json'))
    chars = json.loads(char_path.read_text(encoding='utf-8'))
    atlases = json.loads(atlas_path.read_text(encoding='utf-8'))
    prefix = OUTPUT.relative_to(CATALOG).as_posix() + '/'
    chars = [item for item in chars if not item['portrait'].startswith(prefix)]
    atlases = {key: item for key, item in atlases.items() if not item['file'].startswith(prefix)}
    for row in PLANTS:
        add_plant(row, chars, atlases)
    for row in ZOMBIES:
        add_zombie(row, chars, atlases)
    add_hypno_battle_clips(atlases)
    if len(chars) != len({item['id'] for item in chars}):
        raise ValueError('Duplicate character IDs')
    for path, data in ((char_path, chars), (atlas_path, atlases)):
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')


if __name__ == '__main__':
    main()

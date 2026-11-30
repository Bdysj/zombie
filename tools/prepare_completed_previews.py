"""Bake project-specific preview motions from the workspace's existing sprites."""

import hashlib
import json
import math
import random
from dataclasses import dataclass
from functools import cache

from PIL import Image, ImageDraw, ImageEnhance

from prepare_classic_zombie_previews import CATALOG, ROOT, read_clip
from prepare_reanim_previews import CLASSIC, ORIGINAL, card, render_clip


OUTPUT = CATALOG / 'completed-previews'
SIZE = (240, 136)
FLOOR = 106
CENTER = 116
STEP = 48


@dataclass(frozen=True)
class Plant:
    id: str
    name: str
    folder: str
    idle: str
    label: str
    action: str
    exit: str
    color: str
    height: int
    strength: int = 1
    native: tuple = ()
    damage: tuple = ()


PLANTS = (
    Plant('classic-blover', '三叶草', 'Blover', 'Blover.gif', '吹风', 'wind', 'wind', '#9cd65a', 77, 2, ('Blover', 'anim_blow')),
    Plant('classic-cactus', '仙人掌', 'Cactus', 'Cactus.gif', '发射尖刺', 'needle', 'needle', '#72a448', 82, 2, ('Cactus', 'anim_shooting')),
    Plant('classic-chomper', '大嘴花', 'Chomper', 'Chomper.gif', '啃咬', 'bite', 'fold', '#b26cd8', 88, 2),
    Plant('classic-flower-pot', '花盆', 'FlowerPot', 'FlowerPot.gif', '承载', 'support', 'shell', '#d88742', 49),
    Plant('bloom', '爆裂菇', 'FumeShroom', 'FumeShroom.gif', '喷雾', 'mist', 'mist', '#b371d3', 70, 3, ('FumeShroom', 'anim_shooting')),
    Plant('classic-garlic', '大蒜', 'Garlic', 'Garlic.gif', '驱赶', 'odor', 'skin', '#e7d9a3', 64, 2, damage=('Garlic_body2.gif','Garlic_body3.gif')),
    Plant('classic-gatling-pea', '机枪豌豆', 'GatlingPea', 'GatlingPea.gif', '四连射', 'pea', 'recoil', '#82ab62', 86, 4),
    Plant('classic-gloom-shroom', '忧郁菇', 'GloomShroom', 'GloomShroom.gif', '环形喷雾', 'ring', 'ring', '#a669bd', 67, 4, ('GloomShroom', 'anim_shooting')),
    Plant('classic-lily-pad', '睡莲', 'LilyPad', 'LilyPad.gif', '承载', 'support', 'sink', '#81cd49', 43, 2),
    Plant('pea', '豌豆射手', 'Peashooter', 'Peashooter.gif', '发射豌豆', 'pea', 'fold', '#90cf59', 87),
    Plant('classic-plantern', '路灯花', 'Plantern', 'Plantern.gif', '照明', 'light', 'light', '#f5d476', 81, 2),
    Plant('classic-puff-shroom', '小喷菇', 'PuffShroom', 'PuffShroom.gif', '喷射孢子', 'spore', 'mist', '#b990d8', 48, 1, ('PuffShroom', 'anim_shooting')),
    Plant('classic-pumpkin', '南瓜头', 'PumpkinHead', 'PumpkinHead.gif', '护壳', 'guard', 'shell', '#f4a33f', 67, 3, damage=('pumpkin_damage1.gif','Pumpkin_damage2.gif')),
    Plant('classic-repeater', '双发射手', 'Repeater', 'Repeater.gif', '双发豌豆', 'pea', 'recoil', '#8bd24a', 85, 2),
    Plant('classic-scaredy-shroom', '胆小菇', 'ScaredyShroom', 'ScaredyShroom.gif', '喷射孢子', 'spore', 'hide', '#be88d1', 73, 2, ('ScaredyShroom', 'anim_shooting')),
    Plant('classic-sea-shroom', '海蘑菇', 'SeaShroom', 'SeaShroom.gif', '喷射孢子', 'spore', 'sink', '#5fc5ae', 63, 3, ('SeaShroom', 'anim_shooting')),
    Plant('frost', '寒冰射手', 'SnowPea', 'SnowPea.gif', '发射寒冰豌豆', 'ice', 'ice', '#81dbf3', 85, 3),
    Plant('classic-spikerock', '地刺王', 'Spikerock', 'Spikerock.gif', '尖刺顶击', 'spikes', 'rock', '#b3b0b8', 53, 4, ('SpikeRock','anim_attack'), ('2.gif','3.gif')),
    Plant('classic-spikeweed', '地刺', 'Spikeweed', 'Spikeweed.gif', '尖刺顶击', 'spikes', 'needle', '#bc954c', 39, 3, ('Caltrop','anim_attack')),
    Plant('classic-split-pea', '裂荚射手', 'SplitPea', 'SplitPea.gif', '双向射击', 'split', 'split', '#9dd957', 79, 2),
    Plant('classic-starfruit', '杨桃', 'Starfruit', 'Starfruit.gif', '五向星弹', 'star', 'star', '#f5d958', 77, 3, ('Starfruit','anim_shoot')),
    Plant('classic-sunflower', '向日葵', 'SunFlower', 'SunFlower1.gif', '产出阳光', 'sun', 'sun', '#ffd35d', 84),
    Plant('classic-sun-shroom', '阳光菇', 'SunShroom', 'SunShroom.gif', '产出阳光', 'sun', 'sun', '#eeb449', 51),
    Plant('classic-tallnut', '高坚果', 'TallNut', 'TallNut.gif', '格挡', 'guard', 'rock', '#c89d5c', 94, 4, damage=('TallnutCracked1.gif','TallnutCracked2.gif')),
    Plant('classic-threepeater', '三线射手', 'Threepeater', 'Threepeater.gif', '三路发射', 'triple', 'split', '#76ba49', 89, 3),
    Plant('classic-torchwood', '火炬树桩', 'Torchwood', 'Torchwood.gif', '点燃豌豆', 'torch', 'embers', '#ffad51', 91, 4),
    Plant('classic-twin-sunflower', '双子向日葵', 'TwinSunflower', 'TwinSunflower1.gif', '产出双阳光', 'sun', 'sun', '#ffdb61', 88, 2),
    Plant('nut', '坚果守卫', 'WallNut', 'WallNut.gif', '格挡', 'guard', 'shell', '#cda057', 77, 2, damage=('Wallnut_cracked1.gif','Wallnut_cracked2.gif')),
)


def smooth(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


def canvas():
    return Image.new('RGBA', SIZE)


@cache
def first(path):
    with Image.open(path) as image:
        frame = image.convert('RGBA')
    return frame.crop(frame.getbbox())


def place(stage, sprite, x, floor, height, *, stretch=1, angle=0, opacity=1, max_width=170):
    if opacity <= 0 or height <= 0:
        return
    width = min(max_width, max(1, round(height * sprite.width / sprite.height * stretch)))
    stamp = sprite.resize((width, max(1, round(height))), Image.Resampling.LANCZOS)
    if angle:
        stamp = stamp.rotate(angle, expand=True, resample=Image.Resampling.BICUBIC)
    if opacity < 1:
        stamp.putalpha(stamp.getchannel('A').point(lambda a: round(a * opacity)))
    stage.alpha_composite(stamp, (round(x - stamp.width / 2), round(floor - stamp.height)))


def idle_stage(sprite, height, *, x=CENTER, max_width=128):
    stage = canvas()
    place(stage, sprite, x, FLOOR, height, max_width=max_width)
    return stage


def source_frames(path):
    frames, durations, box = read_clip(path)
    return [f.crop(box) for f in frames], durations


def light_ring(draw, x, y, radius, color, alpha, *, squash=1):
    if alpha > 0:
        draw.ellipse((x - radius, y - radius * squash, x + radius, y + radius * squash), outline=(*color, round(alpha)), width=2)


def rgb(color):
    return tuple(int(color[i:i + 2], 16) for i in (1, 3, 5))


def puff(draw, x, y, size, color, alpha):
    if alpha > 0:
        draw.ellipse((x - size, y - size, x + size, y + size), fill=(*color, round(alpha)))


def projectile_source(action):
    relative = {
        'pea': 'Plants/PB00.gif', 'split': 'Plants/PB00.gif', 'triple': 'Plants/PB00.gif',
        'ice': 'Plants/PB-10.gif', 'spore': 'Plants/ShroomBullet.gif',
        'star': 'Plants/Starfruit/Star.gif', 'sun': 'interface/Sun.gif',
    }.get(action)
    return CLASSIC / relative if relative else None


def projectiles(stage, plant, path, t, color):
    y = FLOOR - int(plant.height * .62)
    if plant.action == 'sun':
        for i in range(plant.strength):
            u = smooth((t - .18 - i * .07) / .65)
            place(stage, first(path), CENTER + 33 + i * 24 * u, 68 - 32 * u, 13 + 17 * u,
                  opacity=smooth(u * 6) * (1 - smooth((u - .72) / .28)))
        return
    vectors = {'split': [(-1, 0), (1, 0)], 'triple': [(1, -24), (1, 0), (1, 24)],
               'star': [(-1, -33), (-1, 30), (1, -34), (1, 31), (1, 1)]}.get(plant.action, [(1, 0)])
    count = plant.strength if plant.action == 'pea' else 1
    for i in range(count):
        u = (t - .28 - i * .085) / .42
        if not 0 < u < 1:
            continue
        alpha = min(1, u * 12, (1 - u) * 8)
        for direction, rise in vectors:
            px = CENTER + direction * (19 + 79 * u)
            py = y + rise * u
            if path:
                place(stage, first(path), px, py + 7, 16 if plant.action == 'star' else 12, opacity=alpha)
            else:
                draw = ImageDraw.Draw(stage)
                draw.line((px - direction * 12, py, px, py - 2), fill=(*color, round(255 * alpha)), width=3)


def attack_frames(plant, initial, native, damage, *, body_only=False):
    basic = idle_stage(initial, plant.height)
    color = rgb(plant.color)
    shot_path = projectile_source(plant.action)
    prop = CLASSIC / 'Plants/Peashooter/0.gif'
    pea = CLASSIC / 'Plants/PB00.gif'
    fire_pea = CLASSIC / 'Plants/PB10.gif'
    frames = []
    for n in range(24):
        t = n / 23
        energy = math.sin(math.pi * t) ** 2
        source = native[min(len(native) - 1, int(t * len(native)))] if native else initial
        x = CENTER + (11 if plant.action == 'bite' else -3) * energy
        stage = canvas()
        if plant.action == 'support' and not body_only:
            place(stage, first(prop), CENTER, FLOOR - plant.height * .55, 54,
                  opacity=smooth((t - .1) / .23) * (1 - smooth((t - .74) / .26)))
        if damage and plant.action in ('guard', 'odor'):
            wound = smooth((t - .24) / .08) * (1 - smooth((t - .58) / .22))
            stage.alpha_composite(Image.blend(basic, idle_stage(damage[0], plant.height), wound))
        else:
            place(stage, source, x, FLOOR, plant.height * (1 - .06 * energy),
                  stretch=1 + .09 * energy, max_width=128)
        blend = min(smooth(t / .16), smooth((1 - t) / .18))
        if body_only:
            frames.append(Image.blend(basic, stage, blend))
            continue
        if plant.action in ('pea', 'ice', 'split', 'triple', 'star', 'sun', 'needle', 'spore'):
            projectiles(stage, plant, shot_path, t, color)
        elif plant.action == 'torch':
            u = (t - .12) / .76
            if 0 < u < 1:
                place(stage, first(pea if u < .5 else fire_pea), 34 + 170 * u, 55, 14,
                      opacity=min(1, 8 * u, 8 * (1 - u)))
                light_ring(ImageDraw.Draw(stage), CENTER, 54, 9 + 12 * energy, color, 180 * energy)
        else:
            effect = canvas()
            draw = ImageDraw.Draw(effect)
            if plant.action in ('wind', 'mist', 'ring', 'light', 'odor'):
                for i in range(5 + plant.strength * 2):
                    a = i * math.tau / (5 + plant.strength * 2)
                    u = (t * 1.7 + i * .13) % 1
                    px = CENTER + (34 if plant.action == 'mist' else 0) + math.cos(a) * (16 + 46 * u)
                    py = FLOOR - plant.height * .6 + math.sin(a) * (8 + 23 * u)
                    if plant.action == 'wind':
                        draw.arc((px - 11, py - 5, px + 14, py + 5), 205, 335, fill=(*color, round(210 * energy)), width=2)
                    else:
                        puff(draw, px, py, 3 + u * (8 if plant.action in ('mist', 'ring') else 3), color, 165 * energy * (1 - u))
            elif plant.action in ('guard', 'spikes'):
                light_ring(draw, CENTER + 17, FLOOR - plant.height / 3, 9 + 18 * energy, color, 190 * energy, squash=.55)
            stage.alpha_composite(effect)
        # Match both boundaries to the displayed idle pose so a replay never jumps.
        frames.append(Image.blend(basic, stage, blend))
    return frames


def debris(draw, particles, plant, t, color):
    fade = 1 - smooth((t - .52) / .48)
    for i, (a, speed, size, offset) in enumerate(particles):
        u = t - offset
        if u <= 0:
            continue
        alpha = round(240 * fade * smooth(u / .16))
        family = plant.exit
        x = CENTER + math.cos(a) * speed * u
        y = FLOOR - plant.height * .48 + math.sin(a) * speed * .56 * u
        if family in ('mist', 'ring', 'sun', 'light', 'embers', 'wind', 'hide'):
            y -= (23 if family != 'hide' else 10) * u
            x += (34 if family == 'wind' else 0) * u
            if family in ('light','sun'):
                draw.line((x - size, y, x + size, y), fill=(*color, alpha), width=2)
                draw.line((x, y - size, x, y + size), fill=(*color, alpha), width=2)
            elif family in ('wind', 'embers'):
                draw.line((x - size, y + size, x + size, y - size), fill=(*color, alpha), width=2)
                puff(draw, x + size, y - size, size * .42, color, alpha)
            else:
                puff(draw, x, y, size * (1 + .8 * u), color, alpha * .55)
        else:
            y += (21 if family in ('sink','ice') else 43) * u * u
            if family == 'sink':
                light_ring(draw, x, y, size, color, alpha)
            else:
                a += u * ((i % 3) - 1) * 4
                if family == 'star':
                    radii = [size, size * .44] * 5
                elif family in ('shell', 'rock', 'ice'):
                    radii = [size, size * .68, size * .85, size * .44]
                elif family in ('needle', 'skin'):
                    radii = [size * 1.8, size * .3, size * .65, size * .31]
                else:
                    radii = [size * 1.3, size * .62, size * .55, size * .72]
                points = [(x + math.cos(a + k * math.tau / len(radii)) * radius,
                           y + math.sin(a + k * math.tau / len(radii)) * radius)
                          for k, radius in enumerate(radii)]
                draw.polygon(points, fill=(*color, alpha))


def departure_frames(plant, initial, damage, hide):
    rng = random.Random(plant.folder)
    count = 7 + 4 * plant.strength
    color = rgb(plant.color)
    particles = [(rng.uniform(0, math.tau), rng.uniform(23, 93), rng.uniform(2.0, 5.5), rng.uniform(.08, .34)) for _ in range(count)]
    basic = idle_stage(initial, plant.height)
    frames = []
    for n in range(26):
        t = n / 25
        if n == 0:
            frames.append(basic)
            continue
        stage = canvas()
        body = canvas()
        progress = smooth((t - .05) / .82)
        sink = plant.exit in ('sink', 'needle', 'rock', 'hide')
        tilt = {'wind': 21, 'skin': -8, 'shell': 10, 'rock': -4, 'fold': 29,
                'recoil': -17, 'split': 13, 'star': -37, 'light': 12}.get(plant.exit, 4)
        if damage:
            sprite = Image.blend(
                idle_stage(initial if t < .29 else damage[0], plant.height),
                idle_stage(damage[0] if t < .29 else damage[-1], plant.height),
                smooth(t / .29 if t < .29 else (t - .29) / .21),
            )
            source = sprite.crop(sprite.getbbox())
        else:
            source = initial
        destination = FLOOR + ((13 if plant.exit == 'sink' else 5) * progress if sink else 0)
        alpha = 1 - smooth((t - .37) / .55)
        if plant.exit == 'embers' and t > .35:
            dwindling_fire = 1 - smooth((t - .35) / .34)
            place(body, initial, CENTER, destination, plant.height * (1 - .57 * progress),
                  opacity=dwindling_fire, max_width=128)
            source = first(ORIGINAL / 'Torchwood_body.png')
            place(body, source, CENTER, destination, plant.height * .49 * (1 - .34 * progress),
                  opacity=(1 - dwindling_fire) * (1 - smooth((t - .66) / .3)), max_width=128)
        elif hide is not None:
            hidden = smooth((t - .12) / .29)
            place(body, source, CENTER, destination, plant.height * (1 - .58 * hidden),
                  opacity=(1 - hidden) * alpha, max_width=128)
            place(body, hide, CENTER, destination, plant.height * .49 * (1 - .65 * progress),
                  opacity=hidden * alpha, max_width=128)
        else:
            if plant.exit == 'light':
                source = ImageEnhance.Brightness(source).enhance(1 - .72 * progress)
            place(body, source, CENTER + (5 if plant.exit == 'wind' else 0) * progress, destination,
                  plant.height * (1 - (.84 if sink else .65) * progress),
                  stretch=1 + (.23 if sink else -.16) * progress, angle=tilt * progress,
                  opacity=alpha, max_width=128)
        stage.alpha_composite(body)
        effect = canvas()
        draw = ImageDraw.Draw(effect)
        if plant.exit in ('sink', 'ring', 'light', 'wind', 'star'):
            radius = 2 + 51 * progress
            light_ring(draw, CENTER, FLOOR if sink else FLOOR - plant.height * .4,
                       radius, color, 190 * math.sin(math.pi * t), squash=.36 if sink else .62)
        debris(draw, particles, plant, t, color)
        stage.alpha_composite(effect)
        frames.append(stage)
    return frames


def stage_clip(frames, durations=None):
    return frames, durations or [STEP] * len(frames)


def plant_clips(plant):
    folder = CLASSIC / 'Plants' / plant.folder
    idle_path = folder / plant.idle
    idle, durations = source_frames(idle_path)
    if plant.folder == 'LilyPad':
        # Keep all three source poses and spread the water movement across the preview loop.
        durations = [460, 330, 330]
    staged_idle = [idle_stage(sprite, plant.height) for sprite in idle]
    action_sources = [idle_path]
    exit_sources = [idle_path]
    native = ()
    if plant.native:
        filename, marker = plant.native
        path = ORIGINAL / f'{filename}.reanim'
        native = render_clip(path, marker)[0][0]
        action_sources.append(path)
    elif plant.action == 'bite':
        path = folder / 'ChomperAttack.gif'
        native = source_frames(path)[0]
        action_sources.append(path)
    damage_paths = [folder / name for name in plant.damage]
    damage = [first(path) for path in damage_paths]
    if plant.action in ('guard', 'odor'):
        action_sources.extend(damage_paths)
    battle_sources = action_sources.copy()
    exit_sources.extend(damage_paths)
    shot_path = projectile_source(plant.action)
    if shot_path:
        action_sources.append(shot_path)
    if plant.action == 'support':
        action_sources.append(CLASSIC / 'Plants/Peashooter/0.gif')
    if plant.action == 'torch':
        action_sources.extend([CLASSIC / 'Plants/PB00.gif', CLASSIC / 'Plants/PB10.gif'])
    if plant.exit == 'embers':
        exit_sources.append(ORIGINAL / 'Torchwood_body.png')
    hide = None
    if plant.exit == 'hide':
        shed = folder / 'ScaredyShroomCry.gif'
        hide = first(shed)
        exit_sources.append(shed)
    action_options = dict(nextAction='death') if plant.exit == 'wind' else {}
    clips = {
        'idle': (*stage_clip(staged_idle, durations), [idle_path], dict(loop=True)),
        'attack': (*stage_clip(attack_frames(plant, idle[0], native, damage)), action_sources, action_options),
        'death': (*stage_clip(departure_frames(plant, idle[0], damage, hide)), exit_sources, dict(clearOnEnd=True)),
    }
    # Present actual projectiles and targets in battle with the same underlying body poses.
    if plant.action in ('support', 'pea', 'ice', 'split', 'triple', 'star', 'sun', 'needle', 'spore', 'torch'):
        clips['battle-attack'] = (*stage_clip(attack_frames(plant, idle[0], native, damage, body_only=True)), battle_sources, {})
    if hide is not None:
        hidden = idle_stage(hide, plant.height * .55)
        clips['hide'] = (*stage_clip([hidden], [1000]), [shed], dict(loop=True))
    return folder, clips


def imp_clips(folder):
    source = folder / '0.gif'
    pose = first(source)
    frames = []
    for n in range(28):
        angle = math.tau * n / 28
        stage = canvas()
        # Feet share the same ground anchor throughout the breath and the small head nod.
        place(stage, pose, CENTER, FLOOR, 78 * (1 + .043 * math.sin(angle)),
              stretch=1 - .07 * math.sin(angle), angle=1.5 * math.sin(angle))
        frames.append(stage)
    return (*stage_clip(frames), [source], dict(loop=True))


def crush_frames(drive, target, settled):
    frames = []
    contact = .33
    target_x = 105
    for n in range(28):
        t = n / 27
        stage = canvas()
        x = 200 - (200 - CENTER) * t
        press = smooth((t - contact) / .18)
        if press < 1:
            place(stage, target, target_x, FLOOR + 1, 40 * (1 - .85 * press),
                  stretch=1 + .64 * press, opacity=1 - smooth((press - .58) / .42))
        place(stage, drive[n % len(drive)], x, FLOOR, 78, max_width=137,
              angle=-3.5 * math.sin(math.pi * press))
        ring = canvas()
        draw = ImageDraw.Draw(ring)
        if contact < t < contact + .46:
            u = (t - contact) / .46
            light_ring(draw, target_x, FLOOR + 2, 4 + 32 * u, (170, 222, 238), 230 * (1 - u), squash=.24)
            for i in range(9):
                side = (-1) ** i
                px = target_x + side * (6 + (16 + 4 * i) * u)
                py = FLOOR - math.sin(math.pi * u) * (7 + 2.2 * i)
                draw.polygon((px, py - 4, px + 3, py + 1, px - 3, py + 3), fill=(202, 234, 243, round(215 * (1 - u))))
        stage.alpha_composite(ring)
        frames.append(Image.blend(stage, settled, smooth((t - .83) / .17)))
    return frames


def zombie_clips(folder, *, imp):
    walk_path = folder / ('1.gif' if imp else '2.gif')
    walk, durations = source_frames(walk_path)
    height, width = (78, 115) if imp else (79, 137)
    staged = lambda frames: [idle_stage(f, height, max_width=width) for f in frames]
    if imp:
        idle = imp_clips(folder)
        attack_path = folder / 'Attack.gif'
        attack, times = source_frames(attack_path)
        attack = (*stage_clip(staged(attack), times), [attack_path], {})
        death_path = folder / 'Die.gif'
    else:
        idle_path = folder / '1.gif'
        still, times = source_frames(idle_path)
        staged_idle = staged(still)
        idle = (*stage_clip(staged_idle, times), [idle_path], dict(loop=True))
        target = CLASSIC / 'Plants/Peashooter/0.gif'
        attack = (*stage_clip(crush_frames(walk, first(target), staged_idle[0])), [walk_path, target, idle_path], {})
        death_path = folder / 'BoomDie.gif'
    death, times = source_frames(death_path)
    return {
        'idle': idle,
        'walk': (*stage_clip(staged(walk), durations), [walk_path], dict(loop=True)),
        'attack': attack,
        'death': (*stage_clip(staged(death), times), [death_path], {}),
    }


@cache
def provenance(path):
    return path.relative_to(ROOT).as_posix(), hashlib.sha256(path.read_bytes()).hexdigest()


def pack_character(character, clips, atlases, *, output_dir=OUTPUT, key_prefix='completed'):
    if character['category'] == 'plant':
        idle = clips['idle'][0][0].tobytes()
        attack = clips['attack'][0]
        departure = clips['death'][0]
        if any(frame.tobytes() != idle for frame in (attack[0], attack[-1], departure[0])) or departure[-1].getbbox():
            raise ValueError(f'Discontinuous pose or incomplete departure for {character["id"]}')
    width, height = SIZE
    count = sum(len(frames) for frames, _, _, _ in clips.values())
    cols = min(8, math.ceil(math.sqrt(count)))
    rows = math.ceil(count / cols)
    pad = 2
    cell_w, cell_h = width + 2 * pad, height + 2 * pad
    atlas = Image.new('RGBA', (cols * cell_w, rows * cell_h))
    output = output_dir / f'{character["id"]}-atlas.png'
    first_frame = 0
    for action, (frames, durations, sources, opts) in clips.items():
        if (action != 'hide' and len({frame.tobytes() for frame in frames}) < 2) or not all(durations):
            raise ValueError(f'Unusable clip {character["id"]}/{action}')
        for index, frame in enumerate(frames, first_frame):
            atlas.alpha_composite(frame, (index % cols * cell_w + pad, index // cols * cell_h + pad))
        path, digest = provenance(sources[0])
        key = f'{key_prefix}-{character["id"]}-{action}'
        metadata = dict(file=output.relative_to(CATALOG).as_posix(), cols=cols, rows=rows,
                        width=width, height=height, cellWidth=cell_w, cellHeight=cell_h, padding=pad,
                        firstFrame=first_frame, frameCount=len(frames), durations=durations,
                        totalMs=sum(durations), loop=False, origin='derived', source=path, sourceSha256=digest)
        if len(sources) > 1:
            metadata['additionalSources'] = [dict(path=p, sha256=h) for p, h in map(provenance, sources[1:])]
        atlases[key] = metadata | opts
        if action not in ('battle-attack', 'hide'):
            character['clips'][action] = key
        first_frame += len(frames)
    atlas.save(output, optimize=True)


def main():
    char_path, atlas_path = (CATALOG / name for name in ('characters.json', 'atlases.json'))
    characters = json.loads(char_path.read_text(encoding='utf-8'))
    atlases = json.loads(atlas_path.read_text(encoding='utf-8'))
    characters = [item for item in characters if not item['portrait'].startswith('completed-previews/')]
    atlases = {key: clip for key, clip in atlases.items() if not clip['file'].startswith('completed-previews/')}
    OUTPUT.mkdir(exist_ok=True)
    for plant in PLANTS:
        folder, clips = plant_clips(plant)
        character = card(plant.id, plant.name, folder, 'plant', folder, output_dir=OUTPUT)
        character['actionLabels'] = dict(attack=plant.label, death='退场')
        pack_character(character, clips, atlases)
        characters.append(character)
    for character_id, name, folder_name, imp in (
        ('classic-imp', '小鬼僵尸', 'Imp', True), ('classic-zomboni', '冰车僵尸', 'Zomboni', False),
    ):
        folder = CLASSIC / 'Zombies' / folder_name
        character = card(character_id, name, folder, 'zombie', folder, output_dir=OUTPUT)
        if not imp:
            character['actionLabels'] = dict(walk='行驶', attack='碾压')
        pack_character(character, zombie_clips(folder, imp=imp), atlases)
        characters.append(character)
    if len({c['id'] for c in characters}) != len(characters):
        raise ValueError('Duplicate preview character IDs')
    for path, data in ((char_path, characters), (atlas_path, atlases)):
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')


if __name__ == '__main__':
    main()

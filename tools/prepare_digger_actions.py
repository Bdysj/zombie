"""Build the miner's authored tunnel poses and no-pickaxe battle frames."""
import json

from prepare_completed_previews import pack_character
from prepare_remaining_previews import native, staged
from prepare_reanim_previews import CATALOG, ORIGINAL, render_clip


def main():
    source = ORIGINAL / 'Zombie_digger.reanim'
    atlas_path = CATALOG / 'atlases.json'
    atlases = json.loads(atlas_path.read_text(encoding='utf-8'))
    idle = native(source, 'idle')
    scale = 88 / idle[2][3]
    clips = {}
    for action in ('dig', 'drill', 'landing', 'dizzy', 'idle', 'walk', 'eat', 'death'):
        if action in ('dig', 'drill', 'landing', 'dizzy'):
            raw = native(source, action)
            key = action
        else:
            raw, _ = render_clip(source, f'anim_{action}', omit_tracks={'Zombie_digger_pickaxe'})
            key = 'bare-' + action
        frames, durations = staged(raw, scale)
        clips[key] = frames, durations, [source], dict(loop=action in ('idle', 'walk', 'drill'))
    hand_tracks = {
        'Zombie_digger_pickaxe', 'Zombie_digger_innerarm_lower', 'Zombie_digger_innerarm_upper',
        'Zombie_digger_innerarm_hand', 'Zombie_outerarm_hand', 'Zombie_outerarm_lower',
        'Zombie_digger_outerarm_upper',
    }
    gripping, _ = render_clip(source, 'anim_idle', omit_tracks=hand_tracks)
    frames, durations = staged(gripping, scale)
    clips['grip'] = frames, durations, [source], dict(loop=True)
    card = dict(category='zombie', id='digger-actions', clips={})
    pack_character(card, clips, atlases, output_dir=CATALOG / 'remaining-previews', key_prefix='battle')
    atlas_path.write_text(json.dumps(atlases, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()

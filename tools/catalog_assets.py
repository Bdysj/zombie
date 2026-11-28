#!/usr/bin/env python3
"""Rebuild a local, provenance-preserving PvZ1 asset catalog. No network."""
from pathlib import Path
from collections import Counter
import hashlib
import json
from asset_metadata import image_info, resource_map, animation_info
from character_defs import PLANTS, ZOMBIES, SPECIALS, SHARED

ROOT=Path(__file__).resolve().parents[1]
BASE=ROOT/'assets/pvz1'
CAT=BASE/'catalog'
CAT.mkdir(exist_ok=True)
acquisition=json.loads((BASE/'acquisition.json').read_text())
assets=acquisition['assets']
errors=[]
warnings=[]
for a in assets:
    b=(ROOT/a['path']).read_bytes()
    if hashlib.sha256(b).hexdigest()!=a['sha256']:
        errors.append(dict(path=a['path'],error='SHA256 mismatch'))
    actual=('.png' if b.startswith(b'\x89PNG\r\n\x1a\n') else '.gif' if b[:6] in (b'GIF87a',b'GIF89a') else '.jpg' if b.startswith(b'\xff\xd8') else '.psd' if b.startswith(b'8BPS') else a['extension'])
    a['detected_format']=actual
    if actual!=a['extension']:
        warnings.append(dict(path=a['path'],declared=a['extension'],actual=actual))
    try:a.update(image_info(b,actual))
    except Exception as e:errors.append(dict(path=a['path'],error=str(e)))
    a['usage_class']='reference_only_no_separate_project_reuse' if a['source_id']=='web-extended' else 'third_party_rights_not_cleared'
case_paths={a['path'].casefold():a['path'] for a in assets}
resources=resource_map(BASE/'raw/original/properties/resources.xml',case_paths)
animations=[]
for a in assets:
    if a['extension']=='.reanim':
        try:animations.append(animation_info(ROOT/a['path'],a['path'],resources))
        except Exception as e:errors.append(dict(path=a['path'],error='Reanim: '+str(e)))
anim_map={a['name'].casefold():a for a in animations}

def character(line,kind):
    id_,zh,en,alias_text,stem_text=line.split('|')
    aliases=[x.casefold() for x in alias_text.split(',') if x]
    stems=stem_text.split(',')
    category='Plants' if kind=='plant' or (kind=='special' and not ('zombie' in id_ or 'gargantuar' in id_)) else 'Zombies'
    files=[];cards=[]
    for a in assets:
        if a['source_id']=='original':continue
        p=a['original_path'].split('/')
        if 'images' not in p:continue
        p=p[p.index('images')+1:]
        if len(p)>=3 and p[0]==category and p[1].casefold() in aliases:files.append(a)
        if len(p)==3 and p[:2]==['Card',category] and Path(p[2]).stem.casefold() in aliases:cards.append(a['path'])
    if id_ in ('explode-o-nut','giant-wall-nut'):
        key='boomwallnut' if id_=='explode-o-nut' else 'hugewallnut'
        files.extend(a for a in assets if a['source_id']!='original' and key in Path(a['path']).stem.casefold() and '/Card/' not in a['path'])
    raw=[anim_map[(s+'.reanim').casefold()] for s in stems if (s+'.reanim').casefold() in anim_map]
    missing=[s for s in stems if (s+'.reanim').casefold() not in anim_map]
    if missing:errors.append(dict(character=id_,missing_reanim=missing))
    parts={r['path'] for a in raw for r in a['image_refs'] if r['path']}
    prefixes=[s.casefold()+'_' for s in stems]
    prefixes+=dict([
        ('conehead-zombie',['zombie_cone']),('buckethead-zombie',['zombie_bucket']),
        ('screen-door-zombie',['zombie_screendoor','zombie_innerarm_screendoor','zombie_outerarm_screendoor']),
        ('flag-zombie',['zombie_flag']),('ducky-tube-zombie',['zombie_ducky']),
        ('repeater',['repeater_'])]).get(id_,[])
    for a in assets:
        if a['source_id']=='original' and a['extension'] in ('.png','.jpg') and any(Path(a['path']).stem.casefold().startswith(p) for p in prefixes):parts.add(a['path'])
    main=[a for a in files if a['source_id']!='web-extended']
    refs=[a['path'] for a in files if a['source_id']=='web-extended']
    gifs=[a for a in main if a['detected_format']=='.gif' and a.get('frame_count',0)>1]
    gifs.sort(key=lambda a:(Path(a['path']).stem.casefold() not in aliases,any(w in Path(a['path']).stem.casefold() for w in ('attack','die','lost','head','sleep','boom')),a['path']))
    poster=next((a['path'] for a in main if Path(a['path']).name=='0.gif'),None)
    if not poster:poster=next((p for p in cards if '/web-classic/' in p),None)
    note='共用基础 reanim；头部、装备或水中状态需要按原版规则切换/替换，不能仅加载基础时间轴就视为完整独立角色。' if id_ in SHARED else ''
    if kind=='special':note='特殊角色/变体：提供原材料与基础动画引用；缩放、颜色、附件及装备规则未合成为独立动效。'
    return dict(id=id_,kind=kind,name_zh=zh,name_en=en,folder_aliases=aliases,
        original_animations=[a['path'] for a in raw],part_images=sorted(parts),
        character_files=sorted({a['path'] for a in main}),reference_only_files=refs,cards=cards,
        animated_gifs=[dict(path=a['path'],frame_count=a['frame_count'],duration_ms=a['duration_ms']) for a in gifs],
        poster=poster,preview_gif=gifs[0]['path'] if gifs else None,
        animation_delivery='gif_and_reanim' if gifs else 'reanim_requires_player',note=note)

characters=[character(l,k) for k,text in [('plant',PLANTS),('zombie',ZOMBIES),('special',SPECIALS)] for l in text.splitlines()]
assert sum(c['kind']=='plant' for c in characters)==49
assert sum(c['kind']=='zombie' for c in characters)==26
assert len({c['id'] for c in characters})==len(characters)
reference_groups=[]
for category,kind in [('Plants','plant'),('Zombies','zombie')]:
    known={a for c in characters if c['kind']==kind for a in c['folder_aliases']}
    groups={}
    for a in assets:
        p=a['original_path'].split('/')
        if a['source_id']=='web-extended' and len(p)>=4 and p[:2]==['images',category] and p[2].casefold() not in known:groups.setdefault(p[2],[]).append(a['path'])
    reference_groups.extend(dict(category=category,folder=k,files=v,status='fan_variant_or_unverified_reference_only') for k,v in sorted(groups.items()))
stats=dict(acquisition['stats'])
stats.update(detected_image_formats=dict(Counter(a['detected_format'] for a in assets if a['detected_format'] in ('.png','.jpg','.gif','.psd'))),format_mismatches=len(warnings),plants=49,zombies=26,special_variants=sum(c['kind']=='special' for c in characters),
    animated_gif_files=sum(a['detected_format']=='.gif' and a.get('frame_count',0)>1 for a in assets),
    single_frame_gifs=sum(a['detected_format']=='.gif' and a.get('frame_count',0)==1 for a in assets),
    original_animation_files=len(animations),plants_with_classic_gif=sum(c['kind']=='plant' and bool(c['preview_gif']) for c in characters),
    zombies_with_classic_gif=sum(c['kind']=='zombie' and bool(c['preview_gif']) for c in characters),
    mapped_almanac_characters=sum(c['kind']!='special' and bool(c['original_animations']) for c in characters),
    original_animation_unresolved_refs=sum(len(a['unresolved_image_ids']) for a in animations))
report=dict(stats=stats,errors=errors,format_warnings=warnings,reanim_only_characters=[c['name_zh'] for c in characters if c['kind']!='special' and not c['preview_gif']],
    animations_with_unresolved_images=[dict(path=a['path'],missing=a['unresolved_image_ids']) for a in animations if a['unresolved_image_ids']],
    validation_scope='All asset hashes; image headers; GIF structure/timing; all reanim XML; character mappings and image references. Pixel decoding and runtime playback not tested.')
def save(name,obj):
    (CAT/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
save('assets.json',assets)
save('animations.json',animations)
save('resource-map.json',resources)
save('characters.json',dict(scope='PvZ1 PC/macOS: 49 plants, 26 zombies, special variants separately indexed',characters=characters,reference_only_groups=reference_groups))
save('validation.json',report)
from catalog_report import write_report
write_report(ROOT,BASE,acquisition,characters,stats,reference_groups,report)
print(json.dumps(dict(stats=stats,errors=errors,reanim_only_characters=report['reanim_only_characters'],unresolved_examples=report['animations_with_unresolved_images'][:8]),ensure_ascii=False,indent=2))

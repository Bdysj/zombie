"""Write human-readable documentation for the collected asset catalog."""
from pathlib import Path

def write_report(root,base,acquisition,characters,stats,groups,report):
    lines=['# 植物大战僵尸初代素材库','',
        '范围：初代 PC/macOS 的 49 种图鉴植物、26 种图鉴僵尸，以及另列的特殊角色/变体。不是全系列素材全集；二代、三代、花园战争及所有平台独有角色未纳入本次范围。','',
        '## 已收集','',
        f"- 原始文件 {stats['logical_files']:,} 个，逻辑大小 {stats['logical_bytes']/1e6:.1f} MB；相同内容用硬链接节省磁盘空间。",
        f"- PNG {stats['detected_image_formats']['.png']}、JPG {stats['detected_image_formats']['.jpg']}、PSD {stats['detected_image_formats']['.psd']} 个。",
        f"- GIF {stats['detected_image_formats']['.gif']} 个，其中多帧动画 {stats['animated_gif_files']} 个，单帧图片 {stats['single_frame_gifs']} 个。",
        f"- 原版 reanim 时间轴 {stats['original_animation_files']} 个；图鉴角色时间轴映射 {stats['mapped_almanac_characters']}/75。部分角色共用基础时间轴，需要装备替换等规则。",
        f"- 经典网页 GIF 覆盖植物 {stats['plants_with_classic_gif']}/49、僵尸 {stats['zombies_with_classic_gif']}/26；参考包不计入此覆盖数。",
        '- 同时保留了卡片、背景、子弹、水花、爆炸/烟雾/冰冻等效果图片和粒子定义。未下载音频、可执行文件或第三方游戏代码。','',
        f"- 上述图片格式按文件头统计；有 {stats['format_mismatches']} 个原文件的扩展名与实际格式不符，保留原文件名并在索引标注 detected_format。",'',
        '## 文件入口','',
        '- [角色索引](catalog/characters.json)：中英文名、GIF、拆件、时间轴、卡片及仅供参考文件。',
        '- [动画索引](catalog/animations.json)：帧率、轨道、动作区间、图片依赖。',
        '- [全部文件](catalog/assets.json)：尺寸、帧数、逐帧时长、SHA256、原始下载链接和使用限制分类。',
        '- [下载溯源](acquisition.json)：来源、固定提交、压缩包校验值。',
        '- [校验报告](catalog/validation.json)：覆盖范围、错误和未解析图片引用。','',
        '## 原文件组织','',
        '- raw/original/reanim/：原版角色的头、嘴、手臂、腿、装备等拆件及原始动画时间轴。',
        '- raw/original/images/：场景、界面、子弹、卡片等图片。',
        '- raw/original/particles/：粒子效果定义。',
        '- raw/original/properties/resources.xml：IMAGE_* 资源 ID 到图片的映射。',
        '- raw/web-classic/663/images/Plants/、Zombies/：经典网页 GIF，保留原文件名。',
        '- raw/web-classic/663/images/Card/：植物和僵尸卡片。部分 PNG 是上下排列的两种卡片状态，不能当成独立角色立绘。',
        '- raw/web-extended/：江南网页项目的补充动效与同人分组；许可限制单独拆分用于其他项目，只作参考。','',
        '## 接入 three.js 与合成新角色','',
        'GIF 保留用于直接预览及后续解帧。TextureLoader 不会自动播放 GIF；需要转为 PNG 序列或图集，并按逐帧时长驱动纹理。','',
        '.reanim 是 2D 部件时间轴，不是可直接导入 three.js 的 GLB、Spine 或 3D 骨骼文件。原始数据完整保留；播放器需处理稀疏数值继承、变换、透明度、图层、附件、动作区间和装备替换。','',
        '合成新角色时，可从 original/reanim 的拆件入手。此处特殊变体列出的是原材料及基础时间轴；没有将颜色、缩放、附件等规则烘焙成独立动画。','',
        '## 来源与许可','']
    for s in acquisition['sources']:
        lines.append(f"- [{s['id']}]({s['repository']})：固定提交 `{s['commit']}`，{s['downloaded_files']} 个文件。")
    lines += ['',
        '原作美术、角色和品牌的权利未因公开下载而转移。本次没有取得 EA/PopCap 的商业使用授权。各来源的原始 README/LICENSE 均保留。','',
        'original 未发现独立 LICENSE。web-classic 提供 MIT 模板（年份/版权人为空），README 同时有学习研究及版权注意事项；不能据此确认原版美术可商用。','',
        'web-extended 的长江开源协议第三版限制盈利用途、要求保留作者等信息，并明确禁止单独拆分作品的局部用于其他项目。因此该包只列为参考，没有当作新游戏可直接复用的已授权素材。','',
        '## 图鉴清单','',
        '下表 GIF 只使用 web-classic 的多帧素材。没有经典 GIF 的角色有原版 reanim/拆件，但需要播放器才能播放。','']
    for kind,title in [('plant','植物（49）'),('zombie','僵尸（26）'),('special',f"特殊角色/变体（{stats['special_variants']}）")]:
        lines += ['### '+title,'','| 中文 | English | GIF | 原版时间轴 |','|---|---|---|---|']
        for c in characters:
            if c['kind']!=kind:continue
            gif='[预览]('+str(Path(c['preview_gif']).relative_to('assets/pvz1'))+')' if c['preview_gif'] else '需解码 reanim'
            p=c['original_animations'][0]
            link='['+Path(p).name+']('+str(Path(p).relative_to('assets/pvz1'))+')'
            lines.append('| '+c['name_zh']+' | '+c['name_en']+' | '+gif+' | '+link+' |')
        lines.append('')
    lines += ['## 参考包中的其他分组','',
        '以下保留原文件夹名，含同人角色、改版内容和未核实分组，不算入初代官方图鉴：','',
        ', '.join(g['folder'] for g in groups),'',
        '## 校验与重建','',
        '全部下载文件已做 SHA256 校验。检查了 GIF 块结构/帧数/时长、PNG/JPEG/PSD 文件头、全部 reanim 的 XML、角色映射和图片依赖。未做全部图片像素解码，未验证 reanim 实际播放效果。','',
        f"校验错误：{len(report['errors'])}；未解析图片引用：{stats['original_animation_unresolved_refs']}。详情见校验报告。",'',
        '系统 Python 无需安装依赖即可重建索引：在项目根目录运行 python3 -B tools/catalog_assets.py。脚本只读取本地素材，不联网、不执行第三方代码。','']
    (base/'README.md').write_text('\n'.join(lines),encoding='utf-8')
    summary='\n'.join([
        '范围：植物大战僵尸初代 PC/macOS；不是全系列全集',
        f"原始文件：{stats['logical_files']}；逻辑大小：{stats['logical_bytes']} bytes",
        f"图鉴角色：植物 49、僵尸 26；特殊角色/变体 {stats['special_variants']}",
        f"多帧 GIF：{stats['animated_gif_files']}；原版 reanim：{stats['original_animation_files']}",
        f"经典 GIF 覆盖：植物 {stats['plants_with_classic_gif']}/49、僵尸 {stats['zombies_with_classic_gif']}/26",
        f"图鉴角色时间轴映射：{stats['mapped_almanac_characters']}/75",
        f"校验错误：{len(report['errors'])}；未解析图片引用：{stats['original_animation_unresolved_refs']}",
        'web-extended 只作参考，其许可禁止单独拆分用于其他项目',
        '入口：assets/pvz1/README.md；详细索引：assets/pvz1/catalog/',
    ])+'\n'
    (root/'COLLECTION_SUMMARY.txt').write_text(summary,encoding='utf-8')

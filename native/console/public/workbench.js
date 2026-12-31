(() => {
  "use strict";
  const notes={
    "pea": ["越打越疼","重弹贯穿射线上的敌人","按住，扫"],
    "nut": ["拦住上下两行","盾击推开近敌，嘲讽周围目标","按住，滚过去"],
    "classic-sunflower": ["给四周回血","定点急救并持续回复","按住，拖光柱"],
    "frost": ["打中就减速","冰铃冻结，强化后可碎冰","点谁谁碎"],
    "lantern-berry": ["弹射火种，落地炸开","火种爆开，灼击落点周围","拖动落点，连降火雨"],
    "moth-catcher": ["挥网截火种，蓄能开盾","挥网拦截并获得护盾","指哪扫哪，连扫六次"],
    "classic-melon-pult": ["越过前排砸一片","重瓜抛射，范围溅射","按住，指落点"],
    "classic-potato-mine": ["踩近就炸，再埋回去","引爆多枚小雷","憋一口气，跳过去砸"],
    "classic-chomper": ["残血的一口吞掉","伸出长舌拉回目标","指方向，全吸进嘴"],
    "normal": ["倒下再爬起","挥臂旋转，多次打击近敌","按住，骑床碾人"],
    "classic-buckethead": ["正面有铁甲","缩身防守，分担正面伤害并反击","扣住，左右晃"],
    "classic-gargantuar": ["一锤砸一片","重锤震击，眩晕前方敌人","指方向，敲三下"],
    "classic-digger-zombie": ["钻到后排","潜行出土，击晕附近敌人","按住，钻地走"],
    "charger": ["开场撞退人","冲撞推进，撞击造成控制","往后拉，松手"],
    "classic-newspaper": ["越挨打越疯","拍击近敌，附带击退","指哪，纸刃飞哪"],
    "prism-lotus": ["棱镜光束穿透一整排","棱光贯穿直线上的敌人","转动棱镜，扫穿整排"],
    "thorn-pod": ["受到近战攻击会反刺","荆棘脉冲，强化自身防护","拖动刺阵，给自己护盾"],
    "mist-bell": ["群体回血，蓄能解减速","对受伤友军施放治疗雾","拖动雾团，给队友治疗"],
    "lantern-guard": ["打中蓄盾，提灯护队友","灯阵为附近队友提供护盾","灯阵护友，灼烧敌人"],
    "frost-smith": ["冰锤减速，蓄能碎冰","寒冰重击，强化对减速目标的控制","拖动落冰，冻慢敌人"],
    "bell-runner": ["跑得快，第三下翻倍","鸣铃震击附近目标","指向敌群，连环鸣铃"],
    "storm-iris": ["雷击会跳到附近敌人","连锁电弧，跳向附近目标","指向敌人，连锁落雷"],
    "fist-radish": ["拳头碎甲，蓄力打晕","蓄力重击，破甲并眩晕","移动落点，九连重拳"],
    "drum-zombie": ["鼓震伤敌，蓄能护队友","振鼓冲击，守护附近友军","鼓阵护友，震伤敌人"],
    "sickle-zombie": ["月镰横扫，伤敌回血","月镰横扫，汲取生命","拖动月镰，横扫吸血"],
    "classic-catapult-zombie": ["隔阵投棺，落单后推进","隔阵投棺，落点群体眩晕","指哪，棺材一路砸到哪"],
    "chrono-bloom":["记录友军生命快照","时间回溯 · 恢复友军失去的生命","时间领域 · 群体回溯"],
    "snare-vine":["在战场埋下藤索","破土缠绕 · 拉回途经的敌人","藤蔓迷宫 · 范围阻截"],
    "hive-tree":["工蜂出巢攻击后返回","守卫蜂 · 拦截弹道","蜂王 · 指引蜂群围攻"],
    "mirror-orchid":["镜片折射与镜面蓄能","镜面反射 · 改写敌方弹道","镜阵 · 多点折射"],
    "void-cap":["附近友军受创时积蓄能量","吞星脉冲 · 储能冲击波","微型黑洞 · 牵引后爆裂"],
    "stitch-doc":["收集阵亡同伴残骸","缝合 · 消耗残骸保护队友","拼装缝合巨兽"],
    "swap-mage":["扑克牌标记目标","移形换位 · 与同伴交换位置","魔术舞台 · 扰乱阵型"],
    "puppet-master":["通过丝线累积寄生","傀儡牵引 · 干扰目标普攻","群体操纵 · 改写多名敌人的攻击方向"],
    "blast-engineer":["布设黏性炸药","遥控起爆 · 触发已部署炸药","爆破无人机 · 集中布雷"],
    "dirge-bard":["音波攻击与周期性节拍","乱拍 · 延缓敌人出手","送葬舞台 · 节奏领域"],
  };
  const hints={
    "chrono-bloom":"需要己方在开场后实际受伤。建议给木桩换成主动敌人，等生命记录发生变化。四星回溯可净化最近的负面效果。",
    "snare-vine":"先让敌人走进陷阱。四星起再放一个敌人，可观察双藤牵引。",
    "hive-tree":"请给工蜂留出往返时间。四星回巢可为附近受伤队友治疗。",
    "mirror-orchid":"安排能发射直线弹道的对手并启用主动攻击，观察镜面反射。四星反射会折射分裂。",
    "void-cap":"附近友军承伤、四星后敌人破盾可积累能量，满能量与无储能的冲击波表现不同。",
    "stitch-doc":"小技能需附近有阵亡同伴留下的残骸，四星可用第二份残骸拼装护盾。大招没有残骸时仅召唤弱小躯壳。",
    "swap-mage":"请再布置一名可交换的队友，或升至四星后先普攻标记敌人。",
    "puppet-master":"给敌方再加一名同伴并开启攻击。寄生改变普通攻击指向，不切换真实阵营。四星可复制部分增益。",
    "blast-engineer":"先用普通攻击投放炸药，再引爆。四星后让两颗炸药相邻观察连锁。",
    "dirge-bard":"用有前摇的活跃敌人测试节拍干扰。四星起观察队友在节拍窗口内出手时的能量变化。",
  };
  const fighter=(kind,col=1,row=4,behavior="auto")=>({kind,col,row,behavior,star:5,hp:100,respawn:0,target:null});
  const behaviours={auto:"正常作战",dummy:"静止木桩",turret:"固定炮台",move:"只移动",basic:"仅普攻",skill:"仅技能",manual:"手动控制"};
  const switches={god:"无敌",energy:"无限能量",noCooldown:"无冷却",root:"固定位置",noPush:"禁止击退",noCounter:"禁止反伤"};
  const commands={basic:"普攻",skill:"主动技能",ult:"大招",status:"施加状态",clear:"移除状态",heal:"恢复",energy:"充满能量",reset:"重置冷却",upper:"上路强光",lower:"下路强光",stun:"眩晕"};
  const teams={plants:"植物",zombies:"僵尸"};
  const meters={dealt:"伤害",taken:"承伤",heal:"治疗",kills:"击杀",casts:"施法",applied:"状态挂载"};
  const fmt=n=>typeof n==="number"?n.toLocaleString("zh-CN",{maximumFractionDigits:2}):"—";
  const clone=x=>structuredClone(x);
  const indexBy=(items,fn)=>Object.fromEntries(items.map((item,i)=>[i,fn(item,i)]));
  const known=()=>({units:[fighter("pea"),fighter("classic-gargantuar",1,4,"dummy")],seconds:30,night:1,seed:7,bonds:true,force:[],pacts:{plants:[],zombies:[]},events:[],paused:false,debug:false,selected:0});
  let scene=known(),tab="lineup",opener,base,report,scenes=[],lastName="",serial=0;
  const view=(spec)=>{
    const {config,api,run,notice,portrait,confirm,selectedKind,ui}=spec;
    const {node,div,btn,small,text,title,block,note,heading,badge,select,check,field,tabs,between,row}=ui;
    const unit=id=>config.units.find(u=>u.kind===id);
    const side=u=>unit(u.kind)?.side;
    const ix=(u,i)=>`${i+1} · ${unit(u.kind)?.name} ${u.star} 星`;
    const numeric=(value,min,max,set,step=1)=>{
      const n=node("input",{type:"number",min,max,step,value,required:true});
      n.onchange=()=>{if(!n.validity.valid){n.value=value;return notice(`请填写 ${min}–${max} 范围内的数字。`,"warn");}set(n.valueAsNumber);};return n;
    };
    const starting=kind=>{scene=known();scene.units=[fighter(kind),fighter(unit(kind).side==="plants"?"classic-gargantuar":"nut",1,4,"dummy")];
      if(["classic-sunflower","mist-bell","chrono-bloom"].includes(kind))scene.units.push({...fighter("nut",1,3,"dummy"),hp:30});
      if(["chrono-bloom","void-cap","dirge-bard"].includes(kind))scene.units[1].behavior="auto";
      if(kind==="mirror-orchid")scene.units[1]=fighter("swap-mage",2,4,"turret");
      if(kind==="snare-vine")scene.units[1]=fighter("classic-buckethead",4,4,"auto");
      if(kind==="puppet-master")scene.units.splice(1,1,fighter("pea",1,4,"auto"),fighter("nut",1,3,"dummy"));
      if(kind==="swap-mage")scene.units.push(fighter("normal",3,5));
      if(kind==="stitch-doc")scene.units.splice(1,1,fighter("pea",1,4,"turret"),{...fighter("normal",1,3),hp:5});
      tab="lineup";report=null;lastName="";};
    if(selectedKind){
      const at=scene.units[scene.selected]?.kind===selectedKind?scene.selected:scene.units.findIndex(u=>u.kind===selectedKind);
      if(at<0)starting(selectedKind);else {scene.selected=at;tab="lineup";}
    }
    if(!scene.units.every(u=>unit(u.kind)))starting(config.units[0].kind);
    const host=div("wb"),content=div("wb-content"),right=div("wb-right"),status=small("准备本地工作台…");
    const sync=btn("打开 3D 工作台",()=>send(false),"primary","play");
    async function send(hot){
      const request=++serial;
      sync.disabled=true;status.textContent=hot?"正在同步布阵…":"正在检查布阵并启动…";
      try {
        const v=await api("workbench",{op:hot?"sync":"open",config,scene});
        if(request!==serial)return;
        if(v.skipped){idle();return;}
        status.textContent=v.synced?`已同步第 ${v.version} 版布阵 · 切换到 3D 窗口查看`:"游戏引擎正在预载模型与战场，请稍候…";
        sync.textContent="同步到 3D 工作台";
        setTimeout(()=>{if(host.isConnected&&request===serial)updateStatus();},3400);
      } catch(e){if(request===serial){status.textContent=e.message;notice(e.message,"err");}}
      finally {sync.disabled=false;}
    }
    function idle(){sync.textContent="打开 3D 工作台";status.textContent="试验独立运行，不覆盖正式存档。";}
    function updateStatus(){api("workbench",{op:"status"}).then(display).catch(e=>status.textContent=e.message);} 
    function display(v){
      if(!v.available){sync.disabled=true;status.textContent=v.issue||"未找到游戏，仍可保存布阵和运行对照。";return;}
      sync.disabled=false;
      if(!v.running){idle();if(v.issue)status.textContent=v.issue;return;}
      sync.textContent="同步到 3D 工作台";status.textContent=`工作台已运行 · 当前通道 ${v.version}`;
    }
    function edit(action,reset=true){action();report=null;paint();clearTimeout(opener);if(reset)opener=setTimeout(()=>{if(host.isConnected&&sync.textContent.includes("同步"))send(true);},450);}
    function focus(i){scene.selected=i;tab="lineup";paint();}
    function example(id){
      edit(()=>{
        scene=known();tab="lineup";lastName="";
        const cue=(frame,unit,action,fields={})=>({frame,unit,action,status:"burn",source:unit,stacks:1,duration:60,...fields});
        if(id==="new"){
          const all=["chrono-bloom","snare-vine","hive-tree","mirror-orchid","void-cap","stitch-doc","swap-mage","puppet-master","blast-engineer","dirge-bard"];
          scene.units=all.map((kind,i)=>({...fighter(kind,[2,1,3,2,1][i%5],i%5+2),god:true}));
          scene.selected=2;scene.debug=true;
          scene.events=[cue(32,4,"ult"),cue(41,8,"ult"),cue(72,2,"ult")];
          for(const [status,frame,unit,source] of [["poison",14,6,0],["bleed",25,1,7]]){
            if(config.statuses.some(s=>s.enabled&&s.id===status))scene.events.push(cue(frame,unit,"status",{status,source,duration:150}));
          }
          scene.events.sort((a,b)=>a.frame-b.frame);lastName="新十人同场";
        }else if(id==="break"){
          scene.units[0].behavior="manual";scene.units[1].god=true;scene.paused=true;
          scene.events=[cue(0,0,"energy"),cue(1,0,"skill"),cue(9,0,"stun",{source:1,duration:30})];
          scene.seconds=6;lastName="前摇打断";tab="timeline";
        }else if(id==="mirror"){
          starting("mirror-orchid");scene.units[0].energy=true;scene.units[1].god=true;lastName="弹道反射";
        }
      });
    }
    function board(){
      const half=team=>{
        const grid=div("wb-grid "+team);
        for(let r=1;r<=7;r++) for(let c=1;c<=7;c++){
          const col=team==="plants"?8-c:c;
          const id=scene.units.findIndex(u=>side(u)===team&&u.col===col&&u.row===r);
          const cell=btn("",()=>{
            if(id>=0)return focus(id);
            const u=scene.units[scene.selected];
            if(side(u)!==team)return notice("先选中同一侧的角色，再点空格移动。","info");
            edit(()=>{u.row=r;u.col=col;});
          },"wb-cell"+(id===scene.selected?" active":""));
          cell.title=`${teams[team]} · ${r} 行 ${col} 列`+(id>=0?" · "+ix(scene.units[id],id):"");
          cell.setAttribute("aria-label",cell.title);
          if(id>=0)cell.append(portrait(unit(scene.units[id].kind),"mini"),node("b","",id+1));
          grid.append(cell);
        }
        return grid;
      };
      return div("wb-board",half("plants"),div("wb-river"),half("zombies"));
    }
    function add(team){
      if(scene.units.filter(u=>side(u)===team).length>=10)return notice("每方最多十名试验单位。","warn");
      for(let c=1;c<=7;c++)for(const r of [4,3,5,2,6,1,7])if(!scene.units.some(u=>side(u)===team&&u.col===c&&u.row===r)){
        const candidate=config.units.find(u=>u.side===team&&!scene.units.some(v=>u.kind===v.kind))??config.units.find(u=>u.side===team);
        return edit(()=>{scene.selected=scene.units.push(fighter(candidate.kind,c,r))-1;tab="lineup";});
      }
    }
    function drop(i){
      if(scene.units.filter(u=>side(u)===side(scene.units[i])).length===1)return notice("每方请至少保留一个角色。","warn");
      edit(()=>{
        scene.units.splice(i,1);scene.selected=Math.min(i,scene.units.length-1);
        for(const u of scene.units){if(u.target===i)u.target=null;else if(u.target>i)u.target--;}
        scene.events=scene.events.filter(e=>e.unit!==i&&e.source!==i);
        for(const e of scene.events){if(e.unit>i)e.unit--;if(e.source>i)e.source--;}
      });
    }
    function roster(){
      const i=scene.selected,u=scene.units[i],me=unit(u.kind);
      const enemies={auto:"自动索敌",...Object.fromEntries(scene.units.flatMap((x,n)=>side(x)!==me.side?[[n,ix(x,n)]]:[]))};
      const options=Object.fromEntries(config.units.filter(x=>x.side===me.side).map(x=>[x.kind,x.name]));
      const prop=(key,val)=>edit(()=>u[key]=val);
      const skill=notes[u.kind]||[];
      const unitPanel=block(title(`单位 ${i+1}　${me.name}`,btn("移除",()=>drop(i),"danger compact")),
        div("fields",field("角色",select(options,u.kind,v=>prop("kind",v))),field("星级",select({1:"1 星",2:"2 星",3:"3 星",4:"4 星",5:"5 星"},u.star,v=>prop("star",+v))),
          field("行为",select(behaviours,u.behavior,v=>prop("behavior",v))),field("攻击目标",select(enemies,u.target??"auto",v=>prop("target",v==="auto"?null:+v))),
          field("初始生命 · %",numeric(u.hp,1,100,v=>prop("hp",v))),field("复活延时 · 秒",numeric(+(u.respawn/30).toFixed(2),0,60,v=>prop("respawn",Math.round(v*30)),"any"),"0 表示不复活")),
        div("wb-checks",Object.entries(switches).map(([key,name])=>check(name,!!u[key],v=>prop(key,v)))),
        div("skill-book",title("技能一览",badge(`${me.stars[u.star-1]/1000} 倍`,me.side)),skill.map((desc,n)=>div("book-line"+(u.star<[1,3,5][n]?" locked":""),node("b","",["固有","技能","大招"][n]),text(desc),small(`${[1,3,5][n]} 星`))),
          hints[u.kind]&&small(hints[u.kind]),
          (config.triggers??[]).filter(t=>t.kind===u.kind).map(t=>small(`个人挂载 · ${config.statuses.find(x=>x.id===t.proc.status)?.name??"未启用"} ${t.proc.chance/10}%`))),
        row(btn("调角色数值",()=>spec.openUnit(u.kind),"compact"),btn("看皮肤",()=>spec.openSkins(u.kind),"compact")));
      return unitPanel;
    }
    function rules(){
      const card=block(title("羁绊判定",check("应用羁绊",scene.bonds,v=>edit(()=>{scene.bonds=v;if(!v)scene.force=[];}))),
        note("自然激活看实际成员。强制档位仅在调试模式中使用，不会改动发布版。"));
      for(const b of config.bonds.filter(b=>b.enabled)){
        const count=new Set(scene.units.filter(u=>b.members.includes(u.kind)).map(u=>u.kind)).size;
        const pick=select({natural:`自然 · ${count} 名`,...Object.fromEntries(b.tiers.map(t=>[t.need,`强制 ${t.need} 人档`]))},scene.force.find(x=>x.id===b.id)?.need??"natural",v=>edit(()=>{
          scene.force=scene.force.filter(x=>x.id!==b.id);if(v!=="natural")scene.force.push({id:b.id,need:+v});
        }));
        pick.disabled=!scene.bonds||!scene.debug;card.append(between(row(badge(teams[b.side],b.side),text(b.name)),pick));
      }
      return div("stack",card,Object.entries(teams).map(([team,name])=>{
        const list=scene.pacts[team];
        return block(title(name+"契约",badge(`${list.length} / 3`,team)),div("wb-checks",config.pacts.filter(p=>[team,"both"].includes(p.side)).map(p=>check(p.name+(p.enabled?"":" · 试用"),list.includes(p.id),value=>{
          if(value&&list.length>=3){paint();return notice("同一方最多签订 3 份契约。","warn");}
          edit(()=>scene.pacts[team]=value?[...list,p.id]:list.filter(id=>id!==p.id));
        }))));
      }));
    }
    function timeline(){
      const cards=scene.events.map((e,i)=>{
        const command=select(commands,e.action,v=>edit(()=>e.action=v));
        const unitNames=indexBy(scene.units,ix);
        const details=e.action==="status"?[field("状态",select(Object.fromEntries(config.statuses.filter(s=>s.enabled).map(s=>[s.id,s.name])),e.status,v=>edit(()=>{e.status=v;e.stacks=1;}))),
          field("来源",select(unitNames,e.source,v=>edit(()=>e.source=+v))),field("层数",numeric(e.stacks,1,config.statuses.find(s=>s.id===e.status)?.max_stacks??1,v=>edit(()=>e.stacks=v)))]:[];
        if(["status","stun"].includes(e.action))details.push(field("持续 · 帧",numeric(e.duration,1,900,v=>edit(()=>e.duration=v))));
        return div("subpanel",between(text(`事件 ${i+1}　${+(e.frame/30).toFixed(3)} 秒`),btn("移除",()=>edit(()=>scene.events.splice(i,1)),"compact danger")),
          div("fields",field("触发帧 · 30 帧/秒",numeric(e.frame,0,scene.seconds*30-1,v=>edit(()=>e.frame=v))),field("执行对象",select(unitNames,e.unit,v=>edit(()=>e.unit=+v))),field("操作",command),details));
      });
      const addEvent=()=>edit(()=>scene.events.push({frame:0,unit:scene.selected,source:scene.selected,action:"skill",status:config.statuses.find(s=>s.enabled)?.id??"burn",duration:60,stacks:1}));
      return block(title("定时操作",btn("添加事件",addEvent,"accent compact","plus")),note("先选对象再添加事件。第 0 帧为开场；第 9 帧为 0.3 秒。可在技能前摇中给施法者施加眩晕，观察是否被打断。"),cards);
    }
    function library(){
      const name=node("input",{placeholder:"例如：双前排承伤 · 第 5 夜",value:lastName,maxLength:40,oninput:e=>lastName=e.target.value});
      const save=()=>run("核对试验条件…",async()=>{
        const x=await api("workbench",{op:"save",scene,config,title:name.value});scenes.unshift(x);lastName="";paint();notice("已保存布阵，不含战斗数值。下次加载会使用当时的编辑值。");
      });
      return block(title("布阵库",badge(scenes.length+" 份")),field("布阵名称",name),btn("另存为新布阵",save,"accent"),
        note("保存角色、站位、行为、契约、羁绊、操作时间和随机种子，不保存正式进度。"),
        scenes.map(r=>div("subpanel",node("strong","",r.title),small(new Date(r.updated).toLocaleString("zh-CN")),row(
          btn("载入",()=>run("读取布阵…",async()=>{const v=await api("workbench",{op:"load",id:r.id});edit(()=>{scene=v.scene;lastName=v.title;tab="lineup";});}),"compact"),
          btn("移除",()=>confirm("移除这份布阵？",r.title,"确认移除",()=>run("移除布阵…",async()=>{await api("workbench",{op:"remove",id:r.id});scenes=scenes.filter(s=>s.id!==r.id);paint();})),"danger compact")))));
    }
    function panels(){
      return ({lineup:roster,rules,timeline,library})[tab]();
    }
    function compare(){
      const measure=async()=>api("workbench",{config,scene,op:"measure"});
      const remember=btn("记录基线 A",()=>run("按当前规则计算基线…",async()=>{
        const a=await measure();base={scene:clone(scene),a,at:Date.now()};report=null;paint();notice("已记录 A。现在可以调整数值，再回到本页比较。","info");
      }),"accent");
      const compareBtn=btn("对照当前 B",()=>run("计算同一布阵下的表现…",async()=>{
        report={b:await measure(),config:JSON.stringify(config)};paint();
      }),"primary");
      const fingerprint=({selected,paused,...active})=>JSON.stringify(active);
      const same=base&&fingerprint(base.scene)===fingerprint(scene);compareBtn.disabled=!same;
      const output=div("wb-compare",between(div("",node("h2","","同场景对照"),note("保持出场角色、站位、事件和随机种子一致，比较修改前后的表现。手动操作请先录为定时事件。")),row(remember,compareBtn)));
      if(!base)return output;
      if(!same){output.append(row(note("当前布阵与 A 不同。"),btn("恢复 A 的布阵",()=>edit(()=>scene=clone(base.scene)),"compact")));return output;}
      const a=base.a,b=report?.config===JSON.stringify(config)?report.b:null;
      const render=(caption,x,y)=>{const diff=y!=null&&x!=null?+(y-x).toFixed(2):null;return div("wb-meter",small(caption),node("strong","",fmt(x),b?" → "+fmt(y):""),b&&small(diff==null?"—":(diff>0?"+":"")+fmt(diff)));};
      const idx=scene.selected,one=a.units[idx],two=b?.units[idx];
      if(one)output.append(between(text(ix(scene.units[idx],idx)),small(`A · ${new Date(base.at).toLocaleTimeString()}　${b?"B · 当前编辑值":"尚未对照"}`)),
        div("wb-meters",Object.entries(meters).map(([key,label])=>render(label,one[key],two?.[key])),render("在场秒数",one.aliveFrames/30,two?two.aliveFrames/30:null),render("首次施法 · 帧",one.firstSkill,two?.firstSkill)));
      const results=[a,b].filter(Boolean);
      const cols=["伤害","承伤","治疗","击杀","施法","状态挂载"];
      for(const [n,report] of results.entries()){
        const summary=node("summary","",`${n?"B":"A"}　${report.frames} 帧 · ${teams[report.summary.winner]??"时限结束"} · 查看全队及事件`);
        output.append(node("details","wb-data",summary,div("table-wrap",node("table","",node("thead","",node("tr","",["角色",...cols].map(k=>node("th","",k)))),
          node("tbody","",report.units.map(u=>node("tr","",node("td","",unit(u.kind)?.name??u.kind),Object.keys(meters).map(k=>node("td","",fmt(u[k])))))))),
          div("wb-events",report.events.map(e=>div("",small(`${(e.frame/30).toFixed(2)} 秒　`),text(e.text))))));
      }
      if(b&&one&&two)output.append(btn("带对照结果去全局对话",()=>{
        const summary=Object.entries(meters).map(([key,name])=>`${name} ${fmt(one[key])}→${fmt(two[key])}`).join("，");
        spec.consult(`同场景 ${scene.night} 夜，${ix(scene.units[idx],idx)}，${summary}。结合现有配置解释差异，注意这是单场对照而非胜率。`);
      },"compact"));
      return output;
    }
    function paint(){
      const strip=div("wb-strip",scene.units.map((u,i)=>{
        const b=btn("",()=>focus(i),"wb-chip"+(i===scene.selected?" pinned":""));
        b.append(portrait(unit(u.kind),"mini"),div("",node("b","",ix(u,i)),small(behaviours[u.behavior])));return b;
      }));
      const modes=div("wb-options",field("模式",select({live:"实战规则",debug:"表现调试"},scene.debug?"debug":"live",v=>edit(()=>{scene.debug=v==="debug";if(!scene.debug)scene.force=[];}))),
        field("时长 · 秒",numeric(scene.seconds,1,180,v=>edit(()=>scene.seconds=v))),field("夜次",numeric(scene.night,1,30,v=>edit(()=>scene.night=v))),field("随机种子",numeric(scene.seed,0,4294967295,v=>edit(()=>scene.seed=v))));
      const grid=block(between(title("出场布阵"),row(btn("＋ 植物",()=>add("plants"),"compact accent"),btn("＋ 僵尸",()=>add("zombies"),"compact"))),
        row(small("快速布阵"),btn("新十人同场",()=>example("new"),"compact accent"),btn("前摇打断",()=>example("break"),"compact"),btn("弹道反射",()=>example("mirror"),"compact")),
        board(),small("靠河为第 1 列。点头像选人，再点同侧空格移动。每方 1–10 名。此处只布阵，技能与粒子在游戏窗口内播放。"),strip,modes,
        between(check("以暂停状态进入",scene.paused,v=>edit(()=>scene.paused=v)),btn("默认布阵",()=>edit(()=>{scene=known();lastName="";}),"compact bare")));
      content.replaceChildren(grid);
      right.replaceChildren(tabs({lineup:"单位",rules:"羁绊契约",timeline:"事件",library:"场景库"},tab,v=>{tab=v;paint();}),panels());
      host.replaceChildren(heading("3D 试验工作台","正式战场与动作 · 独立窗口 · 使用当前编辑区规则，不必发布。",sync),div("wb-connection",status,btn("检查连接",updateStatus,"bare compact")),div("wb-layout",content,right),compare());
    }
    paint();
    api("workbench",{op:"list"}).then(v=>{scenes=v.records;if(host.isConnected){display(v);if(tab==="library")paint();}}).catch(e=>status.textContent=e.message);
    return host;
  };
  window.workbenchView=view;
})();

(() => {
  "use strict";
  const slots={body:"主体",trim:"衣饰与辅色",gear:"装备",glow:"发光",fx:"技能与弹道"};
  const presets=[
    ["湖畔星光","#489D9B","#174655","#C4F3E4","#77EAE2","#51EEE0"],
    ["暮色铜金","#744B55","#342D43","#CA8C59","#FFCC89","#FDAD6F"],
    ["冷杉霜雪","#9DBCC4","#384F64","#C0E3FB","#B4E7FD","#6EBEF2"],
  ].map(([name,...tones])=>({name,colors:Object.fromEntries(Object.keys(slots).map((k,i)=>[k,tones[i]]))}));
  const fresh=kind=>({id:"look-"+crypto.randomUUID(),kind,name:"新配色",enabled:false,model:kind,colors:{body:"",trim:"",gear:"",glow:"",fx:""},metallic:-1,roughness:-1,emission:100,stars:[100,105,110,120,135]});
  const clone=x=>structuredClone(x);
  let kind,choice,draft,clean,draftRevision,lock={},star=5,ideas=[],timer,prompt="",latest=0,live=false;
  const changed=()=>!!draft&&clean!==JSON.stringify(draft);
  window.hasUnsavedSkin=changed;
  window.skinsView=({config,api,run,notice,portrait,confirm,selectedKind,ui,openModels,tryUnit,updateTitle})=>{
    const {node,div,btn,small,text,title,block,note,heading,badge,select,check,field,tabs,between,row}=ui;
    const host=div("loom",note("载入本机皮肤清单…"));
    let file,revision,variants,available=false,loadedRevision;
    const unit=()=>config.units.find(u=>u.kind===kind);
    const status=small("只有手动预览才会打开独立 3D 窗口。"),signal=small("");
    const preview=btn("3D 预览",()=>push(true),"accent","workbench");
    function mark(){
      signal.textContent=changed()?"皮肤有未保存的编辑":"皮肤独立保存 · 不改变战斗配置";
      updateTitle();
    }
    const inventory=()=>file.items.filter(s=>s.kind===kind);
    function load(saved){
      draft=saved?clone(saved):fresh(kind);choice=saved?.id;draftRevision=revision;clean=JSON.stringify(draft);
      lock={};ideas=[];mark();
    }
    function switchTo(next){
      const doSwitch=()=>{next();paint();queue();};
      if(changed())confirm("舍弃当前皮肤的未保存修改？","已保存的皮肤与原始模型不会受影响。","继续切换",doSwitch);
      else doSwitch();
    }
    function bootKind(value){kind=value;revision=loadedRevision;load(inventory().find(s=>s.id===file.defaults[kind])??inventory()[0]);}
    const layout=(item,original)=>({version:1,items:original?[]:[{...item,enabled:true}],defaults:original?{}:{[item.kind]:item.id}});
    let updating=false,pending=false;
    async function push(explicit=false,original=false,item=draft){
      if(!host.isConnected||!available||(!live&&!explicit))return;
      if(updating){pending=true;return;}
      updating=true;preview.disabled=true;
      const id=++latest;status.textContent=explicit?"正在准备游戏模型与灯光…":"正在同步…";
      try{
        const scene={units:[{kind,star,col:1,row:4,behavior:"manual"}],seconds:180,preview:true,debug:true,paused:false};
        const result=await api("workbench",{config,op:explicit?"open":"sync",scene,skins:layout(item,original)});
        if(id!==latest)return;live=result.running;
        status.textContent=live?`已发送${original?"原始模型":item.name} · ${star} 星。到 3D 窗口旋转并播放动作。`:"预览窗口已关闭。";
      }catch(e){status.textContent=e.message;}
      finally{updating=false;preview.disabled=!available;if(pending){pending=false;queue();}}
    }
    function queue(){mark();clearTimeout(timer);if(live)timer=setTimeout(()=>push(),300);}
    function persist(next,message,prefer=draft.id){
      return run("保存独立皮肤清单…",async()=>{
        const v=await api("skins",{op:"save",revision,file:next});
        file=v.file;revision=loadedRevision=v.revision;load(inventory().find(s=>s.id===prefer));paint();queue();notice(message);
      });
    }
    function save(apply){
      const next=clone(file),item=clone(draft);
      if(apply){item.enabled=true;next.defaults[kind]=item.id;}
      if(!item.enabled&&next.defaults[kind]===item.id)delete next.defaults[kind];
      const idx=next.items.findIndex(v=>v.id===item.id);if(idx===-1)next.items.push(item);else next.items[idx]=item;
      persist(next,apply?"已保存、开放并设为默认外观。玩家已选的可用皮肤优先，下次启动游戏生效。":"皮肤已保存。开放状态将在下次启动游戏时生效。");
    }
    function remove(){
      confirm("移除这套皮肤？",`只移除「${draft.name}」，原始角色和战斗配置不变。`,"移除",()=>{
        const next=clone(file);next.items=next.items.filter(s=>s.id!==draft.id);
        if(next.defaults[kind]===draft.id)delete next.defaults[kind];persist(next,"已移除这套皮肤。",null);
      });
    }
    function library(){
      const role=select(Object.fromEntries(config.units.map(u=>[u.kind,`${u.side==="plants"?"植物":"僵尸"}　${u.name}`])),kind,k=>{role.value=kind;switchTo(()=>bootKind(k));});
      const itemCard=s=>{
        const act=btn("",()=>switchTo(()=>load(s)),"loom-card"+(s.id===draft.id?" is-active":""));
        act.append(portrait({...unit(),kind:s.model},"medium"),div("",node("strong","",s.name),small(file.defaults[kind]===s.id?"默认外观":s.enabled?"已开放":"仅管理员")),strip(s.colors));return act;
      };
      const copy=()=>{const current=clone(draft);load({...current,name:[...current.name].slice(0,27).join("")+" · 副本",id:fresh(kind).id,enabled:false});choice=null;clean="";paint();};
      return block(title("角色与皮肤",badge(inventory().length+" 套")),role,
        div("loom-cards",inventory().map(itemCard)),row(btn("新建",()=>switchTo(()=>load()),"compact accent","plus"),btn("复制当前",copy,"compact"),choice&&btn("删除",remove,"compact danger")),
        note("原始模型始终可选。只开放你希望玩家使用的外观。"),
        file.defaults[kind]&&btn("恢复原始模型为默认",()=>{const next=clone(file);delete next.defaults[kind];if(changed())return notice("请先保存或还原编辑。","warn");persist(next,"默认外观已恢复。玩家仍可自行选择。");},"compact"),
        btn("去 3D 战斗布阵",()=>{live=false;tryUnit(kind);},"bare compact"));
    }
    function strip(colors){
      return div("loom-strip",Object.keys(slots).map(k=>{const tile=node("i",colors[k]?"":"untouched");tile.title=slots[k]+" · "+(colors[k]||"原色");tile.style.backgroundColor=colors[k];return tile;}));
    }
    function palette(idea){
      const candidate=()=>{const v=clone(draft);for(const [k,c] of Object.entries(idea.colors))if(!lock[k])v.colors[k]=c;return v;};
      const show=btn("预览",()=>push(true,false,candidate()),"bare compact");show.disabled=!available;
      return div("loom-idea",between(text(idea.name),show),strip(idea.colors),btn("采用配色",()=>{draft=candidate();paint();queue();},"compact"));
    }
    function tint(k,label){
      const n=node("input",{type:"color",value:draft.colors[k]||"#76CDA3","aria-label":label});
      const hex=node("input",{placeholder:"沿用原色",maxLength:7,value:draft.colors[k],"aria-label":label+"色值"});
      n.oninput=()=>{draft.colors[k]=hex.value=n.value.toUpperCase();queue();};
      hex.onchange=()=>{if(hex.value&&!/^#[0-9a-f]{6}$/i.test(hex.value)){hex.value=draft.colors[k];return notice("请输入 # 加 6 位十六进制颜色，或清空以恢复原色。","warn");}draft.colors[k]=hex.value.toUpperCase();n.value=hex.value||"#76CDA3";queue();};
      return div("loom-tint",text(label),n,hex,btn("原色",()=>{draft.colors[k]="";paint();queue();},"compact bare"),check("锁定",!!lock[k],v=>lock[k]=v));
    }
    function slider(label,key,min,max){
      const show=small("");const render=()=>show.textContent=draft[key]===-1?"跟随模型":draft[key]+"%";
      const bar=node("input",{type:"range",min,max,value:draft[key],"aria-label":label,oninput:()=>{draft[key]=bar.valueAsNumber;render();queue();}});render();
      return div("loom-range",text(label),bar,show);
    }
    function colors(){
      const base=Object.fromEntries([[kind,"原始造型"],...variants.filter(([id])=>id===kind).map(([,id,name])=>[id,name])]);
      const original=btn("对比原版",()=>push(true,true),"compact");original.disabled=!available;
      const figure=portrait({...unit(),kind:draft.model},"medium");
      const reset=()=>{revision=loadedRevision;const s=inventory().find(v=>v.id===draft.id);load(s);paint();queue();};
      const editor=block(between(row(figure,div("",node("h2","",unit().name),small("缩略图为造型原图 · 调色请看 3D 预览"))),row(original,preview)),
        tabs({1:"1 星",2:"2 星",3:"3 星",4:"4 星",5:"5 星"},String(star),v=>{star=+v;paint();queue();}),status,
        div("fields",field("皮肤名称",node("input",{value:draft.name,maxLength:32,oninput:e=>{draft.name=e.target.value;queue();}})),field("角色造型",select(base,draft.model,v=>{draft.model=v;paint();queue();}))),
        check("在游戏中向玩家开放",draft.enabled,v=>{draft.enabled=v;mark();}),
        div("segment",title("分区配色",btn("还原编辑",reset,"compact bare")),Object.entries(slots).map(([k,name])=>tint(k,name)),
          small("锁定的区域不参与配色方案。技能色仅作用于自身攻击和弹道；异常、阵营和危险提示保留原来的颜色。")),
        div("segment",title("材质与升星"),slider("金属度","metallic",-1,100),slider("粗糙度","roughness",-1,100),slider("发光强度","emission",0,200),
          note("每星亮度 · 50–200%，仅调整外观"),div("loom-growth",draft.stars.map((value,i)=>{
            const n=node("input",{type:"number",min:50,max:200,step:1,required:true,value});
            n.onchange=()=>{if(!n.validity.valid)n.value=draft.stars[i];else {draft.stars[i]=+n.value;queue();}};return field(`${i+1} 星`,n);
          })),row(btn("全星统一",()=>{draft.stars.fill(draft.stars[star-1]);paint();queue();},"compact"),btn("升星渐亮",()=>{draft.stars=[100,105,110,120,135];paint();queue();},"compact"))));
      return editor;
    }
    function assistant(){
      const picker=window.providerPicker({open:openModels});
      const question=node("textarea",{value:prompt,rows:4,maxLength:400,placeholder:"做一套海边月夜主题，保留装备原色，主体偏蓝绿。",oninput:()=>prompt=question.value});
      const request=()=>run("在本机核对配色请求…",async()=>{
        const q={...picker.read(),item:clone(draft),intent:prompt};
        const v=await api("skins",{...q,op:"preview"});
        const heading=`发送至 ${new URL(q.baseUrl).origin} · ${q.model}？`;
        confirm(heading,`只发送角色与皮肤名、当前五种颜色和描述。不会上传模型、贴图或战斗记录。\n${JSON.stringify(v.context)}`,"生成配色",()=>run("等待模型设计配色…",async()=>{
          const r=await api("skins",{...q,op:"ideas",previewHash:v.previewHash});
          if(!host.isConnected||draft.id!==q.item.id)throw new Error("已切换皮肤，没有替换当前编辑。");ideas=r.ideas;paint();
        }));
      });
      return div("stack",block(title("模型设计"),picker.element,field("想要怎样的风格？",question),btn("预览配色请求",request,"accent"),note("模型只能给出颜色。采用后仍需保存，原始技能和战斗数值不会改变。")),
        block(title(ideas.length?"模型方案":"本机色板",ideas.length?btn("本机色板",()=>{ideas=[];paint();},"bare compact"):null),(ideas.length?ideas:presets).map(palette)));
    }
    function paint(){
      mark();preview.disabled=!available;
      host.replaceChildren(heading("皮肤工坊","只改外观。3D 预览使用游戏模型，关闭工作台会停止同步。",row(btn("保存皮肤",()=>save(false),"accent save-skin"),btn("一键应用",()=>save(true),"primary"))),
        between(signal,small("一键应用 = 保存并开放，设为该角色默认皮肤")),div("loom-layout",library(),colors(),assistant()));
    }
    Promise.all([api("skins",{op:"list"}),api("workbench",{op:"status"})]).then(([state,engine])=>{
      if(!host.isConnected)return;available=engine.available;live=false;
      ({file,revision,variants}=state);loadedRevision=revision;
      if(!available)status.textContent=engine.issue||"未找到游戏，仍可编辑和保存配色。";
      if(!draft||!changed())bootKind(selectedKind??kind??config.units[0].kind);
      else if(draftRevision!==revision){revision=draftRevision;notice("其他窗口已更新皮肤。当前编辑仍保留，请还原后再载入新版。","warn");}
      else if(selectedKind&&selectedKind!==kind)notice("已保留上一套未保存的皮肤。可先保存，再切换角色。","info");
      paint();
    }).catch(e=>host.replaceChildren(note(e.message)));
    return host;
  };
})();

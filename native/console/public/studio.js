// Small renderers for balance controls. Storage stays in engine units (frames and per mille).
(() => {
  "use strict";
  const fields={hp:"生命值",atk:"攻击力",interval:"攻击间隔",range:"攻击范围",speed:"移动速度",skill:"技能强度",kind:"角色",name:"名称",side:"阵营",id:"编号",stars:"星级倍率",color:"颜色",members:"成员",need:"所需人数",target:"作用目标",event:"触发时机",chance:"触发概率",cooldown:"冷却时间",status:"状态",power:"强度",max_stacks:"叠加层数",period:"作用间隔",duration:"持续时间",value:"效果数值",every:"重复间隔",weight:"抽取权重",rarity:"稀有度",nights:"可选夜次",exclude:"互斥契约",style:"表现样式",template:"伤害模板",shield:"护盾",slow:"减速",damage:"伤害加成",haste:"攻速",basic:"普攻",armor:"护甲",dot:"持续伤害",guard:"减伤",healing:"治疗",ult:"大招"};
  const labels={units:"角色",bonds:"羁绊",statuses:"状态",pacts:"契约",adapters:"动作",triggers:"个人触发",caps:"羁绊上限",balance:"伤害微调",flares:"强光"};
  window.explainRule=(raw,config)=>{
    const m=/^(units|statuses|bonds|triggers|pacts|adapters|flares|caps|balance)(?:\[(\d+)\])?((?:\.[a-z_]+(?:\[\d+\])?)*)\s*(.*)$/.exec(raw);
    if(!m)return raw;
    const [,key,i,tail,why]=m, item=config?.[key]?.[i];
    const name=item?.name??config?.units?.find(u=>u.kind===item?.kind)?.name;
    const where=[key==="flares" ? (i==="0"?"上路强光":"下路强光") : labels[key]+(name?`「${name}」`:i!=null?`第 ${+i+1} 项`:"")];
    for(const token of tail.split(".").filter(Boolean)){
      const [,field,n]=/^(\w+)(?:\[(\d+)\])?$/.exec(token);
      if(field==="mods"||field==="proc")continue;
      if(field==="stars" && n!=null)where.push(`${+n+1} 星倍率`);
      else if(field==="params")where.push(window.skillCatalog?.[item?.kind]?.[n]?.name||"专属技能参数");
      else if(["tiers","stages","effects"].includes(field)){
        const title={tiers:"人数加成",stages:"阶段",effects:"效果"}[field];where.push(n!=null?`第 ${+n+1} 组${title}`:title);
      }else where.push(fields[field]??"参数");
    }
    const range=/必须在 (-?\d+) 至 (-?\d+) 之间，收到 (-?\d+)/.exec(why);
    const title=where.join(" · ");
    if(why.startsWith("需要填写整数") && (key==="flares"||tail.includes("stars")))return `${title}还没填好，请按输入框下方的范围填写。`;
    if(range){
      const [,min,max,v]=range;
      if(tail===".interval")return `${title}设为 ${v} 帧，${v<=Number(min)?"还没到出手时间":"超出了上限"}。请改为 ${min}–${max} 帧（最短 ${+(min/30).toFixed(2)} 秒）。`;
      if(tail.includes("stars"))return `${title}应为 ${min/1000}–${max/1000} 倍，目前为 ${v/1000} 倍。`;
      if(key==="flares")return tail===".duration"?`${title}请设为 1 帧至 60 秒。`:`${title}应为 ${min/10}%–${max/10}%，目前为 ${v/10}%。`;
      return `${title}超出范围。请填写 ${min} 到 ${max} 之间的整数，目前是 ${v}。`;
    }
    return `${title}：${why.replace("basic、skill、ult 或 hit","普攻、技能、大招或任意命中").replace("members、team 或组内成员","全体成员、全队或组内指定角色")}`;
  };
  window.gardenStudio=({node,div,btn,small,text,title,block,note,heading,badge,touch,mutate})=>{
    const format=n=>Number.isInteger(n)?String(n):String(+n.toFixed(3));
    function scaled(name,value,divide,min,max,unit,onEdit,locked=false){
      const hint=small("");
      const input=node("input",{type:"number",inputMode:"decimal",min:min/divide,max:max/divide,step:"any",required:true,disabled:locked,"aria-label":name,value:value==null?"":format(value/divide)});
      const refresh=()=>{
        const raw=input.valueAsNumber*divide, v=Number.isFinite(raw)?Math.round(raw):null;
        const valid=v!==null && v>=min && v<=max && (divide===30 || Math.abs(raw-v)<1e-6);
        input.setAttribute("aria-invalid",String(!valid));
        hint.textContent=valid?(divide===30?`${v} 帧 · ${+(v/30).toFixed(3)} 秒`:divide===1000?`${v/10}%`:`范围 0–${max/divide}%`):`请填 ${format(min/divide)}–${max/divide}${unit}`;
        return valid?v:null;
      };
      input.oninput=()=>{onEdit(refresh());touch();};
      input.onchange=()=>{const v=refresh();if(v!=null)input.value=format(v/divide);};
      refresh();
      return node("label","field",text(name),div("numeric",input,text(unit)),hint);
    }
    function stars(unit,play){
      const rows=unit.stars.map((v,i)=>{
        const hp=node("strong"),atk=node("strong");
        const control=scaled(`${i+1} 星`,v,1000,i?100:1000,i?10000:1000,"倍",n=>{unit.stars[i]=n;update();},!i);
        const render=()=>{
          const stat=k=>unit.stars[i]==null||unit[k]==null?"—":Math.round(unit[k]*unit.stars[i]/1000).toLocaleString("zh-CN");
          hp.textContent=stat("hp");atk.textContent=stat("atk");
        };
        render();return {render,element:div("growth-line",control,div("growth-stat",small("生命"),hp),div("growth-stat",small("攻击"),atk))};
      });
      function update(){rows.forEach(row=>row.render());}
      return {update,element:div("segment growth",title("升星倍率",btn("去试演",play,"compact accent","play")),note("以 1 星为基准，2 倍即增加 100%。这里显示阵营、夜次等修正前的数值。"),
        rows.map(r=>r.element),note("同时影响个人护甲、治疗、技能及挂载的数值效果。同一个伤害来源只计算一次，不放大羁绊、契约、持续时间和概率。"),
        btn("恢复默认成长",()=>mutate(()=>unit.stars=[1000,1400,1900,2600,5000]),"compact bare"))};
    }
    function flares(config){
      const lane=(x,i)=>{
        const controls=[["shield","开灯护盾",1000],["haste","友军攻速",1000],["damage","友军伤害",1000],["slow","敌军减速",900]];
        const preview=div("beam-rows",Array.from({length:7},(_,n)=>div((i?n>=4:n<3)?"lit":"",n+1)));
        return block(title(i?"下路强光":"上路强光",badge(i?"第 5–7 行 · 按 2":"第 1–3 行 · 按 1",i?"zombies":"plants")),preview,
          scaled("持续时间",x.duration,30,1,1800,"秒",v=>x.duration=v),
          div("fields",controls.map(([k,label,max])=>scaled(label,x[k],10,0,max,"%",v=>x[k]=v))),
          btn("将本路参数复制到另一路",()=>mutate(()=>config.flares[1-i]=structuredClone(x)),"compact accent"));
      };
      return div("",heading("分路强光","上下路各有一次机会，每夜刷新。两方使用相同的规则。"),
        div("beam-help",node("strong","","它和鼠标聚光有什么不同？"),note("鼠标聚光跟随指针，引导集火。分路强光覆盖整条区域，开启时给区域内友军护盾，持续期间覆盖普通光的攻速与伤害加成（不重复相加），并减速敌人。中间第 4 行不受分路强光覆盖。")),
        div("beam-grid",config.flares.map(lane)),note("调整后请保存草稿，确认发布并重启游戏。计时精度为每秒 30 帧，自动取最近的一帧。"));
    }
    return {stars,flares};
  };
})();

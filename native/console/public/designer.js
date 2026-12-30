// Standalone DOM components, mounted inside the pact editor. Never store API keys or model replies.
(() => {
  "use strict";
  const el = (tag, cls, ...children) => {
    const item = document.createElement(tag);
    item.className = cls; item.append(...children); return item;
  };
  const row = (...nodes) => el("div", "contract-row", ...nodes);
  const txt = s => el("small", "muted", s);
  const field = (name, input) => el("label", "field", el("span", "", name),input);
  const btn = (name,cls="") => {const b=el("button",cls,name); b.type="button";return b;};
  const input = (value,type="text") => {
    const i=el("input","");i.type=type;i.value=value;i.autocomplete="off";i.spellcheck=false;return i;
  };
  function select(rows,value) {
    const item=el("select","");
    for(const [key,name] of rows){const o=el("option","",name);o.value=key;item.append(o);}
    item.value=value;return item;
  }

  const ask = (initial="") => {
    const i=el("textarea","contract-ask"); i.maxLength=400;i.value=initial;i.rows=3;
    i.placeholder="如：维持输出，适当增加生存能力。请勿写入密钥或个人信息。";return i;
  };
  window.tuningPrompt = ({intent=""}={}) => {
    const i=ask(intent);
    return {element:field("调整目标 · 可选，随预览发送",i),read:()=>({intent:i.value.trim()})};
  };
  const line = (cfg,e) => {
    const labels={damage:"直接伤害",guard:"减伤",haste:"攻速",speed:"移速",healing:"受疗",heal:"恢复最大生命",cost:"损失最大生命（不致死）"};
    const pulse=["heal","cost","status"].includes(e.kind);
    const cadence=pulse?(e.every?`每 ${+(e.every/30).toFixed(2)} 秒 · `:"入段 · "):"";
    if(e.kind==="status")return cadence+"施加给己方："+(cfg.statuses.find(s=>s.id===e.status)?.name??e.status);
    return cadence+labels[e.kind]+" "+(!pulse&&e.value>0?"+":"")+e.value/10+"%";
  };

  window.pactDesigner = ({config,pact,apply,api,notice,openModels,adapter=false}) => {
    const styleLabels={native:"原生",fire:"流火",frost:"冰晶",spark:"电弧",venom:"毒雾"},templateLabels={native:"无追加",impact:"追击",pierce:"穿透",splash:"溅射",echo:"弹跳"};
    const box=el("details","contract-widget forge",el("summary","",adapter?"按描述选择动作适配":"按描述生成契约"));
    const askFor=ask();
    askFor.placeholder=adapter?"例如：保留原来的出手动作，命中时呈现冰晶，若支持溅射则追加约 10% 的威力。":"例如：以血换攻，开场回满，前 10 秒每秒扣 6% 最大生命，不能致死，同时提升 35% 输出。";
    const picker=window.providerPicker({api,notice,open:openModels,onChange:()=>invalidate()});
    const show=btn("预览发送内容","accent"),send=btn("确认发送并生成","primary");
    const snap=el("div","contract-grid"),answer=el("div","contract-grid"),progress=el("div","contract-info");
    progress.setAttribute("role","status");
    const state=()=>({config,id:adapter?pact.kind:pact.id,scope:adapter?"adapters":"pacts",intent:askFor.value.trim(),...picker.read(true)});
    let preview=null, stamp="", busy=false;send.disabled=true;
    const current=()=>JSON.stringify(state());
    function invalidate(){preview=null;send.disabled=true;snap.replaceChildren();answer.replaceChildren();progress.textContent="";}
    askFor.addEventListener("input",invalidate);
    async function work(button,fn){
      if(busy)return;busy=true;show.disabled=send.disabled=true;
      try{await fn();}catch(e){progress.textContent=e.message||"操作未完成";}
      finally{busy=false;show.disabled=false;send.disabled=!preview||stamp!==current();}
    }
    show.onclick=()=>work(show,async()=>{
      invalidate(); const at=current();
      const dest=picker.read(true);
      progress.textContent="正在本机校验…";
      const v=await api("design-preview",state());
      if(at!==current())throw new Error("编辑值已更新，请重新预览。");
      preview=v;stamp=at;progress.textContent="预览不会调用模型。请检查地址和描述，确认后才会发送。";
      const data=el("details","contract-data",el("summary","",`展开对象数据 · ${v.bytes} / 4096 字节`),el("pre","",JSON.stringify(v.context,null,2)));
      snap.append(txt(dest.model?`发送到 ${new URL(dest.baseUrl).origin} · ${dest.model}。另附固定规则和模型名。`:"尚未选择模型。请先在模型设置中添加连接。"),data);
    });
    send.onclick=()=>work(send,async()=>{
      const at=current();if(!preview||stamp!==at){invalidate();throw new Error("修改后请重新预览。");}
      const target=picker.read();answer.replaceChildren();progress.textContent="正在生成并检查兼容性…";
      const reply=await api("design",{...state(),...target,previewHash:preview.previewHash});
      if(at!==current())throw new Error("编辑值已变化，未采用旧回复。");
      const use=btn("一键应用到编辑区","primary"),keep=el("input","");keep.type="checkbox";
      use.onclick=()=>{
        if(at!==current()){invalidate();return notice("数据已变，请重新预览。","warn");}
        if(adapter)apply({style:reply.style,template:reply.template,power:reply.power});
        else apply({...pact,name:keep.checked?pact.name:reply.name,stages:structuredClone(reply.stages)});
      };
      if(adapter){
        answer.append(el("div","contract-offer",el("strong","",`${styleLabels[reply.style]} · ${templateLabels[reply.template]} · ${reply.power/10}%`),el("p","",reply.reason)),use);
        progress.textContent="兼容性校验通过。只修改视觉样式、追加模板和倍率，尚未发布。";return;
      }
      const summary=el("div","contract-offer",el("strong","",reply.name),el("p","",reply.reason));
      reply.stages.forEach((s,i)=>summary.append(el("div","contract-phase",el("b","",`阶段 ${i+1} · ${s.duration?+(s.duration/30).toFixed(2)+" 秒":"至本夜结束"}`),
        ...s.effects.map(e=>el("div",e.kind==="cost"||e.value<0?"contract-cost":"",line(config,e))))));
      answer.append(summary,row(el("label","check",keep,"保留自定义名称"),use));
      progress.textContent="已通过校验。仅替换名称和阶段效果，保留抽取条件及互斥关系，尚未保存或发布。";
    });
    box.append(el("div","contract-grid",txt(adapter?"只发送本次目标、角色标识、前摇和兼容模板、当前适配与匹配的模拟摘要。":"只发送你的描述、当前阶段、可用状态编号及匹配的模拟摘要。不会自动发布。"),
      field("想要什么效果？ · 最多 400 字",askFor),picker.element,
      show,snap,send,progress,answer));
    return box;
  };

  // The lab is deliberately deterministic: one fixed night, no random signing pool or draft.
  let bench=null;
  window.pactCompare = ({config,pact,api}) => {
    const box=el("details","contract-widget bench",el("summary","","单夜对照实验 · A / B"));
    const defaultParty=[["nut","pea","classic-sunflower"],["classic-buckethead","charger","normal"]];
    const data=structuredClone(bench??{night:8,side:"plants",teams:defaultParty.map(kinds=>kinds.map((kind,i)=>({kind,star:3,col:[1,3,4][i],row:[4,3,5][i]})))});
    if(pact.side!=="both")data.side=pact.side;
    const start=btn("对比相同阵容","accent"),output=el("div","contract-grid"),parties=el("div","contract-grid");
    const sides=[["plants","植物"],["zombies","僵尸"]];
    const side=select(sides.filter(([s])=>pact.side==="both"||s===pact.side),data.side);
    function changed(){bench=structuredClone(data);output.replaceChildren();}
    side.onchange=()=>{data.side=side.value;changed();};
    function num(obj,k,max,label){
      const n=input(obj[k],"number");n.min=1;n.max=max;n.step=1;n.setAttribute("aria-label",label);
      n.oninput=()=>{obj[k]=Number(n.value);changed();};return n;
    }
    function render(){
      parties.replaceChildren();
      data.teams.forEach((team,i)=>{
        const [s,title]=sides[i];const list=config.units.filter(u=>u.side===s).map(u=>[u.kind,u.name]);
        const plus=btn("添加","compact");plus.disabled=team.length>=10;
        plus.onclick=()=>{
          for(let j=0;j<49;j++){
            const col=1+Math.floor(j/7),r=1+j%7;
            if(!team.some(f=>f.col===col&&f.row===r)){team.push({kind:list[0][0],star:2,col,row:r});break;}
          }
          changed();render();
        };
        const seats=el("div","contract-team",row(el("b","",title),txt("星级 · 列 · 行"),plus));
        team.forEach((f,n)=>{
          const who=select(list,f.kind);who.onchange=()=>{f.kind=who.value;changed();};
          const drop=btn("−","compact");drop.disabled=team.length===1;drop.setAttribute("aria-label","移除第"+(n+1)+"名角色");
          drop.onclick=()=>{team.splice(n,1);changed();render();};
          seats.append(el("div","contract-seat",who,num(f,"star",5,"星级"),num(f,"col",7,"列"),num(f,"row",7,"行"),drop));
        });
        parties.append(seats);
      });
    }
    render();
    const params=()=>({config,duel:{id:pact.id,...data}});
    start.onclick=async()=>{
      const snap=JSON.stringify(params());output.replaceChildren(txt("正在运行两次相同开局的战斗…"));start.disabled=true;
      try{
        const {before,after}=await api("compare",params());
        if(snap!==JSON.stringify(params()))throw new Error("参数已变动，请重新测试。");
        const numbers=v=>`输出 ${v.damage}　治疗 ${v.heal}　存活 ${v.live}　余血 ${v.hp}`;
        const view=(label,x)=>el("div","contract-offer",row(el("b","",label),txt(`${x.winner===null?"平局":sides[x.winner][1]+"胜"} · ${(x.frames/30).toFixed(1)} 秒`)),
          ...x.sides.map((v,i)=>el("div","",sides[i][1]+"　"+numbers(v))));
        output.replaceChildren(view("A · 无契约",before),view("B · "+pact.name,after),txt("单夜结果不代表胜率。重新预览时，模型可看到与当前配置匹配的对照摘要，不发送阵容明细。"));
      }catch(e){output.replaceChildren(el("div","contract-cost",e.message));}
      finally{start.disabled=false;}
    };
    box.append(el("div","contract-grid",txt("同夜次、同阵型、同种子。A 不签约，B 只让所选一方签订当前契约，未启用的草稿也可试打，不受抽取夜次限制。双方各 1–10 人，列 1 靠前，行列均为 1–7。"),
      row(field("签订方",side),field("夜次",num(data,"night",30,"夜次"))),parties,start,output));
    return box;
  };
})();

// Lifetime is one desktop session. Only reviewed values go back to the editor.
(() => {
  "use strict";
  const scopes={hp:"仅生命值",units:"角色基础数值",tactics:"角色、羁绊、上限和状态"};
  const names={hp:"生命值",atk:"攻击力",interval:"攻击间隔",range:"攻击范围",speed:"移动速度",skill:"技能强度",duration:"持续帧数",period:"间隔帧数",power:"强度",max_stacks:"层数"};
  const example="基于已配置的羁绊和叠加上限，检查两个阵营的开场爆发风险。只调整相关植物和僵尸的生命值，逐项说明理由，不改动其他数值。";
  let scope="hp";
  let state,undo;
  const fresh=cfg=>({base:JSON.stringify(cfg),turns:[],rows:new Map(),draft:"",filter:"all"});
  const tuple=({id,before,after})=>({id,before,after});
  window.councilView = ({prior,config,api,apply,run,notice,openModels,isCurrent,mods,matched,ui})=>{
    const {div,node,btn,field,small,text,block,badge,title,select,check,heading}=ui;
    const now=JSON.stringify(config);
    const stale=state && state.base!==now && state.rows.size;
    if(state?.base!==now)state=fresh(config);
    const session=state;
    if(prior)session.draft=prior;
    if(undo?.base!==now)undo=null;
    function guard(){
      if(!isCurrent() || state!==session || JSON.stringify(config)!==session.base)throw new Error("编辑区已有变化，请重新进入全局对话。");
    }
    const history=div("c-log");history.setAttribute("aria-live","polite");
    const list=div("c-items"),count=small(""),preview=div("c-preview"),review=div("c-review");
    const prompt=node("textarea",{rows:4,maxLength:400,placeholder:"例如：让当前勾选的前排更耐打，在建议值上再增加 10%",value:session.draft});
    const problem=div("c-error");problem.setAttribute("role","status");
    const provider=window.providerPicker({api,notice,open:openModels,onChange:()=>invalidate()});
    const picker=select(scopes,scope,v=>{scope=v;invalidate();});
    const send=btn("确认发送一次",submit,"primary"),local=btn("本地估算生命值",estimate,"compact"),show=btn("预览并核对",prepare,"accent");
    const applyBtn=btn("应用勾选项",commit,"primary"),all=btn("全选",()=>mark(true),"compact"),none=btn("全不选",()=>mark(false),"compact");
    const filter=select({all:"全部项目",plants:"植物",zombies:"僵尸",other:"通用",selected:"已勾选"},session.filter,v=>{session.filter=v;renderRows();});
    const selected=()=>Array.from(session.rows.values()).filter(r=>r.checked);
    let snapshot=null;
    const invalidate=()=>{snapshot=null;preview.replaceChildren();problem.textContent="";};

    prompt.oninput=()=>{session.draft=prompt.value;invalidate();};
    function fill(value){prompt.value=value;prompt.oninput();prompt.focus();}
    function transcript(){
      history.replaceChildren(...session.turns.flatMap(t=>[div("c-user",t.question),div("c-reply",small(t.by),div("",t.summary))]));
      if(!session.turns.length)history.append(div("c-intro",node("strong","","从你的羁绊开始"),div("", "可以一次调整多个角色。生成后勾选任意几行继续追问，其他数值会原样保留。")));
      history.scrollTop=history.scrollHeight;
    }
    function describe(r){
      const [group,index,f,...tail]=r.path;
      if(group==="caps")return {label:"全队叠加上限",field:mods[index]+" ‰",side:"other"};
      const x=config[group][index];
      return {label:x.name,side:x.side??"other",field:group==="bonds"?`${x.tiers[tail[0]].need} 人 · ${mods[tail[2]]} ‰`:names[f]??f};
    }
    function mark(value){
      for(const r of visible())r.checked=value;invalidate();renderRows();
    }
    function visible(){
      return Array.from(session.rows.values()).filter(r=>session.filter==="all" || (session.filter==="selected" ? r.checked : describe(r).side===session.filter));
    }
    function refresh(){
      const n=selected().length, size=session.rows.size;
      count.textContent=`已选 ${n} / ${size} · 跨筛选保留`;
      applyBtn.textContent=`应用勾选的 ${n} 项`;applyBtn.disabled=!n;
      show.textContent=size?`预览追问 · ${n} 项`:"预览并核对";
      picker.disabled=Boolean(size);local.disabled=Boolean(size)||scope!=="hp";
      filter.disabled=all.disabled=none.disabled=!size;
    }
    function renderRows(){
      const rows=visible();
      const top=list.scrollTop;
      list.replaceChildren(...rows.map(r=>{
        const d=describe(r), toggle=node("input",{type:"checkbox",checked:r.checked,"aria-label":"勾选"+d.label+d.field});
        const input=node("input",{type:"number",min:r.min,max:r.max,step:1,value:r.after??"",required:true,"aria-label":d.label+d.field+"新值"});
        const diff=small("");
        const el=div("c-change",div("c-line",toggle,div("c-what",node("strong","",d.label),small(d.field)),text(`${r.before} →`),input),
          div("c-why",diff,text(r.reason)));
        const paint=()=>{
          el.classList.toggle("c-picked",r.checked);
          const n=r.after-r.before;diff.textContent=input.validity.valid?`${n>0?"+":""}${n}`:`范围 ${r.min}–${r.max}`;
          diff.className=n>=0?"c-plus":"c-minus";
        };
        toggle.onchange=()=>{r.checked=toggle.checked;invalidate();paint();refresh();if(session.filter==="selected")renderRows();};
        input.oninput=()=>{r.after=input.value===""?null:Number(input.value);invalidate();paint();};
        paint();return el;
      }));
      if(!rows.length)list.append(div("c-empty",session.rows.size?"当前筛选没有项目。":"生成建议后，在这里审核原值、建议值和理由。所有数值均可直接修改。"));
      list.scrollTop=top;refresh();
    }
    function request(){
      const proposals=Array.from(session.rows.values()).map(tuple);
      if(proposals.length && !selected().length)throw new Error("请先勾选想继续调整的项目，或清空后开始新对话。");
      const intent=prompt.value.trim();if(!intent)throw new Error("请描述你希望修改的内容。");
      const round={history:session.turns.slice(-4).map(t=>t.question),proposals,selected:selected().map(r=>r.id)};
      return {config,scope,intent,round,...provider.read(true)};
    }
    function accept(question,by,result){
      guard();
      for(const r of result.changes){
        session.rows.set(r.id,{...r,checked:true});
      }
      session.turns.push({question,by,summary:result.summary});
      session.filter=filter.value="all";prompt.value=session.draft="";invalidate();transcript();renderRows();
    }
    async function prepare(){
      await run("在本机核对待发送的数据…",async()=>{
        guard();invalidate();const q=request();
        const dest=q.model?new URL(q.baseUrl):null;
        const v=await api("team-preview",q);guard();snapshot={value:JSON.stringify(q),hash:v.previewHash};
        preview.append(node("strong","",`${dest?dest.origin+" · "+q.model:"仅预览，尚未选择模型"} · ${v.bytes.toLocaleString()} 字节`),
          small("将发送角色与羁绊名称、配置摘要、匹配的模拟统计、最近四轮目标和当前提案。不含存档、密钥或逐帧日志。固定规则另计。"),
          node("details","",node("summary","","检查发送内容"),node("pre","",JSON.stringify(v.context,null,2))),send);
        preview.scrollIntoView({block:"nearest"});
      });
    }
    function submit(){
      run("等待模型分析…",async()=>{
        guard();const q=request();
        if(!snapshot || snapshot.value!==JSON.stringify(q))throw new Error("内容已变化，请重新预览。");
        const reply=await api("team-chat",{...q,...provider.read(),previewHash:snapshot.hash});
        accept(q.intent,q.model,reply);
      });
    }
    function estimate(){
      run("按羁绊与上限估算…",async()=>{
        guard();const r=await api("team-local",{config});accept("估算双边生存压力","本机计算 · 未调用模型",r);
      });
    }
    function commit(){
      run("校验全部选中项…",async()=>{
        guard();
        const proposals=selected().map(tuple);
        const {config:result}=await api("team-apply",{config,scope,round:{proposals}});guard();
        undo={base:JSON.stringify(result),original:structuredClone(config)};
        state=fresh(result);apply(result);notice(`已将 ${proposals.length} 项应用到编辑区。尚未保存或发布，可先模拟验证。`,"info");
      });
    }
    const reset=btn("新对话",()=>{state=fresh(config);apply(config,true);},"compact bare");
    const back=undo && btn("撤销本批",()=>{guard();const prev=undo.original;undo=null;state=fresh(prev);apply(prev);notice("已撤销刚才的批量应用。","info");},"compact");
    const right=block(title("改动审核",count),div("c-tools",filter,all,none),list,
      div("c-tools",btn("再高一点",()=>fill("以勾选项当前建议值为基准，再提高约 10%，逐项校验上限。"),"compact"),back,applyBtn),
      small("仅应用勾选项，其他提案将丢弃。应用不等于发布；可先运行模拟或撤销本批。"));
    review.append(right);
    const left=block(title("平衡顾问",reset),history,provider.element,field("可调整范围",picker),field("调整目标",prompt),
      div("c-tools",btn("防开场秒杀",()=>fill(example),"compact"),local,show),problem,preview);
    transcript();renderRows();
    return div("",heading("全局对话","基于当前编辑区生成提案，未经审核不会改动任何数值。",badge(matched?"已关联模拟":"仅当前配置",matched?"plants":"both")),
      stale && div("notice warn","编辑区已经变化，旧提案已清除，请重新分析。"),div("c-grid",left,review));
  };
})();

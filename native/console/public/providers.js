// Shared selector carries only public metadata. Saved keys never round-trip to the renderer.
(() => {
  "use strict";
  const defaults = {
    openai:{name:"本机 · OpenAI",label:"OpenAI · Chat Completions",baseUrl:"http://127.0.0.1:8317/v1",model:"gpt-6.2-sol",effort:"high",suffix:"/chat/completions"},
    anthropic:{name:"Claude",label:"Anthropic · Claude Messages",baseUrl:"https://api.anthropic.com",model:"claude-sonnet-4-5",effort:"",suffix:"/v1/messages"},
    gemini:{name:"Gemini",label:"Google · Gemini",baseUrl:"https://generativelanguage.googleapis.com",model:"gemini-2.5-flash",effort:"",suffix:"/v1beta/models/{模型}:generateContent"},
  };
  const efforts={"":"模型默认",low:"低 · low",medium:"中 · medium",high:"高 · high"};
  let saved={profiles:[],active:"",vault:null},problem="",current="";
  const el=(tag,cls,...content)=>{const n=document.createElement(tag);n.className=cls;n.append(...content);return n;};
  const box=(cls,...children)=>el("div",cls,...children);
  const note=text=>el("small","pv-note",text);
  const btn=(name,cls="")=>{const n=el("button",cls,name);n.type="button";return n;};
  const field=(label,node,...after)=>el("label","field",el("span","",label),node,...after);
  const input=(value,type="text")=>{
    const n=el("input","");n.type=type;n.value=value;n.autocomplete=type==="password"?"new-password":"off";n.spellcheck=false;return n;
  };
  const choice=(list,selected)=>{
    const n=el("select","");
    for(const [value,name] of list){const item=el("option","",name);item.value=value;n.append(item);}
    n.value=selected;return n;
  };
  const profile=id=>saved.profiles.find(p=>p.providerId===id);
  const secretState=p=>p.remember?"系统已记住":p.hasKey?"本次已填写":"未填密钥";
  const getPublic=({providerId,baseUrl,model,protocol,effort})=>({providerId,baseUrl,model,protocol,effort});
  window.loadProviders=async api=>{
    try{saved=await api("providers",{action:"list"});problem="";}
    catch(e){problem=e.message||"模型设置暂不可用。";}
  };
  window.providerPicker=({open,onChange}={})=>{
    const root=box("pv-picker"),more=btn(saved.profiles.length?"管理服务":"配置模型","compact");
    const detail=note("");
    const pick=choice(saved.profiles.map(p=>[p.providerId,p.name]),profile(current)?current:saved.active);
    pick.setAttribute("aria-label","本次使用的模型服务");
    function show(){
      const item=profile(pick.value);
      detail.textContent=item?[defaults[item.protocol].label,item.model,item.effort||"默认推理",secretState(item),item.baseUrl].join("  ·  ")
        :problem||"尚未配置模型。可先在本机预览，或在模型设置里添加服务。";
    }
    more.onclick=()=>open?.();more.hidden=!open;
    if(saved.profiles.length)root.append(box("pv-rail",pick,more),detail);
    else root.append(box("pv-rail",detail,more));
    show();pick.onchange=()=>{current=pick.value;show();onChange?.();};
    return {element:root,read(preview=false){
      const p=profile(pick.value);
      if(!p){if(preview)return {};throw new Error(problem||"请先到模型设置添加一组服务，再发送请求。");}
      return getPublic(p);
    }};
  };

  window.providersView=({api,notice=()=>{}})=>{
    const panel=box("pv-page");
    let busy=false;
    function render(id=saved.active,message="",level=""){
      const prev=profile(id),original=prev||defaults.openai;
      const name=input(original.name);name.maxLength=40;
      const protocol=choice(Object.entries(defaults).map(([k,v])=>[k,v.label]),prev?.protocol||"openai");
      const base=input(original.baseUrl,"url"),model=input(original.model),effort=choice(Object.entries(efforts),original.effort);
      const key=input("","password"),remember=input("","checkbox"),clear=input("","checkbox");
      key.maxLength=512;key.placeholder=prev?.hasKey?"留空沿用此服务的密钥":"填模型 API Key，本机免密服务可留空";
      remember.checked=!!prev?.remember;remember.disabled=!saved.vault;
      const help=note(""),retained=note(""),strength=field("推理强度",effort);
      function update(){
        const spec=defaults[protocol.value];
        help.textContent=`使用 HTTPS，只有本机允许 HTTP。地址可包含完整接口，缺失时自动补齐 ${spec.suffix}。`;
        strength.hidden=protocol.value!=="openai";
        const changed=prev && (prev.protocol!==protocol.value||prev.baseUrl!==base.value.trim());
        retained.textContent=changed&&prev.hasKey?"地址或协议已改变，不能沿用旧密钥；请重新输入，或勾选清除。":"请输入模型服务的密钥，不是后台管理密钥。密钥不会随游戏配置导出。";
        retained.className=changed&&prev.hasKey?"pv-note pv-alert":"pv-note";
      }
      let prior=protocol.value;
      protocol.onchange=()=>{
        const next=defaults[protocol.value];
        if(!name.value||name.value===defaults[prior].name)name.value=next.name;
        base.value=next.baseUrl;model.value=next.model;effort.value=next.effort;key.value="";
        prior=protocol.value;update();
      };
      base.oninput=()=>{key.value="";update();};
      key.oninput=()=>{if(key.value)clear.checked=false;};
      clear.onchange=()=>{if(clear.checked){key.value="";remember.checked=false;}};
      update();
      const create=btn("新增服务","compact accent"),save=btn("保存并设为默认","primary"),test=btn("测试连接","accent");
      const active=btn("设为默认","compact"),remove=btn("删除此服务","compact danger");
      const status=el("p","pv-status "+level,message||problem);status.setAttribute("role","status");
      const controls=box("pv-rail",save,test);
      const tell=(text,kind="")=>{status.textContent=text;status.className="pv-status "+kind;};
      async function call(body,progress){
        if(busy)return;busy=true;tell(progress);
        const nodes=Array.from(panel.querySelectorAll("button,input,select")).filter(item=>!item.disabled);
        nodes.forEach(item=>item.disabled=true);
        try{
          const next=await api("providers",body);
          if(body.action==="test"){tell(`连接成功 · ${next.ms} 毫秒。仅验证服务可返回文本，未发送游戏配置。`,"ok");return;}
          key.value="";saved=next;current=next.active;problem="";
          const msg=next.warning||(body.action==="delete"?"已删除模型服务。":body.action==="select"?"已设为默认服务。":"已保存。各模型功能可直接选择此服务。");
          render(saved.active,msg,next.warning?"warn":"ok");notice(msg,next.warning?"warn":"info");
        }catch(e){tell(e.message||"操作未完成。","err");}
        finally{busy=false;nodes.forEach(item=>item.disabled=false);}
      }
      const request=action=>({action,providerId:prev?.providerId,name:name.value.trim(),protocol:protocol.value,baseUrl:base.value.trim(),
        model:model.value.trim(),effort:effort.value,apiKey:key.value,remember:remember.checked,clear:clear.checked});
      save.onclick=()=>call(request("save"),"正在保存到个人设置…");
      test.onclick=()=>call(request("test"),"正在测试连接，请稍候…");
      active.onclick=()=>call({action:"select",providerId:prev.providerId},"正在设置默认服务…");
      create.onclick=()=>render("");
      if(prev){
        const cancel=btn("取消","compact"),erase=btn("确认删除","danger compact");
        const confirm=box("pv-rail",note("同时删除此服务的本机密钥？"),cancel,erase);confirm.hidden=true;
        remove.onclick=()=>{confirm.hidden=false;remove.hidden=true;};
        cancel.onclick=()=>{confirm.hidden=true;remove.hidden=false;};
        erase.onclick=()=>call({action:"delete",providerId:prev.providerId},"正在删除…");
        controls.append(remove,confirm);
      }
      const entries=box("pv-profiles");
      if(!saved.profiles.length)entries.append(note("尚未添加服务。先填右侧资料，即可在所有模型面板复用。"));
      for(const p of saved.profiles){
        const b=btn("", "pv-card");
        b.replaceChildren(box("pv-rail",el("strong","",p.name),saved.active===p.providerId?el("span","pv-badge","默认"):""),
          note(p.model),note(secretState(p)));
        b.setAttribute("aria-pressed",String(p===prev));b.onclick=()=>render(p.providerId);entries.append(b);
      }
      const left=box("pv-panel",box("pv-rail",el("h2","",`我的服务 · ${saved.profiles.length}`),create),entries,
        note("在同一账户下共用。切换默认服务不会更改任何游戏数值，也不会自动联系模型。"));
      const settings=box("pv-panel",box("pv-rail",el("h2","",prev?"编辑服务":"新服务"),
        prev && saved.active!==prev.providerId?active:prev?el("span","pv-badge","默认服务"):""),
        box("pv-pair",field("显示名称",name),field("接口协议",protocol)),field("Base URL",base,help),
        box("pv-pair",field("模型 ID",model),strength),field("API Key",key,retained),
        box("pv-checks",el("label","",remember,saved.vault?`使用 ${saved.vault} 记住密钥`:"当前环境只支持临时密钥"),
          prev?.hasKey?el("label","",clear,"清除旧密钥"):""),
        note("不勾选记住时，密钥仅在本机管理服务运行期间有效。测试会向上述地址发送一次简短请求，可能计费，不会自动保存。"),
        status,controls);
      settings.oninput=()=>{if(!busy)tell("");};
      panel.replaceChildren(el("h1","","模型设置"),note("配置一次，在角色、羁绊、状态、契约、动作和顾问等面板中复用。请只连接你信任的服务。"),
        box("pv-layout",left,settings));
    }
    render();return panel;
  };
})();

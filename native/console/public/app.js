'use strict';
// All text from configs, the simulation and the model is rendered as text, never as markup.
const $ = id => document.getElementById(id);
const clone = value => structuredClone(value);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const entries = Object.entries;
const num = value => Number(value).toLocaleString("zh-CN");
const sides = { plants: "植物", zombies: "僵尸" };
const events = { basic: "普攻命中", skill: "技能命中", ult: "大招命中", hit: "任意命中" };
const stacking = { refresh: "刷新时长", stack: "叠加层数", extend: "延长时长" };
const mods = { basic: "普攻伤害", skill: "技能伤害", ult: "大招伤害", hp: "生命值", armor: "护甲", guard: "减伤", haste: "攻击速度", speed: "移动速度", healing: "治疗量", dot: "持续伤害" };
const unitFields = { hp: ["生命值", 1, 10000], atk: ["攻击力", 0, 2000], interval: ["攻击间隔", 1, 300, "帧"], range: ["攻击范围", 0, 16000, "千分格"], speed: ["移动速度", 0, 5000], skill: ["技能强度", 0, 30000, "‰"] };
const statusFields = { duration: ["持续时间", 1, 900, "帧"], period: ["作用间隔", 1, 900, "帧"], power: ["效果强度", 0, 1000, "‰"], max_stacks: ["最大层数", 1, 5, "层"] };
const procFields = { chance: ["触发概率", 1, 1000, "‰"], cooldown: ["冷却时间", 0, 900, "帧"] };
const icons = {
  skins: "M12 3a9 9 0 0 0 0 18h1a2 2 0 0 0 2-2l-1-3q0-2 2-2h3q3 0 2-4a9 9 0 0 0-9-7M6 12h.1m2-4h.1m4-1h.1m4 2h.1",
  workbench: "M12 2 2 7v10l10 5 10-5V7L12 2ZM2 7l10 5 10-5M12 12v10",
  units: "M15 20v-1a6 6 0 0 0-12 0v1M9 3a4 4 0 1 0 .01 8A4 4 0 0 0 9 3ZM16 4a4 4 0 0 1 0 7m1 3a6 6 0 0 1 4 6",
  bonds: "M9 15l6-6M8 9l4-4a5 5 0 0 1 7 7l-3 3M16 15l-4 4a5 5 0 0 1-7-7l3-3",
  statuses: "m13 2-10 12h8l-1 8 11-13h-9l1-7Z",
  pacts: "M5 3h14v15l-7 4-7-4zM12 6l1.5 3.5L17 11l-3.5 1.5L12 16l-1.5-3.5L7 11l3.5-1.5z",
  adapters: "M4 5h10m-4-3 4 3-4 3M3 12h18m-4-4 4 4-4 4M4 19h10m-4-3 4 3-4 3",
  tuning: "M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z",
  providers: "M4 7h10m4 0h2M4 17h2m4 0h10M14 4v6h4V4zm-8 10v6h4v-6z",
  flares: "M10 2 3 14h7l-1 8 12-14h-8l2-6z",
  simulate: "M4 20v-8m7 8V4m7 16V9",
  council: "M4 3h16v13H9l-5 5ZM8 8h8M8 12h5",
  ai: "M10 4c0 5 3 8 8 8-5 0-8 3-8 8 0-5-3-8-8-8 5 0 8-3 8-8ZM19 2v6m-3-3h6m-3 12v4m-2-2h4",
  history: "M3 12a9 9 0 1 0 2-6L3 9m0-5v5h5m4-2v5l3 2",
  save: "M4 3h13l4 4v14H4zM8 3v6h8V3M8 21v-7h9v7",
  check: "m4 12 5 5L20 6", publish: "M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5",
  search: "M10 3a7 7 0 1 0 .01 14A7 7 0 0 0 10 3Zm5 12 6 6", plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6 6 18", play: "M6 3v18l15-9z",
  hp: "M12 21 3 12A5.7 5.7 0 0 1 12 5a5.7 5.7 0 0 1 9 7Z", atk: "M8 14 18 4h3v3L11 17m-6-6 9 9M3 21l6-6",
};
function icon(name) {
  const svg = tag => document.createElementNS("http://www.w3.org/2000/svg", tag);
  const el = svg("svg"), path = svg("path");
  el.setAttribute("viewBox", "0 0 24 24"); el.setAttribute("aria-hidden", "true");
  path.setAttribute("d", icons[name]); el.append(path); return el;
}
function node(tag, attributes, ...children) {
  const el = document.createElement(tag);
  if (typeof attributes === "string") el.className = attributes;
  else for (const [key, value] of entries(attributes || {})) {
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key.startsWith("aria-")) el.setAttribute(key, value);
    else el[key] = value;
  }
  el.append(...children.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false));
  return el;
}
const div = (cls, ...c) => node("div", cls, ...c);
const row = (...c) => div("row", ...c);
const between = (...c) => div("between", ...c);
const text = (s, cls = "") => node("span", cls, s);
const small = s => node("small", "muted", s);
const note = s => node("p", "note", s);
const title = (s, action) => between(node("h2", "", s), action);
const block = (...c) => node("section", "panel", ...c);
const empty = s => div("empty", s);
const btn = (label, onclick, className = "", glyph) => node("button", {type: "button", className, onclick}, glyph && icon(glyph), label);
const remove = onclick => btn("移除", onclick, "danger compact");
const field = (name, control, help) => node("label", "field", text(name), control, help && small(help));
const badge = (label, tone = "") => text(label, "badge " + tone);
function select(options, value, change) {
  const el = node("select", {onchange: e => change(e.target.value)}, entries(options).map(([k, label]) => node("option", {value:k}, label)));
  el.value = value; return el;
}
const check = (name, checked, set, cls = "check") => node("label", cls, node("input", {type:"checkbox", checked, onchange:e => set(e.target.checked)}), text(name));
function portrait(u, size = "") {
  const el = div("portrait " + size, text(u.name.slice(0,1)));
  if (/^[a-zA-Z0-9_-]+$/.test(u.kind)) {
    const img = node("img", {alt:"", decoding:"async", onerror:() => img.remove(), onload:() => el.firstChild.hidden = true});
    img.src = "portraits/" + u.kind + ".png"; el.append(img);
  }
  return el;
}
let navigation=0;
const pages = { flares:"分路强光", providers:"模型设置", units: "角色数值", bonds: "阵容羁绊", statuses: "异常与增益", pacts: "夜幕契约", adapters: "动作适配", tuning: "全局微调", workbench: "3D 试验工作台", skins:"皮肤工坊", simulate: "批量数值模拟", council: "全局对话", ai: "单项建议", history: "版本记录" };
const groups = { "战斗配置": ["units", "bonds", "statuses", "pacts", "adapters", "flares", "tuning"], "试验与外观": ["workbench", "skins", "simulate"], "模型与优化": ["council", "ai", "providers"], "发布管理": ["history"] };
const pick = {units:0, bonds:0, statuses:0, pacts:0, adapters:0};
const filter = {units:"all", statuses:"all", bonds:"all", pacts:"all", adapters:"all"};
const query = {units:"", bonds:"", statuses:"", pacts:"", adapters:""};
let data, cfg, saved, page = "units", dirty = false, verified = false, working = false;
let tuneOptions = {intent:""}, previewOptions;
let modelScope = "units", modelId = "", preview, advice;
let games = 10, stats, tested, resultTab = "units";
const unit = kind => cfg.units.find(u => u.kind === kind);
const status = id => cfg.statuses.find(s => s.id === id);
const positive = s => cfg.statuses.indexOf(s) >= 14;
const idOf = obj => obj.kind ?? obj.id;
const shortRev = () => data.revision.slice(0, 10);
function notice(message = "", level = "ok", action) {
  $("messages").replaceChildren();
  if (message) $("messages").append(div("notice " + level, text(level==="err"?window.explainRule(message,cfg):message), action, btn("关闭", () => notice(), "bare compact")));
}
function confirmAction(question, details, agree, action) {
  const box = $("ask");
  $("question").textContent = question; $("details").textContent = details;
  $("choice").replaceChildren(btn("取消", () => box.close()), btn(agree, () => { box.close(); action(); }, "primary"));
  box.showModal();
}
const hasUnsavedChanges = () => dirty || window.hasUnsavedSkin?.();
function updateTitle() {
  // Native close/quit checks this marker without triggering beforeunload.
  document.title=(hasUnsavedChanges()?"* ":"")+"夜光花园 · 战斗管理中心";
}
function header() {
  updateTitle();
  $("state").textContent = dirty ? "有未保存的更改" : data.draft ? "草稿已保存" : "与发布版一致";
  if (verified) $("state").textContent += " · 已校验";
  $("state").className = dirty ? "dirty" : "";
  $("revision").textContent = "发布版 · " + shortRev();
}
function touch() {
  dirty = !same(cfg, saved); verified = false; preview = advice = null;
  notice(); header();
}
function mutate(fn) {
  const positions=[".gallery", ".editor"].map(selector=>[selector,document.querySelector(selector)?.scrollTop ?? 0]);
  fn(); touch(); draw();
  for (const [selector, top] of positions) {const el = document.querySelector(selector); if (el) el.scrollTop = top;}
}
function go(next, i) {
  if (i !== undefined) { pick[next] = i; query[next] = ""; filter[next] = "all"; }
  if (page === "ai") {
    document.querySelectorAll("input[type=password]").forEach(el => el.value = "");
    preview = advice = null;
  }
  const pending=next==="simulate"||next==="workbench"||next==="skins";
  if(pending){
    page=next; notice();window.scrollTo(0,0);
    $("pageTitle").textContent=pages[next];
    $("main").replaceChildren(div("boot-screen",div("loader"),node("strong","",`正在准备${pages[next]}…`),small("使用当前编辑区数值，不会改动发布版。")));
    const id=++navigation;
    const finish=()=>{if(id!==navigation)return; ++navigation; draw();};
    const fallback=setTimeout(finish,120);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(fallback);finish();}));
    return;
  }
  ++navigation;
  page = next; notice(); draw(); window.scrollTo(0, 0);
}
function modelButton(scope, object) {
  return btn("模型建议", () => { modelScope = scope; modelId = idOf(object); go("ai"); }, "compact bare", "ai");
}
function council(){
  const config=cfg;
  const prior=questionFromLab;questionFromLab=undefined;
  return window.councilView({prior,openModels:()=>go("providers"),config,api,run,notice,mods,matched:stats && same(config,tested),
    isCurrent:()=>page==="council" && cfg===config,
    apply:(value,redrawOnly=false)=>{cfg=value;if(!redrawOnly)touch();draw();},
    ui:{div,node,btn,field,small,text,block,badge,title,select,check,heading}});
}
function draw() {
  $("nav").replaceChildren(...entries(groups).map(([group, keys]) => {
    if (keys.includes(page)) $("group").textContent = group;
    return div("nav-group", small(group), keys.map(k => {
      const b = btn(pages[k], () => go(k), k === page ? "current" : "", k);
      if (k === page) b.setAttribute("aria-current", "page");
      if (Array.isArray(cfg[k]) && k!=="flares" || k === "pacts" || k === "adapters") b.append(small(cfg[k]?.length ?? 0));
      return b;
    }));
  }));
  $("pageTitle").textContent = pages[page];
  $("tools").hidden=page==="skins";
  header();
  $("main").replaceChildren(({workbench:bench,skins:wardrobe,providers:()=>window.providersView({api,notice}),flares:()=>studio().flares(cfg),units:catalog, statuses:catalog, bonds:catalog, pacts:catalog, adapters:catalog, tuning, simulate, ai, council, history:versions})[page]());
}
function numeric(obj, key, [name, min, max, suffix], live) {
  const hint = small("");
  const setHint = () => {
    const v = obj[key];
    const good = Number.isInteger(v) && v >= min && v <= max;
    el.setAttribute("aria-invalid", String(!good));
    hint.textContent = !good ? `请填 ${min}–${max}${suffix??""}，只接受整数` : suffix === "帧" ? `${+(v/30).toFixed(2)} 秒`
      : suffix === "‰" ? `${v/10}%` : suffix === "千分格" ? `${v/1000} 格` : `${min} – ${max}`;
  };
  const el = node("input", {type:"number", required:true, value:obj[key] ?? "", min, max, step:1,
    oninput:() => { obj[key] = Number.isFinite(el.valueAsNumber) ? el.valueAsNumber : null; setHint(); touch(); live?.(); }});
  setHint();
  return node("label", "field", text(name), div("numeric", el, suffix && small(suffix)), hint);
}
const fields = (obj, spec, live) => div("fields", entries(spec).map(([k, desc]) => numeric(obj,k,desc,live)));
const modFields = obj => fields(obj, Object.fromEntries(entries(mods).map(([key,name]) => [key,[name,0,500,"‰"]])));
function editText(obj, key, label, max, live, pattern) {
  const input = node("input", {type:"text", required:true, value:obj[key], oninput: e => {
    obj[key] = e.target.value; validate(); touch(); live?.();
  }});
  const validate = () => {
    const v = input.value;
    input.setAttribute("aria-invalid", String(!v || v.trim() !== v || [...v].length > max || (pattern && !pattern.test(v))));
  };
  validate(); return field(label, input, pattern ? "小写字母、数字、_ 或 -，最多 32 字符" : `最多 ${max} 字符，无首尾空格`);
}
function toggle(obj) {
  return check(obj.enabled ? "已启用" : "已关闭", obj.enabled, value => mutate(() => obj.enabled = value), "toggle");
}
function tabs(labels, active, change) {
  return div("tabs", entries(labels).map(([key, label]) => {
    const b = btn(label, () => change(key), key === active ? "on" : "");
    b.setAttribute("aria-pressed", String(key === active)); return b;
  }));
}
const heading = (heading, desc, action) => div("heading", div("", node("h1", "", heading), note(desc)), action);
const scopeNames = {units:"角色", bonds:"羁绊", statuses:"状态"};
const tone = s => positive(s) ? "plants" : "zombies";
function swatch(color) {
  const el = text("", "swatch"); if (/^#[0-9a-f]{6}$/i.test(color)) el.style.backgroundColor = color; return el;
}
function statusName(id) { const s = status(id); return !s ? id : s.name + (s.enabled ? "" : "（已关闭）"); }
function statusSelect(p) {
  return field("挂载状态", select(Object.fromEntries(cfg.statuses.map(s => [s.id,statusName(s.id)])), p.status, v => mutate(() => p.status = v)));
}
function procBox(p, drop) {
  const def = status(p.status);
  return div("subpanel", between(row(swatch(def?.color), text(def && positive(def) ? "增益给自身" : "异常给命中目标"), !def?.enabled && badge("已关闭")), remove(drop)),
    div("fields", statusSelect(p), field("触发事件", select(events,p.event,v => {p.event = v; touch();}))), fields(p, procFields));
}
const freshProc = () => ({event:"basic", status:(cfg.statuses.find(s=>s.enabled) || cfg.statuses[0]).id, chance:100, cooldown:30});
function personal(u) {
  const assigned = cfg.triggers.filter(t => t.kind === u.kind);
  const add = () => {
    if (cfg.triggers.length >= 128) return notice("全局个人触发已达到 128 条。", "warn");
    for (const event of Object.keys(events)) for (const s of cfg.statuses) {
      if (!assigned.some(t => t.proc.event === event && t.proc.status === s.id)) {
        return mutate(() => cfg.triggers.push({kind:u.kind, proc:{...freshProc(),event,status:s.id}}));
      }
    }
    notice("该角色已设置全部可用的事件与状态组合。", "warn");
  };
  return div("segment", title(`个人触发 · ${assigned.length}`, btn("添加", add, "compact", "plus")),
    note("同角色不能重复挂载相同事件与状态。状态伤害不会再次触发。"),
    assigned.map(t => procBox(t.proc, () => mutate(() => cfg.triggers.splice(cfg.triggers.indexOf(t), 1)))));
}

// Catalog views share a searchable, data-driven index and an adjacent editor.
function card(item, index, choose) {
  const selected = pick[page] === index;
  const faction = item.side || tone(item);
  const cls = "card " + faction + (selected ? " active" : "");
  const el = btn([], () => choose(index), cls);
  el.setAttribute("aria-pressed", String(selected));
  const name = node("strong", "", item.name || "未命名");
  const label = badge(item.side ? pactSides[faction] : positive(item) ? "增益" : "异常", faction);
  const off = item.enabled === false && badge("关");
  if (page === "units") {
    el.append(between(label, text(String(index+1).padStart(2, "0"), "index")), portrait(item), name,
      div("measures", row(icon("hp"), item.hp ?? "—"), row(icon("atk"), item.atk ?? "—")));
    el.title = item.name + " · 生命值 / 攻击力";
  } else if (page === "pacts") {
    el.append(div("pact-title",label,name,off || badge(rarities[item.rarity],"both")),small(item.id),
      div("pact-trail",item.stages.map(s => text(s.effects.map(e => effectNames[e.kind]).join(" + ")))),
      small(`第 ${item.from ?? "—"} 夜起 · 权重 ${item.weight ?? "—"} · ${item.stages.length} 阶段`));
  } else if (page === "adapters") {
    const a = adapterFor(item), action = actionFor(item);
    el.append(between(row(portrait(item,"tiny " + faction),name),label),small(action?.action ?? "无动作目录"),
      row(a ? badge(styles[a.style],a.style) : badge("未适配"),small(a ? templates[a.template] : "原生动作")));
  } else if (page === "statuses") {
    el.append(between(row(swatch(item.color), name), off || label), small(item.id),
      between(text(stacking[item.stack]), small(`${item.duration ?? "—"} 帧`)));
  } else {
    el.append(between(row(label, name), off || small(`${item.tiers.length} 组加成`)),
      div("faces", item.members.slice(0,6).map(id => portrait(unit(id),"tiny")), item.members.length > 6 && text("+" + (item.members.length-6))),
      small(`${item.members.length} 名成员 · ${item.tiers.map(t=>t.need+" 人").join(" / ")}`));
  }
  return el;
}
function catalog() {
  const key = page, statuses = key === "statuses", bonds = key === "bonds", pacts = key === "pacts", adapters = key === "adapters";
  const all = adapters ? cfg.units : cfg[key] ?? [];
  const categories = {all:"全部", ...(statuses ? {zombies:"异常",plants:"增益"} : pacts ? pactSides : sides)};
  const gallery = div("gallery " + key), counts = small(""), filters = div("");
  const panel = div("editor"), left = div("browser");
  const search = node("input", {type:"search", value:query[key], placeholder:"按名称或 ID 搜索", "aria-label":"按名称或 ID 搜索",
    oninput:() => { query[key] = search.value; refresh(true); }});
  function list() {
    const hits = all.flatMap((x,i) => {
      const side = statuses ? tone(x) : x.side;
      const matches = (x.name + " " + idOf(x)).toLowerCase().includes(query[key].trim().toLowerCase());
      return matches && (filter[key] === "all" || filter[key] === side) ? [i] : [];
    });
    counts.textContent = `共 ${hits.length} ${pacts ? "份" : bonds ? "组" : statuses ? "项" : "名"}`;
    return hits;
  }
  function cards(hits) {
    gallery.replaceChildren(...hits.map(i => card(all[i], i, index => {
      pick[key] = index; refresh(true); panel.scrollTop = 0;
      if (window.matchMedia("(max-width: 840px)").matches) panel.scrollIntoView({block:"start"});
    })));
    if (!hits.length) gallery.append(empty(all.length ? "没有匹配的结果，请调整筛选条件。" : pacts ? "还没有契约，可新建或复制出厂预设。" : "还没有羁绊，点击「新建羁绊」开始。"));
  }
  function refresh(choose) {
    let hits = list();
    if (choose && !hits.includes(pick[key])) pick[key] = hits[0] ?? 0;
    cards(hits);
    const obj = all[pick[key]];
    if (!obj || !hits.length) return panel.replaceChildren();
    const live = () => {
      if (pacts && query[key] && !list().includes(pick[key])) {
        query[key] = search.value = ""; hits = list(); cards(hits); return;
      }
      const i = hits.indexOf(pick[key]);
      if (i >= 0) gallery.children[i].replaceWith(card(obj,pick[key],index => {pick[key]=index;refresh(true);}));
    };
    panel.replaceChildren(pacts ? pactEditor(obj,live) : adapters ? adapterEditor(obj,live) : bonds ? bondEditor(obj, live) : statuses ? statusEditor(obj, live) : unitEditor(obj, live));
  }
  function tabsBar() {
    filters.replaceChildren(tabs(categories,filter[key],next => {filter[key] = next; tabsBar(); refresh(true); gallery.scrollTop = 0;}));
  }
  tabsBar(); refresh(true);
  const intro = {units:"选择角色编辑基础属性、羁绊与个人触发。", statuses:"状态顺序固定。停用后，保留挂载关系和参数。", bonds:"不同种类的正式角色计数，召唤物不计入。",
    pacts:"第 2、5、8 夜抽取。新建和复制的契约默认关闭。", adapters:"沿用角色原有动作，调整表现和普攻追加伤害。"};
  left.append(heading(pages[key], intro[key], pacts ? btn("新建契约",()=>newPact(),"accent compact","plus") : bonds ? btn("新建羁绊", newBond,"accent compact","plus") : counts),
    ...(pacts?[presetPicker()]:[]), div("filters", filters, div("search", icon("search"),search)), gallery);
  return div("catalog " + key, left, panel);
}
function skillTuning(u){
  const group=data.talents[u.kind]??[];
  if(!group.length)return null;
  const reset=()=>mutate(()=>{u.params=group.map(p=>p.value);});
  return div("segment talent-kit",title("专属技能参数",btn("恢复出厂参数",reset,"compact bare")),
    note("下方是这个角色独有的机制。只影响本角色，使用「去试演」即可先看草稿效果。"),
    div("fields",group.map((p,i)=>{
      const slot=numeric(u.params,i,[p.name,p.min,p.max,p.unit]);
      slot.append(small(p.note+" · 默认 "+p.value+p.unit));return slot;
    })));
}
function unitEditor(u, live) {
  const min=(actionFor(u)?.windup??0)+1;
  const growth=studio().stars(u,()=>tryUnit(u.kind));
  const stats={...unitFields,interval:["攻击间隔",min,300,"帧"]};
  const links = cfg.bonds.flatMap((b, i) => b.members.includes(u.kind) ? [btn(b.name + (b.enabled ? "" : " · 关"), () => go("bonds",i), "chip")] : []);
  return block(between(row(portrait(u,"medium " + u.side),div("",node("h2","",u.name),small(u.kind))),row(btn("编辑皮肤",()=>lookAt(u.kind),"compact bare","skins"),modelButton("units",u))),
    div("segment", title("基础属性",badge(sides[u.side], u.side)), fields(u,stats,()=>{growth.update();live();}),
      note(`每秒 30 帧。${u.name}的攻击间隔最短 ${min} 帧（${+(min/30).toFixed(2)} 秒）。${u.kind==="classic-potato-mine"?"地雷保留默认值时按一次性起爆处理。":""}`)),growth.element,skillTuning(u),
    div("segment", title("关联羁绊",btn("查看动作适配",()=>go("adapters",cfg.units.indexOf(u)),"compact")), div("chips",links.length ? links : small("尚未加入羁绊"))), personal(u));
}
function statusEditor(s, live) {
  const hex = node("input", {type:"text", value:s.color, maxLength:7, "aria-label":"十六进制颜色", oninput: () => {
    s.color = hex.value; const valid = /^#[0-9a-f]{6}$/i.test(s.color); hex.setAttribute("aria-invalid",String(!valid));
    if (valid) color.value = s.color; touch(); live();
  }});
  const color = node("input", {type:"color", value:s.color, "aria-label":"选择标记色", oninput:() => {
    s.color = hex.value = color.value.toUpperCase(); hex.setAttribute("aria-invalid","false"); touch(); live();
  }});
  const assigned = cfg.units.flatMap((u,i) => cfg.triggers.some(t=>t.kind===u.kind && t.proc.status===s.id) ? [btn(u.name,()=>go("units",i),"chip")] : []);
  const linkedPacts = (cfg.pacts ?? []).flatMap((p,i) => p.stages.some(t=>t.effects.some(e=>e.status===s.id)) ? [btn("契约 · "+p.name,()=>go("pacts",i),"chip")] : []);
  const links = cfg.bonds.flatMap((b,i) => b.tiers.some(t=>t.proc?.status===s.id) ? [btn(b.name,()=>go("bonds",i),"chip")] : []);
  return block(between(row(badge(positive(s) ? "自身增益" : "敌方异常",tone(s)), small(s.id)), toggle(s)),
    editText(s,"name","状态名称",12,live), field("标记颜色 · #RRGGBB", row(color,hex)),
    div("segment", title("持续与叠加",modelButton("statuses",s)),fields(s,statusFields,live),
      field("重复触发时", select(stacking,s.stack,v=>{s.stack=v;touch();live();})),
      note("持续伤害与治疗按攻击力比例计算，属性类按倍率计算。硬控和同类属性另受引擎安全上限约束。")),
    div("segment",title("挂载来源"),div("chips",...assigned,...links,...linkedPacts,!assigned.length && !links.length && !linkedPacts.length && small("暂无挂载")),note("可在角色的个人触发、羁绊档位或契约阶段中挂载本状态。")));
}
const freshTier = need => ({need,target:"members",mods:Object.fromEntries(Object.keys(mods).map(k=>[k,0])),proc:null});
function newBond() {
  if (cfg.bonds.length >= 128) return notice("最多可创建 128 组羁绊。", "warn");
  if(filter.bonds==="all"){
    confirmAction("为哪一方新建羁绊？","阵营由创建时选择的成员池确定，创建后不会因切换列表而更换成员。","植物",()=>createBond("plants"));
    $("choice").append(btn("僵尸",()=>{$("ask").close();createBond("zombies");},"accent"));return;
  }
  createBond(filter.bonds);
}
function createBond(side){
  filter.bonds=side;
  let n = 1; while (cfg.bonds.some(b => b.id === "bond-" + n)) n++;
  mutate(() => {
    query.bonds = ""; pick.bonds = cfg.bonds.length;
    cfg.bonds.push({id:"bond-"+n,name:"新羁绊 "+n,enabled:false,side,members:cfg.units.filter(u=>u.side===side).slice(0,2).map(idOf),tiers:[freshTier(2)]});
  });
}
function bondEditor(b, live) {
  const roster = cfg.units.filter(u => u.side === b.side);

  function toggleMember(u) {
    const i = b.members.indexOf(u.kind);
    if (i === -1) return mutate(() => b.members.push(u.kind));
    if (b.members.length <= 2) return notice("每组羁绊至少需要两名成员。", "warn");
    if (b.tiers.some(t => t.need >= b.members.length)) return notice("请先降低最高档门槛或删除该档，再移除成员。", "warn");
    if (b.tiers.some(t => t.target === u.kind)) return notice("该角色是档位的指定目标，请先更换作用目标。", "warn");
    mutate(() => b.members.splice(i,1));
  }
  function addTier() {
    let n = 2; while (b.tiers.some(t => t.need === n)) n++;
    if (n > b.members.length) return notice("现有成员的每个门槛均已使用，请先增加成员。", "warn");
    mutate(() => {b.tiers.push(freshTier(n)); b.tiers.sort((a,c)=>a.need-c.need);});
    document.getElementById("tier-" + n)?.scrollIntoView({block:"nearest"});
  }
  const drop = () => confirmAction("删除羁绊？", `将从当前编辑内容中删除「${b.name}」及其所有档位，不影响发布版。`, "删除", () => mutate(() => cfg.bonds.splice(cfg.bonds.indexOf(b),1)));
  return block(between(title("羁绊详情"),row(toggle(b),modelButton("bonds",b))),
    div("fields", editText(b,"name","显示名称",16,live),editText(b,"id","唯一 ID",32,live,/^[a-z0-9_-]+$/)),
    div("segment", title(`羁绊成员 · ${b.members.length} / ${roster.length}`, badge(sides[b.side],b.side)),
      div("members",roster.map(u => {
        const chosen = b.members.includes(u.kind);
        const button = btn([portrait(u,"mini"),u.name],()=>toggleMember(u),"member " + (chosen ? "picked" : ""));
        button.setAttribute("aria-pressed", String(chosen)); return button;
      }))),
    div("segment", title("加成档位", btn("新增档位", addTier, "compact", "plus")),
      note("只生效已达到的最高档，不与低档叠加。多个羁绊可同时生效，按全局上限封顶。"),
      b.tiers.map((t,i) => tierEditor(b,t,i))),
    div("row end", btn("删除本组羁绊", drop, "danger compact")));
}
function tierEditor(b,t,i) {
  const targets = {members:"全体羁绊成员", team:"本方全队", ...Object.fromEntries(b.members.map(k=>[k,unit(k).name]))};
  const thresholds = {};
  for (let n=(b.tiers[i-1]?.need ?? 1)+1; n < (b.tiers[i+1]?.need ?? b.members.length+1); n++) thresholds[n] = n + " 名不同角色";
  const drop = () => confirmAction("删除档位？", "这一档的加成和状态挂载将一并移除。", "删除", () => mutate(() => b.tiers.splice(i,1)));
  const el = div("subpanel tier",title(`第 ${i+1} 档 · ${t.need} 人`, b.tiers.length>1 && remove(drop)),
    div("fields",field("触发门槛",select(thresholds,t.need,n=>mutate(()=>t.need=Number(n)))),field("作用目标",select(targets,t.target,v=>{t.target=v;touch();}))),
    modFields(t.mods), t.proc ? procBox(t.proc,()=>mutate(()=>t.proc=null)) : btn("挂载状态",()=>mutate(()=>t.proc=freshProc()),"compact","plus"));
  el.id = "tier-" + t.need; return el;
}
const pactSides = {both:"通用", ...sides};
const rarities = {1:"普通",2:"稀有",3:"传说"};
const effectNames = {damage:"直接伤害",haste:"攻速",guard:"减伤",speed:"移速",healing:"受疗",heal:"回复生命",cost:"消耗生命",status:"施加状态"};
const isPulse = kind => ["heal","cost","status"].includes(kind);
const freshEffect = (kind="damage") => ({kind,value:kind === "status" ? 0 : 100,every:0,
  status:kind === "status" ? (cfg.statuses.find(s=>s.enabled) ?? cfg.statuses[0]).id : ""});
const freshStage = () => ({duration:0,effects:[freshEffect()]});
function presetPicker() {
  const presets = data.presets ?? [];
  if (!presets.length) return null;
  const choice = select(Object.fromEntries(presets.map((p,i)=>[i,p.name])),0,()=>{});
  choice.setAttribute("aria-label","出厂契约预设");
  return div("preset-picker",choice,btn("复制预设",()=>newPact(presets[choice.value]),"compact"));
}
function newPact(source) {
  const list = cfg.pacts ?? [];
  if (list.length >= 64) return notice("最多可创建 64 份契约。","warn");
  let n = 1; while (list.some(p=>p.id === "pact-"+n)) n++;
  const next = source ? clone(source) : {name:"新契约 "+n,side:filter.pacts === "all" ? "both" : filter.pacts,
    rarity:1,weight:10,from:1,exclude:[],stages:[freshStage()]};
  if (source) {
    next.name = [...source.name].slice(0,13).join("") + "·副本";
    // Copy both incoming and outgoing exclusions, without modifying the original.
    const peers = list.includes(source) ? list : data.presets;
    next.exclude = list.filter(p=>source.exclude.includes(p.id) || peers.some(q=>q.id===p.id && q.exclude.includes(source.id))).map(p=>p.id);
  }
  next.id = "pact-" + n; next.enabled = false;
  mutate(()=>{
    pick.pacts = list.length; filter.pacts = "all"; query.pacts = "";
    (cfg.pacts ??= []).push(next);
  });
  document.querySelector(".gallery .active")?.scrollIntoView({block:"nearest"});
  const panel = document.querySelector(".editor");
  if (panel) panel.scrollTop = 0;
}
function pactIdField(p,live) {
  const input = node("input", {id:"pact-id",type:"text",required:true,value:p.id,spellcheck:false,maxLength:32,onchange:()=>{
    const id = input.value;
    if (!/^[a-z0-9_-]{1,32}$/.test(id) || cfg.pacts.some(q=>q!==p && q.id===id)) {
      input.value=p.id; return notice("ID 需唯一，仅限 1–32 位小写字母、数字、_ 或 -。已恢复原 ID。","warn");
    }
    for (const q of cfg.pacts) q.exclude = q.exclude.map(x=>x===p.id ? id : x);
    p.id=id; touch(); live();
  }});
  return field("唯一 ID",input,"小写字母、数字、_ 或 -，同步更新互斥关系");
}
function pactExclusions(p) {
  const others = cfg.pacts.filter(q=>q!==p);
  if (!others.length) return null;
  const peers = others.filter(q=>q.exclude.includes(p.id) || p.exclude.includes(q.id));
  return div("segment", title("互斥契约",small(`已选 ${peers.length} / ${others.length}`)),
    note("签订其中一份后，另一份不再出现。取消勾选会解除双方的互斥关系。"),
    div("pact-peers",others.map(q=>check(q.name+" · "+q.id,peers.includes(q),yes=>mutate(()=>{
      if (yes) p.exclude.push(q.id);
      else { p.exclude=p.exclude.filter(id=>id!==q.id); q.exclude=q.exclude.filter(id=>id!==p.id); }
    })))));
}
function pactEditor(p,refreshCard) {
  const toolsBox = div("stack",pactTools(p));
  let matched = !!stats && same(cfg,tested);
  function live() {
    refreshCard();
    if (stats && matched !== same(cfg,tested)) {
      matched = !matched; toolsBox.replaceChildren(...pactTools(p).filter(Boolean));
    }
  }
  const addStage = () => {
    mutate(()=>{
      const prev = p.stages.at(-1);
      if (prev.duration===0) prev.duration=finiteDuration(prev);
      p.stages.push(freshStage());
    });
    $("stage-"+p.stages.length)?.scrollIntoView({block:"nearest"});
  };
  const drop = () => confirmAction("删除契约？",`将移除「${p.name}」、全部阶段及其他契约对它的互斥引用。发布前不会影响游戏。`,"删除",()=>mutate(()=>{
    cfg.pacts.splice(cfg.pacts.indexOf(p),1);
    for (const q of cfg.pacts) q.exclude=q.exclude.filter(id=>id!==p.id);
    pick.pacts=Math.max(0,Math.min(pick.pacts,cfg.pacts.length-1));
  }));
  return block(title("签订条件",row(btn("复制本契约",()=>newPact(p),"compact"),toggle(p))),
    div("fields",editText(p,"name","契约名称",16,live),pactIdField(p,live)),
    div("fields pact-rules",
      field("适用阵营",select(pactSides,p.side,v=>mutate(()=>{p.side=v;filter.pacts="all";}))),
      field("稀有度",select(rarities,p.rarity,v=>mutate(()=>p.rarity=Number(v)))),
      numeric(p,"weight",["抽取权重",1,100],live),numeric(p,"from",["最早出现",1,8,"夜"],live)),
    toolsBox,
    div("segment",title(`每夜阶段 · ${p.stages.length} / 3`,p.stages.length<3 && btn("新增阶段",addStage,"compact","plus")),
      note("开战时己方正式单位按顺序获得效果，每夜重新执行。30 帧 = 1 秒，100‰ = 10%。只有末段可持续到战斗结束；追加时原末段会改为至少 300 帧。"),
      p.stages.map((stage,i)=>stageEditor(p,stage,i,live))),
    pactExclusions(p),div("row end",btn("删除本契约",drop,"danger compact")));
}
const finiteDuration = s => Math.min(1800,Math.max(300,...s.effects.map(e=>e.every)));
function stageEditor(p,s,i,live) {
  const last = i===p.stages.length-1;
  const length = node("div", "fields",
    (!last || s.duration!==0) && numeric(s,"duration",["持续时间",1,1800,"帧"],()=>{
      effects.replaceChildren(...effectRows()); live();
    }),
    last && check("直至战斗结束", s.duration===0, yes=>mutate(()=>s.duration=yes ? 0 : finiteDuration(s))));
  const drop = () => confirmAction("移除阶段？",`将一并移除第 ${i+1} 阶段中的全部效果。`,"移除",()=>mutate(()=>p.stages.splice(i,1)));
  const effectRows = () => s.effects.map((e,j)=>effectEditor(s,e,j,live));
  const effects = div("stage-effects",effectRows());
  const box = div("subpanel pact-stage",title(`第 ${i+1} 阶段`,p.stages.length>1 && remove(drop)),length,effects,
    s.effects.length<6 && btn(`添加效果 · ${s.effects.length} / 6`,()=>mutate(()=>s.effects.push(freshEffect())),"compact","plus"));
  box.id="stage-"+(i+1); return box;
}
function effectEditor(s,e,j,live) {
  const pulse = isPulse(e.kind), max = Math.min(1800,s.duration || 1800);
  const mode = field(`效果 ${j+1}`,select(effectNames,e.kind,kind=>mutate(()=>Object.assign(e,freshEffect(kind)))));
  const value = e.kind==="status" ? statusSelect(e) : numeric(e,"value",pulse ? ["最大生命占比",1,1000,"‰"] : ["阶段增减",-900,1000,"‰"],live);
  const timing = pulse && field("触发时机",select({once:"进入时一次",repeat:"按间隔重复"},e.every===0 ? "once" : "repeat",v=>{
    if (v==="repeat" && max<15) { draw(); return notice("周期效果要求阶段至少持续 15 帧。","warn"); }
    mutate(()=>e.every=v==="once" ? 0 : Math.min(30,max));
  }));
  const interval = pulse && e.every!==0 && numeric(e,"every",["间隔",15,max,"帧"],live);
  const hint = e.kind==="cost" ? "消耗无视护甲与护盾，最低保留 1 点生命。" : e.kind==="status" ? "状态施加给己方；关闭的状态不会生效。"
    : e.kind==="guard" ? "正值减少所受伤害，负值增加所受伤害。" : "";
  return div("effect-row",div("fields",mode,value,timing,interval),
    between(small(hint+(interval ? "间隔结束后首次生效，不得超过阶段时长。" : "")),s.effects.length>1 && remove(()=>mutate(()=>s.effects.splice(j,1)))));
}
function pactTools(pact) {
  const config = cfg;
  const apply = next => {
    if (cfg !== config || page !== "pacts" || cfg.pacts?.[pick.pacts] !== pact) return notice("所选契约已变化，请重新预览。", "warn");
    mutate(() => { pact.name = next.name; pact.stages = clone(next.stages); query.pacts = ""; });
  };
  const args = {config,pact,apply,api,notice,openModels:()=>go("providers"),get stats() { return stats && same(config,tested) ? stats : null; }};
  return [window.pactDesigner?.(args), window.pactCompare?.({config,pact,api,notice})];
}

const actionFor = u => data.actions?.find(a=>a.kind===u.kind);
const adapterFor = u => cfg.adapters?.find(a=>a.kind===u.kind);
const styles = {native:"原生",fire:"流火",frost:"冰晶",spark:"电弧",venom:"毒雾"};
const templates = {native:"不追加伤害",impact:"追击",pierce:"穿透",splash:"溅射",echo:"弹跳"};
const templateHelp = {native:"仅使用角色原有的普攻结算。",impact:"对原目标追加一次伤害。",pierce:"穿透至目标身后 2.5 格内的 1 名敌人。",
  splash:"命中点周围 1.25 格内最多 3 名敌人，每名分别承受追加伤害。",echo:"跳向 2.5 格内最近的另 1 名敌人。"};
const clipNames = {attack:"普攻",attack_right:"右拳",cast:"技能",ultimate:"大招",gulp:"吞食",spit:"吐出",slam:"起爆"};
function adapterEditor(u,live) {
  const a = adapterFor(u), action = actionFor(u);
  const head = between(row(portrait(u,"medium "+u.side),div("",node("h2","",u.name),small(u.kind))),
    btn("角色数值",()=>go("units",cfg.units.indexOf(u)),"compact"));
  if (!action) return block(head,empty("当前引擎未提供该角色的动作档案。"));
  const options = Object.fromEntries(action.templates.map(t=>[t,templates[t]]));
  const profile = div("segment", title(action.action,badge(sides[u.side],u.side)),
    div("action-meta",div("",small("动作挂点"),node("strong","",action.socket)),
      div("",small("基础前摇"),node("strong","",`${action.windup} 帧 · ${+(action.windup/30).toFixed(2)} 秒`))),
    div("chips", action.clips.map(clip=>badge((clipNames[clip] ?? "片段")+" · "+clip))),
    note("挂点、片段和前摇来自角色动作档案，以下设置不会改变动画和出手时机。"));
  const create = () => mutate(()=>(cfg.adapters ??= []).push({kind:u.kind,style:"native",template:"native",power:0}));
  if (!a) return block(head,profile,note("未配置时沿用原生表现，不追加伤害。"),btn("添加适配",create,"accent compact","plus"));
  const drop = () => confirmAction("移除适配？",`「${u.name}」将恢复原生表现，不再造成追加伤害。`,"移除",()=>mutate(()=>cfg.adapters.splice(cfg.adapters.indexOf(a),1)));
  const chooseTemplate = next => mutate(()=>{
    if (next==="native") a.power=0;
    else if (a.template==="native") a.power=100;
    a.template=next;
  });
  return block(head,profile,
    div("segment",title("命中表现",badge(styles[a.style],a.style)),
      field("视觉样式",select(styles,a.style,v=>mutate(()=>a.style=v)),"只改变视觉表现，不会附加同名状态。")),
    div("segment",title("普攻追加伤害"), action.templates.length===1 ? note("本动作不支持伤害模板，只能调整视觉样式。") : [
      div("fields",field("兼容模板",select(options,a.template,chooseTemplate)),
        a.template!=="native" && numeric(a,"power",["追加倍率",0,500,"‰"],live)),
      note(templateHelp[a.template]),a.template!=="native" && note("按每次普攻命中的基础伤害追加 0–50%，另行计算防护，不触发连锁反应。设为 0 不追加。")]),
    window.pactDesigner?.({config:cfg,pact:a,adapter:true,api,notice,openModels:()=>go("providers"),apply:next=>{
      if(page!=="adapters"||adapterFor(u)!==a||cfg.units[pick.adapters]!==u)return notice("所选角色已变化，请重新预览。","warn");
      mutate(()=>Object.assign(a,next));
    }}),
    div("row end",btn("移除适配",drop,"danger compact")));
}
function tuning() {
  const area = node("textarea", {value:cfg.balance, spellcheck:false, rows:15, "aria-label":"伤害微调文本", oninput:() => {cfg.balance = area.value;touch();}});
  return div("", heading("全局微调", "加成以千分点相加，100‰ 为 10%。伤害微调独立于羁绊上限。"),
    div("split", block(title("羁绊加成上限"),note("同角色的多组羁绊按属性分别封顶。设为零时，该属性不会从羁绊获得加成。"),modFields(cfg.caps)),
      block(title("伤害微调文本",btn("插入示例",()=>{ area.value += (area.value && !area.value.endsWith("\n") ? "\n" : "") + "# plants * * * 1:0,4:0,8:-20\n"; cfg.balance=area.value; touch(); area.focus(); },"compact")),
        note("每行：阵营　角色　来源　星级　夜次:增减千分点。最多 128 条，# 开头为注释。"),area,
        note("阵营 plants / zombies。角色、来源、星级可用 * 表示全部。星级可用 3-5。来源：melee 近战、shot 直射、lob 抛射、ram 冲撞、skill 技能、ult 大招、status 状态。"),
        note("各节点间线性过渡。多条同时命中时相加，总调整最多 ±25%。示例用 # 注释，移除后才会生效。"))));
}

// Only the local service receives authenticated requests. Do not follow redirects.
// Keep the field path when an input cannot be decoded as an integer by the simulation.
function checkIntegers(value, path = "") {
  if (value === null || typeof value === "number") {
    if (!Number.isSafeInteger(value) && !path.endsWith(".proc")) throw new Error(path + " 需要填写整数，不能留空或输入小数。");
  } else if (typeof value === "object") {
    for (const [key, child] of entries(value)) checkIntegers(child, Array.isArray(value) ? `${path}[${key}]` : path ? path + "." + key : key);
  }
}
async function api(path, payload) {
  if (payload?.config) checkIntegers(payload.config);
  if (!location.hash.slice(1)) throw new Error("缺少管理会话。请使用本机管理中心启动时给出的完整地址。");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), path === "simulate" ? 640000 : path === "design" || path === "recommend" || path === "team-chat" || path === "providers" || path === "skins" ? 120000 : 90000);
  try {
    const r = await fetch("/api/" + path, {
      // WebKit can serialize Origin as null for same-origin POSTs under no-referrer.
      referrerPolicy:"same-origin",
      method: payload ? "POST" : "GET", signal:controller.signal, redirect:"error", mode:"same-origin", cache:"no-store",
      headers:{"Content-Type":"application/json", "X-Garden-Token":location.hash.slice(1)},
      body:payload ? JSON.stringify(payload) : undefined,
    });
    const value = await r.json();
    if (!r.ok || value.error) {
      const err = new Error(value.error || `请求失败（HTTP ${r.status}）`);
      err.conflict = r.status === 409 && path === "publish";
      throw err;
    }
    return value;
  } catch (e) {
    if (e.name === "AbortError") throw new Error("等待超时。操作可能仍在执行，请核对版本后再试。");
    if (e instanceof TypeError || e instanceof SyntaxError) throw new Error("无法连接本机服务，请检查管理窗口是否仍在运行。");
    throw e;
  } finally { clearTimeout(timer); }
}
function locate(raw) {
  const message=window.explainRule(raw,cfg);
  if(raw.startsWith("flares"))return btn("查看强光设置",()=>{go("flares");notice(message,"err");},"compact");
  if(/401|密钥|授权|协议|模型设置/.test(raw))return btn("模型设置",()=>go("providers"),"compact");
  const match = /^(units|statuses|bonds|triggers|pacts|adapters)\[(\d+)\]/.exec(raw);
  if (match) {
    let [,key,idx] = match; idx = Number(idx);
    if (key === "adapters") {
      const u = unit(cfg.adapters?.[idx]?.kind);
      if (u) return btn("定位 · " + u.name, () => {go(key,cfg.units.indexOf(u));notice(message,"err");}, "compact");
      return;
    }
    if (key === "triggers") { idx = cfg.units.indexOf(unit(cfg.triggers[idx]?.kind)); key = "units"; }
    if (cfg[key]?.[idx]) return btn("查看" + cfg[key][idx].name, () => {go(key,idx);notice(message,"err");const input=document.querySelector('.editor [aria-invalid="true"]');input?.scrollIntoView({block:"center"});input?.focus();}, "compact");
  }
  if (/^(balance|caps)/.test(raw)) return btn("查看全局微调", () => {go("tuning"); notice(message,"err");}, "compact");
}
async function run(label, action) {
  if (working) return;
  working = true; notice(); $("shell").inert = true; $("task").textContent = label; $("busy").hidden = false;
  const since=performance.now();
  $("busy").classList.toggle("starting", !data);
  const timer=setInterval(()=>{$("task").textContent=`${label} · 已用 ${Math.floor((performance.now()-since)/1000)} 秒`;},1000);
  try { await action(); }
  catch (e) {
    if (!data) $("main").replaceChildren(empty("未读取到配置"),btn("重试",loadState));
    const msg = e.message || "操作未完成，请检查配置后重试。";
    notice(window.explainRule(msg,cfg), "err", e.conflict ? btn("保留编辑并核对新版",reconcile,"compact") : data && locate(msg));
  } finally { clearInterval(timer);working = false; $("shell").inert=false; $("busy").hidden=true; }
}
function acceptState(state) {
  window.skillCatalog=state.talents;
  if (state.config?.schema !== 1) throw new Error("当前管理中心不支持这份配置的版本。");
  data = state; saved = data.draft ?? data.config; cfg = clone(saved);
  stats = data.stats; tested = stats ? clone(saved) : null;
  preview = advice = null; dirty = verified = false;
  $("tools").replaceChildren(btn("保存草稿",save,"","save"),btn("发布",publish,"primary","publish"));
  draw();
}
const loadState = () => run("正在载入本机配置…",async()=>{
  const [initial]=await Promise.all([api("state"),window.loadProviders(api).catch(()=>null)]);
  acceptState(initial);
  if (data.draft) notice("已恢复上次保存的草稿。只有发布后才会改变游戏配置。", "info");
});

const save = () => run("正在保存草稿…",async()=>{
  await api("draft",{config:cfg}); saved=data.draft=clone(cfg);dirty=false;verified=true;header();
  if (page === "history") draw();
  notice("草稿已保存到本机。当前游戏配置不变。");
});
function diffSummary(a,b) {
  const parts=[];
  for (const [k,label] of entries({...scopeNames,pacts:"契约",adapters:"动作适配"})) {
    const before = a[k] ?? [], after = b[k] ?? [];
    const ids = new Set([...before,...after].map(idOf));
    const changed = [...ids].filter(id=>!same(before.find(x=>idOf(x)===id),after.find(x=>idOf(x)===id)));
    if (changed.length) parts.push(`${label} ${changed.length} 项`);
  }
  for (const [k,label] of entries({flares:"分路强光",caps:"羁绊上限",triggers:"个人触发",balance:"微调文本"})) if (!same(a[k],b[k])) parts.push(label);
  return parts.join("、") || (same(a,b) ? "无差异" : "配置顺序变动");
}
function publish() {
  confirmAction("确认发布当前配置？", `相比 ${shortRev()}：${diffSummary(data.config,cfg)}。发布会替换游戏配置并清空本机草稿。重启游戏后生效。联机时以房主的配置为准。`, "确认发布",
    () => run("正在发布…",async()=>{
      acceptState(await api("publish",{config:cfg,revision:data.revision}));
      notice("已发布版本 " + shortRev() + "。请重启游戏使配置生效。");
    }));
}
const reconcile = () => run("正在读取最新版本…",async()=>{
  const old = cfg; acceptState(await api("state")); cfg = old; touch(); go("history");
  notice("已更新发布基线，当前编辑内容已保留，未自动合并。再次发布会覆盖最新配置，请先核对。", "warn");
});
function migrationReport(source,result){
  const names=source.units.filter(u=>!result.units.some(v=>u.kind===v.kind));
  if(!names.length)return source.units.length<result.units.length?"已保留原阵容并补齐十名新角色，不会把新成员强行加入你的自定义羁绊。":"";
  const retired=new Set(names.map(u=>u.kind));
  const count=table=>(source[table]??[]).filter(x=>retired.has(x.kind)).length;
  const rows=[`以下 ${names.length} 个角色已转为皮肤：${names.map(x=>x.name).join("、")}。`,
    `不再沿用它们的独立属性、${count("triggers")} 项个人挂载及 ${count("adapters")} 项动作适配。已补入十名新角色及专属参数。`];
  if(result.balance!==source.balance)rows.push("已移除这些旧角色的专属微调行。原始文件没有改动。");
  for(const old of source.bonds){
    const now=result.bonds.find(b=>b.id===old.id);
    if(!now)rows.push(`「${old.name}」合并后人数不足，移除该羁绊。`);
    else if(!same(old,now))rows.push(`「${old.name}」皮肤归回原型，成员 ${old.members.length} → ${now.members.length}，档位 ${old.tiers.length} → ${now.tiers.length}${old.enabled&&!now.enabled?"，人数门槛已调整并停用":""}。`);
  }
  return rows.join("\n");
}
function restore(value,label,report="") {
  confirmAction("载入" + label + "？", `${report?report+"\n\n":""}与当前编辑相比：${diffSummary(cfg,value)}。将替换本页未保存的修改，不会直接保存或发布。`, "载入编辑区", () => {
    cfg=clone(value); touch(); draw(); notice("已载入" + label + "，可先模拟或校验，再决定是否发布。", "info");
  });
}
function transfers(){
  const input=node("input",{type:"file",hidden:true,accept:".json,application/json"});
  input.onchange=()=>{
    const file=input.files?.[0];input.value="";if(!file)return;
    run("校验导入的本地配置…",async()=>{
      if(file.size>=1048576)throw new Error("配置文件必须小于 1 MiB。");
      let value;try{value=JSON.parse((await file.text()).replace(/^\uFEFF/,""));}catch{throw new Error("请选择 UTF-8 编码的游戏配置 JSON。");}
      const loaded=await api("import",{config:value});const report=migrationReport(value,loaded.config);
      restore(loaded.config,report?"旧版配置":"本地配置",report);
    });
  };
  const download=()=>run("正在检查导出的配置…",async()=>{
    await api("validate",{config:cfg});const raw=JSON.stringify(cfg,null,2)+"\n";
    const native=window.webkit?.messageHandlers?.gardenExport;
    if(native)return native.postMessage(raw);
    const url=URL.createObjectURL(new Blob([raw],{type:"application/json"}));
    const link=node("a",{href:url,download:"garden.json"});document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  });
  return div("segment",title("跨设备传输"),note("从其他游戏目录选择 garden.json，校验后再载入。导出只包含当前编辑区配置，不包含聊天或密钥。"),
    input,row(btn("导入配置",()=>input.click()),btn("导出配置",download,"accent")));
}
function versions() {
  const history = data.history.map(h=>between(div("",node("strong","",new Date(h.at).toLocaleString("zh-CN",{hour12:false})),small(h.id)),
    btn("取回查看",()=>run("读取历史版本…", async()=>{const old=await api("history",{id:h.id});restore(old.config,"历史版本");}),"compact")));
  return div("",heading("版本记录","载入只改动编辑区。确认无误后，再通过发布替换游戏配置。",btn("更新发布基线",reconcile)),
    div("split",block(title("当前发布版",badge(shortRev(),"plants")),small(data.revision),
      note("与编辑区的差异：" + diffSummary(data.config,cfg)),btn("载入发布版",()=>restore(data.config,"发布版")),transfers(),
      div("segment",title("本机草稿"),data.draft ? [note("与编辑区的差异：" + diffSummary(data.draft,cfg)),btn("载入已保存草稿",()=>restore(data.draft,"已保存草稿"))] : note("暂无已保存的草稿。"))),
      block(title("发布前的备份",small(`${data.history.length} 个版本`)), history.length ? div("history",history) : empty("首次发布不同配置后，上一版本会出现在这里。"))));
}
const pct = (n,total) => total ? (100*n/total).toFixed(1)+"%" : "—";
const statNames = {units:{appearances:"登场",deployed:"开场人数",dead3:"3秒阵亡",low3:"3秒残血",dealt:"造成伤害",taken:"承受伤害",healed:"治疗",kills:"击败"},bonds:{active:"激活夜数",highest:"最高档夜数"},statuses:{applied:"施加次数"},pacts:{nights:"持有夜数"}};
let sortMetric = "dealt";
function results() {
  const labels={...scopeNames,pacts:"契约"};
  const key=resultTab, list=stats[key] ?? [];
  const metric=statNames[key];
  const ratio=list.some(r=>Number.isFinite(r.fielded) && Number.isFinite(r.won));
  const columns={...metric,...(ratio ? {fielded:key==="pacts" ? "签约次数" : "涉及局数",won:"胜局",rate:"胜率"} : {})};
  if (!Object.hasOwn(columns,sortMetric)) sortMetric=Object.keys(columns)[0];
  const value = (r,k) => k === "rate" ? r.won/(r.fielded || 1) : r[k];
  const order=[...list].sort((a,b)=>value(b,sortMetric)-value(a,sortMetric));
  const never = key === "bonds" ? list.filter(r => r.active > 0 && r.highest === 0).map(r => tested.bonds.find(b => b.id === r.id)?.name || r.id) : [];
  const table = node("table", "",node("thead","",node("tr","",node("th","",labels[key]),entries(columns).map(([k,v])=>
    node("th","",btn(v+(sortMetric===k?" ↓":""),()=>{sortMetric=k;draw();},"bare compact")) ))),
    node("tbody","",order.map(r=>{
      const obj=tested[key]?.find(x=>idOf(x)===idOf(r));
      const head=row(key==="units" && obj ? portrait(obj,"mini "+obj.side) : obj?.color ? swatch(obj.color) : null, obj?.name || idOf(r));
      return node("tr","",node("td","",head),Object.keys(columns).map(k=>node("td",k===sortMetric ? "highlight":"", k==="rate" ? pct(r.won,r.fielded) : r[k]==null ? "—" : num(r[k]))));
    })));
  return block(between(tabs(labels,key,k=>{resultTab=k;draw();}),small("累计值 · 点击列名降序排列")),
    key === "units" && note("开场人数按每夜正式上场人次累计，不计召唤物。3 秒阵亡与残血（仍在场且生命≤25%）取开场第 3 秒快照，提前结束则按结束时计。"),
    never.length > 0 && div("notice warn", "有激活记录但未达到最高档：" + never.join("、") + "。可结合样本局数检查成员与门槛。"),
    list.length ? div("table-wrap",table) : empty("本组模拟未记录该项统计。"),
    ratio && note(key === "pacts" ? "胜率 = 签约方胜局 ÷ 签约次数。双方签订同一契约时分别计数，持有夜数也按双方累计。" : "胜率 = 胜局 ÷ 涉及局数。角色以登场过、羁绊以激活过的对局计数，未涉及的对局不参与计算。"));
}
let selectedKind, skinKind, questionFromLab;
const studio=()=>window.gardenStudio({node,div,btn,small,text,title,block,note,heading,badge,touch,mutate});
function tryUnit(kind){selectedKind=kind;go("workbench");}
function lookAt(kind){skinKind=kind;go("skins");}
function workspaceUi(){return {node,div,btn,small,text,title,block,note,heading,badge,select,check,field,tabs,between,row};}
function bench(){
  const kind=selectedKind; selectedKind=undefined;
  return window.workbenchView({config:cfg,api,run,notice,portrait,confirm:confirmAction,selectedKind:kind,ui:workspaceUi(),
    openUnit:id=>go("units",cfg.units.findIndex(u=>u.kind===id)),openSkins:lookAt,consult:q=>{questionFromLab=q;go("council");}});
}
function wardrobe(){
  const kind=skinKind;skinKind=undefined;
  return window.skinsView({config:cfg,api,run,notice,portrait,confirm:confirmAction,selectedKind:kind,ui:workspaceUi(),openModels:()=>go("providers"),tryUnit,updateTitle});
}
function simulate(){
  const head=heading("批量数值模拟","只计算对战结果。查看实际动作、伤害与异常请进入 3D 试验工作台。",btn("3D 试验工作台",()=>go("workbench"),"accent","workbench"));
  const count=node("input",{type:"number",min:1,max:100,step:1,required:true,value:games,"aria-label":"对战局数",oninput:()=>games=count.valueAsNumber});
  const start = () => {
    if (!Number.isInteger(games) || games<1 || games>100) return notice("对战局数需为 1 到 100 之间的整数。","warn");
    run(`正在模拟 ${games} 局对战，请勿关闭管理窗口…`,async()=>{
      stats=await api("simulate",{config:cfg,games}); tested=clone(cfg);verified=true; preview=advice=null;draw();notice(`已模拟 ${stats.games} 局，结果与当前配置匹配。`);
    });
  };
  const headPanel=div("batch-start",div("",node("strong","","自动对战报告"),note("每次替换上一次报告。先跑 5 局检查异常，再用同样局数比较调整前后。")),div("row game-count",count,text("局"),btn("开始模拟",start,"primary","play")));
  const batch=div("",head,headPanel);
  if (!stats) return div("",batch,div("trial-call",div("",node("h2","","想看单个角色怎么出手？"),note("自由安排对手，观察攻击、技能、异常与伤害变化。")),btn("进入 3D 工作台",()=>tryUnit(cfg.units[pick.units]?.kind),"accent")));
  const match=same(cfg,tested);
  const outcomes={plants:"植物胜",draws:"平局",zombies:"僵尸胜"};
  return div("",batch,!match && div("notice warn", "这是修改前的结果，不能用于当前模型建议，请重新模拟。"),
    block(title(`${stats.games} 局 · 平均 ${(stats.nights/stats.games).toFixed(1)} 夜`,badge(match?"当前配置":"旧结果",match?"plants":"")),
      div("distribution",Object.keys(outcomes).map(k=>{const bar=div(k);bar.style.flex=String(stats[k]);return bar;})),
      div("outcomes",entries(outcomes).map(([k,label])=>row(badge(label,k), node("strong","",pct(stats[k],stats.games)),small(`${stats[k]} 局`))))),results());
}

// Build trusted setters from the preview schema instead of walking a model-provided path.
function previewSetters(config, snapshot) {
  const {root, values, limits} = snapshot.context;
  const index=config[modelScope].findIndex(x=>idOf(x)===modelId);
  if (index<0 || root !== `/${modelScope}/${index}`) throw new Error("预览对象已变化，请重新预览。");
  const obj=config[modelScope][index], map=new Map();
  function add(group,shown,key,label,suffix="") {
    const range=limits[key];
    if (!group || !Number.isSafeInteger(shown?.[key]) || group[key] !== shown[key] || !Array.isArray(range)) return;
    map.set(`${root}${suffix}/${key}`,{group,key,label,range});
  }
  if (modelScope === "bonds") obj.tiers.forEach((tier,i)=>{
    const data=values.tiers[i], base=`/tiers/${i}`, title=`第 ${i+1} 档 · `;
    add(tier,data,"need",title+"触发门槛",base);
    for (const [k,v] of entries(mods)) add(tier.mods,data.mods,k,title+v,base+"/mods");
    if (tier.proc) for (const [k,[v]] of entries(procFields)) add(tier.proc,data.proc,k,title+v,base+"/proc");
  });
  else for (const [k,[v]] of entries(modelScope==="units" ? unitFields : statusFields)) add(obj,values,k,v);
  return map;
}
function projected(changes) {
  if (!preview || !Array.isArray(changes) || changes.length>6) throw new Error("建议超出允许范围，请重新预览。");
  const copy=clone(cfg), allowed=previewSetters(copy,preview), labels=[];
  for (const c of changes) {
    const f=allowed.get(c.path);
    if (!f || c.before!==f.group[f.key] || !Number.isSafeInteger(c.after) || c.after===c.before || c.after<f.range[0] || c.after>f.range[1]) {
      throw new Error("建议包含过期、越界、重复或非当前对象的修改，未更改编辑内容。");
    }
    f.group[f.key]=c.after; labels.push(f.label); allowed.delete(c.path);
  }
  return {copy,labels};
}
function advicePanel() {
  if (!advice) return null;
  const selected=new Set();
  const apply=btn("采纳选中项",()=>{
    const changes=advice.changes.filter((_,i)=>selected.has(i));
    if (!changes.length) return;
    confirmAction(`将 ${changes.length} 项修改填入编辑区？`,"仅修改本页草稿，不会写入游戏。请重新模拟确认效果，再保存或发布。","校验并采纳",()=>run("正在校验选中项…",async()=>{
      const {copy}=projected(changes); await api("validate",{config:copy});
      cfg=copy;touch();verified=true;go(modelScope,cfg[modelScope].findIndex(x=>idOf(x)===modelId));
      notice(`已采纳 ${changes.length} 项修改，尚未保存或发布。`);
    }));
  },"primary");
  apply.disabled=true;
  return block(title("逐项审核",small("默认不采纳")),node("p","",advice.summary),advice.changes.map((c,i)=>{
    const toggle=check(advice.labels[i],false,yes=>{
      if(yes) selected.add(i);else selected.delete(i);
      apply.disabled=selected.size===0;apply.textContent="采纳选中项 · " + selected.size;
    });
    return div("subpanel",between(toggle,row(text(c.before),text("→"),node("strong","highlight",c.after))),note(c.reason));
  }),advice.changes.length ? div("row end",apply) : note("本次没有建议修改的字段。"));
}
function ai() {
  const table=cfg[modelScope];
  if (!table.some(x=>idOf(x)===modelId)) modelId=table[0] ? idOf(table[0]) : "";
  const provider=window.providerPicker({api,notice,open:()=>go("providers"),onChange:()=>invalidate()});
  const promptEditor = window.tuningPrompt?.(tuneOptions);
  const readOptions = () => ({...promptEditor.read(),...provider.read(true)});
  const contextArgs=()=>({config:cfg,scope:modelScope,id:modelId,...readOptions()});
  const change=()=>{preview=advice=null;notice();draw();};
  const scope=select(scopeNames,modelScope,v=>{modelScope=v;modelId="";change();});
  const choices=Object.fromEntries(table.map(x=>[idOf(x),x.name + " · " + idOf(x)]));
  const subject=select(choices,modelId,v=>{modelId=v;change();});
  const show=btn("本机预览上下文",()=>run("本机生成上下文…",async()=>{
    previewOptions=clone(readOptions());
    const result=await api("context",contextArgs());previewSetters(cfg,result);preview=result;advice=null;draw();
  }),"accent");
  show.disabled=!modelId;
  function request() {
    let dest;
    try {dest=provider.read();}catch(e){return notice(e.message,"warn",btn("模型设置",()=>go("providers"),"compact"));}
    if (!preview || !same(previewOptions,readOptions())) return notice("请先在本机预览要发送的内容。","warn");
    const args=contextArgs();
    confirmAction("向所选模型请求建议？", `${dest.model} · ${new URL(dest.baseUrl).origin}。仅发送预览的 ${preview.bytes} 字节对象数据和分析指令。`, "发送一次", () => run("正在等待模型建议…",async()=>{
      const reply=await api("recommend",{...args,previewHash:preview.previewHash});
      advice={...reply,labels:projected(reply.changes).labels};draw();
      notice("建议已返回，请逐条选择。配置尚未改动。", "info");
    }));
  }
  const prompt = preview ? block(title("发给模型的对象数据",badge(`${preview.bytes} 字节`,"plants")),
    note("仅包括所选对象数值、关联标识、匹配的模拟汇总和你主动填写的调整目标。不发送历史记录。"),
    node("pre","",JSON.stringify(preview.context,null,2))) : empty("先选择单个对象并在本机预览，预览不会联系模型服务。");
  const requestBox = preview && block(title("2　获取建议"),btn("请求模型建议",request,"primary","ai"));
  const details = div("stack",advicePanel(),prompt);
  function invalidate() {
    tuneOptions = promptEditor.read();
    if (!preview || same(previewOptions,readOptions())) return;
    preview=advice=null; requestBox?.remove();
    details.replaceChildren(empty("目标或模型已变更，请重新预览。"));
  }
  const options = promptEditor && node("div",{oninput:invalidate,onchange:invalidate},promptEditor.element);
  return div("",heading("模型建议","可选功能 · 只分析选定对象，最多 6 条建议。模型无法直接保存或发布。"),
    div("split", div("stack",block(title("1　选择分析对象"),field("配置类别",scope),table.length ? field("单个对象",subject) : note("请先建立一组羁绊。"),options,provider.element,show),requestBox),details));
}
$("ask").addEventListener("close",()=>{ if (!$("ask").open) $("choice").replaceChildren(); });
window.addEventListener("beforeunload",e=>{if (hasUnsavedChanges()) {e.preventDefault();e.returnValue="";}});
window.addEventListener("pagehide",()=>{document.querySelectorAll("input[type=password]").forEach(el=>el.value="");});
window.addEventListener("keydown",e=>{
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==="s" && data && !$("ask").open) {e.preventDefault(); if (!e.repeat) { if(page==="skins"){document.querySelector(".loom .save-skin")?.click();return;} if (document.activeElement?.id === "pact-id") document.activeElement.blur(); save(); }}
});
loadState();

// Single-object advice has its own tight context budget. The shared transport also
// serves separately previewed design and roster requests, never a full Config.
import http from 'node:http';
import https from 'node:https';

const CONTEXT_BYTES = 4096;
const RESPONSE_BYTES = 64 * 1024;
const TIMEOUT_MS = 30_000;
const MAX_CHANGES = 6;
const SYSTEM = [
  '你是夜光花园数值分析员。仅根据本次单个对象的数值和可选模拟总计，给出小幅、可解释、供人工审核的调整。',
  '每秒30帧；interval、duration、period、cooldown 为帧，range 为千分格，skill、power、chance 和 mods 为千分点。',
  'fielded 是角色出场或羁绊生效的局数，won 是其中该方获胜局数；active、highest 是生效、最高档夜数。样本量、阵容与选择有偏差，不能视为因果。',
  'related.tiers 与数值档位顺序一致，target 指受益对象；命中时负面状态施加给对手，正面给自身。',
  'values 是可调字段树，limits 按末级字段名给出闭区间；羁绊 need 须严格递增，只取达成的最高档。',
  '只允许修改 values 中已出现的整数。路径为 root 直接拼接 values 下的 JSON 指针，例如 /bonds/0/tiers/1/mods/hp。',
  `只输出 JSON 对象，最多 ${MAX_CHANGES} 项，不重复；证据不足则 changes 为空数组。不要输出 Markdown、链接或代码。`,
  '格式：{"summary":"中文概述（至多240字）","changes":[{"path":"/units/0/hp","before":360,"after":365,"reason":"中文理由（至多160字）"}]}',
].join('');

// Trusted role identifiers and attack windups are supplied by the local Rust engine.
const STATUS_IDS = new Set([
  'burn', 'poison', 'bleed', 'shock', 'slow', 'freeze', 'stun', 'root', 'silence', 'taunt', 'weak',
  'vulnerable', 'shred', 'wound', 'attack', 'haste', 'sprint', 'guard', 'shield', 'regen', 'unstoppable', 'cleanse',
]);
const MODS = ['basic', 'skill', 'ult', 'hp', 'armor', 'guard', 'haste', 'speed', 'healing', 'dot'];
const STATS = {
  units: ['appearances', 'dealt', 'taken', 'healed', 'kills', 'fielded', 'won'],
  bonds: ['active', 'highest', 'fielded', 'won'],
  statuses: ['applied'],
};
const BAD_INPUT = '推荐对象或配置无效，请先校验配置。';
const BAD_RESULT = '模型建议格式不正确，或含有越界、重复及非当前对象的改动。';
const BAD_URL = '请填写有效的 HTTPS 服务地址，仅本机可用 HTTP；不要包含账号、查询参数或片段。';
const NETWORK = '模型服务连接失败，请检查地址、网络及证书。';
const TOO_LARGE = '模型回复超出 64 KiB 限制。';

function requireThat(condition, message = BAD_INPUT) {
  if (!condition) throw new Error(message);
}

function integer(n, min, max) {
  return Number.isSafeInteger(n) && n >= min && n <= max;
}

function aggregate(stats, scope, key, id) {
  if (!integer(stats?.games, 1, 100)) return undefined;
  const result = { games: stats.games };
  function pick(row, keys) {
    for (const k of keys) if (integer(row?.[k], 0, Number.MAX_SAFE_INTEGER)) result[k] = row[k];
  }
  pick(stats, ['plants', 'zombies', 'draws', 'nights']);
  if (Array.isArray(stats[scope])) {
    pick(stats[scope].find(row => row?.[key] === id), STATS[scope]);
  }
  return result;
}

// The preview and the outbound user message use the exact same serialization.
// Build the change allowlist in the same pass, without evaluating model paths.
export function objective(text = "") {
  requireThat(typeof text === "string" && [...text].length <= 400 && !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(text), "目标请使用 400 字以内的普通文字。");
  return text.trim();
}

function prepare({ config, scope, id, stats, windups, intent }) {
  requireThat(windups instanceof Map);
  requireThat(config?.schema === 1 && typeof scope === 'string' && Object.hasOwn(STATS, scope));
  requireThat(typeof id === 'string' && /^[a-z0-9_-]{1,32}$/.test(id));
  const table = config[scope];
  const key = scope === 'units' ? 'kind' : 'id';
  requireThat(Array.isArray(table));
  const index = table.findIndex(x => x?.[key] === id);
  requireThat(index >= 0 && table.findLastIndex(x => x?.[key] === id) === index);
  const subject = table[index];
  const root = `/${scope}/${index}`;
  const paths = new Map();
  const limits = {};
  const context = { root, values: {}, limits };
  if (scope !== 'statuses') {
    requireThat(['plants', 'zombies'].includes(subject.side));
    context.side = subject.side;
  }
  if (scope !== 'units') {
    requireThat(typeof subject.enabled === 'boolean');
    context.enabled = subject.enabled;
  }
  function field(row, name, min, max, suffix = '') {
    const before = row?.[name];
    requireThat(integer(before, min, max));
    paths.set(`${root}${suffix}/${name}`, { before, min, max });
    limits[name] = [min, max];
    return before;
  }
  function fields(row, ranges, suffix) {
    return Object.fromEntries(Object.entries(ranges).map(([name, [lo, hi]]) => [name, field(row, name, lo, hi, suffix)]));
  }
  if (scope === 'units') {
    requireThat(windups.has(id));
    context.kind = id;
    context.values = fields(subject, {
      hp: [1, 10000], atk: [0, 2000], interval: [windups.get(id) + 1, 300],
      range: [0, 16000], speed: [0, 5000], skill: [0, 30000],
    });
    const bonds = Array.isArray(config.bonds) ? config.bonds : [];
    context.related = { bonds: bonds.filter(b => b?.enabled === true && Array.isArray(b.members) && b.members.includes(id)).length };
  } else if (scope === 'statuses') {
    requireThat(STATUS_IDS.has(id) && ['refresh', 'stack', 'extend'].includes(subject.stack));
    context.status = id;
    context.positive = [...STATUS_IDS].indexOf(id) >= 14;
    context.stack = subject.stack;
    context.values = fields(subject, { duration: [1, 900], period: [1, 900], power: [0, 1000], max_stacks: [1, 5] });
    const triggers = Array.isArray(config.triggers) ? config.triggers : [];
    const bonds = Array.isArray(config.bonds) ? config.bonds : [];
    context.related = {
      triggers: triggers.filter(t => t?.proc?.status === id).length,
      bonds: bonds.filter(b => Array.isArray(b?.tiers) && b.tiers.some(t => t?.proc?.status === id)).length,
    };
  } else {
    // Never send custom IDs or labels. Only allow engine-defined identifiers.
    const { members, tiers } = subject;
    requireThat(Array.isArray(members) && integer(members.length, 2, 18));
    requireThat(members.every(k => windups.has(k)) && new Set(members).size === members.length);
    requireThat(Array.isArray(tiers) && integer(tiers.length, 1, members.length - 1));
    context.related = { members: [...members], tiers: [] };
    const ranges = Object.fromEntries(MODS.map(k => [k, [0, 500]]));
    context.values.tiers = tiers.map((tier, i) => {
      const base = `/tiers/${i}`;
      const need = field(tier, 'need', 2, members.length, base);
      requireThat(!i || need > tiers[i - 1].need);
      requireThat(['members', 'team'].includes(tier.target) || members.includes(tier.target));
      const relation = { target: tier.target };
      context.related.tiers.push(relation);
      const result = { need, mods: fields(tier.mods, ranges, `${base}/mods`) };
      if (tier.proc !== null) {
        requireThat(STATUS_IDS.has(tier.proc?.status) && ['basic', 'skill', 'ult', 'hit'].includes(tier.proc.event));
        relation.status = tier.proc.status;
        relation.event = tier.proc.event;
        result.proc = fields(tier.proc, { chance: [1, 1000], cooldown: [0, 900] }, `${base}/proc`);
      }
      return result;
    });
  }
  const goal = objective(intent);
  if (goal) context.intent = goal;
  const totals = aggregate(stats, scope, key, id);
  if (totals) context.totals = totals;
  const limit = scope === 'bonds' ? 8192 : CONTEXT_BYTES;
  let json = JSON.stringify(context);
  if (scope === 'bonds' && Buffer.byteLength(json) > limit) {
    // Retain all tier targets, status/event pairs, sample totals and editable
    // numbers before the optional full list of members. Never truncate JSON.
    context.related.members = subject.members.length;
    json = JSON.stringify(context);
  }
  const bytes = Buffer.byteLength(json);
  requireThat(bytes <= limit, `所选对象超出 ${limit} 字节上下文预算。`);
  return { context, bytes, json, paths };
}

export function contextFor(options) {
  const { context, bytes } = prepare(options);
  return { context, bytes };
}

// Credentials are bound to the protocol plus the exact configured service prefix.
export function endpoint({baseUrl,apiKey="",model,protocol="openai",effort=""}, preview=false) {
  requireThat(["openai","anthropic","gemini"].includes(protocol),"请选择 OpenAI、Claude 或 Gemini 协议。");
  requireThat(["", "low", "medium", "high"].includes(effort) && (protocol === "openai" || !effort),
    "推理强度仅适用于兼容 OpenAI 的接口，其他协议请使用模型默认值。");
  requireThat(typeof baseUrl === 'string' && baseUrl.length <= 1024 && /^https?:\/\/[^/]/i.test(baseUrl), BAD_URL);
  // Accept a service prefix or the exact endpoint, never a credential-bearing URL.
  requireThat(!/[\s\\?#@%]/.test(baseUrl), BAD_URL);
  let url;
  try { url = new URL(baseUrl); } catch { throw new Error(BAD_URL); }
  requireThat(url && url.hostname && url.port !== '0' && !url.username && !url.password, BAD_URL);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  requireThat(url.protocol === 'https:' || (url.protocol === 'http:' && local), BAD_URL);
  if (url.protocol === 'http:' && url.hostname === 'localhost') url.hostname = '127.0.0.1';
  const prefix = url.pathname.replace(/\/+$/, '');
  requireThat(typeof model === "string" && /^[a-z0-9][a-z0-9_:.+/@-]{0,127}$/i.test(model), "模型名称无效。");
  requireThat(typeof apiKey === "string" && /^[!-~]{0,512}$/.test(apiKey), "API Key 格式无效，请去除空格、换行或特殊字符。");
  requireThat(preview || local || apiKey, "未提供 API Key。只有本机服务可尝试免密连接。");
  requireThat(!apiKey || (!model.includes(apiKey) && !url.href.includes(apiKey)), "请只在密钥栏填写 API Key。");
  if (protocol === "openai") {
    const path = (!prefix && url.hostname === "api.openai.com") ? "/v1" : prefix;
    url.pathname = path.endsWith("/chat/completions") ? path : path + "/chat/completions";
  } else if (protocol === "anthropic") {
    url.pathname = prefix.endsWith("/messages") ? prefix : prefix + (prefix.endsWith("/v1") ? "" : "/v1") + "/messages";
  } else {
    const id = model.replace(/^models\//, "");
    requireThat(/^[a-z0-9][a-z0-9._-]{0,126}$/i.test(id), "Gemini 请填写模型 ID，如 gemini-2.5-flash。");
    const suffix = `/models/${id}:generateContent`;
    if (prefix.endsWith(":generateContent")) {
      requireThat(prefix.endsWith(suffix), "完整接口中的 Gemini 模型名需要与当前选择一致。");
      url.pathname = prefix;
    } else {
      const root = prefix.replace(/\/models$/, "");
      url.pathname = root + (/\/v[0-9]+(?:beta|alpha)?$/.test(root) ? "" : "/v1beta") + suffix;
    }
  }
  return url;
}

// Native one-shot POST: no redirects, proxy agent, credential cache or retry.
// Keep raw provider errors, headers and response bodies out of errors and logs.
function post(url, apiKey, body, timeout, protocol) {
  return new Promise((resolve, reject) => {
    let req;
    let finished = false;
    function finish(message, reply) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (message) {
        reject(new Error(message));
        req?.destroy();
      } else resolve(reply);
    }
    const timer = setTimeout(() => finish('模型请求超时，请稍后重试。'), timeout);
    try {
      const client = url.protocol === 'https:' ? https : http;
      const headers = { 'Content-Type': 'application/json', Accept: 'application/json', 'Content-Length': Buffer.byteLength(body) };
      if (protocol === "anthropic") {
        headers["anthropic-version"] = "2023-06-01";
        if (apiKey) headers["x-api-key"] = apiKey;
      } else if (protocol === "gemini") {
        if (apiKey) headers["x-goog-api-key"] = apiKey;
      } else if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      req = client.request(url, {
        method: 'POST', agent: false, headers, maxHeaderSize: 16384, rejectUnauthorized: true,
      }, res => {
        res.on('error', () => finish(NETWORK));
        res.on('aborted', () => finish(NETWORK));
        if (res.statusCode >= 300 && res.statusCode < 400) return finish('模型服务返回重定向，请改用直接地址。');
        if (res.statusCode === 401) return finish(apiKey
          ? "模型服务拒绝授权（HTTP 401）。请检查协议和模型 API Key，不能使用后台管理密钥。"
          : "模型服务要求 API Key（HTTP 401）。请在模型设置中补填服务的 API Key，不是后台管理密钥。");
        if (res.statusCode === 403) return finish("没有模型访问权限（HTTP 403）。请检查 API Key 的模型授权或网关限制。");
        if (res.statusCode === 404) return finish("找不到接口或模型（HTTP 404）。请检查协议、Base URL 和模型名称。");
        if (res.statusCode === 429) return finish("请求太频繁或额度不足（HTTP 429）。请稍后再试或检查额度。");
        if (res.statusCode === 400) return finish("模型服务不接受此请求（HTTP 400）。请检查协议、模型名，或改用默认推理强度。");
        if (res.statusCode !== 200) return finish(`模型服务请求失败（HTTP ${res.statusCode}）。`);
        if (Number(res.headers['content-length']) > RESPONSE_BYTES) return finish(TOO_LARGE);
        const chunks = [];
        let length = 0;
        res.on('data', chunk => {
          length += chunk.length;
          if (length > RESPONSE_BYTES) return finish(TOO_LARGE);
          chunks.push(chunk);
        });
        res.on('end', () => {
          try { finish(null, new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); }
          catch { finish(BAD_RESULT); }
        });
      });
      req.on('error', () => finish(NETWORK));
      req.end(body);
    } catch { finish(NETWORK); }
  });
}

function parse(text) {
  requireThat(typeof text === 'string', BAD_RESULT);
  try { return JSON.parse(text); } catch { throw new Error(BAD_RESULT); }
}

function exactKeys(object, keys) {
  return object && typeof object === 'object' && !Array.isArray(object)
    && Object.keys(object).length === keys.length && keys.every(k => Object.hasOwn(object, k));
}

function verify(reply, { paths, context, bytes }, apiKey) {
  const choice = parse(reply)?.choices?.[0];
  requireThat(choice && (choice.finish_reason == null || choice.finish_reason === 'stop'), BAD_RESULT);
  const advice = parse(choice.message?.content);
  requireThat(exactKeys(advice, ['summary', 'changes']) && Array.isArray(advice.changes)
    && advice.changes.length <= MAX_CHANGES, BAD_RESULT);
  function plain(text, limit) {
    requireThat(typeof text === 'string' && text.trim() && [...text].length <= limit
      && !/[<>\p{Cc}\p{Cf}]/u.test(text) && (!apiKey || !text.includes(apiKey)), BAD_RESULT);
    return text.trim();
  }
  const summary = plain(advice.summary, 240);
  const chosen = new Map();
  const changes = advice.changes.map(change => {
    requireThat(exactKeys(change, ['path', 'before', 'after', 'reason']), BAD_RESULT);
    const { path, before, after, reason } = change;
    const field = paths.get(path);
    requireThat(field && !chosen.has(path) && before === field.before && before !== after
      && integer(after, field.min, field.max), BAD_RESULT);
    chosen.set(path, after);
    return { path, before, after, reason: plain(reason, 160) };
  });
  let previous = 1;
  for (const [i, tier] of (context.values.tiers ?? []).entries()) {
    const need = chosen.get(`${context.root}/tiers/${i}/need`) ?? tier.need;
    requireThat(need > previous, BAD_RESULT);
    previous = need;
  }
  return { summary, changes, bytes };
}

function adapt(raw,protocol) {
  // Normalize vendor envelopes only. Domain validators still check the generated JSON.
  const reply = parse(raw);
  let text;
  if (protocol === "anthropic") {
    requireThat(Array.isArray(reply?.content) && ["end_turn","stop_sequence"].includes(reply.stop_reason), BAD_RESULT);
    text = reply.content.filter(x=>x?.type==="text" && typeof x.text==="string").map(x=>x.text).join("");
    // Claude may wrap its entire JSON object in a fence. Do not extract snippets from prose.
    const fence = /^```(?:json)?[ \t]*\r?\n([\s\S]+?)\r?\n```$/i.exec(text.trim());
    if (fence) text = fence[1];
  } else if (protocol === "gemini") {
    const answer = reply?.candidates?.[0];
    requireThat(answer?.finishReason === "STOP" && Array.isArray(answer.content?.parts), BAD_RESULT);
    text = answer.content.parts.filter(x=>!x?.thought && typeof x?.text==="string").map(x=>x.text).join("");
  } else {
    const choice = reply?.choices?.[0];
    requireThat(choice && (choice.finish_reason == null || choice.finish_reason === "stop"), BAD_RESULT);
    text = choice.message?.content;
  }
  requireThat(typeof text === "string" && text.trim().length > 0, BAD_RESULT);
  return JSON.stringify({choices:[{finish_reason:"stop",message:{content:text}}]});
}

export async function chat(options, system, json, budget = 1200) {
  const {apiKey="", model, effort="", protocol="openai"} = options;
  const url = endpoint(options);
  requireThat(!apiKey || !json.includes(apiKey) || apiKey.length < 5, "请勿把密钥写进分析目标。");
  const max = effort ? Math.max(budget, 4096) : budget;
  let payload;
  if (protocol === "anthropic") {
    payload = {model,stream:false,max_tokens:max,system,messages:[{role:"user",content:json}]};
  } else if (protocol === "gemini") {
    payload = {systemInstruction:{parts:[{text:system}]}, contents:[{role:"user",parts:[{text:json}]}],
      generationConfig:{maxOutputTokens:Math.max(max,4096),responseMimeType:"application/json"}};
  } else {
    payload = {model, stream:false, max_tokens:max, ...(effort && {reasoning_effort:effort}),
      messages:[{role:"system",content:system},{role:"user",content:json}]};
  }
  const raw = await post(url, apiKey, JSON.stringify(payload), effort ? 90000 : TIMEOUT_MS, protocol);
  return adapt(raw, protocol);
}

export async function recommend(options) {
  const input = prepare(options);
  const {apiKey} = options;
  const reply = await chat(options, SYSTEM, input.json);
  return verify(reply, input, apiKey);
}

import { createTools, QueryError } from "./lib.mjs";

export const HELP = `战双固定查询 /pgr（由程序直接处理，不调用大模型）
/pgr 绑定 cn 你的UID
/pgr 账号
/pgr 玩家 [服务器 UID]
/pgr 角色 [服务器 UID] [关键词]
/pgr 配装 [服务器 UID] 机体名
/pgr 涂装 [服务器 UID] [关键词]
/pgr 囚笼 [服务器]
/pgr 战区 [服务器]
/pgr 排名 囚笼|战区 [服务器 UID]
/pgr 对比 cn UID1 UID2 机体名
/pgr 快照 保存 [服务器 UID] 机体名
/pgr 快照 列表
/pgr 快照 对比 快照ID1 快照ID2
/pgr 解绑

省略服务器和 UID 时使用本人绑定；只有 UID 时默认国服。
服务器：cn 国服、tw 台服、jp 日服、kr 韩服、ap 亚太、na 北美、eu 欧洲。
可加 --refresh 刷新；列表可加 --limit 10 --offset 0；榜单可加 --tier 分区 --activity 轮次。
示例：/pgr 配装 cn 12345678 逆冕
整条消息只写指令。群聊按现有权限与 @ 规则使用。自然语言问答仍保留。`;

const SERVERS = new Set(["cn", "tw", "jp", "kr", "ap", "na", "eu"]);
const aliases = { help: "帮助", player: "玩家", profile: "玩家", "资料": "玩家", characters: "角色", build: "配装", coatings: "涂装", ppc: "囚笼", warzone: "战区", rank: "排名", bind: "绑定", unbind: "解绑", account: "账号", compare: "对比", snapshot: "快照" };
const usage = (message) => { throw new QueryError("COMMAND_USAGE", message); };
const isUid = (s) => /^[1-9]\d{0,11}$/.test(s ?? "");
export function tokenize(input = "") {
  if (input.length > 2000) usage("指令过长，请缩短查询内容。");
  const words = []; let word = "", quote = null;
  for (const ch of input.trim()) {
    if (quote) { if (ch === quote) quote = null; else word += ch; }
    else if (ch === '"' || ch === "'") quote = ch;
    else if (/\s/.test(ch)) { if (word) { words.push(word); word = ""; } }
    else word += ch;
  }
  if (quote) usage("引号未闭合。");
  if (word) words.push(word);
  return words;
}

export function parseCommand(input) {
  const tokens = tokenize(input), words = [], flags = {};
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token.startsWith("--")) { words.push(token); continue; }
    const name = token.slice(2);
    if (Object.hasOwn(flags, name)) usage(`选项重复：${token}`);
    if (name === "refresh") { flags[name] = true; continue; }
    if (!["limit", "offset", "tier", "activity"].includes(name)) usage(`未知选项：${token}`);
    const value = tokens[++i];
    if (!value || value.startsWith("--")) usage(`${token} 缺少参数。`);
    if (name === "activity") { if (!/^(current|\d{1,10})$/.test(value)) usage("轮次须为 current 或数字。"); flags[name] = value; }
    else { if (!/^\d{1,4}$/.test(value)) usage(`${token} 须为非负整数。`); flags[name] = Number(value); }
  }
  const raw = words.shift() ?? "帮助", action = aliases[raw.toLowerCase()] ?? raw;
  function options(allowed = []) {
    for (const key of Object.keys(flags)) if (!allowed.includes(key)) usage(`该指令不支持 --${key}。`);
    return { ...flags };
  }
  function target() {
    const result = {};
    if (SERVERS.has(words[0]?.toLowerCase())) {
      result.server = words.shift().toLowerCase();
      if (!isUid(words[0])) usage("显式指定服务器时，后面必须填写 UID。");
      result.uid = words.shift();
    } else if (isUid(words[0])) result.uid = words.shift();
    else if (words[0] === "我" || words[0]?.toLowerCase() === "me") words.shift();
    return result;
  }
  function noRemaining() { if (words.length) usage(`多余参数：${words.join(" ")}。`); }
  function mode() { const raw = words.shift() ?? ""; const value = aliases[raw.toLowerCase()] ?? raw; if (!["战区", "囚笼"].includes(value)) usage("玩法须为 囚笼 或 战区。"); return value === "战区" ? "warzone" : "ppc"; }
  if (action === "帮助") { options(); noRemaining(); return { view: "help" }; }
  if (["账号", "解绑"].includes(action)) { options(); noRemaining(); return { tool: "pgr_account", args: { action: action === "账号" ? "get" : "unbind" }, view: "account" }; }
  if (action === "绑定") {
    options(); const args = target(); noRemaining(); if (!args.uid) usage("用法：/pgr 绑定 cn 你的UID");
    return { tool: "pgr_account", args: { ...args, action: "bind" }, view: "account" };
  }
  if (["玩家", "角色", "涂装", "配装"].includes(action)) {
    const args = { ...options(action === "配装" || action === "玩家" ? ["refresh"] : ["refresh", "limit", "offset"]), ...target() };
    if (action === "玩家") { noRemaining(); return { tool: "pgr_player", args: { ...args, section: "profile" }, view: "player" }; }
    const query = words.join(" ");
    if (action === "配装") { if (!query) usage("请填写机体名，例如 /pgr 配装 逆冕"); return { tool: "pgr_character", args: { ...args, character: query }, view: "build" }; }
    return { tool: "pgr_player", args: { ...args, section: action === "角色" ? "characters" : "coatings", ...(query ? { query } : {}) }, view: action === "角色" ? "characters" : "coatings" };
  }
  if (["战区", "囚笼"].includes(action) || action === "排名") {
    const selectedMode = action === "排名" ? mode() : action === "战区" ? "warzone" : "ppc";
    const args = { mode: selectedMode, ...options(["refresh", "limit", "tier", "activity"]) };
    if (action === "排名") Object.assign(args, target());
    else if (SERVERS.has(words[0]?.toLowerCase())) args.server = words.shift().toLowerCase();
    noRemaining();
    return { tool: "pgr_leaderboard", args, view: "leaderboard", useBindingForRank: action === "排名" && !args.uid };
  }
  if (action === "对比") {
    const args = options(["refresh"]);
    if (SERVERS.has(words[0]?.toLowerCase())) args.server = words.shift().toLowerCase();
    if (!isUid(words[0]) || !isUid(words[1])) usage("用法：/pgr 对比 cn UID1 UID2 机体名");
    args.leftUid = words.shift(); args.rightUid = words.shift(); args.character = words.join(" ");
    if (!args.character) usage("请填写要对比的机体名。");
    return { tool: "pgr_compare", args, view: "compare" };
  }
  if (action === "快照") {
    const sub = words.shift();
    if (["列表", "list"].includes(sub)) { options(); noRemaining(); return { tool: "pgr_snapshot", args: { action: "list" }, view: "snapshots" }; }
    if (["保存", "save"].includes(sub)) {
      const args = { ...options(["refresh"]), ...target(), character: words.join(" "), action: "save" };
      if (!args.character) usage("请填写要保存配装的机体名。");
      return { tool: "pgr_snapshot", args, view: "saved" };
    }
    if (["对比", "compare"].includes(sub)) {
      options(); if (words.length !== 2) usage("请提供两份快照 ID。");
      return { tool: "pgr_snapshot", args: { action: "compare", leftId: words[0], rightId: words[1] }, view: "compare" };
    }
    usage("用法：/pgr 快照 保存|列表|对比 ...");
  }
  usage(`未知子指令：${action}。发送 /pgr 查看用法。`);
}

const txt = (v, fallback = "未知") => v === undefined || v === null || v === "" ? fallback : String(v).replace(/[\r\n\t]/g, " ").replace(/<[^>]*>/g, "").slice(0, 180);
const showNum = (v) => typeof v === "number" ? v.toLocaleString("en-US") : txt(v);
const formatTime = (value) => {
  const d = new Date(value);
  return value && Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", dateStyle: "short", timeStyle: "short", hour12: false }).format(d) + " 北京时间" : "未提供";
};
function metaLines(d) {
  const m = d.meta;
  if (!m) return [];
  return [m.stale ? "⚠ 本次更新失败，正在显示旧缓存。" : null, `来源：Huaxu · ${txt(d.server)} · ${m.cached ? "本地缓存" : "接口查询"}`, `上游更新：${formatTime(m.upstreamUpdatedAt)}`, `获取时间：${formatTime(m.fetchedAt)}`, m.refreshThrottled ? "30 秒内的重复刷新已复用缓存。" : null].filter(Boolean);
}
function buildLines(d) {
  const c = d.character, w = d.weapon;
  return [
    `${txt(d.player?.name)}（${txt(d.server)} / ${d.uid}）`,
    `${txt(c.characterName)}·${txt(c.frameName)}｜${txt(c.rank)}｜Lv.${txt(c.level)}｜战力 ${showNum(c.bp)}`,
    w ? `武器：${txt(w.name)} · ${txt(w.rarityStars)}星 · Lv.${txt(w.level)}${w.harmonization ? ` · 谐调 ${txt(w.harmonization.name)}` : ""}` : "武器：未提供",
    ...(w?.resonances ?? []).filter(r => r.active !== false).map(r => `武器共鸣${txt(r.slot)}：${txt(r.name)}`),
    ...(d.memories ?? []).map(m => `意识${m.slot}：${txt(m.name)} Lv.${txt(m.level)}${m.resonances?.length ? "｜" + m.resonances.map(r => txt(r.description, r.name)).join("；") : ""}`),
    d.cub ? `辅助机：${txt(d.cub.name)} · ${txt(d.cub.rank)} · Lv.${txt(d.cub.level)}` : "辅助机：未提供",
  ];
}
export function formatResult(view, d) {
  if (d.status === "error") return [`查询未完成：${txt(d.message)}`, ...(d.candidates ?? []).map(c => `候选：${txt(c.characterName)}·${txt(c.frameName)}（${c.id}）`), `代码：${txt(d.code)}`].join("\n");
  let lines = [];
  if (view === "account") lines = d.unbound ? ["已解除当前用户的默认战双账号绑定。"] : d.account ? [`默认账号：${d.account.server} / ${d.account.uid}`, d.playerName ? `玩家：${txt(d.playerName)}` : null, "仅保存查询偏好，不涉及游戏登录。"].filter(Boolean) : ["尚未绑定账号。用法：/pgr 绑定 cn 你的UID"];
  if (["player", "characters", "coatings"].includes(view)) {
    lines = [`${txt(d.player?.name)}｜${d.server} / ${d.uid}`, `等级 ${txt(d.player?.level)}｜公会 ${txt(d.player?.guildName, "无/未提供")}`];
    if (view === "player") lines.push(`角色：${d.charactersOwned === undefined ? "已隐藏" : `${d.charactersOwned}/${d.charactersTotal}`}｜总评分 ${showNum(d.characterRating)}`, `签名：${txt(d.player?.sign, "无")}`);
    if (view === "characters") lines.push(`匹配 ${d.totalMatches} 个，显示第 ${d.offset + 1} 条起：`, ...(d.characters ?? []).map(c => `${txt(c.characterName)}·${txt(c.frameName)}｜${c.hidden ? "已隐藏" : `${txt(c.rank)} Lv.${txt(c.level)}`}`), d.hasMore ? "还有更多，可加 --offset 下一页起点。" : "列表结束。");
    if (view === "coatings") for (const group of d.coatings ?? []) lines.push(group.hidden ? `${group.type}涂装：已隐藏` : `${group.type}涂装：${group.owned}/${group.total}，本次匹配 ${group.totalMatches}`, ...(group.items ?? []).map(f => `· ${txt(f.name)}`), ...(group.hasMore ? ["还有更多，可用 --offset 翻页。"] : []));
  }
  if (view === "build") lines = [...buildLines(d), "此处为查询时配装，不代表历史打榜装备。"];
  if (view === "leaderboard") {
    const event = d.event;
    lines = [`${d.server}｜${d.mode === "ppc" ? "囚笼" : "战区"} 第${txt(event.activity)}期｜分区 ${txt(event.level?.name ?? event.challenge)}`, `时间：${formatTime(event.start)} — ${formatTime(event.end)}`];
    if (d.mode === "ppc") lines.push(...(event.bosses ?? []).map(b => `Boss：${txt(b.name)}｜${[...new Set((b.stages ?? []).flatMap(s => (s.buffs ?? []).map(v => txt(v.name))))].join("、") || "增益未提供"}`));
    else lines.push(...(event.zones ?? []).map(z => `${txt(z.name)}｜${txt(z.buffDescription)}\n天气：${(z.weathers ?? []).map(w => `${txt(w.name)}（${txt(w.description)}）`).join("；") || "未提供"}`));
    lines.push(`榜单返回范围：${d.availableRankCount} 条；本次显示 ${d.returnedRankCount} 条。`, ...d.ranking.map(r => `#${r.rank} ${txt(r.player?.name)}（${txt(r.player?.id)}） ${showNum(r.score)}${r.zones?.length ? "\n分区成绩：" + r.zones.map(z => `${txt(z.id)}=${showNum(z.score)}`).join("；") : ""}`));
    if (d.filteredUid && !d.ranking.length) lines.push(`UID ${d.filteredUid} 未出现在本次返回范围，不能判断其真实排名或是否参加。`);
    lines.push("该范围不代表全服所有玩家。");
  }
  if (view === "compare") {
    lines = [`${txt(d.left.character.frameName)} 配装对比`, `左：${txt(d.left.player?.name)} ${d.left.server}/${d.left.uid}`, `右：${txt(d.right.player?.name)} ${d.right.server}/${d.right.uid}`, `阶级：${txt(d.left.character.rank)} → ${txt(d.right.character.rank)}`, `等级：${txt(d.left.character.level)} → ${txt(d.right.character.level)}`, `战力：${showNum(d.left.character.bp)} → ${showNum(d.right.character.bp)}`, `武器：${txt(d.left.weapon?.name)} → ${txt(d.right.weapon?.name)}`, `辅助机：${txt(d.left.cub?.name)} ${txt(d.left.cub?.rank)} → ${txt(d.right.cub?.name)} ${txt(d.right.cub?.rank)}`, `差异字段数：${d.differences.length}`];
    for (let i = 0; i < Math.max(d.left.memories.length, d.right.memories.length); i++) {
      const a = d.left.memories[i], b = d.right.memories[i];
      const detail = m => m ? `${txt(m.name)} Lv.${txt(m.level)} / ${(m.resonances ?? []).map(r => txt(r.description, r.name)).join("；")}` : "未提供";
      if (JSON.stringify(a) !== JSON.stringify(b)) lines.push(`意识${i + 1}：${detail(a)} → ${detail(b)}`);
    }
    lines.push("仅比较配置事实，不推断伤害提升。", ...metaLines(d.left), ...metaLines(d.right));
  }
  if (view === "snapshots") lines = d.snapshots.length ? ["本人配装快照（最多50条）：", ...d.snapshots.map(s => `${formatTime(s.created)}｜${s.server}/${s.uid}｜${txt(s.name)}\n${s.id}`)] : ["还没有快照。用法：/pgr 快照 保存 机体名"];
  if (view === "saved") lines = [`已保存 ${txt(d.snapshot.character.frameName)} 配装快照。`, `编号：${d.snapshot.id}`, `保存时间：${formatTime(d.snapshot.created)}`, "保存时间与数据更新时间可能不同。"];
  lines.push(...metaLines(d));
  const output = lines.join("\n");
  // All output stays deterministic. Keep the source footer if large lists exceed QQ-friendly size.
  return output.length > 5500 ? output.slice(0, 4700) + "\n……结果较长，请缩小范围或减少 --limit。\n" + metaLines(d).join("\n") : output;
}

export function createCommand(getClient) {
  return {
    name: "pgr",
    description: "战双固定查询：/pgr 查看用法，直接执行程序，无需大模型。",
    acceptsArgs: true,
    requireAuth: true,
    async handler(ctx) {
      // Host authorization remains enabled, and checking here also protects direct invocations in tests.
      if (!ctx.isAuthorizedSender) return { text: "此指令需要当前渠道授权。", continueAgent: false };
      try {
        const command = parseCommand(ctx.args ?? "");
        if (command.view === "help") return { text: HELP, continueAgent: false };
        const keyMatch = /^agent:([^:]+):/.exec(ctx.sessionKey ?? "");
        const tools = Object.fromEntries(createTools(getClient, { agentId: keyMatch?.[1] ?? "main", messageChannel: ctx.channelId ?? ctx.channel, requesterSenderId: ctx.senderId, agentAccountId: ctx.accountId, sessionKey: ctx.sessionKey }).map(t => [t.name, t]));
        if (command.useBindingForRank) {
          const binding = (await tools.pgr_account.execute("pgr-command", { action: "get" })).details;
          if (binding.status === "error") return { text: formatResult("account", binding), continueAgent: false };
          if (!binding.account) return { text: "尚未绑定账号。请先 /pgr 绑定 cn 你的UID，或在排名指令中填写服务器和 UID。", continueAgent: false };
          if (command.args.server && command.args.server !== binding.account.server) return { text: "指定服务器与绑定账号不一致，请填写该服务器的 UID。", continueAgent: false };
          command.args.uid = binding.account.uid; command.args.server ??= binding.account.server;
        }
        const result = await tools[command.tool].execute("pgr-command", command.args);
        return { text: formatResult(command.view, result.details), continueAgent: false };
      } catch (e) {
        return { text: e instanceof QueryError ? `${e.message}\n发送 /pgr 查看用法。` : "固定查询暂时失败，请稍后重试。", continueAgent: false };
      }
    },
  };
}

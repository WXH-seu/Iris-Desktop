import test from "node:test";
import assert from "node:assert/strict";
import { createCommand, parseCommand } from "../commands.mjs";
import { Store, HuaxuClient, createTools } from "../lib.mjs";

const ctx = (args, senderId = "alice") => ({ args, senderId, channel: "qqbot", channelId: "qqbot", accountId: "bot", isAuthorizedSender: true, sessionKey: "agent:main:command-test" });
const profile = { player: { id: 123, name: "测试玩家", level: 100 }, privacySettings: { characters: true, frameFashions: true, weaponFashions: true }, characters: [], frameFashions: [], weaponFashions: [], updatedAt: "2026-10-21T12:00:00Z" };

test("固定语法区分绑定账号与显式UID，保留英文机体名", () => {
  assert.deepEqual(parseCommand('配装 eu 123 "Inverse Crown" --refresh'), { tool: "pgr_character", view: "build", args: { server: "eu", uid: "123", character: "Inverse Crown", refresh: true } });
  assert.equal(parseCommand("配装 逆冕").args.uid, undefined);
  assert.equal(parseCommand("排名 囚笼").useBindingForRank, true);
  assert.equal(parseCommand("排名 战区 cn 123").args.uid, "123");
  assert.equal(parseCommand("warzone cn --limit 3 --tier 16").args.limit, 3);
});
test("错误指令和未知选项直接返回用法，不执行查询", async () => {
  const cmd = createCommand(() => { throw Error("must not run"); });
  for (const args of ["不存在", "配装", "绑定 cn", "玩家 xx 123", "囚笼 --shell abc", '配装 "未闭合', "玩家 cn 123 --limit 10"]) {
    const result = await cmd.handler(ctx(args)); assert.equal(result.continueAgent, false); assert.match(result.text, /用法|指令|参数|选项|引号|填写|支持/);
  }
});
test("帮助与未授权请求不打开数据库或网络，均不继续调用模型", async () => {
  const cmd = createCommand(() => { throw Error("must not run"); });
  assert.match((await cmd.handler(ctx(""))).text, /不调用大模型/);
  const denied = await cmd.handler({ ...ctx("绑定 cn 123"), isAuthorizedSender: false });
  assert.match(denied.text, /授权/); assert.equal(denied.continueAgent, false);
});
test("固定指令与自然语言工具共用绑定，发送者互相隔离", async () => {
  const store = new Store(":memory:"); let calls = 0;
  const client = new HuaxuClient(store, { minIntervalMs: 0, fetchImpl: async () => { calls++; return new Response(JSON.stringify({ status: "success", data: profile })); } });
  const cmd = createCommand(() => client);
  assert.match((await cmd.handler(ctx("绑定 cn 123"))).text, /cn \/ 123/);
  const tools = createTools(client, { agentId: "main", messageChannel: "qqbot", requesterSenderId: "alice", agentAccountId: "bot", sessionKey: "different-session" });
  assert.equal((await tools.find(t => t.name === "pgr_account").execute("test", { action: "get" })).details.account.uid, "123");
  const result = await cmd.handler(ctx("玩家")); assert.match(result.text, /测试玩家/); assert.equal(result.continueAgent, false); assert.equal(calls, 1);
  assert.match((await cmd.handler(ctx("玩家", "bob"))).text, /尚未绑定/);
  await cmd.handler(ctx("解绑")); assert.match((await cmd.handler(ctx("账号"))).text, /尚未绑定/); store.close();
});
test("按UID查排名只检查返回范围，不把未找到当零分", async () => {
  const store = new Store(":memory:");
  const client = new HuaxuClient(store, { minIntervalMs: 0, fetchImpl: async () => new Response(JSON.stringify({ status: "success", data: { ppc: { activity: 360, bosses: [], level: { name: "终级区" } }, ranking: [{ rank: 1, player: { id: 123, name: "玩家" }, score: 100 }] } })) });
  const cmd = createCommand(() => client);
  const result = await cmd.handler(ctx("排名 囚笼 cn 999"));
  assert.match(result.text, /未出现在本次返回范围/); assert.match(result.text, /返回范围：1 条/); assert.doesNotMatch(result.text, /没有成绩|零分/); assert.equal(result.continueAgent, false); store.close();
});
test("绑定后排名指令自动填UID，不把榜单前十当个人结果", async () => {
  const store = new Store(":memory:");
  const client = new HuaxuClient(store, { minIntervalMs: 0, fetchImpl: async url => new Response(JSON.stringify({ status: "success", data: url.includes("/players/") ? profile : { warzone: { activity: 593, challenge: 16, area: { zones: [] } }, rankings: [{ rank: 7, player: { id: 123, name: "测试玩家" }, score: 12345 }] } })) });
  const cmd = createCommand(() => client); await cmd.handler(ctx("绑定 cn 123"));
  const result = await cmd.handler(ctx("排名 战区")); assert.match(result.text, /#7 测试玩家/); assert.match(result.text, /12,345/); store.close();
});

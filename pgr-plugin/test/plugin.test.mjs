import test from "node:test";
import assert from "node:assert/strict";
import { Store, HuaxuClient, createTools } from "../lib.mjs";

const ctx = (id = "alice") => ({ agentId: "main", messageChannel: "qqbot", agentAccountId: "bot", requesterSenderId: id, sessionKey: "shared-group" });
const profile = () => ({ player: { id: 123, name: "测试玩家", level: 100 }, privacySettings: { characters: true, frameFashions: true, weaponFashions: true }, characters: [{ id: 1021007, characterName: "露西亚", frameName: "逆冕", acquired: true, visible: true, level: 80, quality: 6 }, { id: 1021003, characterName: "露西亚", frameName: "深红之渊", acquired: true, visible: true, quality: 3 }], frameFashions: [{ id: 8, name: "涂装", acquired: true }], weaponFashions: [], updatedAt: "2026-10-21T12:00:00Z" });
const build = (bp = 8000) => ({ character: { id: 1021007, characterName: "露西亚", frameName: "逆冕", level: 80, quality: 6, bp }, fashion: { id: 1, name: "默认" }, weapon: { id: 2, name: "无光暮途", quality: 6, level: 45, resonances: [{ slot: 1, name: "共鸣", description: "<color=red>效果</color>", active: true }] }, memories: [{ id: 3, name: "意识", level: 45, resonances: [] }], cub: { id: 4, name: "异身", quality: 5, level: 30, skills: [] }, skills: [{ id: 1, name: "技能", level: { total: 18 } }], updatedAt: "2026-10-21T12:00:00Z" });
const response = (data, status = 200) => new Response(JSON.stringify({ status: "success", data }), { status });
test('榜单日期由程序转换北京时间并跨日，原始分数保持数值', async()=>{
 const s=setup(async()=>response({warzone:{activity:593,start:'2026-10-18T21:00:00Z',end:'2026-10-25T10:00:00Z',area:{zones:[]}},rankings:[{rank:1,score:120295361,player:{id:123,name:'测试'}}]}));
 const result=await s.tools().pgr_leaderboard({mode:'warzone',uid:'123'});
 assert.match(result.event.startBeijing,/2026\/10\/19 05:00/);assert.match(result.event.endBeijing,/18:00/);assert.equal(result.ranking[0].score,120295361);s.store.close();
});
function setup(fetchImpl) {
  const store = new Store(":memory:");
  const client = new HuaxuClient(store, { minIntervalMs: 0, fetchImpl });
  const tools = (context = ctx()) => Object.fromEntries(createTools(client, context).map(t => [t.name, async a => (await t.execute("test", a)).details]));
  return { store, client, tools };
}

test("缓存命中、30秒刷新限制、同一请求合并", async () => {
  const store = new Store(":memory:"); let calls = 0, now = 1000000;
  const client = new HuaxuClient(store, { now: () => now, minIntervalMs: 0, fetchImpl: async () => { calls++; return response(profile()); } });
  const path = "/servers/cn/players/123";
  await Promise.all([client.get(path), client.get(path)]); assert.equal(calls, 1);
  const cached = await client.get(path, { refresh: true }); assert.equal(cached.meta.refreshThrottled, true); assert.equal(calls, 1);
  now += 31000; await client.get(path, { refresh: true }); assert.equal(calls, 2);
  store.close();
});
test("网络失败回退须标记旧缓存；403不得回退", async () => {
  const store = new Store(":memory:"); let mode = "success", now = 1000000;
  const client = new HuaxuClient(store, { now: () => now, minIntervalMs: 0, fetchImpl: async () => { if (mode === "network") throw Error("offline"); return response(profile(), mode === "private" ? 403 : 200); } });
  const path = "/servers/cn/players/123";
  await client.get(path); now += 400000; mode = "network";
  assert.equal((await client.get(path)).meta.stale, true);
  mode = "private"; await assert.rejects(client.get(path), { code: "ACCESS_RESTRICTED" }); assert.equal(store.cached(path), null);
  store.close();
});
test("UID与服务器校验在网络请求前执行", async () => {
  const s = setup(() => { throw Error("must not request"); });
  assert.equal((await s.tools().pgr_player({ uid: "../../etc", server: "cn" })).code, "INVALID_UID");
  assert.equal((await s.tools().pgr_player({ uid: "123", server: "other" })).code, "INVALID_SERVER");
  s.store.close();
});
test("同群不同用户隔离绑定；跨群同用户使用同一绑定", async () => {
  const s = setup(async () => response(profile()));
  await s.tools().pgr_account({ action: "bind", uid: "123", server: "cn" });
  assert.equal((await s.tools(ctx("bob")).pgr_account({ action: "get" })).account, null);
  assert.equal((await s.tools({ ...ctx(), sessionKey: "another-group" }).pgr_account({ action: "get" })).account.uid, "123");
  assert.equal((await s.tools().pgr_player({})).uid, "123");
  assert.equal((await s.tools().pgr_player({ server: "eu" })).code, "NEED_UID");
  await s.tools().pgr_account({ action: "unbind" }); assert.equal((await s.tools().pgr_account({ action: "get" })).account, null);
  s.store.close();
});
test("缺可信渠道身份时拒绝共享绑定；显式UID查询仍可用", async () => {
  const s = setup(async () => response(profile()));
  const tools = s.tools({ messageChannel: "qqbot", sessionKey: "shared-group" });
  assert.equal((await tools.pgr_account({ action: "bind", uid: "123" })).code, "IDENTITY_UNAVAILABLE");
  assert.equal((await tools.pgr_player({ uid: "123" })).uid, "123"); s.store.close();
});
test("人物歧义、未持有与隐私限制不能误当有效配装", async () => {
  let p = profile(); const s = setup(async () => response(p));
  assert.equal((await s.tools().pgr_character({ uid: "123", character: "露西亚" })).code, "AMBIGUOUS_CHARACTER");
  s.store.invalidate("/servers/cn/players/123"); p.characters[0].acquired = false;
  assert.equal((await s.tools().pgr_character({ uid: "123", character: "逆冕" })).code, "NOT_OWNED");
  s.store.invalidate("/servers/cn/players/123"); p.privacySettings.characters = false;
  assert.equal((await s.tools().pgr_character({ uid: "123", character: "逆冕" })).code, "PRIVATE_CHARACTERS");
  const result = await s.tools().pgr_player({ uid: "123" }); assert.equal(result.charactersOwned, undefined); s.store.close();
});
test("详情压缩保留意识与共鸣，去掉游戏富文本", async () => {
  const s = setup(async url => response(url.includes("/characters/") ? build() : profile()));
  const result = await s.tools().pgr_character({ uid: "123", character: "逆冕" });
  assert.equal(result.character.rank, "SSS+"); assert.equal(result.memories[0].slot, 1);
  assert.equal(result.character.quality, undefined); assert.equal(result.character.stars, undefined);
  assert.equal(result.cub.rank, "SSS"); assert.equal(result.cub.quality, undefined); assert.equal(result.weapon.rarityStars, 6);
  assert.equal(result.weapon.resonances[0].description, "效果"); assert.equal(result.skills[0].level.total, 18); s.store.close();
});
test("榜单范围与未找到UID明确区分，囚笼分区限制生效", async () => {
  const s = setup(async () => response({ ppc: { activity: 360, bosses: [], updatedAt: "2026-10-21T12:00:00Z" }, ranking: [{ rank: 1, player: { id: 123 }, score: 100 }] }));
  const result = await s.tools().pgr_leaderboard({ mode: "ppc", uid: "999" });
  assert.equal(result.availableRankCount, 1); assert.equal(result.returnedRankCount, 0); assert.ok(result.coverageNote);
  assert.equal((await s.tools().pgr_leaderboard({ mode: "ppc", tier: 16 })).code, "INVALID_ARGUMENT"); s.store.close();
});
test("快照按用户隔离，保存与对比可追溯", async () => {
  const s = setup(async url => response(url.includes("/characters/") ? build() : profile()));
  const first = await s.tools().pgr_snapshot({ action: "save", uid: "123", character: "逆冕" });
  s.store.invalidate("/servers/cn/players/123/characters/1021007");
  s.client.fetch = async url => response(url.includes("/characters/") ? build(8100) : profile());
  const second = await s.tools().pgr_snapshot({ action: "save", uid: "123", character: "逆冕" });
  assert.equal((await s.tools(ctx("bob")).pgr_snapshot({ action: "list" })).snapshots.length, 0);
  assert.equal((await s.tools(ctx("bob")).pgr_snapshot({ action: "compare", leftId: first.snapshot.id, rightId: second.snapshot.id })).code, "SNAPSHOT_NOT_FOUND");
  const diff = await s.tools().pgr_snapshot({ action: "compare", leftId: first.snapshot.id, rightId: second.snapshot.id });
  assert.deepEqual(diff.differences.find(d => d.field === "character.bp"), { field: "character.bp", left: 8000, right: 8100 }); s.store.close();
});
test("上游结构变化不伪造空资料", async () => {
  const s = setup(async () => response({ player: { id: 123 } }));
  assert.equal((await s.tools().pgr_player({ uid: "123" })).code, "SCHEMA_CHANGED"); s.store.close();
});

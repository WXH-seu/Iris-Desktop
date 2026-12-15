import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import { join } from "node:path";
import { createTools, HuaxuClient, Store } from "./lib.mjs";
import { createCommand } from "./commands.mjs";

export default definePluginEntry({
  id: "iris-pgr",
  name: "Iris 战双查询",
  description: "通过 Huaxu 查询公开游戏数据，保存个人绑定与配装快照。",
  register(api) {
    let client;
    // Open storage lazily: inspecting/discovering the plugin performs no network IO.
    const getClient = () => client ??= new HuaxuClient(new Store(join(api.runtime.state.resolveStateDir(), "state", "iris-pgr", "data.sqlite")));
    api.registerTool((ctx) => createTools(getClient, ctx), {
      names: ["pgr_player", "pgr_character", "pgr_compare", "pgr_leaderboard", "pgr_account", "pgr_snapshot"],
    });
    api.registerCommand(createCommand(getClient));
  },
});

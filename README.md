# Iris Desktop · 伊利斯

面向 Windows 的 Electron 桌宠与 Agent 工作台。桌宠用 Three.js 渲染本地角色，支持换装、动作、表情和语音口型。工作台集中管理桌宠、聊天、语音、角色文档和启动设置。

此仓库仅提供脱敏源码、配置示例和测试。角色模型、贴图、动作素材、参考录音、模型权重、聊天记录、个人配置和安装包均未随仓库发布。

## 先试运行工作台

开发环境使用 Windows、Node.js 24 和 npm。在仓库根目录打开 PowerShell，执行以下命令。

```powershell
npm.cmd --prefix harness ci
npm.cmd --prefix desktop ci
npm.cmd --prefix desktop run workbench -- --ui-test
```

最后一条命令使用模拟数据检查七个页面，完成后自动退出。截图保存在本地的 `desktop/verification/ui/`。这个检查无需真实账号、网关或角色资源。

使用 `npm.cmd --prefix desktop run workbench` 打开常规工作台。常规模式会读取本机服务状态。角色编辑、登录启动等操作会修改本机配置，使用前请阅读[工作台说明](desktop/workbench/README.md)。

## 接入本地服务

| 组件 | 配置 |
| --- | --- |
| 桌宠 | 准备兼容资源后执行 `npm.cmd --prefix desktop start`。 |
| OpenClaw | 代码按 Windows 的 npm 全局安装路径查找 OpenClaw，并读取当前用户的 `.openclaw/openclaw.json`。需自行配置网关和模型。 |
| 对话与 QQ | `harness/` 提供 DSH 对话、会话隔离和路由逻辑。按需在宿主中配置 `harness/openclaw-plugin/` 及 QQ 渠道。 |
| 游戏查询 | `pgr-plugin/` 提供查询与绑定逻辑。实际查询会向 Huaxu 服务发送查询参数。 |

### 桌宠资源

仅使用有权使用的本地资源。参考 [assets.example.json](desktop/assets.example.json) 编写 `desktop/assets/catalog.json`。每个条目的 `id` 对应 `desktop/assets/<id>/`，其中需提供 `base.glb`、`manifest.json` 及动作 JSON。清单中的 `contexts` 描述场景，`clips` 列出动作名称、时长和相对文件名。具体读取逻辑见 [renderer.mjs](desktop/renderer.mjs)。

可选预览图放在 `desktop/art/<id>.webp`。缺少预览时界面使用 Iris 图标。目录示例本身无法生成可渲染的角色。

### 本地语音（可选）

1. 单独安装 [GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS) 及其 Python 依赖。独立部署时将环境变量 `IRIS_GPT_SOVITS_ROOT` 指向该项目根目录。若 Iris 位于其 `integrations/iris/` 下，可使用默认路径。
2. 首次配置时复制 `voice.example.json` 为 `voice.json`。在本机生成并填写随机的 `api_key`，保留回环地址 `127.0.0.1`。根据设备、模型版本和权重位置调整 `tts.custom`，填写已获授权的参考音频及对应转写。相对资源路径以 GPT-SoVITS 根目录为准。
3. 在配置好依赖的环境内运行 `python voice_service.py`。后台启动脚本 `start.ps1` 默认使用当前用户目录下的 `miniforge3\envs\GPTSoVits\pythonw.exe`，其他环境请调整脚本中的解释器路径。
4. 如需 QQ 自动语音，将 `tts-prefs.example.json` 复制为 `tts-prefs.json`，并在宿主中配置相应的语音服务和偏好文件。默认关闭自动朗读。

## 离线测试

```powershell
node --test desktop/scripts/*.test.mjs harness/test/*.test.mjs pgr-plugin/test/*.test.mjs
python -m unittest -v test_optimization.py
```

Python 测试需使用已安装语音服务依赖的环境。缺少本地词典、录音、模型或预览图时，相关 Node 测试会跳过。离线检查不验证真实对话、在线查询或语音合成。

提交前请检查暂存文件，避免将凭据、个人数据、日志或未经授权的素材加入版本历史。

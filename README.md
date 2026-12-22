<div align="center">

<img src="desktop/art/iris.svg" width="66" alt="Iris 标志">

# Iris Desktop · 伊利斯

**在桌面上与赛琳娜·希声互动，在工作台管理你的本地 Agent。**

Windows · Electron · Three.js · OpenClaw · GPT-SoVITS

[界面预览](#preview) · [快速部署](#quickstart) · [下载资源](#resources) · [配置聊天](#chat) · [开启语音](#voice) · [故障排查](#faq)

</div>

**聊天更新**　[角色设定生效与恢复](#chat-role) · [多语音引擎](docs/voice-engines.md) · [朗读语气](desktop/README.md)

**0.7 新功能**　[点触互动、对话动作与自然待机](docs/0.7.md)

**0.6 新功能**　[摄影室、动态画质、环境检测与备份恢复](docs/0.6.md)

<a id="preview"></a>
## 两个窗口，分别做什么？

### 桌宠 · 对话与形象

![Iris 桌宠形象页，左侧为汐光曳影全身模型，右侧为八套形象、光照、物理和动作控制](docs/preview/pet-appearance.png)

在「形象」中点选涂装，切换近景与全身，或挑一段动作播放。想把位置留给其他窗口时，可以收起聊天面板、开启置顶或鼠标穿透。按 **Ctrl + Shift + I** 恢复交互。

| 页签 | 可以做什么 |
| --- | --- |
| 对话 | 切换聊天方式、停止回复、重连和单条朗读。桌面会话与 QQ 分开。 |
| 形象 | 换装、切换光照、调节发饰与衣料物理、试表情、改变动作速度和帧率。 |
| 声音 | 输入文字试听，控制音量、自动朗读和语音口型，也可以中止当前朗读。 |
| 战双 | 输入服务器、UID 和角色名，查询配装、战区、囚笼和排名。固定查询直接访问 Huaxu，无需调用对话模型。 |

### Agent 工作台 · 服务与设置

![Iris 工作台运行总览，显示角色、网关、QQ、模型连接、语音服务与显存](docs/preview/workbench-home.png)

从桌宠右上角打开「工作台」，也可以单独启动。总览集中显示各项连接状态和整机显存。需要排查问题时，先看哪一项离线，再进入对应页面。

| 页面 | 常用操作 |
| --- | --- |
| 运行总览、桌宠控制 | 管理网关、找回隐藏的桌宠、应用画质设置、换装和播放动作。 |
| 语音中心、聊天模式 | 预热或释放语音模型，分别切换桌面和 QQ 的聊天方式与朗读策略。 |
| 角色编辑 | 加载角色文档、编辑草稿、保存前检查外部修改并备份。 |
| 登录启动、诊断与记录 | 管理启动项、打开日志目录、导出状态摘要。 |

两张图来自本地界面测试，连接状态和示例数据用于演示。关闭工作台窗口会收至托盘，按 **Ctrl + Q** 退出工作台。详见[工作台操作说明](desktop/workbench/README.md)。

<a id="quickstart"></a>
## 快速部署

只看工作台时，完成**第 1 步**即可。要运行 3D 桌宠，继续完成**第 2 步**。聊天、语音和 Blender 编辑可按需启用，彼此独立。

### 1. 安装应用并检查界面

以下命令适用于 Windows 和 **PowerShell 7**。先安装 [Git](https://git-scm.com/download/win)、[Node.js 24](https://nodejs.org/) 和 [PowerShell 7](https://github.com/PowerShell/PowerShell/releases)。首次安装需要联网下载 npm 依赖和 Electron 运行时。

```powershell
git clone https://github.com/WXH-seu/Iris-Desktop.git
Set-Location Iris-Desktop
$iris = (Get-Location).Path
node --version
npm.cmd --prefix harness ci
npm.cmd --prefix desktop ci
npm.cmd --prefix desktop run workbench -- --ui-test
```

测试会模拟服务状态，检查七个页面的两种窗口尺寸，完成后自动退出。截图保存在 `desktop/verification/ui/`。该步骤无需真实账号、模型或录音。

后续命令默认在 **Iris-Desktop 仓库根目录**执行。新开终端时，请先切回该目录并重新设置 `$iris = (Get-Location).Path`。

### 2. 安装角色并启动

```powershell
./tools/Install-IrisResource.ps1 -Package Characters
npm.cmd --prefix desktop start
```

看到角色后，进入「形象」切换一次「汐光曳影」与「缘纺祈糸」，确认动作可以播放。尚未配置聊天服务时，连接状态可能显示离线，仍可查看形象。单独运行常规工作台时，在另一个终端执行以下命令。

```powershell
npm.cmd --prefix desktop run workbench
```

<a id="resources"></a>
## 资源下载与安装位置

Git 克隆和 GitHub 的 **Source code** 压缩包只包含源码与文档。模型通过 [GitHub Releases](https://github.com/WXH-seu/Iris-Desktop/releases/tag/resources-v1) 分发，按需下载。

| 资源包 | 内容 | 解压根目录 |
| --- | --- | --- |
| [Iris-Characters.zip](https://github.com/WXH-seu/Iris-Desktop/releases/download/resources-v1/Iris-Characters.zip) · 249.5 MiB | 8 套形象、动作、预览图及 2 套精修 GLB | Iris-Desktop |
| [Iris-Blender.zip](https://github.com/WXH-seu/Iris-Desktop/releases/download/resources-v1/Iris-Blender.zip) · 67.5 MiB | 汐光曳影、缘纺祈糸的可编辑工程，贴图已打包 | Iris-Desktop |
| [Iris-Voice-v1.zip](https://github.com/WXH-seu/Iris-Desktop/releases/download/resources-v1/Iris-Voice-v1.zip) · 228.9 MiB | 旧版 theSai2.0 的 GPT 与 SoVITS 两个配套权重 | GPT-SoVITS |

[安装脚本](tools/Install-IrisResource.ps1) 会按 [SHA-256 清单](resources.sha256) 校验压缩包。相同文件会跳过，遇到内容不同的同名文件会停止。自动下载的包缓存在 `.tmp/resources-v1/`。已手动下载时可以指定本地路径。

```powershell
./tools/Install-IrisResource.ps1 -Package Characters -Archive "$HOME/Downloads/Iris-Characters.zip"
```

<details>
<summary>查看八套形象、动作数量与目录结构</summary>

| 形象 | 动作数 | 形象 | 动作数 |
| --- | ---: | --- | ---: |
| 泛用式 | 171 | 泛用式·改 | 171 |
| 泛用式·终 | 171 | 曜弦游吟 | 171 |
| 汐光曳影 | 112 | 缘纺祈糸 | 114 |
| 宿舍 Q 版 | 124 | 缘纺附属狐狸 | 2 |

「汐光曳影」和「缘纺祈糸」支持希声精修、日光、夕照、月光和跟随时间。切换到节省显存档可降低贴图开销。动作数按各自清单统计，部分涂装共用动作。

```text
Iris-Desktop/
└─ desktop/
   ├─ assets/
   │  ├─ catalog.json
   │  └─ <形象 ID>/
   │     ├─ base.glb
   │     ├─ manifest.json
   │     ├─ anim/
   │     └─ iris-hd.glb       支持精修的两套涂装
   ├─ art/<形象 ID>.webp
   └─ models/                Blender 工程包
```

</details>

### 用 Blender 编辑

```powershell
./tools/Install-IrisResource.ps1 -Package Blender
Get-ChildItem ./desktop/models/*.blend
```

在 Blender 5.0 中打开 `desktop/models/汐光曳影.blend` 或 `desktop/models/缘纺祈糸.blend`。建议先另存副本。桌宠运行时读取 GLB 和动作清单，保存 Blender 工程不会自动改变桌宠。导出替换网格前请保留节点顺序、骨骼绑定和表情形态键。

<a id="chat"></a>
## 配置聊天与 QQ（可选）

### 连接 OpenClaw

项目在 Windows 上按 npm 全局默认路径查找 OpenClaw，开发时使用 `2026.6.10`。已有可用网关时请保留现有配置，直接检查状态。首次安装可参考 [OpenClaw 入门说明](https://docs.openclaw.ai/start/getting-started)。

```powershell
npm.cmd install -g openclaw@2026.6.10
openclaw.cmd onboard
openclaw.cmd gateway status
```

1. 在引导中配置本地网关、模型供应商和工作目录。若未安装后台服务，可在独立终端执行 `openclaw.cmd gateway run` 并保持窗口开启。
2. 检查 `$HOME/.openclaw/openclaw.json`。Iris 直接按 JSON 读取该文件，使用 `agents.defaults.workspace` 加载角色文档，默认连接本机端口 `18789`。配置文件应使用标准 JSON，凭据只保存在本机。
3. 重启桌宠，在「对话」切换聊天方式。使用现有网关时选「原有完整功能」。选择「Iris · 聊天与游戏」使用 DeepSeek Harness 时需在 OpenClaw 中配置 DeepSeek 凭据，并确保 Node.js 位于 `C:/Program Files/nodejs/node.exe`。两种模式的历史分别保存。
4. 发送一条简短消息确认回复。文字会交给所选模型服务处理，真实对话和工作台的模型测试可能产生费用。

<a id="chat-role"></a>
### 角色设定生效与恢复

升级源码后，从托盘退出旧版桌宠和工作台，再重新启动。若 QQ 使用已链接的 Iris 插件，也请重启 OpenClaw 网关。此后在「Iris · 聊天与游戏」模式下，保存角色文件后发送下一条消息即可加载修改，无需清空历史。

| 工作区文件 | 内容 | 桌宠 | QQ 私聊与群聊 |
| --- | --- | --- | --- |
| `SOUL.md` | 语气、表达习惯和行为边界 | 读取 | 读取 |
| `IDENTITY.md` | 名称和角色身份 | 读取 | 读取 |
| `CHARACTER_CANON.md` | 可选的角色背景与故事 | 读取 | 读取 |
| `USER.md` | 个人偏好 | 读取 | 不读取 |

如果语气突然变化，先打开工作台「诊断与记录」查看「聊天角色」，再到「角色编辑」核对文件和可用备份。若工作区已变回初始模板，且上次的角色副本含有角色背景，聊天引擎会暂停本次请求并保留副本。确认 `agents.defaults.workspace` 指向正确目录后，从自己的备份恢复设定并重试。公开仓库不包含私人角色文档。

所选模型服务会收到该渠道加载的角色内容。请勿将个人资料写入 QQ 共用的三个文件。

### QQ 与战双插件

桌宠内的固定查询可直接使用。要在 OpenClaw 中启用 `/pgr` 或 `/iris`，先单独配置 QQ 机器人渠道，再按需链接插件。Harness 插件依赖其上级目录中的模块，请保留完整仓库结构。

```powershell
openclaw.cmd plugins install --link ./pgr-plugin
openclaw.cmd plugins install --link ./harness/openclaw-plugin
openclaw.cmd plugins list
openclaw.cmd plugins doctor
```

按 [OpenClaw 插件说明](https://docs.openclaw.ai/cli/plugins) 检查 `iris-pgr` 和 `iris-harness` 是否启用。使网关重新加载配置后，用 `/pgr 帮助` 和 `/iris 状态` 验证。启用 Harness 插件会影响 QQ 普通文字的默认路由，可在「聊天模式」调整。游戏查询会把服务器、UID 等必要参数发送给 Huaxu。

<a id="voice"></a>
## 配置旧版语音（可选）

发布包只提供 **GPT-SoVITS v1** 成对权重。使用 [voice.v1.example.json](voice.v1.example.json)，请勿混用 v2ProPlus 模板或新版检查点。参考录音需要自行准备。

### 1. 准备推理环境

已有 GPT-SoVITS 的用户可跳到下一步。新装示例采用 Miniforge、Python 3.10 和 [GPT-SoVITS 的本地验证版本](https://github.com/RVC-Boss/GPT-SoVITS/tree/08d627c3338173c3229286d8787060d6559fe0f8)。在已启用 conda 的 PowerShell 7 中，从 Iris-Desktop 根目录执行。

```powershell
$iris = (Get-Location).Path
$gsv = Join-Path (Split-Path -Parent $iris) 'GPT-SoVITS'
git clone https://github.com/RVC-Boss/GPT-SoVITS.git $gsv
Set-Location $gsv
git checkout 08d627c3338173c3229286d8787060d6559fe0f8
conda create -n GPTSoVits python=3.10 -y
conda activate GPTSoVits
conda install -c conda-forge ffmpeg cmake -y
./install.ps1 -Device CU128 -Source HF
Set-Location $iris
```

请根据硬件把 `CU128` 改为适合的 `CU126` 或 `CPU`。安装器会下载 PyTorch、预训练模型和语言资源。离线推理前确认已准备好 `GPT_SoVITS/pretrained_models/chinese-roberta-wwm-ext-large`、`chinese-hubert-base` 和 `GPT_SoVITS/text/G2PWModel`。

### 2. 安装权重并配置参考音频

在 Iris-Desktop 根目录执行以下命令。如果两个项目并非同级目录，将下方第一行改成 GPT-SoVITS 的实际绝对路径。环境变量只对当前终端及其启动的新进程生效。每次新开终端启动语音或桌宠时，需先设置该变量。

```powershell
$env:IRIS_GPT_SOVITS_ROOT = (Resolve-Path ../GPT-SoVITS).Path
./tools/Install-IrisResource.ps1 -Package Voice-v1
```

安装后，GPT-SoVITS 根目录下应有以下两个文件。

- `GPT_weights/theSai2.0-e50.ckpt`
- `SoVITS_weights/theSai2.0_e24_s768.pth`

准备一段获准使用、单人清晰、时长 **3 至 10 秒** 的中文 WAV，放在 GPT-SoVITS 根目录并命名为 `reference.wav`。首次配置用以下命令生成本地密钥，已有 `voice.json` 时请先备份并手动合并设置。

```powershell
if (Test-Path ./voice.json) { throw '已存在 voice.json，请保留原密钥并手动检查配置。' }
$voice = Get-Content ./voice.v1.example.json -Raw | ConvertFrom-Json
$voice.api_key = node -p "require('node:crypto').randomBytes(32).toString('hex')"
$voice.reference_text = Read-Host '输入参考录音逐字转写，保留标点'
if (!$voice.api_key -or !$voice.reference_text) { throw '密钥或转写不能为空' }
$voice | ConvertTo-Json -Depth 8 | Set-Content ./voice.json -Encoding utf8NoBOM
```

CPU 推理请在 `voice.json` 的 `tts.custom` 中将 `device` 改成 `"cpu"`，并将 `is_half` 改成 `false`。服务只监听 `127.0.0.1`，默认端口为 `9881`。

### 3. 启动并试听

在已设置根目录环境变量的终端执行以下命令。首次建议前台启动，方便查看加载信息。

```powershell
conda activate GPTSoVits
python ./voice_service.py
```

另开一个终端检查服务。

```powershell
Invoke-RestMethod http://127.0.0.1:9881/health |
    Select-Object service, version, model, loaded
```

正常时显示 `iris-voice`、`v1` 和 `gpt-sovits-v1`。首次请求前 `loaded` 可以为 `False`。打开桌宠「声音」，输入短句并点击试听。第一次加载较慢，听到声音后再打开自动朗读。

- **后台启动**　`./start.ps1` 和桌宠会查找 GPTSoVits 环境中的 `python.exe`。可在工作台「诊断与记录」中选择解释器和项目根目录。更换配置前请先结束自己启动的旧服务。
- **QQ 自动语音**　首次使用时运行 `Copy-Item ./tts-prefs.example.json ./tts-prefs.json -Confirm`，保留已有的偏好文件。需在宿主的语音设置中关联该偏好文件，并配置兼容 OpenAI 的服务地址 `http://127.0.0.1:9881/v1`、本机密钥、模型名与音色名。默认关闭，桌宠朗读与 QQ 自动回复分别控制。

<a id="faq"></a>
## 故障排查

| 现象 | 先检查这里 |
| --- | --- |
| 找不到 Electron | 确认 `desktop/node_modules/electron/dist/electron.exe` 存在。检查 npm 网络及安装脚本设置后，在仓库根目录重新执行 `npm.cmd --prefix desktop ci`。 |
| 桌宠空白或没有形象 | 检查 `desktop/assets/catalog.json`，确认没有多解压一层目录。再次运行角色安装脚本核验本地文件。 |
| 桌宠无法点击 | 按 Ctrl + Shift + I，或在托盘菜单选择恢复交互。 |
| 工作台显示网关离线 | 运行 `openclaw.cmd gateway status`，检查本机端口、认证和 `$env:APPDATA/npm/node_modules/openclaw`。 |
| 语音提示 `fetch failed` | 先请求 `/health`。连接失败时检查端口、解释器和 `logs/service.log`。连通后检查返回的模型与音色是否匹配 `voice.json`。 |
| 能连接但试听失败 | 在前台查看报错。检查根目录变量、v1 权重路径、参考音频时长、转写和设备配置。显存不足时先释放其他模型。 |
| 压缩包校验失败 | 从 Release 重新下载，使用 `-Archive` 指定新文件。不要跳过哈希校验或覆盖已有工程。 |

## 开发与验证

```powershell
node --test desktop/scripts/*.test.mjs harness/test/*.test.mjs pgr-plugin/test/*.test.mjs
npm.cmd --prefix desktop run workbench -- --ui-test
npm.cmd --prefix desktop run check
python -m unittest -v test_optimization.py test_voice_engines.py
```

Node 测试按本地资源情况跳过缺失的样本。桌宠渲染自检需要角色包，请先退出常驻桌宠。结果写入 `desktop/verification/render-result.json`。Python 测试在语音环境中运行。界面模拟检查不验证真实账号、在线查询或付费模型。

## 资源来源与隐私

本项目为非官方爱好者项目。《战双帕弥什》的角色与美术归原权利人所有。模型来源见 [Huaxu 赛琳娜·希声](https://huaxu.app/cn/wiki/constructs/xi-sheng/model) 与 [Huaxu 模型查看器介绍](https://huaxu.app/blog/model-viewer)。使用素材和音色时请遵守相关授权，勿冒用他人身份。

仓库和发布包不含个人密钥、聊天记录、参考录音、训练数据或新版语音权重。角色文档、聊天状态、绑定信息和日志可能包含隐私。分享故障报告前请检查 `.openclaw/`、`logs/` 和 `voice.json` 等本地文件。

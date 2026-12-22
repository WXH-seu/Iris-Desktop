# Iris 桌宠语音引擎

## 使用

退出托盘中的旧工作台和桌宠，再正常启动。打开工作台的「语音中心」，点击「桌宠语音引擎」卡片。第一次使用建议先点「预热模型」，等界面显示「模型已加载」后，在「桌宠试听」输入一句话，点击「试听」。播放需要桌宠正在运行。切换时会保存偏好，原有模型和凭据不变。

| 引擎 | 用途 | 播放 |
| --- | --- | --- |
| GPT-SoVITS | 默认，沿用本机配置。公开部署教程使用 v1 权重 | 整句 |
| CosyVoice 3 | 尝试不同语调，长句可提前开口 | 按音频分段连续播放 |
| Qwen3-TTS 0.6B Base | 参考音色克隆和样音比较，建议短句 | 整句 |

关闭自动朗读不影响手动试听。要恢复原来的使用方式，点击 GPT-SoVITS。资源策略仍支持常驻、空闲 3 分钟释放和空闲 1 分钟释放。

- 选择只影响桌宠。QQ 和原有接口调用继续使用 GPT-SoVITS。服务串行处理请求，一次只保留一套活动引擎。若 QQ 刚调用过，桌宠下次朗读可能需要重新加载。
- 新引擎在首段返回前加载或合成失败，会尝试一次 GPT-SoVITS。工作台会显示回退提示。主动停止、部分音频已经送出后中断的情况不会从头重播。新引擎使用默认语速，非默认语速的请求使用 GPT-SoVITS。
- CosyVoice 的分段播放从收到完整朗读文本后开始。聊天模型生成文字的时间另计。分段口型跟随音频波形，完整 WAV 继续使用拼音与波形。长文本、显存不足和系统负载可能影响连续性。新引擎单次合成的等待上限约 85 秒，特别长的文本建议分次朗读。
- 如果旧服务仍在运行，先结束自己启动的旧版语音服务，再点「启动服务」。未安装的引擎在服务启动后显示为不可用。可在「诊断与记录」检查 Python 和 GPT-SoVITS 路径。

## 本机测量

测试环境为 Windows、RTX 4060 Laptop 8 GB。测试使用本机 GPT-SoVITS v2ProPlus 专用权重，公开包的 v1 权重未参与测量。两个通用模型使用同一段 4.74 秒参考录音。各自首句用于预热，随后对 3 句相同台词取均值。GPT 和 Qwen 取自本机上一轮测试。显存为 PyTorch 在合成阶段的最大已分配值，不包括所有进程和驱动占用。

| 引擎 | 预热后平均整句合成 | 合成显存峰值 | 4 段自动转写匹配 |
| --- | ---: | ---: | ---: |
| GPT-SoVITS | 1.10 秒 | 1,470 MiB | 4/4 |
| CosyVoice 3，语言模型半精度 | 3.13 秒 | 3,089 MiB | 4/4 |
| Qwen3-TTS | 8.01 秒 | 2,426 MiB | 3/4 |

CosyVoice 3 在本机对照设置下的合成峰值为 4,967 MiB，将语言模型权重转为半精度后下降到 3,089 MiB。采样结果会变化，这些数据不能作为听感排名。

另一次预热后的本机回环测试使用 23 个字符的文本，连接真实的语音服务、桌宠请求模块和静音 Electron 播放器。共收到 4 段，首段在约 1.82 秒进入播放，最后一段约 5.85 秒到达。播放时间按播放器调度计，未测量扬声器出声延迟。这个例子不能代表模型冷启动或所有句子的速度。

## 安装位置与协议

个人模型放在运行目录下的 `voice-engines`，与 `voice_service.py` 同级。引擎选择写入 `voice-engine.json`。仓库忽略这两项。已有配置的本机用户不需要重复安装。

- `cosy/model` 放置 [Fun-CosyVoice3-0.5B-2512](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512) 推理文件，包含 CosyVoice-BlankEN、语音分词器、campplus、llm、flow、hift 及配置。源码在 `cosy/src`，使用 [CosyVoice](https://github.com/FunAudioLLM/CosyVoice/tree/06becc8476ae40d1cb9afe8143e7311e650a301c)，其指定的 [Matcha-TTS](https://github.com/shivammehta25/Matcha-TTS/tree/dd9105b34bf2be2230f4aa1e4769fb586a3c824e) 在 `cosy/matcha`。本机分词器使用 CPU，主体使用 CUDA。
- `qwen/model` 放置含 speech_tokenizer 的 [Qwen3-TTS-12Hz-0.6B-Base](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base)。本机用 qwen-tts 0.1.1 和 Transformers 4.57.3。它与 CosyVoice 的 Transformers 4.51.3 各自放在对应的 `env/Lib/site-packages` 下。两个独立子进程共用主环境的 Python 3.10 和 Torch 2.6.0+cu124 安装。
- 如需手动迁移，保持上述相对目录和相同 Python 版本。不要把两套 Transformers 安装到主环境。公开源码不附带本机引擎文件、参考声音或私人配置。
- `GET /health` 返回已安装、选中、已加载引擎及上次回退原因。原语音标识保持不变。带原本机授权的 `POST /control` 可用 `{"action":"engine","engine":"cosy"}` 切换，其他取值为 `gpt` 和 `qwen`。在 `POST /v1/audio/speech` 中提交 `channel="desktop"`、`response_format="wav"`、`stream=true` 才会在选择 CosyVoice 时返回逐行 JSON 音频。其他引擎兼容原有 WAV 响应。

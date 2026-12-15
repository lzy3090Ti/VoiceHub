# 课声通 VoiceHub

面向教室大屏 Windows 主机的 Electron 桌面应用。它把多路麦克风、手机扫码推流、本地离线字幕和 AI 课堂纪要放在同一个课堂工作台上。

## 能力

- 本机多路麦克风混音，输出到大屏音响扩音。
- 混音信号分为直通监听与转写旁路：直通路径不经过录音处理，降低扬声器延迟。
- 内置 HTTPS + WebSocket 内网服务，手机扫码后作为无线麦克风推流。
- 可选接入密码，避免无关设备误入。
- 大屏端实时显示中英文字幕，转写文本持续缓存。
- 可选择开启“录音与转写”：实时写入 WAV 文件，结束录制后自动保留。
- 手机端与大屏端均提供实时波形，说话时可直接确认麦克风信号。
- 主界面字幕、纪要与音源侧栏支持拖动分隔条调整大小。
- 外部大模型接口生成课堂纪要，可自定义地址、模型和提示词。
- AI 纪要固定包含“一分钟速览”和“结构化笔记”，生成后自动保存为 Markdown。
- 资料库页面集中查看全部 WAV 录音和 Markdown 笔记，支持完整 Markdown 渲染，并可导出 Word 或 PDF。
- 转写和纪要支持复制、TXT、Markdown 导出。
- 首次启动进入三步引导，设置默认麦克风、音响和手机接入。
- 低饱和 M3E 风格配色，GSAP 动效，复杂设置收在抽屉中。

## 保存位置

默认保存在系统“文稿/VoiceHub”目录：

- `文稿/VoiceHub/录音`：课堂 WAV 录音，录制结束后不会删除。
- `文稿/VoiceHub/笔记`：AI 课堂纪要 Markdown 文件。

可以在“设置 -> 存储”中查看或更改这两个目录。

## 下载

- macOS Apple Silicon：[VoiceHub-0.2.1-arm64.dmg](https://github.com/lzy3090Ti/VoiceHub/releases/download/v0.2.1/VoiceHub-0.2.1-arm64.dmg)
- Windows x64：[VoiceHub.Setup.0.2.1.exe](https://github.com/lzy3090Ti/VoiceHub/releases/download/v0.2.1/VoiceHub.Setup.0.2.1.exe)

## 技术栈

- Electron
- Vue 3 + TypeScript + Vite
- GSAP
- Express + `ws` + `selfsigned`
- `sherpa-onnx-node`
- Web Audio API
- Axios

## 本地运行

```bash
npm install
npm run dev
```

生产构建：

```bash
npm run build
npm start
```

## 手机接入

大屏端启动后会在内网生成二维码。手机需要连接同一个教室热点，扫码打开页面。

由于浏览器只在 HTTPS 页面允许麦克风，本项目使用本机自签名证书。首次打开时：

1. 点击浏览器的高级或继续访问。
2. 允许页面使用麦克风。
3. 点击“允许麦克风并开始推流”。

后续同一手机再次访问通常无需重复授权。

## 离线转写模型

程序已接入 `sherpa-onnx-node`。推荐模型为 SenseVoice int8 ONNX：

`csukuangfj/sherpa-onnx-sense-voice-funasr-nano-int8-2025-12-17`

在“设置 -> 识别”中可以一键下载推荐模型，也可以手动选择本机 `model.onnx`。未配置模型时，字幕处于待命状态，音频、扩音和手机接入仍可正常使用。

## 外部纪要接口

仅生成课堂纪要时会访问外部接口。请在“设置 -> 纪要”中填写：

- OpenAI 兼容接口地址，例如 `https://api.example.com/v1`
- API Key
- 模型名称，例如 `gpt-4o-mini` 或 `qwen-plus`

## 打包

macOS：

```bash
npm run dist:dmg
```

Windows：

```bash
npm run dist:win
```

跨平台打包依赖当前机器和 electron-builder 环境。Windows 安装包建议在 Windows 主机或 CI 中生成，以保证原生依赖和签名链路一致。

## 许可证

本项目采用 `VoiceHub Source-Available Non-Commercial License 1.0`，见 [LICENSE](./LICENSE)。

该许可证允许个人、教育、研究和公共利益使用，但禁止任何商业用途，也禁止企业、政府、机构或组织以任何形式使用。因此它不是 OSI 意义上的 Open Source 许可证，而是 source-available 许可证。

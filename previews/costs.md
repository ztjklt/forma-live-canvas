# 中文演讲的实时转写与导图成本

2026 年 12 月 12 日 · 预算按 1 美元折 7 元人民币。计费按供应商公开标准价做估算，实际扣款以账户账单为准。所有测试使用项目自带的虚构访谈。

## 一场 60 分钟的演讲

建议先用本机 Whisper 做实时转写和长段复听，DeepSeek Flash 提炼要点。按下表用量假设，约 0.23–0.47 元。需要云端流式识别时，可以改用阿里云百炼 Fun-ASR-Realtime，合计约 1.42–1.66 元。两种组合都只在用户手动点击时生图。

| 语音服务 | 60 分钟预算 | 计算方式与边界 |
|---|---:|---|
| 本机 Whisper | 0 元 API 费用 | 不计 Mac 硬件、电费。本机已用合成录音验证。 |
| [腾讯混元 ASR](https://cloud.tencent.com/document/product/1093/135476) | 1.00 元 | [国内站大模型 2.0 后付费](https://cloud.tencent.com/document/product/1093/35686)。混元单次限 5 分钟，连续使用要处理断点衔接，跨境版另计。未接入。 |
| [阿里 Fun-ASR-Realtime](https://help.aliyun.com/zh/model-studio/fun-asr-realtime) | 1.19 元 | 北京地域每秒 0.00033 元 × 3600 秒。支持[持续转写](https://help.aliyun.com/zh/model-studio/real-time-speech-recognition-user-guide)。已实现连接和模拟测试，尚无该服务密钥实测。 |
| [Gemini Transcribe Live 1](https://ai.google.dev/gemini-api/docs/pricing#gemini-transcribe-live-1) | 约 2.68 元 | 按每秒 25 音频 token，每分钟输出 175 文字 token，每百万输入 2.5 美元、输出 15 美元。中文实际输出量会变。网页中的 Gemini 分段识别另用 Flash-Lite，计费不同。 |
| [OpenAI GPT Live Transcribe](https://developers.openai.com/api/docs/pricing/) | 约 7.14 元 | 每分钟约 0.017 美元 × 60。按整小时送入，静音过滤、实际音频长度等会影响账单。已接入，未发送收费测试音频。 |

[DeepSeek ASR](https://api-docs.deepseek.com/zh-cn/guides/asr/) 仅支持整段音频请求。[音频官方计价](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) 为每小时 0.78 元，页面显示限时 0.39 元。它适合另作离线复核的候选。网页目前在本机做长段复听。

## 导图与纪要

每 15 秒提炼一次，一小时共 240 次。每次按输入 500、输出 100 token，另加一次整场纪要的 14,000 输入与 900 输出。合计 134,000 输入、24,900 输出。假设不命中缓存，未计额外重试、图片、税费和套餐。实际调用由讲者停顿和每段长度决定，网页里可调节试算。

| 模型 | 每百万输入 / 输出 | 导图与纪要估算 |
|---|---:|---:|
| 本机千问 3 | 本机推理 | 0 元 API 费用 |
| [DeepSeek Flash](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) | 空闲 1 / 4 元，高峰 2 / 8 元 | 0.234–0.467 元 |
| [GPT-4o mini](https://developers.openai.com/api/docs/models/gpt-4o-mini) | 0.15 / 0.60 美元 | 0.245 元 |
| [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite) | 0.30 / 2.50 美元 | 0.717 元 |

[GPT Image 2.5 Flare](https://developers.openai.com/api/docs/models/gpt-image-2.5-flare) 标准处理每百万输入 token 8 美元、每百万输出 30 美元。网页的 GPT 生图按钮按次申请一张低质量档的 1536 × 1024 图。本次未生图，费用为零。具体单张价格需要该次响应的用量，未把它算作固定费用。

## 同题文案对比

用同一份 [92 秒访谈原稿](../src/interview.json) 的 14 句对白，要求输出一句有判断的主标题、四条短句和一句原话。短句依次保留灵感实例、前后用时、素材授权、审美趋同。以下为一次实际生成，价格由接口返回用量乘标准单价，时间含网络往返。它不能代表平均延迟和整体质量。

| 指标 | DeepSeek Flash | GPT-4o mini |
|---|---|---|
| 主标题 | AI给可能，人定取舍 | 人工智能时代的人类创造力 |
| 灵感实例 | 一句话生成夕阳群山小舟图 | 灵感来源于人工智能助手 |
| 前后用时 | 首轮草图从两小时降到三十分钟 | 创作时间大幅缩短 |
| 授权边界 | 用他人作品先问清授权 | 素材使用需授权清晰 |
| 趋同风险 | 相似答案导致审美趋同 | 审美风险：趋同现象严重 |
| 输入 / 输出 token | 472 / 92 | 612 / 78 |
| 缓存命中 | 0 | 0 |
| 单次耗时 | 0.89 秒 | 3.42 秒 |
| 本次估算 | 周末空闲价 0.00084 元 | 约 0.00097 元 |

两者都逐字复述了同一句原话。DeepSeek 保留了画面和用时，适合这一页投影。两者都应收敛风险的表述，原文表达的是担忧。推荐编辑为「相似的起点，可能让审美趋同」。

Gemini 3.5 Flash-Lite 和 2.5 Flash-Lite 均返回 HTTP 402，供应商说明项目预付额度已耗尽。没有生成有效文案，未参与质量排名。

## 本机听写实测

在开发用 Mac 上用上述合成访谈前 34 秒按原速发送 PCM，启用本机 Whisper 分人和长段复听。以本机识别服务就绪为起点，首条临时文字约 2.13 秒，首句定稿约 5.24 秒。共 22 次临时更新、8 段定稿、2 段复听。首条临时文字曾将「人工智能」识别为「人工最能」，句子定稿后纠正。长段复听也有误识，保留两份文字以便比较。测试不含麦克风授权和模型启动时间，未对真实会场或其他付费语音服务作同条件对测。

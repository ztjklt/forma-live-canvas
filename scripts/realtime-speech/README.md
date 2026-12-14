# 织语长演讲实录

这个实验脚本将本地录音按原速交给现场听写和整理管线，使用独立的投影窗口记录变化。它不会更新已安装的桌面应用。

在项目根目录安装项目依赖和此目录的录制依赖。运行环境需要本机的织语听写模型、FFmpeg、ffprobe、Chrome 和已配置的 DeepSeek 凭据。非默认 Chrome 路径可用 `CHROME_PATH` 指定。

```sh
npm ci --prefix scripts/realtime-speech
node scripts/realtime-speech/record.mjs --audio "/path/talk.m4a" --out "/path/recordings" --images 3 --perform
```

- 音频在本地识别。脚本按时间送入音频，每次把当前定稿、有限的上文及上一版图交给 DeepSeek。不会预先传入全文、文件名或讲题。只处理有权使用并向模型发送的内容。
- 配图先检索项目素材以及可选的 `--library 文件.json`。素材文件是对象数组，包含字符串数组 `tags`、`caption` 和 PNG、JPEG 或 WebP 的内嵌 data URL `src`。模型提出具体配图且没有匹配项时，可以调用已配置的 GPT 生图。用 `--images 0` 关闭生成，默认上限为 3 次，最多 5 次。
- 运行时会产生相应的 API 费用。各次录制的 `own.json` 已计入本机总表，核算时只计一次。
- 每次创建单独的 session 目录，含原速录像、同源 16∶9 投影、最终画布、`records.ndjson` 事件、`frames/clock.tsv` 帧时间、语音副本和生成的图片。目录含原始发言与中间结果，分享前检查内容。
- 录像按实际采集时刻编码。最后一句的处理时间保留在原音结束后，静止时复用上一帧。要复核延迟，可比较同一编号的 final.end、request.at、decision.at 和后续 paint.at。底部的临时听写可能在定稿时变化。

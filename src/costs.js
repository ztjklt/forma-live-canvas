// CNY, pay-as-you-go, 2026-12-12. See previews/costs.md for provider references.
export const budgetFX = 7
export const speechRates = [
  ['本机 Whisper', 0, '不含硬件与电费'],
  ['腾讯混元 ASR', 1, '国内站 · 单次最多 5 分钟 · 未接入'],
  ['阿里 Fun-ASR', 0.00033 * 3600, '北京地域 · 支持长时间连续转写'],
  ['Gemini Transcribe Live 1', 0.3825 * budgetFX, '按官方示例用量 · 未接入专用实时版'],
  ['OpenAI 实时', 0.017 * 60 * budgetFX, '按整小时音频计算'],
]
export const writerRates = [
  ['本机千问', 0, 0],
  ['DeepSeek Flash · 空闲', 1, 4],
  ['DeepSeek Flash · 高峰', 2, 8],
  ['GPT-4o mini', 0.15 * budgetFX, 0.6 * budgetFX],
  ['Gemini 3.5 Flash-Lite', 0.3 * budgetFX, 2.5 * budgetFX],
]
export function costs(minutes, interval = 15) {
  const calls = Math.ceil((minutes * 60) / interval)
  const tokensIn = calls * 500 + Math.round((minutes * 14000) / 60)
  const tokensOut = calls * 100 + 900
  return {
    calls,
    speech: speechRates.map(([, rate]) => (minutes * rate) / 60),
    writer: writerRates.map(([, a, b]) => (a * tokensIn + b * tokensOut) / 1000000),
  }
}

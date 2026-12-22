import { readFileSync, writeFileSync, mkdirSync, renameSync, statSync, rmdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'

export const usageFile = join(
  homedir(),
  process.platform === 'darwin' ? 'Library/Application Support' : '.local/share',
  'Forma Canvas',
  'usage-v1.json',
)
const blank = () => ({
  calls: 0,
  failed: 0,
  missing: 0,
  tokens: 0,
  images: 0,
  seconds: 0,
  cost: 0,
  unpriced: 0,
})
const count = (n) => (Number.isFinite(n) && n >= 0 ? n : 0)
const known = (n) => Number.isFinite(n) && n >= 0
// Standard USD per million text tokens [input, cache read, output].
const responsesRates = new Map([
  ['gpt-6-luna', [0.1, 0.01, 0.5]],
  ['gpt-6-sol', [2, 0.2, 10]],
  ['gpt-6.2-sol', [2, 0.1, 10]],
  ['gpt-6.3-astra', [8, 0.4, 40]],
])
const gemini4Rates = new Map([
  ['gemini-4-hydrogen', [1.5, 0.075, 7.5]],
  ['gemini-4-neon', [3, 0.15, 15]],
  ['gemini-4-carbon', [4, 0.2, 20]],
])
// Public pay-as-you-go estimates, 2026-12-15. DeepSeek is in CNY, all others in USD.
// Mainland public holidays on weekdays may be cheaper. Never infer credit balances from these numbers.
function quote(model, provider, input, output, cached, usage, seconds, at) {
  if (provider === 'deepseek' && model === 'deepseek-search') return 0.005
  if (provider === 'deepseek' && ['deepseek-flash', 'deepseek-v4-pro'].includes(model)) {
    const beijing = new Date(at + 8 * 3600000)
    const h = beijing.getUTCHours(),
      d = beijing.getUTCDay()
    const peak = d >= 1 && d <= 5 && ((h >= 9 && h < 12) || (h >= 14 && h < 18))
    const [a, b, c] = model === 'deepseek-flash' ? [1, 0.02, 4] : [4.5, 0.15, 13.5]
    return (((input - cached) * a + cached * b + output * c) * (peak ? 2 : 1)) / 1e6
  }
  if (provider === 'openai') {
    if (responsesRates.has(model)) {
      // Responses API Standard text, short context. Reads and writes are disjoint.
      if (input > 272000) return null
      const [base, read, generated] = responsesRates.get(model)
      const details = usage.input_tokens_details
      const writes = count(details?.cache_write_tokens)
      const extended = count(details?.cache_write_tokens_details?.ttl_12h_tokens)
      if (extended > writes || writes + cached > input) return null
      const billable = input - cached + writes * 0.25 + extended * 1.25
      return (billable * base + cached * read + output * generated) / 1e6
    }
    if (model === 'gpt-live-transcribe' && seconds > 0) return (seconds * 0.017) / 60
    if (model === 'gpt-4o-mini') return ((input - cached) * 0.15 + cached * 0.075 + output * 0.6) / 1e6
    if (model === 'gpt-image-2.5-flare' && !cached) {
      const image = count(usage.input_tokens_details?.image_tokens)
      return ((input - image) * 5 + image * 8 + output * 30) / 1e6
    }
  }
  if (provider === 'gemini') {
    if (model === 'gemini-3.8-flash') {
      // Introductory Standard price through December 2026.
      const multiplier = at < Date.UTC(2027, 0, 1) ? 1 : 2
      return (((input - cached) * 0.75 + cached * 0.075 + output * 3.75) * multiplier) / 1e6
    }
    if (gemini4Rates.has(model)) {
      // Explicit cache-write billing starts on 2027-01-12. Avoid stale estimates.
      if (at >= Date.UTC(2027, 0, 12)) return null
      const [base, read, generated] = gemini4Rates.get(model)
      return ((input - cached) * base + cached * read + output * generated) / 1e6
    }
    if (model === 'gemini-3.5-flash-lite')
      return ((input - cached) * 0.3 + cached * 0.03 + output * 2.5) / 1e6
    if (model === 'gemini-3.1-flash-image' && !cached) {
      const images = usage.candidatesTokensDetails?.find?.((v) => v.modality === 'IMAGE')?.tokenCount
      if (known(images) && images <= output) return (input * 0.5 + images * 60 + (output - images) * 3) / 1e6
    }
  }
  return null
}

// Only counters reach disk. Never pass prompts, images, speech, credentials or raw responses here.
export function makeMeter(path = usageFile) {
  let durable = true
  let state = {
    started: new Date().toISOString(),
    providers: { deepseek: blank(), openai: blank(), gemini: blank() },
  }
  function refresh() {
    if (!path || !durable) return
    try {
      const saved = JSON.parse(readFileSync(path, 'utf8'))
      if (
        !saved.started ||
        !Object.keys(state.providers).every((k) =>
          Object.keys(blank()).every((f) => known(saved.providers?.[k]?.[f])),
        )
      )
        throw Error('invalid')
      state = saved
    } catch (e) {
      if (e.code !== 'ENOENT') durable = false
    }
  }
  function save() {
    if (!path || !durable) return
    try {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
      const tmp = path + '.' + process.pid + '.tmp'
      writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 })
      renameSync(tmp, path)
    } catch {
      durable = false
    }
  }
  // Both the Mac app and Vite may finish requests. Only serialize the short
  // local read/modify/rename step, never a provider call.
  function update(entry) {
    if (!path || !durable) return entry && countEntry(entry)
    const lock = path + '.lock'
    let held = false
    try {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
      for (let i = 0; i < 60; i++) {
        try {
          mkdirSync(lock, { mode: 0o700 })
          held = true
          break
        } catch (e) {
          if (e.code !== 'EEXIST') throw e
          try {
            if (Date.now() - statSync(lock).mtimeMs > 30000) rmdirSync(lock)
          } catch {}
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3)
        }
      }
      if (!held) durable = false
      refresh()
      if (entry) countEntry(entry)
      save()
    } catch {
      durable = false
      if (!held && entry) countEntry(entry)
    } finally {
      if (held)
        try {
          rmdirSync(lock)
        } catch {
          durable = false
        }
    }
  }
  update()
  function countEntry({ provider, model, usage, failed = false, images, seconds, at = Date.now() }) {
    if (!Object.hasOwn(state.providers, provider)) return
    const row = state.providers[provider]
    row.calls++
    if (failed) row.failed++
    row.images += count(images)
    const duration = count(usage?.seconds) || count(seconds)
    row.seconds += duration
    const input = usage?.promptTokenCount ?? usage?.input_tokens ?? usage?.prompt_tokens
    const all = usage?.totalTokenCount ?? usage?.total_tokens
    const output =
      usage?.output_tokens ??
      usage?.completion_tokens ??
      (known(all) && known(input)
        ? all - input
        : known(usage?.candidatesTokenCount)
          ? usage.candidatesTokenCount + count(usage.thoughtsTokenCount)
          : undefined)
    const both = known(input) && known(output)
    if (known(all)) row.tokens += all
    else if (both) row.tokens += input + output
    else if (!failed && !duration) row.missing++
    const cached = Math.min(
      count(input),
      count(
        usage?.cachedContentTokenCount ??
          usage?.input_tokens_details?.cached_tokens ??
          usage?.prompt_cache_hit_tokens,
      ),
    )
    const price =
      both || (provider === 'openai' && duration > 0)
        ? quote(model, provider, input, output, cached, usage, duration, at)
        : null
    if (known(price)) row.cost += price
    else if (!failed || usage) row.unpriced++
    state.updated = new Date(at).toISOString()
  }
  return {
    add: update,
    report() {
      refresh()
      return structuredClone({ ...state, durable })
    },
  }
}

// Public price snapshot for the "one line about cost" in model settings.
// Numbers mirror quote() above; quote() stays the single source of billing logic.
export function pricingTable() {
  return {
    asOf: '2026-12-15',
    currencyNote: 'DeepSeek 以人民币计价，OpenAI 与 Gemini 以美元计价；本机模型无调用费。',
    caveat: '公开按量付费估算，只用于预估，不代表账户余额或最终账单；高峰与节假日以服务商页面为准。',
    peakNote: 'DeepSeek 工作日 9–12 点、14–18 点（北京时间）按 2 倍计价。',
    models: [
      { id: 'whisper', label: '本机 Whisper', price: '¥0.00', unit: '本机运行，无调用费' },
      { id: 'deepseek-flash', label: 'DeepSeek Flash', input: 1, cached: 0.02, output: 4, unit: '元 / 百万 tokens', peak: true },
      { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', input: 4.5, cached: 0.15, output: 13.5, unit: '元 / 百万 tokens', peak: true },
      { id: 'deepseek-search', label: 'DeepSeek 联网检索', price: 0.005, unit: '元 / 次' },
      { id: 'gpt-live-transcribe', label: 'OpenAI 实时转写', price: 0.017, unit: '美元 / 分钟' },
      { id: 'gpt-4o-mini', label: 'GPT-4o mini', input: 0.15, cached: 0.075, output: 0.6, unit: '美元 / 百万 tokens' },
      { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', input: 2, cached: 0.1, output: 10, unit: '美元 / 百万 tokens' },
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', input: 0.75, cached: 0.075, output: 3.75, unit: '美元 / 百万 tokens', note: '2027 年起按 2 倍计价' },
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite', input: 0.3, cached: 0.03, output: 2.5, unit: '美元 / 百万 tokens' },
      { id: 'fun-asr', label: '阿里百炼 Fun-ASR', price: '按量', unit: '元 / 音频分钟，见服务商页面' },
    ],
  }
}

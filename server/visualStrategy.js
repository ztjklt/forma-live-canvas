// Only named roles select a model. Never use a model supplied in speech or client data.
import { jsonResponse, liveDeepOutline, fromTranscript } from './providers.js'
import { reviewArchitecture } from './architecture.js'
import { reviewRelations } from './relationReview.js'

function route(env, transport) {
  return (provider, model, effort, options = {}) =>
    (_env, _original, args) => {
      // Resolve credentials on each request. The Mac unlocks them lazily.
      const request = {
        ...env,
        ...options,
        ...(provider === 'openai'
          ? { OPENAI_TEXT_MODEL: model }
          : provider === 'gemini'
            ? { GEMINI_TEXT_MODEL: model }
            : {}),
      }
      return transport(request, provider, { ...args, model, effort })
    }
}

// Historical comparison jobs intentionally use the same model for drafting and grouping.
const writers = new Set(['gpt-6-luna', 'gpt-6-sol', 'gpt-6.2-sol'])
export function visualStrategy(env, writer, transport = jsonResponse) {
  if (!writers.has(writer)) throw Error('未知试跑模型')
  const choose = route(env, transport)
  const draft = choose('openai', writer, writer === 'gpt-6.2-sol' ? 'low' : 'none')
  const repair = choose('deepseek', 'deepseek-flash')
  const arbitrate = choose('openai', 'gpt-6.3-astra', 'low')
  const relation = choose('gemini', 'gemini-3.8-flash', 'low')
  return {
    draft: (input) => liveDeepOutline(env, input, draft),
    group: (input) => reviewArchitecture(env, input, draft),
    relations: (input) => reviewRelations(env, input, undefined, relation),
    repair: (input) => liveDeepOutline(env, input, repair),
    arbitrate: (input) => liveDeepOutline(env, input, arbitrate),
  }
}

// A second opinion must pass the same source, scope and version checks.
// No replacement of published points or global relaxation of the gates.
export function needsArbitration(result) {
  const audit = result?.audit
  return (
    audit?.accepted?.length === 0 &&
    audit.rejected?.length >= 2 &&
    audit.rejected.some((r) => r === '立场或限定待核' || r === '标题立场待核' || r === '因果待核')
  )
}

const luna = 'gpt-6-luna'
const sol = 'gpt-6.2-sol'
const astra = 'gpt-6.3-astra'
const flash = 'deepseek-flash'
const gemini = 'gemini-3.8-flash'
const disputed = new Set(['数值不符', '人名待核', '立场或限定待核', '标题立场待核', '因果待核'])

export function needsFactReview(input, result) {
  if (input.engineVersion !== 2 || input.liveReview !== true || !result?.audit || input.repair) return false
  const { accepted, rejected, coverage } = result.audit
  if (rejected.some((reason) => disputed.has(reason))) return true
  if (!accepted.length && !coverage.some((c) => c.status === 'missing')) return false
  return /更正|纠正|说错|收回|实际应为|暂不|尚未证实|没有证据|仅当|除非|前提是|不意味着|不能推出|公式|等于|[=＝≈≤≥]|\d\s*[%％\p{L}]/u.test(
    input.text,
  )
}

// Sol and Astra read the original evidence independently. A second pass can only
// replace a still-unpublished draft if it preserves support for every accepted span.
function coversFirst(first, next) {
  const spans = next?.audit?.accepted
  return (
    !!spans?.length &&
    next.audit.rejected.length <= first.audit.rejected.length &&
    first.audit.accepted.every((a) =>
      spans.some((b) => b.ref === a.ref && b.start < a.end && b.end > a.start),
    )
  )
}

export function createGroup2(env, transport = jsonResponse) {
  const choose = route(env, transport)
  const primary = choose('openai', luna, 'none')
  const structure = choose('openai', sol, 'low')
  const verify = choose('openai', sol, 'low', { textTimeoutMs: 10000 })
  const judge = choose('openai', astra, 'low', { textTimeoutMs: 12000 })
  const relation = choose('gemini', gemini, 'low')
  const repair = choose('deepseek', flash)
  // Counts only, never store source material. Bound both memory and expensive escalations.
  const arbitrations = new Map()
  function reserve(id) {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_:-]{1,100}$/.test(id)) return false
    if ((arbitrations.get(id) || 0) >= 2) return false
    if (!arbitrations.has(id) && arbitrations.size >= 1000)
      arbitrations.delete(arbitrations.keys().next().value)
    arbitrations.set(id, (arbitrations.get(id) || 0) + 1)
    return true
  }
  async function outline(input) {
    if (input.repair) return { ...(await liveDeepOutline(env, input, repair)), writerModel: flash }
    const first = await liveDeepOutline(env, input, primary)
    const result = { ...first, writerModel: luna }
    if (result.warning?.startsWith('DeepSeek')) result.warning = 'Luna 暂未返回有效结果，已保留原文'
    if (!needsFactReview(input, first)) return result
    try {
      const second = await liveDeepOutline(env, input, verify)
      if (coversFirst(first, second)) return { ...second, writerModel: sol }
      if (needsArbitration(first) && needsArbitration(second) && reserve(input.sessionId)) {
        const third = await liveDeepOutline(env, input, judge)
        if (coversFirst(first, third)) return { ...third, writerModel: astra }
      }
      if (!second.audit) result.warning = '关键事实复核未完成，已保留首轮结果'
    } catch {
      result.warning = '关键事实复核未完成，已保留首轮结果'
    }
    return result
  }
  return {
    outline,
    architecture: (input) => reviewArchitecture(env, input, structure),
    relations: (input) => reviewRelations(env, input, undefined, relation),
    transcript: (input) =>
      fromTranscript(env, input, (context, provider, args) =>
        structure(context, provider, { ...args, max: 4000 }),
      ),
  }
}

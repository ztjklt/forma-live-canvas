import { jsonResponse, localWriter } from './providers.js'

// Homophones that acoustic models cannot separate without context. Each group
// lists variants of the same sound; the model only chooses among them, never
// rewrites the sentence.
export const homophoneGroups = Object.freeze([
  Object.freeze(['废止', '废纸']),
  Object.freeze(['权利', '权力']),
  Object.freeze(['定金', '订金']),
  Object.freeze(['标的', '标地']),
  Object.freeze(['要约', '邀约']),
  Object.freeze(['账目', '帐目']),
  Object.freeze(['启示', '启事']),
  Object.freeze(['界限', '界线']),
  Object.freeze(['对价', '对家']),
  Object.freeze(['增值', '增殖']),
])

const protectedTokens = (s) =>
  String(s).match(
    /[+-]?\d+(?:[.,:]\d+)*%?|[零一二三四五六七八九十百千万亿两点]+|不|没|无|非|别|否|未|禁止|拒绝|取消/g,
  )?.join('|') || ''

export function findAmbiguity(text, groups = homophoneGroups) {
  const s = String(text || '')
  if (!s || s.length > 220) return null
  let best = null
  for (const candidates of groups) {
    for (const heard of candidates) {
      const start = s.indexOf(heard)
      if (start < 0) continue
      if (!best || start < best.start)
        best = { start, end: start + heard.length, heard, candidates: [...candidates] }
    }
  }
  return best
}

// Guardrails: same-length swap inside the matched span only, with every
// quantity, negation and qualifier untouched.
export function validateChoice(text, span, choice) {
  if (!span || typeof choice !== 'string' || choice === span.heard) return null
  if (!span.candidates.includes(choice) || choice.length !== span.heard.length) return null
  const before = String(text || '')
  const after = before.slice(0, span.start) + choice + before.slice(span.end)
  if (protectedTokens(before) !== protectedTokens(after)) return null
  for (let i = 0; i < before.length; i++) {
    if (i < span.start || i >= span.end) {
      if (before[i] !== after[i]) return null
    }
  }
  return { text: after, heard: span.heard, choice }
}

const systemPrompt =
  '你是中文转写校对器。只判断句中指定位置的两个同音词哪一个是原话想表达的词，绝不改写其他任何字、数字、标点或否定词。' +
  '返回 JSON：{"choice":"选中的词","reason":"不超过30字的理由"}。若上下文不足或两词都可能，"choice" 必须为空字符串。'

const format = {
  type: 'object',
  properties: { choice: { type: 'string' }, reason: { type: 'string' } },
  required: ['choice', 'reason'],
  additionalProperties: false,
}

async function askModel(env, text, span, contextText, callModel) {
  const data = {
    sentence: text,
    position: span.start,
    heard: span.heard,
    candidates: span.candidates,
    context: contextText.slice(0, 300),
  }
  if (env.DEEPSEEK_API_KEY) {
    return {
      provider: 'deepseek',
      out: await callModel(env, 'deepseek', {
        prompt: systemPrompt,
        data,
        format,
        model: 'deepseek-flash',
        max: 120,
      }),
    }
  }
  if (env.GEMINI_API_KEY) {
    return {
      provider: 'gemini',
      out: await callModel(env, 'gemini', { prompt: systemPrompt, data, format, max: 120 }),
    }
  }
  if (env.OPENAI_API_KEY) {
    return {
      provider: 'openai',
      out: await callModel(env, 'openai', { prompt: systemPrompt, data, format, max: 120 }),
    }
  }
  const model = await localWriter()
  if (!model) return null
  const res = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(6000),
    body: JSON.stringify({
      model,
      stream: false,
      format: 'json',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: JSON.stringify(data) },
      ],
    }),
  })
  const body = await res.json()
  return { provider: 'qwen', out: JSON.parse(body?.message?.content || '{}') }
}

// Returns { text, audit } on an evidence-preserving swap, or null to keep the
// original ASR output. Never throws into the speech pipeline.
export async function disambiguate(env, text, context = {}, callModel = jsonResponse) {
  const span = findAmbiguity(text)
  if (!span) return null
  const contextText = [context?.prompt, ...(context?.recent || []).map((r) => r?.text)]
    .filter(Boolean)
    .join('；')
  let timer
  try {
    // Bounded so a slow model call never holds up a live transcript final.
    const answer = await Promise.race([
      askModel(env, text, span, contextText, callModel),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('disambiguation timeout')), 4000)
      }),
    ])
    const choice = typeof answer?.out?.choice === 'string' ? answer.out.choice.trim() : ''
    const checked = validateChoice(text, span, choice)
    if (!checked) return null
    return {
      text: checked.text,
      audit: {
        kind: 'homophone',
        heard: checked.heard,
        choice: checked.choice,
        reason: String(answer.out.reason || '').slice(0, 80),
        provider: answer.provider,
      },
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

// Interpret control phrases before any summarizer can drop them. Offsets are
// UTF-16 indices in the *original* final, never in a normalized string.
import { sharedTerm } from '../speechRelations.js'

const resume = /回到|回过头看|回过头来谈|接着说|继续说|再谈谈|再说说/gu
const boundary = /[，,。；;：:！!？?\n]/u
const lead =
  /(?:^|[，,。；;：:！!？?\n])\s*(?:以下是|举(?:个|一个|两个)?例子|比如(?:说)?|例如|以.+?为例|来看(?:一个|个)案例|请听)/u
const conclusion =
  /(?:^|[，,。；;：:！!？?\n])\s*(所以|可见|这(?:就)?说明|由此可见|这意味着|因此|总之|这就是为什么)/u
const doubtful =
  /[?？]|不一定|不能说明|不是|没有关系|无关|并非|撤回|说错|不对|更正|假如|如果|也许|可能|未必|据说|是否|还没有/u
const vague =
  /^(?:(?:这|那|某|上|前|第.)(?:个|项|些|一|两个|段|件|边|次)?(?:问题|话题|点|项目|事|主题|部分|案例|方案|议题|地方)?|刚才|前面|原来|之前|正题|主题|问题|现场|这里|那里)$/u
const normalize = (text) => text.normalize('NFKC').trim().toLowerCase()

// Keep quoted examples, attributed speech, plans, hypothetical commands and
// negations from acting as control instructions.
function quoted(text, index) {
  const open = []
  const quotes = { '“': '”', '‘': '’', '「': '」', '『': '』', '"': '"' }
  for (const c of text.slice(0, index)) {
    if (open.at(-1) === c) open.pop()
    else if (quotes[c]) open.push(quotes[c])
  }
  return open.length > 0
}

function turn(text) {
  let ignored
  for (const match of text.matchAll(resume)) {
    const start = match.index
    const prefix = text.slice(0, start).split(boundary).at(-1).trim()
    const tail = text.slice(start + match[0].length)
    const end = start + match[0].length + tail.split(boundary)[0].length
    const subject = text
      .slice(start + match[0].length, end)
      .trim()
      .replace(/^(?:刚才的|之前的|前面的|原来的)/u, '')
      .replace(/[「」“”『』"]/gu, '')
      .trim()
    const before = text
      .slice(0, start)
      .split(/[。；;！!？?\n]/u)
      .at(-1)
    if (
      quoted(text, start) ||
      !/^(?:好的?|那么|现在|接下来|我们|大家|让我们|再|先|还是|重新|请|好吧|然后|下面|一起来|\s)*$/u.test(
        prefix,
      ) ||
      /(?:说过?|提到|写道|要求|建议|假如|如果|假设)[，,：:]\s*(?:我们|现在|再)*$/u.test(before) ||
      /[？?]/u.test(text[end] || '') ||
      /(?:吗|吧|呢|的话)$/u.test(subject)
    ) {
      ignored = { start, end, ignored: true }
      continue
    }
    return { start, end, subject }
  }
  return ignored
}

// A weak mention in the new model answer cannot confer identity. Only earlier
// finals or an unambiguous, pre-existing heading can resolve the return.
function resolve(subject, row, history) {
  const key = normalize(subject)
  if (key.length < 2 || key.length > 24 || vague.test(key)) return null
  const matches = row.topics.filter((t) => normalize(t.label) === key)
  if (matches.length > 1) return null
  if (matches.length) return { id: matches[0].id, label: matches[0].label }
  const priors = history.filter(
    (old) => old.text && normalize(old.text).includes(key) && !doubtful.test(old.text) && !turn(old.text),
  )
  const prior = priors.at(-1)
  if (!prior) return null
  return { id: 'mention:' + prior.sourceId, label: subject, evidence: priors.map((r) => r.sourceId) }
}

const range = (row, start = 0, end = row.text.length) => ({
  sourceId: row.sourceId,
  revision: row.revision,
  start,
  end,
})
const plain = (action, reason, ref) => ({ decision: { action, reason, ref }, episode: null })

// In shadow mode a proposed explanation only joins the private comparison.
// It is never a public causal edge, and a missing conclusion never erases text.
export function interpret(row, history, episode) {
  const { text } = row
  if (!text) return plain('skip', 'excluded', range(row))
  // An unresolved reference may be clarified by the next sentence only.
  if (episode?.unresolved) {
    const clarification = /^(?:我说的是|我指的是|具体是|刚才指的是)([^，,。；;：:！!？?\n]+)/u.exec(text)
    const target = clarification && !doubtful.test(text) && resolve(clarification[1], row, history)
    if (target) {
      const ref = range(row, 0, clarification[0].length)
      return {
        episode: {
          target,
          ref,
          cue: text.slice(ref.end),
          age: 0,
          examples: [],
          introduced: false,
          speaker: row.speaker,
        },
        decision: { action: 'resume', reason: 'clarified_return', origin: episode.ref, target, ref },
      }
    }
    episode = null
  }
  const signal = turn(text)
  if (signal) {
    const { start, end, subject } = signal
    const ref = range(row, start, end)
    if (signal.ignored) return plain('ignore', 'non_assertion', ref)
    const target = resolve(subject, row, history)
    if (!target)
      return {
        episode: { unresolved: true, ref },
        decision: { action: 'review', reason: 'ambiguous_target', ref },
      }
    const next = {
      target,
      ref,
      cue: text.slice(end),
      age: 0,
      examples: [],
      introduced: lead.test(text.slice(end)),
      speaker: row.speaker,
    }
    return { episode: next, decision: { action: 'resume', reason: 'explicit_return', target, ref } }
  }
  if (!episode) return plain('pass', 'no_control', range(row))
  const { target, ref: origin, examples } = episode
  const info = { target, origin, ref: range(row) }
  const summary = text.match(conclusion)
  if (summary && examples.length) {
    const start = summary.index + summary[0].length
    const rest = text.slice(start).split(/[。！？?!\n]/u)[0]
    // "So ..." must also refer back to substantive terms in the return.
    const term = sharedTerm(episode.cue, rest, 3) || (rest.includes(target.label) ? target.label : null)
    if (
      !term ||
      doubtful.test(text.slice(start)) ||
      quoted(text, start) ||
      (episode.speaker && row.speaker && episode.speaker !== row.speaker)
    ) {
      return plain('review', 'unproven_conclusion', range(row))
    }
    return {
      episode: null,
      decision: {
        ...info,
        ref: range(row, start, start + rest.length),
        action: 'explain',
        reason: 'summary_matches_return',
        examples,
        term,
      },
    }
  }
  if (episode.age >= 3 || /(?:接下来|下面|换个话题|下一(?:个|项)|更正|纠正|撤回|说错|我收回)/u.test(text))
    return plain('review', 'context_expired', range(row))
  const intro = lead.exec(text)
  const next = { ...episode, age: episode.age + 1 }
  if (intro && !quoted(text, intro.index) && !doubtful.test(text)) {
    return {
      episode: { ...next, introduced: true, examples: [] },
      decision: { ...info, action: 'introduce', reason: 'case_intro' },
    }
  }
  if (!episode.introduced)
    return { episode: next, decision: { ...info, action: 'context', reason: 'await_case' } }
  if (doubtful.test(text)) return plain('review', 'unproven_example', range(row))
  const ref = range(row)
  return {
    episode: { ...next, examples: [...examples, ref] },
    decision: { ...info, action: 'hold', reason: 'await_conclusion' },
  }
}

import { projectionPolicy } from '../stageRelations.js'
import { hiddenSpeech } from '../speechRelations.js'
import { publicTerms } from './publicTerms.js'

// This early path can only point to an existing public concept. No ASR word,
// minute, model or media request can be created by it.
export function prepareFocus(graph, stage, phrase) {
  if (['reported', 'restricted', 'sensitive', 'qualified'].includes(phrase?.scope)) return null
  const text = phrase?.text
  if (!graph || !stage || !text || text.length > 60 || stage.needsReview || stage.summaryReview) return null
  const policy = projectionPolicy(stage)
  if (
    !policy.safe(text) ||
    hiddenSpeech(text) ||
    /[0-9=＝<>%+\-*÷×^√Σ∑?？:：]|[一二三四五六七八九十百千万亿]+[元名人项张句次秒个万亿]|不是|没有|否认|撤回|说错|更正|保密|可能|假设|除以|分之|公式|定理|平方|等于|如果|名字|先生|女士|教授|老师|董事|经理|博士|大学|集团|公司|学院|(?:^|[，。])不/u.test(
      text,
    )
  )
    return null
  const options = [],
    fallback = []
  const terms = new Set(publicTerms(text))
  function consider(id, label, items) {
    if (!label || !policy.concept(label) || label.length < 2 || label.length > 12 || /\d/.test(label)) return
    const i = text.indexOf(label)
    if (
      i < 0 ||
      (/^[a-z]/i.test(label) &&
        (/[a-z]/i.test(text[i - 1] || '') || /[a-z]/i.test(text[i + label.length] || '')))
    )
      return
    items.push({ id, label })
  }
  function visit(id, label) {
    if (!label || !policy.safe(label) || hiddenSpeech(label)) return
    consider(id, label, options)
    if (terms.size)
      for (const term of publicTerms(label)) {
        if (terms.has(term)) consider(id, term, fallback)
      }
  }
  for (const b of graph.branches) {
    if (!b.collection) visit(b.id, b.label)
    for (const g of b.groups) {
      visit(g.id, g.label)
      for (const p of g.items) if (!p.formula && !p.variable && !p.mark) visit(p.id, p.text)
    }
  }
  const sorted = (options.length ? options : fallback).sort((a, b) => b.label.length - a.label.length)
  if (
    !sorted.length ||
    sorted.slice(1).some((o) => !sorted[0].label.includes(o.label) || sorted[0].label === o.label)
  )
    return null
  return { nodeId: sorted[0].id, term: sorted[0].label, key: phrase.key, revision: graph.revision }
}

export function focusForScreen(prepared, event, graph) {
  return prepared &&
    prepared.key === event?.key &&
    prepared.revision === graph?.revision &&
    event.action === 'verified' &&
    !event.math &&
    Number.isFinite(event.ms) &&
    event.ms >= 0 &&
    event.ms < 3200
    ? prepared.nodeId
    : null
}

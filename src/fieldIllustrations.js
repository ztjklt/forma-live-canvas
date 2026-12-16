import { disputed, isQuestion, unreliable } from './statementChecks.js'

// Work only from the public labels at this revision. A seat count and a
// room's total capacity stay distinct, even if the spoken units coincide.
const amountPattern =
  /^([\p{Script=Han}A-Za-z]{1,6}(?:馆|厅|教室|礼堂|会场|场地|会议室|剧院|剧场)) ?(总容量|容量|可容纳|可用座位数?|总座位数?|座位数?)? ?[为有:：]? ?([0０]|[1-9１-９][0-9０-９]{0,5}) ?([人座席个])[。.]?$/u
const uncertain = (s) =>
  isQuestion(s) ||
  disputed.test(s) ||
  unreliable.test(s) ||
  /[?？]|不|未|没|约|至少|至多|预计|待定|拟定|计划|预估|上下|左右|接近|以[上下]|范围|错误|多于|超过|低于|高于|作废|少于|变化|假定|或是/u.test(
    s,
  )
function capacity(node, context) {
  const match = node.label.match(amountPattern)
  if (!match || [node.label, node.detail || '', ...context].some(uncertain)) return
  const [, name, measure, number, unit] = match
  if (!measure && (unit === '个' || node.composition !== 'compare')) return
  if ((measure?.includes('座位') && unit === '人') || (!measure?.includes('座位') && unit === '个')) return
  return { name, measure, unit, number, value: Number(number.normalize('NFKC')) }
}

const date = /(?:周|星期|礼拜)[一二三四五六日天]|\d{1,2}月\d{1,2}[日号]|日程|日历|排期|开幕日|工作日|周末/u
function motif(label) {
  if (date.test(label) || /(?:试展|会议|活动|演出|讲座|发布会|展会|书展)(?:已(?:经)?)?取消/u.test(label))
    return 'calendar'
  if (/书展|书市|书店|读书|图书|书籍|书刊|书香|阅读|出版|教材|借阅|绘本/u.test(label)) return 'book'
  if (/步道|换乘|行程|接驳|游览|公交线|(?:步行|入场|参观|返程)路线|路线图|地铁站|车站|候选场地/u.test(label))
    return 'route'
  if (/入场口|入场通道|检票口|入口处|[东南西北正大]门(?:入场|进入|进场|入园|入口)/u.test(label)) return 'gate'
  if (
    /展馆|场馆|会场|展厅|会展|展会|展览|试展|博物馆|美术馆|礼堂|剧院|会议室|选址|参展|馆总容量/u.test(label)
  )
    return 'hall'
  if (/座位|座椅|坐席|观众席/u.test(label)) return 'seat'
}

function cancellationStatus(label) {
  // Do not stamp a cancellation that is a proposal, negation or question.
  const cancellation = label.match(/(?:已经?取消了?|取消了)[。！!]?$/u)
  if (!cancellation) return ''
  const prefix = label.slice(0, cancellation.index)
  if (
    uncertain(prefix) ||
    /能否|是否|并非|否认|考虑|有人说|以为|传闻|听说|或|疑问|请问|暂缓|避免/u.test(prefix)
  )
    return ''
  return cancellation[0]
}

export function fieldIllustrations(nodes) {
  const art = new Map()
  const scales = new Map()
  const titles = new Map(nodes.filter((n) => n.kind !== 'note').map((n) => [n.id, n.label]))
  for (const n of nodes) {
    // A panel has a reserved illustration column. Old-style notes, formula
    // variables, confirmed charts, and supplied media keep their full slot.
    if (
      !n.label ||
      n.image ||
      n.opening ||
      (n.compact && !(n.panel && n.treeAxis)) ||
      n.formula ||
      n.variable ||
      n.mark ||
      n.role === 'question' ||
      n.visualLabel === '问题' ||
      isQuestion(n.label) ||
      !(n.kind === 'core' || (n.kind === 'group' && n.arc) || (n.panel && n.w >= 480))
    )
      continue
    // Excerpts share a time slot, not necessarily a topic. Their measured
    // panels have room for artwork, but cannot establish a numeric comparison.
    const amount =
      n.panel && !n.compact && capacity(n, [titles.get(n.owner) || '', titles.get(n.inside) || ''])
    const kind = amount ? (amount.measure?.includes('座位') ? 'seat' : 'hall') : motif(n.label)
    if (!kind) continue
    const illustration = { kind }
    // Keep the roof colour of a named venue stable when its capacity changes.
    if (kind === 'hall') illustration.cool = n.label.codePointAt(0) % 2 === 1
    if (kind === 'calendar') illustration.cancelled = cancellationStatus(n.label)
    if (amount) {
      illustration.amount = amount
      const key = JSON.stringify([n.owner, n.inside, amount.measure, amount.unit])
      if (!scales.has(key)) scales.set(key, [])
      scales.get(key).push(illustration)
    }
    art.set(n.id, illustration)
  }
  // One zero baseline per sibling measure. Never invent a comparison
  // relationship, derive percentages, or interpolate the printed value.
  for (const entries of scales.values()) {
    if (entries.length < 2 || new Set(entries.map(({ amount }) => amount.name)).size !== entries.length)
      continue
    const max = Math.max(...entries.map(({ amount }) => amount.value))
    if (max) for (const entry of entries) entry.ratio = entry.amount.value / max
  }
  return art
}

import { interviewRows, quoteLimit } from './interview.js'

export const relationNames = {
  cause: '因果',
  steps: '步骤',
  timeline: '时间线',
  contrast: '对照',
  debate: '观点交锋',
}
const size = (s) => Array.from(s).length
const camp = /^(正方|反方)(?:[一二三四五六]辩|辩手|代表)?(?:[ ·・｜|—-]+.{1,12}|[（(].{1,12}[）)])?$/u
const topic = /^(?:本场)?辩题(?:是(?!否)|为|[：:])\s*(.+)$/u

// Keep original offsets even when a stream still contains partial turns.
export function relationRows(records = []) {
  return records.flatMap((record, index) => {
    if (record?.partial || record?.final === false || !record?.text?.trim()) return []
    // An agenda such as “18:30 开门，20:00 散场” is not a speaker and timestamp.
    const schedule =
      !record.speaker && !record.at && /^\d{1,2}:\d{2}[^：:]+[，,；;。]\s*\d{1,2}:\d{2}/u.test(record.text)
    let { text, speaker, at } = schedule
      ? { text: record.text.trim(), speaker: '', at: '' }
      : interviewRows([record])[0]
    const title = text.match(topic)?.[1] || (speaker === '辩题' && text)
    const prefix = text.match(/^([^：:]{2,20})[：:]\s*(.+)$/u)
    if (prefix && camp.test(prefix[1]) && !camp.test(speaker)) {
      speaker = [prefix[1], speaker].filter(Boolean).join(' · ')
      text = prefix[2]
    }
    const side = speaker.match(camp)?.[1]
    return [{ index, text, speaker, at, side, title }]
  })
}

export function debateCard(pro, con, label, titleIndex) {
  if (!label?.trim() || size(label) > 36 || !pro || !con || pro.index === con.index) return null
  if (pro.side === '反方' || con.side === '正方') return null
  const pair = [pro, con]
  if (pair.some((r) => !r.text || size(r.text) > quoteLimit || r.title)) return null
  return {
    id: 'debate-' + pro.index + '-' + con.index,
    label: label.trim(),
    source: '双方原话',
    kind: 'debate',
    indices: [titleIndex, pro.index, con.index].filter(Number.isInteger).sort((a, b) => a - b),
    items: pair.map(({ text, speaker, at }, i) => ({ tag: i ? '反方' : '正方', text, speaker, at })),
  }
}

const uncertain =
  /[?？]|更正|口误|说错|不对|改口|撤回|假设|如果|假如|要是|可能|估计|大概|也许|未必|并非|并不|不是因为|不一定|不代表|不意味着|不等于|据说|传闻|待核实|尚未证实|是否|能否|不要展示|不要放图|请勿展示|还没确定|预计|假定|不排除|难道|暂定|或许|不要上屏/u
const rules = [
  ['cause', /^(?:因为|由于)(.+?)[，,；;]\s*(?:所以|因此|因而|于是)(.+)$/u, '原因', '结果'],
  ['cause', /^(.+?)[，,；;]\s*(?:因此|因而|所以)(.+)$/u, '原因', '结果'],
  ['cause', /^([^，,；;]+?)导致(?:了)?(.+)$/u, '原因', '结果'],
  ['contrast', /^一方面[，,]?(.+?)[，,；;]\s*另一方面[，,]?(.+)$/u, '一方面', '另一方面'],
  ['contrast', /^(?:过去|以前|原来)(.+?)[，,；;]\s*(?:现在|如今)(.+)$/u, '过去', '现在'],
  ...[
    ['一', '二'],
    ['A', 'B'],
    ['甲', '乙'],
  ].map(([a, b]) => [
    'contrast',
    new RegExp('^方案' + a + '[：:]?(.+?)[，,；;]\\s*方案' + b + '[：:]?(.+)$', 'u'),
    '方案' + a,
    '方案' + b,
  ]),
  ['contrast', /^(.+?)[，,；;]\s*而(?!且|是|非|后|已)(.+)$/u, '对照一', '对照二'],
]
const stamp =
  /^(\d{4}年(?:\d{1,2}月)?|\d{1,2}月(?:\d{1,2}[日号])?|第[一二三四五六七八九十\d]+(?:天|周|年|月|阶段)|周[一二三四五六日天]|今天|明天|后天|上午|中午|下午|晚上|\d{1,2}[:：]\d{2}|\d{1,2}点(?:半|\d{1,2}分)?)[，,：:\s]*(.+)$/u
const order =
  /^(第一步|第二步|第三步|第四步|首先|先(?!生|前|天|后)|接下来|其次|然后|接着|再|最后)[，,：:\s]*(.+)$/u
function sequence(text) {
  const parts = text.split(
    /[，,；;。]\s*(?=第|首先|接下来|其次|然后|接着|再|最后|\d|周|今天|明天|后天|上午|中午|下午|晚上)/u,
  )
  if (parts.length < 2 || parts.length > 4) return
  for (const [kind, token] of [
    ['timeline', stamp],
    ['steps', order],
  ]) {
    const items = parts.map((p) => {
      const m = p.match(token)
      return m && { tag: m[1], text: m[2].trim() }
    })
    if (items.some((i) => !i || !i.text || size(i.text) > 24)) continue
    if (kind === 'steps') {
      const numbered = items[0].tag === '第一步'
      if (numbered && !items.every((s, i) => s.tag === '第' + '一二三四'[i] + '步')) continue
      if (
        !numbered &&
        (!/^(先|首先)$/u.test(items[0].tag) ||
          items.slice(1).some((s) => /^(先|首先|第)/u.test(s.tag)) ||
          items.slice(0, -1).some((s) => s.tag === '最后'))
      )
        continue
    }
    return { kind, items }
  }
}

function identify(text) {
  if (size(text) > 112 || uncertain.test(text)) return
  const line = text.replace(/[。！!；;]$/u, '')
  const flow = sequence(line)
  if (flow) return flow
  if (/[。！!]/u.test(line)) return
  for (const [kind, rule, left, right] of rules) {
    const m = line.match(rule)
    if (!m) continue
    const items = [left, right].map((tag, i) => ({ tag, text: m[i + 1].trim() }))
    if (items.some((s) => size(s.text) < 2 || size(s.text) > 36)) continue
    if (
      kind === 'cause' &&
      line.includes('导致') &&
      /(?:不|未|没|不会|没有|不能|可以|将|或|或将|是否|并非|而非|难以|避免|防止|会|能|可能会|尚未|容易|有望|不至于|并未)$/u.test(
        items[0].text,
      )
    )
      continue
    return { kind, items }
  }
}

// Outline labels can name an existing passage, never supply its evidence.
export function relationCards(records = [], outline = []) {
  const rows = relationRows(records)
  const cards = []
  let motion, previous
  for (const row of rows) {
    const { text, index, speaker, at, side, title } = row
    if (title) {
      motion = row
      previous = null
      continue
    }
    if (side && previous?.side && side !== previous.side && previous.index === index - 1) {
      const [pro, con] = side === '正方' ? [row, previous] : [previous, row]
      const card = debateCard(pro, con, motion?.title || '双方观点', motion?.index)
      if (card) cards.push(card)
    }
    previous = row
    if (side) continue
    const heading = text.match(
      /^(流程|计划|时间表|时间安排|时间线|步骤|日程|对照|对比|因果|活动安排|行动计划|实施步骤|操作流程)[：:]\s*(.+)$/u,
    )
    const info = identify(heading?.[2] || text)
    if (!info) continue
    const label =
      heading?.[1] || outline.find((b) => b.label && size(b.label) <= 12 && text.includes(b.label))?.label
    const fallback = { cause: '原因与结果', contrast: '两者对照', steps: '行动步骤', timeline: '时间安排' }
    cards.push({
      ...info,
      id: info.kind + '-' + index,
      indices: [index],
      source: '原文',
      text,
      speaker,
      at,
      label: label || fallback[info.kind],
    })
  }
  return cards
}

export function relationFrame(card, showNames = true) {
  const { kind, label, source, items } = card
  const attribution = ({ speaker, at }) => ({
    ...(showNames && speaker ? { speaker } : {}),
    ...(at ? { at } : {}),
  })
  return {
    kind,
    label,
    source,
    ...attribution(card),
    items: items.map(({ text, tag, speaker, at }) => ({ text, tag, ...attribution({ speaker, at }) })),
  }
}

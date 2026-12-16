import { relationRows } from './relations.js'
import { isBackchannel } from './speechRhythm.js'
import { isQuestion } from './statementChecks.js'

export const sceneModes = {
  auto: '自动编排',
  interview: '多人访谈',
  debate: '观点辩论',
  brainstorm: '头脑风暴',
  talk: '个人演讲',
}

export const stageMode = (value) =>
  typeof value === 'string' && Object.hasOwn(sceneModes, value) ? value : 'auto'

const captions = { goal: '目标', action: '行动', decision: '决定', example: '案例', observation: '数据' }
function caption(point, mode, row) {
  const { text, role } = point
  if (!text || point.variable || point.formula) return
  if (mode === 'debate') {
    // A rebuttal by itself says nothing about which side made it.
    const side = relationRows([row || point])[0]?.side
    if (side) return side
  }
  if (role === 'question' || isQuestion(text)) return '提问'
  if (mode === 'interview') return /^(?:答|回答|回应)[：:]/u.test(text) ? '回应' : undefined
  if (mode === 'debate') return
  if (Object.hasOwn(captions, role)) return captions[role]
  if (/^(?:比如|举个例子|例如|案例[：:])/u.test(text)) return '案例'
  if (mode === 'brainstorm' && /^(?:想法|创意|建议|提议|可以|不妨|试试|我想|我们可以)/u.test(text))
    return '想法'
  if (mode === 'talk' && /^(?:首先|其次|然后|接下来|最后|第[一二三四五六七八九十\d]+步)/u.test(text))
    return '步骤'
}

// Keep hand-authored cards with no source in their slots. Numeric cards are
// projected in a separate pass and may otherwise trail the end of the talk.
function inOrder(list, order) {
  const timed = list.filter((item) => order.has(item.id))
  timed.sort((a, b) => order.get(a.id) - order.get(b.id))
  let i = 0
  return list.map((item) => (order.has(item.id) ? timed[i++] : item))
}

// Source turns stay local. A reply groups adjacent voices without asserting
// a semantic edge. Never put the original sentence, name or order on the wire.
export function sceneBranches(branches, mode, sourceFor = () => undefined) {
  if (mode === 'auto') return branches
  const chronological = mode === 'talk' || mode === 'interview'
  const order = new Map()
  const turns = new Map()
  const result = branches.map((branch) => {
    const groups = branch.groups.map((group) => {
      const items = group.items.map((item) => {
        const row = mode === 'brainstorm' ? undefined : sourceFor(item)
        const sceneLabel = caption(item, mode, row)
        const point = sceneLabel ? { ...item, sceneLabel } : { ...item }
        if (!chronological || !Number.isSafeInteger(row?.order)) return point
        order.set(point.id, row.order)
        order.set(branch.id, Math.min(order.get(branch.id) ?? Infinity, row.order))
        if (mode === 'interview' && row.speaker && item.text && !item.formula && !item.variable) {
          // Multiple excerpts of the same turn have no unique counterpart.
          turns.set(row.order, turns.has(row.order) ? null : { point, row, group: group.id })
        }
        return point
      })
      return { ...group, items: chronological ? inOrder(items, order) : items }
    })
    return { ...branch, groups }
  })
  for (const [index, turn] of turns) {
    const prompt = turns.get(index - 1)
    if (!turn || prompt?.point.sceneLabel !== '提问' || turn.point.sceneLabel === '提问') continue
    if (turn.group !== prompt.group && turn.point.sceneLabel !== '回应') continue
    if (prompt.row.speaker === turn.row.speaker || isBackchannel(turn.point.text)) continue
    if (!isQuestion(prompt.row.text) || isQuestion(turn.row.text) || isBackchannel(turn.row.text)) continue
    turn.point.sceneLabel = '回应'
    turn.point.replyTo = prompt.point.id
  }
  return chronological ? inOrder(result, order) : result
}

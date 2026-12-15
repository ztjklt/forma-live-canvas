import { validateProposals } from '../src/engine/proposals.js'

// A request never sends journal ids, revision history, the display layout or the rest of the transcript.
// Bind a local numeric ref to its real, immutable revision again at the presenter.
export const fieldPrompt =
  '\n另可返回 proposals 数组，最多三条。只使用 topicIndex 已有的 id。每条形如 {"op":"purpose","from":"t1","to":"t2","ref":8,"quote":"具体措施是为了目标"}。ref 是 turns 的整数，quote 必须是该条原话逐字连续的完整依据。op 仅取 parallel 并列、compare 对比、progress 先后、purpose 措施到目的、contains 整体到部分、example 例子到观点、support 支持、rebut 反驳、cause 因到果、condition 条件到结果。回访用 {"op":"resume","target":"t1","ref":8,"quote":"回到话题"}。否定、假设、转述、对象不明均留空，不得发出布局、配图或执行指令。'
export const formulaPrompt =
  '\n本段有口述算式时，可在 proposals 加 {"op":"formula","ref":8,"quote":"销售额等于流量乘以转化率乘以客单价"}。只定位原话里的完整等式，保留原语言和全部运算，不能改写、补字、计算或省略括号。若有否定、歧义、猜测或只报了一个数则跳过。公式由本机排版，points 仅提炼讲者对变量或结论的解释，不重复算式。'
export function fieldProposals(raw, context) {
  if (!Array.isArray(raw) || raw.length > 3 || !context) return []
  const rows = context.turns.map((t) => ({ sourceId: 'r' + t.ref, revision: 1, text: t.text }))
  const entries = raw
    .filter((p) => Number.isSafeInteger(p?.ref) && !('rev' in p) && !('requires' in p))
    .map((p) => ({ ...p, ref: 'r' + p.ref, rev: 1 }))
  const { accepted } = validateProposals(entries, { rows, ids: context.topicIndex.map((t) => t.id) })
  return accepted.map(({ ref, rev, ...p }) => ({ ...p, ref: Number(ref.slice(1)) }))
}

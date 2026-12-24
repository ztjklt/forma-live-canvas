const segmenter =
  typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('zh', { granularity: 'grapheme' }) : null

const isDigit = (s) => s.length === 1 && s >= '0' && s <= '9'
const CN_NUM = /^[零〇一二两三四五六七八九十百千万亿兆壹贰叁肆伍陆柒捌玖拾佰仟]$/
const CN_DEC = /^[零〇一二两三四五六七八九壹贰叁肆伍陆柒捌玖]$/

function toGraphemes(text) {
  if (!segmenter) return Array.from(text)
  const out = []
  for (const { segment } of segmenter.segment(text)) out.push(segment)
  return out
}

function tokenize(text) {
  const g = toGraphemes(text)
  const tokens = []
  let i = 0

  while (i < g.length) {
    if (isDigit(g[i])) {
      let j = i
      while (j < g.length && isDigit(g[j])) j++

      // 千分位整数：3,000 / 12,345,678（首段 1~3 位，每组逗号后恰 3 位）
      if (j - i <= 3) {
        let k = j
        while (
          k + 3 < g.length &&
          g[k] === ',' &&
          isDigit(g[k + 1]) &&
          isDigit(g[k + 2]) &&
          isDigit(g[k + 3]) &&
          !(k + 4 < g.length && isDigit(g[k + 4]))
        ) {
          k += 4
        }
        j = k
      }

      // 小数部分：120.5 / 3,000.25（排除多点版本号如 1.2.3）
      const prevDotNum = i >= 2 && g[i - 1] === '.' && isDigit(g[i - 2])
      if (!prevDotNum && j + 1 < g.length && g[j] === '.' && isDigit(g[j + 1])) {
        let d = j + 1
        while (d < g.length && isDigit(g[d])) d++
        const nextDotNum = d + 1 < g.length && g[d] === '.' && isDigit(g[d + 1])
        if (!nextDotNum) j = d
      }

      tokens.push(g.slice(i, j).join(''))
      i = j
      continue
    }

    if (CN_NUM.test(g[i])) {
      let j = i + 1
      while (j < g.length && CN_NUM.test(g[j])) j++

      // 中文小数：三点五 / 零点八五（仅“点”后紧跟数字位时并入）
      if (j + 1 < g.length && g[j] === '点' && CN_DEC.test(g[j + 1])) {
        j += 2
        while (j < g.length && CN_DEC.test(g[j])) j++
      }

      tokens.push(g.slice(i, j).join(''))
      i = j
      continue
    }

    tokens.push(g[i])
    i++
  }

  return tokens
}

export function changeParts(before, after) {
  const b = before == null ? '' : String(before)
  const a = after == null ? '' : String(after)
  if (b === a) return { prefix: b, removed: '', added: '', suffix: '' }

  const bt = tokenize(b)
  const at = tokenize(a)
  const minLen = Math.min(bt.length, at.length)

  let start = 0
  while (start < minLen && bt[start] === at[start]) start++

  let end = 0
  const maxEnd = minLen - start
  while (end < maxEnd && bt[bt.length - 1 - end] === at[at.length - 1 - end]) end++

  return {
    prefix: bt.slice(0, start).join(''),
    removed: bt.slice(start, bt.length - end).join(''),
    added: at.slice(start, at.length - end).join(''),
    suffix: bt.slice(bt.length - end).join(''),
  }
}

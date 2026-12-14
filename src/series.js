const amount =
  /^(.*?)(0|[1-9]\d{0,5})(\.\d{1,2})?\s*(分钟|小时|秒|天|%|元|万元|亿元|美元|人|万人|人次|公里|千米|米|次|个|件|份|台|家|场|单|辆|吨|千克|公斤|分)$/u
const uncertain =
  /约|估|近|可能|大概|差不多|左右|不|没|超|至少|至多|多于|少于|高于|低于|以上|以下|将达|计划|目标|假设|如果|预计|最多|最少|大于|小于|等于|余|[到至]$/u
const shares = /占比|比重|构成|组成|份额|分布|配比|占率/u

// A numeric time label is the only case where a second number is unambiguous.
function period(name) {
  const weekday = name.match(/^(?:周|星期|礼拜)([一二三四五六日天])$/u)
  if (weekday) return ['weekday', '一二三四五六日'.indexOf(weekday[1].replace('天', '日'))]
  const month = name.match(/^([一二三四五六七八九十]|十一|十二)月$/u)
  if (month)
    return [
      '月',
      ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'].indexOf(month[1]) + 1,
    ]
  const quarter = name.match(/^(?:[Qq]([1-4])|第?([一二三四1-4])季度)$/u)
  if (quarter) return ['quarter', Number(quarter[1] || quarter[2]) || '一二三四'.indexOf(quarter[2]) + 1]
  const date = name.match(/^(\d{4}年|(?:0?[1-9]|1[0-2])月|(?:0?[1-9]|[12]\d|3[01])日|第[1-9]\d?[天周月])$/u)
  if (date) return [name.at(-1), Number(name.match(/\d+/)[0])]
  return null
}

function parseClause(clause, topic) {
  const match = clause.match(amount)
  if (!match) return null
  const [, prefix, whole, fraction = '', unit] = match
  const label =
    prefix
      .trim()
      .replace(/[:：]$/u, '')
      .trim() || (unit === '%' ? topic : '')
  if (!/^[\p{Script=Han}a-zA-Z0-9 ]{1,6}$/u.test(label) || uncertain.test(label)) return null
  if (/\d/u.test(label) && (!period(label) || /\d$/u.test(prefix))) return null
  return { label, count: Number(whole + fraction), unit }
}

// Consume the entire summary. Silently dropping unmatched clauses could change the story.
export function seriesFor(points, label = '') {
  if (!Array.isArray(points) || typeof label !== 'string' || !points.every((p) => typeof p === 'string'))
    return null
  const topic = label.trim()
  if (uncertain.test(topic)) return null
  const clauses = points.flatMap((s) =>
    s
      .trim()
      .replace(/[。；;]$/u, '')
      .split(/[，,、；;。\n]/u),
  )
  if (!clauses.length || clauses.length === 2 || clauses.length > 6) return null
  const values = clauses.map((s) =>
    parseClause(s.trim().replace(/％/gu, '%'), clauses.length === 1 ? topic : ''),
  )
  if (values.some((v) => !v || v.unit !== values[0].unit)) return null
  if (new Set(values.map((v) => v.label)).size !== values.length) return null
  const percent = values[0].unit === '%'
  if (percent && values.some((v) => v.count > 100)) return null
  if (values.length === 1) {
    if (!percent || values[0].count > 100 || /增|降|涨|跌|变化|同比|环比/u.test(topic + values[0].label))
      return null
    return { type: 'ring', values }
  }
  if (!values.some((v) => v.count > 0)) return null
  const times = values.map((v) => period(v.label))
  if (times.every((t, i) => t && t[0] === times[0][0] && (!i || t[1] > times[i - 1][1])))
    return { type: 'line', values }
  if (values.length > 5) return null
  // Compare hundredths to avoid treating a rounded or partial distribution as a whole.
  const total = values.reduce((sum, v) => sum + Math.round(v.count * 100), 0)
  const distribution = percent && total === 10000 && shares.test(topic) && !times.some(Boolean)
  return { type: distribution ? 'ring' : 'bars', values }
}

// Adjacent content words, on real segmentation boundaries. Every returned
// string is an exact span of a label already approved for the public graph.
const segmenter =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'word' }) : null
const stop =
  /^(?:大家|他们|这个|那个|什么|我们|其实|因为|所以|需要|可以|就是|通过|不能|主要|那么|比如|开始|已经|后来|现在|一些|如何|还是|但是|地方|事情|情况|今天|时候|有关|关于|这是|还有|有些|到底|这些|那些|当时|只有|这里|一般|的话|问题|能够|其中|这样|自己|如果|觉得|怎么|认为|知道|这个时候|基本|一定|部分|十分|继续|时间|目前|各种|原文|片段|之前|真的|当中|东西|有的|相关|非常|一个|其实|进行|其他|回来|应该|发现|很多|所有|同时|很多人|这样子|各位|要是|不是|是否|可能|不要|不同|最后|经过|基本上)$/u
export function publicTerms(text) {
  if (!segmenter || !text || text.length > 240) return []
  const terms = new Set()
  let last = ''
  for (const { segment: s } of segmenter.segment(text)) {
    if (!/^[\p{Script=Han}]{2,8}$/u.test(s) || stop.test(s)) {
      last = ''
      continue
    }
    if (s.length >= 4) terms.add(s)
    if (last && last.length + s.length <= 8) terms.add(last + s)
    last = s
  }
  return [...terms]
}

// A short common noun needs several independent sources. Only propose it
// from a heading, with complete word boundaries (ICU may split proper names).
export function headingTerms(label) {
  if (!segmenter || !/^[\p{Script=Han}]{2,16}$/u.test(label)) return []
  const words = Array.from(segmenter.segment(label), (part) => part.segment)
  const candidates = new Set()
  for (let i = 0; i < words.length; i++) {
    let term = ''
    for (const s of words.slice(i, i + 3)) {
      if (stop.test(s) || /^[的和及与或了在把是有才又都让它他她我不也很就将为对到以从上下]$/u.test(s)) break
      term += s
      if (term.length > 8) break
      if (term.length < 2 || stop.test(term)) continue
      if (
        /^(?:内容|工作|主题|发言|分享|方式|方面|部分|变化|发展|方向|项目|过程|城市|部门|研究|选择|参与|决定|影响|数据|人员|介绍|分析|计划|建议|方案|决策|情况|技术|主要|包括|意义|原因|结果|要求|时候|时间|地点|个人|历史|现场|系统|提供|平台|不同|具体|开始|结束|原文片段)$/u.test(
          term,
        )
      )
        continue
      candidates.add(term)
    }
  }
  return [...candidates]
}

// Coverage is a presenter diagnostic, never a transcript or a public proof.
// Offsets are UTF-16 positions within the same immutable, final turn.
const punctuation = /[^，。！？!?；;\n,]+(?:,(?=\d{3})[^，。！？!?；;\n,]+)*/gu
const revisit = /^(?:呃|今天|我们|我|再)*(?:回到|接着说|再拿|继续说|再谈谈|回过头看).{1,22}$/u
const social = /感谢|谢谢|举手|举举手|点赞|节目|订阅|各位好|大家好|下次见|演讲人|片头|片尾|制作团队/u
const transition =
  /^(?:然后|那|啊|其实|就|这个|就是|还有|所以|可是|但是|比如说|然而|同时|并且|而且|首先|比如|接着|最后|大家看一下)+$/u
const sensitive =
  /(?:保密|机密|私下|禁止|请勿|别发|不要上屏|别记|不公开|纠正|撤销|口误|撤回|收回|说错|更正|[=＝]|公式|等于|乘以|除以|分之|平方)/u
const action =
  /[0-9]|[一二三四五六七八九十百万两]+[万亿条个公名间所项份亩件家天年人次日]|(?:已|被|给|未|不|没|将|需要|要求|可以|决定|计划|必须|承诺|应该|预计|允许|禁止|规定|提出|能够|希望|导致|发现|变成|之后|后来|随后|接着|从此|通过|重点|关键|完成|解决|建立|实现|增加|变化|减少|取消|达到|发生|上线|开始|结束|改为|属于|包括|提交|同意|支持|拒绝|反对|才会|才可以|风险)|[\p{Script=Han}]{2}了(?:$|[\p{Script=Han}]{2})/u
const complete =
  /已经|已[\p{Script=Han}]|没有|未能|未曾|尚未|无人|不再|给[\p{Script=Han}]{1,4}了?$|已完成|刚刚|终于|结束$|发生$|通过$|解决$|成功$|完成$|取消$|下降$|增加$|减少$|耗尽$|了$/u
const risky =
  /(?:如果|假如|除非|可能|假设|也许|只要|只有|一旦|要是|(?<!没)有人|听说|转述|据说|认为|以为|假定|计划|(?:没有|未).{0,8}证据|不确定|证实|传闻|是否|还没决定|并非|不是|未必|[“”「」？?])/u
const causal = /导致|致使|造成|源于|缘于|因为|由于|因此|所以|使得|引发|因[^为而，。]{1,19}而/u
const approx = /大概|大约|约(?=\s*\d)|左右|将近|近(?=\d)|基本/u
export const assertedCause = (s) => causal.test(s)
export const weakQuantity = (s) => approx.test(s)

// These require an object, complement or following clause. Even a
// verbatim match can be a dangling ASR cut, not a publishable proposition.
export const openFragment = (text) =>
  /(?:由于|因此|随后又|然后就|为了|之所以|有一个|是一个|还有一[项点个种]|提出一[项个种]|(?:先|再|就|会|要)?(?:把|让|将|给|要用|关于|针对|对于|选用|选取|经过|通过了对)(?:这|那)(?:个|些|一[项件个种部分])?|(?:先|再|要|就|准备|可以)(?:把|让|将)|就是说|也就是|这时候|这个时候|比如说|的话|因为|所以|以及|的原因是|主要是|或者|比如|分为|作为|发展为|包括|如果|只要|但是|所谓的|，|、)[。！!…\s]*$/u.test(
    text,
  )

export function clauses(text) {
  const out = []
  for (const m of text.matchAll(punctuation)) {
    const raw = m[0].trim()
    if (!raw) continue
    const start = m.index + m[0].indexOf(raw)
    out.push({ raw, start, end: start + raw.length })
  }
  return out
}

export function standalone(raw, source) {
  return (
    raw.length >= 5 &&
    raw.length <= 38 &&
    action.test(raw) &&
    complete.test(raw) &&
    !social.test(raw) &&
    !risky.test(source) &&
    !sensitive.test(source) &&
    !openFragment(raw) &&
    !causal.test(raw) &&
    !/^(?:他们|他|它|她|对|我们|你们|我觉得|那个|这个|其实|这么|那就|而|这就|之所以|为了|才|只|如果)|(?:的话|的时候|之前|之后|以后|因为|可能|就是|为了|还是|这个|让|把|会|才|之所以|吗|吧|呢|的是|但|也就是说|比如|就能)$|[“”「」：:]/u.test(
      raw,
    )
  )
}

export function auditClauses(turns, chosen, rejected, matches) {
  const details = []
  for (const { ref, text } of turns) {
    const seen = new Set()
    const entries = chosen.filter((p) => p.ref === ref)
    const pureReturn = revisit.test(text) && !/[，,！!？?；;]/u.test(text)
    for (const { start, end, raw } of clauses(text)) {
      const hit = entries.find((p) => p.start < end && p.end > start && matches(raw, p.text))
      const state = hit
        ? hit.recovered
          ? 'recovered'
          : 'covered'
        : pureReturn
          ? 'revisit'
          : seen.has(raw)
            ? 'duplicate'
            : sensitive.test(text) || openFragment(raw)
              ? 'held'
              : social.test(raw) || transition.test(raw) || raw.length < 4
                ? 'filler'
                : rejected.some((r) => r.ref === ref && r.start < end && r.end > start)
                  ? 'held'
                  : !action.test(raw)
                    ? 'filler'
                    : risky.test(text) || raw.length < 6
                      ? 'held'
                      : 'missing'
      seen.add(raw)
      details.push({ ref, start, end, status: state })
    }
  }
  return details
}

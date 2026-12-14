// “要不要” can be a debate motion. Explicit privacy requests are checked separately.
export const unreliable =
  /保密|待核|口误|改口|更正|说错|取消|我收回|撤销|撤回|先别|还没定|刚才.{0,10}不对|不确定|未定|尚未|暂定|假如|假设|估计|可能|也许|大概|据说|如果|(?:^|[^要])不要|预计|建议|或许|尚无结论/u
// A second clause can invalidate a complete numeric comparison in the
// first. Block the whole turn, including uses as context for a later card.
export const disputed =
  /(?:^|[，,。！!：:；;])(?:[啊哦噢呃]不|不对|说反了)(?:[，,。！!\s]|$)|(?:算错|记错|听错|报错|填错)了|(?:还没|没有|尚未|正在|还在|无法|未经)(?:核对|核实|确认|确定)|(?:数据|数字|数值|人数|结果|统计|说法|时间).{0,6}(?:作废|有误|不准确|不算数|不对(?:[，,。！!\s]|$))|不是最终(?:数字|数据|结果)|错误示范/u
// Speech recognition can use a full stop where a question mark belongs.
// Keep the original sentence; do not infer a fact from its inner clauses.
export function isQuestion(text) {
  const line = text.trim().replace(/[。！!.]+$/u, '')
  if (/[?？]/u.test(line)) return /[?？]$/u.test(line)
  return (
    /(?:吗|对吧|是吧|对不对|是不是|选哪个|选哪一个|你确定|您确定)$/u.test(line) ||
    (/呢$/u.test(line) &&
      /(?:怎么|如何|多少|多久|哪里|哪[个天种位边]|谁|什么|几[点时次天人]|^(?:那|还有)?(?:你们?|您|[他她我]们?|大家)呢$)/u.test(
        line,
      )) ||
    (!/[。！!]/u.test(line) &&
      /^(?:请问|为什么|怎么会|能否|是否|是不是|可不可以|能不能|会不会|要不要)/u.test(line))
  )
}

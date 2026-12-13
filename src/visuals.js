import { systemFor } from './visualSystem.js'
import { directions } from './artDirection.js'
// The presenter chooses a rendering style. The underlying outline and node ids never change.
export const styles = Object.entries(directions).map(([id, { name }]) => ({ id, name }))
export const visualKey = 'forma-visuals-v1'
export function visualSettings() {
  let stored
  try {
    stored = JSON.parse(localStorage.getItem(visualKey))
  } catch {}
  const theme = new URLSearchParams(location.search).get('style') || stored?.theme
  return {
    theme: styles.some((s) => s.id === theme) || systemFor(theme) ? theme : 'studio',
    emphasis: stored?.emphasis !== false,
    reactions: stored?.reactions !== false,
    motion: stored?.motion ?? !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  }
}

// Only respond to explicit cues in an approved point or a closely aligned source sentence.
// The source words never become part of the visual metadata.
export function reactionFor(value) {
  if (
    /不算|谈不上|没什么|没想到吗|怎么没想到|不[太再]?惊|不是|并非|如果|假如|[?？]|危险|失败|损失|亏损|受伤|意外|事故|失去|去世|灾|死|病|伤亡|难过|悲|痛|担忧|害怕|遗憾|尴尬|严重|投诉|失望|裁员|裁掉|坏消息|惊吓|遇难|破产|暴跌|糟糕|拒绝|迟到|取消|风险|骗|违法|报警|火灾|负面|下降|故障|倒闭|坏了|离世|失业|困难|丢了|担心|没能|居然没|竟然没|根本没想到会被/.test(
      value,
    )
  )
    return
  if (/没想到|意想不到|出乎意料|没想过|太惊喜|真惊喜|太神奇|大吃一惊|太不可思议|惊艳|哇[，！!]/.test(value))
    return 'wow'
  if (/太棒了|太好了|终于成功|值得庆祝|好消息|大获成功|好开心|太精彩了/.test(value)) return 'cheer'
}

export function reactionsFor(outline, citations, sources, photos = {}) {
  const reactions = {}
  let lastPage = -1
  for (const [i, b] of outline.entries()) {
    const page = Math.floor(i / 4)
    if (
      lastPage === page ||
      photos[b.label] ||
      /风险|事故|医疗|灾难|去世|疾病|安全|负面|失败|危机|伤亡|法律|纠纷/.test(b.label)
    )
      continue
    for (const [point, value] of b.points.entries()) {
      if (citations[b.label]?.point === point) continue
      const words = value.replace(/[\s，,。！!]/gu, '')
      const aligned =
        words.length >= 6
          ? sources(b.label).filter((r) => r.text.replace(/[\s，,。！!]/gu, '').includes(words))
          : []
      const mood = reactionFor(aligned.length === 1 ? aligned[0].text : value)
      if (mood) {
        reactions[b.label] = { point, mood }
        lastPage = page
        break
      }
    }
  }
  return reactions
}

export function symbolFor(label, group) {
  if (/骑行|骑车|单车/.test(label)) return 'bike'
  if (/出行|交通|通勤|地铁/.test(label)) return 'travel'
  if (/到访|客流|趋势|增长|人数|统计|数据|成本|预算/.test(label)) return 'trend'
  if (/回声|对话|反馈|沟通|感受|交流/.test(label)) return 'voice'
  if (/环境|生态|气候|绿色/.test(label)) return 'leaf'
  if (/时间|用时|耗时|时长/.test(label)) return 'time'
  if (/安全|授权|隐私|边界|风险/.test(label)) return 'limits'
  return group
}

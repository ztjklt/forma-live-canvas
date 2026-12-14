import { systemFor } from './visualSystem.js'
import { directions } from './artDirection.js'
// The presenter chooses a rendering style. The underlying outline and node ids never change.
export const defaultTheme = 'ink'
export const styles = [defaultTheme, ...Object.keys(directions).filter((id) => id !== defaultTheme)].map(
  (id) => ({ id, name: directions[id].name }),
)
export const visualKey = 'forma-visuals-v1'
export function visualSettings() {
  let stored
  try {
    stored = JSON.parse(localStorage.getItem(visualKey))
  } catch {}
  const theme = new URLSearchParams(location.search).get('style') || stored?.theme
  return {
    theme: styles.some((s) => s.id === theme) || systemFor(theme) ? theme : defaultTheme,
    emphasis: stored?.emphasis !== false,
    reactions: stored?.reactions !== false,
    motion: stored?.motion ?? !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  }
}

// Local, explicit speech cues only. A mood is a drawing instruction, never a
// statement about the speaker. No raw sentence, identity or score is published.
const gestureRules = {
  wow: /没想到|意想不到|出乎意料|没想过|惊讶|惊喜|太神奇|大吃一惊|太不可思议|惊艳|哇(?:[，！!]|$)/,
  happy: /开心|高兴|快乐|兴奋|欣喜|忍不住笑|笑了起来|哈哈大笑|笑出声|乐开了花/,
  cheer: /太棒了|太好了|终于成功|终于做到了|值得庆祝|好消息|大获成功|太精彩了|欢呼|鼓掌/,
  relief: /松了?(?:一口|口)气|如释重负|放下心来|终于放心|踏实多了|安心了/,
  confused: /没(?:太)?(?:听|看|弄|搞)懂|搞不清|听不懂|想不通|不明白|困惑|疑惑|纳闷|一头雾水/,
  worried:
    /我(?:们)?(?:有点|特别|很)?担心|感到担忧|有点担心|^担心[。！!]*$|紧张起来|有点紧张|压力(?:非常大|很大|好大|太大|山大)|经济压力大|让我焦虑/,
  think:
    /让我想想|想了想|仔细想|想一想|想了很久|思考(?:了|一下|着)|专注思考|深度思考|反复琢磨|^思考[。！!]*$|陷入沉思|思绪(?:自由)?飘|做白日梦/,
  bored: /无聊|打哈欠|发了会儿呆|走神了|好困|累坏了/,
  idea: /灵光一闪|突然想到|突然想起|有了灵感|想起好主意|激发新的想法|灵感来源|有个(?:新)?(?:想法|主意)|恍然大悟|一下子明白|豁然开朗|想通了|想明白了/,
  try: /试了(?:试|一次|一下|一遍)|试试看|试一试|^尝试[。！!]*$|尝试了|动手试|撸起袖子|开始动手|试着做/,
  observe:
    /仔细(?:观察|看|检查|研究)|观察(?:到|了一|了很久)|深入研究|查了查|翻了翻|再看一眼|发现了|敏锐观察力|具备观察力|^观察[。！!]*$/,
  explain:
    /我来(?:解释|说说|分享|介绍|演示)|解释一下|举个例子|打个比方|和大家分享|交流了一下|沟通了|讨论了一下|对等沟通|平等的沟通|分享(?:科学)?知识|交流与沟通/,
  agree:
    /我(?:也|很|完全|非常)?(?:赞同|同意|认可)|说得(?:太对|对|好)|点了点头|竖起大拇指|表示赞同|^(?:赞同|同意)[。！!]*$|为你点赞/,
  thanks:
    /非常感谢|特别感谢|真心感谢|^(?:谢谢|感谢)[。！!]*$|谢谢(?:大家|你|您|各位)|心存感激|多亏了|感激不尽/,
  stuck: /卡住了|被难住|陷入瓶颈|碰了壁|碰到瓶颈|毫无头绪|一筹莫展|犯难了|束手无策/,
  note: /记了下来|记下来|记在(?:本子|纸|笔记)|写了下来|记录生活|记录重要时刻|做了笔记|做笔记|记个笔记|随手记|记录下来|记一下/,
}
export const isGesture = (id) => typeof id === 'string' && Object.hasOwn(gestureRules, id)

const withheld =
  /[?？]|(?:吗|么|呢)[。！!]*$|能不能|可不可以|会不会|有没有|是否|是不是|大概|待核实|未确定|或许|如何|为什么|请问|如果|假如|(?:^|[，,。])要是|也许|可能|暂定|预计|更正|口误|说错|还没定|不确定|不要|请勿|禁止|不配图|不放图|不展示|不使用|去掉|别用|别放|不要记录|保密|不公开|别上屏|不投屏|事故|伤亡|去世|死伤|死|离世|遇难|受伤|灾|诈骗|裁员|裁掉|暴力|犯罪|病危|破产|违法|报警|火灾|疾病|失业|危机|纠纷/
const quantities = /\d+(?:[.．]\d+)?\s*(?:[％%]|分钟|小时|万元|元|人|次|公斤|公里|件|份|场|单|辆)/u
export function allowDecoration(text) {
  return !withheld.test(text) && !quantities.test(text)
}

const sensitive =
  /危险|失败|损失|亏损|意外|失去|病|痛|悲|难过|血泪|害怕|遗憾|尴尬|严重|投诉|失望|坏消息|惊吓|暴跌|糟糕|拒绝|迟到|取消|风险|骗|负面|下降|故障|倒闭|坏了|丢了|医疗|法律|安全|困难|没能|居然没|竟然没|根本没想到会被|是否|生气|害死/
const hypothetical =
  /希望|假设|想要|祝愿|祝你|祝您|装作|假装|装得|装出|期望|例如|比如|并非|其实不|不算|谈不上|没有|没什么|但是|却|而是|别再|有多|怎么没想到|怎么会|好像|似乎/

export function reactionFor(value) {
  const text = value.replace(/\s+/gu, '')
  if (
    !allowDecoration(text) ||
    sensitive.test(text) ||
    hypothetical.test(text) ||
    /无聊的(?:产品|电影|人|书)|开心果|快乐水|无聊透顶的/.test(text)
  )
    return
  // Keep the few negative idioms which actually *express* the cue.
  const rest = text.replace(
    /意想不到|没想到|没想过|不可思议|特别|忍不住笑|没(?:太)?(?:听|看|弄|搞)懂|搞不清|听不懂|想不通|不明白|感激不尽/g,
    '',
  )
  if (/不|未|没|别|并无|无需|无须|难以/.test(rest)) return
  for (const [mood, rule] of Object.entries(gestureRules)) {
    if (!rule.test(text)) continue
    if (mood !== 'worried' && /压力|紧张|焦虑|担心|担忧/.test(text)) return
    return mood
  }
}

// A picture of the subject is more informative than a generic action
// such as “我来介绍”. Explicit reactions still take priority.
export const gestureIsAction = (mood) => ['observe', 'try', 'explain', 'note', 'think'].includes(mood)
const compact = (s) => s.replace(/[\s，,。！!]/gu, '')
export function reactionsFor(outline, citations, sources, photos = {}) {
  const results = new Map()
  const used = new Set()
  for (const [i, b] of outline.entries()) {
    const page = Math.floor(i / 4)
    if (i && i % 4 === 0 && results.has(page - 1)) used.add(results.get(page - 1).mood)
    if (Object.hasOwn(photos, b.label) || !allowDecoration(b.label) || sensitive.test(b.label)) continue
    const records = sources(b.label)
    for (const [point, value] of b.points.entries()) {
      const words = compact(value)
      const aligned = words ? records.filter((r) => compact(r.text).includes(words)) : []
      // A short excerpt such as “开心” can be a substring of “不开心”.
      // Only let a longer, uniquely aligned sentence supply a missing cue.
      const direct = reactionFor(value)
      const inferred = aligned.length === 1 && words.length >= 6 ? reactionFor(aligned[0].text) : undefined
      const mood = direct || inferred
      if (!mood || aligned.some((r) => reactionFor(r.text) !== mood)) continue
      const priority =
        Number(!!direct) * 8 +
        Number(!gestureIsAction(mood)) * 4 +
        Number(!used.has(mood)) * 2 +
        Number(citations[b.label]?.point === point)
      if (results.has(page) && results.get(page).priority >= priority) continue
      results.set(page, { label: b.label, point, mood, priority })
    }
  }
  return Object.fromEntries(
    Array.from(results.values(), ({ label, point, mood }) => [label, { point, mood }]),
  )
}

export function symbolFor(label, group) {
  if (/末班车|公交|巴士|接驳车/.test(label)) return 'bus'
  if (/停车|车位/.test(label)) return 'parking'
  if (/饮水|饮用水/.test(label)) return 'water'
  if (/灯光|照明/.test(label)) return 'lamp'
  if (/演出|乐队|音乐/.test(label)) return 'music'
  if (/安全/.test(label)) return 'safety'
  if (/摊位|摊主|店铺/.test(label)) return 'store'
  if (/志愿者|人员|团队/.test(label)) return 'people'
  if (/骑行|骑车|单车/.test(label)) return 'bike'
  if (/出行|交通|通勤|地铁/.test(label)) return 'travel'
  if (/到访|客流|趋势|增长|人数|统计|数据|成本|预算/.test(label)) return 'trend'
  if (/回声|对话|反馈|沟通|感受|交流/.test(label)) return 'voice'
  if (/环境|生态|气候|绿色/.test(label)) return 'leaf'
  if (/时间|时刻|用时|耗时|时长/.test(label)) return 'clock'
  if (/授权|隐私|边界|风险/.test(label)) return 'limits'
  return group
}

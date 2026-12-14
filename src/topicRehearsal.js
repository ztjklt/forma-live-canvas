import { pastedExcerpts } from './launch.js'
import { identifyTopics, literalTurn } from './topicFlow.js'

// A fixed transcript only. The production extractor and graph calculate
// every node and edge, both here and in a user's own canvas.
const agenda = [
  '乐队演出：六点开场',
  '摊位安排：沿河分布',
  '饮水点：北门有一个',
  '志愿者：分两班值守',
  '停车位：保留东侧车位',
  '散场时间：九点结束',
  '末班车：十点发车',
  '出口照明：检查路灯',
]
const additions = [
  '我们得考虑安全离场。',
  '安全离场关系到每一位游客。',
  '安全离场这一点很关键。',
  '我还是想聊安全离场。',
  '散场时间、末班车和出口照明，统一归到安全离场。',
  '回到饮水点，南门再增设一处。',
]
export const rehearsalSteps = ['八个分点', '反复提及', '明确归组', '回到旧题']
export function topicRehearsal(step = 0) {
  const records = agenda.concat(additions.slice(0, [0, 4, 5, 6][step])).map((text) => ({ text }))
  const { outline, sources } = pastedExcerpts(records)
  return {
    title: '滨水夜市',
    subtitle: '筹备会 · 虚构示例',
    writer: 'excerpt',
    speech: 'local',
    saving: false,
    showcase: true,
    topicStep: step,
    overview: true,
    records,
    outline: identifyTopics(outline),
    sources,
  }
}

export const engineSteps = [
  '开场',
  '四个分点',
  '八个分点',
  '单次强调',
  '共同目的',
  '明确归组',
  '回到旧题',
  '预告三项',
  '三项收齐',
  '用时对比',
]
const developments = [
  '今天最重要的是安全离场。',
  '我们前面讲的散场时间、末班车和出口照明，其实都是为了保证大家能够安全离场。',
  '散场时间、末班车和出口照明，统一归到安全离场。',
  '回到饮水点，南门再增设一处。',
  '接下来，我给大家介绍一下我们在海上风电方面的三个突破。',
  '第一，叶片轻量化。',
  '第二，降低运维成本。',
  '第三，提高发电效率。',
  '以前光是出第一轮草图就要两小时。这次，三十分钟就够了。',
]
export function engineRehearsal(step = 2) {
  const length = [1, 4, 8, 9, 10, 11, 12, 13, 16, 17][step]
  const records = agenda
    .concat(developments)
    .slice(0, length)
    .map((text) => ({ text }))
  const { outline, sources } = pastedExcerpts(records)
  return {
    ...topicRehearsal(),
    topicStep: step,
    engineDemo: true,
    records,
    outline: identifyTopics(outline),
    sources,
  }
}

// Only input and the gaps between utterances are scripted. The normal live
// selector, timer and projector decide whether to change the picture.
export const conversation = [
  [2200, '主持人', '今天先把夜市要筹备的八件事列出来。'],
  [2400, '主持人', '布置摊位要多久？'],
  [800, '林溪', '嗯。'],
  [2100, '林溪', '以前两小时，现在三十分钟。'],
  [2300, '主持人', '嗯嗯，对的。'],
  [2100, '林溪', '看到大家都来了，我特别开心！'],
  [1400, '林溪', '看到大家都来了，我特别开心！'],
  [4600, '林溪', '在市集，我们试着做了一杯咖啡。'],
  [5400, '主持人', '先清点摊位，再检查路灯，最后打开大门。'],
  [0, '主持人', '回到饮水点，南门再增设一处。'],
]
export function conversationRehearsal(topicStep = 0) {
  const live = { ...topicRehearsal(), topicStep, rhythmDemo: true }
  for (const [, speaker, text] of conversation.slice(1, topicStep + 1)) {
    const row = { text, speaker }
    const ref = live.records.push(row) - 1
    const turn = literalTurn(live, row, ref)
    if (turn) {
      live.outline = identifyTopics(turn.outline, live.outline)
      live.sources = turn.sources
    }
  }
  return live
}

// Offline design probes. Run with node scripts/replay-visual-engine.mjs.
// Print the current behavior without treating today's limitations as test expectations.
import { literalTurn, topicStructure } from '../src/topicFlow.js'
import { reportSource } from '../src/ai.js'
import { stageView } from '../src/editorial.js'
import interview from '../src/interview.json' with { type: 'json' }
import { chartTurn, liveMap } from '../src/live.js'
import { cueList, findCorrections, reviewFor } from '../src/playbook.js'
import { storyFor } from '../src/story.js'

globalThis.fetch = async () => {
  throw Error('离线回放不访问网络')
}

function revisit() {
  const title = '出行观察'
  const topics = [
    '公交客流',
    '地铁客流',
    '骑行人数',
    '步行人数',
    '轮渡客流',
    '出租客流',
    '班车客流',
    '站台客流',
  ]
  const records = topics.map((label) => ({ text: label + '，周一10人，周二16人，周三23人。' }))
  records.push({ text: '公交客流，周四40人，周五50人，周六60人。' })
  const state = records.reduce(
    (prior, r, i) => {
      if (!chartTurn(r.text)) throw Error('样本不再满足本地图表条件，请核对输入')
      return literalTurn(prior, r, i)
    },
    { outline: [] },
  )
  const { outline, sources } = state
  const view = stageView({ title, records, outline, sources, overview: false, autoArt: false })
  const pages = Array.from({ length: Math.ceil(outline.length / 4) }, (_, page) =>
    liveMap({ ...view, page })
      .filter((n) => n.kind === 'branch')
      .map((n) => n.label),
  )
  console.log('八个话题后回到公交客流', { pages, sources: sources.公交客流, emphasis: view.emphasis })
}

function emergingTopic() {
  const labels = ['乐队演出', '摊位安排', '饮水点', '志愿者', '停车位', '散场时间', '末班车', '出口照明']
  const outline = labels.map((label) => ({ label, points: [] }))
  const records = [
    '我们得考虑安全离场。',
    '安全离场关系到每一位游客。',
    '安全离场这一点很关键。',
    '我还是想聊安全离场。',
  ].map((text) => ({ text, speaker: '季林' }))
  const before = topicStructure({ outline, records })
  records.push({ text: '散场时间、末班车和出口照明，统一归到安全离场。' })
  const after = topicStructure({ outline, records })
  console.log('八个分点之后出现新焦点', {
    焦点: before.focus,
    分组前: before.groups.length,
    分组后: after.groups.map((g) => [g.label, ...g.children.map((i) => outline[i].label)]),
  })
}

function interviewChoice() {
  const { title, rows: records } = reportSource(null, interview.transcript)
  const live = { title, records, outline: [] }
  const index = interview.transcript.findIndex((r) => r.node === 'chart')
  if (index < 0) throw Error('访谈样本中找不到用时对比')
  const relevant = (cards) =>
    cards.filter((c) => c.kind !== 'atlas' && c.indices?.includes(index)).map((c) => c.kind)
  console.log('访谈样本', records[index].at, records[index].text)
  for (const mode of ['auto', 'interview', 'talk']) {
    const { deck } = cueList(records, live, true, [], mode)
    const story = storyFor(deck, live, mode, [], findCorrections(records))
    console.log(mode, { 候选: relevant(deck), 一键编排: relevant(story) })
  }
}

function corrections() {
  const records = [
    '因为末班车提前了，所以演出要早点结束。',
    '首先打开出口，然后引导游客，最后清点人数。',
    '以前两小时，这次三十分钟。',
    '预计接驳人数是100人。',
    '刚才说错了，是10人。',
  ].map((text) => ({ text, speaker: '季林' }))
  const live = { title: '夜市', records, outline: [], autoArt: false }
  const { deck } = cueList(records, live, true)
  const checks = findCorrections(records)
  console.log(
    '关系与更正',
    deck.map((c) => [c.indices, c.kind, reviewFor(c, live, checks)?.reason || '']),
  )
}

revisit()
emergingTopic()
interviewChoice()
corrections()

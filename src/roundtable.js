import { artworks } from './art.js'
export function roundtable(mode) {
  if (mode === 'talk' || mode === 'interview') return rehearsal(mode)
  const records = [
    ['00:10', '主持人', '辩题：滨水步道应该延长开放吗？'],
    ['00:22', '正方一辩', '延长开放能让晚班居民也有散步的机会。'],
    ['00:39', '反方一辩', '沿岸有居民区，夜间噪声会影响休息。'],
    ['00:45', '许言', '因为游客集中在东门，所以入口开始排队。'],
    ['00:55', '许言', '首先统计客流，然后开放西门，最后分流引导。'],
    ['01:10', '许言', '以前平均要等三十分钟，这次只要十分钟。'],
    ['01:15', '主持人', '夜间照明该怎么安排？'],
    ['01:19', '周宁', '沿河用低位灯，住宅附近保留安静区。'],
    ['01:28', '许言', '照明预算一百万元。'],
    ['01:31', '许言', '不对，刚才说错了，照明预算是十万元。'],
  ].map(([at, speaker, text]) => ({ at, speaker, text }))
  return {
    title: '滨水步道夜谈',
    sampleMode: mode || 'debate',
    subtitle: '现场编排 · 虚构示例',
    speech: 'local',
    writer: 'local',
    saving: false,
    showcase: true,
    cover: artworks.find((a) => a.id === 'river').src,
    autoArt: false,
    sceneMode: mode || 'debate',
    ...(mode === 'brainstorm' ? { demoWall: true } : {}),
    records,
    outline: [
      { label: '开放时间', points: ['晚班居民也能散步', '居民担心夜间噪声'], pointSources: [1, 2] },
      { label: '入口分流', points: ['游客集中在东门', '增开西门疏导客流'] },
      { label: '等候时间', points: ['以前 三十分钟', '这次 十分钟'] },
      { label: '照明', points: ['沿河使用低位灯', '住宅附近保留安静区'] },
    ],
    sources: { 开放时间: [1, 2], 入口分流: [3, 4], 等候时间: [5], 照明: [6, 7] },
  }
}

function rehearsal(mode) {
  const talk = mode === 'talk'
  const script = talk
    ? [
        ['春日骑行', '春天一到，河边骑自行车的人多了。'],
        ['入园人数', '入园人数：周一 320人，周二 480人，周三 405人，周四 620人，周五 780人。'],
        ['出行占比', '出行占比：步行 48%，骑行 32%，公交 20%。'],
        ['入口分流', '首先打开西门，然后增设路标，最后分流骑行者。'],
        ['下一步', '让河岸的每一段路，都适合慢慢走。'],
      ]
    : [
        ['夜间骑行', '为什么选择在晚上骑车？', '许言', '等我下班时，城市最热的那几个小时已经过去了。'],
        ['骑行体验', '沿河骑行，哪段路最让你难忘？', '周宁', '穿过老桥就是芦苇荡，能听到风从身边经过。'],
        ['路口照明', '夜里最担心的是什么？', '许言', '骑到岔路口时，灯太亮反而看不清路面的高差。'],
        ['改造建议', '你会先改哪里？', '周宁', '我想把桥下的坡道修平，让推童车的人也能走。'],
      ]
  const records = [],
    outline = [],
    sources = {}
  for (const [label, line, guest, answer] of script) {
    const push = (speaker, text) =>
      records.push({
        text,
        speaker,
        at:
          '0' + Math.floor(records.length / 4) + ':' + String((records.length % 4) * 15 + 5).padStart(2, '0'),
      })
    const start = records.length
    push(talk ? '林溪' : '主持人', line)
    if (!talk) push(guest, answer)
    outline.push({
      label,
      points: !talk
        ? [line, answer]
        : line.includes('：')
          ? line.split('：')[1].replace(/。$/, '').split('，')
          : [line],
      ...(!talk ? { pointSources: [start, start + 1] } : {}),
    })
    sources[label] = talk ? [start] : [start, start + 1]
  }
  return {
    title: talk ? '河岸公园的春天' : '夜骑的人',
    sampleMode: mode,
    subtitle: '现场编排 · 虚构示例',
    speech: 'local',
    writer: 'local',
    saving: false,
    showcase: true,
    cover: artworks.find((a) => a.id === (talk ? 'river' : 'bike')).src,
    autoArt: talk,
    sceneMode: mode,
    previewRoute: talk,
    records,
    outline,
    sources,
  }
}

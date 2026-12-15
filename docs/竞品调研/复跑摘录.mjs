// 从项目根目录执行 node docs/竞品调研/复跑摘录.mjs 。只调用本地摘录，禁止网络回退。
import { textCanvas } from '../../src/launch.js'
import { stageView } from '../../src/editorial.js'
import { createShadow } from '../../src/engine/adapters.js'
import { projectStage } from '../../src/engine/project.js'
import { audienceMap } from '../../src/engine/audienceMap.js'
import { planField } from '../../src/engine/plan.js'
import { writeFileSync } from 'node:fs'
const lines = [
  '青禾书展有两个备选场地，甲馆可坐三百人，乙馆可坐两百人。现在只讨论容量，暂不决定去哪个馆。',
  '最新决定，周六只在乙馆做内部试展，乙馆有280个座位。甲馆有300个座位。正式书展的场地仍未确定。',
  '这里再更正一次，甲馆可用座位由300个改为260个，乙馆仍有280个。取消周六的试展，两个馆都还没签约。',
]
const results = []
for (let i = 1; i <= lines.length; i++) {
  const text = lines.slice(0, i).join('\n')
  const args = { text, writer: 'excerpt', title: '青禾书展' }
  const data = await textCanvas(args, () => {
    throw Error('不允许联网')
  })
  const journal = createShadow('bookfair')
  journal.sync(data.records)
  const { graph } = projectStage(
    stageView({ ...data, id: 'bookfair', writer: 'excerpt', threadMode: true }),
    journal,
    {},
  )
  const payload = audienceMap({ infinite: { graph: planField(graph).graph } })
  results.push({
    phoneLabels: payload?.nodes.map((n) => n.label),
    input: lines[i - 1],
    outline: data.outline,
    sources: data.sources,
    publicGraph: graph.branches.map((b) => [b.label, ...b.groups.flatMap((g) => g.items.map((p) => p.text))]),
  })
}
const json =
  JSON.stringify(
    { mode: '每次从空画布粘贴前 N 条，原文摘录模式。只读公开图数据，不含实际屏幕绘制。', results },
    null,
    2,
  ) + '\n'
if (process.argv.includes('--save')) writeFileSync(new URL('./摘录记录.json', import.meta.url), json)
else process.stdout.write(json)

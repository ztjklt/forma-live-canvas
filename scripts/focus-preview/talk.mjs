// Authored example for the existing recording, in seconds from the first word.
// A topic can be a peer, be part of a larger idea and take part in a sequence.
// A relation never owns the page or determines how that page is rendered.
export const talk = {
  title: '无聊与灵感',
  by: 'Manoush Zomorodi',
  cores: ['attention', 'imagination', 'week'],
  relations: [
    { kind: 'parallel', ids: ['attention', 'imagination'], label: '空闲时间的两种去向' },
    { kind: 'question', ids: ['attention', 'week', 'imagination'], label: '少看手机，会多出思考的时间吗？' },
    { kind: 'contains', ids: ['week', 'pocket', 'remove'] },
    { kind: 'sequence', ids: ['pocket', 'remove'] },
    { kind: 'parallel', ids: ['minutes', 'feedback'], label: '挑战周的两种结果' },
    { kind: 'measure', ids: ['week', 'minutes', 'attention'] },
    { kind: 'report', ids: ['week', 'feedback', 'imagination'] },
    { kind: 'return', ids: ['imagination', 'outro'] },
  ],
  pages: [
    {
      id: 'attention',
      kind: 'vignette',
      label: '空闲去哪儿了',
      section: '日常',
      headline: ['连等一杯咖啡的时间，', '也给了手机。'],
      body: ['等拿铁时，看看新闻。', '坐上沙发，更新日历。'],
      clips: [[133.57, 144.99]],
    },
    {
      id: 'imagination',
      kind: 'idea',
      label: '思绪漫游',
      section: '联想',
      headline: ['当思绪自由游走，', '想法之间有了新的联系。'],
      steps: ['做白日梦', '任思绪飘荡', '产生新联想'],
      clips: [[201.12, 214.07]],
    },
    {
      id: 'week',
      kind: 'pair',
      label: '听众挑战周',
      section: '行动',
      headline: '挑战周里的两项任务',
      tasks: [
        { id: 'pocket', day: '第一天', title: '把手机放进口袋', body: '让它离开手，试着少看几次。' },
        { id: 'remove', day: '第三天', title: '删掉最着迷的应用', body: '只试一天，看看自己有什么感觉。' },
      ],
      clips: [
        [464.55, 474.65],
        [647.93, 661.48],
      ],
    },
    {
      id: 'minutes',
      kind: 'duration',
      label: '手机使用时间',
      section: '使用记录',
      headline: '平均每天少用手机',
      before: 120,
      after: 114,
      unit: '分钟',
      clips: [[747.63, 758.21]],
    },
    {
      id: 'feedback',
      kind: 'share',
      label: '思考时间',
      section: '参与者反馈',
      headline: ['的参与者说，', '自己有更多时间思考。'],
      percent: 70,
      less: 90,
      clips: [[846.98, 861.19]],
    },
    {
      id: 'outro',
      kind: 'quote',
      label: '看看窗外',
      section: '尾声',
      headline: '放松一下，看看窗外。',
      clips: [[918.13, 928.56]],
    },
  ],
}
export function validate(t) {
  const ids = t.pages.flatMap((p) => [p.id, ...(p.tasks || []).map((q) => q.id)])
  if (new Set(ids).size !== ids.length) throw Error('Duplicate topic')
  for (const id of [...t.cores, ...t.relations.flatMap((e) => e.ids)]) {
    if (!ids.includes(id)) throw Error('Missing topic ' + id)
  }
  for (const page of t.pages) {
    if (!page.clips.length || page.clips.some(([a, b]) => !(a >= 0 && b > a)))
      throw Error('Invalid cue ' + page.id)
    if (
      page.kind === 'duration' &&
      !(Number.isInteger(page.before) && page.before > page.after && page.after >= 0)
    )
      throw Error('Invalid comparison')
    if (page.kind === 'share' && !(page.percent >= 0 && page.percent <= 100)) throw Error('Invalid share')
  }
}

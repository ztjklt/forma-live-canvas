import React from 'react'
import './review.css'

export function EnginePanel({
  mode,
  change,
  projection,
  rows,
  actions,
  decide,
  showRecord,
  decision,
  art,
  tools,
}) {
  const graph = projection?.knowledge
  const names = new Map(graph?.nodes.map((n) => [n.id, n.label]))
  const edges = [
    ...(graph?.pending || []),
    ...(graph?.edges || []).slice().reverse(),
    ...(projection?.references || []),
  ]
  const pinned = new Set()
  for (const a of actions || []) {
    if (a.op === 'pin') pinned.add(a.target)
    if (a.op === 'unpin') pinned.delete(a.target)
  }
  const focus = graph?.nodes.find((n) => n.id === graph.activeId)
  const primary = focus?.owner || focus?.id
  return (
    <section className="engine-review" aria-label="视觉引擎">
      <label>
        视觉引擎
        <select aria-label="视觉引擎模式" value={mode} onChange={(e) => change(e.target.value)}>
          <option value="legacy">原版</option>
          <option value="shadow">并行核对</option>
          <option value="preview">讲者预览</option>
          <option value="on">本场双屏试用</option>
        </select>
      </label>
      {mode === 'preview' && <p>独立投影仍显示原版。预览期间暂停自动生图。</p>}
      {projection?.failed && <p role="alert">整理中断，已暂停发布。请核对原文或回到原版。</p>}
      {graph && tools}
      {graph && (
        <details>
          <summary>
            查看依据 · {graph.edges.length} 条关系
            {projection.references?.length ? ' · ' + projection.references.length + ' 处同词回访' : ''}
            {graph.pending.length ? ' · ' + graph.pending.length + ' 待核' : ''}
            {graph.formulas?.length ? ' · ' + graph.formulas.length + ' 条公式' : ''}
            {graph.pendingFormulas?.length ? ' · ' + graph.pendingFormulas.length + ' 条算式待核' : ''}
          </summary>
          {decision && <p>{decision}</p>}
          {[...(graph.formulas || []), ...(graph.pendingFormulas || [])].map(
            ({ id, reason, refs, confirmedByWriter }, pos) => {
              const ref = refs[0]
              const index = rows.findIndex((r) => r.sourceId === ref.sourceId && r.revision === ref.revision)
              if (index < 0) return null
              return (
                <div key={id || 'hold-' + pos}>
                  <strong>{names.get(id) || '公式待核'}</strong>
                  <p>
                    {reason}
                    {confirmedByWriter ? ' · DeepSeek 已定位原话' : ''}
                  </p>
                  <button onClick={() => showRecord(index)}>核对原话 {index + 1}</button>
                </div>
              )
            },
          )}
          {graph.nodes
            .filter((n) => n.core && n.coverage)
            .map((n) => (
              <p key={n.id}>
                {n.label} · {n.coverage.points} 个不同要点，讲述约 {Math.round(n.coverage.ms / 1000)} 秒
                {n.coverage.returns ? '，分段回访 ' + n.coverage.returns + ' 次' : ''}
              </p>
            ))}
          {art?.reason && (
            <p>
              {art.reason} · 剩余 {art.remaining ?? 0} 次
            </p>
          )}
          {primary && (
            <p>
              {names.get(primary)}{' '}
              <button
                onClick={() =>
                  decide([...actions, { op: pinned.has(primary) ? 'unpin' : 'pin', target: primary }])
                }
              >
                {pinned.has(primary) ? '解除重点' : '保留重点'}
              </button>
            </p>
          )}
          {edges.map((e) => {
            const indices = e.refs.map((r) =>
              rows.findIndex((row) => row.sourceId === r.sourceId && r.revision === row.revision),
            )
            const pick = (op) => decide([...actions, { op, id: e.id, refs: e.refs }])
            return (
              <div key={e.id}>
                <strong>
                  {names.get(e.from)} · {e.label} · {names.get(e.to)}
                </strong>
                {indices.map((i, j) =>
                  i < 0 ? null : (
                    <button
                      key={j}
                      title={rows[i].text.slice(e.refs[j].start, e.refs[j].end)}
                      onClick={() => showRecord(i)}
                    >
                      原话 {i + 1}
                    </button>
                  ),
                )}
                {e.status === 'pending' && <button onClick={() => pick('confirm')}>确认关系</button>}
                <button onClick={() => pick('reject')}>否决</button>
              </div>
            )
          })}
          {!!graph.rejected.length && <p>未采用 {graph.rejected.length} 条判断，原话仍保留在现场记录。</p>}
          {!!actions.length && <button onClick={() => decide(actions.slice(0, -1))}>撤销上次判断</button>}
        </details>
      )}
    </section>
  )
}

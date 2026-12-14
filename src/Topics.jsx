import React, { useState, useMemo, useEffect, useRef } from 'react'
import { ChevronLeft, ChevronRight, X, RotateCcw, Check, Pin } from 'lucide-react'
import { tunedTopics, topicRules } from './emphasis.js'
import { MapProof } from './StageCard.jsx'
import './topics.css'

export function Topics({ live, visuals, rules, close, save }) {
  const [edits, change] = useState(() =>
    Object.fromEntries((rules || []).map((r) => [r.label, { mode: r.mode, text: r.aliases.join('、') }])),
  )
  const pages = Math.ceil(live.outline.length / 4)
  const [page, flip] = useState(live.page || 0)
  const start = page * 4
  const slice = live.outline.slice(start, start + 4)
  const dialog = useRef(null)
  const config = useMemo(
    () =>
      topicRules(
        Object.entries(edits).map(([label, r]) => ({
          label,
          mode: r.mode,
          aliases: r.text?.split(/[，,、;；]/u),
        })),
      ),
    [edits],
  )
  const emphasis = useMemo(
    () => tunedTopics(live.outline, live.records, config),
    [live.outline, live.records, config],
  )
  const frame = { live: { ...live, page, emphasis }, visuals, focus: 'root', positions: {} }
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className="topic-panel"
      aria-label="调整画布重点"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close()
      }}
    >
      <header>
        <h2>画布重点</h2>
        <button onClick={close} aria-label="关闭画布重点">
          <X size={19} />
        </button>
      </header>
      <div className="tp-body">
        <div>
          <section className="tp-map">
            <MapProof surface frame={frame} />
          </section>
          <div className="tp-info">
            <span>全景预览 · 默认布局</span>
            {pages > 1 && (
              <>
                <button aria-label="上一页话题" disabled={!page} onClick={() => flip(page - 1)}>
                  <ChevronLeft size={17} />
                </button>
                {page + 1} / {pages}
                <button aria-label="下一页话题" disabled={page >= pages - 1} onClick={() => flip(page + 1)}>
                  <ChevronRight size={17} />
                </button>
              </>
            )}
          </div>
        </div>
        <div className="tp-list">
          {slice.map(({ label }) => {
            const rule = edits[label] || {}
            const active = emphasis[label]
            const edit = (patch) => change({ ...edits, [label]: { ...rule, ...patch } })
            return (
              <section key={label}>
                <div>
                  <strong>{label}</strong>
                  {active?.pinned ? (
                    <small>
                      <Pin size={12} />
                      讲者指定
                    </small>
                  ) : (
                    !!active?.level && (
                      <small>
                        {active.term === label ? '' : active.term + ' · '}
                        {active.count} 段
                      </small>
                    )
                  )}
                  <div className="tp-switch">
                    {Object.entries({ auto: '自动', pin: '突出', mute: '普通' }).map(([id, title]) => (
                      <button
                        key={id}
                        aria-label={title + ' · ' + label}
                        aria-pressed={(rule.mode || 'auto') === id}
                        onClick={() => edit({ mode: id })}
                      >
                        {title}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  aria-label={label + '的别称'}
                  maxLength={96}
                  value={rule.text || ''}
                  placeholder="合并计数的别称，用顿号隔开"
                  onChange={(e) => edit({ text: e.target.value })}
                />
              </section>
            )
          })}
        </div>
      </div>
      <p>每个话题可加 6 个别称，每个 2–16 字。同一段只计一次。选择「普通」可取消自动放大。</p>
      <footer>
        <button onClick={() => change({})}>
          <RotateCcw size={14} />
          全部还原
        </button>
        <span>已锁定的投影保持原样</span>
        <button onClick={() => save(config)}>
          <Check size={16} />
          应用到画布
        </button>
      </footer>
    </dialog>
  )
}

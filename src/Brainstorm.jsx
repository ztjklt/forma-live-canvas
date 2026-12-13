import { styleTokens } from './visualSystem.js'
import React, { useState, useEffect, useMemo, useRef, useId } from 'react'
import { ArrowRight, X, StickyNote, Vote, Search } from 'lucide-react'
import { brainstormSources, checkNote, brainstormCard, brainstormFrame, pollIdeas } from './brainstorm.js'
import './brainstorm.css'

const compact = [
  [20, 2.55],
  [30, 2.25],
  [44, 1.98],
  [60, 1.72],
]
const noteSizes = {
  2: [
    [40, 3.7],
    [60, 3.1],
  ],
  3: [
    [42, 2.92],
    [60, 2.48],
  ],
  4: [
    [28, 2.95],
    [42, 2.5],
    [60, 2.13],
  ],
  5: compact,
  6: compact,
}

export function BrainstormScene({ scene }) {
  const { label, items } = scene
  const columns = items.length === 2 || items.length === 4 ? 2 : 3
  const groups = [...new Set(items.map((n) => n.group))]
  const grouped = groups.length > 1 || groups[0] !== '未分类'
  // A shared type size keeps short and long contributions equally prominent.
  const longest = Math.max(...items.map((n) => Array.from(n.text).length))
  const stacked =
    columns === 3 &&
    grouped &&
    items.some(({ group, speaker, at, audience }) => {
      const name = audience ? '观众投稿' : speaker || ''
      return Array.from(group + name).length + (at ? at.length * 0.6 : 0) > 14
    })
  const font = (noteSizes[items.length] || compact).find(([limit]) => longest <= limit)?.[1] || 1.72
  return (
    <div className="bs-wall" style={{ '--cols': columns, '--note-size': font + 'cqw' }}>
      <div className="bs-wall-title">
        <h2 style={{ fontSize: Array.from(label).length > 15 ? '3.1cqw' : '4.15cqw' }}>{label}</h2>
        <span>
          <StickyNote />
          {items.length} 张便签
        </span>
      </div>
      <div className="bs-papers" data-count={items.length} data-stacked={stacked}>
        {items.map((note, i) => (
          <div key={i} className="bs-paper" data-tone={groups.indexOf(note.group)}>
            <div className="bs-line">
              {grouped && <strong>{note.group}</strong>}
              <span>{note.audience ? '观众投稿' : note.speaker}</span>
              {note.at && <time>{note.at}</time>}
            </div>
            <p>{note.text}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

export function BrainstormPicker({
  records,
  example = false,
  ideas = [],
  theme = 'studio',
  showNames = true,
  select,
  close,
  addIdeas,
}) {
  const dialog = useRef(null)
  const groups = useId()
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])
  const [label, rename] = useState(example ? '怎样让夜行更舒适？' : '')
  const [drafts, change] = useState(() => {
    if (!example) return []
    const rows = brainstormSources(records)
    return [
      [1, '开放时间'],
      [2, '开放时间'],
      [4, '客流'],
      [7, '照明'],
    ].flatMap(([index, group]) => {
      const row = rows.find((r) => r.index === index)
      return row ? [{ ...row, original: row.text, group }] : []
    })
  })
  const [query, search] = useState('')
  const [filter, choose] = useState('全部')
  const sources = useMemo(() => brainstormSources(records, ideas), [records, ideas])
  const visible = sources.filter((n) => {
    if (filter !== '全部' && filter !== (n.ideaId ? '投稿' : '发言')) return false
    return [n.speaker, n.text, n.at].some((s) => s?.includes(query.trim()))
  })
  const notes = drafts.map((d) => checkNote(sources, d))
  const card = brainstormCard(label, notes)
  const options = pollIdeas(notes, ideas)
  const names = [...new Set(drafts.map((d) => d.group.trim()).filter(Boolean))]
  const remove = (key) => change((old) => old.filter((d) => d.key !== key))
  const edit = (key, patch) => change((old) => old.map((d) => (d.key === key ? { ...d, ...patch } : d)))
  return (
    <dialog
      ref={dialog}
      className="bs-picker"
      aria-label="头脑风暴"
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close()
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="bs-head">
        <StickyNote size={20} />
        <h2>头脑风暴</h2>
        <button onClick={close} aria-label="关闭头脑风暴">
          <X size={18} />
        </button>
      </div>
      <div className="bs-work">
        <div className="bs-pool">
          <div className="bs-search">
            <Search size={16} />
            <input
              type="search"
              aria-label="搜索发言和投稿"
              placeholder="搜索发言人或原话"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <div className="bs-tabs">
            {['全部', '发言', '投稿'].map((t) => (
              <button key={t} aria-pressed={filter === t} onClick={() => choose(t)}>
                {t}
              </button>
            ))}
          </div>
          <div className="bs-options">
            {visible.map((n) => {
              const checked = drafts.some((d) => d.key === n.key)
              return (
                <label key={n.key} data-selected={checked}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && drafts.length >= 6}
                    onChange={() =>
                      checked
                        ? remove(n.key)
                        : change((old) => [...old, { ...n, original: n.text, group: n.group || '' }])
                    }
                  />
                  <span>
                    <small>
                      {n.ideaId
                        ? ['观众投稿', n.group].filter(Boolean).join(' · ')
                        : [n.speaker || '发言', n.at].filter(Boolean).join(' · ')}
                    </small>
                    {n.text}
                  </span>
                </label>
              )
            })}
            {!visible.length && (
              <p>{sources.length ? '没有匹配的内容。' : '收到定稿或观众投稿后，就可以选取便签。'}</p>
            )}
          </div>
        </div>
        <div className="bs-draft">
          <input
            className="bs-title"
            aria-label="便签主题"
            maxLength={20}
            value={label}
            onChange={(e) => rename(e.target.value)}
            placeholder="输入便签主题（选填）"
          />
          <div className="bs-preview">
            {card ? (
              <div {...styleTokens(theme)} className={'sf-stage sf-' + theme + ' sf-brainstorm'}>
                <div className="sf-inner">
                  <BrainstormScene scene={brainstormFrame(card, showNames)} />
                </div>
              </div>
            ) : (
              <div className="bs-empty">
                <StickyNote size={30} />
                <b>{notes.some((n) => n.error) ? '请核对摘选内容' : '选择 2 至 6 条发言或投稿'}</b>
                <span>只展示选中的原话，确认后才会上屏。</span>
              </div>
            )}
          </div>
          <datalist id={groups}>
            {names.map((group) => (
              <option key={group} value={group} />
            ))}
          </datalist>
          {drafts.length > 0 && <p>同名分组会排在一起。可删去首尾，保留连续原话。</p>}
          <div className="bs-edits">
            {drafts.map((d, i) => (
              <div className="bs-edit" key={d.key}>
                <textarea
                  aria-label={'便签 ' + (i + 1) + ' 原话'}
                  value={d.text}
                  rows={2}
                  onChange={(e) => edit(d.key, { text: e.target.value })}
                />
                <input
                  aria-label={'便签 ' + (i + 1) + ' 分组'}
                  placeholder="未分类"
                  list={groups}
                  maxLength={8}
                  value={d.group}
                  onChange={(e) => edit(d.key, { group: e.target.value })}
                />
                <button aria-label={'移除便签 ' + (i + 1)} onClick={() => remove(d.key)}>
                  <X size={16} />
                </button>
                {notes[i].error && <small role="alert">{notes[i].error}</small>}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="bs-foot">
        <span aria-live="polite">已选 {drafts.length} / 6</span>
        {addIdeas && (
          <button
            disabled={!options.length || notes.some((n) => n.error)}
            onClick={() => addIdeas(options)}
            title="已有投稿不重复添加"
          >
            <Vote size={16} />
            把所选发言加入投票备选
          </button>
        )}
        <button className="bs-confirm" disabled={!card} onClick={() => select(card)}>
          选入预览
          <ArrowRight size={16} />
        </button>
      </div>
    </dialog>
  )
}

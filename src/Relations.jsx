import { styleTokens } from './visualSystem.js'
import React, { useState, useRef, useEffect } from 'react'
import { ArrowRight, MessagesSquare, X } from 'lucide-react'
import { Phrasing } from './Interview.jsx'
import { relationRows, relationFrame, debateCard, relationNames } from './relations.js'
import { quoteLimit } from './interview.js'
import './relations.css'

const size = (text) => Array.from(text).length
function Credit({ row }) {
  return (
    <span className="rl-credit">
      {row.speaker && <span>{row.speaker}</span>}
      {row.at && <time>{row.at}</time>}
    </span>
  )
}

function splitSize(longest) {
  if (longest > 48) return 2.62
  if (longest > 30) return 3.05
  if (longest > 18) return 3.55
  return longest > 10 ? 3.95 : 5.15
}

// Two clauses fit these 40cqw columns best when the line breaks at the comma.
function Statement({ text, font }) {
  const parts = text.split(/(?<=[，；。])/u)
  if (parts.length === 2 && parts.every((t) => size(t) * font <= 40))
    return parts.map((part, i) => (
      <span className="rl-clause" key={i}>
        {part}
      </span>
    ))
  return size(text) <= 30 ? <Phrasing text={text} /> : text
}

export function RelationScene({ scene }) {
  const { kind, label, items } = scene
  const flow = kind === 'timeline' || kind === 'steps'
  const debate = kind === 'debate'
  const longest = Math.max(...items.map((i) => size(i.text)))
  const flowSize = items.length === 4 ? (longest > 16 ? 2.65 : 3.4) : longest > 16 ? 3.15 : 3.95
  const font = flow ? flowSize : splitSize(longest)
  const titleSize = size(label) > 20 ? 3.68 : size(label) > 14 ? 4.27 : 5.32
  return (
    <div className="rl-screen" style={{ '--rl-size': font + 'cqw' }}>
      {debate && (
        <div className="rl-meta">
          <strong>
            <MessagesSquare />
            {relationNames[kind]}
          </strong>
          <span>双方陈述 · 证据待核实</span>
        </div>
      )}
      <div className="sf-heading">
        <h2 style={{ fontSize: titleSize + 'cqw' }}>
          <Phrasing text={label} />
        </h2>
        {!debate && <Credit row={scene} />}
      </div>
      {flow ? (
        <div className="rl-flow">
          {items.map(({ tag, text }, i) => (
            <div key={i}>
              <div className="rl-track">
                <strong>{tag}</strong>
              </div>
              <p>{longest <= 16 ? <Phrasing text={text} /> : text}</p>
            </div>
          ))}
        </div>
      ) : (
        <div className="rl-split">
          {items.map((item, i) => {
            const joined = debate && item.speaker?.startsWith(item.tag)
            return (
              <div className="rl-side" key={i}>
                <div>
                  <strong>{joined ? item.speaker : item.tag}</strong>
                  {debate && <Credit row={joined ? { at: item.at } : item} />}
                </div>
                <p>
                  <Statement text={item.text} font={font} />
                </p>
              </div>
            )
          })}
          {kind === 'cause' && <ArrowRight className="rl-link" />}
        </div>
      )}
    </div>
  )
}

export function DebatePicker({ records, select, close, theme = 'studio', showNames = true }) {
  const dialog = useRef(null)
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])
  const rows = relationRows(records)
  const choices = rows.filter((r) => !r.title)
  const motion = rows.findLast((r) => r.title)
  const [label, rename] = useState(() => motion?.title || '')
  const [picked, pick] = useState([null, null])
  // Keep a selection tied to its source, including after the transcript changes.
  const pair = picked.map((choice) => {
    const row = choices.find((r) => r.index === choice?.index)
    return row && row.text === choice.source && row.text.includes(choice.text.trim())
      ? { ...row, text: choice.text.trim() }
      : null
  })
  const card = debateCard(pair[0], pair[1], label, label === motion?.title ? motion.index : undefined)
  return (
    <dialog
      className="rl-picker"
      ref={dialog}
      aria-label="配对双方原话"
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close()
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="rl-picker-head">
        <h2>配对双方原话</h2>
        <button aria-label="关闭配对" onClick={close}>
          <X size={19} />
        </button>
      </div>
      <div className="rl-body">
        <div className="rl-fields">
          <label>
            辩题
            <input
              value={label}
              maxLength={36}
              onChange={(e) => rename(e.target.value)}
              placeholder="输入本场辩题，最多 36 字"
            />
          </label>
          {['正方', '反方'].map((tag, i) => {
            const choice = picked[i]
            const set = (v) => pick((old) => old.map((r, j) => (i === j ? v : r)))
            return (
              <div key={tag}>
                <label>
                  {tag}
                  <select
                    value={choice?.index ?? ''}
                    onChange={(e) => {
                      const row = choices.find((r) => String(r.index) === e.target.value)
                      set(row ? { index: row.index, source: row.text, text: row.text } : null)
                    }}
                  >
                    <option value="">选择一段定稿</option>
                    {choices.map((r) => (
                      <option
                        key={r.index}
                        value={r.index}
                        disabled={picked[1 - i]?.index === r.index || (r.side && r.side !== tag)}
                      >
                        {[r.at, r.speaker, r.text].filter(Boolean).join(' · ')}
                      </option>
                    ))}
                  </select>
                </label>
                {choice && (
                  <>
                    <textarea
                      aria-label={tag + '原文摘选'}
                      value={choice.text}
                      rows={2}
                      onChange={(e) => set({ ...choice, text: e.target.value })}
                    />
                    {(!pair[i] || !pair[i].text || size(pair[i].text) > quoteLimit) && (
                      <small role="alert">
                        请保留不超过 {quoteLimit} 字的连续原话。原文如有更正，请重新选择。
                      </small>
                    )}
                  </>
                )}
              </div>
            )
          })}
        </div>
        {card ? (
          <div className="rl-preview">
            <div {...styleTokens(theme)} className={'sf-stage sf-' + theme + ' sf-debate'}>
              <div className="sf-inner">
                <RelationScene scene={relationFrame(card, showNames)} />
              </div>
            </div>
          </div>
        ) : (
          <div className="rl-preview rl-empty">
            <MessagesSquare size={30} strokeWidth={1.5} />
            <strong>双方原话预览</strong>
            <span>选好正反方发言后，在这里核对画面</span>
          </div>
        )}
      </div>
      <div className="rl-picker-foot">
        <span>
          {choices.length < 2 ? '至少需要两段完整发言。' : '请核对立场和原话，选入预览后再确认上屏。'}
        </span>
        <button disabled={!card} onClick={() => select(card)}>
          选入预览
          <ArrowRight size={16} />
        </button>
      </div>
    </dialog>
  )
}

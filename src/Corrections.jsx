import React, { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Scissors, Search, Pencil, ChevronUp, ChevronDown } from 'lucide-react'
import { splitAt, reviewMatches } from './corrections.js'
import './corrections.css'

export function Corrections({ rows, draft, change, save, blocked, highlight, compact = false }) {
  const input = useRef()
  const [notice, setNotice] = useState('')
  const original = rows[draft.index]
  const names = [...new Set(rows.map((r) => r.speaker).filter(Boolean))]
  const count = rows.filter((r) => r.speaker === original.speaker).length
  const split = typeof draft.second === 'string'
  const update = (patch) => {
    setNotice('')
    change({ ...draft, ...patch })
  }
  useEffect(() => {
    if (highlight) {
      input.current.focus({ preventScroll: true })
      input.current.setSelectionRange(...highlight)
    }
  }, [highlight])
  useEffect(() => {
    input.current?.closest('.correct-row')?.scrollIntoView({ block: 'nearest' })
  }, [split])
  function divide() {
    const parts = splitAt(draft.text, input.current.selectionStart)
    if (!parts) {
      setNotice('请先把光标放到两位发言人交接的位置。')
      input.current.focus()
      return
    }
    update({ ...parts, nextSpeaker: '' })
  }
  const changed = split || draft.speaker.trim() !== (original.speaker || '') || draft.text !== original.text
  function commit() {
    if (blocked || !changed) return
    try {
      save()
    } catch (e) {
      setNotice(e.message)
    }
  }
  return (
    <div
      className="correct-row transcript-correction"
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return event.stopPropagation()
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault()
          commit()
        }
        if (event.key === 'Escape') {
          event.stopPropagation()
          if (!changed) change(null)
          else setNotice('校对尚未保存，可点取消放弃修改。')
        }
      }}
    >
      <header>
        校对第 {draft.index + 1} 段{' '}
        <time>
          {original.at}
          {original.to && ' – ' + original.to}
        </time>
      </header>
      {!compact && (
        <>
          <datalist id="transcript-speakers">
            {names.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <input
            aria-label="发言人"
            list="transcript-speakers"
            maxLength={24}
            placeholder="发言人"
            value={draft.speaker}
            onChange={(e) => update({ speaker: e.target.value })}
          />
          {!!original.speaker && count > 1 && (
            <label className="rename-all">
              <input
                type="checkbox"
                checked={!!draft.all}
                onChange={(e) => update({ all: e.target.checked })}
              />
              整场改名 · {original.speaker} 的 {count} 段
            </label>
          )}
        </>
      )}
      <textarea
        data-initial-focus={compact || undefined}
        ref={input}
        aria-label="校对发言"
        rows={compact || split ? 3 : 5}
        value={draft.text}
        onChange={(e) => update({ text: e.target.value })}
      />
      {compact ? null : split ? (
        <>
          <input
            aria-label="第二位发言人"
            list="transcript-speakers"
            autoFocus
            maxLength={24}
            placeholder="第二位发言人"
            value={draft.nextSpeaker}
            onChange={(e) => update({ nextSpeaker: e.target.value })}
          />
          <textarea
            aria-label="第二段发言"
            rows={3}
            value={draft.second}
            onChange={(e) => update({ second: e.target.value })}
          />
          <div className="edit-row">
            <small>{original.at ? '两段沿用原时间' : '两段保留原文顺序'}</small>
            <button onClick={() => update({ text: draft.text + draft.second, second: undefined })}>
              合回一段
            </button>
          </div>
        </>
      ) : (
        <button className="split-record" onClick={divide}>
          <Scissors size={14} />
          从光标拆成两段
        </button>
      )}
      {notice && <small role="alert">{notice}</small>}
      <div className="edit-row">
        <button onClick={() => change(null)}>取消</button>
        <button disabled={blocked || !changed} onClick={commit} title="⌘ / Ctrl + Enter 保存">
          {compact ? '保存并核对' : '保存校对'}
        </button>
      </div>
    </div>
  )
}

function HitText({ text, ranges }) {
  if (!ranges.length) return text
  return (
    <>
      {ranges.map(([from, to], i) => (
        <React.Fragment key={from}>
          {text.slice(ranges[i - 1]?.[1] ?? 0, from)}
          <mark>{text.slice(from, to)}</mark>
        </React.Fragment>
      ))}
      {text.slice(ranges.at(-1)[1])}
    </>
  )
}

export function TranscriptReview({
  ref,
  rows,
  draft,
  change,
  save,
  blocked,
  open,
  related,
  checks,
  notes,
  unpublished,
  retryRecord,
}) {
  const [query, search] = useState('')
  const [speaker, choose] = useState(null)
  const [pending, filterPending] = useState(false)
  const [missed, filterMissed] = useState(false)
  const missing = useMemo(
    () => (unpublished?.size ? rows.filter((r) => unpublished.has(r)).length : 0),
    [rows, unpublished],
  )
  const [current, select] = useState(0)
  const names = useMemo(() => [...new Set(rows.map((row) => row.speaker || ''))], [rows])
  const matches = useMemo(
    () =>
      reviewMatches(rows, { query, speaker, pending }).filter(
        (hit) => !missed || !unpublished || unpublished.has(rows[hit.index]),
      ),
    [rows, query, speaker, pending, missed, unpublished],
  )
  const filtered = !!query.trim() || speaker !== null || pending || !!(missed && unpublished)
  const position = Math.max(
    0,
    matches.findIndex((m) => m.index >= current),
  )
  const selected = matches[position]?.index
  const buttons = useRef([])
  const top = useRef(null)
  const target = useRef(null)
  const continueChecks = useRef(false)
  // If an external source link opens a hidden row, show that source when
  // returning to the list. Search results always retain their real row ids.
  useLayoutEffect(() => {
    if (draft && !matches.some((m) => m.index === draft.index)) reset()
    if (speaker !== null && !names.includes(speaker)) choose(null)
  }, [draft, matches, names, speaker])
  useEffect(() => {
    if (draft || !continueChecks.current) return
    continueChecks.current = false
    if (!blocked && selected != null) open(selected)
  }, [draft, selected, blocked, open])
  function reset() {
    search('')
    choose(null)
    filterPending(false)
    filterMissed(false)
    select(0)
  }
  function jump(index, reveal = false) {
    if (draft) return
    if (reveal && !buttons.current[index]) reset()
    select(index)
    if (buttons.current[index]) buttons.current[index].scrollIntoView({ block: 'center' })
    else if (reveal) target.current = index
    else {
      const nearest = matches.find((hit) => hit.index >= index) || matches[0]
      buttons.current[nearest?.index]?.scrollIntoView({ block: 'center' })
    }
  }
  useImperativeHandle(ref, () => ({ jump, filtered }))
  useLayoutEffect(() => {
    if (draft || target.current == null) return
    const button = buttons.current[target.current] || buttons.current[selected]
    button?.scrollIntoView({ block: 'center' })
    target.current = null
  })
  function restart() {
    select(0)
    if (top.current) top.current.parentElement.scrollTop = 0
  }
  function next(step) {
    if (!matches.length) return
    jump(matches[(position + step + matches.length) % matches.length].index)
  }
  function onSearchKey(event) {
    if (event.nativeEvent.isComposing) return event.stopPropagation()
    if (event.key === 'Enter') {
      event.preventDefault()
      if (event.metaKey || event.ctrlKey) {
        if (!blocked && selected != null) open(selected)
      } else next(event.shiftKey ? -1 : 1)
    }
    if (event.key === 'Escape') {
      event.stopPropagation()
      event.preventDefault()
      reset()
      restart()
    }
  }
  if (draft) {
    const reason = checks.includes(draft.index) && notes[draft.original.speakerReview]
    const another = pending && matches.length > 1
    function closeEditor(next) {
      if (!next) {
        target.current = draft.index
        select(draft.index)
      }
      change(next)
    }
    function commit() {
      save()
      if (draft.all && speaker === draft.original.speaker) choose(draft.speaker.trim())
    }
    return (
      <>
        {reason && (
          <div className="review-notice">
            <span>{reason}</span>
            {draft.text === draft.original.text &&
              draft.speaker === (draft.original.speaker || '') &&
              draft.second == null && (
                <button
                  disabled={blocked}
                  onClick={() => {
                    save(true)
                    continueChecks.current = another
                  }}
                >
                  {draft.speaker ? '署名无误' : '保留未署名'}
                  {another && '，下一段'}
                </button>
              )}
          </div>
        )}
        <Corrections
          key={draft.index}
          rows={rows}
          draft={draft}
          change={closeEditor}
          save={commit}
          blocked={blocked}
          highlight={matches.find((m) => m.index === draft.index)?.ranges[0]}
        />
      </>
    )
  }
  return (
    <>
      <div className="review-tools" ref={top}>
        <div className="review-filters" role="search" aria-label="查找发言">
          <label>
            <Search size={15} />
            <input
              type="search"
              aria-label="查找原文"
              placeholder="查找原文"
              title="Enter 下一段，Shift + Enter 上一段，⌘ / Ctrl + Enter 校对"
              value={query}
              onChange={(e) => {
                search(e.target.value)
                restart()
              }}
              onKeyDown={onSearchKey}
            />
          </label>
          {(names.length > 1 || speaker !== null) && (
            <select
              aria-label="筛选发言人"
              value={speaker === null ? '' : 's' + speaker}
              onChange={(e) => {
                choose(e.target.value ? e.target.value.slice(1) : null)
                restart()
              }}
            >
              <option value="">全部发言人</option>
              {names.map((name) => (
                <option value={'s' + name} key={name}>
                  {name || '未署名'}
                </option>
              ))}
            </select>
          )}
          {(checks.length > 0 || pending) && (
            <button
              aria-pressed={pending}
              onClick={() => {
                filterPending(!pending)
                restart()
              }}
            >
              待核对 {checks.length}
            </button>
          )}
        </div>
        {unpublished && (missing > 0 || missed) && (
          <div className="outline-recovery">
            <button
              aria-pressed={missed}
              onClick={() => {
                filterMissed(!missed)
                restart()
              }}
            >
              未提炼 {missing}
            </button>
            {missed && selected != null && retryRecord && (
              <button
                disabled={blocked}
                title="只重新提交当前段和话题索引，可能产生费用"
                onClick={() => retryRecord(selected)}
              >
                重试第 {selected + 1} 段 · DeepSeek 计费
              </button>
            )}
          </div>
        )}
        {filtered && (
          <div className="review-nav">
            <span role="status">
              {matches.length
                ? position + 1 + ' / ' + matches.length + ' 段'
                : pending && !checks.length
                  ? '已全部核对'
                  : '没有匹配的发言'}
            </span>
            {matches.length > 0 && (
              <button disabled={blocked} onClick={() => open(selected)}>
                {pending ? '逐段核对' : '校对这段'}
              </button>
            )}
            <button aria-label="上一条匹配" disabled={matches.length < 2} onClick={() => next(-1)}>
              <ChevronUp size={15} />
            </button>
            <button aria-label="下一条匹配" disabled={matches.length < 2} onClick={() => next(1)}>
              <ChevronDown size={15} />
            </button>
            <button
              onClick={() => {
                reset()
                restart()
              }}
            >
              清除筛选
            </button>
          </div>
        )}
      </div>
      {matches.map(({ index, ranges }) => {
        const r = rows[index]
        return (
          <button
            ref={(el) => {
              buttons.current[index] = el
            }}
            className={'record-item' + (related?.includes(index) ? ' related' : '')}
            title={blocked ? '收音和整理完成后可校对' : '校对这段发言'}
            aria-current={filtered && index === selected ? 'true' : undefined}
            key={index}
            disabled={blocked}
            onClick={() => {
              select(index)
              open(index)
            }}
          >
            <span>
              <small>#{index + 1}</small>
              {r.speaker || '未署名'}　{r.at}
              {r.to && ' – ' + r.to}
              <Pencil size={13} />
            </span>
            {checks.length > 0 && r.speakerReview && (
              <span className="check-speaker">待核对 · {notes[r.speakerReview]}</span>
            )}
            {unpublished?.has(r) && (
              <span className="check-speaker">
                {unpublished.get(r).startsWith('部分已整理') ? '' : '未提炼 · '}
                {unpublished.get(r)}
              </span>
            )}
            <HitText text={r.text} ranges={ranges} />
          </button>
        )
      })}
    </>
  )
}

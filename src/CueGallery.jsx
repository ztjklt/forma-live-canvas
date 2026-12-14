import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Search, Star, X, ArrowLeft, ArrowRight, AlertTriangle } from 'lucide-react'
import { cueKey, cueMatches, reviewFor } from './playbook.js'
import { cardName, kindName, publishScene } from './composition.js'
import { StageCard } from './StageCard.jsx'
import './cueGallery.css'

function galleryGrid() {
  const columns = window.innerWidth <= 710 ? 2 : window.innerWidth <= 950 ? 3 : 4
  return { columns, rows: window.innerHeight < 800 ? 2 : 3 }
}
export function CueGallery({
  byNumber,
  deck,
  current,
  mode,
  names,
  live,
  checks,
  stars,
  toggleStar,
  choose,
  close,
}) {
  const dialog = useRef(null)
  const [query, type] = useState(byNumber ? '#' : '')
  const numeric = query
    .trim()
    .normalize('NFKC')
    .match(/^#(\d*)$/u)?.[1]
  const [kind, filter] = useState('')
  const [only, limit] = useState(false)
  const [{ columns, rows }, setGrid] = useState(galleryGrid)
  const size = columns * rows
  // Keep the selected card in view when resizing changes the page size.
  const [anchor, setAnchor] = useState(current)
  const go = (page) => setAnchor(Math.max(0, page) * size)
  const kinds = useMemo(() => [...new Set(deck.map((c) => c.kind))], [deck])
  const cards = useMemo(() => deck.map((cue, i) => ({ cue, i, key: cueKey(cue) })), [deck])
  const filtered = useMemo(
    () =>
      cards.filter(
        ({ cue, key, i }) =>
          (!only || stars.includes(key)) &&
          (!kind || kind === cue.kind) &&
          (numeric !== undefined ? !numeric || i + 1 === Number(numeric) : cueMatches(cue, query)),
      ),
    [cards, query, kind, only, stars, numeric],
  )
  const pages = Math.ceil(filtered.length / size)
  const pos = Math.max(0, Math.min(Math.floor(anchor / size), pages - 1))
  const visible = filtered.slice(pos * size, (pos + 1) * size)
  const select = (i) => {
    choose(i)
    close()
  }
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    const input = el.querySelector('input')
    input.focus()
    if (byNumber) input.setSelectionRange(1, 1)
    const resize = () => setGrid(galleryGrid())
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      el.close()
    }
  }, [])
  useEffect(() => {
    dialog.current.querySelector('.cg-results').scrollTop = 0
  }, [pos, query, kind, only])
  return (
    <dialog
      className="cg"
      style={{ '--cg-columns': columns, '--cg-rows': Math.min(rows, Math.ceil(deck.length / columns)) || 1 }}
      ref={dialog}
      aria-label="候选总览"
      onCancel={(e) => {
        e.stopPropagation()
        e.preventDefault()
        close()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.nativeEvent.isComposing) return
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
          e.preventDefault()
          const search = dialog.current.querySelector('input')
          search.focus()
          search.select()
          return
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          close()
          return
        }
        if (
          e.key === 'Enter' &&
          e.target.matches('input') &&
          visible.length &&
          query.trim() &&
          numeric !== ''
        ) {
          e.preventDefault()
          select(visible[0].i)
        }
        if (e.key === 'PageUp' || e.key === 'PageDown') {
          e.preventDefault()
          go(Math.min(pages - 1, Math.max(0, pos + (e.key === 'PageDown' ? 1 : -1))))
        }
      }}
    >
      <header>
        <h2>{numeric !== undefined ? '按编号跳转' : '候选总览'}</h2>
        <small>{filtered.length} 张</small>
        <button aria-label="关闭总览" onClick={close}>
          <X size={19} />
        </button>
      </header>
      <div className="cg-tools">
        <label>
          <Search size={17} />
          <input
            type="search"
            aria-label="搜索候选"
            placeholder="搜主题、原话、姓名、时间或 #页码"
            inputMode={numeric !== undefined ? 'numeric' : 'search'}
            value={query}
            onChange={(e) => {
              type(e.target.value)
              go(0)
            }}
          />
        </label>
        <select
          aria-label="按画面类型筛选"
          value={kind}
          onChange={(e) => {
            filter(e.target.value)
            go(0)
          }}
        >
          <option value="">全部类型</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {k === 'bars' ? '数据图' : kindName[k]}
            </option>
          ))}
        </select>
        <button
          aria-pressed={only}
          onClick={() => {
            limit(!only)
            go(0)
          }}
        >
          <Star size={15} fill={only ? 'currentColor' : 'none'} />
          仅星标
        </button>
      </div>
      <div className="cg-results">
        {visible.map(({ cue, i, key }) => {
          const flag = reviewFor(cue, live, checks)
          return (
            <article key={cue.id}>
              <button
                className="cg-open"
                aria-current={current === i}
                aria-label={'预览第 ' + (i + 1) + ' 张 ' + cardName(cue)}
                onClick={() => select(i)}
              >
                <div>
                  <StageCard scene={publishScene(cue, mode, names)} />
                </div>
                <span>
                  {String(i + 1).padStart(2, '0')}　{cardName(cue)}{' '}
                  {flag ? (
                    <em title={flag.reason}>
                      <AlertTriangle size={13} />
                      待核对
                    </em>
                  ) : (
                    <small>{cue.at || cue.scope}</small>
                  )}
                </span>
              </button>
              <button
                className="cg-star"
                aria-label={'星标第 ' + (i + 1) + ' 张'}
                aria-pressed={stars.includes(key)}
                onClick={() => toggleStar(key)}
              >
                <Star size={16} fill={stars.includes(key) ? 'currentColor' : 'none'} />
              </button>
            </article>
          )
        })}
        {!visible.length && (
          <p>
            {only ? '没有匹配的星标画面' : '没有找到候选画面'}
            <button
              onClick={() => {
                limit(false)
                type('')
                filter('')
                go(0)
              }}
            >
              显示全部
            </button>
          </p>
        )}
      </div>
      <footer>
        <span>
          {numeric !== undefined
            ? `输入 1 至 ${deck.length} 的编号，按回车预览。投影保持不变。`
            : '选择后只更新预览，确认后才会上屏。'}
        </span>
        {pages > 1 && (
          <>
            <button aria-label="上一页候选" disabled={!pos} onClick={() => go(pos - 1)}>
              <ArrowLeft size={16} />
            </button>
            {pos + 1} / {pages}
            <button aria-label="下一页候选" disabled={pos === pages - 1} onClick={() => go(pos + 1)}>
              <ArrowRight size={16} />
            </button>
          </>
        )}
      </footer>
    </dialog>
  )
}

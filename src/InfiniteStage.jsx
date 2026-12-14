import React, { useRef, useMemo, useLayoutEffect, useState, memo, useId } from 'react'
import { Focus, Scan, X, ScanLine, Undo2 } from 'lucide-react'
import { layoutField } from './fieldLayout.js'
import { fieldController } from './fieldCamera.js'
import { downloadFile } from './sessions.js'
import { toBlob } from 'html-to-image'
import './infiniteStage.css'
import './fieldCanvas.css'

const classic = ['#165c52', '#97512d', '#3c5878', '#765180', '#496948', '#9a4137']
const dark = ['#8ad3c5', '#efb283', '#98c4f6', '#d5b3ef', '#a7cc91', '#ffb0a9']
function shade(graph, i) {
  const list = graph.dark || graph.theme === 'night' ? dark : graph.colors?.length ? graph.colors : classic
  return list[i % list.length]
}
const at = (n) => ({ left: n.x - n.w / 2, top: n.y - n.h / 2, width: n.w, height: n.h })
const directional = new Set(['progress', 'purpose', 'contains'])
const Lines = memo(function Lines({ world, graph }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const box = world.extent
  const x = box.x - box.w / 2,
    y = box.y - box.h / 2
  return (
    <svg className="field-wires" style={at(box)} viewBox={[x, y, box.w, box.h].join(' ')} aria-hidden="true">
      <defs>
        <marker
          id={id + 'tip'}
          markerWidth="12"
          markerHeight="10"
          refX="10"
          refY="5"
          orient="auto"
          markerUnits="strokeWidth"
        >
          <path d="M2 1L10 5L2 9L4 5Z" fill="var(--f-wire)" />
        </marker>
      </defs>
      {world.wires.map((e, i) => {
        const local = e.kind === 'local'
        const directed = directional.has(e.kind)
        const ink = local ? shade(graph, e.index) : 'var(--f-wire)'
        const dot = (q) => <circle cx={q.x} cy={q.y} r={local ? 4.1 : 5.3} fill={ink} />
        return (
          <g key={i} data-kind={e.kind} opacity={local ? 0.58 : 1}>
            <path
              d={e.d}
              fill="none"
              stroke={ink}
              strokeWidth={local ? 2.3 : 2.9}
              strokeLinecap="round"
              strokeDasharray={e.kind === 'related' ? '7 9' : undefined}
              markerEnd={directed ? 'url(#' + id + 'tip)' : undefined}
            />
            {!local && dot(e.points[0])}
            {!directed && dot(e.points.at(-1))}
          </g>
        )
      })}
      {world.wires.map(({ label, caption: s }, i) =>
        s ? (
          <g key={i} transform={'translate(' + s.x + ' ' + s.y + ')'}>
            <rect
              x={-s.w / 2}
              y={-s.h / 2}
              width={s.w}
              height={s.h}
              rx="21"
              fill="var(--f-paper)"
              stroke="var(--f-divider)"
              strokeWidth="1.5"
            />
            <text
              y="1"
              textAnchor="middle"
              dominantBaseline="central"
              fill="var(--f-ink)"
              fontSize="23"
              fontWeight={550}
            >
              {label}
            </text>
          </g>
        ) : null,
      )}
    </svg>
  )
})
function DataMark({ mark }) {
  if (mark.kind === 'percent')
    return (
      <span className="field-percent" style={{ '--arc': mark.value + '%' }}>
        <b>{mark.value}%</b>
      </span>
    )
  return (
    <span className="field-comparison">
      {[mark.a, mark.b].map((v, i) => (
        <span key={i}>
          <b>{v}</b>
          <i style={{ width: (100 * v) / Math.max(mark.a, mark.b) + '%' }} />
        </span>
      ))}
    </span>
  )
}
function Point({ node: n, color, selected, audible, interactive, onFocus, onAudio, playing }) {
  const detail = n.label
  return (
    <div
      className={
        'field-node field-' +
        n.kind +
        (selected ? ' is-near' : '') +
        (playing ? ' is-speaking' : '') +
        (n.mark ? ' has-mark' : '') +
        (n.compact ? ' is-excerpt' : '')
      }
      style={{ ...at(n), '--f-color': color, '--f-type': (n.font || 40) + 'px' }}
      data-id={n.id}
    >
      <button
        type="button"
        className="field-piece"
        aria-label={detail || '配图'}
        aria-pressed={selected}
        tabIndex={interactive ? 0 : -1}
        onClick={(e) => {
          if (!e.detail && interactive) onFocus(n.id)
        }}
      >
        {n.image && (
          <img
            className={'field-art' + (n.banner ? ' is-banner' : '')}
            src={n.image}
            alt=""
            draggable="false"
          />
        )}
        {n.mark && !n.image && <DataMark mark={n.mark} />}
        <span className="field-words">
          {n.tag && <small>{n.tag}</small>}
          {detail && <strong>{detail}</strong>}
          {n.bar != null && (
            <span aria-hidden="true" className="field-bar">
              <i style={{ width: n.bar * 100 + '%' }} />
            </span>
          )}
          {n.subtitle && <small>{n.subtitle}</small>}
        </span>
      </button>
      {audible && (
        <button
          type="button"
          className="field-play"
          data-sound={n.id}
          aria-label={(playing ? '暂停' : '听原话') + ' · ' + detail}
          onClick={(e) => {
            if (!e.detail) onAudio(n.id)
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {playing ? (
              <path d="M8 5v14m8-14v14" stroke="currentColor" strokeWidth="4" />
            ) : (
              <path d="M6 4v16l14-8Z" fill="currentColor" />
            )}
          </svg>
        </button>
      )}
    </div>
  )
}
const Parts = memo(function Parts({ graph, world, selected, actions, playing, voice, interactive }) {
  return (
    <>
      {world.zones.map((z) => (
        <div className="field-zone" key={z.id} style={{ ...at(z), '--f-color': shade(graph, z.index) }} />
      ))}
      <Lines world={world} graph={graph} />
      {world.nodes.map((n) => (
        <Point
          key={n.id}
          node={n}
          color={shade(graph, n.index)}
          interactive={interactive}
          audible={voice && n.cue != null}
          selected={selected === n.id}
          playing={playing === n.id}
          onFocus={(id) => actions.current.focus(id)}
          onAudio={(id) => actions.current.focus(id, true)}
        />
      ))}
    </>
  )
})
// The DOM and connector paths remain in world coordinates. All navigation,
// including a rectangle crossing several topics, transforms ONE ancestor.
export function InfiniteStage({ graph, view, motion, apiRef, onViewChange, onAudio, playing, onFocus }) {
  const root = useRef(null),
    layer = useRef(null),
    selection = useRef(null),
    api = useRef(null)
  const [selecting, setSelecting] = useState(false)
  const world = useMemo(() => layoutField(graph), [graph])
  const events = useRef({})
  events.current = { onAudio, onViewChange, onFocus }
  const interactive = !!onViewChange
  useLayoutEffect(() => {
    const c = fieldController(root.current, layer.current, selection.current, {
      interactive,
      onSelect: setSelecting,
      onChange: (v) => events.current.onViewChange?.(v),
      onFocus: (id) => events.current.onFocus?.(id),
      onAudio: (id) => events.current.onAudio?.(id),
    })
    c.element = root.current
    api.current = c
    if (apiRef) apiRef.current = c
    return () => {
      c.destroy()
      if (apiRef) apiRef.current = null
      api.current = null
    }
  }, [interactive, apiRef])
  useLayoutEffect(() => api.current.update(world, view, motion), [world, view, motion, interactive, apiRef])
  const selected = view?.focusId || (!view && world.activeId)
  return (
    <div
      ref={root}
      role="region"
      aria-label={graph.title + ' · 无限画布投影'}
      className={
        'infinite-stage field-root' +
        (graph.dark || graph.theme === 'night' ? ' field-dark' : '') +
        (!interactive ? ' is-readonly' : '')
      }
    >
      <div ref={layer} className="field-layer">
        <Parts
          graph={graph}
          world={world}
          selected={selected}
          actions={api}
          playing={playing}
          voice={!!onAudio}
          interactive={interactive}
        />
      </div>
      {selecting && <span className="field-instruction">在画布上拖出取景范围 · Esc 取消</span>}
      <div className="field-selection" hidden ref={selection} />
    </div>
  )
}

export function CanvasTools({ apiRef, view, exit }) {
  return (
    <div className="infinite-tools" role="group" aria-label="无限画布镜头">
      <button aria-pressed={!view} onClick={() => apiRef.current?.follow()}>
        <Focus size={16} />
        跟随发言
      </button>
      <button onClick={() => apiRef.current?.select()} title="框选画布上的任意区域 · S">
        <ScanLine size={16} />
        框选切片
      </button>
      <button onClick={() => apiRef.current?.back()} aria-label="上一个取景" title="上一个取景">
        <Undo2 size={16} />
      </button>
      <button aria-pressed={!!view?.fit} onClick={() => apiRef.current?.fit()} title="查看全图 · 0">
        <Scan size={16} />
        查看全图
      </button>
      {exit && (
        <button onClick={exit} aria-label="退出无限画布投影" title="退出无限画布投影">
          <X size={16} />
        </button>
      )}
    </div>
  )
}

// Snapshot the same public elements at their full-map coordinates without
// moving the live camera or including the selection tool or speaker controls.
export async function saveInfinitePoster(graph, api) {
  if (!api?.element) throw Error('未打开画布')
  const area = api.current.world.extent
  const copy = api.element.cloneNode(true)
  copy.querySelectorAll('.field-instruction,.field-selection,.field-play').forEach((el) => el.remove())
  copy.querySelector('.field-layer').classList.remove('field-overview')
  const w = Math.ceil(area.w + 40),
    h = Math.ceil(area.h + 40)
  const scale = Math.min(2, 8192 / Math.max(w, h), Math.sqrt(16000000 / (w * h)))
  // Keep the off-screen offset outside the exported element. In Chromium
  // computed inset-inline-start may otherwise reapply the negative offset.
  const host = document.createElement('div')
  Object.assign(host.style, { position: 'fixed', left: '-99999px', top: 0, pointerEvents: 'none' })
  host.appendChild(copy)
  Object.assign(copy.style, {
    position: 'relative',
    inset: '0px',
    width: w + 'px',
    height: h + 'px',
  })
  copy.querySelector('.field-layer').style.transform =
    'translate(' + (w / 2 - area.x) + 'px,' + (h / 2 - area.y) + 'px)'
  document.body.appendChild(host)
  try {
    await Promise.all([
      document.fonts.ready,
      ...Array.from(copy.querySelectorAll('img'), (img) => img.decode().catch(() => {})),
    ])
    const blob = await toBlob(copy, {
      pixelRatio: scale,
      skipFonts: true,
    })
    if (!blob) throw Error('PNG')
    downloadFile(graph.title + '-全图.png', blob)
  } finally {
    host.remove()
  }
}

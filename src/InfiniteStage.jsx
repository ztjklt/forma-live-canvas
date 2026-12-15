import React, { useRef, useMemo, useLayoutEffect, useState, memo, useId } from 'react'
import { Focus, Scan, X, ScanLine, Undo2, Crosshair, Download, Pin } from 'lucide-react'
import { layoutField } from './fieldLayout.js'
import { fieldController, fieldViewport, selectedFieldId } from './fieldCamera.js'
import { downloadFile } from './sessions.js'
import { toBlob } from 'html-to-image'
import { FormulaPanel } from './FormulaPanel.jsx'
import { FieldGlyph, districtIllustrations } from './FieldGlyph.jsx'
import { Reading, ReferenceLine } from './engine/Reading.jsx'
import './infiniteStage.css'
import './fieldCanvas.css'

const classic = ['#165c52', '#97512d', '#3c5878', '#765180', '#496948', '#9a4137']
const dark = ['#8ad3c5', '#efb283', '#98c4f6', '#d5b3ef', '#a7cc91', '#ffb0a9']
function shade(graph, i) {
  const list = graph.dark || graph.theme === 'night' ? dark : graph.colors?.length ? graph.colors : classic
  return list[i % list.length]
}
const at = (n) => ({
  left: n.x - n.w / 2,
  top: n.y - n.h / 2,
  width: n.w,
  height: n.h,
})
const directional = new Set([
  'application',
  'input',
  'defines',
  'progress',
  'purpose',
  'contains',
  'example',
  'support',
  'rebut',
  'condition',
  'cause',
  'sequence',
])
const Lines = memo(function Lines({ world, graph, selected }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const scene = world.byId.get(selected)?.owner
  const near = (e) => !scene || [e.from, e.to].some((n) => world.byId.get(n)?.owner === scene)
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
        if (e.implicit) return null
        const local = e.kind === 'local'
        const directed = directional.has(e.kind)
        const ink = local ? shade(graph, e.index) : e.kind === 'rebut' ? 'var(--f-rebut)' : 'var(--f-wire)'
        const dot = (q) => <circle cx={q.x} cy={q.y} r={local ? 4.1 : 5.3} fill={ink} />
        return (
          <g
            key={i}
            data-kind={e.kind}
            data-path={i}
            opacity={!near(e) ? 0.12 : local ? 0.58 : e.kind === 'reference' ? 0.46 : 1}
          >
            <path
              d={e.d}
              fill="none"
              stroke={ink}
              strokeWidth={local ? 2.3 : 2.9}
              strokeLinecap="round"
              strokeDasharray={
                e.kind === 'related' || e.kind === 'reference'
                  ? '7 9'
                  : e.kind === 'condition'
                    ? '14 7 3 7'
                    : undefined
              }
              markerEnd={directed ? 'url(#' + id + 'tip)' : undefined}
            />
            {!local && dot(e.points[0])}
            {!directed && dot(e.points.at(-1))}
          </g>
        )
      })}
      {world.wires.map(({ label, kind, caption: s }, i) =>
        s && near(world.wires[i]) ? (
          <g key={i} data-caption={kind} data-wire={i} transform={'translate(' + s.x + ' ' + s.y + ')'}>
            <g className="field-wire-label">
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
          </g>
        ) : null,
      )}
    </svg>
  )
})
function DataMark({ mark, unit, deltaLabel }) {
  if (mark.kind === 'series') {
    const max = Math.max(...mark.values.map((v) => v.count)) || 1
    return (
      <span className="field-series">
        {mark.values.map(({ label, count, unit }, i) => (
          <span key={i}>
            <span>{label}</span>
            <i style={{ width: (100 * count) / max + '%' }} />
            <b>
              {count} {unit}
            </b>
          </span>
        ))}
      </span>
    )
  }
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
          <b>
            {v}
            {unit && <em>{unit}</em>}
          </b>
          <i style={{ width: (100 * v) / (Math.max(mark.a, mark.b) || 1) + '%' }} />
        </span>
      ))}
      {deltaLabel && <em className="field-delta">{deltaLabel}</em>}
    </span>
  )
}
const roleNames = {
  topic: '主题',
  claim: '观点',
  example: '例子',
  goal: '目标',
  observation: '观察',
  decision: '决定',
  question: '问题',
  action: '行动',
}
function Panel({ node: n }) {
  if (n.visual === 'formula' && n.formula) return <FormulaPanel node={n} />
  const role = n.visualLabel || n.tag || roleNames[n.role]
  return (
    <>
      <span className="field-panel-main">
        <span className="field-words">
          {(role || n.ordinal) && (
            <small>
              {!!n.ordinal && (
                <span className="field-ordinal" aria-hidden="true">
                  {String(n.ordinal).padStart(2, '0')}
                </span>
              )}
              {role || '要点'}
            </small>
          )}
          {n.label && <strong>{n.label}</strong>}
        </span>
        {n.mark ? (
          <DataMark mark={n.mark} unit={n.mark.unit} deltaLabel={n.deltaLabel} />
        ) : n.image ? (
          <span className="field-figure">
            <img
              className={'field-art' + (n.banner ? ' is-banner' : '')}
              src={n.image}
              alt=""
              draggable="false"
            />
            {n.generated && <span>GPT 示意图</span>}
          </span>
        ) : null}
      </span>
      {n.detail && <span className="field-quote">{n.detail}</span>}
    </>
  )
}
function Point({
  node: n,
  identity,
  preferred,
  relationText,
  subject,
  color,
  selected,
  audible,
  interactive,
  onFocus,
  onAudio,
  playing,
  mentioned,
  notes,
  highlight,
  adjacent,
}) {
  const detail = n.label
  return (
    <div
      className={
        'field-node field-' +
        n.kind +
        (selected ? ' is-near' : '') +
        (mentioned ? ' is-mentioned' : '') +
        (n.priority ? ' is-priority' : '') +
        (n.opening ? ' is-opening' : '') +
        (n.collection ? ' is-collection' : '') +
        (n.arc ? ' field-arc' : '') +
        (adjacent ? ' is-neighbor' : '') +
        (playing ? ' is-speaking' : '') +
        (n.mark ? ' has-mark' : '') +
        (n.compact ? ' is-excerpt' : '')
      }
      style={{
        ...at(n),
        '--f-color': color,
        '--f-type': (n.font || 40) + 'px',
      }}
      data-id={n.id}
      data-composition={n.composition}
      data-visual={n.panel ? n.visual || 'text' : undefined}
    >
      <button
        type="button"
        className="field-piece"
        aria-label={[
          n.visual === 'variable' && n.visualLabel,
          detail || '配图',
          n.bindings,
          n.formula?.result != null && '按公式计算 ' + n.formula.result,
          n.detail,
          notes?.length && '查看补充资料 ' + notes.map((c) => c.name).join('、'),
          n.generated && n.image && 'GPT 示意图',
        ]
          .filter(Boolean)
          .join(' · ')}
        aria-pressed={selected}
        tabIndex={interactive ? 0 : -1}
        onClick={(e) => {
          if (!e.detail && interactive) onFocus(n.id)
        }}
      >
        {(n.kind === 'core' || (n.kind === 'group' && n.arc)) && (
          <FieldGlyph
            preferred={relationText || subject ? undefined : preferred}
            title={relationText || subject || n.label}
            kind={identity?.category}
            context={identity?.label}
          />
        )}
        {!!relationText && <span className="field-endpoint">{relationText}</span>}
        {n.panel ? (
          <Panel node={n} />
        ) : (
          <>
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
              {n.opening && (
                <span className="field-signature" aria-hidden="true">
                  织语
                </span>
              )}
              {n.tag && <small>{n.tag}</small>}
              {!!n.sectionCaption && (
                <small className="field-index" aria-hidden="true">
                  {n.sectionCaption}
                </small>
              )}
              {detail && (
                <strong>
                  {n.opening
                    ? detail.split(/(?<=[，、？。！])/u).map((text, index) => (
                        <span className="field-title-clause" key={index}>
                          {text}
                        </span>
                      ))
                    : detail}
                </strong>
              )}
              {n.bar != null && (
                <span aria-hidden="true" className="field-bar">
                  <i style={{ width: n.bar * 100 + '%' }} />
                </span>
              )}
              {n.subtitle && <small>{n.subtitle}</small>}
            </span>
            {!!n.count && <span className="field-count">{n.count}</span>}
          </>
        )}
        {!!notes?.length && <ReferenceLine notes={notes} highlight={highlight} compact={!n.panel} />}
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
  const origin = world.byId.get(selected)
  const identities = new Map(graph.branches.map((b) => [b.id, b]))
  const pictures = districtIllustrations(graph.branches.filter((b) => b.arc))
  const bridge = world.bridge?.verified && world.bridge
  const subjects = new Map()
  for (const e of world.connections || []) {
    if (!e?.verified || e.kind === 'reference') continue
    if (e.fromTitle && !subjects.has(e.from)) subjects.set(e.from, e.fromTitle)
    if (e.toTitle && !subjects.has(e.to)) subjects.set(e.to, e.toTitle)
  }
  const adjacent = (id) => !!(origin?.composition && origin.owner !== id)
  return (
    <>
      {world.zones.map((z) => (
        <div
          className={
            'field-zone' +
            (z.composition ? ' is-topic' : '') +
            (z.priority ? ' is-priority' : '') +
            (z.section ? ' is-section' : '') +
            (z.arc && z.owner === origin?.inside ? ' is-reading' : '') +
            (adjacent(world.byId.get(z.owner)?.owner) ? ' is-neighbor' : '')
          }
          key={z.id}
          style={{ ...at(z), '--f-color': shade(graph, z.index) }}
        />
      ))}
      <Lines world={world} graph={graph} selected={selected} />
      {world.nodes.some((n) => n.arc) && <svg className="field-atlas-links" aria-hidden="true" />}
      {world.nodes.map((n) => (
        <Point
          key={n.id}
          node={n}
          subject={subjects.get(n.id)}
          identity={identities.get(n.owner)}
          preferred={pictures.get(n.id)}
          relationText={
            bridge
              ? n.id === bridge.from
                ? bridge.fromTitle
                : n.id === bridge.to
                  ? bridge.toTitle
                  : n.id === bridge.focus
                    ? bridge.statement
                    : null
              : null
          }
          color={shade(graph, n.index)}
          interactive={interactive}
          audible={voice && n.cue != null}
          selected={selected === n.id}
          adjacent={adjacent(n.owner)}
          mentioned={graph.shortFocus === n.id}
          notes={graph.resources?.[n.id]}
          highlight={graph.highlightResource?.nodeId === n.id ? graph.highlightResource.id : null}
          playing={playing === n.id}
          onFocus={(id) => actions.current.focus(id)}
          onAudio={(id) => actions.current.focus(id, true)}
        />
      ))}
      {world.bridge && (
        <div className="field-bridge" data-directed={directional.has(world.bridge.kind) || undefined}>
          <span>{world.bridge.label}</span>
        </div>
      )}
    </>
  )
})

// A locator for promoted topics. It never synthesizes a new headline or a
// relation. Clicking a name invokes the same camera as clicking its title.
function CoreGuide({ world, selected, graph, api, interactive }) {
  const focus = world.byId.get(selected)
  if (!focus?.composition) return null
  const cores = world.nodes.filter((n) => n.kind === 'core' && n.priority)
  const owner = world.byId.get(focus.owner)
  if (!owner || (!cores.length && owner.label === world.byId.get(focus.inside)?.label)) return null
  const neighbor = (world.connections || []).find(
    (e) =>
      e.verified &&
      e.kind !== 'reference' &&
      e.from !== e.to &&
      (e.from === owner.id || e.to === owner.id) &&
      world.byId.has(e.from) &&
      world.byId.has(e.to),
  )
  const linked = neighbor && (neighbor.from === owner.id ? neighbor.to : neighbor.from)
  const sorted = cores
    .slice()
    .sort(
      (a, b) =>
        Number(b.id === focus.owner) - Number(a.id === focus.owner) ||
        Number(b.id === linked) - Number(a.id === linked) ||
        (b.weight || 0) - (a.weight || 0) ||
        a.index - b.index,
    )
  const shown = sorted.slice(0, 4).sort((a, b) => a.index - b.index)
  return (
    <div className={cores.length ? 'field-guide' : 'field-guide only-context'} aria-label="核心话题">
      {!owner.priority && (
        <button
          type="button"
          data-guide={owner.id}
          className="field-guide-context"
          style={{ '--f-color': shade(graph, owner.index) }}
          tabIndex={interactive ? 0 : -1}
          onClick={() => interactive && api.current?.focus(owner.id)}
        >
          {owner.label}
        </button>
      )}
      {!!cores.length && <span>核心话题</span>}
      {shown.map((hub) => (
        <button
          key={hub.id}
          type="button"
          data-guide={hub.id}
          data-level={hub.level}
          data-adjacent={hub.id === linked || undefined}
          style={{ '--f-color': shade(graph, hub.index) }}
          aria-current={hub.id === focus.owner || undefined}
          tabIndex={interactive ? 0 : -1}
          onClick={() => interactive && api.current?.focus(hub.id)}
        >
          {hub.label}
        </button>
      ))}
      {cores.length > shown.length && (
        <button
          type="button"
          data-guide="all"
          className="field-guide-more"
          aria-label="查看全部核心"
          tabIndex={interactive ? 0 : -1}
          onClick={() => interactive && api.current?.fit()}
        >
          +{cores.length - shown.length}
        </button>
      )}
    </div>
  )
}
// The DOM and connector paths remain in world coordinates. All navigation,
// including a rectangle crossing several topics, transforms ONE ancestor.
export function InfiniteStage({
  graph,
  view,
  motion,
  apiRef,
  onViewChange,
  onAudio,
  playing,
  onFocus,
  onSettled,
  overviewLayout,
}) {
  const root = useRef(null),
    layer = useRef(null),
    selection = useRef(null),
    api = useRef(null)
  const [selecting, setSelecting] = useState(false)
  const [direction, setDirection] = useState('')
  const world = useMemo(() => {
    const next = layoutField(graph)
    next.connections = Array.isArray(graph.connections) ? graph.connections : []
    next.affinities = graph.affinities
    next.speakerId = graph.livePointId || graph.activeId
    next.resources = graph.resources
    return next
  }, [graph])
  const events = useRef({})
  events.current = { onAudio, onViewChange, onFocus, onSettled, overviewLayout }
  const interactive = !!onViewChange
  useLayoutEffect(() => {
    const c = fieldController(root.current, layer.current, selection.current, {
      interactive,
      overviewLayout: (...args) => events.current.overviewLayout?.(...args),
      onSelect: setSelecting,
      onChange: (v) => events.current.onViewChange?.(v),
      onFocus: (id) => events.current.onFocus?.(id),
      onAudio: (id) => events.current.onAudio?.(id),
      onSettled: (state) => events.current.onSettled?.(state),
      onDirection: setDirection,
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
  useLayoutEffect(() => {
    const exports = new AbortController()
    api.current.exportSignal = exports.signal
    return () => exports.abort()
  }, [world, interactive, apiRef])
  const selected = selectedFieldId(world, view)
  const focus = view?.focusId || view?.anchor?.primaryId
  const notes = focus && graph.resources?.[focus]
  const details = world.byId.get(focus)
  const mentioned = graph.shortLabel && world.byId.get(graph.shortFocus)?.label?.includes(graph.shortLabel)
  const expanded = details && (notes?.length || Object.keys(details.formula?.definitions || {}).length)
  return (
    <>
      <div
        ref={root}
        role="region"
        aria-label={graph.title + ' · 无限画布投影'}
        className={
          'infinite-stage field-root' +
          (graph.engineVersion === 2 ? ' field-v2' : '') +
          (expanded ? ' field-reading-open' : '') +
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
        {!view && !selecting && !mentioned && (
          <CoreGuide world={world} graph={graph} selected={selected} interactive={interactive} api={api} />
        )}
        {selecting && <span className="field-instruction">在画布上拖出取景范围 · Esc 取消</span>}
        {direction && <span className="field-direction">{direction}</span>}
        {mentioned && !view && !selecting && (
          <span className="field-mention">
            <span>再次提到</span>
            {graph.shortLabel}
          </span>
        )}
        {graph.engineVersion === 2 && world.nodes[0]?.opening && !view && !selecting && (
          <div className="field-wait" role="status">
            <i aria-hidden="true" />
            等待完整发言
          </div>
        )}
        <div className="field-selection" hidden ref={selection} />
      </div>
      {expanded ? (
        <Reading
          key={focus}
          node={details}
          notes={notes}
          dark={graph.dark || graph.theme === 'night'}
          close={interactive ? () => api.current?.follow() : undefined}
        />
      ) : null}
    </>
  )
}

export function CanvasTools({ apiRef, view, graph, exit, share }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const modern = graph?.engineVersion === 2
  async function exportSlice() {
    setError('')
    setSaving(true)
    try {
      await saveInfiniteSlice(graph, apiRef.current)
    } catch {
      setError('画布已更新或导出失败，请重试')
    } finally {
      setSaving(false)
    }
  }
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
      {modern && view?.region && (
        <button
          disabled={apiRef.current?.current.choice === null}
          onClick={() => apiRef.current?.followContent()}
          title="当前固定区域，切换后跟随框内对象"
        >
          <Crosshair size={16} />
          跟随内容
        </button>
      )}
      {modern && view?.anchor && (
        <button onClick={() => apiRef.current?.fixRegion()} title="当前跟随内容，切换后固定此处坐标">
          <Pin size={16} />
          固定区域
        </button>
      )}
      <button onClick={() => apiRef.current?.back()} aria-label="上一个取景" title="上一个取景">
        <Undo2 size={16} />
      </button>
      <button aria-pressed={!!view?.fit} onClick={() => apiRef.current?.fit()} title="查看全图 · 0">
        <Scan size={16} />
        查看全图
      </button>
      {modern && (
        <button disabled={saving} onClick={exportSlice} aria-label="导出切片" title="按当前画面导出 PNG">
          <Download size={16} />
          <span>{saving ? '导出中' : '导出切片'}</span>
        </button>
      )}
      {share}
      {error && (
        <span role="status" className="field-export-error">
          {error}
        </span>
      )}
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
export function saveInfiniteSlice(graph, api) {
  return exportField(graph, api, true)
}
export function saveInfinitePoster(graph, api) {
  return exportField(graph, api, false)
}
async function exportField(graph, api, slice) {
  if (!api?.element) throw Error('未打开画布')
  const { exportSignal } = api
  if (exportSignal?.aborted) throw Error('画布已经更新')
  const { world, view } = api.current
  const { clientWidth, clientHeight } = api.element
  if (!world || !view || !clientWidth || !clientHeight) throw Error('画布尚未就绪')
  const area = slice ? fieldViewport(view, clientWidth, clientHeight) : world.extent
  const copy = api.element.cloneNode(true)
  copy
    .querySelectorAll(
      '.field-instruction,.field-selection,.field-play,.field-direction,.field-guide,.field-wait',
    )
    .forEach((el) => el.remove())
  const layer = copy.querySelector('.field-layer')
  if (!slice) {
    layer.removeAttribute('data-bridge')
    layer.removeAttribute('data-lens')
    layer.removeAttribute('data-section')
    copy.querySelectorAll('.is-neighbor').forEach((el) => el.classList.remove('is-neighbor'))
    layer.classList.remove('field-overview')
    layer.dataset.reading = 'detail'
    layer.dataset.dense = 'false'
    for (const el of layer.querySelectorAll('[data-clipped]')) el.removeAttribute('data-clipped')
  }
  for (const el of copy.querySelectorAll('.field-node')) {
    const n = world.byId.get(el.dataset.id)
    if (
      !n ||
      (slice &&
        !el.hasAttribute('data-pair') &&
        (Math.abs(n.x - area.x) * 2 >= area.w + n.w || Math.abs(n.y - area.y) * 2 >= area.h + n.h))
    )
      el.remove()
    else if (!slice) el.dataset.read = 'detail'
  }
  const w = slice ? clientWidth : Math.ceil(area.w + 40),
    h = slice ? clientHeight : Math.ceil(area.h + 40)
  const scale = Math.min(2, 8192 / Math.max(w, h), Math.sqrt(16000000 / (w * h)))
  // Keep the off-screen offset outside the exported element. In Chromium
  // computed inset-inline-start may otherwise reapply the negative offset.
  const host = document.createElement('div')
  host.inert = true
  host.setAttribute('aria-hidden', 'true')
  Object.assign(host.style, {
    position: 'fixed',
    left: '-99999px',
    top: 0,
    pointerEvents: 'none',
  })
  host.appendChild(copy)
  Object.assign(copy.style, {
    position: 'relative',
    inset: '0px',
    width: w + 'px',
    height: h + 'px',
  })
  if (!slice) layer.style.transform = 'translate(' + (w / 2 - area.x) + 'px,' + (h / 2 - area.y) + 'px)'
  document.body.appendChild(host)
  const cancel = () => host.remove()
  exportSignal?.addEventListener('abort', cancel, { once: true })
  try {
    // html-to-image clones an SVG in one pass. Its descendants do not inherit
    // the live theme in the serialized document, so resolve their paints here.
    for (const el of copy.querySelectorAll(':is(.field-wires, .field-atlas-links) :is([fill], [stroke], g)')) {
      const style = getComputedStyle(el)
      if (el.hasAttribute('fill')) el.setAttribute('fill', style.fill)
      if (el.hasAttribute('stroke')) {
        el.setAttribute('stroke', style.stroke)
        el.setAttribute('stroke-width', style.strokeWidth)
      }
      if (el.tagName === 'g') el.setAttribute('opacity', style.opacity)
    }
    await Promise.all([
      document.fonts.ready,
      ...Array.from(copy.querySelectorAll('img'), (img) => img.decode().catch(() => {})),
    ])
    if (exportSignal?.aborted || !host.isConnected) throw Error('画布已经更新')
    const blob = await toBlob(copy, {
      pixelRatio: scale,
      skipFonts: true,
    })
    if (!blob || exportSignal?.aborted || !api.element.isConnected || api.current.world !== world)
      throw Error('画布已经更新')
    downloadFile(graph.title + (slice ? '-切片.png' : '-全图.png'), blob)
  } finally {
    exportSignal?.removeEventListener('abort', cancel)
    host.remove()
  }
}

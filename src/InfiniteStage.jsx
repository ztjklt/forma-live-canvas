import React, { useRef, useMemo, useLayoutEffect, useState, memo, useId } from 'react'
import { Focus, Scan, X, ScanLine, Undo2, Crosshair, Download, Pin, Play } from 'lucide-react'
import { layoutField } from './fieldLayout.js'
import { directional } from './fieldWires.js'
import { fieldController, fieldViewport, selectedFieldId } from './fieldCamera.js'
import { downloadFile } from './sessions.js'
import { toBlob } from 'html-to-image'
import { FormulaPanel } from './FormulaPanel.jsx'
import { VoiceCaption } from './VoiceCaption.jsx'
import { FieldIllustration, fieldIllustrations, IllustratedLabel } from './FieldIllustration.jsx'
import { FieldGlyph, districtIllustrations } from './FieldGlyph.jsx'
import { Reading, ReferenceLine } from './engine/Reading.jsx'
import { SketchFrame, SketchWire } from './Sketch.jsx'
import { InkFlow, InkStage } from './InkStage.jsx'
import { Artwork, Reaction, isGif } from './Media.jsx'
import { nativeTheme } from './visualIdentity.js'
import { handStyle, styleTokens } from './visualSystem.js'
import { reactionFor, symbolFor } from './visuals.js'
import { marks } from './Board.jsx'
import './inkStage.css'
import './infiniteStage.css'
import './fieldCanvas.css'
import './fieldLists.css'

const classic = ['#165c52', '#97512d', '#3c5878', '#765180', '#496948', '#9a4137']
const dark = ['#8ad3c5', '#efb283', '#98c4f6', '#d5b3ef', '#a7cc91', '#ffb0a9']
function shade(graph, i = 0) {
  const list = graph.colors?.length ? graph.colors : graph.dark || graph.theme === 'night' ? dark : classic
  return list[i % list.length] || list[0]
}
const at = (n) => ({
  left: n.x - n.w / 2,
  top: n.y - n.h / 2,
  width: n.w,
  height: n.h,
})
// Follow actual parent edges back to this sentence. A labelled connection
// between two trees never becomes a second parent or starts a feedback loop.
function traceTo(wires, focus) {
  const parent = new Map()
  for (const e of wires) if (e.kind === 'local') parent.set(e.to, e.from)
  const path = new Set()
  while (parent.has(focus) && !path.has(focus)) {
    path.add(focus)
    focus = parent.get(focus)
  }
  return new Map([...path].reverse().map((id, order) => [id, order]))
}

function peripheral(stop, node) {
  if (!stop || !node) return false
  if (stop.listPart && node.inside === stop.inside) return false
  if (stop.kind === 'core') return node.owner !== stop.id
  if (stop.kind === 'group') return node.inside !== stop.id
  return node.id !== stop.id
}

const Lines = memo(function Lines({ world, graph, focus, drawn, ink, motion, stop }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const chain = traceTo(world.wires, focus)
  const dim = (edge) =>
    peripheral(stop, world.byId.get(edge.from)) || peripheral(stop, world.byId.get(edge.to))
  const box = world.extent
  const x = box.x - box.w / 2,
    y = box.y - box.h / 2
  return (
    <svg className="field-wires" style={at(box)} viewBox={[x, y, box.w, box.h].join(' ')} aria-hidden="true">
      <defs>
        {['tip', 'rebut'].map((tip) => (
          <marker
            key={tip}
            id={id + tip}
            markerWidth="12"
            markerHeight="10"
            refX="10"
            refY="5"
            orient="auto"
            markerUnits="strokeWidth"
          >
            <path d="M2 1L10 5L2 9L4 5Z" fill={tip === 'rebut' ? 'var(--f-rebut)' : 'var(--f-wire)'} />
          </marker>
        ))}
      </defs>
      {world.wires.map((e, i) => {
        const local = e.kind === 'local'
        if (local && world.byId.get(e.from)?.listPart === 'heading') return null
        const main = local && world.byId.get(e.from)?.kind === 'core'
        const active = local && chain.has(e.to)
        const directed = directional.has(e.kind)
        const color = local ? shade(graph, e.index) : e.kind === 'rebut' ? 'var(--f-rebut)' : 'var(--f-wire)'
        const end = e.points.at(-1)
        const dot = (q) => <circle cx={q.x} cy={q.y} r={local ? 4.5 : 5.3} fill={color} />
        return (
          <g
            key={[e.kind, e.from, e.to].join('/')}
            data-kind={e.kind}
            data-path={i}
            data-peripheral={dim(e) || undefined}
            data-trunk={main || undefined}
            data-traced={active || undefined}
            style={active ? { '--pass': Math.min(4, chain.get(e.to)) * 270 + 'ms' } : undefined}
            opacity={active ? 1 : local ? (main ? 0.9 : 0.73) : e.kind === 'reference' ? 0.75 : 1}
          >
            {local && drawn ? (
              <SketchWire d={e.d} color={color} main={main} ink={ink} emphasis={Number(active)} />
            ) : (
              <path
                className={local ? 'field-stem' : 'field-link'}
                pathLength={local ? 1 : undefined}
                d={e.d}
                fill="none"
                stroke={color}
                strokeWidth={local ? 3 : 3.3}
                strokeLinecap="round"
                strokeDasharray={
                  e.kind === 'related' || e.kind === 'reference'
                    ? '7 9'
                    : e.kind === 'condition'
                      ? '14 7 3 7'
                      : undefined
                }
                markerEnd={directed ? 'url(#' + id + (e.kind === 'rebut' ? 'rebut' : 'tip') + ')' : undefined}
              />
            )}
            {ink && active && motion && <InkFlow d={e.d} main={main} x={end.x} y={end.y} cue={focus} />}
            {!local && dot(e.points[0])}
            {!directed && dot(end)}
          </g>
        )
      })}
      {world.wires.map(({ label, kind, caption: s }, i) =>
        s ? (
          <g
            key={i}
            data-caption={kind}
            data-wire={i}
            data-peripheral={dim(world.wires[i]) || undefined}
            transform={'translate(' + s.x + ' ' + s.y + ')'}
          >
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
function FieldArt({ node: n, motion }) {
  const className = 'field-art' + (n.banner ? ' is-banner' : '')
  if (!motion && isGif(n.image))
    return (
      <span className={className}>
        <Artwork src={n.image} alt="" visuals={{ motion: false }} />
      </span>
    )
  return <img className={className} src={n.image} alt="" draggable="false" />
}
function Figure({ node: n, motion }) {
  return (
    <span className="field-figure">
      <FieldArt node={n} motion={motion} />
      {n.generated && <em>GPT 示意图</em>}
    </span>
  )
}
function Panel({ node: n, theme, reactions, motion, illustration }) {
  if (n.listPart)
    return (
      <span className="field-panel-main">
        <span className="field-words">
          <small aria-hidden="true">{n.ordinal}</small>
          <strong>{n.label}</strong>
        </span>
      </span>
    )
  if (n.visual === 'formula' && n.formula)
    return (
      <>
        <FormulaPanel node={n} />
        {n.image && <Figure node={n} motion={motion} />}
        {n.detail && n.detail !== n.label && <span className="field-quote">{n.detail}</span>}
      </>
    )
  const role = n.sceneLabel || n.visualLabel || n.tag || roleNames[n.role]
  const mood = reactions && !n.image && !n.mark && !n.variable && (n.mood || reactionFor(n.detail || n.label))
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
          {n.label && (
            <strong>
              <IllustratedLabel label={n.label} illustration={illustration} />
            </strong>
          )}
        </span>
        {n.mark ? (
          <DataMark mark={n.mark} unit={n.mark.unit} deltaLabel={n.deltaLabel} />
        ) : n.image ? (
          <Figure node={n} motion={motion} />
        ) : illustration ? (
          <FieldIllustration illustration={illustration} />
        ) : mood ? (
          <Reaction mood={mood} theme={theme} text={n.label} />
        ) : null}
      </span>
      {n.mark && n.image && <Figure node={n} motion={motion} />}
      {n.detail && <span className="field-quote">{n.detail}</span>}
    </>
  )
}
function Point({
  node: n,
  identity,
  preferred,
  illustration,
  relationText,
  subject,
  color,
  selected,
  peripheral,
  theme,
  motion,
  drawn,
  trace,
  reactions,
  audible,
  interactive,
  onFocus,
  onAudio,
  playing,
  mentioned,
  notes,
  highlight,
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
        (n.cover ? ' is-cover' : '') +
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
      data-list-part={n.listPart}
      data-peripheral={peripheral || undefined}
      data-read="detail"
      data-scene-label={n.sceneLabel}
      data-composition={n.composition}
      data-visual={n.panel ? n.visual || 'text' : undefined}
    >
      <button
        type="button"
        className="field-piece"
        aria-label={[
          n.sceneLabel,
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
        {drawn && !n.opening && !n.listPart && (
          <SketchFrame
            node={{
              id: n.id,
              w: n.w,
              h: n.h,
              kind: n.kind === 'core' ? 'hero' : n.kind === 'group' ? 'branch' : 'note',
            }}
            ink={theme === 'ink'}
            trace={trace}
          />
        )}
        {!n.image &&
          !n.opening &&
          !n.compact &&
          (n.kind === 'core' || (n.kind === 'group' && n.arc)) &&
          (illustration ? (
            <FieldIllustration illustration={illustration} />
          ) : (
            <FieldGlyph
              preferred={marks[symbolFor(n.label)] || (relationText || subject ? undefined : preferred)}
              title={relationText || subject || n.label}
              kind={identity?.category}
              context={identity?.label}
            />
          ))}
        {!!relationText && <span className="field-endpoint">{relationText}</span>}
        {n.panel ? (
          <Panel illustration={illustration} node={n} theme={theme} reactions={reactions} motion={motion} />
        ) : (
          <>
            {n.image && <FieldArt node={n} motion={motion} />}
            {n.mark && !n.image && <DataMark mark={n.mark} />}
            {reactions && n.mood && !n.mark && !n.image && (
              <Reaction mood={n.mood} theme={theme} text={n.label} />
            )}
            <span className="field-words">
              {n.opening && (
                <span className="field-signature" aria-hidden="true">
                  织语
                </span>
              )}
              {(n.sceneLabel || n.tag) && <small>{n.sceneLabel || n.tag}</small>}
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
const Parts = memo(function Parts({
  graph,
  world,
  selected,
  touring,
  actions,
  playing,
  voice,
  interactive,
  theme,
  drawn,
  motion,
}) {
  const focus = playing || selected || world.speakerId
  const stop = touring && world.byId.get(selected)
  const identities = new Map(graph.branches.map((b) => [b.id, b]))
  const art = useMemo(() => fieldIllustrations(world.nodes), [world])
  const pictures = districtIllustrations(graph.branches)
  const bridge = world.bridge?.verified && world.bridge
  const subjects = new Map()
  for (const e of world.connections || []) {
    if (!e?.verified || e.kind === 'reference') continue
    if (e.fromTitle && !subjects.has(e.from)) subjects.set(e.from, e.fromTitle)
    if (e.toTitle && !subjects.has(e.to)) subjects.set(e.to, e.toTitle)
  }
  return (
    <>
      <Lines
        world={world}
        graph={graph}
        focus={focus}
        drawn={drawn}
        ink={theme === 'ink'}
        motion={motion}
        stop={stop}
      />
      {world.nodes.some((n) => n.arc) && <svg className="field-atlas-links" aria-hidden="true" />}
      {world.nodes.map((n) => (
        <Point
          key={n.id}
          node={n}
          subject={subjects.get(n.id)}
          identity={identities.get(n.owner)}
          preferred={pictures.get(n.id)}
          illustration={art.get(n.id)}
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
          peripheral={peripheral(stop, n)}
          theme={theme}
          motion={motion}
          reactions={graph.reactions !== false}
          drawn={drawn}
          trace={motion && theme === 'ink' && n.id === focus ? focus : undefined}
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
  voiceChannel,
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
  const cameraRef = useRef(null)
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
    const selectionListeners = new Set([setSelecting])
    const c = fieldController(root.current, layer.current, selection.current, {
      interactive,
      overviewLayout: (...args) => events.current.overviewLayout?.(...args),
      onSelect: (active) => selectionListeners.forEach((listener) => listener(active)),
      onChange: (v) => events.current.onViewChange?.(v),
      onFocus: (id) => events.current.onFocus?.(id),
      onAudio: (id) => events.current.onAudio?.(id),
      onSettled: (state) => events.current.onSettled?.(state),
      onDirection: setDirection,
      onCamera: (info) => cameraRef.current?.(info),
    })
    c.element = root.current
    // Keyboard, Shift-drag and either toolbar operate the same selection.
    c.watchSelection = (listener) => {
      selectionListeners.add(listener)
      listener(c.current.selecting)
      return () => selectionListeners.delete(listener)
    }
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
  const expanded =
    !view?.tour && details && (notes?.length || Object.keys(details.formula?.definitions || {}).length)
  const theme = nativeTheme(graph.theme || 'ink')
  const drawn = theme === 'ink' || handStyle(theme)
  const setting = world.nodes[0]?.opening
    ? 'focus'
    : world.nodes.some((n) => n.mark || n.formula)
      ? 'detail'
      : view?.fit
        ? 'overview'
        : selected
          ? 'branch'
          : 'work'
  return (
    <>
      <div
        ref={root}
        role="region"
        aria-label={graph.title + ' · 无限画布投影'}
        {...styleTokens(theme)}
        data-theme={theme}
        data-drawn={drawn || undefined}
        data-motion={motion !== false}
        data-tour={view?.tour || undefined}
        className={
          'infinite-stage field-root' +
          (graph.engineVersion === 2 ? ' field-v2' : '') +
          (expanded ? ' field-reading-open' : '') +
          (graph.dark || graph.theme === 'night' ? ' field-dark' : '') +
          (!interactive ? ' is-readonly' : '')
        }
      >
        {theme === 'ink' && (
          <InkStage setting={setting} cue={playing || selected || world.speakerId} motion={motion} />
        )}
        <div ref={layer} className="field-layer">
          <Parts
            graph={graph}
            world={world}
            selected={selected}
            touring={!!view?.tour}
            actions={api}
            playing={playing}
            theme={theme}
            drawn={drawn}
            motion={motion !== false}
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
        {voiceChannel && <VoiceCaption channel={voiceChannel} cameraRef={cameraRef} root={root} />}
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

export function CanvasTourButton({ tour, compact = false }) {
  const clock = useRef(null)
  const until = tour?.until
  const duration = tour?.duration
  useLayoutEffect(() => {
    if (!clock.current) return
    clock.current.style.animationDuration = duration + 'ms'
    clock.current.style.animationDelay = Math.min(0, until - performance.now() - duration) + 'ms'
  }, [until, duration])
  if (!tour) return null
  const { playing, index, count, paused } = tour
  const label = playing ? '暂停导览' : index >= 0 ? '继续导览' : '播放导览'
  const progress = index >= 0 ? ` · ${index + 1} / ${count}` : ''
  return (
    <button
      type="button"
      className={compact ? 'canvas-tour tool' : 'canvas-tour'}
      aria-label={label}
      aria-keyshortcuts="Space"
      title={
        paused ? '导览暂不可用，请先恢复投影或停止原声' : label + progress + ' · 空格播放或暂停，左右键切换'
      }
      disabled={paused}
      onClick={tour.toggle}
    >
      {playing ? (
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor">
          <path d="M9.5 8v8m5-8v8" strokeWidth="3" strokeLinecap="round" />
          <circle cx="12" cy="12" r="10.5" strokeWidth="2" opacity=".3" />
          <circle
            key={until}
            className="tour-progress"
            ref={clock}
            cx="12"
            cy="12"
            r="10.5"
            transform="rotate(-90 12 12)"
            pathLength="1"
            strokeWidth="2"
          />
        </svg>
      ) : (
        <Play size={18} fill="currentColor" aria-hidden="true" />
      )}
      {!compact && <span>{label}</span>}
    </button>
  )
}

export function CanvasTools({ apiRef, view, graph, exit, share, captions, tour }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [selecting, setSelecting] = useState(false)
  useLayoutEffect(() => apiRef.current?.watchSelection(setSelecting), [apiRef])
  const modern = graph?.engineVersion === 2
  const canBack = selecting || (!!view && (!view.fit || apiRef.current?.current.canBack))
  const emptyRegion = !!view?.region && apiRef.current?.current.choice === null
  async function exportSlice() {
    tour?.pause()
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
      <CanvasTourButton tour={tour} />
      <button
        aria-label="跟随发言"
        aria-pressed={!view}
        title="跟随发言"
        onClick={() => apiRef.current?.follow()}
      >
        <Focus size={16} />
        <span>跟随发言</span>
      </button>
      <button
        aria-label={selecting ? '取消框选' : '框选切片'}
        aria-pressed={selecting}
        onClick={() => apiRef.current?.select()}
        title={selecting ? '取消框选 · Esc' : '框选画布上的任意区域 · S'}
      >
        <ScanLine size={16} />
        <span>{selecting ? '取消框选' : '框选切片'}</span>
      </button>
      {modern && view?.region && (
        <button
          aria-label="跟随内容"
          disabled={emptyRegion}
          onClick={() => apiRef.current?.followContent()}
          title={emptyRegion ? '所选区域内没有可跟随的内容' : '当前固定区域，切换后跟随框内对象'}
        >
          <Crosshair size={16} />
          <span>跟随内容</span>
        </button>
      )}
      {modern && view?.anchor && (
        <button
          aria-label="固定区域"
          onClick={() => apiRef.current?.fixRegion()}
          title="当前跟随内容，切换后固定此处坐标"
        >
          <Pin size={16} />
          <span>固定区域</span>
        </button>
      )}
      <button
        onClick={() => apiRef.current?.back()}
        disabled={!canBack}
        aria-label="上一个取景"
        title={canBack ? '上一个取景 · Esc' : '尚无上一个取景'}
      >
        <Undo2 size={16} />
      </button>
      <button
        aria-label="查看全图"
        aria-pressed={!!view?.fit}
        onClick={() => apiRef.current?.fit()}
        title="查看全图 · 0"
      >
        <Scan size={16} />
        <span>查看全图</span>
      </button>
      {modern && (
        <button disabled={saving} onClick={exportSlice} aria-label="导出切片" title="按当前画面导出 PNG">
          <Download size={16} />
          <span>{saving ? '导出中' : '导出切片'}</span>
        </button>
      )}
      {captions}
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
  copy.dataset.motion = 'false'
  for (const item of copy.querySelectorAll('[data-edge]')) item.removeAttribute('data-edge')
  const landscape = api.element.querySelector('.ink-stage')
  if (slice && landscape?.width) {
    // A cloned canvas is blank. Freeze the landscape behind this camera
    // only. A world poster has no viewport and keeps the paper background.
    const still = new Image()
    still.src = landscape.toDataURL()
    still.className = 'ink-stage'
    still.dataset.setting = landscape.dataset.setting
    copy.querySelector('canvas.ink-stage').replaceWith(still)
  }
  copy
    .querySelectorAll(
      '.voice-caption,canvas.ink-stage,.ink-edge,.ink-flow,.field-instruction,.field-selection,.field-play,.field-direction,.field-guide,.field-wait,.field-mention',
    )
    .forEach((el) => el.remove())
  const layer = copy.querySelector('.field-layer')
  if (!slice) {
    copy.removeAttribute('data-tour')
    layer.removeAttribute('data-bridge')
    layer.removeAttribute('data-lens')
    layer.style.setProperty('--read-scale', '1')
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
    for (const el of copy.querySelectorAll(
      ':is(.field-wires, .field-atlas-links, .field-print) :is([fill], [stroke], g, .wire)',
    )) {
      const style = getComputedStyle(el)
      if (el.hasAttribute('fill')) el.setAttribute('fill', style.fill)
      if (el.hasAttribute('stroke') || el.classList.contains('wire')) {
        el.setAttribute('stroke', style.stroke)
        el.setAttribute('stroke-width', style.strokeWidth)
        if (el.classList.contains('wire')) el.style.strokeWidth = style.strokeWidth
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

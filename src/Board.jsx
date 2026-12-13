import { nativeTheme } from './visualIdentity.js'
import { themePattern } from './themeArt.js'
import { systemFor } from './visualSystem.js'
import React, { memo, useLayoutEffect, useRef } from 'react'
import {
  Lightbulb,
  Zap,
  Fingerprint,
  Scale,
  Sparkles,
  ChartNoAxesCombined,
  Image,
  Bike,
  TramFront,
  MessagesSquare,
  Leaf,
  TrendingUp,
} from 'lucide-react'
import { SketchFrame, SketchWire } from './Sketch.jsx'
import { Series } from './Series.jsx'
import { Artwork, Reaction } from './Media.jsx'
import { rootAsset, lakeAsset, connector, parentOf } from './model'
export const marks = {
  idea: Lightbulb,
  time: Zap,
  human: Fingerprint,
  limits: Scale,
  root: Sparkles,
  bike: Bike,
  travel: TramFront,
  voice: MessagesSquare,
  leaf: Leaf,
  trend: TrendingUp,
}
function Chart({
  label,
  metrics = [
    { label: '传统方式', count: 120, unit: '分钟', width: 100 },
    { label: 'AI 辅助', count: 30, unit: '分钟', width: 25 },
  ],
}) {
  return (
    <div className="chart-body">
      <h3>
        <ChartNoAxesCombined size={17} />
        {label}
      </h3>
      {metrics.map((m, i) => (
        <React.Fragment key={i}>
          <div className="metric">
            <span>{m.label}</span>
            <strong>
              {m.count} <em>{m.unit}</em>
            </strong>
          </div>
          <div className={'track' + (i ? ' improved' : '')}>
            <div style={{ width: m.width + '%' }} />
          </div>
        </React.Fragment>
      ))}
    </div>
  )
}
function Tile({ node: n, visuals }) {
  const Icon = marks[n.symbol || n.group]
  if (n.kind === 'hero')
    return (
      <>
        {n.abstract ? (
          <img
            className="cover-pattern"
            src={themePattern(n.label, visuals?.theme)}
            alt={n.label + ' · 主题图形'}
            draggable={false}
          />
        ) : (
          <Artwork
            visuals={visuals}
            alt={n.image ? n.label : '古典雕塑与数字艺术'}
            src={n.image || rootAsset}
          />
        )}
        <h1 style={{ fontSize: n.label.length > 8 ? 19 : n.label.length > 7 ? 24 : undefined }}>{n.label}</h1>
        <p style={{ fontSize: n.desc?.length > 14 ? 12 : undefined }}>{n.desc}</p>
      </>
    )
  if (n.kind === 'photo')
    return (
      <>
        <Artwork visuals={visuals} src={n.image || lakeAsset} alt={n.label} />
        <div className="photo-caption">
          <Image size={15} />
          {n.label}
        </div>
      </>
    )
  if (n.kind === 'branch' && n.emphasis) {
    const { level, term, count } = n.emphasis
    const headline = n.headline || n.label
    return (
      <div className="repeat-topic">
        <div>
          <Icon size={level === 2 ? 25 : 21} />
          <h2 style={{ fontSize: Math.min(level === 2 ? 26 : 21, Math.floor((n.w - 51) / headline.length)) }}>
            {headline}
          </h2>
        </div>
        <span>
          {n.emphasis.pinned ? '讲者指定' : (headline === term ? '' : term + ' · ') + count + ' 段提及'}
        </span>
      </div>
    )
  }
  if (n.kind === 'branch')
    return (
      <>
        <Icon size={23} strokeWidth={2.05} />
        <h2>{n.label}</h2>
      </>
    )
  if (n.series)
    return (
      <Series theme={visuals?.theme} series={n.series} label={n.label} sketch={visuals?.theme === 'sketch'} />
    )
  if (n.kind === 'chart') return <Chart label={n.label} metrics={n.metrics} />
  if (n.kind === 'quote')
    return (
      <>
        <div className="quote-glyph" aria-hidden="true">
          “
        </div>
        <blockquote>
          {n.mood && visuals?.reactions !== false && (
            <Reaction theme={visuals?.theme} mood={n.mood} text={n.label} />
          )}
          {n.label}
        </blockquote>
        <div className="byline">
          <span className="avatar small">
            {n.citation ? n.citation.name.match(/\d+$/)?.[0] || n.citation.name[0] : '林'}
          </span>
          {n.citation ? (
            <>
              <span>{n.citation.name}</span>
              <time>{n.citation.time}</time>
            </>
          ) : (
            '林知夏'
          )}
        </div>
      </>
    )
  return (
    <>
      {n.mood && visuals?.reactions !== false && (
        <Reaction theme={visuals?.theme} mood={n.mood} text={n.label} />
      )}
      <span>{n.label}</span>
    </>
  )
}
export const Board = memo(function Board({
  nodes,
  current,
  focus,
  camera,
  instant,
  manual,
  onNode,
  playing,
  shown,
  story = false,
  visuals,
}) {
  const sketch = visuals?.theme === 'sketch'
  const ink = nativeTheme(visuals?.theme) === 'ink'
  const system = systemFor(visuals?.theme)
  const group = parentOf(nodes, focus)
  const view = nodes.filter((n) => shown.has(n.id))
  const select = nodes.find((n) => n.id === focus)
  const isolated = select && select.kind !== 'branch' && select.kind !== 'hero'
  const dim = (n) =>
    !(story && n.id === 'root') &&
    focus !== 'root' &&
    !manual &&
    (isolated ? n.id !== focus : n.group !== group)
  return (
    <div
      data-board={nativeTheme(visuals?.theme)}
      className={'board' + (instant ? ' instant' : '')}
      style={{ transform: 'translate3d(' + camera.x + 'px,' + camera.y + 'px,0) scale(' + camera.s + ')' }}
    >
      <svg className="wires" width="1" height="1" aria-hidden="true">
        {view.slice(1).map((n) => {
          const main = n.kind === 'branch'
          const a = nodes.find((i) => i.id === (main ? 'root' : n.group))
          const link = connector(a, n)
          if (system?.line === 'elbow' && !n.rail) {
            const { x1, y1, x2, y2 } = link
            link.d =
              a.vertical || (a.balanced && a.id !== 'root')
                ? `M${x1} ${y1}V${(y1 + y2) / 2}H${x2}V${y2}`
                : `M${x1} ${y1}H${(x1 + x2) / 2}V${y2}H${x2}`
          }
          const wireColor = system
            ? system.colors[{ idea: 'primary', time: 'secondary', limits: 'accent', human: 'extra' }[n.group]]
            : sketch
              ? { idea: '#4677a9', time: '#3a896d', limits: '#c57139', human: '#885fad' }[n.group]
              : { idea: '#91affd', time: '#74cdb9', limits: '#f5b578', human: '#b39bef' }[n.group]
          return (
            <g
              key={n.id}
              className={
                'hue-' +
                n.group +
                (dim(n) || (main && focus !== 'root' && !story) || isolated ? ' blurred' : '')
              }
            >
              {sketch || ink ? (
                <SketchWire ink={ink} d={link.d} color={wireColor} main={main} emphasis={n.emphasis?.level} />
              ) : (
                <path
                  fill="none"
                  stroke={wireColor}
                  strokeLinecap="round"
                  className={system?.line === 'dash' ? 'wire vs-dash' : 'wire'}
                  d={link.d}
                  strokeWidth={main ? 3 + (n.emphasis?.level || 0) * 1.4 : 2.05}
                  pathLength="1"
                />
              )}
              {playing && current === n.id && (
                <path d={link.d} className="line-flash" pathLength="1" strokeWidth="3.8" />
              )}
              {!main &&
                (system?.line === 'elbow' ? (
                  <rect className="port" x={link.x2 - 3} y={link.y2 - 3} width="6" height="6" />
                ) : (
                  <circle fill={wireColor} className="port" cx={link.x2} cy={link.y2} r="3.3" />
                ))}
            </g>
          )
        })}
      </svg>
      {view.map((n) => (
        <button
          type="button"
          data-id={n.id}
          data-emphasis={n.emphasis?.level}
          aria-description={
            n.emphasis?.pinned
              ? n.emphasis.term + '，讲者指定'
              : n.emphasis
                ? n.emphasis.term + '，' + n.emphasis.count + ' 段发言提及'
                : undefined
          }
          title={
            n.emphasis?.pinned
              ? n.emphasis.term + ' · 讲者指定'
              : n.emphasis
                ? n.emphasis.term + ' · ' + n.emphasis.count + ' 段发言提及'
                : undefined
          }
          key={n.id}
          tabIndex={dim(n) ? -1 : 0}
          aria-hidden={dim(n)}
          aria-label={
            n.id === 'root'
              ? '查看全景'
              : n.series
                ? n.label + '图表'
                : (n.headline || n.label).replaceAll('\n', '')
          }
          className={
            'node ' +
            n.kind +
            ' hue-' +
            n.group +
            (n.series ? ' has-series' : '') +
            (n.mood && visuals?.reactions !== false ? ' has-reaction' : '') +
            (dim(n) ? ' blurred' : '') +
            (playing && current === n.id ? ' active-node' : '') +
            (n.citation ? ' live-quote' : '') +
            (n.user ? ' user' : '')
          }
          onClick={(e) => onNode(n, e)}
          style={{ left: n.x - n.w / 2, top: n.y - n.h / 2, width: n.w, height: n.h }}
        >
          {(sketch || ink) && <SketchFrame node={n} ink={ink} />}
          <Tile node={n} visuals={visuals} />
        </button>
      ))}
    </div>
  )
})

// Render text at the destination size. A different projector, font or sidebar can change line breaks.
function useFitCopy(node, visuals) {
  const sheet = useRef()
  useLayoutEffect(() => {
    const el = sheet.current
    const heading = el.querySelector('h1')
    if (!heading) return
    let disposed = false
    function adjust() {
      if (disposed) return
      heading.style.removeProperty('font-size')
      const ideal = parseFloat(getComputedStyle(heading).fontSize)
      let high = Math.floor(ideal),
        low = Math.min(18, high)
      if (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) return
      while (low < high) {
        const test = Math.ceil((low + high) / 2)
        heading.style.fontSize = test + 'px'
        if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) high = test - 1
        else low = test
      }
      heading.style.fontSize = low + 'px'
    }
    const ro = new ResizeObserver(adjust)
    ro.observe(el.parentElement)
    adjust()
    document.fonts.ready.then(adjust)
    return () => {
      disposed = true
      ro.disconnect()
    }
  }, [node, visuals])
  return sheet
}

export function Spotlight({ node, branch, source, space, onBack, visuals }) {
  const sheet = useFitCopy(node, visuals)
  const Icon = marks[node.symbol || node.group],
    media = node.kind === 'photo',
    chart = node.kind === 'chart'
  const quote = node.kind === 'quote'
  if (node.citation) source = node.citation
  return (
    <div
      className={'closeup hue-' + node.group + (media ? ' picture-focus' : '')}
      style={{ top: space.y - space.h / 2, height: space.h }}
    >
      <button
        ref={sheet}
        className={'focus-sheet ' + (media ? 'with-photo' : node.series ? 'with-series' : '')}
        aria-label={'返回' + (branch.headline || branch.label)}
        onClick={onBack}
      >
        {media && <Artwork visuals={visuals} src={node.image || lakeAsset} alt={node.label} />}
        <div className="focus-copy">
          {!node.series && (
            <div className="focus-kicker">
              <Icon size={21} />
              {branch.headline || branch.label}
            </div>
          )}
          {node.mood && visuals?.reactions !== false && (
            <Reaction theme={visuals?.theme} mood={node.mood} text={node.label} />
          )}
          {node.series ? (
            <Series
              theme={visuals?.theme}
              series={node.series}
              label={node.label}
              large
              sketch={visuals?.theme === 'sketch'}
            />
          ) : chart ? (
            <div className="focus-metrics">
              <Chart {...node} />
            </div>
          ) : (
            <h1>{quote ? '“' + node.label + '”' : node.label}</h1>
          )}
          {source && (
            <div className="focus-source">
              {!quote && <p>{source.text}</p>}
              <div>
                <span className="avatar">{source.name.match(/\d+$/)?.[0] || source.name[0]}</span>
                {source.name}
                <span>{source.time}</span>
              </div>
            </div>
          )}
        </div>
      </button>
    </div>
  )
}

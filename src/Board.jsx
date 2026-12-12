import React, { memo } from 'react'
import { Lightbulb, Zap, Fingerprint, Scale, Sparkles, ChartNoAxesCombined, Image } from 'lucide-react'
import { rootAsset, lakeAsset, connector, parentOf } from './model'
export const marks = { idea: Lightbulb, time: Zap, human: Fingerprint, limits: Scale, root: Sparkles }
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
function CoverPattern({ title }) {
  const seed = Array.from(title).reduce((n, c) => (n * 31 + c.codePointAt(0)) % 997, 1)
  const angle = (seed % 33) - 16
  const hue = [224, 245, 202, 218, 261][seed % 5]
  return (
    <svg viewBox="0 0 238 144" className="cover-pattern" role="img" aria-label={title + ' · 主题图形'}>
      <rect width="238" height="144" fill={'hsl(' + hue + ' 100% 96%)'} />
      <g transform={'rotate(' + angle + ' 119 72)'}>
        {Array.from({ length: 43 }, (_, i) => {
          const x = -20 + i * 6.65,
            y = 75 + 34 * Math.sin(i * 0.15 + (seed % 5))
          return (
            <ellipse
              key={i}
              cx={x}
              cy={y}
              rx={23 + i * 0.25}
              ry={47}
              transform={'rotate(' + (i * 3 - 48) + ' ' + x + ' ' + y + ')'}
              fill="none"
              stroke={'hsl(' + (hue + 20 - i * 0.8) + ' 92% ' + (43 + i / 2) + '%)'}
              strokeWidth="1.55"
            />
          )
        })}
      </g>
      <circle cx={seed % 2 ? 188 : 52} cy="37" r="13" fill="#ff5939" />
    </svg>
  )
}

function Tile({ node: n }) {
  const Icon = marks[n.group]
  if (n.kind === 'hero')
    return (
      <>
        {n.abstract ? (
          <CoverPattern title={n.label} />
        ) : (
          <img
            alt={n.image ? n.label : '蓝色像素中的古典雕塑'}
            src={n.image || rootAsset}
            draggable="false"
          />
        )}
        <h1 style={{ fontSize: n.label.length > 8 ? 19 : n.label.length > 7 ? 24 : undefined }}>{n.label}</h1>
        <p style={{ fontSize: n.desc?.length > 14 ? 12 : undefined }}>{n.desc}</p>
      </>
    )
  if (n.kind === 'photo')
    return (
      <>
        <img src={n.image || lakeAsset} alt={n.label} draggable="false" />
        <div className="photo-caption">
          <Image size={15} />
          {n.label}
        </div>
      </>
    )
  if (n.kind === 'branch')
    return (
      <>
        <Icon size={23} strokeWidth={2.05} />
        <h2>{n.label}</h2>
      </>
    )
  if (n.kind === 'chart') return <Chart label={n.label} metrics={n.metrics} />
  if (n.kind === 'quote')
    return (
      <>
        <div className="quote-glyph" aria-hidden="true">
          “
        </div>
        <blockquote>{n.label}</blockquote>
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
  return <>{n.label}</>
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
}) {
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
      className={'board' + (instant ? ' instant' : '')}
      style={{ transform: 'translate3d(' + camera.x + 'px,' + camera.y + 'px,0) scale(' + camera.s + ')' }}
    >
      <svg className="wires" width="1" height="1" aria-hidden="true">
        {view.slice(1).map((n) => {
          const main = n.kind === 'branch'
          const a = nodes.find((i) => i.id === (main ? 'root' : n.group))
          const link = connector(a, n)
          const wireColor = { idea: '#91affd', time: '#74cdb9', limits: '#f5b578', human: '#b39bef' }[n.group]
          return (
            <g
              key={n.id}
              className={
                'hue-' +
                n.group +
                (dim(n) || (main && focus !== 'root' && !story) || isolated ? ' blurred' : '')
              }
            >
              <path
                fill="none"
                stroke={wireColor}
                strokeLinecap="round"
                className="wire"
                d={link.d}
                strokeWidth={main ? 3 : 2.05}
                pathLength="1"
              />
              {playing && current === n.id && (
                <path d={link.d} className="line-flash" pathLength="1" strokeWidth="3.8" />
              )}
              {!main && <circle fill={wireColor} className="port" cx={link.x2} cy={link.y2} r="3.3" />}
            </g>
          )
        })}
      </svg>
      {view.map((n) => (
        <button
          type="button"
          data-id={n.id}
          key={n.id}
          tabIndex={dim(n) ? -1 : 0}
          aria-hidden={dim(n)}
          aria-label={n.id === 'root' ? '查看全景' : n.label.replaceAll('\n', '')}
          className={
            'node ' +
            n.kind +
            ' hue-' +
            n.group +
            (dim(n) ? ' blurred' : '') +
            (playing && current === n.id ? ' active-node' : '') +
            (n.citation ? ' live-quote' : '') +
            (n.user ? ' user' : '')
          }
          onClick={(e) => onNode(n, e)}
          style={{ left: n.x - n.w / 2, top: n.y - n.h / 2, width: n.w, height: n.h }}
        >
          <Tile node={n} />
        </button>
      ))}
    </div>
  )
})

export function Spotlight({ node, branch, source, space, onBack }) {
  const Icon = marks[node.group],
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
        className={'focus-sheet ' + (media ? 'with-photo' : '')}
        aria-label={'返回' + branch.label}
        onClick={onBack}
      >
        {media && <img src={node.image || lakeAsset} alt={node.label} />}
        <div className="focus-copy">
          <div className="focus-kicker">
            <Icon size={21} />
            {branch.label}
          </div>
          {chart ? (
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

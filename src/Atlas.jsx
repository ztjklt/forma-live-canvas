import { nativeTheme } from './visualIdentity.js'
import { systemFor } from './visualSystem.js'
import React from 'react'
import { catalogue } from './inkArt.js'
import { Artwork } from './Media.jsx'
import { themePattern } from './themeArt.js'
import { Phrasing } from './Interview.jsx'
import { chartForm } from './composition.js'
import './atlas.css'

export function Atlas({ scene, onChapter }) {
  const art = catalogue.find((a) => a.id === scene.artId)
  const Row = onChapter ? 'button' : 'div'
  return (
    <div className="at-cover" data-count={scene.items.length} style={{ '--chapters': scene.items.length }}>
      <div className="at-title">
        <div>
          <span>{scene.source}</span>
          <h2 style={{ '--n': Array.from(scene.label).length }}>
            <Phrasing text={scene.label} />
          </h2>
        </div>
        {art ? (
          <Artwork alt="" src={art.src} visuals={{ theme: scene.theme }} />
        ) : (
          <img alt="" src={themePattern(scene.label, scene.theme)} />
        )}
      </div>
      <div className="at-index">
        {scene.items.map(({ text, tag }, index) => (
          <Row
            key={index}
            className="at-chapter"
            {...(onChapter
              ? { onClick: () => onChapter(index), title: '预览此章节', 'aria-label': '预览章节 ' + text }
              : {})}
          >
            <span>0{index + 1}</span>
            <div>
              {text !== tag && <small>{tag}</small>}
              <p style={{ '--n': Array.from(text).length }}>
                <Phrasing text={text} />
              </p>
            </div>
          </Row>
        ))}
      </div>
    </div>
  )
}
// The point centre, line and displayed number use exactly the same coordinates.
// Distinct silhouettes also remain legible in monochrome projection.
function Marker({ theme, x, y }) {
  const solid = { fill: 'var(--accent1)' }
  const outline = { stroke: 'var(--accent1)', strokeWidth: 4, fill: 'var(--page)' }
  let shape
  switch (theme) {
    case 'ink':
      shape = (
        <>
          <path d="M-12 -9 Q-4 -14 10 -11L12 11L-11 12Z" fill="var(--other)" />
          <path d="M-6 -6L6 -6L6 6H-6Z" fill="none" stroke="var(--page)" strokeWidth="1.6" />
        </>
      )
      break
    case 'sketch':
      shape = (
        <>
          <path d="M-11 1Q-13 -11 0 -10Q13 -9 11 3Q9 13 -2 11Q-12 10 -11 -2" {...outline} />
          <circle cx="1" cy="1" r="5.5" fill="var(--accent2)" />
        </>
      )
      break
    case 'blue':
      shape = (
        <>
          <rect x="-10" y="-10" width="20" height="20" {...outline} />
          <path d="M0 -16V16 M-16 0H16" stroke="var(--accent1)" strokeWidth="2" />
        </>
      )
      break
    case 'night':
      shape = (
        <>
          <circle r="20" opacity=".14" fill="var(--accent2)" />
          <path d="M0 -15Q2 -2 15 0 Q2 2 0 15Q-2 2 -15 0Q-2 -2 0 -15" fill="var(--accent2)" />
        </>
      )
      break
    case 'flare':
      shape = (
        <>
          <circle r="15" {...outline} strokeWidth="2" />
          <circle r="8" fill="var(--accent2)" />
        </>
      )
      break
    case 'iris':
      shape = (
        <>
          <circle r="16" fill="var(--light)" />
          {[0, 90, 180, 270].map((a) => (
            <ellipse key={a} cy="-6" rx="6" ry="8" transform={'rotate(' + a + ')'} fill="var(--other)" />
          ))}
          <circle r="4" fill="var(--page)" />
        </>
      )
      break
    case 'press':
      shape = <rect x="-10" y="-10" width="20" height="20" {...solid} />
      break
    default:
      shape = <circle r="10" {...outline} />
  }
  return <g transform={'translate(' + x + ' ' + y + ')'}>{shape}</g>
}

function RingBezel({ theme }) {
  if (theme === 'sketch')
    return (
      <ellipse
        cx="179"
        cy="180"
        rx="178"
        ry="175"
        transform="rotate(14 179 180)"
        stroke="var(--writing)"
        strokeWidth="1.8"
        fill="none"
      />
    )
  if (theme === 'blue' || theme === 'night' || theme === 'flare') {
    const n = theme === 'blue' ? 100 : 60
    return (
      <g transform="translate(180 180)" stroke="var(--muted)">
        {Array.from({ length: n }, (_, i) => (
          <path
            key={i}
            d={i % 5 ? 'M0 -176v6' : 'M0 -176v13'}
            opacity={i % 5 ? 0.4 : 1}
            strokeWidth={i % 5 ? 1.2 : 2.2}
            transform={'rotate(' + (i * 360) / n + ')'}
          />
        ))}
      </g>
    )
  }
  if (theme === 'ink')
    return (
      <g fill="none" stroke="var(--writing)">
        <circle cx="180" cy="180" r="169" strokeWidth="1.8" />
        <circle cx="180" cy="180" r="173" />
      </g>
    )
  return null
}

const ringMeasures = {
  blue: [137, 39],
  night: [146, 22],
  flare: [121, 68],
  ink: [141, 47],
  iris: [125, 87],
  press: [123, 100],
}
const fallbackColors = ['var(--accent1)', 'var(--accent2)', '#ea8c52', '#9480df', '#79ae65']
export function Chart({ scene }) {
  const theme = nativeTheme(scene.theme)
  const swatch = systemFor(theme)?.colors
  const fillId = React.useId()
  const colors = swatch
    ? [swatch.primary, swatch.secondary, swatch.accent, swatch.extra, swatch.ink]
    : fallbackColors
  const values = scene.bars
  const form = chartForm(scene)
  if (form === 'line') {
    const max = Math.max(...values.map((v) => v.count))
    const points = values.map((v, i) => [87 + (696 * i) / (values.length - 1), 298 - (235 * v.count) / max])
    const path = points.map((p) => p.join(',')).join(' ')
    return (
      <div className="at-trend">
        <svg viewBox="0 0 870 370" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <path
              key={i}
              stroke="var(--rule)"
              strokeWidth="1.4"
              strokeDasharray={i ? '6 7' : undefined}
              d={`M32 ${298 - i * 78}h806`}
            />
          ))}
          <defs>
            {theme === 'blue' || theme === 'sketch' ? (
              <pattern
                id={fillId}
                patternUnits="userSpaceOnUse"
                width="10"
                height="10"
                patternTransform="rotate(36)"
              >
                <path d="M0 0V10" stroke="var(--accent1)" opacity=".44" strokeWidth="2.3" />
              </pattern>
            ) : (
              <linearGradient id={fillId} x2="0" y2="1">
                <stop
                  stopColor="var(--accent1)"
                  stopOpacity={theme === 'night' || theme === 'flare' ? '.45' : '.23'}
                />
                <stop offset="1" stopColor="var(--accent2)" stopOpacity=".02" />
              </linearGradient>
            )}
          </defs>
          {theme === 'press' ? (
            points.map(([x, y], i) => (
              <rect key={i} x={x - 51} y={y} width="102" height={298 - y} fill="var(--writing)" />
            ))
          ) : (
            <polygon points={`87,298 ${path} 783,298`} fill={'url(#' + fillId + ')'} />
          )}
          {theme === 'sketch' && (
            <polyline
              points={path}
              stroke="var(--writing)"
              opacity=".5"
              strokeWidth="1.8"
              fill="none"
              transform="translate(-1 4)"
            />
          )}
          {(theme === 'blue' || theme === 'ink' || theme === 'flare') &&
            points.map(([x, y], i) => (
              <path
                key={i}
                d={`M${x} ${y}V298`}
                stroke="var(--muted)"
                opacity=".63"
                strokeDasharray="3 6"
                strokeWidth="1.4"
              />
            ))}
          <polyline
            points={path}
            pathLength="1"
            stroke="var(--accent1)"
            strokeWidth={theme === 'blue' ? 2.6 : theme === 'iris' ? 7 : 4.5}
            strokeLinejoin="round"
            fill="none"
          />
          {points.map(([x, y], i) => (
            <g key={i}>
              <Marker theme={theme} x={x} y={y} />
              <text
                x={x}
                y={y - 25}
                fontWeight="650"
                fill="var(--writing)"
                fontSize={String(values[i].count).length > 6 ? 22 : 29}
              >
                {values[i].count}
                <tspan fontSize="19">{values[i].unit}</tspan>
              </text>
              <text x={x} y="350" fontSize="23" fill="var(--muted)">
                {values[i].label}
              </text>
            </g>
          ))}
        </svg>
        <span className="at-a11y">{values.map((v) => v.label + v.count + v.unit).join('，')}</span>
      </div>
    )
  }
  if (form === 'ring') {
    let total = 0
    const [r, width] = Object.hasOwn(ringMeasures, theme) ? ringMeasures[theme] : [142, 59]
    return (
      <div className="at-share">
        <svg viewBox="0 0 360 360" aria-hidden="true">
          {values.length === 1 && (
            <circle cx="180" cy="180" r={r} stroke="var(--rule)" fill="none" strokeWidth={width} />
          )}
          {values.map((v, i) => {
            const offset = total
            total += v.count
            return (
              <circle
                key={i}
                r={r}
                cx="180"
                cy="180"
                transform="rotate(-90 180 180)"
                pathLength="100"
                fill="none"
                stroke={colors[i]}
                strokeWidth={width}
                strokeDashoffset={-offset}
                strokeDasharray={v.count + ' ' + (100 - v.count)}
              />
            )
          })}
          <RingBezel theme={theme} />
          <text x="180" y="174" fill="var(--writing)" fontSize="49" fontWeight="640">
            {values.length === 1 ? values[0].count + '%' : '100%'}
          </text>
          <text x="180" y="214" fill="var(--muted)" fontSize="22">
            {values.length === 1 ? values[0].label : '合计'}
          </text>
        </svg>
        <div>
          {values.map((v, i) => (
            <div key={i}>
              <i style={{ background: colors[i] }} />
              {v.label}
              <b>
                {v.count}
                <small>%</small>
              </b>
            </div>
          ))}
        </div>
      </div>
    )
  }
  return (
    <div>
      {values.map((b, i) => (
        <div className="sf-bar" key={i}>
          <div>
            <span>{b.label}</span>
            <b>
              {b.count}
              <small>{b.unit}</small>
            </b>
          </div>
          <div className="sf-track">
            <i style={{ width: b.width + '%', animationDelay: i * 0.08 + 's' }} />
          </div>
        </div>
      ))}
    </div>
  )
}

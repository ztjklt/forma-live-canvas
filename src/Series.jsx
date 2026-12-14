import { systemFor } from './visualSystem.js'
import React, { useId } from 'react'
import { ChartBar, ChartLine, ChartPie } from 'lucide-react'
import './series.css'

const icons = { line: ChartLine, ring: ChartPie, bars: ChartBar }
const defaultPalette = ['#3569f6', '#0bb298', '#ffb240', '#9463df', '#fa7271']
const valueText = ({ count, unit }) => count + (unit === '%' ? '%' : '')

function Bars({ values, max }) {
  return (
    <div className="fs-bars">
      {values.map((v) => (
        <React.Fragment key={v.label}>
          <span>{v.label}</span>
          <div className="fs-track">
            <div style={{ width: (v.count / max) * 100 + '%' }} />
          </div>
          <strong>{valueText(v)}</strong>
        </React.Fragment>
      ))}
    </div>
  )
}

function Line({ colors, values, max, sketch }) {
  const id = useId()
  const points = values.map((v, i) => ({
    ...v,
    x: i / (values.length - 1),
    y: 1 - v.count / max,
  }))
  const path = points.map(({ x, y }, i) => (i ? 'L' : 'M') + x * 200 + ' ' + y * 70).join(' ')
  const digits = Math.max(...points.map((v) => valueText(v).length))
  const labelWidths = points.map((v) => v.label.length - 0.38 * (v.label.match(/[a-zA-Z0-9]/g)?.length || 0))
  const width = Math.max(digits * 0.68, ...labelWidths)
  return (
    <div className="fs-line" style={{ '--slots': values.length, '--span': width }}>
      <svg viewBox="0 0 200 70" preserveAspectRatio="none">
        <defs>
          <linearGradient id={id + '-area'} x2="0" y2="1">
            <stop stopColor={colors?.primary || '#2789fa'} stopOpacity=".2" />
            <stop offset="1" stopColor={colors?.primary || '#2789fa'} stopOpacity=".015" />
          </linearGradient>
          <linearGradient id={id + '-ink'} gradientUnits="userSpaceOnUse" x2="200">
            <stop stopColor={colors?.primary || '#3465f5'} />
            <stop offset="1" stopColor={colors?.secondary || '#08ab9d'} />
          </linearGradient>
        </defs>
        <path d={path + 'L200 70H0Z'} fill={'url(#' + id + '-area)'} />
        <path
          pathLength="1"
          d={path}
          stroke={'url(#' + id + '-ink)'}
          strokeWidth="2.6"
          strokeLinejoin="round"
          fill="none"
        />
        {sketch && (
          <path
            d={path}
            transform="translate(-1 2) rotate(-1 100 35)"
            fill="none"
            stroke="#3165c3"
            strokeWidth="1"
            opacity=".45"
          />
        )}
      </svg>
      {points.map((v) => (
        <div className="fs-point" key={v.label} style={{ left: v.x * 100 + '%', top: v.y * 100 + '%' }}>
          <strong>{valueText(v)}</strong>
        </div>
      ))}
      {points.map((v) => (
        <span key={v.label} style={{ left: v.x * 100 + '%' }}>
          {v.label}
        </span>
      ))}
    </div>
  )
}

function Ring({ values, label, sketch, palette }) {
  const single = values.length === 1
  const legend = !single || values[0].label !== label
  return (
    <div className="fs-ring">
      <div className="fs-dial">
        <svg viewBox="0 0 100 100">
          <g transform="rotate(-90 50 50)">
            <circle cx="50" cy="50" r="42" fill="none" strokeWidth="14" stroke="#edf2fb" />
            {values.map((v, i) => {
              const start = values.slice(0, i).reduce((sum, d) => sum + d.count, 0)
              return (
                <circle
                  key={v.label}
                  cx="50"
                  cy="50"
                  r="42"
                  pathLength="100"
                  fill="none"
                  strokeWidth="14"
                  stroke={palette[i]}
                  strokeDasharray={v.count + ' 100'}
                  strokeDashoffset={-start}
                />
              )
            })}
          </g>
          {sketch && (
            <ellipse cx="49.5" cy="50" rx="49" ry="48.2" stroke="#2956b985" strokeWidth="1" fill="none" />
          )}
        </svg>
        <strong>{single ? valueText(values[0]) : '100%'}</strong>
      </div>
      {legend && (
        <div className="fs-key">
          {values.map((v, i) => (
            <div key={v.label}>
              <i style={{ background: palette[i] }} />
              <span>{v.label}</span>
              {!single && <strong>{valueText(v)}</strong>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function Series({ theme, series, label, large = false, sketch = false }) {
  const colors = systemFor(theme)?.colors
  const palette = colors
    ? [colors.primary, colors.secondary, colors.accent, colors.extra, colors.ink]
    : defaultPalette
  const { type, values } = series
  const Icon = icons[type]
  const max = Math.max(...values.map((v) => v.count))
  const unit = values[0].unit
  const description = values.map((v) => v.label + ' ' + v.count + v.unit).join('，')
  return (
    <div
      className={'forma-series' + (large ? ' fs-large' : '') + (sketch ? ' fs-sketch' : '')}
      role="img"
      aria-label={label + '，' + description}
    >
      <div className="fs-frame" aria-hidden="true">
        <div className="fs-heading">
          <Icon />
          <span>{label}</span>
          {unit !== '%' && <small>单位 · {unit}</small>}
        </div>
        {type === 'bars' && <Bars values={values} max={max} />}
        {type === 'line' && <Line colors={colors} values={values} max={max} sketch={sketch} />}
        {type === 'ring' && <Ring palette={palette} values={values} label={label} sketch={sketch} />}
      </div>
    </div>
  )
}

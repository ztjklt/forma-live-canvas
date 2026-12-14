import React, { memo } from 'react'
import './sketch.css'

// Draw each edge in two passes, keeping the same pen movement on every render and export.
function pen(key) {
  let seed = 1
  for (const ch of key) seed = (Math.imul(seed, 31) + ch.codePointAt(0)) >>> 0
  return (value, amount = 1) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.round((value + (seed / 2147483648 - 1) * amount) * 10) / 10
  }
}

function outline(w, h, r, p) {
  const x = Math.round(w / 3),
    y = Math.round(h / 3)
  return [
    `M ${r} ${p(0)}`,
    `C ${x} ${p(0, 3)} ${2 * x} ${p(0, 3)} ${w - r} ${p(0)}`,
    `Q ${p(w)} ${p(0)} ${p(w)} ${r}`,
    `C ${p(w, 2)} ${y} ${p(w, 2)} ${2 * y} ${p(w)} ${h - r}`,
    `Q ${p(w)} ${p(h)} ${w - r} ${p(h)}`,
    `C ${2 * x} ${p(h, 3)} ${x} ${p(h, 3)} ${r} ${p(h)}`,
    `Q ${p(0)} ${p(h)} ${p(0)} ${h - r}`,
    `C ${p(0, 2)} ${2 * y} ${p(0, 2)} ${y} ${p(0)} ${r}`,
    `Q ${p(0)} ${p(0)} ${r} ${p(0)} Z`,
  ].join(' ')
}

// The dry tip and second, narrower pass give the marker a translucent edge.
function Marker({ x, y, w }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${w / 100} 1)`} fill="currentColor" stroke="none">
      <path opacity=".64" d="M1 1 Q34 -2 99 -1 L98 2 L100 2 L98 9 Q60 8 0 11 L2 7 L0 6 Z" />
      <path opacity=".38" d="M4 3 Q45 3 97 0 L100 8 Q52 8 1 13 L2 10 Z" />
    </g>
  )
}

export const SketchFrame = memo(function SketchFrame({ node, ink = false, trace }) {
  const { w, h, id, kind } = node
  const hero = kind === 'hero',
    branch = kind === 'branch'
  const p = pen(String(id)),
    r = ink ? (branch ? Math.min(23, h / 2) : 8) : hero ? 12 : branch ? 14 : 7
  const edge = outline(w, h, r, p)
  const shadow = hero ? 5 : branch ? 4 : 2.5
  // The PNG renderer retains computed styles only on the SVG root. Children
  // inherit the paper fill, ink stroke and highlighter color from this element.
  return (
    <svg
      aria-hidden="true"
      className="sketch-frame"
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d={edge}
        fill="currentColor"
        stroke="none"
        opacity={hero ? 0.55 : branch ? 1 : 0.32}
        transform={`translate(${shadow - 1} ${shadow})`}
      />
      <path d={edge} strokeWidth={hero ? 2.1 : branch ? 1.8 : 1.25} />
      <path d={outline(w, h, r, p)} fill="none" strokeWidth=".85" opacity=".56" />
      {trace && <path className="ink-edge" key={trace} d={edge} fill="none" pathLength="1" />}
      {!ink && branch && <Marker x={41} y={h / 2 + 1} w={w - 54} />}
      {!ink && hero && (
        <>
          <Marker x={w * 0.14} y={h - 56} w={w * 0.72} />
          <path
            transform={`translate(${w - 5} 3)`}
            fill="none"
            stroke="#dc8b1c"
            strokeWidth="3.1"
            d="M-5 -12 Q-5 -16 -2 -24 M5 -9 Q11 -17 17 -20 M12 0 Q17 -2 23 -2"
          />
        </>
      )}
    </svg>
  )
})

export const SketchWire = memo(function SketchWire({ d, color, main, emphasis = 0, ink = false }) {
  // Connectors use absolute M/C/L/Q commands. Move only the Bézier controls,
  // so paths keep their endpoints and the narrow rails in the square layout.
  const p = pen(d)
  const loose = d.replace(/[CQ][^A-Z]+/g, (curve) => {
    const values = curve.slice(1).trim().split(/\s+/)
    return curve[0] + values.map((v, i) => (i < values.length - 2 ? p(+v, main ? 6 : 3) : v)).join(' ') + ' '
  })
  return (
    <g fill="none" stroke={color} strokeLinecap="round">
      <path
        className="wire sketch-wash"
        pathLength="1"
        d={d}
        style={{ strokeWidth: ink ? 1.2 : main ? 7 + emphasis * 1.8 : 5 }}
        opacity={ink ? 0.56 : 0.23}
      />
      <path
        className="wire sketch-stroke"
        pathLength="1"
        d={loose}
        style={{ strokeWidth: ink ? (main ? 1.95 + emphasis : 1.25) : main ? 2.55 + emphasis * 1.15 : 1.65 }}
      />
    </g>
  )
})

import React from 'react'
import { systemFor } from './visualSystem.js'

// Tiny, independently drawn emblems, with no external font or SVG symbol IDs.
// Each can appear several times in one window (gallery, picker, toolbar).
const marks = {
  studio: (
    <>
      <path d="M3 18 16 12 29 18 16 26Z" fill="#2453cc" />
      <path d="M3 13 16 7 29 13 16 21Z" fill="#55a6fc" />
      <path d="M3 9 16 3 29 9 16 16Z" fill="#fff" stroke="#3475ef" strokeWidth="1.5" />
      <path d="M20 23Q23 23 24 19Q24 23 28 23Q24 24 24 28Q23 24 20 23" fill="#10b598" />
    </>
  ),
  sketch: (
    <>
      <path d="M5 20Q12 19 13 23C13 26 5 22 3 28Q7 25 19 28" fill="none" stroke="#226451" strokeWidth="1.6" />
      <g transform="rotate(39 17 14)" stroke="#243a3e" strokeWidth="1.6">
        <path d="M13 5Q17 2 21 5L21 21 17 27 13 21Z" fill="#ffcf79" />
        <path d="M13 8Q16.5 7 21 8M16 9 16 20M13 21Q17 20 21 21M16 25H18" fill="none" />
        <path d="M13 7 13 4Q17 1 21 4V7Z" fill="#ec8660" />
      </g>
    </>
  ),
  night: (
    <>
      <path d="M19 3A12.5 12.5 0 1 0 28 21A11.4 11.4 0 0 1 19 3" fill="#c2dbff" />
      <path
        d="M22 11Q26 11 26 6Q27 11 31 11Q26 11 26 16Q26 11 22 11M15 19Q17.5 19 18 16Q18 19 21 19Q18 19 18 22Q18 19 15 19"
        fill="#55ebda"
      />
      <circle cx="21" cy="5" r="1.2" fill="#ffdc92" />
      <circle cx="5" cy="6" r=".8" fill="#fff" />
    </>
  ),
  ink: (
    <>
      <circle cx="22" cy="10" r="5.6" fill="#cc512c" />
      <path d="M1 23 7 15 10 17 15 8 21 16 26 14 31 23Z" fill="#9cbaaa" />
      <path
        d="M1 24 4 18 7 19 13 10 15 8 14 13 17 18 12 16 9 21 8 20 6 23ZM9 25 14 22 19 16 22 19 25 17 31 24Z"
        fill="#1a594b"
      />
      <path d="M3 26 17 27 12 28M21 26H29" stroke="#204135" strokeWidth="1.1" fill="none" />
    </>
  ),
  flare: (
    <>
      <circle cx="16" cy="16" r="12" stroke="#ff9151" strokeWidth="1.3" fill="none" />
      <path d="M6 9A12 12 0 1 1 12 27A12.2 12.2 0 1 0 6 9" fill="#ffbd6f" />
      <path d="M1 18Q8 18 8 11Q8 18 15 18Q8 18 8 25Q8 18 1 18" fill="#fff4c9" />
      <path stroke="#ff7846" strokeWidth="1.3" d="M14 7 27 1M25 28 29 26" />
    </>
  ),
  blue: (
    <g stroke="#b5efff" strokeWidth="1.35" fill="none">
      <path d="M4 9 16 3 28 9 16 15ZM4 9V22L16 29 28 22V9M16 15V29" />
      <path d="M4 22 16 16 28 22M16 3V16" strokeDasharray="2 3" />
      <path d="M10 12V19L16 22 22 19V12L16 9Z" stroke="#ffda7b" fill="#ffc957" fillOpacity=".12" />
    </g>
  ),
  iris: (
    <>
      {['#9b7afa', '#a58cfa', '#fa99c7', '#ee75ac', '#a751ac', '#755bc2'].map((fill, i) => (
        <ellipse
          key={i}
          cx="16"
          cy="9"
          rx="5.7"
          ry="7.5"
          transform={'rotate(' + 60 * i + ' 16 16)'}
          fill={fill}
          fillOpacity=".86"
        />
      ))}
      <circle cx="16" cy="16" r="4.4" fill="#ffec9b" />
      <circle cx="15" cy="15" r="2" fill="#fff9e8" />
    </>
  ),
  press: (
    <>
      <path fill="#1a1916" d="M3 4H29V9H3ZM3 11H11V28H3Z" />
      <circle cx="21" cy="20" r="8.4" fill="#e03b23" />
      <path stroke="#fff8ed" strokeWidth="2" d="M12 29 31 10" />
    </>
  ),
}
function CustomMark({ colors, layout }) {
  const { primary, secondary, accent, extra } = colors
  return (
    <g transform={layout === 'folio' ? 'rotate(-22 16 16)' : undefined}>
      <path fill={primary} d="M4 4H16V16H4Z" />
      <path fill={accent} d="M18 4H21A7 7 0 0 1 28 11V16H18Z" />
      <circle fill={extra} cx="10" cy="23" r="6" />
      <path fill={secondary} d="M18 28 28 18V28Z" />
    </g>
  )
}
export function ThemeMark({ theme, size = 32 }) {
  const pack = systemFor(theme)
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {Object.hasOwn(marks, theme) ? marks[theme] : pack ? <CustomMark {...pack} /> : marks.studio}
    </svg>
  )
}

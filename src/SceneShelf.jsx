import { useArtMist } from './useArtMist.js'
import { plates } from './inkArt.js'
import { nativeTheme } from './visualIdentity.js'
import { ThemeMark } from './ThemeMark.jsx'
import { styleTokens } from './visualSystem.js'
import { LabButton, VisualLab } from './VisualLab.jsx'
import React from 'react'
import { Check, CirclePlay } from 'lucide-react'
import { sceneModes } from './playbook.js'
import { styles } from './visuals.js'
import { artworks } from './art.js'
import { printFor } from './themeArt.js'
import './sceneShelf.css'

const view = artworks.find((a) => a.id === 'river').src
export const hints = {
  auto: '实时转写，自动整理成画布',
  interview: '优先配对问题和回答，保留发言人和时间',
  debate: '将正反双方的发言并排展示，核实后再上屏',
  brainstorm: '把发言和观众投稿整理为便签，分组后发起投票',
  talk: '从发言中提取步骤、时间线和数据对比',
}

function Graphic({ id, theme }) {
  if (nativeTheme(theme) === 'ink')
    return (
      <img
        className="ss-print"
        draggable={false}
        alt=""
        src={plates[id === 'interview' ? 'interview-mode' : id]}
      />
    )
  const ink = 'var(--ss-ink)',
    page = 'var(--ss-paper)',
    blue = 'var(--ss-blue)',
    green = 'var(--ss-green)',
    gold = 'var(--ss-gold)',
    red = 'var(--ss-red)'
  const item = (x, y, w, h, fill, angle = 0, r = 4) => (
    <rect
      x={x}
      y={y}
      width={w}
      height={h}
      rx={r}
      fill={fill}
      transform={'rotate(' + angle + ' ' + (x + w / 2) + ' ' + (y + h / 2) + ')'}
    />
  )
  return (
    <svg
      viewBox="0 0 144 80"
      aria-hidden="true"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={'ss-' + id}
    >
      {id === 'auto' && (
        <>
          <g strokeWidth="1.6">
            <path d="M32 21C46 21 40 40 54 40M92 40C107 40 98 19 114 19" stroke={blue} />
            <path d="M32 60C45 60 40 40 54 40M92 40C107 40 98 60 114 60" stroke={green} />
          </g>
          {item(10, 15, 25, 11, blue)}
          {item(15, 55, 20, 10, green)}
          {item(110, 14, 23, 10, green)}
          {item(110, 54, 25, 11, blue)}
          {item(47, 22, 51, 36, page, 0, 7)}
          <image
            x="50"
            y="25"
            width="45"
            height="30"
            href={printFor(view, theme)}
            preserveAspectRatio="xMidYMid slice"
            style={{ clipPath: 'inset(0 round 4px)' }}
          />
        </>
      )}
      {id === 'interview' && (
        <>
          <g transform="rotate(-7 55 33)">
            <path
              fill={green}
              d="M29 14H77Q84 14 84 21V42Q84 49 77 49H45L33 59V49H29Q22 49 22 42V21Q22 14 29 14Z"
            />
            <g stroke={page} strokeWidth="3">
              <path d="M33 26H65M33 33H53" />
            </g>
          </g>
          <g transform="rotate(5 93 45)">
            <path
              fill={blue}
              d="M71 27H113Q121 27 121 35V55Q121 63 113 63H110V72L98 63H71Q63 63 63 55V35Q63 27 71 27Z"
            />
            {[4, 10, 18, 9, 14, 22, 12, 6, 3].map((h, i) => (
              <path
                key={i}
                strokeWidth="2.7"
                stroke={page}
                d={'M' + (74 + i * 4.5) + ' ' + (45 - h / 2) + 'v' + h}
              />
            ))}
          </g>
        </>
      )}
      {id === 'debate' && (
        <>
          {[-1, 1].map((s) => (
            <g key={s} transform={'translate(' + (72 + s * 25) + ' 40) rotate(' + s * 7 + ')'}>
              {item(-21, -25, 42, 50, page, 0, 5)}
              <path fill={s < 0 ? blue : red} d="M-16 -14Q-16 -20 -10 -20H15V-5H-16Z" />
              <g stroke={ink} opacity=".6" strokeWidth="2.5">
                <path d="M-14 4H12 M-14 10H5 M-14 16H-2" />
              </g>
            </g>
          ))}
          <circle cx="72" cy="42" r="11.5" fill={ink} />
          <path stroke={page} strokeWidth="1.8" d="M66 39h12l-3 -3M78 45H66l3 3" />
        </>
      )}
      {id === 'brainstorm' && (
        <>
          {[
            [27, 18, -13, gold],
            [81, 15, 10, green],
            [56, 28, 5, blue],
          ].map(([x, y, a, c], i) => (
            <g key={i} transform={'translate(' + x + ' ' + y + ') rotate(' + a + ' 18 18)'}>
              {item(0, 0, 37, 36, c, 0, 3)}
              <path fill={page} fillOpacity=".75" d="M37 27L28 36V27Z" />
              <path
                d="M8 13H28M8 19H22"
                stroke={i === 2 ? page : ink}
                strokeWidth="2.6"
                opacity={i === 2 ? 1 : 0.5}
              />
              <path stroke={ink} opacity=".36" strokeWidth="6" d="M13 0H24" />
            </g>
          ))}
        </>
      )}
      {id === 'talk' && (
        <>
          <path stroke={ink} strokeWidth="3.2" d="M65 54L56 71M79 54L88 71" />
          {item(29, 12, 86, 46, page, 0, 5)}
          {item(26, 9, 92, 6, ink, 0, 3)}
          <path d="M39 27H65M39 34H59" stroke={blue} strokeWidth="4" />
          <path d="M39 44H54" stroke={ink} strokeWidth="2" opacity=".5" />
          {item(73, 38, 8, 12, green, 0, 2)}
          {item(85, 29, 8, 21, gold, 0, 2)}
          {item(97, 21, 8, 29, blue, 0, 2)}
        </>
      )}
    </svg>
  )
}

export function SceneShelf({ mode, change, theme, setTheme, trial, disabled, motion }) {
  const row = React.useRef(null)
  useArtMist(row, theme, motion, { selection: mode })
  const [lab, show] = React.useState(() => new URLSearchParams(location.search).get('open') === 'styles')
  return (
    <section
      {...styleTokens(theme)}
      className={'scene-shelf ss-theme-' + nativeTheme(theme)}
      aria-label="演示场景"
    >
      <header>
        <strong>演示场景</strong>
        {trial && (
          <button type="button" disabled={disabled} onClick={trial} title="用本机虚构示例打开讲者工作台">
            <CirclePlay size={14} />
            用示例试演
          </button>
        )}
        <div role="group" aria-label="画布风格">
          {styles.slice(0, 3).map((s) => (
            <button
              type="button"
              key={s.id}
              aria-pressed={theme === s.id}
              disabled={disabled}
              onClick={() => setTheme(s.id)}
            >
              <i className={'vs-chip vs-' + s.id}>
                <ThemeMark theme={s.id} size={17} />
              </i>
              {s.name}
            </button>
          ))}
          <LabButton theme={theme} open={() => show(true)} disabled={disabled} />
        </div>
        {lab && <VisualLab motion={motion} theme={theme} apply={setTheme} close={() => show(false)} />}
      </header>
      <div className="ss-list" ref={row}>
        {Object.entries(sceneModes).map(([id, name]) => (
          <button
            type="button"
            key={id}
            aria-pressed={mode === id}
            disabled={disabled}
            title={hints[id]}
            onClick={() => change(id)}
          >
            <span>
              <Graphic id={id} theme={theme} />
              {mode === id && (
                <i>
                  <Check size={11} strokeWidth={3} />
                </i>
              )}
            </span>
            <strong>{name}</strong>
          </button>
        ))}
      </div>
    </section>
  )
}

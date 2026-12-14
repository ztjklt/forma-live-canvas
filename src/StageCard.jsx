import { InkStage, InkSeal } from './InkStage.jsx'
import { inkSetting, mapSetting } from './stageMotion.js'
import { Reaction, Artwork } from './Media.jsx'
import { nativeTheme } from './visualIdentity.js'
import { styleTokens } from './visualSystem.js'
import React from 'react'
import { Quote, MessagesSquare } from 'lucide-react'
import { kindName } from './composition'
import { relationNames } from './relations'
import { RelationScene } from './Relations.jsx'
import { BrainstormScene } from './Brainstorm.jsx'
import { PollResult } from './Polls.jsx'
import { InterviewCard, Phrasing } from './Interview.jsx'
import { Board, Spotlight } from './Board'
import { createMap, getCamera, parentOf } from './model'
import { liveMap } from './live'
import { transcript } from './Player'
import './stageCard.css'
import { Atlas, Chart } from './Atlas.jsx'

function Caption({ scene }) {
  return (
    <div className="sf-credit">
      <span>{scene.speaker || (scene.source === '原文' ? kindName[scene.kind] : scene.source)}</span>
      {scene.at && <time>{scene.at}</time>}
    </div>
  )
}
function Heading({ scene }) {
  return (
    <div className="sf-heading">
      <h2 style={{ '--heading-size': 47 / Math.max(1, Array.from(scene.label).length) + 'cqw' }}>
        <Phrasing text={scene.label} />
      </h2>
      <Caption scene={scene} />
    </div>
  )
}
function Bars({ scene }) {
  return (
    <div className="sf-compare" data-count={scene.bars.length}>
      <Heading scene={scene} />
      <Chart scene={scene} />
    </div>
  )
}

export function StageCard({ scene, onChapter, surface = false, motion, paused }) {
  const { kind, text, theme } = scene
  const ink = surface && nativeTheme(theme) === 'ink'
  const weight = text ? Array.from(text).length : 0
  const dense = weight > 43 ? ' dense' : weight > 26 ? ' medium' : weight <= 12 ? ' short' : ''
  return (
    <div
      {...styleTokens(theme)}
      className={'sf-stage sf-' + nativeTheme(theme) + ' sf-' + kind + dense}
      data-ink-live={ink && motion !== false ? '' : undefined}
      aria-label={'演示画面 · ' + kindName[kind]}
    >
      {ink && (
        <InkStage
          setting={inkSetting(kind)}
          motion={motion}
          paused={paused}
          cue={scene.revision ?? scene.label ?? scene.text}
        />
      )}
      <div className="sf-inner" key={ink ? scene.revision : undefined}>
        {kind === 'atlas' ? (
          <Atlas scene={scene} onChapter={onChapter} />
        ) : kind === 'brainstorm' ? (
          <BrainstormScene scene={scene} />
        ) : kind === 'poll' ? (
          <PollResult scene={scene} />
        ) : Object.hasOwn(relationNames, kind) ? (
          <RelationScene scene={scene} />
        ) : kind === 'focus' ? (
          <div className="sf-highlight">
            <div className="sf-focus-meta">
              <strong>{scene.pinned ? '本场重点' : '讨论焦点'}</strong>
              <span>
                {scene.pinned ? (
                  '讲者指定'
                ) : (
                  <>
                    {scene.scope && scene.scope + ' · '}
                    {scene.count} 段发言提及
                  </>
                )}
              </span>
            </div>
            <h2 style={{ '--letters': Array.from(scene.label).length }}>{scene.label}</h2>
            <div
              className="sf-focus-points"
              style={{ '--letters': Math.max(1, ...scene.points.map((p) => Array.from(p).length)) }}
            >
              {scene.points.slice(0, 2).map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
            {scene.bins ? (
              <div className="sf-activity">
                <div>提及分布</div>
                <div aria-label={scene.bins.join('、')}>
                  {scene.bins.map((n, i) => (
                    <i
                      key={i}
                      style={{
                        '--h': (100 * n) / Math.max(...scene.bins) + '%',
                        '--tone': (80 * i) / (scene.bins.length - 1) + '%',
                      }}
                      data-hit={n > 0}
                    />
                  ))}
                </div>
                <div>
                  <span>早</span>
                  <span>按发言顺序</span>
                  <span>晚</span>
                </div>
              </div>
            ) : (
              <svg className="sf-wave" viewBox="0 0 180 150" aria-hidden="true">
                {[3, 8, 15, 9, 24, 40, 22, 11, 29, 46, 68, 54, 31, 16, 9, 20, 36, 27, 13, 6, 11, 5, 2].map(
                  (height, i) => (
                    <path
                      key={i}
                      d={`M${2 + i * 8} ${75 - height}v${height * 2}`}
                      stroke={`color-mix(in srgb, var(--accent1), var(--accent2) ${i * 4.5}%)`}
                    />
                  ),
                )}
              </svg>
            )}
          </div>
        ) : kind === 'bars' ? (
          <Bars scene={scene} />
        ) : kind === 'points' ? (
          <div
            className="sf-list"
            data-length={Math.max(...scene.points.map((t) => Array.from(t).length)) > 16 ? 'long' : 'short'}
          >
            <Heading scene={scene} />
            <div>
              {scene.points.map((t, i) => (
                <p key={i}>
                  {scene.points.length > 1 && <b>0{i + 1}</b>}
                  <span>
                    <Phrasing text={t} />
                  </span>
                </p>
              ))}
            </div>
          </div>
        ) : kind === 'illustration' ? (
          <div className="sf-picture">
            <div>
              <Quote size={38} />
              <p>
                <Phrasing text={text} />
              </p>
              <Caption scene={scene} />
            </div>
            <Artwork alt="" src={scene.img} visuals={{ theme }} />
          </div>
        ) : kind === 'pair' ? (
          <div className="sf-duo">
            <div>
              <b>{scene.host || '提问'}</b>
              <p>
                <Phrasing text={scene.question} />
              </p>
            </div>
            <blockquote>
              <Quote fill="currentColor" />
              <p>
                <Phrasing text={text} />
              </p>
              <Caption scene={scene} />
            </blockquote>
          </div>
        ) : (
          <div className="sf-single">
            {ink && <InkSeal />}
            {kind === 'quote' && scene.mood ? (
              <Reaction mood={scene.mood} text={text} theme={theme} />
            ) : kind === 'idea' ? (
              <MessagesSquare />
            ) : (
              kind !== 'question' && <Quote fill="currentColor" />
            )}
            <p>
              <Phrasing text={text} />
            </p>
            <Caption scene={scene} />
          </div>
        )}
      </div>
    </div>
  )
}

export function PublicCard({ quote, theme, motion, paused }) {
  if (quote.scene) return <StageCard scene={quote.scene} surface motion={motion} paused={paused} />
  return <InterviewCard card={quote} theme={theme} motion={motion} paused={paused} />
}

// The map and close-up use a fixed 16:9 viewport in the presenter preview.
// This stays independent of the size of the controls and the projector.
export function MapProof({ frame, surface = false }) {
  const { live, doc, positions, focus, visuals, manual } = frame
  const nodes = live ? liveMap(live, positions) : createMap(doc.positions, doc.extras)
  const space = { w: 1280, h: 720, x: 640, y: 360 }
  const group = parentOf(nodes, focus)
  const active = nodes.find((n) => n.id === focus)
  const items =
    live && !live.overview && nodes.filter((n) => n.kind === 'branch').length > 1
      ? [...nodes, { x: -633, y: -236, w: 0, h: 0 }, { x: 633, y: 236, w: 0, h: 0 }]
      : nodes
  const story = !live && !frame.preview && !frame.ended && frame.follow && !manual
  const intro = (story && frame.index === 0) || (live && nodes.length === 1)
  const detail = focus !== group && !manual && active
  const camera = getCamera(items, focus, space, { story, intro })
  if (manual) {
    camera.s = manual.k * getCamera(items, 'root', space).s
    camera.x = 640 - manual.x * camera.s
    camera.y = 360 - manual.y * camera.s
  }
  const shown = story
    ? new Set(transcript.slice(0, frame.index + 1).map((t) => t.node))
    : new Set(nodes.map((n) => n.id))
  return (
    <div {...styleTokens(visuals.theme)} className={'sf-map is-' + nativeTheme(visuals.theme)} inert>
      <div className="viewport">
        {surface && nativeTheme(visuals.theme) === 'ink' && (
          <InkStage
            setting={mapSetting({ detail, intro, stage: true, focus, manual })}
            motion={visuals.motion}
            cue={focus}
          />
        )}
        {detail ? (
          <Spotlight
            node={active}
            branch={nodes.find((n) => n.id === group)}
            space={space}
            visuals={visuals}
          />
        ) : (
          <Board
            surface={surface ? 'stage' : undefined}
            playing={frame.playing}
            current={transcript[frame.index]?.node}
            nodes={nodes}
            focus={focus}
            camera={camera}
            visuals={visuals}
            instant
            shown={shown}
            manual={manual}
          />
        )}
      </div>
    </div>
  )
}

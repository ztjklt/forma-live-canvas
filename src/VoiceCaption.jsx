import React, { memo, useLayoutEffect, useRef, useState } from 'react'
import { voiceLines, voicePosition, voiceOverlap, previousLine } from './fieldVoice.js'
import './voiceCaption.css'

// Read stationary UI only on placement, never on a microphone sample.
function place(root, camera) {
  const bounds = root.getBoundingClientRect()
  const extras = []
  const stage = root.closest('main') || root.parentElement
  for (const el of stage.querySelectorAll(
    '.map-join,.field-guide,.field-mention,.field-direction,.field-bridge,.field-reading,.transcript-window,.stage-controls,.stage-flyout',
  )) {
    const r = el.getBoundingClientRect()
    if (r.width && r.height)
      extras.push({
        x: r.left - bounds.left + r.width / 2,
        y: r.top - bounds.top + r.height / 2,
        w: r.width,
        h: r.height,
      })
  }
  // A resize can arrive before the canvas camera catches up. Keep the
  // caption wholly inside both surfaces during that frame.
  const width = Math.min(bounds.width, camera.width)
  const height = Math.min(bounds.height, camera.height)
  return voicePosition({ ...camera, width, height }, extras)
}

export const VoiceCaption = memo(function VoiceCaption({ channel, cameraRef, root }) {
  const [cue, setCue] = useState(null)
  const element = useRef(null)
  useLayoutEffect(() => {
    let camera, box, latest, fading, expiry, quiet, release
    function level(value) {
      element.current?.style.setProperty('--voice-rise', String(value * 0.038))
    }
    function clear() {
      latest = null
      box = null
      clearTimeout(fading)
      clearTimeout(expiry)
      clearTimeout(quiet)
      clearTimeout(release)
      setCue(null)
    }
    function position() {
      if (!camera || !latest) return
      box = place(root.current, camera)
      setCue(box ? { ...latest, box } : null)
    }
    // The transcript floats outside the camera. Observe only its geometry,
    // never the changing transcript text or the camera's transform.
    let main, placement
    const panel = new MutationObserver(() => {
      if (!latest || placement) return
      placement = requestAnimationFrame(() => {
        placement = null
        position()
      })
    })
    function trackWindow() {
      panel.disconnect()
      const floating = main?.querySelector('.transcript-window')
      if (floating) panel.observe(floating, { attributeFilter: ['style'] })
      position()
    }
    const windows = new MutationObserver(trackWindow)
    const resize = new ResizeObserver(() => position())
    cameraRef.current = (info) => {
      // The parent stage ref is attached after this child's layout effect.
      if (!camera) {
        main = root.current?.closest('main')
        if (main) windows.observe(main, { childList: true })
        if (root.current) resize.observe(root.current)
        trackWindow()
      }
      const resized = info.width !== camera?.width || info.height !== camera?.height
      const changed = info.world.activeId !== camera?.world.activeId
      camera = info
      if (!latest) return
      // Count from the correction, not the beginning of a long draft.
      if (changed && latest.final && Date.now() - latest.settledAt > 1350) return clear()
      if (resized || info.settled || !box || voiceOverlap(info, box)) position()
    }
    const unsubscribe = channel.subscribe((event) => {
      if (event.clear) return clear()
      if (event.level != null) {
        if (!latest || latest.final) return
        level(event.level)
        clearTimeout(quiet)
        quiet = setTimeout(() => level(0), 170)
        return
      }
      clearTimeout(fading)
      clearTimeout(expiry)
      const same = event.serial === latest?.serial
      if (!same || event.final) level(0)
      // A corrected final and the next hypothesis can arrive in one task.
      // Keep just the tail on a spare line. Never queue the new speech, or
      // carry anything through clear(), reconnect or a projection change.
      let previous = same ? latest.previous : null
      if (!same || event.final) {
        clearTimeout(release)
        previous = null
        if (!event.final && latest?.final && Date.now() - latest.settledAt < 950) {
          previous = latest.text
          release = setTimeout(
            () => {
              if (!latest?.previous) return
              latest = { ...latest, previous: null }
              if (box) setCue({ ...latest, box })
            },
            Math.max(0, latest.settledAt + 1450 - Date.now()),
          )
        }
      }
      // A local recognizer may send a handful of new words in one burst.
      // Cascade only that suffix. Replacements and finals settle together.
      const prior = same ? latest.text : ''
      const suffix = !event.final && event.text.startsWith(prior) ? prior.length : event.text.length
      latest = { ...event, suffix, previous, settledAt: event.final ? Date.now() : null }
      if (!box) position()
      else setCue({ ...latest, box })
      const ms = Math.max(0, event.expires - Date.now())
      fading = setTimeout(
        () => {
          if (box) setCue({ ...latest, box, fading: true })
        },
        Math.max(0, ms - 320),
      )
      expiry = setTimeout(clear, ms)
    })
    return () => {
      resize.disconnect()
      windows.disconnect()
      panel.disconnect()
      cancelAnimationFrame(placement)
      unsubscribe()
      cameraRef.current = null
      clearTimeout(fading)
      clearTimeout(expiry)
      clearTimeout(quiet)
      clearTimeout(release)
    }
  }, [channel, cameraRef, root])
  if (!cue) return null
  const { box, text, serial, final, fading, suffix } = cue
  const { visible, tail, accent } = voiceLines(text, box.columns, box.lines)
  const carry = cue.previous && visible.length < box.lines && previousLine(cue.previous, box.columns)
  return (
    <div
      ref={element}
      className="voice-caption"
      role="status"
      aria-live="off"
      aria-label={text}
      data-lines={box.lines}
      data-final={final}
      data-fading={fading || undefined}
      style={{
        left: box.x - box.w / 2,
        top: box.y - box.h / 2,
        width: box.w,
        height: box.h,
        fontSize: box.font,
      }}
    >
      <div key={serial} className="voice-phrase" aria-hidden="true">
        <span className="voice-signal">
          <i />
          <i />
          <i />
        </span>
        <span className="voice-lines">
          {carry && <span className="voice-previous">{carry}</span>}
          {visible.map((line) => (
            <span key={line[0]?.offset} className="voice-line">
              {line.flatMap((part) =>
                Array.from(part.word).map((glyph, i) => (
                  <span
                    key={part.offset + i + '-' + glyph}
                    style={
                      part.offset > suffix
                        ? { animationDelay: Math.min(135, (part.offset - suffix) * 32) + 'ms' }
                        : undefined
                    }
                    data-accent={part === accent || undefined}
                    data-recent={(part === tail && !final) || undefined}
                  >
                    {glyph}
                  </span>
                )),
              )}
            </span>
          ))}
        </span>
      </div>
    </div>
  )
})

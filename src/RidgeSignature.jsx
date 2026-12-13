import React, { memo, useEffect, useRef } from 'react'
import { createLandscape, ridgePosition, ridgeMargin } from './ridges.js'
import { createShore } from './shore.js'
import { createHandwriting, signatureTiming } from './handwriting.js'

export const RidgeSignature = memo(function RidgeSignature({ motion, mode, scene }) {
  const canvasRef = useRef(null)
  const markRef = useRef(null)
  const emblemRef = useRef(null)
  const nameRef = useRef(null)
  const replay = useRef(null)
  const shoreRef = useRef(null)
  const pulse = useRef(null)
  const previous = useRef({ mode, scene })

  useEffect(() => {
    const canvas = canvasRef.current
    const mark = markRef.current
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      mark.disabled = true
      return
    }
    const handwriting = createHandwriting(emblemRef.current, nameRef.current)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const touch = { x: 0, y: 0, strength: 0 }
    const water = shoreRef.current
    const home = canvas.closest('.loom-home')
    const breeze = { x: 0, y: 0, strength: 0 }
    const wind = { x: 0, y: 0, strength: 0 }
    let waterRect, shore
    let target = { x: 0, y: 0, strength: 0 }
    let time = 0,
      last = 0,
      frame = 0,
      visible = true,
      draw
    const pulses = []
    const active = () => motion && !reduce.matches
    let initiated = active() ? 0 : -Infinity
    let again = false
    const elapsed = () => (time - initiated) * (again ? signatureTiming.replaySpeed : 1)
    replay.current = () => {
      if (!active()) return
      pulse.current(0, 1.42)
      if (elapsed() >= signatureTiming.end) {
        again = true
        initiated = time
      }
    }
    function tick(now) {
      frame = requestAnimationFrame(tick)
      const fast =
        elapsed() < signatureTiming.end ||
        pulses.length ||
        (wind.strength && Math.hypot(wind.x - breeze.x, wind.y - breeze.y) > 1) ||
        Math.abs(target.strength - touch.strength) > 0.01 ||
        (touch.strength > 0.01 && Math.hypot(target.x - touch.x, target.y - touch.y) > 0.005)
      // Limit ambient motion to 30 fps and draw at up to 60 fps for gestures.
      if (now - last < (fast ? 15 : 32)) return
      const dt = last ? Math.min(0.06, (now - last) / 1000) : 0
      const beforeStamp = elapsed() < signatureTiming.stamp
      time += dt
      if (beforeStamp && elapsed() >= signatureTiming.stamp) pulse.current(0, again ? 0.54 : 0.86)
      last = now
      const speed = 1 - Math.exp(-dt * 9)
      for (const key of ['x', 'y', 'strength']) touch[key] += (target[key] - touch[key]) * speed
      while (pulses.length && time - pulses[0].start > 2) pulses.shift()
      for (const key of ['x', 'y', 'strength']) breeze[key] += (wind[key] - breeze[key]) * speed
      draw(time, touch, pulses)
      shore(time, breeze, pulses)
      handwriting.draw(elapsed(), again)
    }
    function refresh() {
      cancelAnimationFrame(frame)
      last = 0
      mark.disabled = !active()
      if (!active()) {
        wind.strength = breeze.strength = 0
        initiated = -Infinity
        pulses.length = 0
        target.strength = touch.strength = 0
      }
      if (!draw || !visible || document.hidden) {
        leave()
        calm()
        return
      }
      shore(time, breeze, [])
      draw(time, { x: 0, y: 0, strength: 0 }, [])
      handwriting.draw(elapsed(), again)
      if (active()) frame = requestAnimationFrame(tick)
    }
    // Expanding the options or reducing the window height can push the
    // header against the scroll port. Preserve both the skyline and the
    // knot's alignment without moving the input card.
    const area = canvas.closest('.loom-scroll')
    const content = canvas.closest('.loom-center')
    function fit() {
      const box = canvas.getBoundingClientRect()
      const headroom = box.top + box.height * 0.49 - area.getBoundingClientRect().top + area.scrollTop
      canvas.style.maxHeight = Math.max(78, Math.floor(2 * headroom)) + 'px'
    }
    function resize() {
      const { width, height, top } = canvas.getBoundingClientRect()
      if (!width || !height) return
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.ceil(width * ratio)
      canvas.height = Math.ceil(height * ratio)
      waterRect = water.getBoundingClientRect()
      const { left, bottom } = content.querySelector('.loom-content').getBoundingClientRect()
      shore = createShore(water, left - waterRect.left, waterRect.bottom - bottom - area.scrollTop, ratio)
      handwriting.fit(ridgeMargin(width), top + height * 0.49 - mark.getBoundingClientRect().top)
      draw = createLandscape(ctx, width, height, ratio)
      refresh()
    }
    pulse.current = (x = 0, power = 1) => {
      if (!active()) return
      pulses.push({ start: time, x, power })
      if (pulses.length > 3) pulses.shift()
    }
    function move(event) {
      if (!active()) return
      const { width, height, left, top } = canvas.getBoundingClientRect()
      const y = (event.clientY - top) / height - 0.5
      const x = ridgePosition(event.clientX - left, width)
      target = { x, y, strength: Math.min(1, Math.abs(x) * 7) * Math.max(0, 1 - 4 * y * y) }
      if (touch.strength < 0.01) Object.assign(touch, { x, y })
    }
    function leave() {
      target.strength = 0
    }
    function drift(event) {
      if (!active() || !waterRect) return
      const y = event.clientY - waterRect.top
      if (y < 0) return calm()
      wind.x = event.clientX - waterRect.left
      wind.y = y
      wind.strength = 1
      if (breeze.strength < 0.01) Object.assign(breeze, wind)
    }
    function calm() {
      wind.strength = 0
    }
    function press(event) {
      move(event)
      pulse.current(target.x, 0.9)
    }
    function release(e) {
      if (e.pointerType !== 'mouse') leave()
    }
    const observer = new ResizeObserver(resize)
    const layout = new ResizeObserver(fit)
    fit()
    observer.observe(area)
    layout.observe(area)
    layout.observe(content)
    if (active()) pulse.current(0, 0.56)
    const viewport = new IntersectionObserver(([item]) => {
      visible = item.isIntersecting
      refresh()
    })
    observer.observe(water)
    observer.observe(content)
    observer.observe(canvas)
    observer.observe(mark)
    observer.observe(nameRef.current)
    viewport.observe(canvas)
    home.addEventListener('pointermove', drift)
    home.addEventListener('pointerleave', calm)
    home.addEventListener('pointercancel', calm)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerdown', press)
    canvas.addEventListener('pointerup', release)
    canvas.addEventListener('pointerleave', leave)
    canvas.addEventListener('pointercancel', leave)
    reduce.addEventListener('change', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      layout.disconnect()
      viewport.disconnect()
      home.removeEventListener('pointermove', drift)
      home.removeEventListener('pointerleave', calm)
      home.removeEventListener('pointercancel', calm)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerdown', press)
      canvas.removeEventListener('pointerup', release)
      canvas.removeEventListener('pointerleave', leave)
      canvas.removeEventListener('pointercancel', leave)
      reduce.removeEventListener('change', refresh)
      document.removeEventListener('visibilitychange', refresh)
      pulse.current = replay.current = null
    }
  }, [motion])
  useEffect(() => {
    if (previous.current.mode !== mode || previous.current.scene !== scene) pulse.current?.(0, 0.63)
    previous.current = { mode, scene }
  }, [mode, scene])
  return (
    <>
      <canvas ref={shoreRef} className="loom-water" aria-hidden="true" />
      <div className="loom-signature">
        <canvas className="loom-silk" ref={canvasRef} aria-hidden="true" />
        <button
          type="button"
          ref={markRef}
          className="loom-knot"
          aria-label="重播织结与题字，让声纹向两侧荡开"
          onClick={() => replay.current?.()}
        >
          <canvas ref={emblemRef} className="loom-emblem" aria-hidden="true" />
        </button>
        <h1>
          <span>织语 VoxWeave</span>
          <canvas ref={nameRef} className="loom-lettering" aria-hidden="true" />
        </h1>
      </div>
    </>
  )
})

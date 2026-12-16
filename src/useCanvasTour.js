import { useEffectEvent, useLayoutEffect, useMemo, useState } from 'react'
import { readingTime } from './guidePacing.js'

// Travel in the order of the public outline. A short topic is a single shot.
// Longer lists and small screens get individual stops at reading size.
export function tourStops(graph, narrow = false) {
  if (!graph?.branches?.length) return []
  const stops = []
  function add(node, items = []) {
    const text = (node.label || node.text || '') + (node.detail || '')
    const card = items.length
      ? { points: [text, ...items.map((item) => item.text)] }
      : { text, kind: node.image ? 'illustration' : 'quote' }
    const time = node.mark || node.formula ? 4600 : readingTime(card)
    stops.push({ id: node.id, duration: 950 + time })
  }
  if (graph.cover) add({ id: 'root', label: graph.title, image: true })
  // Keep short comparisons (e.g. three totals) in one reading interval.
  const separate = (items) =>
    graph.branches.length === 1 ||
    items.length > (narrow ? 1 : 3) ||
    items.some((item) => item.mark || item.formula || item.detail || item.text?.length > 24)
  for (const branch of graph.branches) {
    const groups = branch.groups.filter((group) => group.label || group.items.length)
    const only = groups.length === 1 && !groups[0].label && groups[0]
    add(branch, only && !separate(only.items) ? only.items : [])
    for (const group of groups) {
      const details = (!only && (!group.label || narrow)) || separate(group.items)
      if (group.label) add(group, details ? [] : group.items)
      if (details) for (const item of group.items) add(item)
    }
  }
  return stops
}

export function useCanvasTour({ apiRef, graph, view, sessionId, enabled, paused }) {
  // Keep the clock in the presenter, above both sets of controls. A fullscreen
  // resize can change framing, but doesn't change the route or restart a stop.
  const [cursor, setCursor] = useState(null)
  const available = enabled && !!graph?.branches?.length
  const current = available && !!cursor && cursor.sessionId === sessionId && cursor.view === view
  const narrow = current ? cursor.narrow : window.innerWidth < 980
  const stops = useMemo(() => (available ? tourStops(graph, narrow) : []), [available, graph, narrow])
  const index = view?.focusId ? stops.findIndex((stop) => stop.id === view.focusId) : -1
  const active = current && index >= 0
  const playing = active && cursor.playing && !paused

  function pause() {
    if (!active || !cursor.playing) return
    setCursor({ ...cursor, playing: false, remaining: Math.max(400, cursor.until - performance.now()) })
  }
  function visit(i, run) {
    const camera = apiRef.current
    if (!camera || paused) return
    const stop = stops[i]
    if (!stop) {
      camera.tourTo(null)
      setCursor(null)
      return
    }
    const next = camera.tourTo(stop.id)
    if (!next) return setCursor(null)
    setCursor({
      sessionId,
      view: next,
      playing: run,
      narrow,
      remaining: stop.duration,
      until: performance.now() + stop.duration,
    })
  }
  function toggle() {
    if (!available || paused) return
    if (playing) return pause()
    if (!active) return visit(Math.max(0, index), true)
    if (apiRef.current?.current.selecting) apiRef.current.select()
    setCursor({ ...cursor, playing: true, until: performance.now() + cursor.remaining })
  }
  function step(delta) {
    if (!available || paused) return
    visit(index < 0 && delta < 0 ? stops.length - 1 : index + delta, playing)
  }
  const advance = useEffectEvent(() => {
    const camera = apiRef.current?.current
    if (!playing || !camera || camera.mode !== view || camera.selecting) return pause()
    step(1)
  })
  const interrupt = useEffectEvent(pause)
  useLayoutEffect(() => {
    // A new public revision can remove a stop. Never restore an old
    // selection (or a running timer) just because its ID is reused later.
    if (cursor && !active) {
      if (!enabled && sessionId === cursor.sessionId && view === cursor.view) apiRef.current?.follow()
      setCursor(null)
      return
    }
    if (!playing) {
      if (paused) interrupt()
      return
    }
    const el = apiRef.current.element
    el.addEventListener('pointerdown', interrupt, true)
    const unwatch = apiRef.current.watchSelection((selecting) => {
      if (selecting) interrupt()
    })
    const timer = setTimeout(advance, Math.max(0, cursor.until - performance.now()))
    return () => {
      clearTimeout(timer)
      unwatch()
      el.removeEventListener('pointerdown', interrupt, true)
    }
  }, [cursor, active, paused, playing, apiRef, sessionId, view, enabled])

  if (!available) return null
  return {
    playing,
    toggle,
    step,
    pause,
    paused,
    index: active ? index : -1,
    count: stops.length,
    until: playing ? cursor.until : null,
    duration: active ? stops[index].duration : 0,
  }
}

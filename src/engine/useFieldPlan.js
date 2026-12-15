import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { planField } from './plan.js'

function equalViewport(a, b) {
  return (
    a?.sessionId === b.sessionId &&
    a?.graphRevision === b.graphRevision &&
    a?.focusId === b.focusId &&
    a?.width === b.width &&
    a?.height === b.height &&
    !!a?.mode === !!b.mode &&
    a?.visibleIds?.length === b.visibleIds?.length &&
    b.visibleIds.every((id, i) => a.visibleIds[i] === id)
  )
}

export function useFieldPlan(graph, interaction = {}) {
  const { manual, held, blackout, paused, preview, sessionId, setFieldArt } = interaction
  const previous = useRef(null)
  const [settled, setSettled] = useState(null)
  const [clock, tick] = useState(0)
  const onSettled = useCallback(
    (info) => {
      if (!info?.visibleIds) return
      const next = { ...info, sessionId, settledAt: performance.now() }
      setSettled((old) => (equalViewport(old, next) ? old : next))
    },
    [sessionId],
  )
  const viewport = settled?.sessionId === sessionId ? settled : null
  const plan = useMemo(
    () =>
      planField(
        graph,
        previous.current,
        viewport,
        { manual, held, blackout, paused, preview, sessionId },
        performance.now(),
      ),
    [graph, manual, held, blackout, paused, preview, sessionId, viewport, clock],
  )
  useLayoutEffect(() => {
    previous.current = plan
  }, [plan])
  useEffect(() => {
    if (plan.nextAt == null) return
    const timer = setTimeout(
      () => tick((n) => n + 1),
      Math.max(1, Math.ceil(plan.nextAt - performance.now())),
    )
    return () => clearTimeout(timer)
  }, [plan.nextAt, clock])
  const artView = plan.effects.art
  const published = useRef()
  useLayoutEffect(() => {
    if (!setFieldArt) return
    // The parent feeds only this small private description back to Studio.
    // Avoid a loop if it rebuilt equivalent graph objects in the meantime.
    const key = JSON.stringify(artView)
    if (published.current === key) return
    published.current = key
    setFieldArt(artView)
  }, [artView, setFieldArt])
  return { graph: plan.graph, plan, artView, onSettled }
}

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { api, routeDefaults, serverAvailable } from './ai.js'
import { artLimits } from './artPlan.js'
import { retainUsage } from './assetMemory.js'
import { fieldArtStage } from './engine/fieldArt.js'
import { ART_SETTLE_MS, requestArtwork } from './engine/artRequest.js'

async function draw(payload, signal) {
  const { cover } = await api('cover', payload, signal)
  if (!/^data:image\/(?:webp|png|jpeg);base64,/.test(cover) || cover.length > 8 * 1024 * 1024)
    throw Error('图片格式或大小不合适')
  const image = new Image()
  image.src = cover
  await image.decode()
  if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 32000000)
    throw Error('图片尺寸不合适')
  return cover
}

// Only the active presenter owns this effect. Page rendering, the projector,
// history previews and exports can replay images but cannot launch a request.
export function useAutoArt({ stage: input, current, theme, update, paused, say, field }) {
  const stage = useMemo(() => fieldArtStage(input, field), [input, field])
  const [running, setRunning] = useState(null)
  const latest = useRef()
  latest.current = { stage, update, source: current.current, theme, paused, say, owner: 'presenter' }
  const id = stage?.id
  const enabled = serverAvailable && stage?.autoArt !== false && artLimits.includes(stage?.artLimit)
  const next = stage?.artPlan?.next
  const target = stage?.artPlan?.target
  const ready = enabled && !paused && !running && (stage.artJobs?.length || 0) < stage.artLimit
  const gate = useRef(null)
  useEffect(() => {
    if (
      !stage ||
      stage.showcase ||
      !id ||
      current.current?.id !== id ||
      current.current.artHistory !== stage.artHistory ||
      current.current.outline !== stage.outline ||
      (field && (field.sessionId !== id || (field.theme && field.theme !== stage.theme)))
    )
      return
    const artHistory = retainUsage(stage, field)
    if (artHistory.length && artHistory !== stage.artHistory) latest.current.update({ artHistory })
  }, [stage, current, id, field])
  useLayoutEffect(
    () => () => {
      if (gate.current) gate.current.revoked = true
    },
    [id, theme, enabled, paused, target?.key, target?.topicId, target?.pointId, target?.proof],
  )
  useEffect(() => {
    if (!ready || !next) return
    // The target and its evidence must have been stable for 1.8 s. A new
    // topic or an intervening opt-out also cancels a still-pending timer.
    const timer = setTimeout(async () => {
      if (routeDefaults({ openai: true }).art === 'local') {
        if (current.current?.id === id) latest.current.update({ artLimit: 0 })
        return
      }
      const label = next.label || '主题封面'
      const result = await requestArtwork({
        id,
        theme,
        scene: next,
        gate,
        draw,
        read: () => ({
          ...latest.current,
          session: current.current,
          authorized: routeDefaults({ openai: true }).art !== 'local',
        }),
        onStart: () => setRunning({ id, key: next.key, theme, label }),
      })
      if (result === 'blocked') return
      setRunning(null)
      if (current.current?.id !== id) return
      if (result === 'accepted') latest.current.say('GPT 已补图 · ' + label)
      else if (result === 'stale') latest.current.say('内容或配图已更新，未采用这张 GPT 插图')
      else latest.current.say('GPT 补图未完成，已暂停自动生图。请检查网络或 AI 设置')
    }, ART_SETTLE_MS)
    return () => clearTimeout(timer)
  }, [ready, id, next?.key, next?.topicId, next?.pointId, next?.proof, theme, current])
  return enabled && running?.id === id && running?.key === target?.key && running?.theme === theme
    ? running?.label
    : null
}

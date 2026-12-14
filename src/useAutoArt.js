import { useEffect, useRef, useState } from 'react'
import { api, routeDefaults, serverAvailable } from './ai.js'
import { artLimits } from './artPlan.js'
import { retainUsage } from './assetMemory.js'

async function draw(scene, theme) {
  const { cover } = await api('cover', {
    provider: 'openai',
    automatic: true,
    theme,
    placement: scene.placement,
    title: scene.subject,
  })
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
export function useAutoArt({ stage, current, theme, update, paused, say }) {
  const [running, setRunning] = useState(null)
  const latest = useRef()
  latest.current = { stage, update, source: current.current }
  const id = stage?.id
  const enabled = serverAvailable && stage?.autoArt !== false && artLimits.includes(stage?.artLimit)
  const next = stage?.artPlan?.next
  const target = stage?.artPlan?.target
  const ready = enabled && !paused && !running && (stage.artJobs?.length || 0) < stage.artLimit
  const active = useRef(null)
  useEffect(() => {
    if (
      !stage ||
      stage.showcase ||
      !id ||
      current.current?.id !== id ||
      current.current.artHistory !== stage.artHistory ||
      current.current.outline !== stage.outline
    )
      return
    const artHistory = retainUsage(stage)
    if (artHistory.length && artHistory !== stage.artHistory) latest.current.update({ artHistory })
  }, [stage, current, id])
  useEffect(
    () => () => {
      active.current = null
    },
    [id, theme, enabled, target?.key, target?.topicId],
  )
  useEffect(() => {
    if (!ready || !next) return
    // Allow short revisions to settle. Unrelated speech doesn't reset this timer.
    const timer = setTimeout(async () => {
      const { stage: live, update: change } = latest.current
      const s = current.current
      if (
        active.current ||
        !s ||
        s.id !== id ||
        s.outline !== live?.outline ||
        s.records !== live.records ||
        !matchesSource(s, latest.current.source) ||
        live.artPlan?.next?.key !== next.key ||
        !artLimits.includes(s.artLimit) ||
        s.autoArt === false
      )
        return
      if (routeDefaults({ openai: true }).art === 'local') {
        change({ artLimit: 0 })
        return
      }
      const jobs = s.artJobs || []
      if (jobs.length >= s.artLimit || jobs.some((j) => j.key === next.key)) return
      const job = { key: next.key, theme }
      active.current = job
      setRunning({ id, key: next.key, theme, label: next.label || '主题封面' })
      // Reserve before sending. Failure, a missed response, and tab restores
      // all consume an attempt because the provider may already have billed it.
      change({ artJobs: [...jobs, job] })
      const valid = () =>
        active.current === job && current.current?.artLimit && current.current.artJobs?.includes(job)
      try {
        const src = await draw(next, theme)
        if (!valid()) return
        const { stage: rendered, source } = latest.current
        if (
          rendered?.artPlan?.target?.key !== job.key ||
          rendered.artPlan.target.topicId !== next.topicId ||
          !matchesSource(current.current, source)
        ) {
          say('内容或配图已更新，未采用这张 GPT 插图')
          return
        }
        latest.current.update({
          artJobs: current.current.artJobs.map((j) => (j === job ? { ...job, src } : j)),
        })
        say('GPT 已补图 · ' + (next.label || '主题封面'))
      } catch {
        if (!valid()) return
        latest.current.update({ artLimit: 0 })
        say('GPT 补图未完成，已暂停自动生图。请检查网络或 AI 设置')
      } finally {
        if (active.current === job) active.current = null
        setRunning(null)
      }
    }, 1800)
    return () => clearTimeout(timer)
  }, [ready, id, next?.key, next?.topicId, theme, current, say])
  return enabled && running?.id === id && running?.key === target?.key && running?.theme === theme
    ? running?.label
    : null
}

// An update can land in the session ref before React commits the next plan.
// Do not revive an outdated request during that window.
function matchesSource(session, source) {
  return (
    source &&
    [
      'id',
      'outline',
      'records',
      'page',
      'overview',
      'photos',
      'cover',
      'autoArt',
      'library',
      'needsReview',
      'summaryReview',
      'sources',
      'title',
    ].every((k) => session[k] === source[k])
  )
}

import { artLimits } from '../artPlan.js'

export const ART_SETTLE_MS = 1800

function sameTarget(a, b) {
  return (
    a &&
    b &&
    a.key === b.key &&
    a.subject === b.subject &&
    a.placement === b.placement &&
    a.topicId === b.topicId &&
    a.pointId === b.pointId &&
    a.proof === b.proof
  )
}

// An edit may already be in the mutable session but not yet in React's
// rendered plan. Fail closed in that gap, both before and after the request.
function valid(state, id, theme) {
  const { session, stage, source, paused, owner } = state
  return (
    owner === 'presenter' &&
    state.authorized !== false &&
    !paused &&
    state.theme === theme &&
    id &&
    session?.id === id &&
    stage?.id === id &&
    !stage.showcase &&
    artLimits.includes(session.artLimit) &&
    session.autoArt !== false &&
    session.allowUpload !== false &&
    session.allowArt !== false &&
    !session.needsReview &&
    !session.summaryReview &&
    session.outline === stage.outline &&
    session.records === stage.records &&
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
      'allowUpload',
      'allowArt',
    ].every((k) => source[k] === session[k])
  )
}

// The provider receives exactly this allowlist. In particular, a scene's
// local proof, speaker, object id and prompt cannot leave this process.
const payloadFor = (scene, theme) => ({
  provider: 'openai',
  automatic: true,
  theme,
  placement: scene.placement,
  title: scene.brief || scene.subject,
})

export async function requestArtwork({ id, scene, theme, read, gate, draw, timeoutMs = 120000, onStart }) {
  const state = read()
  if (gate.current || !valid(state, id, theme) || !sameTarget(state.stage.artPlan?.next, scene))
    return 'blocked'
  const { session, update } = state
  const jobs = session.artJobs || []
  if (jobs.length >= session.artLimit || jobs.some((j) => j.key === scene.key)) return 'blocked'
  const job = { key: scene.key, theme }
  const ticket = { job, revoked: false }
  gate.current = ticket
  // A failed or timed-out attempt may still be billable. Persist the
  // reservation before invoking any provider, success only adds the image.
  const controller = new AbortController()
  let timer
  try {
    update({ artJobs: [...jobs, job] })
    onStart?.()
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort()
        reject(new Error('timeout'))
      }, timeoutMs)
    })
    const src = await Promise.race([
      draw(payloadFor(state.stage.artPlan.next, theme), controller.signal),
      timeout,
    ])
    const latest = read()
    if (
      gate.current !== ticket ||
      ticket.revoked ||
      !valid(latest, id, theme) ||
      !latest.session.artJobs?.includes(job) ||
      !sameTarget(latest.stage.artPlan?.target, scene)
    )
      return 'stale'
    latest.update({ artJobs: latest.session.artJobs.map((j) => (j === job ? { ...job, src } : j)) })
    return 'accepted'
  } catch {
    const latest = read()
    if (gate.current !== ticket || latest.session?.id !== id || !latest.session.artJobs?.includes(job))
      return 'stale'
    latest.update({ artLimit: 0 })
    return controller.signal.aborted ? 'timeout' : 'failed'
  } finally {
    clearTimeout(timer)
    if (gate.current === ticket) gate.current = null
  }
}

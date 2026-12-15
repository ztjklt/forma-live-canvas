import { isDesktop } from './ai.js'
import { isOutdated, sceneModes } from './playbook.js'
import { roundtable } from './roundtable.js'
import { deskData, loadSession } from './sessions.js'

// One navigation entry, never a global "last canvas". Keep private content in
// IndexedDB and use only identifiers for the two monitors. A projection opens
// at the same URL with a different hash and must never recover presenter data.
const key = 'zhiyuDeskV1'
function webPresenter() {
  return !isDesktop && /^https?:$/.test(location.protocol) && !location.hash
}

export function rememberDesk(bookmark) {
  if (!webPresenter()) return
  try {
    const state = { ...history.state }
    if (bookmark) state[key] = bookmark
    else if (state[key]) delete state[key]
    else return
    history.replaceState(state, '')
  } catch {
    // A restricted browser can still run the desk and its normal autosave.
  }
}

export function deskBookmark() {
  if (!webPresenter()) return
  try {
    if (!document.wasDiscarded && performance.getEntriesByType('navigation')[0]?.type !== 'reload') return
    const mark = history.state?.[key]
    if (typeof mark?.id === 'string') return mark
    if (mark?.demo === true || Object.hasOwn(sceneModes, mark?.sample))
      return { ...mark, sampleDesk: deskData({ sceneMode: mark.program, hideNames: mark.hideNames }) }
  } catch {}
}

export async function resumeDesk(mark) {
  // Only the existing, validated library reader may supply a saved canvas.
  // Never revive a recording, upload, connection or pending model request.
  if (typeof mark.id === 'string') {
    const canvas = await loadSession(mark.id)
    const shot = canvas.desk.history?.findLast((item) => item.at === mark.shot)
    const current = shot && !canvas.needsReview && !isOutdated(shot, canvas.records, canvas.outline)
    return { canvas, scene: current ? { ...shot.scene, revision: shot.at } : null }
  }
  // Temporary examples are regenerated from their public fixtures alone.
  const canvas = mark.demo ? null : roundtable(mark.sample)
  return { canvas }
}

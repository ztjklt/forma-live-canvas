// The phone and the local publisher share this file. It is served verbatim,
// without access to application state, credentials or any editor actions.
export const mapLeaseMs = 6500
export const nodeKey = (node) => node.id
export const linkKey = (link) => JSON.stringify([link.from, link.to, link.kind || ''])

// Only the accepted snapshot is the base of an edit. Deleting optional fields
// must also delete old images and explanations in a reader's open card.
function applyList(items, change, key) {
  if (!change) return items
  const entries = new Map(items.map((item) => [key(item), item]))
  for (const id of change.remove || []) entries.delete(id)
  for (const patch of change.put || []) {
    const id = key(patch)
    const item = { ...entries.get(id), ...patch }
    for (const field of Object.keys(item)) if (item[field] === null) delete item[field]
    entries.set(id, item)
  }
  if (!change.order) return [...entries.values()]
  if (change.order.length !== entries.size || new Set(change.order).size !== entries.size)
    throw new Error('顺序不完整')
  return change.order.map((id) => {
    if (!entries.has(id)) throw new Error('缺少对象')
    return entries.get(id)
  })
}

// No global view state. A reconnect always starts with a new snapshot, even
// when the last received version and the new snapshot's version coincide.
export function readMapFrame(current, frame) {
  if (!Number.isSafeInteger(frame?.version) || frame.version < 0) throw new Error('缺少版本')
  const { version, type } = frame
  if (current && version < current.version) return null
  if (type === 'pulse' && current?.version === version) return current
  if (current?.version === version) return null
  if (type === 'snapshot') {
    const map = frame.map
    if (map !== null && (!version || !Array.isArray(map?.nodes) || !Array.isArray(map?.links)))
      throw new Error('快照不完整')
    return { version, map }
  }
  if (type !== 'delta' || !current?.map || current.version !== frame.base) throw new Error('需要重新获取快照')
  return {
    version,
    map: {
      title: frame.title ?? current.map.title,
      focus: Object.hasOwn(frame, 'focus') ? frame.focus : current.map.focus,
      nodes: applyList(current.map.nodes, frame.nodes, nodeKey),
      links: applyList(current.map.links, frame.links, linkKey),
    },
  }
}

export function connectMap({ onMap, onStatus, onCode }, page = window) {
  const { location } = page
  const token = location.hash.slice(1)
  const url = 'ws://' + location.host + '/read'
  let socket,
    state,
    code,
    retry,
    watchdog,
    expiration,
    stopped = false
  let highest = -1,
    lastAck = -Infinity,
    black = false,
    delay = 500,
    status

  function report(next) {
    if (status === next) return
    status = next
    onStatus(next)
  }
  function detach() {
    clearTimeout(watchdog)
    clearTimeout(retry)
    const old = socket
    socket = null
    old?.close()
    if (state?.map) onMap(null, state.version)
    state = null
  }
  function stop() {
    if (stopped) return
    stopped = true
    detach()
    clearTimeout(expiration)
    page.removeEventListener('pagehide', pause)
    page.removeEventListener('pageshow', resume)
    code = ''
    report('ended')
  }
  function pause() {
    detach()
    report('offline')
  }
  function resume() {
    if (status === 'offline' && !socket) open()
  }
  function reconnect(reason = 'offline') {
    detach()
    report(reason)
    retry = setTimeout(open, delay)
    delay = Math.min(delay * 2, 5000)
  }
  function open() {
    if (stopped || socket) return
    clearTimeout(retry)
    if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return stop()
    report('connecting')
    const peer = new page.WebSocket(url)
    socket = peer
    let deadline
    function renew() {
      deadline = Date.now() + mapLeaseMs
      clearTimeout(watchdog)
      watchdog = setTimeout(() => reconnect(), mapLeaseMs)
    }
    renew()
    peer.onopen = () => {
      if (peer === socket) peer.send(JSON.stringify({ type: 'join', token, code }))
    }
    peer.onmessage = (event) => {
      if (peer !== socket) return
      // While asleep some mobile browsers defer timers and queue WebSocket
      // callbacks. An expired connection cannot refresh its own lease.
      if (Date.now() >= deadline) return reconnect()
      let frame, next
      try {
        frame = JSON.parse(event.data)
        next = readMapFrame(state, frame)
      } catch {
        return reconnect()
      }
      if (!next) return
      if (!state) {
        if (next.version < highest || (next.version === highest && black && next.map)) return reconnect()
        if (!Number.isFinite(frame.remainingMs) || frame.remainingMs <= 0) return stop()
        clearTimeout(expiration)
        expiration = setTimeout(stop, frame.remainingMs)
      }
      renew()
      if (next === state) return
      delay = 500
      state = next
      highest = state.version
      black = !state.map
      let acknowledged = false
      function acknowledge() {
        if (acknowledged || peer !== socket || state !== next || Date.now() >= deadline) return
        const now = performance.now()
        if (now - lastAck < 100 || peer.readyState !== 1) return
        acknowledged = true
        lastAck = now
        peer.send(JSON.stringify({ type: 'paint', version: next.version }))
      }
      onMap(state.map, highest, black ? undefined : acknowledge)
      report(black ? 'blackout' : 'live')
    }
    peer.onclose = (event) => {
      if (peer !== socket) return
      if (event.code === 4001) return stop()
      if (event.code === 4002 || event.code === 4003) {
        detach()
        code = ''
        report(event.code === 4002 ? 'code' : 'invalid')
        return onCode((pin) => {
          if (!stopped && !socket && (status === 'code' || status === 'invalid')) {
            code = String(pin)
            open()
          }
        })
      }
      reconnect(event.code === 4004 ? 'full' : 'offline')
    }
  }
  page.addEventListener('pagehide', pause)
  page.addEventListener('pageshow', resume)
  open()
  return stop
}

// Permit only bounded, presentation-only MathML shapes. No markup is parsed.
export function isFormulaTree(tree) {
  let count = 0,
    size = 0
  function valid(node, depth) {
    if (++count > 144 || depth > 16 || !Array.isArray(node) || node.length < 2 || node.length > 97)
      return false
    const [name, ...parts] = node
    if (typeof name !== 'string') return false
    if (['mi', 'mn', 'mo', 'mtext'].includes(name)) {
      const [value] = parts
      return (
        parts.length === 1 &&
        typeof value === 'string' &&
        value.length > 0 &&
        value.length <= 96 &&
        (size += value.length) <= 512 &&
        !/[<>&\p{Cc}\p{Cf}]/u.test(value)
      )
    }
    const arity = ['munder', 'mover', 'mfrac', 'msub', 'msup', 'mroot'].includes(name)
      ? 2
      : ['msubsup', 'munderover'].includes(name)
        ? 3
        : ['mrow', 'msqrt'].includes(name)
          ? parts.length
          : 0
    return parts.length === arity && parts.every((p) => valid(p, depth + 1))
  }
  return valid(tree, 0)
}

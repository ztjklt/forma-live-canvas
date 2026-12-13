import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { WebSocketServer } from 'ws'

export function lanAddress() {
  return Object.values(networkInterfaces())
    .flat()
    .find(
      (n) =>
        n.family === 'IPv4' && !n.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address),
    )?.address
}
const send = (ws, data) => {
  if (ws?.readyState === 1) ws.send(JSON.stringify(data))
}
const parse = (raw) => {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}
// Ownership is scoped to the live room. The speaker's local idea IDs only
// travel to the host. Phones receive random card IDs and their own edit flag.
function sharedNotes(host, members, clean) {
  const sources = new Map()
  let wall
  function snapshot(peer) {
    const items = wall.items.map(({ id, key, text, group, rev, source }) => ({
      id,
      text,
      group,
      rev,
      ...(peer === host ? { key } : { mine: !!peer.client && peer.client === source?.owner }),
    }))
    return { id: wall.id, groups: wall.groups, items }
  }
  function notify(peer, details = {}) {
    send(peer, { wall: wall ? snapshot(peer) : null, ...details })
  }
  function sync(actor) {
    notify(host, actor === host ? { wallDone: true } : {})
    for (const peer of members) if (peer.client) notify(peer, peer === actor ? { wallDone: true } : {})
  }
  function failure(peer, message) {
    notify(peer, { wallError: message })
  }
  function patch(peer, msg) {
    if (!wall || msg.wall !== wall.id) return failure(peer, '本轮共编已结束')
    const item = wall.items.find((i) => i.id === msg.id)
    if (!item) return failure(peer, '这张便签已被讲者撤下')
    if (item.rev !== msg.rev) return failure(peer, '其他人已更新，请核对后再保存')
    if (typeof msg.group !== 'string' || (msg.group && !wall.groups.includes(msg.group)))
      return failure(peer, '请选择现有分组')
    let text = item.text
    if (msg.text !== undefined) {
      if (!peer.client || item.source?.owner !== peer.client) return failure(peer, '只能修改自己的原话')
      text = clean(msg.text, 60)
      if (!text) return failure(peer, '请输入 1 至 60 字')
    }
    if (text === item.text && msg.group === item.group) return notify(peer, { wallDone: true })
    item.text = text
    if (item.source) item.source.text = text
    item.group = msg.group
    item.rev++
    sync(peer)
  }
  function presenter(msg, voting) {
    if (msg.type === 'patchWall') return patch(host, msg)
    if (voting) return failure(host, '请先结束当前投票')
    if (msg.type === 'openWall') {
      if (wall) return failure(host, '请先结束当前共编')
      const groups = Array.isArray(msg.groups) ? msg.groups.map((g) => clean(g, 8)) : []
      if (
        groups.length < 2 ||
        groups.length > 4 ||
        groups.includes('') ||
        groups.includes('未分类') ||
        new Set(groups).size !== groups.length
      )
        return failure(host, '请填写 2 至 4 个不同的分组，每组最多 8 字')
      const items = readItems(msg.items, groups)
      if (!items) return failure(host, '请重新勾选 1 至 6 条投稿')
      wall = { id: randomBytes(12).toString('hex'), groups, items }
    } else {
      if (!wall || msg.wall !== wall.id) return failure(host, '共编已结束，请重新选择')
      if (msg.type === 'closeWall') wall = null
      else if (msg.type === 'unshare') {
        wall.items = wall.items.filter((i) => i.id !== msg.id)
        if (!wall.items.length) wall = null
      } else if (msg.type === 'addToWall') {
        const items = readItems(msg.items, wall.groups, wall.items)
        if (!items) return failure(host, '请重新选择投稿，每轮共编最多 6 张便签')
        wall.items.push(...items)
      }
    }
    sync(host)
  }
  function readItems(items, groups, existing = []) {
    if (!Array.isArray(items) || !items.length || items.length + existing.length > 6) return
    const keys = new Set(existing.map((i) => i.key))
    const used = new Set(existing.map((i) => i.source).filter(Boolean))
    const result = []
    for (const item of items) {
      const text = clean(item?.text, 60)
      if (!text || typeof item.key !== 'string' || !/^[\w-]{1,64}$/.test(item.key) || keys.has(item.key))
        return
      const source = sources.get(item.source)
      if (item.source !== undefined && (!source || source.text !== text || used.has(source))) return
      keys.add(item.key)
      if (source) used.add(source)
      result.push({
        id: randomBytes(12).toString('hex'),
        key: item.key,
        rev: 0,
        text,
        source,
        group: groups.includes(item.group) ? item.group : '',
      })
    }
    return result
  }
  function guest(peer, msg) {
    if (!peer.client) return
    if (msg?.type === 'join' && (wall || msg.resume === true)) notify(peer)
    if (msg?.type !== 'patchWall') return
    if (Date.now() - (peer.lastEdit || 0) < 150) return failure(peer, '请稍后再试')
    peer.lastEdit = Date.now()
    patch(peer, msg)
  }
  return {
    get active() {
      return !!wall
    },
    record(id, text, owner) {
      sources.set(id, { owner, text })
    },
    presenter,
    guest,
  }
}

// Only the presenter can open or close a round. A guest joins with a random
// page identifier that survives reconnects. Identifiers never leave this room.
function audiencePolls(host, members) {
  let round
  const text = (value, limit) => {
    if (typeof value !== 'string') return ''
    const clean = value.replace(/[\u0000-\u001f\u007f]+/gu, ' ').trim()
    return Array.from(clean).length <= limit ? clean : ''
  }
  const notes = sharedNotes(host, members, text)
  function report(peer) {
    const { id, label, options, open, votes } = round
    const visible = open && peer !== host ? options.map(({ label }) => ({ label })) : options
    const choice = peer === host ? undefined : votes.get(peer.client)
    send(peer, { poll: { id, label, open, options: visible, choice } })
  }
  function announce() {
    report(host)
    for (const peer of members) if (peer.client) report(peer)
  }
  function presenter(msg) {
    if (['openWall', 'addToWall', 'patchWall', 'unshare', 'closeWall'].includes(msg?.type))
      return notes.presenter(msg, round?.open)
    if (msg?.type === 'openPoll') {
      if (notes.active) return send(host, { pollError: '请先结束便签共编，锁定内容后再投票' })
      if (round?.open) return send(host, { pollError: '请先结束当前投票' })
      const label = text(msg.label, 36)
      const labels = Array.isArray(msg.options) ? msg.options.map((s) => text(s, 60)) : []
      if (
        !label ||
        labels.length < 2 ||
        labels.length > 5 ||
        labels.includes('') ||
        new Set(labels).size !== labels.length
      )
        return send(host, { pollError: '请填写题目并选择 2 至 5 条不同的投稿' })
      round = {
        id: randomBytes(12).toString('hex'),
        label,
        open: true,
        options: labels.map((label) => ({ label, count: 0 })),
        votes: new Map(),
      }
      announce()
    } else if (msg?.type === 'closePoll' && round?.open && msg.id === round.id) {
      round.open = false
      announce()
    }
  }
  function guest(ws, msg) {
    if (
      msg?.type === 'join' &&
      !ws.client &&
      typeof msg.client === 'string' &&
      /^[a-f0-9]{32}$/.test(msg.client)
    ) {
      ws.client = msg.client
      if (round) report(ws)
    }
    notes.guest(ws, msg)
    if (msg?.type !== 'vote' || !round || !ws.client) return
    if (!round.open || msg.id !== round.id || round.votes.has(ws.client)) return report(ws)
    const choice = msg.choice
    if (!Number.isInteger(choice) || choice < 0 || choice >= round.options.length) return report(ws)
    round.votes.set(ws.client, choice)
    round.options[choice].count++
    report(host)
    for (const peer of members) if (peer.client === ws.client) report(peer)
  }
  return { presenter, guest, record: notes.record }
}
export function attachRemote(host, address = lanAddress(), audience = false, cloud) {
  if (!address && !cloud) {
    send(host, { error: '请连接到与手机相同的局域网后重试' })
    host.close()
    return
  }
  // A contribution session has a separate origin, pairing token, and receiver.
  // The public page has no controller route or access to the presenter's view.
  const page = readFileSync(new URL(audience ? './contribute.html' : './phone.html', import.meta.url))
  const members = new Set()
  const polls = audience && audiencePolls(host, members)
  let total = 0
  const token = randomBytes(24).toString('base64url')
  const path = '/pair/' + randomBytes(16).toString('hex') + '/'
  let origin,
    view,
    active,
    closed = false
  const http = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'no-referrer')
    if (req.url !== '/' || req.method !== 'GET' || 'http://' + req.headers.host !== origin) {
      res.writeHead(404)
      res.end()
      return
    }
    res.setHeader('Content-Type', 'text/html;charset=utf-8')
    res.end(page)
  })
  const mobile = new WebSocketServer({ noServer: true, maxPayload: 512 })
  const state = () => send(host, audience ? { members: members.size } : { connected: !!active })
  const dispose = () => {
    if (closed) return
    closed = true
    clearInterval(check)
    for (const ws of mobile.clients) ws.terminate()
    mobile.close()
    if (cloud) cloud.rooms.delete(path)
    else {
      http.close()
      http.closeAllConnections()
    }
  }
  let alive = true
  const check = setInterval(() => {
    if (!alive) {
      host.terminate()
      dispose()
      return
    }
    alive = false
    host.ping()
    for (const peer of audience ? members : active ? [active] : []) {
      if (!peer.alive) peer.terminate()
      else {
        peer.alive = false
        peer.ping()
      }
    }
  }, 15000)
  host.on('pong', () => {
    alive = true
  })
  host.on('close', dispose)
  host.on('error', dispose)
  host.on('message', (raw) => {
    if (audience) return polls.presenter(parse(raw))
    const value = parse(raw)
    if (!value || value.type !== 'view' || !Array.isArray(value.items)) return
    view = {
      title: String(value.title).slice(0, 45),
      items: value.items.slice(0, 50).map((i) => ({
        id: String(i?.id).slice(0, 50),
        label: String(i?.label).slice(0, 45),
        branch: !!i?.branch,
      })),
      focus: value.focus,
      demo: !!value.demo,
      playing: !!value.playing,
    }
    if (value.director && typeof value.director.revision === 'string') {
      const { revision, previous, next, ready, connected } = value.director
      view.director = {
        revision: revision.slice(0, 48),
        previous: !!previous,
        next: !!next,
        ready: !!ready,
        connected: !!connected,
      }
    }
    send(active, view)
  })
  http.on('upgrade', (req, socket, head) => {
    if (
      req.url !== (audience ? '/submit' : '/control') ||
      req.headers.origin !== origin ||
      (!cloud && 'http://' + req.headers.host !== origin) ||
      mobile.clients.size >= (audience ? 20 : 8)
    )
      return socket.destroy()
    mobile.handleUpgrade(req, socket, head, (ws) => {
      const deadline = setTimeout(() => ws.terminate(), 3500)
      ws.on('error', () => ws.terminate())
      ws.on('close', () => {
        clearTimeout(deadline)
        if (members.delete(ws)) state()
        if (active === ws) {
          active = null
          state()
        }
      })
      ws.once('message', (raw) => {
        if (raw.toString() !== token || active) {
          ws.close(4001, 'unavailable')
          return
        }
        clearTimeout(deadline)
        ws.alive = true
        ws.on('pong', () => (ws.alive = true))
        if (audience) {
          members.add(ws)
          state()
          send(ws, { ready: true })
          let last = 0
          ws.on('message', (raw) => {
            const item = parse(raw)
            if (!members.has(ws)) return
            if (item?.type !== 'idea') return polls.guest(ws, item)
            if (typeof item.text !== 'string') return
            const text = item.text.replace(/[\u0000-\u001f\u007f]+/gu, ' ').trim()
            if (!text || Array.from(text).length > 60) return send(ws, { error: '请输入 1 至 60 字' })
            if (Date.now() - last < 2500) return send(ws, { error: '请稍等几秒再提交' })
            if (total >= 120) return send(ws, { error: '本轮收集已满' })
            last = Date.now()
            polls.record(++total, text, ws.client)
            send(host, { idea: { id: total, text } })
            send(ws, { accepted: true })
          })
          return
        }
        active = ws
        state()
        if (view) send(ws, view)
        ws.on('message', (raw) => {
          const cmd = parse(raw)
          if (!cmd || !view || active !== ws) return
          // Commands are bound to one preview. A delayed second tap must
          // never publish whichever card happened to replace that preview.
          if (view.director) {
            if (cmd.revision !== view.director.revision) return
            const command = cmd.command
            if (
              (command === 'take' && view.director.ready) ||
              (command === 'next' && view.director.next) ||
              (command === 'previous' && view.director.previous)
            )
              send(host, { command, revision: cmd.revision })
            else if (command === 'focus' && view.items.some((n) => n.id === cmd.id))
              send(host, { command, id: cmd.id, revision: cmd.revision })
            return
          }
          if (cmd.revision) return
          if (['next', 'previous', 'home'].includes(cmd.command) || (cmd.command === 'play' && view.demo))
            send(host, { command: cmd.command })
          if (cmd.command === 'focus' && view.items.some((n) => n.id === cmd.id))
            send(host, { command: 'focus', id: cmd.id })
        })
      })
    })
  })
  http.on('error', () => {
    send(host, { error: '无法开启连接，请检查局域网权限' })
    host.close()
    dispose()
  })
  if (cloud) {
    origin = cloud.origin
    cloud.rooms.set(path, { page, http })
    send(host, { link: origin + path + '#' + token })
    return
  }
  http.listen(0, address, () => {
    if (closed) {
      http.close()
      return
    }
    origin = 'http://' + address + ':' + http.address().port
    send(host, { link: origin + '/#' + token })
  })
}

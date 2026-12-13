import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import test from 'node:test'
import WebSocket from 'ws'
import { attachRemote } from '../server/remote.js'
import { pollFrame, pollResult, totalVotes } from '../src/polls.js'

test('A closed result contains only the published labels and counts', () => {
  const round = {
    id: 'round1',
    label: '哪一项？',
    open: true,
    notes: '备注',
    options: [
      { label: '甲', count: 0, client: '游客' },
      { label: '乙', count: 0 },
    ],
    ideas: ['未选投稿'],
  }
  assert.equal(pollResult(round), null)
  const card = pollResult({ ...round, open: false })
  assert.equal(card.id, 'poll-round1')
  assert.equal(card.kind, 'poll')
  assert.equal(totalVotes(card.options), 0)
  assert.deepEqual(pollFrame({ ...card, ...round }), {
    label: '哪一项？',
    options: [
      { label: '甲', count: 0 },
      { label: '乙', count: 0 },
    ],
  })
})

test(
  'Five participants vote once per round, including reconnects and stale ballots',
  { timeout: 5000 },
  async (t) => {
    const events = []
    const host = Object.assign(new EventEmitter(), {
      readyState: 1,
      send(data) {
        const m = JSON.parse(data)
        events.push(m)
        this.emit('out', m)
      },
      ping() {},
    })
    const request = (data) => host.emit('message', JSON.stringify(data))
    const opened = once(host, 'out')
    attachRemote(host, '127.0.0.1', true)
    t.after(() => host.emit('close'))
    const link = new URL((await opened)[0].link)
    const read = async (ws) => JSON.parse((await once(ws, 'message'))[0])
    const post = (ws, data) => ws.send(JSON.stringify(data))
    const connect = async (n) => {
      const ws = new WebSocket('ws://' + link.host + '/submit', { origin: link.origin })
      t.after(() => ws.terminate())
      await once(ws, 'open')
      const ready = read(ws)
      ws.send(link.hash.slice(1))
      assert.deepEqual(await ready, { ready: true })
      post(ws, { type: 'join', client: String(n).padStart(32, '0') })
      return ws
    }
    const clients = await Promise.all([1, 2, 3, 4, 5].map(connect))
    const accepted = read(clients[0])
    post(clients[0], { type: 'idea', text: '未选投稿' })
    assert.deepEqual(await accepted, { accepted: true })
    const start = {
      type: 'openPoll',
      label: '下一站？',
      options: ['音乐厅', '夜市', '码头', '剧场', '书吧'],
      notes: '讲者秘密',
    }
    for (const options of [['一'], ['一', '一'], ['一', ''], [...start.options, '六']]) {
      request({ ...start, options })
      assert.ok(events.at(-1).pollError)
    }
    const arrivals = clients.map(read)
    request(start)
    const id = events.at(-1).poll.id
    for (const m of await Promise.all(arrivals)) {
      assert.deepEqual(m.poll, {
        id,
        open: true,
        label: start.label,
        options: start.options.map((label) => ({ label })),
      })
    }
    request(start)
    assert.ok(events.at(-1).pollError)
    const cast = async (ws, choice, round = id) => {
      const next = read(ws)
      post(ws, { type: 'vote', id: round, choice })
      return (await next).poll
    }
    for (const bad of [1.5, '0', -1, 5]) assert.equal((await cast(clients[0], bad)).choice, undefined)
    post(clients[1], { type: 'closePoll', id })
    const choices = [0, 2, 2, 3, 4]
    const votes = await Promise.all(clients.map((ws, i) => cast(ws, choices[i])))
    assert.deepEqual(
      votes.map((p) => p.choice),
      choices,
    )
    assert.ok(votes.every((p) => p.open && p.options.every((o) => !('count' in o))))
    assert.equal((await cast(clients[0], 1)).choice, 0)
    const disconnected = once(clients[0], 'close')
    clients[0].close()
    await disconnected
    clients[0] = await connect(1)
    assert.equal((await read(clients[0])).poll.choice, 0)
    assert.equal((await cast(clients[0], 3)).choice, 0)
    const results = clients.map(read)
    request({ type: 'closePoll', id })
    const result = pollResult(events.at(-1).poll)
    assert.deepEqual(
      result.options.map((o) => o.count),
      [1, 0, 2, 1, 1],
    )
    for (const m of await Promise.all(results)) {
      assert.equal(m.poll.open, false)
      assert.deepEqual(m.poll.options, result.options)
      assert.doesNotMatch(JSON.stringify(m), /未选投稿|讲者秘密|client/)
    }
    assert.equal((await cast(clients[0], 1)).open, false)
    const second = read(clients[0])
    request({ ...start, options: ['河边', '山上'] })
    const next = (await second).poll
    assert.notEqual(next.id, id)
    assert.equal((await cast(clients[0], 1, id)).choice, undefined)
    assert.equal((await cast(clients[0], 1, next.id)).choice, 1)
    assert.equal(totalVotes(events.at(-1).poll.options), 1)
  },
)

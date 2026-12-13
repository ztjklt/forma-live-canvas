import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import test from 'node:test'
import WebSocket from 'ws'
import { attachRemote } from '../server/remote.js'
import { mergeNotes, wallGroups } from '../src/polls.js'
import { brainstormCard, brainstormSources, brainstormFrame } from '../src/brainstorm.js'

test('A shared edit keeps only the text and group on the desk, and requires a fresh preview', () => {
  assert.deepEqual(wallGroups(' 科技、设计； 自然 '), ['科技', '设计', '自然'])
  for (const bad of ['一', '一,未分类', '一, 一', '一,二,三,四,五', '一,二二二二二二二二二'])
    assert.deepEqual(wallGroups(bad), [])
  const before = [
    { id: 'a', text: '西湖夜景', shown: true },
    { id: 'b', text: '山林', shown: true, group: '设计' },
    { id: 'c', text: '不公开', curated: true, shown: true },
  ]
  const after = mergeNotes(before, [
    { id: 'server', key: 'a', text: '西湖看星星', group: '自然', rev: 2, client: 'SECRET' },
    { key: 'b', text: '山林', group: '设计' },
    { key: 'c', text: '改动原文', group: '科技' },
  ])
  assert.deepEqual(after, [
    { id: 'a', text: '西湖看星星', shown: false, group: '自然' },
    before[1],
    before[2],
  ])
  const draft = brainstormCard('今晚去哪？', brainstormSources([], after.slice(0, 2)))
  assert.deepEqual(brainstormFrame(draft).items, [
    { text: '西湖看星星', group: '自然', audience: true },
    { text: '山林', group: '设计', audience: true },
  ])
})

// Capture every response, including snapshots sent immediately after joining.
async function room(t) {
  const log = []
  const host = Object.assign(new EventEmitter(), {
    readyState: 1,
    send(data) {
      log.push(JSON.parse(data))
      this.emit('sent')
    },
    ping() {},
  })
  attachRemote(host, '127.0.0.1', true)
  t.after(() => host.emit('close'))
  await once(host, 'sent')
  const invitation = new URL(log[0].link)
  function request(data) {
    host.emit('message', JSON.stringify(data))
    return log.at(-1)
  }
  async function connect(letter, resume = false) {
    const ws = new WebSocket('ws://' + invitation.host + '/submit', { origin: invitation.origin })
    const queue = []
    t.after(() => ws.terminate())
    ws.on('message', (data) => queue.push(JSON.parse(data)))
    const incoming = async () => {
      if (!queue.length) await once(ws, 'message')
      return queue.shift()
    }
    const send = (data) => ws.send(JSON.stringify(data))
    await once(ws, 'open')
    ws.send(invitation.hash.slice(1))
    assert.deepEqual(await incoming(), { ready: true })
    send({ type: 'join', client: letter.repeat(32), resume })
    return {
      send,
      incoming,
      async submit(text) {
        send({ type: 'idea', text })
        assert.deepEqual(await incoming(), { accepted: true })
        return log.find((m) => m.idea?.text === text).idea.id
      },
      async disconnect() {
        ws.close()
        await once(ws, 'close')
      },
    }
  }
  return { request, connect, log }
}

test(
  'Only selected notes are shared, edits require authorship, latest revision and a live round',
  { timeout: 5000 },
  async (t) => {
    const { request, connect, log } = await room(t)
    const author = await connect('a'),
      reader = await connect('b')
    const source = await author.submit('西湖')
    const privateId = await reader.submit('私人投稿')
    const item = { key: 'local-key', source, text: '西湖', notes: '讲者备注' }
    const open = { type: 'openWall', groups: ['今晚', '明天'], items: [item] }
    for (const bad of [
      { groups: ['一'] },
      { groups: ['重复', '重复'] },
      { groups: ['今晚', '未分类'] },
      { items: [] },
      { items: [null] },
      { items: [item, item] },
      { items: [item, { ...item, key: 'copy' }] },
      { items: [{ ...item, source: privateId }] },
      { items: [{ ...item, text: '错误' }] },
      { items: Array.from({ length: 7 }, (_, i) => ({ key: 'note-' + i, text: '正文' })) },
    ])
      assert.ok(request({ ...open, ...bad }).wallError)
    const host = request(open)
    const { wall } = await author.incoming(),
      other = await reader.incoming()
    const note = wall.items[0]
    assert.equal(wall.items.length, 1)
    assert.deepEqual(note, { id: note.id, text: '西湖', rev: 0, mine: true, group: '' })
    assert.deepEqual(other.wall.items, [{ ...note, mine: false }])
    assert.equal(host.wall.items[0].key, item.key)
    assert.doesNotMatch(JSON.stringify([other, host, wall]), /私人投稿|讲者备注|aaaaaaaa|bbbbbbbb/)
    const patch = { type: 'patchWall', wall: wall.id, id: note.id, rev: 0, group: '今晚' }
    reader.send({ type: 'closeWall', wall: wall.id })
    reader.send({ ...patch, text: '篡改他人文字' })
    assert.match((await reader.incoming()).wallError, /只能修改自己的/)
    assert.ok(request({ ...patch, group: '不存在' }).wallError)
    assert.equal(request({ ...patch, group: '' }).wall.items[0].rev, 0)
    assert.ok(request(patch).wallDone)
    assert.equal((await reader.incoming()).wall.items[0].rev, 1)
    assert.equal((await author.incoming()).wall.items[0].group, '今晚')
    author.send({ ...patch, text: '过期内容' })
    const conflict = await author.incoming()
    assert.match(conflict.wallError, /已更新/)
    assert.equal(conflict.wall.items[0].text, '西湖')
    await author.disconnect()
    const returned = await connect('a', true)
    assert.equal((await returned.incoming()).wall.items[0].mine, true)
    returned.send({ ...patch, rev: 1, text: '西湖夜景' })
    assert.ok((await returned.incoming()).wallDone)
    assert.equal((await reader.incoming()).wall.items[0].text, '西湖夜景')
    assert.equal(log.at(-1).wall.items[0].text, '西湖夜景')
    const poll = { type: 'openPoll', label: '哪一项', options: ['西湖夜景', '林间'] }
    assert.ok(request(poll).pollError)
    const add = request({ type: 'addToWall', wall: wall.id, items: [{ key: 'old', text: '旧投稿' }] })
    assert.equal(add.wall.items.length, 2)
    assert.equal((await returned.incoming()).wall.items[1].mine, false)
    assert.equal((await reader.incoming()).wall.items[1].mine, false)
    request({ type: 'unshare', wall: wall.id, id: note.id })
    assert.equal((await reader.incoming()).wall.items.length, 1)
    assert.equal((await returned.incoming()).wall.items[0].text, '旧投稿')
    assert.match(request(patch).wallError, /撤下/)
    request({ type: 'closeWall', wall: wall.id })
    assert.deepEqual(await reader.incoming(), { wall: null })
    assert.deepEqual(await returned.incoming(), { wall: null })
    const late = await connect('c', true)
    assert.deepEqual(await late.incoming(), { wall: null })
    late.send(patch)
    assert.match((await late.incoming()).wallError, /已结束/)
    const vote = request(poll)
    assert.ok(vote.poll.open)
    assert.match(request(open).wallError, /投票/)
    request({ type: 'closePoll', id: vote.poll.id })
    const next = request({ ...open, items: [{ ...item, text: '西湖夜景' }] })
    assert.notEqual(next.wall.id, wall.id)
    assert.ok(request(patch).wallError)
    assert.equal(next.wall.items[0].rev, 0)
  },
)

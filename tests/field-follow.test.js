import test from 'node:test'
import assert from 'node:assert/strict'
import { continuousScale } from '../src/continuousCanvas.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import {
  branchRoute,
  fieldController,
  fieldViewport,
  insideFrame,
  resolveFieldView,
  sceneFlight,
} from '../src/fieldCamera.js'

function exhibition(engineVersion = 2, count = 1) {
  return layoutField(
    stabilizeField({
      engineVersion,
      revision: 1,
      activeId: '甲馆0',
      branches: ['甲馆', '乙馆', '丙馆'].map((id) => ({
        id,
        label: id,
        groups: [
          {
            id: id + '安排',
            label: count > 1 ? '试展安排' : '',
            items: Array.from({ length: count }, (_, i) => ({ id: id + i, text: '周六试展' })),
          },
        ],
      })),
    }),
  )
}

test('普通画布和双屏模式先看当前分叉，微调保留取景，全图仍涵盖其余场地', () => {
  for (const version of [1, 2]) {
    const world = exhibition(version)
    for (const [w, h] of [
      [1920, 1080],
      [780, 420],
      [390, 844],
    ]) {
      const view = resolveFieldView(world, null, w, h)
      const point = world.byId.get(world.activeId)
      assert.ok(insideFrame(point, view, w, h))
      assert.ok(insideFrame(world.byId.get('甲馆'), view, w, h))
      assert.ok(!insideFrame(world.byId.get('乙馆'), view, w, h))
      assert.ok(point.font * continuousScale(view, w, h) >= 16)
      const prior = { ...view, x: view.x + 1 }
      assert.equal(resolveFieldView(world, null, w, h, prior), prior)
      const fit = resolveFieldView(world, { fit: true }, w, h, prior)
      assert.ok(world.nodes.every((n) => insideFrame(n, fit, w, h, 1)))
      const manual = { x: -796, y: 220, k: 2.1 }
      assert.equal(resolveFieldView(world, manual, w, h, prior), manual)
    }
  }
})

test('同枝沿共有分叉轻转，远处回访能看到两端，互不相关的话题没有推断路径', () => {
  const world = exhibition(2, 10)
  const w = 1920,
    h = 1080
  const start = resolveFieldView(world, null, w, h)
  const sibling = { ...world, activeId: '甲馆2' }
  const route = branchRoute(sibling, world.activeId)
  const end = resolveFieldView(sibling, null, w, h, start)
  const mid = sceneFlight(start, end, 0.5, w, h, route)
  assert.ok(mid.x < start.x && mid.x > route.x)
  assert.deepEqual(mid, sceneFlight(end, start, 0.5, w, h, branchRoute(world, sibling.activeId)))
  assert.equal(branchRoute(world, world.activeId), null)
  assert.equal(branchRoute(world, '已撤回'), null)
  assert.equal(branchRoute(world, '乙馆0'), null)
  const far = { ...world, activeId: '甲馆8' }
  const other = resolveFieldView(far, null, w, h)
  const path = branchRoute(world, far.activeId)
  const returnView = sceneFlight(other, start, 0.5, w, h, path)
  for (const box of [path, fieldViewport(start, w, h), fieldViewport(other, w, h)])
    assert.ok(insideFrame(box, returnView, w, h))
  assert.equal(sceneFlight(other, start, 1, w, h, path), start)
})

test('字幕定位接收实际绘制的镜头，关动效和减少动态效果都直接落位', (t) => {
  let api
  t.after(() => api?.destroy())
  let reduce = false
  const frames = new Map()
  const mocks = {
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame: (cb) => {
      frames.set(cb, cb)
      return cb
    },
    cancelAnimationFrame: (cb) => frames.delete(cb),
    matchMedia: () => ({ matches: reduce }),
  }
  for (const [key, value] of Object.entries(mocks)) {
    const old = globalThis[key]
    globalThis[key] = value
    t.after(() => (old === undefined ? delete globalThis[key] : (globalThis[key] = old)))
  }
  const root = { clientWidth: 1280, clientHeight: 720, style: {}, removeEventListener() {} }
  const layer = { style: { setProperty() {} }, dataset: {}, querySelectorAll: () => [] }
  const painted = []
  api = fieldController(root, layer, {}, { interactive: false, onCamera: (frame) => painted.push(frame) })
  const world = exhibition()
  api.update(world, null, true)
  assert.equal(painted.length, 1)
  assert.equal(painted[0].settled, true)
  const second = { ...world, activeId: '乙馆0' }
  api.update(second, null, true)
  assert.equal(painted.at(-1).settled, false)
  for (const cb of [...frames.values()]) {
    frames.delete(cb)
    cb(performance.now() + 160)
  }
  const frame = painted.at(-1)
  assert.equal(frame.world, second)
  assert.equal(frame.view, api.current.view)
  assert.notDeepEqual(frame.view, painted[0].view)
  assert.equal(frame.scale, continuousScale(frame.view, frame.width, frame.height))
  assert.equal(frame.settled, false)
  api.update(second, null, false)
  assert.equal(painted.at(-1).settled, true)
  assert.equal(frames.size, 0)
  reduce = true
  api.update(world, null, true)
  assert.deepEqual(painted.at(-1), painted[0])
  assert.equal(frames.size, 0)
})

test('重排后同一焦点保持屏幕坐标，跨区比较保留可读字号，远距离回访限制逐帧缩放', (t) => {
  let time = 0
  t.mock.method(performance, 'now', () => time)
  const frames = new Set()
  const mocks = {
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame: (cb) => {
      frames.add(cb)
      return cb
    },
    cancelAnimationFrame: (cb) => frames.delete(cb),
    matchMedia: () => ({ matches: false }),
  }
  for (const [key, value] of Object.entries(mocks)) {
    const old = globalThis[key]
    globalThis[key] = value
    t.after(() => (old === undefined ? delete globalThis[key] : (globalThis[key] = old)))
  }
  const make = (x, revision, activeId) =>
    layoutField({
      engineVersion: 2,
      revision,
      activeId,
      branches: ['甲馆', '乙馆'].map((id) => ({
        id,
        label: id,
        groups: [{ items: [{ id: id + '0', text: '周六试展' }] }],
      })),
      placements: { 甲馆: { x, y: 0, side: 1 }, 乙馆: { x: 4900, y: 0, side: 1 } },
      bridge: { from: '甲馆', to: '乙馆', focus: '甲馆0', label: '对照' },
    })
  const root = { clientWidth: 1440, clientHeight: 900, style: {}, removeEventListener() {} }
  const layer = { style: { setProperty() {} }, dataset: {}, querySelectorAll: () => [] }
  const painted = []
  const api = fieldController(
    root,
    layer,
    {},
    { interactive: false, onCamera: (frame) => painted.push(frame) },
  )
  try {
    api.update(make(0, 1, '甲馆0'), null, true)
    api.update(make(-3000, 2, '甲馆0'), null, true)
    const screenX = ({ world, view, scale }) => (world.byId.get('甲馆0').x - view.x) * scale
    assert.equal(screenX(painted[1]), screenX(painted[0]))
    assert.ok(painted[1].settled)
    assert.ok(painted[1].scale * painted[1].world.byId.get('甲馆0').font >= 1440 / 52)
    api.update(make(-3000, 3, '乙馆0'), null, true)
    for (let i = 0; frames.size && i < 110; i++) {
      time += 1000 / 60
      for (const cb of [...frames]) {
        frames.delete(cb)
        cb(time)
      }
    }
    assert.ok(painted.length > 30)
    assert.ok(painted.at(-1).settled)
    for (let i = 1; i < painted.length; i++) {
      const ratio = painted[i].scale / painted[i - 1].scale
      assert.ok(Math.max(ratio, 1 / ratio) < 1.061)
    }
  } finally {
    api.destroy()
  }
})

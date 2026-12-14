import React from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { InfiniteStage } from '../../src/InfiniteStage.jsx'
import { placeCores } from '../../src/fieldLayout.js'
const screen = document.getElementById('wall')
const ctx = screen.getContext('2d', { alpha: false })
ctx.translate(0, -1080)
const app = createRoot(document.getElementById('projection'))
const api = React.createRef()
const photos = new Map()
let slots
function update(graph) {
  slots = placeCores(graph, slots)
  const displayed = {
    ...graph,
    slots,
    branches: graph.branches.map((b) => ({
      ...b,
      groups: b.groups.map((g) => ({
        ...g,
        items: g.items.map((n) => (n.image ? { ...n, image: photos.get(n.image) } : n)),
      })),
    })),
  }
  flushSync(() =>
    app.render(
      React.createElement(InfiniteStage, { graph: displayed, view: null, apiRef: api, motion: true }),
    ),
  )
}
const pad = (v) => String(Math.floor(v)).padStart(2, '0')
const stamp = (s) => pad(s / 60) + ':' + pad(s % 60)
let changed = true,
  lastTime = -1,
  since = 0,
  lastSecond = -1
let current = { text: '', status: '正在听写', action: '等待第一句完整的话', art: '', n: 0 }

window.eventOnWall = async (data) => {
  if (data.photo) {
    const img = new Image()
    img.src = data.photo.url
    await img.decode()
    photos.set(data.photo.key, img.src)
  }
  if (data.graph) {
    update(data.graph)
    since = performance.now()
  }
  if (data.info) Object.assign(current, data.info)
  changed = true
  return {
    nodes: api.current?.current.world?.nodes.length,
    x: api.current?.current.view?.x,
    k: api.current?.current.view?.k,
  }
}
function label(t, x, y, px, color, weight = 500, w = 1800) {
  ctx.font = weight + ' ' + px + 'px "PingFang SC","Microsoft YaHei",sans-serif'
  ctx.fillStyle = color
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText(t, x, y, w)
}
function dot(x, y, r, c) {
  ctx.fillStyle = c
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}
function bar(x, y, w, h, col) {
  ctx.fillStyle = col
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, h / 2)
  ctx.fill()
}
window.take = (t, levels, force = false) => {
  const now = performance.now()
  const moving = now - since < 1460
  const second = Math.floor(t)
  if (!force && !changed && second === lastSecond && !moving && t - lastTime < 0.2) return
  if (!force && !changed && t - lastTime < 0.037) return
  changed = false
  lastTime = t
  lastSecond = second
  const live = current
  ctx.fillStyle = '#132d2b'
  ctx.fillRect(0, 1080, 1920, 160)
  ctx.fillStyle = '#29433f'
  ctx.fillRect(245, 1109, 2, 102)
  dot(53, 1132, 7, '#a4e8ba')
  label(stamp(t), 78, 1131, 34, '#fafaf2', 600, 122)
  if (live.replay) label('离线复盘', 76, 1190, 24, '#89ceae', 500, 148)
  else
    for (let i = 0; i < 21; i++) {
      const height = Math.max(3, Math.min(30, levels[i] * 36))
      bar(46 + i * 7.4, 1187 - height / 2, 4.4, height, '#89ceae')
    }
  label(live.status, 282, 1130, 23, '#a9d9c4', 600, 157)
  let phrase = live.text || '正在接收演讲声音…'
  if (phrase.length > 53) phrase = '…' + phrase.slice(-52)
  label(phrase, 468, 1129, 30, '#f6f9ee', 550, 1408)
  label(live.replay ? '当前画布' : '画布变化', 282, 1190, 23, '#e8c080', 600)
  label(live.action, 468, 1189, 26, '#f5dfbb', 530, live.art ? 990 : 1370)
  if (live.art) label(live.art, 1495, 1189, 22, '#a4d5cc', 550, 371)
  return true
}

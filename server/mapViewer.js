import { connectMap, isFormulaTree } from './mapProtocol.js'

const get = (id) => document.getElementById(id)
const pane = get('pane'),
  world = get('world'),
  footer = document.querySelector('footer')
const detail = get('detail'),
  contents = get('contents'),
  follow = get('follow')
const statuses = {
  connecting: '正在连接',
  live: '同步中',
  blackout: '暂停展示',
  ended: '分享已结束',
  offline: '正在重连',
  full: '人数已满',
  code: '请输入入场码',
  invalid: '入场码有误',
}
const messages = {
  connecting: '正在获取现场画布…',
  blackout: '讲者暂未展示内容',
  ended: '本场浏览已结束',
  offline: '连接中断，正在重新获取画布',
  full: '本场浏览已满，稍后自动重试',
  code: '请输入讲者提供的六位入场码',
  invalid: '请核对入场码后重试',
}
const clamp = (n, min, max) => Math.max(min, Math.min(max, n))
const points = new Map()
let map = null,
  items = new Map(),
  selected = '',
  mode = 'follow',
  view = { x: 0, y: 0, k: 1 },
  pin,
  added = 0,
  activeTap
const button = (text, action) => {
  const b = document.createElement('button')
  b.textContent = text
  b.onclick = action
  return b
}
function el(parent, tag, text, cls) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text) node.textContent = text
  parent.append(node)
  return node
}
function link(parent, href, label) {
  if (!href || !label) return
  const url = new URL(href)
  if (url.protocol !== 'https:' || url.username || url.password) return
  const a = el(parent, 'a', label + ' ↗')
  a.href = url.href
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
}
function where(p) {
  const box = pane.getBoundingClientRect()
  return { x: p.clientX - box.left, y: p.clientY - box.top }
}
function paint() {
  const { x, y, k } = view
  world.style.transform =
    'translate(' +
    (pane.clientWidth / 2 - x * k) +
    'px,' +
    (pane.clientHeight / 2 - y * k) +
    'px) scale(' +
    k +
    ')'
  world.classList.toggle('distant', k < 0.31)
}
function fit(nodes, limit = 1.45) {
  if (!nodes.length || !pane.clientWidth || !pane.clientHeight) return
  const x = Math.min(...nodes.map((n) => n.x - n.w / 2)),
    right = Math.max(...nodes.map((n) => n.x + n.w / 2))
  const y = Math.min(...nodes.map((n) => n.y - n.h / 2)),
    bottom = Math.max(...nodes.map((n) => n.y + n.h / 2))
  view = {
    x: (x + right) / 2,
    y: (y + bottom) / 2,
    k: Math.min(limit, (0.82 * pane.clientWidth) / (right - x), (0.81 * pane.clientHeight) / (bottom - y)),
  }
}
function centre() {
  if (!map) return
  if (mode === 'all') fit(map.nodes)
  if (mode === 'follow') {
    const active = items.get(map.focus)
    if (active) {
      const neighbours = map.links
        .filter((l) => l.from === active.id || l.to === active.id)
        .map((l) => items.get(l.to === active.id ? l.from : l.to))
        .filter(Boolean)
        .sort(
          (a, b) => Math.hypot(a.x - active.x, a.y - active.y) - Math.hypot(b.x - active.x, b.y - active.y),
        )
      fit([active, ...neighbours.slice(0, 2)], 1.1)
      if (view.k < 0.43) fit([active], 0.95)
    } else fit(map.nodes)
  }
  if (mode === 'point' && items.has(selected)) fit([items.get(selected)], 1.05)
  paint()
}
function controls() {
  if (!map) return
  const tracking = mode === 'follow'
  follow.disabled = tracking
  follow.textContent = tracking ? '正在跟随现场' : '回到现场' + (added > 0 ? ' · ' + added + ' 处新进展' : '')
  get('status').textContent = tracking ? '现场同步' : '自由浏览'
  get('overview').setAttribute('aria-pressed', String(mode === 'all'))
  for (const b of world.querySelectorAll('button')) {
    b.classList.toggle('active', tracking && b.dataset.id === map.focus)
    b.classList.toggle('selected', selected === b.dataset.id)
    b.setAttribute('aria-pressed', String(selected === b.dataset.id))
  }
}
function card(parent, item) {
  const box = el(parent, 'article')
  el(box, 'div', '系统补充 · ' + (item.icon === 'campus' ? '机构' : '术语'), 'tag')
  el(box, 'h3', item.name)
  if (item.fullName) el(box, 'div', item.fullName, 'tag')
  if (item.detail) el(box, 'p', item.detail)
  if (item.example) el(box, 'p', item.example)
  link(box, item.href, item.source)
  if (item.image) {
    const img = el(box, 'img')
    img.alt = item.name
    img.src = item.image
  }
  if (item.imageSource) {
    el(box, 'br')
    link(box, item.imageSource, item.credit)
    if (item.licenseUrl) {
      el(box, 'br')
      link(box, item.licenseUrl, '图片许可')
    }
  }
}
function notation(el, n, width) {
  if (!n.notation || !window.MathMLElement || !isFormulaTree(n.notation)) return
  const element = (tag) => document.createElementNS('http://www.w3.org/1998/Math/MathML', tag)
  function draw([tag, ...args]) {
    const node = element(tag)
    for (const v of args) node.append(typeof v === 'string' ? document.createTextNode(v) : draw(v))
    return node
  }
  const equation = element('math')
  equation.setAttribute('display', 'block')
  equation.append(draw(n.notation))
  el.setAttribute('aria-label', n.formula)
  el.classList.add('typeset')
  el.replaceChildren(equation)
  if (width) {
    const factor = Math.min(1, (width - 54) / equation.scrollWidth, (n.h - 44) / equation.scrollHeight)
    const size = Math.floor(parseFloat(getComputedStyle(el).fontSize) * factor)
    if (size < 22) {
      el.classList.remove('typeset')
      el.textContent = n.label
    } else el.style.fontSize = size + 'px'
  }
}
function info(same = false) {
  const n = items.get(selected)
  const scroll = same ? detail.scrollTop : 0
  detail.hidden = !n
  contents.replaceChildren()
  if (!n) return
  el(contents, 'span', n.formula ? '讲者公式' : n.core ? '主题' : '现场要点', 'tag')
  const title = el(contents, 'h2', n.formula || n.label, n.formula ? 'math' : '')
  notation(title, n)
  if (n.detail) el(contents, 'p', n.detail)
  for (const c of n.resources || []) card(contents, c)
  const related = map.links.filter((l) => l.from === n.id || l.to === n.id)
  if (related.length) {
    const box = el(contents, 'article')
    el(box, 'div', '图中关系', 'tag')
    for (const l of related) {
      const other = items.get(l.from === n.id ? l.to : l.from)
      if (!other) continue
      const arrow = l.kind === 'reference' ? '' : l.from === n.id ? '→ ' : '← '
      const b = button(arrow + (l.label ? l.label + ' · ' : '') + other.label, () =>
        pick(other.id),
      )
      b.className = 'near'
      box.append(b)
    }
  }
  detail.scrollTop = scroll
}
function pick(id) {
  if (!items.has(id)) return
  selected = id
  mode = 'point'
  info()
  controls()
  centre()
}
function selectMode(next) {
  mode = next
  selected = ''
  if (mode === 'follow') added = 0
  info()
  controls()
  centre()
}
function zoom(mult, anchor = { x: pane.clientWidth / 2, y: pane.clientHeight / 2 }) {
  if (!map) return
  const k = clamp(view.k * mult, Math.min(view.k, 0.02), 4)
  view.x += (anchor.x - pane.clientWidth / 2) * (1 / view.k - 1 / k)
  view.y += (anchor.y - pane.clientHeight / 2) * (1 / view.k - 1 / k)
  view.k = k
  mode = 'manual'
  paint()
  controls()
}
function draw() {
  world.replaceChildren()
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('aria-hidden', 'true')
  world.append(svg)
  for (const edge of map.links) {
    const a = items.get(edge.from),
      b = items.get(edge.to)
    if (!a || !b) continue
    const line = document.createElementNS(ns, 'path')
    line.setAttribute('class', 'wire ' + edge.kind)
    const cx = (a.x + b.x) / 2,
      cy = (a.y + b.y) / 2
    line.setAttribute(
      'd',
      'M ' + a.x + ' ' + a.y + ' C ' + cx + ' ' + a.y + ' ' + cx + ' ' + b.y + ' ' + b.x + ' ' + b.y,
    )
    svg.append(line)
    if (
      edge.label &&
      (Math.abs(a.x - b.x) > (a.w + b.w) / 2 + 60 || Math.abs(a.y - b.y) > (a.h + b.h) / 2 + 45)
    ) {
      const label = document.createElementNS(ns, 'text')
      label.setAttribute('x', cx)
      label.setAttribute('y', cy + 5)
      label.textContent = edge.label
      svg.append(label)
    }
  }
  for (const n of map.nodes) {
    const b = button('', (e) => {
      if (e.detail === 0) pick(n.id)
    })
    const cards = n.resources || []
    b.className =
      (n.core ? 'core ' : '') + (n.id === map.focus ? 'live ' : '') + (cards.length ? 'has-note' : '')
    b.dataset.id = n.id
    b.setAttribute(
      'aria-label',
      n.label + (cards.length ? ' · ' + cards.map((c) => c.name).join('、') + '补充资料' : ''),
    )
    const size = clamp(Math.min(n.w * 0.13, n.h * 0.33), 24, 47)
    const chip = cards.length && n.h >= 108
    Object.assign(b.style, {
      left: n.x - n.w / 2 + 'px',
      top: n.y - n.h / 2 + 'px',
      width: n.w + 'px',
      height: n.h + 'px',
      fontSize: size + 'px',
    })
    if (chip) el(b, 'small', cards.map((c) => c.name).join(' · ') + '   ↗')
    const label = el(b, 'span', n.label, 'label')
    label.style.webkitLineClamp = Math.max(1, Math.floor((n.h - 14 - (chip ? 36 : 0)) / (size * 1.32)))
    world.append(b)
    notation(label, n, n.w)
  }
  controls()
}
function receive(next, version, ack) {
  const before = items.get(selected),
    old = map
  map = next
  pane.hidden = footer.hidden = get('zoom').hidden = !map
  get('empty').hidden = !!map
  get('title').textContent = map?.title || '现场画布'
  if (!map) {
    world.replaceChildren()
    contents.replaceChildren()
    detail.hidden = true
    items.clear()
    points.clear()
    selected = ''
    added = 0
    mode = 'follow'
    activeTap = null
    return
  }
  items = new Map(map.nodes.map((n) => [n.id, n]))
  if (old && mode !== 'follow' && old.focus !== map.focus) added++
  if (selected && !items.has(selected)) {
    selected = ''
    mode = 'manual'
  }
  const after = items.get(selected)
  if (mode === 'manual' && before && after) {
    view.x += after.x - before.x
    view.y += after.y - before.y
  }
  draw()
  info(!!before && !!after)
  centre()
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (document.visibilityState === 'visible' && map === next) ack?.()
    }),
  )
}
get('close').onclick = () => selectMode('manual')
get('overview').onclick = () => selectMode('all')
follow.onclick = () => selectMode('follow')
get('zoom').firstElementChild.onclick = () => zoom(1.42)
get('zoom').lastElementChild.onclick = () => zoom(1 / 1.42)
pane.onwheel = (e) => {
  e.preventDefault()
  zoom(Math.exp(clamp(-e.deltaY * 0.002, -0.45, 0.45)), where(e))
}
pane.onpointerdown = (e) => {
  if (e.button !== 0) return
  const point = where(e)
  points.set(e.pointerId, point)
  pane.setPointerCapture(e.pointerId)
  activeTap = points.size === 1 ? { ...point, id: e.target.closest('button')?.dataset.id } : null
}
pane.onpointermove = (e) => {
  const prev = points.get(e.pointerId)
  if (!prev) return
  const point = where(e)
  if (activeTap && Math.hypot(point.x - activeTap.x, point.y - activeTap.y) < 6) return
  activeTap = null
  const second = Array.from(points).find(([id]) => id !== e.pointerId)?.[1]
  if (second) {
    const ratio =
      Math.hypot(point.x - second.x, point.y - second.y) /
      Math.max(1, Math.hypot(prev.x - second.x, prev.y - second.y))
    zoom(clamp(ratio, 0.6, 1.6), second)
  } else {
    view.x -= (point.x - prev.x) / view.k
    view.y -= (point.y - prev.y) / view.k
    if (mode !== 'manual') {
      mode = 'manual'
      controls()
    }
    paint()
  }
  points.set(e.pointerId, point)
}
pane.onpointerup = (e) => {
  points.delete(e.pointerId)
  if (activeTap?.id) pick(activeTap.id)
  activeTap = null
}
pane.onpointercancel = pane.onlostpointercapture = (e) => {
  points.delete(e.pointerId)
  activeTap = null
}
new ResizeObserver(centre).observe(pane)
get('unlock').onsubmit = (e) => {
  e.preventDefault()
  pin?.(get('pin').value)
  get('pin').value = ''
}
connectMap({
  onMap: receive,
  onStatus(status) {
    const live = status === 'live'
    get('status').dataset.live = live
    get('status').textContent = statuses[status] || ''
    get('notice').textContent = messages[status] || ''
    get('unlock').hidden = !['code', 'invalid'].includes(status)
    if (live) controls()
  },
  onCode(submit) {
    pin = submit
    get('pin').focus()
  },
})

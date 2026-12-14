import { useLayoutEffect, useRef } from 'react'
import { ease, flow, pigment } from './pigment.js'
import './artMist.css'

// Only the five built-in SVGs are serialized. User artwork is drawn from
// the already-loaded image element. No external renderer is involved.
function shelfImage(el) {
  const img = new Image()
  if (el instanceof HTMLImageElement) {
    img.src = el.src
    return img
  }
  const svg = el.cloneNode(true)
  const style = getComputedStyle(el)
  svg.setAttribute('width', 288)
  svg.setAttribute('height', 160)
  svg.setAttribute('stroke', style.stroke)
  svg.setAttribute('stroke-width', style.strokeWidth)
  const xml = new XMLSerializer()
    .serializeToString(svg)
    .replace(/var\((--ss-[a-z]+)\)/g, (_, name) => style.getPropertyValue(name).trim())
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml)
  return img
}

// Preserve the old paper separately from the paint. The new live button
// stays interactive and owns the only accessible copy of the illustration.
function paper(frame) {
  const style = getComputedStyle(frame)
  const old = document.createElement('div')
  old.className = 'art-paper'
  old.setAttribute('aria-hidden', 'true')
  for (const key of ['border', 'borderRadius', 'background', 'boxShadow']) old.style[key] = style[key]
  const badge = frame.querySelector('i')
  if (badge) {
    const check = badge.cloneNode(true)
    check.style.background = getComputedStyle(badge).background
    old.append(check)
  }
  return old
}

function plate(el, shelf) {
  const frame = el.parentElement
  const svg = el instanceof SVGElement
  const card = !shelf && frame.matches('.node.hero, .node.photo')
  const w = shelf || card ? frame.clientWidth : el.offsetWidth
  const h = shelf || card ? frame.clientHeight : el.offsetHeight
  const style = getComputedStyle(el)
  const outlined = style.borderTopWidth !== '0px' || style.outlineStyle !== 'none'
  return {
    el,
    frame,
    w,
    h,
    card,
    rim: shelf || card ? frame : outlined ? el : null,
    img: shelf ? shelfImage(el) : el,
    fit: svg ? 'contain' : style.objectFit,
    scale: shelf && !svg ? 0.8 : 1,
    filter: style.filter,
    ink: el.classList.contains('ss-print'),
    rotate: shelf && svg && !!el.closest('.ss-theme-sketch'),
    paper: shelf ? paper(frame) : null,
  }
}

function print(ctx, photo, w, h) {
  const { img, fit, scale, rotate } = photo
  if (!img.naturalWidth) return
  let sw = w * scale,
    sh = h * scale
  if (fit === 'cover' || fit === 'contain') {
    const k = (fit === 'cover' ? Math.max : Math.min)(sw / img.naturalWidth, sh / img.naturalHeight)
    sw = k * img.naturalWidth
    sh = k * img.naturalHeight
  }
  ctx.save()
  ctx.translate(w / 2, h / 2)
  if (rotate) ctx.rotate(-Math.PI / 60)
  ctx.drawImage(img, -sw / 2, -sh / 2, sw, sh)
  ctx.restore()
}

// Feed the real hand-drawn path or CSS corners into the same flow as the
// print. The padded field lets pigment approach the edge from both sides.
function drawRim(ink, rim, w, h) {
  const box = getComputedStyle(rim)
  const pen = rim.querySelector('.sketch-frame')
  const color = pen
    ? getComputedStyle(pen).stroke
    : box.outlineStyle !== 'none'
      ? box.outlineColor
      : box.borderTopColor
  const path = new Path2D(pen?.querySelector('path[stroke-width]')?.getAttribute('d') || '')
  if (!pen) {
    const radius = (v, side) => parseFloat(v) * (v.endsWith('%') ? side / 100 : 1)
    const corners = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((corner) => {
      const [x, y = x] = box['border' + corner + 'Radius'].split(' ')
      return { x: radius(x, w), y: radius(y, h) }
    })
    path.roundRect(-0.5, -0.5, w + 1, h + 1, corners)
  }
  ink.save()
  ink.strokeStyle = box.getPropertyValue('--ss-blue').trim() || color
  ink.globalAlpha = 0.52
  ink.lineWidth = 3.6
  ink.stroke(path)
  ink.strokeStyle = color
  ink.globalAlpha = 0.8
  ink.lineWidth = 1.35
  ink.stroke(path)
  ink.restore()
  return ink.getImageData(0, 0, ink.canvas.width, ink.canvas.height).data
}

// A low-resolution pigment field and a few sharp grains share one clock.
// Only the final DOM image supplies the fine detail and original CSS filters.
function drawing(photo, index, budget, pad) {
  const { w, h } = photo
  const width = w + 2 * pad
  const height = h + 2 * pad
  const scale = Math.min(1.5, Math.sqrt(budget / (width * height)))
  const field = document.createElement('canvas')
  const fw = (field.width = Math.round(width * scale))
  const fh = (field.height = Math.round(height * scale))
  const ink = field.getContext('2d', { willReadFrequently: true })
  ink.save()
  ink.scale(fw / width, fh / height)
  ink.translate(pad, pad)
  const contour = photo.rim && drawRim(ink, photo.rim, w, h)
  const { el, card } = photo
  const iw = card ? el.offsetWidth : w
  const ih = card ? el.offsetHeight : h
  if (card) ink.translate(el.offsetLeft, el.offsetTop)
  ink.beginPath()
  ink.rect(0, 0, iw, ih)
  ink.clip()
  print(ink, photo, iw, ih)
  ink.restore()
  const image = ink.getImageData(0, 0, fw, fh)
  const points = pigment(image.data, fw, fh, index)
  ink.putImageData(image, 0, 0)
  // Build a small mip level once. Blurring the premultiplied picture
  // prevents the paper's white pixels from leaking into the vapour.
  const mip = document.createElement('canvas')
  mip.width = Math.max(5, Math.round(fw / 12))
  mip.height = Math.max(5, Math.round(fh / 12))
  mip.getContext('2d').drawImage(field, 0, 0, mip.width, mip.height)
  ink.clearRect(0, 0, fw, fh)
  ink.drawImage(mip, 0, 0, fw, fh)
  const mist = ink.getImageData(0, 0, fw, fh).data
  const size = Math.max(0.76, Math.min(1.65, w / 190))
  return (ctx, t) => {
    const amount = ease(0.01, 0.28, t) * (1 - ease(0.53, 0.88, t))
    if (!amount) return
    flow(mist, fw, fh, index, t, image.data, Math.min(fw, fh) * 0.12, contour)
    ink.putImageData(image, 0, 0)
    ctx.globalAlpha = 0.86 * amount
    ctx.drawImage(field, -pad, -pad, width, height)
    for (const p of points) {
      const scatter = 1 - ease(0.08 + p.delay, 0.68 + p.delay, t)
      const angle = scatter * 3.55 + index * 2.4 + p.wind
      const c = Math.cos(angle),
        s = Math.sin(angle)
      const x = width * p.x - pad + scatter * w * (p.wind * c - p.drift * s) * 0.55
      const y = height * p.y - pad + scatter * h * (p.wind * s + p.drift * c) * 0.84
      const edge = pad + Math.min(x, w - x, y, h - y)
      if (edge <= 0) continue
      ctx.globalAlpha = 0.84 * amount * ease(0, pad || 6, edge)
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(x, y, p.radius * size, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

function reveal(photo, old, index, shelf, delay, budget) {
  const { el, frame, img, w, h, card } = photo
  const target = shelf ? frame : el
  const parent = target.parentElement
  const pad = photo.rim ? Math.min(20, Math.ceil(w * 0.075)) : 0
  const width = w + 2 * pad
  const height = h + 2 * pad
  const canvas = document.createElement('canvas')
  canvas.className = 'art-mist'
  canvas.setAttribute('aria-hidden', 'true')
  const ratio = Math.min(2, devicePixelRatio || 1, 640 / w, 480 / h)
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  Object.assign(canvas.style, {
    width: width + 'px',
    height: height + 'px',
    left: (shelf ? frame.clientLeft : card ? 0 : el.offsetLeft) - pad + 'px',
    top: (shelf ? frame.clientTop : card ? 0 : el.offsetTop) - pad + 'px',
  })
  if (!shelf && !card) canvas.style.rotate = getComputedStyle(el).rotate
  if (card) {
    canvas.style.setProperty('--photo-end', pad + el.offsetTop + el.offsetHeight + 'px')
    canvas.style.setProperty('--bleed', pad + 'px')
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.scale(ratio, ratio)
  ctx.translate(pad, pad)
  target.setAttribute('data-gathering', '')
  const surround =
    card || frame.matches('.focus-sheet.with-photo') ? frame : index === 0 && el.closest('.vl-display')
  if (surround) surround.setAttribute('data-mist-rim', '')
  const leaving = old?.paper
  const from = Number(leaving?.style.opacity || 1)
  if (leaving) parent.append(leaving)
  parent.append(canvas)
  let paint,
    opacity = 0
  const prepare = () => {
    if (!canvas.isConnected) return
    try {
      paint = drawing(photo, index, budget, pad)
    } catch {
      /* Cross-origin images use the soft reveal alone. */
    }
  }
  if (img.complete && img.naturalWidth) prepare()
  else img.decode().then(prepare, () => {})
  const duration = shelf ? 1150 : 980
  function draw(ms) {
    const t = Math.max(0, (ms - delay) / duration)
    ctx.clearRect(-pad, -pad, width, height)
    if (old?.ink) canvas.style.mixBlendMode = t < 0.25 ? 'multiply' : 'normal'
    if (old && t < 0.32) {
      const fade = ease(0, 0.32, t)
      ctx.globalAlpha = 1 - fade
      ctx.filter = (old.filter === 'none' ? '' : old.filter + ' ') + 'blur(' + fade * 5 + 'px)'
      if (old.snapshot) ctx.drawImage(old.snapshot, -pad, -pad, width, height)
      else print(ctx, old, w, h)
      ctx.filter = 'none'
      leaving.style.opacity = from * (1 - fade)
      leaving.style.filter = 'blur(' + (1 - from * (1 - fade)) * 5 + 'px)'
    } else if (leaving) leaving.style.opacity = 0
    paint?.(ctx, t)
    opacity = ease(0.43, 0.9, t)
    target.style.setProperty('--resolved', opacity)
    if (surround) surround.style.setProperty('--rim-alpha', ease(0.34, 0.88, t))
    return t < 1
  }
  draw(0)
  return {
    draw,
    el,
    dispose(interrupted = false) {
      // A new selection can arrive before this one has settled. Continue
      // from what was visible, never flash the intermediate finished icon.
      if (shelf && interrupted && opacity < 1) {
        if (opacity > 0) {
          ctx.globalAlpha = opacity
          ctx.filter = 'blur(' + (1 - opacity) * 5 + 'px)'
          print(ctx, photo, w, h)
        }
        if (leaving && Number(leaving.style.opacity) > opacity) photo.paper = leaving
        else {
          photo.paper.style.opacity = opacity
          photo.paper.style.filter = 'blur(' + (1 - opacity) * 5 + 'px)'
        }
        photo.snapshot = canvas
        photo.filter = 'none'
        photo.ink = canvas.style.mixBlendMode === 'multiply'
      }
      canvas.remove()
      leaving?.remove()
      target.removeAttribute('data-gathering')
      target.style.removeProperty('--resolved')
      if (surround) {
        surround.removeAttribute('data-mist-rim')
        surround.style.removeProperty('--rim-alpha')
      }
    },
  }
}

export function useArtMist(root, change, motion, { selection, topic } = {}) {
  const shelf = selection != null
  const previous = useRef(null)
  // Selecting a different scene changes the check mark, shadow and stroke
  // but must not restart a style transition already in flight.
  useLayoutEffect(() => {
    for (const shot of previous.current?.shots || []) shot.paper = paper(shot.frame)
  }, [selection])
  useLayoutEffect(() => {
    const host = root.current
    const last = previous.current
    previous.current = { change, topic }
    const incoming = topic && topic !== last?.topic
    if (!host || motion === false || (!shelf && !incoming && (!last || change === last.change))) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (reduce.matches || document.hidden) return
    const selector = shelf
      ? 'button > span > :is(svg,img)'
      : incoming
        ? '.node:not(.blurred) img'
        : '.node:not(.blurred) img, .focus-sheet img, .sf-inner img, .vl-prints img, .vl-portraits img'
    const bounds = host.getBoundingClientRect()
    const shots = Array.from(host.querySelectorAll(selector))
      .filter((el) => {
        const r = el.getBoundingClientRect()
        // The target can still be outside the viewport at the start of a camera move.
        if (incoming) return el.offsetWidth > 8 && el.offsetHeight > 8
        return (
          r.width > 8 &&
          r.height > 8 &&
          r.bottom > bounds.top &&
          r.top < bounds.bottom &&
          r.right > bounds.left &&
          r.left < bounds.right
        )
      })
      .slice(0, 16)
      .map((el) => plate(el, shelf))
    if (shelf) previous.current.shots = shots
    if ((!incoming && (!last || change === last.change)) || !shots.length) return
    const interval = shelf ? 96 : Math.min(88, 410 / shots.length)
    const budget = Math.min(44000, Math.floor(85000 / shots.length))
    const active = shots
      .map((shot, i) => {
        const arrival = incoming && parseFloat(shot.el.closest('.node').style.getPropertyValue('--arrival'))
        const delay = arrival ? Math.max(0, arrival - 265) : i * interval
        return reveal(shot, last?.shots?.[i], i, shelf, delay, budget)
      })
      .filter(Boolean)
    let frame
    const start = performance.now()
    function stop(interrupted = false) {
      cancelAnimationFrame(frame)
      for (const a of active) a.dispose(interrupted === true)
      active.length = 0
      reduce.removeEventListener('change', stop)
      document.removeEventListener('visibilitychange', stop)
      window.removeEventListener('resize', stop)
    }
    function tick(now) {
      for (let i = active.length - 1; i >= 0; i--) {
        const a = active[i]
        if (!a.el.isConnected || !a.draw(now - start)) {
          a.dispose()
          active.splice(i, 1)
        }
      }
      if (active.length) frame = requestAnimationFrame(tick)
      else stop()
    }
    reduce.addEventListener('change', stop)
    document.addEventListener('visibilitychange', stop)
    window.addEventListener('resize', stop)
    frame = requestAnimationFrame(tick)
    return () => stop(host.isConnected)
  }, [root, change, motion, shelf, topic])
}

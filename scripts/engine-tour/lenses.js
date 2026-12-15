import { work } from './content.mjs'
// Only position *existing* public point IDs. The controller still owns pan,
// zoom, reading levels, frame selection, keyboard focus and export.
export function guideLayout(ids) {
  return (world, w, h, mode) => {
    const boxes = [],
      edges = []
    const narrow = w < 700 && w < h * 1.28
    const unit = Math.max(11, Math.min(18, w / 85, h / 30))
    const mid = (x, y) => ({ x: x * w - w / 2, y: y * h - h / 2 })
    const push = (id, role, x, y, width, height, font, drawing = 0, ordinal) => {
      if (!world.byId.has(id)) throw Error('缺失公开节点 ' + id)
      boxes.push({ id, role, ...mid(x, y), w: width, h: height, font, drawing, ordinal })
    }
    const edge = (label, coords, cx, cy, font = unit) => {
      const p = mid(cx, cy)
      edges.push({
        label,
        directed: true,
        font,
        points: coords.map((c) => mid(...c)),
        caption: { ...p, w: label ? (label.length + 0.76) * font : 0, h: font * 1.45 },
      })
    }
    const title = (k, x, y, width, art, sz, sub = true) => {
      const node = ids[k]
      const sh = sub ? Math.max(w < 355 ? 12 : 14, sz * 0.62) * 1.68 : 0
      const hh = art + sz * 1.69
      push(node.hub, 'landmark', x, y - sh / 2 / h, width, hh, sz, art)
      if (sub) push(node.points[0], 'summary', x, y + hh / 2 / h, width, sh, sh / 1.68)
    }
    if (mode.audit) {
      const points = ids.relation.points.slice(6)
      const f = Math.min(Math.max(13, w / 27), Math.max(13, h / 15), 34)
      const small = h < 380
      const z = small ? 0.145 : 0.12
      const xx = [0.167, 0.5, 0.833]
      const text = (i, x, y, size, role, span = 0.328) =>
        push(points[i], role, x, y, w * span, size * 1.85, size)
      text(0, 0.5, 0.1, f * 1.33, 'result', 0.8)
      text(1, 0.5, 0.45, f * 1.16, 'result', 0.317)
      text(2, xx[0], 0.45, f * 0.83, 'issue')
      text(3, xx[2], 0.45, f * 0.83, 'issue')
      for (const x of xx) {
        edge(
          '',
          [
            [0.5, 0.1 + z * 0.68],
            [0.5, 0.274],
            [x, 0.274],
            [x, 0.45 - z * 0.52],
          ],
          0.5,
          0.274,
        )
        edge(
          '',
          [
            [0.5, 0.45 + z * 0.6],
            [0.5, 0.618],
            [x, 0.618],
            [x, 0.795 - z * 0.55],
          ],
          0.5,
          0.618,
        )
      }
      for (let i = 0; i < 3; i++) text(4 + i, xx[i], 0.795, f * 0.8, i === 2 ? 'summary' : 'landmark')
    } else if (mode.part) {
      const key = mode.part,
        m = ids[key]
      const f = Math.max(14, Math.min(33, w / 20, h / 17))
      const s = Math.max(20, Math.min(w / 10, h / 12, 51))
      const art = Math.min(w * 0.32, h * 0.23, 177)
      const side = Math.min(w * 0.9, f * 18)
      title(key, 0.5, 0.28, w * 0.94, art, s)
      for (let i = 0; i < 3; i++)
        push(m.points[i + 1], 'line', 0.5, 0.59 + 0.135 * i, side, h * 0.121, f, 0, String(i + 1))
    } else if (mode.route) {
      for (const [i, key] of work.entries()) {
        const m = ids[key]
        if (narrow) {
          const cy = 0.178 + i * 0.322
          const f = Math.min(w / 21, h / 31, 23)
          title(key, 0.201, cy, 0.38 * w, Math.min(h * 0.156, w * 0.138), f * 1.25, false)
          push(m.points[4], 'issue', 0.698, cy - 0.043, w * 0.548, 0.09 * h, f * 0.92)
          push(m.points[5], 'fix', 0.698, cy + 0.039, w * 0.548, 0.12 * h, f)
          if (i < 2)
            edge(
              '',
              [
                [0.235, cy + 0.105],
                [0.235, cy + 0.209],
              ],
              0.235,
              cy + 0.153,
            )
        } else {
          const x = 0.168 + i * 0.332
          const f = Math.max(13, Math.min(w / 51, h / 17, 33))
          title(key, x, 0.34, 0.295 * w, Math.min(0.17 * w, h * 0.31), f * 1.31, false)
          push(m.points[4], 'issue', x, 0.603, 0.285 * w, 0.122 * h, f * 0.78)
          push(m.points[5], 'fix', x, 0.752, 0.311 * w, 0.186 * h, f)
          if (i < 2)
            edge(
              i ? '再排版' : '再连线',
              [
                [x + 0.104, 0.34],
                [x + 0.226, 0.34],
              ],
              x + 0.165,
              0.34,
            )
        }
      }
    } else if (narrow) {
      // Same fork in portrait. Leave space for the uninterrupted main path.
      let size = Math.max(14, Math.min(w / 18, h / 28, 23))
      const art = Math.min(w * 0.189, h * 0.073)
      title('voice', 0.5, 0.088, 0.75 * w, art, size)
      title('facts', 0.5, 0.277, 0.74 * w, art, size)
      title('group', 0.215, 0.486, 0.422 * w, art, size)
      title('relation', 0.785, 0.486, 0.425 * w, art, size)
      title('layout', 0.5, 0.69, 0.75 * w, art, size)
      title('audience', 0.5, 0.9, 0.8 * w, art, size)
      edge(
        '',
        [
          [0.5, 0.17],
          [0.5, 0.197],
        ],
        0.5,
        0.185,
      )
      edge(
        '先上屏',
        [
          [0.5, 0.358],
          [0.5, 0.605],
        ],
        0.5,
        0.488,
        12,
      )
      for (const x of [0.215, 0.785]) {
        edge(
          '',
          [
            [0.5, 0.365],
            [x, 0.365],
            [x, 0.4],
          ],
          x,
          0.366,
        )
        edge(
          '',
          [
            [x, 0.57],
            [x, 0.59],
            [0.5, 0.59],
            [0.5, 0.605],
          ],
          x,
          0.596,
        )
      }
      edge(
        '',
        [
          [0.5, 0.777],
          [0.5, 0.814],
        ],
        0.5,
        0.79,
      )
    } else {
      const size = Math.min(34, Math.max(16, Math.min(w / 46, h / 16.5)))
      const art = Math.min(w * 0.079, h * 0.188, 138)
      const x = [0.083, 0.294, 0.5, 0.706, 0.917]
      const width = w * 0.165
      title('voice', x[0], 0.505, width, art, size)
      title('facts', x[1], 0.505, width, art, size)
      title('group', x[2], 0.214, width * 1.27, art * 0.92, size)
      title('relation', x[2], 0.786, width * 1.27, art * 0.92, size)
      title('layout', x[3], 0.505, width, art, size)
      title('audience', x[4], 0.505, width, art, size)
      const y = 0.486
      const f = Math.max(11, Math.min(unit, w * 0.013))
      const ext = Math.min(0.076, (art * 0.9) / w)
      edge(
        '定稿',
        [
          [x[0] + ext, y],
          [x[1] - ext, y],
        ],
        0.185,
        y,
        f,
      )
      edge(
        '先显示已核实要点',
        [
          [x[1] + ext, y],
          [x[3] - ext, y],
        ],
        0.5,
        y,
        unit * 1.08,
      )
      edge(
        '取景',
        [
          [x[3] + ext, y],
          [x[4] - 0.081, y],
        ],
        0.806,
        y,
        f,
      )
      const split = 0.5 - Math.min(0.198, ((art + size * 3.4) * 0.51) / h)
      const merge = 1 - split
      const branch = (cy, sy, a, b) => {
        edge(
          a,
          [
            [x[1], sy],
            [x[1], cy],
            [0.5 - ext - 0.011, cy],
          ],
          0.351,
          cy,
          f,
        )
        edge(
          b,
          [
            [0.5 + ext + 0.011, cy],
            [x[3], cy],
            [x[3], sy],
          ],
          0.65,
          cy,
          f,
        )
      }
      branch(0.202, split, '已有小节', '调整归属')
      branch(0.777, merge, '要点与原句', '核实后连线')
    }
    return { mode: 'atlas', boxes, edges }
  }
}

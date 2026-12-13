// Portable, data-only visual language shared by the browser and image service.
// No free-form field is interpreted as CSS, HTML, an asset URL or a model instruction.
export const format = 'zhiyu.visual.v1'
export const options = {
  layout: ['editorial', 'poster', 'panel', 'folio'],
  type: ['sans', 'serif', 'hand'],
  texture: ['plain', 'grid', 'dots', 'halo', 'paper'],
  line: ['curve', 'elbow', 'dash'],
  art: ['natural', 'graphite', 'woodcut', 'cyanotype', 'gouache', 'screenprint'],
  enter: ['fade', 'rise', 'slide', 'zoom', 'none'],
  hover: ['lift', 'ring', 'none'],
  wire: ['trace', 'still'],
}
export const ranges = { radius: [0, 24], duration: [120, 700], camera: [180, 1100] }
export const colorKeys = ['page', 'surface', 'ink', 'primary', 'secondary', 'accent', 'extra']
export const colorLabels = ['背景', '卡片', '正文', '主色', '辅色', '强调', '补色']
const paths = ['layout', 'type', 'texture', 'line', 'art', 'radius']
const behaviors = ['enter', 'hover', 'wire', 'duration', 'camera']
const own = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
function fields(obj, keys, prefix = '') {
  if (!own(obj)) throw Error((prefix || '风格包') + ' 应为 JSON 对象')
  for (const key of keys) if (!Object.hasOwn(obj, key)) throw Error('缺少字段 ' + prefix + key)
  for (const key of Object.keys(obj))
    if (!keys.includes(key)) throw Error('不支持字段 ' + prefix + key.slice(0, 40))
}
function light(hex) {
  const rgb = hex
    .slice(1)
    .match(/../g)
    .map((pair) => {
      const v = parseInt(pair, 16) / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722
}
export function contrast(a, b) {
  const x = light(a),
    y = light(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
export function validateStyle(input) {
  fields(input, ['format', 'name', 'colors', ...paths, 'motion'])
  if (input.format !== format) throw Error('format 应为 ' + format)
  if (typeof input.name !== 'string' || !/^[-\p{L}\p{N} ·]{1,16}$/u.test(input.name) || !input.name.trim())
    throw Error('名称请使用 1–16 个汉字、字母、数字、空格、· 或短横线')
  fields(input.colors, colorKeys, 'colors.')
  fields(input.motion, behaviors, 'motion.')
  const colors = {}
  for (const key of colorKeys) {
    const v = input.colors[key]
    if (typeof v !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(v))
      throw Error('colors.' + key + ' 需要六位颜色，例如 #284633')
    colors[key] = v.toLowerCase()
  }
  for (const key of ['ink', 'primary', 'secondary']) {
    const min = key === 'ink' ? 4.5 : 3
    for (const bg of ['page', 'surface']) {
      const ratio = contrast(colors[key], colors[bg])
      if (ratio < min)
        throw Error(
          key + ' 与 ' + bg + ' 对比度仅 ' + ratio.toFixed(2) + '，至少需要 ' + min + '。请调整明暗。',
        )
    }
  }
  if (new Set(colorKeys.slice(3).map((k) => colors[k])).size < 4) throw Error('请让四种图表颜色彼此不同')
  const spec = { format, name: input.name.trim(), colors, motion: {} }
  for (const [keys, src, dest] of [
    [paths, input, spec],
    [behaviors, input.motion, spec.motion],
  ]) {
    for (const key of keys) {
      const v = src[key]
      if (options[key] && !options[key].includes(v)) throw Error(key + ' 只能选 ' + options[key].join(' / '))
      if (ranges[key]) {
        const [min, max] = ranges[key]
        if (!Number.isInteger(v) || v < min || v > max)
          throw Error(key + ' 必须是 ' + min + '–' + max + ' 的整数')
      }
      dest[key] = v
    }
  }
  return spec
}
export function parseStyle(text) {
  if (typeof text !== 'string' || text.length > 16384 || new TextEncoder().encode(text).length > 16384)
    throw Error('请提供 16 KB 以内的风格 JSON')
  const clean = text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1')
  let data
  try {
    data = JSON.parse(clean)
  } catch {
    throw Error('无法读取 JSON，请只粘贴完整对象，检查双引号和逗号。')
  }
  return validateStyle(data)
}
function spec(name, colors, layout, type, texture, line, art, radius, enter, hover, wire, duration, camera) {
  return validateStyle({
    format,
    name,
    colors: Object.fromEntries(colors.split(' ').map((v, i) => [colorKeys[i], '#' + v])),
    layout,
    type,
    texture,
    line,
    art,
    radius,
    motion: { enter, hover, wire, duration, camera },
  })
}
export const systems = {
  ink: spec(
    '松烟',
    'f5f3e9 fffef6 182f29 1d6652 ad4229 b78940 74866b',
    'folio',
    'serif',
    'paper',
    'curve',
    'woodcut',
    3,
    'fade',
    'ring',
    'trace',
    560,
    860,
  ),
  flare: spec(
    '日蚀',
    '191815 252320 fff5df ffa155 f4da84 ee684c bda3ff',
    'poster',
    'sans',
    'halo',
    'curve',
    'screenprint',
    10,
    'zoom',
    'lift',
    'trace',
    420,
    640,
  ),
  blue: spec(
    '蓝晒',
    '082e60 103d73 edf6ff 79e7ff f6cf75 9fafff 70d5ab',
    'panel',
    'sans',
    'grid',
    'elbow',
    'cyanotype',
    4,
    'slide',
    'ring',
    'trace',
    300,
    460,
  ),
  iris: spec(
    '花屿',
    'f5f1ff fffcff 302043 7040b0 aa366c ef995e 52b9ad',
    'editorial',
    'sans',
    'halo',
    'curve',
    'gouache',
    24,
    'rise',
    'lift',
    'trace',
    510,
    760,
  ),
  press: spec(
    '红刊',
    'fffdf7 f3f1e9 191918 cb281d 1845ae efab1c 548e82',
    'poster',
    'sans',
    'plain',
    'elbow',
    'graphite',
    0,
    'slide',
    'ring',
    'still',
    240,
    380,
  ),
}
export const specimen = spec(
  '海盐',
  'f0f7f8 ffffff 102f42 09657a 8a4345 dc9655 6595ca',
  'editorial',
  'serif',
  'dots',
  'dash',
  'natural',
  16,
  'rise',
  'lift',
  'trace',
  380,
  620,
)
// A session, an old slide, the offline player and a projector can independently
// reconstruct the appearance. Neither the name nor a private design request leaves the editor.
export function styleId(input) {
  const x = validateStyle(input)
  return [
    'zw1',
    ...colorKeys.map((k) => x.colors[k].slice(1)),
    ...paths.map((k) => x[k]),
    ...behaviors.map((k) => x.motion[k]),
  ].join('-')
}
const cache = new Map()
export function systemFor(id) {
  if (typeof id !== 'string') return
  if (Object.hasOwn(systems, id)) return systems[id]
  if (!id.startsWith('zw1-') || id.length > 164) return
  if (cache.has(id)) return cache.get(id)
  const bits = id.slice(4).split('-')
  if (bits.length !== colorKeys.length + paths.length + behaviors.length) return
  try {
    const colors = bits.splice(0, colorKeys.length).join(' ')
    const settings = bits.map((x, i) => (Object.hasOwn(ranges, [...paths, ...behaviors][i]) ? Number(x) : x))
    const data = spec('自定义', colors, ...settings)
    if (styleId(data) !== id) return
    if (cache.size >= 80) cache.delete(cache.keys().next().value)
    cache.set(id, data)
    return data
  } catch {
    return
  }
}
export function handStyle(id) {
  return id === 'sketch' || systemFor(id)?.type === 'hand'
}
const inkId = styleId(systems.ink)
export function styleTokens(id) {
  const s = systemFor(id)
  if (!s) return {}
  const { page, surface, ink, primary, secondary, accent, extra } = s.colors
  const vars = {
    '--vs-page': page,
    '--vs-card': surface,
    '--vs-ink': ink,
    '--vs-primary': primary,
    '--vs-secondary': secondary,
    '--vs-accent': accent,
    '--vs-extra': extra,
    '--vs-face':
      s.type === 'serif'
        ? '"Songti SC","STSong","Noto Serif CJK SC",serif'
        : s.type === 'hand'
          ? '"Forma Sketch","Kaiti SC",serif'
          : '-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif',
    '--vs-round': s.radius + 'px',
    '--vs-radius': s.radius / 9 + 'cqw',
    '--vs-enter': s.motion.enter === 'none' ? 'none' : 'vs-' + s.motion.enter,
    '--vs-time': s.motion.duration + 'ms',
    '--vs-camera': s.motion.camera + 'ms',
    '--ss-blue': primary,
    '--ss-green': secondary,
    '--ss-gold': accent,
    '--ss-red': extra,
    '--ss-paper': surface,
    '--ss-ink': ink,
  }
  return {
    style: vars,
    'data-visual': s.layout,
    'data-native-motion': id === 'ink' || id === inkId ? '' : undefined,
    'data-texture': s.texture,
    'data-art': s.art,
    'data-hover': s.motion.hover,
    'data-wire': s.motion.wire,
    'data-type': s.type,
  }
}
export const artStyles = {
  natural: '明亮自然的分层插画，提炼真实物体的轮廓和空间关系。',
  graphite: '单色石墨速写，黑白大关系，细排线刻画质感，主色只做小面积套印。',
  woodcut: '纸本手绘版画，墨绿钢笔细描、短排线、木刻飞白，米白纸纹和大片留白。朱砂仅作小面积套色。',
  cyanotype: '蓝晒工程图，深蓝底和浅色轮廓，正交结构、细格线与清晰的几何剖面。',
  gouache: '柔和的水粉拼贴，圆润剪影层叠、干刷边缘和细腻的纸张颗粒。',
  screenprint: '复古丝网印刷，强烈明暗、克制的网点、清晰大色块和聚光构图。',
}
export function systemDirection(s) {
  const { page, surface, ink, primary, secondary, accent, extra } = s.colors
  return {
    name: s.name,
    brief:
      artStyles[s.art] +
      ' 背景 ' +
      page +
      '，主体 ' +
      primary +
      ' 和 ' +
      secondary +
      '，轮廓 ' +
      ink +
      '，点缀 ' +
      accent +
      ' 与 ' +
      extra +
      '。',
    palette: [page, surface, extra, secondary, primary, ink, ink, accent, extra, surface, secondary],
    vector: 'Use background 0, outlines 5, main shapes 4 and 3, sparing accents 7 and 8. ' + artStyles[s.art],
  }
}

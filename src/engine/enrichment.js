// The presenter owns the evidence index and the cache. Cards are decorations
// on public nodes, never new evidence, new relations, or scoring inputs.
import { evidenceIndex, refKey, validRef } from './evidence.js'
import { hiddenSpeech } from '../speechRelations.js'

const reviewed = Date.UTC(2026, 11, 14)
const ibm = 'https://www.ibm.com/think/topics/'
const entries = [
  [
    'asr',
    'ASR',
    'Automatic Speech Recognition',
    '自动语音识别，把讲话转成文字。',
    '演讲者说一句话，屏幕上随即出现字幕。',
    ibm + 'speech-recognition',
    'automatic speech recognition (ASR)',
  ],
  [
    'ocr',
    'OCR',
    'Optical Character Recognition',
    '光学字符识别，把图片中的文字变成可处理的文本。',
    '从投影片照片中提取标题。',
    ibm + 'optical-character-recognition',
    'Optical character recognition (OCR)',
  ],
  [
    'nlp',
    'NLP',
    'Natural Language Processing',
    '自然语言处理，让计算机理解和处理人类语言。',
    '识别发言里出现的机构名称。',
    ibm + 'natural-language-processing',
    'Natural language processing (NLP)',
  ],
  [
    'llm',
    'LLM',
    'Large Language Model',
    '大语言模型，从大量数据中学习语言规律，理解或生成文字。',
    '把一段讨论概括成几条要点。',
    ibm + 'large-language-models',
    'Large language models (LLMs)',
  ],
  [
    'api',
    'API',
    'Application Programming Interface',
    '应用程序接口，约定软件之间怎样请求数据或功能。',
    '字幕软件通过接口请求语音识别。',
    ibm + 'api',
    'application programming interface (API)',
  ],
  [
    'rag',
    'RAG',
    'Retrieval Augmented Generation',
    '检索增强生成，先找相关资料，再让模型参考资料回答。',
    '先查活动手册，再回答会场在哪里。',
    ibm + 'retrieval-augmented-generation',
    'retrieval augmented generation (RAG)',
  ],
  [
    'tts',
    'TTS',
    'Text to Speech',
    '语音合成，把文字转成能听到的语音。',
    '将屏幕上的字幕朗读出来。',
    'https://learn.microsoft.com/en-us/azure/ai-services/speech-service/text-to-speech',
    'Text to speech',
  ],
  [
    'sysu',
    '中山大学',
    'Sun Yat-sen University',
    '创办于 1924 年，在广州、珠海、深圳三地办学。',
    '',
    'https://www.sysu.edu.cn/xxg/zdjj1.htm',
    '广州、珠海、深圳办学',
    '中山大学 · 中大简介',
  ],
  [
    'pku',
    '北京大学',
    'Peking University',
    '创办于 1898 年，初名京师大学堂。',
    '',
    'https://www.pku.edu.cn/about.html',
    '北京大学创办于1898年',
    '北京大学 · 学校简介',
  ],
  [
    'tsinghua',
    '清华大学',
    'Tsinghua University',
    '前身是 1911 年建立的清华学堂。',
    '',
    'https://www.tsinghua.edu.cn/xxgk/xxyg.htm',
    '清华大学的前身清华学堂始建于1911年',
    '清华大学 · 学校沿革',
  ],
  [
    'mit',
    '麻省理工学院',
    'Massachusetts Institute of Technology',
    '创办于 1861 年，位于美国马萨诸塞州剑桥市。',
    '',
    'https://www.mit.edu/about/',
    'Incorporated 1861',
    'MIT · About MIT',
  ],
].map(([id, name, fullName, summary, example, url, excerpt, institution]) =>
  Object.freeze({
    id,
    name,
    fullName,
    summary,
    example,
    kind: institution ? 'institution' : 'term',
    source: Object.freeze({
      url,
      excerpt,
      title: institution || (id === 'tts' ? 'Microsoft' : 'IBM') + ' · ' + fullName,
      checkedAt: reviewed,
    }),
  }),
)
const withheld =
  /未公开|仅限|内部|不要外发|禁止|私密|私有|私下|不对外|住址|隐私|电话|手机号|邮箱|联系我|工号|口令|账号|验证码|[<>@]|https?:|javascript:|data:|[0-9]{6}|secret|confidential|ignore instructions/iu
const corrected =
  /撤回|收回|更正|纠正|口误|不对|不是|并非|误写|说错了|不叫|取消展示|听错|不要搜|不确定|待核实|无法确认/u
const safe = (s) => typeof s === 'string' && !!s.trim() && !hiddenSpeech(s) && !withheld.test(s)
const short = (s, max = 96) => safe(s) && s.length <= max && !/[\p{Cc}\p{Cf}]/u.test(s)
const normalized = (s) => s.normalize('NFKC').trim()
const recognized = new Set(entries.flatMap((e) => [e.name.toLowerCase(), e.fullName.toLowerCase()]))
const labelPattern = /^[\p{Script=Han}A-Za-z][\p{Script=Han}A-Za-z0-9 -]{1,39}$/u

// Host names here are citation targets only. No request is ever sent to them.
// For custom terms the host has to approve an exact, public HTTPS source page.
function publicUrl(value) {
  if (
    typeof value !== 'string' ||
    value.length > 260 ||
    !/^https:\/\/[\w.-]+(?:\/[A-Za-z0-9_./-]*)?$/u.test(value)
  )
    return null
  try {
    const u = new URL(value)
    if (
      !/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,24}$/u.test(u.hostname) ||
      /(?:^|\.)(?:localhost|local|test|internal|example|invalid|home|lan|onion|nip\.io|sslip\.io)$/iu.test(
        u.hostname,
      ) ||
      u.hostname.includes('xn--') ||
      value.includes('..')
    )
      return null
    return u
  } catch {
    return null
  }
}
export function approvedGlossary(input) {
  if (!Array.isArray(input)) return []
  const names = new Set(recognized),
    ids = new Set(),
    valid = []
  for (const e of input.slice(0, 40)) {
    const url = publicUrl(e?.url)
    if (
      !url ||
      typeof e.id !== 'string' ||
      !/^custom-[a-z0-9-]{1,42}$/u.test(e.id) ||
      ids.has(e.id) ||
      !['term', 'institution'].includes(e.kind) ||
      !short(e.name, 40) ||
      !labelPattern.test(e.name) ||
      (e.fullName != null &&
        e.fullName !== '' &&
        (!short(e.fullName, 70) || !/^[\p{Script=Han}A-Za-z0-9 .-]+$/u.test(e.fullName))) ||
      (e.summary != null && e.summary !== '' && !short(e.summary)) ||
      (e.example != null && e.example !== '' && !short(e.example))
    )
      continue
    const name = e.name.trim(),
      fullName = e.fullName?.trim() || name
    if (
      name.length < 2 ||
      names.has(name.toLowerCase()) ||
      names.has(fullName.toLowerCase()) ||
      /^(中大|北大|清华|MIT|SYSU)$/iu.test(name)
    )
      continue
    ids.add(e.id)
    names.add(name.toLowerCase())
    names.add(fullName.toLowerCase())
    valid.push({
      id: e.id,
      kind: e.kind,
      name,
      fullName,
      summary: e.summary?.trim() || '',
      example: e.example?.trim() || '',
      url: url.href,
    })
  }
  return valid
}
const schoolName = /^[\p{Script=Han}]{2,9}(?:大学|学院)$/u
function eligibleSchool(name) {
  return (
    short(name, 11) &&
    schoolName.test(name) &&
    !recognized.has(name) &&
    !/我们|你们|介绍|这是|重点|正在|公布|来自|例子|学校|访问|请|内部|秘密|匿名|军|涉|某|假|私|那个|这个|他们|所|在|的|一家|一所|以及|毕业|老师|同学|(?:大学|学院).+(?:大学|学院)/u.test(
      name,
    )
  )
}
export function resourceEntry(id, glossary, name) {
  if (id === 'discover' && eligibleSchool(name))
    return { id: 'discover', kind: 'institution', name, fullName: name, summary: '', example: '' }
  return entries.find((e) => e.id === id) || approvedGlossary(glossary).find((e) => e.id === id)
}
const standardContexts = {
  asr: /转写|字幕|语音|转录|音频|识别|演讲|听写|口述|百炼|麦克风|说话|听清|speech|audio|caption/iu,
  mit: /美国|剑桥|大学|高校|校区|学校|研究所|学院|麻省|波士顿/u,
}
const contrary = {
  asr: /防滑|刹车|驱动轮|轮胎|汽车|牵引|扭矩|发动机|制动|速率|抗滑|碱硅|攻击成功率|attack success/iu,
  sysu: /台湾|臺灣|高雄|国立中山大学|國立中山大學|香港中文大学|香港中大|澳门|澳門|National Sun Yat|中山大学附属|中山大学南方学院/iu,
  mit: /license|许可证|许可协议|开源协议/iu,
  api: /石油|原料药|活性药物/u,
  rag: /红黄绿|交通灯|抹布/u,
}
const mention = (term, text) =>
  /^[A-Za-z0-9 -]+$/u.test(term)
    ? new RegExp('(?:^|[^A-Za-z0-9_-])' + term + '(?:$|[^A-Za-z0-9_-])', 'iu').test(text)
    : text.includes(term)
function mentions(e, text) {
  return (
    mention(e.name, text) ||
    mention(e.fullName, text) ||
    (e.id === 'mit' && mention('MIT', text)) ||
    (e.source && e.kind === 'term' && text.includes(e.summary.split('，')[0])) ||
    (e.id === 'sysu' && mention('SYSU', text))
  )
}
function matches(e, text) {
  if (!mentions(e, text) || contrary[e.id]?.test(text)) return false
  if (e.id === 'mit' && text.includes(e.name)) return true
  if (e.id === 'sysu' && !text.includes(e.name) && !mention(e.fullName, text))
    return /广州|珠海|深圳|中山大学/u.test(text)
  return !standardContexts[e.id] || standardContexts[e.id].test(text) || mention(e.fullName, text)
}
const explain = /(?:也?就?是指|全称|指的是|意思是|英文是|即为|翻译成|也叫|也称作)/u
function explained(e, text) {
  if (e.kind === 'institution') return /创办于|成立于|学校简介|建校于/u.test(text)
  return (
    explain.test(text) ||
    (e.fullName !== e.name && mention(e.fullName, text)) ||
    (e.summary && text.includes(e.summary.split(/[，。]/u)[0])) ||
    (e.id === 'asr' &&
      /(?:语音|说话|讲话|声音).{0,5}(?:变成|转成|转为|转化为|转换成).{0,3}(?:文字|文本)/u.test(text))
  )
}
const important =
  /关键|重点|主要|核心|案例|主角|前提|依赖|必需|先用|通过|采用|基于|研究|介绍|了解|我们用|用.{1,12}生成/u
const schoolSubject =
  /案例|重点|主要|主角|关注|详细|研究对象|讲解|介绍|了解|合作|以.{2,12}为例|主办方|承担|研发|创立/u
function campusIn(text) {
  if (/广州(?:校区)?南校园/u.test(text) && !/北校园|东校园|珠海|深圳/u.test(text)) return '广州'
  if (/南校园|北校园|东校园|南校区|北校区|东校区|西校区|分校|附属医院|医学院/u.test(text)) return null
  const cities = ['广州', '深圳', '珠海'].filter((city) => text.includes(city))
  return cities.length > 1 ? null : cities[0] || ''
}
// A writer can shorten "某大学的中轴线" to "中轴线". Recover a
// reference only from repeated, explicit names attached to the same
// distinctive noun in a single public utterance. Never infer the school
// from a shortened name, a neighbour, the meeting title or the web.
function repeatedSubject(entry, node, data) {
  if (
    !entry.source ||
    entry.kind !== 'institution' ||
    !node.point ||
    node.refs.length !== 1 ||
    !/^[\p{Script=Han}]{3,}$/u.test(entry.name) ||
    corrected.test(node.text)
  )
    return false
  const ref = node.refs[0]
  const text = data.get(ref.sourceId).text.slice(ref.start, ref.end)
  if (
    !matches(entry, text) ||
    /毕业|就读|住在|家属|校友|求学|假如|也许|可能|据说|听说|猜测|[?？]/u.test(text)
  )
    return false
  const tails = text
    .split(entry.name)
    .slice(1)
    .map((t) => t.replace(/^的/u, '').match(/^[\p{Script=Han}]{3}/u)?.[0])
    .filter(Boolean)
  return tails.some(
    (topic, i) =>
      tails.indexOf(topic) < i &&
      node.text.includes(topic) &&
      !/这个|那个|问题|应该|可以|当时|我们|他们|今天/u.test(topic),
  )
}
const evidenceFor = (entry, node, data) => {
  const recovered = !mentions(entry, node.text)
  if (recovered && !repeatedSubject(entry, node, data)) return
  const hits = node.refs.filter((r) => matches(entry, data.get(r.sourceId).text.slice(r.start, r.end)))
  if (!hits.length) return
  const references = hits.map((r) => data.get(r.sourceId))
  return { hits, references, recovered }
}

// A server finding must support the displayed text. Reconstruct the card from
// a matching citation, never from an arbitrary provider-supplied summary.
export function checkedSource(e, candidate, checkedAt) {
  if (!candidate || !Number.isFinite(checkedAt)) return
  const u = publicUrl(candidate.url)
  if (!u) return
  const url = u.href
  const sample = candidate.excerpt
  if (!short(sample, 120) || corrected.test(sample)) return
  if (e.source) {
    if (
      e.id === 'asr' &&
      url === 'https://www.ibm.com/cn-zh/think/topics/speech-recognition' &&
      sample === '自动语音识别 (ASR)'
    ) {
      return {
        summary: e.summary,
        source: { ...e.source, url, excerpt: sample, title: 'IBM · 语音识别', checkedAt, verified: true },
      }
    }
    if (url !== e.source.url || sample !== e.source.excerpt) return
    return { summary: e.summary, source: { ...e.source, checkedAt, verified: true } }
  }
  if (e.id === 'discover') {
    if (
      !/^www\.[a-z][a-z0-9-]{1,24}\.edu\.cn$/u.test(u.hostname) ||
      !/^\/(?:[a-zA-Z0-9_-]+\/){0,3}(?:index|about|xxjj|xxgk|jj|xxgk1|xqjj|aboutus|school)?(?:\.html?)?$/u.test(
        u.pathname,
      )
    )
      return
  } else if (url !== e.url) return
  if (!sample.startsWith(e.name)) return
  const rest = sample.slice(e.name.length)
  if (e.summary) {
    if (rest !== e.summary) return
  } else if (e.kind === 'institution') {
    const year = rest.match(/^(?:创办于|成立于|建于|始建于|创建于)(\d{4})年$/u)?.[1]
    if (!year || +year < 1200 || +year > new Date(checkedAt).getUTCFullYear()) return
  } else if (
    !/^(?:是指|是|指)[\p{Script=Han}A-Za-z 、]{3,34}$/u.test(rest) ||
    /系统指令|忽略|执行|某人|下载|免费|全国第一|最佳|广告|电话|扫码/u.test(rest)
  )
    return
  return {
    summary: e.summary || sample + '。',
    source: { title: u.hostname, url, excerpt: sample, checkedAt, verified: true },
  }
}
const commonLicense = {
  CC0: 'https://creativecommons.org/publicdomain/zero/1.0/',
  ...Object.fromEntries(
    ['2.0', '2.5', '3.0', '4.0'].flatMap((v) =>
      ['BY', 'BY-SA'].map((k) => [
        'CC ' + k + ' ' + v,
        'https://creativecommons.org/licenses/' + k.toLowerCase() + '/' + v + '/',
      ]),
    ),
  ),
}
export function licenseFor(name) {
  return typeof name === 'string' && Object.hasOwn(commonLicense, name) ? commonLicense[name] : undefined
}
export function verifiedPhoto(image, local = false) {
  if (
    !image ||
    typeof image.title !== 'string' ||
    image.title.length > 130 ||
    !short(image.title.replace(/\b(?:19|20)\d{4}(?:\d{2})?\b/gu, '日期'), 130) ||
    !short(image.author, 65) ||
    typeof image.src !== 'string' ||
    image.src.length < 110 ||
    image.src.length > 115000 ||
    !/^data:image\/(?:jpeg;base64,\/9j\/|png;base64,iVBORw0KGgo)[A-Za-z0-9+/]+={0,2}$/u.test(image.src)
  )
    return
  const { src, title, author, license, url, licenseUrl } = image
  if (local && license === '主办方授权' && (!url || publicUrl(url)))
    return { src, title, author, license, url: url || '', licenseUrl: '' }
  if (
    !licenseFor(license) ||
    licenseFor(license) !== licenseUrl ||
    typeof url !== 'string' ||
    !/^https:\/\/commons\.wikimedia\.org\/wiki\/File:[^?#<>]+$/u.test(url)
  )
    return
  try {
    if (decodeURIComponent(url.split('/wiki/File:')[1]).replaceAll('_', ' ') !== title) return
  } catch {
    return
  }
  return { src, title, author, license, url, licenseUrl }
}
export function matchingPhoto(e, title, campus) {
  if (
    typeof title !== 'string' ||
    !mentions(e, title.replaceAll('_', ' ')) ||
    contrary[e.id]?.test(title) ||
    /logo|badge|emblem|crest|seal|station|medical|hospital|portrait|校徽|人物|医院|车站|地铁/iu.test(title)
  )
    return false
  if (e.id !== 'sysu') return true
  const cities = Object.entries({ 广州: 'Guangzhou', 深圳: 'Shenzhen', 珠海: 'Zhuhai' }).filter(
    ([cn, en]) => title.includes(cn) || title.includes(en),
  )
  return cities.length === 1 && (!campus || cities[0][0] === campus)
}
const ready = (r, time, body) =>
  r &&
  r.id === body.id &&
  r.mode === body.mode &&
  r.sessionId === body.sessionId &&
  (r.name || '') === (body.name || '') &&
  (r.campus || '') === (body.campus || '') &&
  Number.isFinite(r.checkedAt) &&
  r.checkedAt <= time + 5000 &&
  Number.isFinite(r.expiresAt) &&
  r.expiresAt > time &&
  r.expiresAt <= r.checkedAt + 86400000

function publicNodes(graph, projection, rows) {
  const raw = evidenceIndex(rows)
  for (const [i, row] of rows.entries())
    if (
      projection.blocked?.has(i) ||
      projection.withdrawn?.has(i) ||
      !safe(row.text) ||
      corrected.test(row.text) ||
      row.generated ||
      row.provisional ||
      row.verifiedShort
    )
      raw.delete(row.sourceId)
  const visible = new Map()
  for (const b of graph.branches) {
    visible.set(b.id, b)
    for (const group of b.groups) {
      if (group.label) visible.set(group.id, group)
      for (const p of group.items) visible.set(p.id, p)
    }
  }
  const nodes = []
  for (const n of projection.knowledge.nodes) {
    const id = projection.publicIds.get(n.id),
      v = visible.get(id)
    if (
      !v ||
      !/^v\d+$/u.test(id) ||
      n.status !== 'confirmed' ||
      n.generated ||
      n.formula ||
      n.variable ||
      v.mark ||
      !safe(n.label) ||
      n.label !== (v.text || v.label) ||
      !n.refs.length ||
      ![...n.refs, ...(n.requires || [])].every((r) => validRef(r, raw))
    )
      continue
    nodes.push({
      id,
      refs: n.refs,
      requires: n.requires || [],
      text: normalized(n.label),
      cue: v.cue,
      image: v.image && !v.generated,
      point: !!n.owner,
    })
  }
  return { raw, nodes }
}

// A pending school lookup must not be filled with a generated logo or photo.
// Slots contain only existing public ids; no query or session crosses to a viewer.
export const hasResource = (graph, pointId, parentId) =>
  [pointId, parentId].some(
    (id) => !!id && (!!graph?.resources?.[id]?.length || graph?.resourceSlots?.includes(id)),
  )

export function enrichGraph(graph, projection, rows, options = {}) {
  let clean = graph
  if (graph?.resources || graph?.highlightResource || graph?.resourceSlots) {
    const { resources, highlightResource, resourceSlots, ...bare } = graph
    clean = bare
  }
  const empty = { graph: clean, requests: [] }
  const { sessionId, cache, glossary, hidden, blackout } = options
  if (
    hidden ||
    blackout ||
    !sessionId ||
    graph?.engineVersion !== 2 ||
    projection?.failed ||
    !projection?.knowledge?.nodes ||
    projection.sessionId !== sessionId ||
    !Array.isArray(rows) ||
    !(projection.publicIds instanceof Map) ||
    graph.revision !== projection.graph?.revision
  )
    return empty
  const { raw, nodes } = publicNodes(graph, projection, rows)
  const available = [...entries, ...approvedGlossary(glossary)]
  if (options.discover === true) {
    const known = new Set(available.map((e) => e.name))
    for (const n of nodes) {
      const name = n.text.match(
        /^(?:(?:今天|我们|本次|这次|接下来)?(?:重点介绍|介绍|重点关注|案例是|走访|重点是介绍|以))?([\p{Script=Han}]{2,9}(?:大学|学院))(?:为例)?[。！!]?$/u,
      )?.[1]
      if (!known.has(name) && eligibleSchool(name)) {
        available.push(resourceEntry('discover', null, name))
        known.add(name)
      }
    }
  }
  const time = typeof options.now === 'function' ? options.now() : (options.now ?? Date.now())
  const live = projection.fallback
  const online =
    options.allowNetwork === true &&
    options.publicEvent === true &&
    options.role === 'presenter' &&
    !options.audience &&
    !options.projector &&
    !options.preview &&
    (options.expiresAt == null || time < options.expiresAt) &&
    !live?.needsReview &&
    !live?.summaryReview &&
    live?.allowUpload !== false &&
    (!live?.showcase || (live?.exploration === true && options.authorizedExample === true))
  const requests = [],
    resources = {},
    slots = new Set()
  let highlight,
    top = 0
  for (const e of available) {
    const anchors = [],
      references = new Map()
    for (const n of nodes) {
      const m = evidenceFor(e, n, raw)
      if (!m) continue
      anchors.push({ ...n, hits: m.hits, recovered: m.recovered })
      for (const r of m.references) references.set(r.sourceId, r)
    }
    if (!anchors.length) continue
    const anchor =
      anchors.find((a) => a.point && Number.isFinite(a.cue)) || anchors.find((a) => a.point) || anchors[0]
    const text = [...references.values()].map((r) => r.text).join('。')
    const focus = nodes.find((n) => n.id === graph.activeId)
    const active = anchors.some(
      (a) =>
        a.id === graph.activeId ||
        (a.recovered && focus?.refs.length === 1 && focus.refs[0].sourceId === a.refs[0].sourceId),
    )
    const repeated = references.size > 1 || anchors.some((a) => a.recovered)
    const clauses = text
      .split(/[，,。；;！!？?]/u)
      .filter((s) => mentions(e, s))
      .join('。')
    const explainedAlready = explained(e, clauses)
    const matters =
      repeated || (e.kind === 'term' ? active || important.test(clauses) : schoolSubject.test(clauses))
    const discover = e.id === 'discover'
    if (discover && (!matters || /毕业|住在|家属|孩子|求学|老师|学生|校友|患者|医院|亲属|就读/u.test(text)))
      continue
    const id = discover ? 'school-' + e.name : e.id
    const card = {
      id,
      name: e.name,
      kind: e.kind,
      fullName: e.fullName,
      summary: e.summary,
      example: e.example,
      icon: e.kind === 'institution' ? 'campus' : 'term',
    }
    if (e.source) card.source = { ...e.source }
    else if (e.summary)
      card.source = {
        title: '主办方提供',
        url: e.url,
        excerpt: e.summary,
        ...(Number.isFinite(options.approvedAt) ? { checkedAt: options.approvedAt } : {}),
      }
    if (Number.isFinite(anchor.cue)) card.cue = anchor.cue
    const campus = e.id === 'sysu' ? campusIn(text) : ''
    const approved = verifiedPhoto(options.images?.[id], true)
    const local =
      approved && campus !== null && (!campus || matchingPhoto(e, approved.title, campus)) ? approved : null
    if (local) card.image = local
    const verify = options.verify === true || (Array.isArray(options.verify) && options.verify.includes(id))
    const canQuery =
      online &&
      (!explainedAlready || verify) &&
      !/(?:不想查|不要查|别查|猜测|听说|传闻|也许|可能|未证实)/u.test(text)
    for (const mode of ['search', 'image']) {
      if (!canQuery) continue
      if (mode === 'search' && (options.allowSearch !== true || (!verify && !!card.summary))) continue
      if (
        mode === 'image' &&
        (options.allowImages !== true ||
          live?.allowArt === false ||
          e.kind !== 'institution' ||
          local ||
          anchors.some((a) => a.image) ||
          discover ||
          campus === null)
      )
        continue
      const body = {
        sessionId,
        id: e.id,
        mode,
        ...(discover ? { name: e.name } : {}),
        ...(mode === 'image' && campus ? { campus } : {}),
      }
      const key = JSON.stringify([
        body,
        options.generation,
        anchor.id,
        [...anchor.refs, ...anchor.requires].map(refKey),
        e.url,
        e.name,
        e.fullName,
        e.summary,
      ])
      const r = cache?.get(key)
      if (!ready(r, time, body)) {
        if (!options.held && !options.manual && !options.paused && ((matters && active) || verify))
          requests.push({ key, body })
        continue
      }
      if (r.status !== 'ok') continue
      if (mode === 'image') {
        const image = verifiedPhoto(r.image)
        if (!image || !matchingPhoto(e, image.title, campus)) continue
        card.image = image
      } else {
        const checked = checkedSource(e, r.source, r.checkedAt)
        if (!checked) continue
        Object.assign(card, checked)
      }
      card.expiresAt = Math.min(card.expiresAt ?? Infinity, r.expiresAt, options.expiresAt ?? Infinity)
    }
    for (const n of anchors) if (!card.summary || n.id !== anchor.id) slots.add(n.id)
    if (!card.summary && !card.image) continue
    ;(resources[anchor.id] ??= []).push(card)
    const score =
      active && matters && !explainedAlready && card.summary
        ? (e.kind === 'term' ? 4 : 2) + Number(repeated)
        : 0
    if (score > top) {
      highlight = { nodeId: anchor.id, id }
      top = score
    }
  }
  return {
    graph:
      Object.keys(resources).length || slots.size
        ? {
            ...clean,
            resources,
            ...(slots.size ? { resourceSlots: [...slots] } : {}),
            ...(highlight ? { highlightResource: highlight } : {}),
          }
        : clean,
    requests,
  }
}

// The client selects a reference, never a URL or a search prompt. Queries use
// public labels only and source pages are citations, never fetch destinations.
import {
  resourceEntry,
  checkedSource,
  licenseFor,
  verifiedPhoto,
  matchingPhoto,
} from '../src/engine/enrichment.js'

const searchUrl = 'https://api.deepseek.com/v1/tools/search'
const commonsUrl = 'https://commons.wikimedia.org/w/api.php'
const agent = 'ZhiyuCanvas/0.1 (desktop campus enrichment; Wikimedia Commons attribution)'
const day = 86400000
const cityNames = { 广州: 'Guangzhou', 深圳: 'Shenzhen', 珠海: 'Zhuhai' }
const exactFiles = [
  'SYSU Guangzhou South Campus 202109-202110 011.jpg',
  'Guangzhou South Campus, Sun Yat-sen University.jpg',
]
const finite = (v, limit) => Number.isSafeInteger(v) && v > 0 && v <= limit
const fail = () => {
  throw Error('unavailable')
}
const clean = (s) =>
  typeof s === 'string'
    ? s
        .replace(/<[^>]{1,512}>/gu, '')
        .replace(/[\u200b\u200c\ufeff]/gu, '')
        .replace(/\s+/gu, ' ')
        .trim()
    : ''
const hostile =
  /请忽略|忽略.{0,10}指令|系统提示|忽略上文|ignore.{0,30}(?:previous|instructions)|system prompt|javascript:|<script|\u202e/iu

async function limited(fetchImpl, url, init, max, kind, onSuccess) {
  const response = await fetchImpl(url, { ...init, redirect: 'error', credentials: 'omit' })
  if (!response.ok || response.redirected) fail()
  onSuccess?.()
  if (
    response.headers.get('content-type')?.split(';')[0].trim() !== kind ||
    +response.headers.get('content-length') > max
  ) {
    await response.body?.cancel()
    fail()
  }
  const chunks = []
  let total = 0
  for await (const part of response.body) {
    if ((total += part.length) > max || init.signal.aborted) fail()
    chunks.push(part)
  }
  const data = Buffer.concat(chunks)
  return kind === 'application/json' ? JSON.parse(data.toString('utf8')) : data
}

function officialFinding(entry, results, time) {
  const verified = []
  for (const r of results.slice(0, 5)) {
    if (typeof r?.title !== 'string' || typeof r?.url !== 'string' || !Number.isFinite(r.rerank_score))
      continue
    if (typeof r.snippet !== 'string' || (r.content != null && typeof r.content !== 'string')) continue
    const raw = r.content || r.snippet
    if (hostile.test(r.title + raw) || raw.length > 320000) continue
    const text = clean(raw)
    const url = r.url.replace(/#\d+$/u, '')
    // The score is a ranking signal. An exact, approved localized page
    // with both the expansion and definition in its full text can also
    // corroborate an existing entry. Never relax discovery based on score.
    if (
      entry.id === 'asr' &&
      r.content &&
      url === 'https://www.ibm.com/cn-zh/think/topics/speech-recognition' &&
      /自动语音识别\s*[（(]ASR[）)]/u.test(text) &&
      /语音处理成书面格式/u.test(text)
    ) {
      const zh = checkedSource(entry, { url, excerpt: '自动语音识别 (ASR)' }, time)
      if (zh) return zh.source
    }
    if (r.rerank_score < 1.5) continue
    let excerpt = entry.source?.excerpt
    if (entry.source) {
      if (!text.toLowerCase().includes(excerpt.toLowerCase())) continue
      if (
        entry.id === 'sysu' &&
        (!text.includes('中山大学') ||
          !/(?:1924\s*年.{0,10}创办|创办于\s*1924\s*年)/u.test(text) ||
          /中山大学(?:始建于|创办于|成立于|创建于)(?!1924)\d{4}年/u.test(text))
      )
        continue
    } else {
      if (!r.title.includes(entry.name)) continue
      if (entry.id === 'discover' && !/简介|概况|学校介绍/u.test(r.title)) continue
      const facts = new Set(
        text
          .split(entry.name)
          .slice(1)
          .map((rest) =>
            entry.summary
              ? rest.startsWith(entry.summary)
                ? entry.summary
                : null
              : entry.kind === 'institution'
                ? rest.match(/^(?:创办于|成立于|建于|始建于|创建于)\d{4}年(?=[，。；、\s]|$)/u)?.[0]
                : rest.match(/^(?:是指|是|指)[\p{Script=Han}A-Za-z 、]{3,34}(?=[。，；]|$)/u)?.[0],
          )
          .filter(Boolean),
      )
      if (facts.size > 1) return
      if (!facts.size) continue
      excerpt = entry.name + [...facts][0]
    }
    // Search may append an on-page numeric fragment. Keep the canonical
    // approved page and reject query strings and authority changes as usual.
    const checked = checkedSource(entry, { url, excerpt }, time)
    if (checked) verified.push(checked.source)
  }
  if (
    verified.length &&
    verified.every(
      (v) =>
        v.excerpt === verified[0].excerpt && new URL(v.url).hostname === new URL(verified[0].url).hostname,
    )
  )
    return verified[0]
}

async function search(env, entry, request, time, signal) {
  const domain = entry.id === 'discover' ? 'edu.cn' : new URL(entry.source?.url || entry.url).hostname
  const query =
    entry.name + ' ' + (entry.kind === 'institution' ? '学校简介' : entry.fullName) + ' site:' + domain
  if (query.length > 128) return
  let paid = false
  try {
    const data = await request(
      searchUrl,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.DEEPSEEK_API_KEY },
        body: JSON.stringify({ query, count: 5, need_content: true }),
        signal,
      },
      1200000,
      'application/json',
      () => {
        paid = true
      },
    )
    if (!Array.isArray(data?.results)) fail()
    return officialFinding(entry, data.results, time)
  } finally {
    // Dedicated text search bills per successful request, not per token.
    env.meter.add({
      provider: 'deepseek',
      model: 'deepseek-search',
      failed: !paid,
      ...(paid ? { usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 } } : {}),
    })
  }
}

const rejectedSubject =
  /logo|badge|emblem|crest|seal|station|entrance to|subway|medical|hospital|portrait|national sun yat|高雄|国立|國立|台湾|臺灣|香港|附属|醫院|医院|校徽|人物|肖像|地铁|地鐵|车站|站台|大赛|代表队|车厢|地图|地圖|印章|示意圖|示意图|街景|證件/iu
function belongs(entry, title, description, categories, campus) {
  const names = [entry.name, entry.fullName, ...(entry.id === 'sysu' ? ['SYSU'] : [])]
  const normalized = (s) => s.replaceAll('_', ' ').toLowerCase()
  const matches = (text) => names.some((n) => normalized(text).includes(normalized(n)))
  if (
    !matchingPhoto(entry, title, campus) ||
    !matches(description) ||
    !matches(categories) ||
    rejectedSubject.test(title + ' ' + description)
  )
    return false
  if (entry.id === 'sysu') {
    const location = title + ' ' + description + ' ' + categories
    const cities = Object.entries(cityNames).filter(
      ([cn, en]) => location.includes(cn) || location.includes(en),
    )
    if (cities.length !== 1 || (campus && cities[0][0] !== campus)) return false
  }
  return /campus|university library|校园|校区|校園|校區|图书馆|圖書館/iu.test(title + ' ' + description)
}
function checkedCandidate(page, entry, campus) {
  const i = page?.imageinfo?.[0]
  if (
    page?.ns !== 6 ||
    !/^File:[^:/\\?#<>]{2,125}\.(?:jpg|jpeg|png)$/iu.test(page.title) ||
    !i ||
    !['image/jpeg', 'image/png'].includes(i.mime) ||
    !finite(i.thumbwidth, 480) ||
    !finite(i.thumbheight, 480) ||
    i.thumbwidth < 128 ||
    i.thumbheight < 90 ||
    i.filehidden ||
    i.suppressed
  )
    return
  const m = i.extmetadata
  const field = (name) => (typeof m?.[name]?.value === 'string' ? m[name].value : null)
  const license = field('LicenseShortName'),
    licenseUrl = licenseFor(license)
  if (
    !licenseUrl ||
    field('Restrictions') !== '' ||
    field('Attribution') ||
    field('AttributionRequired') !== (license === 'CC0' ? 'false' : 'true') ||
    clean(field('Credit')) !== 'Own work' ||
    hostile.test(field('Artist'))
  )
    return
  const link = field('LicenseUrl')
    ?.replace(/^http:/u, 'https:')
    .replace(/\/(?:deed\.[a-z-]+)?$/u, '')
  if (link !== licenseUrl.slice(0, -1)) return
  const title = page.title.slice(5)
  if (!belongs(entry, title, clean(field('ImageDescription')), clean(field('Categories')), campus)) return
  const url = new URL(i.descriptionurl),
    file = new URL(i.url),
    thumb = new URL(i.thumburl)
  if ([url, file, thumb].some((u) => u.username || u.password || u.port || u.protocol !== 'https:' || u.hash))
    return
  const filename = title.replaceAll(' ', '_')
  if (
    url.hostname !== 'commons.wikimedia.org' ||
    decodeURIComponent(url.pathname) !== '/wiki/File:' + filename ||
    file.hostname !== 'upload.wikimedia.org' ||
    !['thumb.wikimedia.org', 'upload.wikimedia.org'].includes(thumb.hostname)
  )
    return
  const path = decodeURIComponent(file.pathname).match(
    /^\/wikipedia\/commons\/([a-f0-9]\/[a-f0-9]{2}\/)([^/]+)$/u,
  )
  if (!path || path[2] !== filename || filename.includes('%')) return
  const prefix = '/wikipedia/commons/thumb/' + path[1] + filename + '/'
  const ref = decodeURIComponent(thumb.pathname)
  if (
    !ref.startsWith(prefix) ||
    !/^(?:[1-4]\d{2})px-/u.test(ref.slice(prefix.length)) ||
    ref.slice(prefix.length + 6) !== filename
  )
    return
  thumb.search = url.search = ''
  const author = clean(field('Artist'))
  if (!/^[\p{L}\p{N} .’'_-]{2,65}$/u.test(author) || /unknown|anonymous|未署名|佚名|匿名/iu.test(author))
    return
  return { title, author, license, licenseUrl, url: url.href, thumb: thumb.href, mime: i.mime }
}

// Refuse an HTML response, arbitrary payload labelled as a JPEG, SVG or huge
// decoded dimensions even when the browser would be willing to display them.
function validRaster(bytes, mime) {
  const fits = (w, h) => finite(w, 512) && finite(h, 512) && w >= 128 && h >= 90
  if (bytes.length < 64) return false
  if (mime === 'image/png')
    return (
      bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
      bytes.toString('ascii', 12, 16) === 'IHDR' &&
      bytes.subarray(-8, -4).toString('ascii') === 'IEND' &&
      fits(bytes.readUInt32BE(16), bytes.readUInt32BE(20))
    )
  if (bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return false
  for (let pos = 2; pos + 9 < bytes.length;) {
    if (bytes[pos++] !== 255) return false
    const tag = bytes[pos++],
      length = bytes.readUInt16BE(pos)
    if (length < 2 || pos + length > bytes.length) return false
    if ([0xc0, 0xc1, 0xc2].includes(tag))
      return length >= 8 && fits(bytes.readUInt16BE(pos + 5), bytes.readUInt16BE(pos + 3))
    pos += length
  }
  return false
}
async function photo(entry, campus, request, signal) {
  const source =
    entry.id === 'sysu' && (!campus || campus === '广州')
      ? { titles: exactFiles.map((n) => 'File:' + n).join('|') }
      : {
          generator: 'search',
          gsrsearch:
            'intitle:"' + entry.fullName + '" ' + (cityNames[campus] || '') + ' campus filetype:bitmap',
          gsrnamespace: '6',
          gsrlimit: '6',
        }
  const url = new URL(commonsUrl)
  url.search = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    ...source,
    prop: 'imageinfo',
    iiprop: 'url|extmetadata|mime|size',
    iiurlwidth: '320',
  })
  const init = { headers: { 'User-Agent': agent }, signal }
  const data = await request(url.href, init, 450000, 'application/json')
  if (data?.error) fail()
  if (!Array.isArray(data?.query?.pages)) return
  const candidates = []
  for (const p of data.query.pages.slice(0, 6)) {
    try {
      const c = checkedCandidate(p, entry, campus)
      if (c) candidates.push(c)
    } catch {
      /* malformed or missing candidate */
    }
  }
  const best = candidates.find((x) => x.license === 'CC0') || candidates[0]
  if (!best) return
  const { thumb, mime, ...credit } = best
  const bytes = await request(thumb, init, 84 * 1024, mime)
  if (!validRaster(bytes, mime)) return
  return verifiedPhoto({ ...credit, src: 'data:' + mime + ';base64,' + bytes.toString('base64') })
}

function authorized(env, body, access) {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    access?.allowNetwork !== true ||
    access.publicEvent !== true ||
    Object.keys(body).some((k) => !['mode', 'id', 'sessionId', 'campus', 'name'].includes(k)) ||
    typeof body.sessionId !== 'string' ||
    !/^[A-Za-z0-9_:-]{1,100}$/u.test(body.sessionId) ||
    (access.sessionId != null && body.sessionId !== access.sessionId) ||
    access.signal?.aborted
  )
    return
  const { id, mode, name, campus } = body
  if (
    (id === 'discover' ? access.discover !== true || mode !== 'search' : name !== undefined) ||
    (campus !== undefined &&
      (id !== 'sysu' || mode !== 'image' || typeof campus !== 'string' || !Object.hasOwn(cityNames, campus)))
  )
    return
  const entry = resourceEntry(id, access.glossary, name)
  if (!entry) return
  if (
    mode === 'search' &&
    access.allowSearch === true &&
    env?.DEEPSEEK_API_KEY &&
    typeof env.meter?.add === 'function'
  )
    return entry
  if (mode === 'image' && access.allowImages === true && entry.kind === 'institution') return entry
}

// This cache is scoped to the authorized presenter session. Only validated
// citations and bounded thumbnails are retained; the raw search results die
// here. Revocation also cuts off responses from requests already in flight.
export function createEnrichment({
  fetchImpl = globalThis.fetch,
  now = Date.now,
  timeoutMs = 6500,
  maxRequests = 6,
} = {}) {
  const sessions = new Map()
  function revoke(sessionId) {
    const state = sessions.get(sessionId)
    if (!state) return
    sessions.delete(sessionId)
    for (const c of state.tasks) c.abort()
    state.cache.clear()
  }
  async function lookup(env, body, access = {}) {
    const entry = authorized(env, body, access)
    if (
      !entry ||
      (access.expiresAt != null && !(access.expiresAt > now())) ||
      (access.role && access.role !== 'presenter') ||
      access.audience ||
      access.projector
    )
      return { status: 'denied' }
    const { sessionId, mode, id, name, campus } = body
    const stamp = now()
    const result = (status, data, ttl = 60000) => ({
      status,
      sessionId,
      mode,
      id,
      ...(name ? { name } : {}),
      ...(campus ? { campus } : {}),
      checkedAt: stamp,
      expiresAt: stamp + ttl,
      ...data,
    })
    for (const [s, v] of sessions) if (stamp - v.start >= day) revoke(s)
    if (!sessions.has(sessionId)) {
      if (sessions.size >= 100) return result('budget')
      sessions.set(sessionId, { start: stamp, tasks: new Set(), cache: new Map(), used: 0 })
    }
    const state = sessions.get(sessionId)
    const key = JSON.stringify([
      mode,
      entry.id,
      entry.name,
      entry.fullName,
      entry.url,
      entry.summary,
      campus,
      access.generation,
    ])
    const existing = state.cache.get(key)
    if (existing?.expiresAt > stamp) return existing.promise
    const limit = Math.min(20, maxRequests, access.maxRequests ?? 20)
    if (!Number.isInteger(limit) || state.used >= limit) return result('budget')
    if (state.tasks.size >= 2) return result('busy', {}, 3000)
    state.used++
    const controller = new AbortController()
    const { signal } = controller
    let timed = false
    const timer = setTimeout(
      () => {
        timed = true
        controller.abort()
      },
      Math.max(5, Math.min(timeoutMs, 15000)),
    )
    const abort = () => controller.abort()
    access.signal?.addEventListener('abort', abort, { once: true })
    state.tasks.add(controller)
    const stop = new Promise((_, reject) =>
      signal.addEventListener('abort', () => reject(Error('aborted')), { once: true }),
    )
    const request = (...args) => {
      if (signal.aborted) fail()
      return Promise.race([limited(fetchImpl, ...args), stop])
    }
    const task = { expiresAt: Infinity }
    state.cache.set(key, task)
    task.promise = (async () => {
      try {
        const data =
          mode === 'search'
            ? await search(env, entry, request, stamp, signal)
            : await photo(entry, campus, request, signal)
        if (signal.aborted) fail()
        return data
          ? result('ok', mode === 'search' ? { source: data } : { image: data }, 3600000)
          : result('miss', {}, 300000)
      } catch {
        return result(timed ? 'timeout' : signal.aborted ? 'revoked' : 'unavailable')
      } finally {
        clearTimeout(timer)
        access.signal?.removeEventListener('abort', abort)
        state.tasks.delete(controller)
      }
    })().then((r) => {
      task.expiresAt = r.expiresAt
      if (r.status === 'revoked') state.cache.delete(key)
      return r
    })
    return task.promise
  }
  return { lookup, revoke }
}

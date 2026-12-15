import { safeReel } from './reel.js'
import { topicRules } from './emphasis.js'
import { safeHistory, sceneModes } from './playbook.js'
import { pollFrame } from './polls.js'
import { readSnapshot } from './engine/storage.js'
// Upgrade in place. A version's small, searchable metadata lives separately
// so listing versions never has to deserialize all the embedded artwork.
let db
function open() {
  if (db) return db
  const ready = new Promise((resolve, reject) => {
    const r = indexedDB.open('forma-interviews', 2)
    r.onupgradeneeded = (e) => {
      if (e.oldVersion < 1) r.result.createObjectStore('sessions', { keyPath: 'id' })
      if (e.oldVersion < 2) {
        const index = r.result.createObjectStore('versions', { keyPath: 'id' })
        index.createIndex('canvas', 'canvas')
        r.result.createObjectStore('snapshots')
      }
    }
    r.onblocked = () => reject(archiveError('请关闭其他旧版织语窗口，再点重试。'))
    r.onsuccess = () => {
      const data = r.result
      if (db !== ready) return data.close()
      data.onversionchange = () => {
        data.close()
        if (db === ready) db = null
      }
      data.onclose = () => {
        if (db === ready) db = null
      }
      resolve(data)
    }
    r.onerror = () => reject(r.error)
  })
  db = ready
  ready.catch(() => {
    if (db === ready) db = null
  })
  return ready
}
const allStores = ['sessions', 'versions', 'snapshots']
// Finish only at transaction commit. A failed version write must roll
// back both the index entry and any change to the working canvas.
async function transaction(mode, names, fn) {
  const data = await open()
  return new Promise((resolve, reject) => {
    const tx = data.transaction(names, mode)
    let result, failure
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(failure || tx.error || Error('保存已中断'))
    const run = (action) => {
      try {
        action()
      } catch (e) {
        failure = e
        tx.abort()
      }
    }
    const read = (request, callback) => {
      request.onsuccess = () => run(() => callback(request.result))
    }
    const stores = Object.fromEntries(names.map((name) => [name, tx.objectStore(name)]))
    run(() =>
      fn(stores, read, (value) => {
        result = value
      }),
    )
  })
}
const archiveError = (message) => Object.assign(Error(message), { name: 'ArchiveError' })
export function archiveMessage(error) {
  if (error?.name === 'ArchiveError') return error.message
  if (error?.name === 'QuotaExceededError') return '本机存储空间不足。请先释放空间，再重试。'
  return '无法访问本机存储。请检查可用空间和存储权限后重试。'
}
// Private speaker material lives with a local canvas, outside of the live
// transcript. Never serialize pairing links, pending slides or connections.
export function deskData(value) {
  const rules = topicRules(value?.topicRules)
  const history = safeHistory(value?.history)
  const reel = safeReel(value?.reel, history)
  const poll = value?.poll
  const stars = Array.isArray(value?.stars) ? [...new Set(value.stars.filter(Number.isInteger))] : []
  return {
    ...(Object.hasOwn(sceneModes, value?.sceneMode) ? { sceneMode: value.sceneMode } : {}),
    ...(value?.hideNames === true ? { hideNames: true } : {}),
    ...(rules.length ? { topicRules: rules } : {}),
    ...(stars.length ? { stars } : {}),
    ...(reel ? { reel } : {}),
    ...(history.length ? { history } : {}),
    ...(poll?.kind === 'poll' && Array.isArray(poll.options)
      ? { poll: { kind: 'poll', id: poll.id, source: '现场投票', ...pollFrame(poll), shown: !!poll.shown } }
      : {}),
    notes: typeof value?.notes === 'string' ? value.notes : '',
    ideas: Array.isArray(value?.ideas)
      ? value.ideas
          .filter((idea) => typeof idea?.id === 'string' && typeof idea.text === 'string')
          .map(({ id, text, shown, curated, group }) => ({
            ...(typeof group === 'string' && group.trim()
              ? { group: Array.from(group.trim()).slice(0, 8).join('') }
              : {}),
            id,
            text,
            shown: !!shown,
            ...(curated ? { curated: true } : {}),
          }))
      : [],
  }
}
const fields = [
  'id',
  'updated',
  'title',
  'subtitle',
  'hints',
  'theme',
  'speech',
  'writer',
  'review',
  'sceneMode',
  'outline',
  'overview',
  'rejectedGroups',
  'semanticEvents',
  'acceptedEvents',
  'dismissedEvents',
  'artHistory',
  'records',
  'reviews',
  'summaryReview',
  'archiveRef',
  'restoredFrom',
  'interruptedDrafts',
  'elapsed',
  'speakerHighWater',
  'draft',
  'edit',
  'corrected',
  'needsReview',
  'pendingBatches',
  'sources',
  'aiReport',
  'positions',
  'page',
  'autoArt',
  // Store existing pictures and consumed attempts. The live permission to
  // send new subjects to GPT (artLimit) never survives closing a canvas.
  'artJobs',
  'photos',
  'cover',
  'coverSource',
  'library',
  'citations',
  'reactions',
  'emphasis',
  'previewRoute',
]
const validString = (s) => typeof s === 'string'
export function canvasData(entry) {
  if (
    !entry ||
    !validString(entry.id) ||
    !entry.id ||
    !validString(entry.title) ||
    !Array.isArray(entry.outline) ||
    !entry.outline.every(
      (row) => validString(row?.label) && Array.isArray(row.points) && row.points.every(validString),
    ) ||
    !Array.isArray(entry.records) ||
    !entry.records.every((row) => validString(row?.text)) ||
    (entry.pendingBatches != null &&
      (!Array.isArray(entry.pendingBatches) ||
        !entry.pendingBatches.every(
          (batch) =>
            Array.isArray(batch) &&
            batch.every((i) => Number.isInteger(i) && i >= 0 && i < entry.records.length),
        )))
  )
    throw archiveError('这份画布的内容不完整，无法打开。可以尝试其他版本。')
  // A stored canvas is inert. Never restore "recordNow", file handles,
  // device credentials or a request to auto-open a live presenter window.
  const data = Object.fromEntries(
    fields.filter((key) => Object.hasOwn(entry, key)).map((key) => [key, entry[key]]),
  )
  data.saving = true
  data.desk = deskData(entry.desk)
  data.page = Number.isInteger(entry.page)
    ? Math.max(0, Math.min(entry.page, Math.ceil(data.outline.length / 4) - 1))
    : 0
  if (!validString(data.speech)) data.speech = 'local'
  if (!validString(data.writer)) data.writer = 'local'
  if (data.semanticEvents)
    data.semanticEvents = Array.isArray(data.semanticEvents)
      ? data.semanticEvents.filter((e) => validString(e?.evidence) && Array.isArray(e.labels)).slice(-300)
      : []
  for (const key of ['acceptedEvents', 'dismissedEvents']) {
    if (data[key]) data[key] = Array.isArray(data[key]) ? data[key].filter(validString).slice(-300) : []
  }
  if (data.artHistory)
    data.artHistory = Array.isArray(data.artHistory)
      ? data.artHistory.filter((e) => validString(e?.id) && validString(e.topic)).slice(-256)
      : []
  if (data.artJobs) {
    data.artJobs = Array.isArray(data.artJobs)
      ? data.artJobs.filter(
          (job) =>
            validString(job?.key) &&
            validString(job.theme) &&
            (!job.src || (validString(job.src) && /^data:image\/(?:webp|png|jpeg);base64,/.test(job.src))),
        )
      : []
  }
  if (
    data.library &&
    (!Array.isArray(data.library) ||
      !data.library.every((asset) => asset && Array.isArray(asset.tags) && asset.tags.every(validString)))
  )
    throw archiveError('这份画布的素材库不完整，可以尝试其他版本。')
  if (entry.engineV2 != null) {
    const snapshot = readSnapshot(data, entry.engineV2)
    if (snapshot) data.engineV2 = snapshot
    else data.needsReview = true
  }
  // This only requires filtering on restore. It cannot enable a new engine,
  // publish anything, or grant permission to call an external service.
  if (entry.guardSources === true || entry.engineV2 != null) data.guardSources = true
  return data
}

export function archiveName(value, limit = 42) {
  const name = validString(value) && value.trim()
  if (!name || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name) || Array.from(name).length > limit)
    throw archiveError('请输入 1 至 ' + limit + ' 个字，不能包含换行或控制字符。')
  return name
}

function summary({ id, title, updated, outline, records, desk, restoredFrom }) {
  return {
    id,
    title: validString(title) ? title : '未命名画布',
    restoredFrom: validString(restoredFrom) ? restoredFrom : '',
    updated: Number(updated) || 0,
    topics: Array.isArray(outline) ? outline.length : 0,
    lines: Array.isArray(records) ? records.length : 0,
    screens: Array.isArray(desk?.history) ? desk.history.length : 0,
    labels: Array.isArray(outline) ? outline.map((row) => row?.label).filter(validString) : [],
  }
}
const latestFirst = (a, b) => b.updated - a.updated
export const saveSession = (entry) =>
  transaction('readwrite', ['sessions'], ({ sessions }) =>
    sessions.put({ ...canvasData(entry), updated: Date.now() }),
  )

export const saveVersion = (entry, label) =>
  transaction('readwrite', allStores, ({ sessions, versions, snapshots }, read, done) => {
    const name = archiveName(label)
    const data = { ...canvasData(entry), updated: Date.now() }
    const id = crypto.randomUUID()
    const info = { ...summary(data), id, canvas: data.id, name }
    sessions.put(data)
    versions.add(info)
    snapshots.add(data, id)
    done(info)
  })

// Restrict large canvases to the duration of one cursor step. Only headings
// and counts, never notes or full transcripts, are needed by the drawer.
export const listLibrary = () =>
  transaction('readonly', ['sessions', 'versions'], ({ sessions, versions }, read, done) => {
    const rows = [],
      groups = new Map()
    read(versions.getAll(), (list) => {
      for (const item of list.sort(latestFirst)) {
        if (!groups.has(item.canvas)) groups.set(item.canvas, [])
        groups.get(item.canvas).push(item)
      }
    })
    read(sessions.openCursor(), (cursor) => {
      if (!cursor) return
      rows.push(summary(cursor.value))
      cursor.continue()
    })
    done({ rows, groups })
  }).then(({ rows, groups }) =>
    rows.sort(latestFirst).map((row) => ({ ...row, versions: groups.get(row.id) || [] })),
  )

export const listSessions = () =>
  transaction('readonly', ['sessions'], ({ sessions }, read, done) => {
    read(sessions.getAll(), (list) => done(list.sort(latestFirst).map(canvasData)))
  })
export const loadSession = (id) =>
  transaction('readonly', ['sessions'], ({ sessions }, read, done) => {
    read(sessions.get(id), (item) => done(canvasData(item)))
  })
export const listVersions = (canvas) =>
  transaction('readonly', ['versions'], ({ versions }, read, done) => {
    read(versions.index('canvas').getAll(canvas), (rows) => done(rows.sort(latestFirst)))
  })

function checkVersion(row, canvas) {
  if (!row || row.canvas !== canvas) throw archiveError('这个版本已不存在，请刷新画布库。')
}
export const restoreVersion = (canvas, id) =>
  transaction('readwrite', allStores, ({ sessions, versions, snapshots }, read, done) => {
    read(versions.get(id), (row) => {
      checkVersion(row, canvas)
      read(snapshots.get(id), (snapshot) => {
        if (snapshot?.id !== canvas) throw archiveError('这个版本的数据不完整，原画布未更改。')
        // Work in a new canvas. Autosave can never overwrite the source.
        const data = canvasData(snapshot)
        const copy = {
          ...data,
          id: crypto.randomUUID(),
          // Only the library shows this badge. Keep the presentation title
          // and the saved report's source fingerprint exactly as recorded.
          restoredFrom: row.name,
          updated: Date.now(),
        }
        sessions.add(copy)
        done(copy)
      })
    })
  })
export const renameSession = (id, label) =>
  transaction('readwrite', ['sessions'], ({ sessions }, read) => {
    read(sessions.get(id), (row) => {
      if (!row) throw archiveError('画布已不存在，请刷新画布库。')
      const { restoredFrom, ...item } = row
      sessions.put({ ...item, title: archiveName(label, 11), updated: Date.now() })
    })
  })
export const renameVersion = (canvas, id, label) =>
  transaction('readwrite', ['versions'], ({ versions }, read) => {
    read(versions.get(id), (row) => {
      checkVersion(row, canvas)
      versions.put({ ...row, name: archiveName(label) })
    })
  })
export const removeVersion = (canvas, id) =>
  transaction('readwrite', ['versions', 'snapshots'], ({ versions, snapshots }, read) => {
    read(versions.get(id), (row) => {
      checkVersion(row, canvas)
      versions.delete(id)
      snapshots.delete(id)
    })
  })

export const removeSession = (id, expected) =>
  transaction('readwrite', allStores, ({ sessions, versions, snapshots }, read) => {
    read(sessions.get(id), (row) => {
      read(versions.index('canvas').getAllKeys(id), (keys) => {
        if (
          expected &&
          (!row ||
            (Number(row.updated) || 0) !== expected.updated ||
            keys.length !== expected.versions.length ||
            expected.versions.some(({ id }) => !keys.includes(id)))
        )
          throw archiveError('画布或版本已变更。请刷新画布库后再确认删除。')
        for (const key of keys) {
          versions.delete(key)
          snapshots.delete(key)
        }
        sessions.delete(id)
      })
    })
  })

export const fileName = (name) => name.replace(/[\\/:*?"<>|]/g, '-')
export function downloadFile(name, blob) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName(name)
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 8000)
}

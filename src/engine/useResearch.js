import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { approvedGlossary, enrichGraph } from './enrichment.js'
import { api, serverAvailable } from '../ai.js'

const closed = { glossary: [] }
function end(access) {
  if (!access?.grant) return
  api('research-access', { action: 'revoke', sessionId: access.sessionId, grant: access.grant }).catch(
    () => {},
  )
}
// Consent is short-lived and presenter-only. Never write it to a saved scene.
export function useResearch({ projection, stage, shadow, mode, infinite, paused, manual, hidden }) {
  const sessionId = stage?.id
  const permitted = !!(
    serverAvailable &&
    infinite &&
    mode === 'on' &&
    stage &&
    stage.allowUpload !== false &&
    (!stage.showcase || stage.exploration === true) &&
    !stage.needsReview &&
    !stage.summaryReview &&
    !projection?.failed &&
    !hidden
  )
  const [config, setConfig] = useState(closed)
  const [busy, setBusy] = useState(false)
  const [message, note] = useState('')
  const [epoch, refresh] = useState(0)
  const active = useRef(null),
    identity = useRef(null)
  const jobs = useRef(new Map()),
    cache = useRef(new Map())
  const clear = useCallback(() => {
    identity.current = null
    for (const job of jobs.current.values()) job.abort()
    jobs.current.clear()
    cache.current.clear()
    end(active.current)
    active.current = null
  }, [])
  useEffect(() => {
    clear()
    setConfig(closed)
    setBusy(false)
    note('')
    return clear
  }, [sessionId, permitted, clear])
  const revoke = useCallback(() => {
    clear()
    setConfig((c) => ({ glossary: c.glossary, sessionId }))
    setBusy(false)
    note('')
  }, [clear, sessionId])
  const access = config.sessionId === sessionId && permitted && config.expiresAt > Date.now() ? config : null
  async function authorize({ search, images, verify, discover }) {
    if (!permitted || busy || (!search && !images)) return
    clear()
    const target = (identity.current = {})
    setBusy(true)
    note('')
    try {
      const result = await api('research-access', {
        action: 'enable',
        approved: true,
        publicEvent: true,
        sessionId,
        search,
        images,
        discover,
        glossary: config.glossary,
      })
      const next = { ...result, sessionId, search, images, verify, discover, glossary: config.glossary }
      if (identity.current !== target) return end(next)
      active.current = next
      setConfig(next)
    } catch (e) {
      if (identity.current === target) note(e.message)
    } finally {
      if (identity.current === target) setBusy(false)
    }
  }
  async function importGlossary(file) {
    if (!file || busy || access) return
    const target = (identity.current = {})
    try {
      if (file.size > 24000) throw Error()
      const value = JSON.parse(await file.text())
      const selected = approvedGlossary(value)
      if (!selected.length || selected.length !== value.length) throw Error()
      if (target === identity.current) {
        setConfig({ sessionId, glossary: selected })
        note('已导入 ' + selected.length + ' 个公开词条')
      }
    } catch {
      if (target === identity.current) note('请检查词表格式、词名和公开来源，限 40 条、24 KB。')
    }
  }
  const value = useMemo(() => {
    if (!projection?.graph || !infinite) return { graph: projection?.graph, requests: [] }
    return enrichGraph(projection.graph, projection, shadow.current?.rows, {
      sessionId,
      role: 'presenter',
      hidden,
      preview: mode === 'preview',
      paused,
      manual,
      allowNetwork: !!access,
      publicEvent: !!access,
      allowSearch: access?.search,
      allowImages: access?.images && stage.allowArt !== false,
      verify: access?.verify,
      discover: access?.discover,
      glossary: config.sessionId === sessionId ? config.glossary : [],
      authorizedExample: !!access && stage?.exploration === true,
      expiresAt: access?.expiresAt,
      generation: access?.expiresAt,
      cache: cache.current,
    })
  }, [projection, shadow, stage, sessionId, hidden, mode, paused, infinite, manual, access, config, epoch])
  useEffect(() => {
    const pending = jobs.current
    const valid = new Set(value.requests.map((r) => r.key))
    for (const [key, c] of pending)
      if (!valid.has(key)) {
        c.abort()
        pending.delete(key)
      }
    if (!access || active.current !== access) return
    const store = cache.current
    for (const { key, body } of value.requests) {
      if (pending.size >= 2) break
      if (pending.has(key)) continue
      const controller = new AbortController()
      pending.set(key, controller)
      api('enrichment', { ...body, grant: access.grant }, controller.signal)
        .then((response) => {
          if (controller.signal.aborted || active.current !== access) return
          if (response.status === 'denied' || !Number.isFinite(response.expiresAt))
            throw Error('授权失效，已暂停外查')
          store.set(key, response)
          if (store.size > 100) store.delete(store.keys().next().value)
          note(
            (body.mode === 'image' ? '图片' : '资料') +
              ({
                ok: '已核实',
                miss: '缺少可信来源，保留本地内容',
                timeout: '查询超时，保留本地内容',
                budget: '已用完本场查询额度',
                busy: '稍后重试',
              }[response.status] || '暂不可用'),
          )
        })
        .catch((e) => {
          if (!controller.signal.aborted && active.current === access) {
            revoke()
            note(e.message)
          }
        })
        .finally(() => {
          if (pending.get(key) === controller) {
            pending.delete(key)
            refresh((v) => v + 1)
          }
        })
    }
    const now = Date.now()
    const until = Math.min(
      access.expiresAt,
      ...[...store.values()].map((c) => c.expiresAt).filter((t) => t > now),
    )
    const t = setTimeout(
      () => {
        if (access.expiresAt <= Date.now()) revoke()
        else refresh((v) => v + 1)
      },
      Math.max(1, until - now + 2),
    )
    return () => clearTimeout(t)
  }, [access, value, epoch, revoke])
  return {
    graph: value.graph,
    enabled: !!access,
    permitted,
    busy,
    message,
    authorize,
    revoke,
    importGlossary,
    count: config.glossary.length,
    clearWords: () => {
      revoke()
      setConfig(closed)
    },
  }
}

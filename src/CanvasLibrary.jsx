import React, { useLayoutEffect, useState, useRef, useEffect } from 'react'
import {
  Archive,
  AudioLines,
  ChevronDown,
  ChevronRight,
  Clock3,
  FolderOpen,
  History,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import {
  archiveMessage,
  listLibrary,
  listVersions,
  loadSession,
  removeSession,
  removeVersion,
  renameSession,
  renameVersion,
  restoreVersion,
} from './sessions.js'
import { ListeningArchive } from './ListeningArchive.jsx'
import './canvasLibrary.css'

function when(value, seconds = false) {
  if (!value) return '较早'
  return new Date(value).toLocaleString('zh-CN', {
    year: new Date(value).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: seconds ? '2-digit' : undefined,
    hour12: false,
  })
}
function useModal(enabled = true) {
  const dialog = useRef(null)
  useLayoutEffect(() => {
    if (!enabled) return
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [enabled])
  return dialog
}
const stop = (e) => e.stopPropagation()
function Facts({ item }) {
  return (
    <small>
      {item.topics} 个话题 · {item.lines} 段发言{item.screens > 0 && ' · ' + item.screens + ' 屏回放'}
    </small>
  )
}

function Confirm({ action, back, run, busy, error }) {
  const { type, canvas, version } = action
  const isName = type === 'rename'
  const restoring = type === 'restore'
  const label = version?.name || canvas.title
  const title = restoring ? '恢复为新画布' : (isName ? '重命名' : '删除') + (version ? '存档' : '画布')
  const [draft, set] = useState(label)
  const input = useRef(null)
  useLayoutEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])
  function submit(e) {
    e.preventDefault()
    if (busy) return
    const id = canvas.id
    if (restoring) return run(() => restoreVersion(id, version.id), true)
    if (isName) return run(() => (version ? renameVersion(id, version.id, draft) : renameSession(id, draft)))
    return run(() => (version ? removeVersion(id, version.id) : removeSession(id, canvas)))
  }
  return (
    <form className="ca-confirm" onSubmit={submit}>
      <h3>{title}</h3>
      <strong>{label}</strong>
      <p>
        {when((version || canvas).updated, true)}　<Facts item={version || canvas} />
      </p>
      {isName ? (
        <input
          ref={input}
          aria-label={version ? '存档名称' : '画布名称'}
          value={draft}
          onChange={(e) => set(e.target.value)}
          maxLength={version ? 42 : 11}
        />
      ) : restoring ? (
        <p>将在本机新建一个副本，保留当前画布和所有存档。打开后可以继续编辑。</p>
      ) : version ? (
        <p>只会移除这个版本。当前画布和其他存档会保留。删除后无法恢复。</p>
      ) : (
        <p>
          将永久删除这张画布、原文、讲者备注、观众投稿及全部 <b>{canvas.versions.length} 个存档</b>
          。此操作无法撤销。
        </p>
      )}
      {error && (
        <p className="ca-error" role="alert">
          {error}
        </p>
      )}
      <div className="ca-actions">
        <button autoFocus={!isName} type="button" disabled={busy} onClick={back}>
          取消
        </button>
        <button
          type="submit"
          className={type === 'delete' ? 'ca-danger' : 'ca-primary'}
          disabled={busy || (isName && !draft.trim())}
        >
          {busy ? '处理中…' : isName ? '保存名称' : restoring ? '创建并打开副本' : '确认删除'}
        </button>
      </div>
    </form>
  )
}

export function Library({ close, enter, archive, showArchive }) {
  const dialog = useModal(!archive)
  const [rows, set] = useState(null)
  const [query, search] = useState('')
  const [expanded, expand] = useState(null)
  const [action, select] = useState(null)
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const request = useRef(0)
  async function reload() {
    const rev = ++request.current
    fail('')
    try {
      const result = await listLibrary()
      if (rev === request.current) set(result)
    } catch (e) {
      if (rev === request.current) fail(archiveMessage(e))
    }
  }
  useEffect(() => {
    reload()
    return () => {
      request.current++
    }
  }, [])
  function back() {
    if (busy) return
    if (action) {
      select(null)
      fail('')
    } else close()
  }
  async function run(operation, open = false) {
    if (busy) return
    wait(true)
    fail('')
    try {
      const result = await operation()
      if (open) return enter(result)
      select(null)
      await reload()
    } catch (e) {
      fail(archiveMessage(e))
    } finally {
      wait(false)
    }
  }
  const needle = query.trim().toLowerCase()
  const matches = (item) =>
    [item.title, item.name, item.restoredFrom, ...item.labels].some((s) => s?.toLowerCase().includes(needle))
  const filtered = (rows || []).filter((row) => matches(row) || row.versions.some(matches))
  function ask(type, canvas, version) {
    fail('')
    select({ type, canvas, version })
  }
  const total = rows?.reduce((n, k) => n + k.versions.length, 0)
  if (archive) return <ListeningArchive fromLibrary close={() => showArchive(false)} enter={enter} />
  return (
    <dialog
      className="loom-drawer ca-drawer"
      aria-label="画布库"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        back()
      }}
      onKeyDown={stop}
      onClick={(e) => {
        if (e.target === e.currentTarget && e.clientX > e.currentTarget.getBoundingClientRect().right) back()
      }}
    >
      <header>
        <strong>画布库</strong>
        <button disabled={busy} aria-label={action ? '返回画布库' : '关闭画布库'} onClick={back}>
          <X size={18} />
        </button>
      </header>
      {action ? (
        <Confirm {...{ action, back, run, busy, error }} />
      ) : (
        <>
          <button className="ca-auditions" onClick={() => showArchive(true)} disabled={busy}>
            <AudioLines size={22} />
            <span>
              <b>实测档案</b>
              <small>7 段录音 · 多轮转写与摘要对比</small>
            </span>
            <ChevronRight size={16} />
          </button>
          <div className="ca-row ca-heading">
            <b>本机画布 {rows && '· ' + rows.length}</b>
            <small>{!!total && total + ' 个存档'}</small>
            <button disabled={busy} aria-label="刷新画布库" title="刷新画布库" onClick={reload}>
              <RefreshCw size={14} />
            </button>
          </div>
          {(!!rows?.length || query) && (
            <label className="ca-search">
              <Search size={15} />
              <input
                type="search"
                value={query}
                aria-label="搜索画布和存档"
                placeholder="搜索画布、话题或存档名称"
                onChange={(e) => {
                  search(e.target.value)
                  expand(null)
                }}
              />
            </label>
          )}
          {error && (
            <p role="alert" className="ca-error">
              {error} <button onClick={reload}>重试</button>
            </p>
          )}
          {!rows ? (
            !error && <p role="status">正在读取本机画布…</p>
          ) : !rows.length ? (
            <div className="loom-empty">
              <FolderOpen size={35} />
              <b>还没有保存的画布</b>
              <p>新画布会自动保存到本机。编辑时点击「存档」，就能保留一个独立版本。</p>
              <button onClick={close}>
                <Plus size={15} />
                新建画布
              </button>
            </div>
          ) : !filtered.length ? (
            <p className="ca-no-results">
              没有匹配的画布或存档。<button onClick={() => search('')}>清空搜索</button>
            </p>
          ) : (
            filtered.map((row) => {
              const searchHit = needle && !matches(row)
              const show = expanded === row.id || (expanded === null && !!searchHit)
              const versions = searchHit ? row.versions.filter(matches) : row.versions
              return (
                <article key={row.id} className="ca-item" data-open={show}>
                  <div className="loom-session">
                    <button disabled={busy} onClick={() => run(() => loadSession(row.id), true)}>
                      <Layers size={18} />
                      <span>
                        <strong title={row.restoredFrom ? '恢复自「' + row.restoredFrom + '」' : row.title}>
                          {row.title}
                          {row.restoredFrom && '·副本'}
                        </strong>
                        <small>
                          {when(row.updated)} · {row.topics} 个话题
                        </small>
                      </span>
                    </button>
                    <button
                      disabled={busy}
                      aria-label={'重命名画布' + row.title}
                      title="重命名画布"
                      onClick={() => ask('rename', row)}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      disabled={busy}
                      aria-label={'删除' + row.title}
                      title="删除画布"
                      onClick={() => ask('delete', row)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <button
                    disabled={busy}
                    className="ca-versions"
                    aria-label={row.title + '的存档历史'}
                    aria-expanded={show}
                    onClick={() => expand(show ? false : row.id)}
                  >
                    <History size={14} />
                    {searchHit ? '匹配的存档' : '存档历史'} · {versions.length}
                    <ChevronDown size={14} />
                  </button>
                  {show && (
                    <section aria-label="存档历史" className="ca-history">
                      {!row.versions.length && (
                        <p>还没有命名存档。打开画布，点击底部「存档」保存当前版本。</p>
                      )}
                      {versions.map((v) => (
                        <div key={v.id} className="ca-version">
                          <div className="ca-row">
                            <strong>{v.name}</strong>
                            <button
                              title="重命名存档"
                              aria-label={'重命名存档' + v.name}
                              onClick={() => ask('rename', row, v)}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              title="删除存档"
                              aria-label={'删除存档' + v.name}
                              onClick={() => ask('delete', row, v)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                          <small>
                            <Clock3 size={12} /> {when(v.updated, true)}
                          </small>
                          {v.labels.length > 0 && (
                            <p>
                              {v.labels.slice(0, 4).join(' / ')}
                              {v.labels.length > 4 ? '…' : ''}
                            </p>
                          )}
                          <div className="ca-row">
                            <Facts item={v} />
                            <button className="ca-restore" onClick={() => ask('restore', row, v)}>
                              <Undo2 size={14} />
                              恢复为副本
                            </button>
                          </div>
                        </div>
                      ))}
                    </section>
                  )}
                </article>
              )
            })
          )}
        </>
      )}
    </dialog>
  )
}

export function SaveDialog({ close, save, session, recording }) {
  const dialog = useModal()
  const [name, type] = useState(() => session.title + ' · ' + when(Date.now(), true))
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [versions, set] = useState([])
  const input = useRef(null)
  useLayoutEffect(() => {
    input.current.focus()
    input.current.select()
  }, [])
  useEffect(() => {
    let valid = true
    listVersions(session.id)
      .then((rows) => {
        if (valid) set(rows)
      })
      .catch((e) => {
        if (valid) fail(archiveMessage(e))
      })
    return () => {
      valid = false
    }
  }, [session.id])
  async function submit(e) {
    e.preventDefault()
    if (!name.trim() || busy) return
    wait(true)
    fail('')
    try {
      await save(name)
      close()
    } catch (e) {
      fail(archiveMessage(e))
      wait(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      className="ca-save"
      aria-label="存档当前画布"
      onKeyDown={stop}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <form onSubmit={submit}>
        <header className="ca-row">
          <Archive size={19} />
          <strong>存档当前画布</strong>
          <button type="button" aria-label="关闭存档" disabled={busy} onClick={close}>
            <X size={18} />
          </button>
        </header>
        <label>
          存档名称
          <input
            ref={input}
            value={name}
            maxLength={42}
            aria-label="存档名称"
            onChange={(e) => type(e.target.value)}
          />
        </label>
        <p>
          在本机保留独立版本，含已写入的发言、画布、讲者备注和演示回放。以后可从首页「画布库」恢复为副本。
        </p>
        {!session.saving && <p>存档后，这张画布将开启本机自动保存。</p>}
        {recording && <p>录音和实时草稿不会写入存档。</p>}
        {!!versions.length && (
          <div className="ca-recent">
            <small>最近一次存档 · {when(versions[0].updated, true)}</small>
            <b>{versions[0].name}</b>
          </div>
        )}
        {error && (
          <p className="ca-error" role="alert">
            {error} 请重试。
          </p>
        )}
        <div className="ca-actions">
          <button type="button" disabled={busy} onClick={close}>
            取消
          </button>
          <button type="submit" disabled={busy || !name.trim()} className="ca-primary">
            {busy ? '正在存档…' : '保存版本'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

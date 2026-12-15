import React, { useCallback, useLayoutEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { QrCode, X } from 'lucide-react'
import { ModalLayer } from './ModalLayer'
import { audienceMap } from './engine/audienceMap.js'
import './mapRoom.css'

export function useMapRoom({ sessionId, shadow }) {
  const room = useRef(null)
  const [status, set] = useState({})
  const [visible, setVisible] = useState(false)
  const [restricted, lock] = useState(false)
  const [show, project] = useState(false)
  const stop = useCallback(() => {
    const old = room.current
    room.current = null
    if (old?.ws.readyState === 1) old.ws.send(JSON.stringify({ type: 'revoke' }))
    old?.ws.close()
    set({})
    project(false)
  }, [])
  useLayoutEffect(() => {
    if (!sessionId) {
      stop()
      setVisible(false)
    }
    return () => {
      if (room.current) stop()
    }
  }, [sessionId, stop])
  function start() {
    stop()
    if (!sessionId) return
    set({ connecting: true })
    const ws = new WebSocket(
      'ws://' + location.host + '/api/forma/map-room?restricted=' + (restricted ? '1' : '0'),
    )
    const state = { sessionId, ws, version: 0 }
    room.current = state
    ws.onmessage = async (e) => {
      if (room.current !== state) return
      const m = JSON.parse(e.data)
      if (m.pulse) return ws.send(JSON.stringify({ type: 'pulse', version: state.version }))
      if (m.paint) {
        shadow.current?.mapTiming('mobile-paint', m.paint.version, m.paint.ms)
        return
      }
      if (m.error) return set((s) => ({ ...s, error: m.error }))
      if (m.link) {
        state.ready = true
        let qr
        try {
          qr = await QRCode.toDataURL(m.link, { width: 448, margin: 3, color: { dark: '#143d36' } })
        } catch {
          if (room.current === state) {
            stop()
            set({ error: '二维码生成失败，请重新开启' })
          }
          return
        }
        if (room.current === state)
          set((s) => ({ ...s, link: m.link, qr, code: m.code, expiresAt: m.expiresAt, connecting: false }))
      }
      if ('members' in m && room.current === state) set((s) => ({ ...s, members: m.members }))
    }
    ws.onclose = () => {
      if (room.current === state) {
        room.current = null
        project(false)
        set((s) => ({ error: s.error || '本场浏览已结束，请重新开启' }))
      }
    }
    ws.onerror = () =>
      set((s) => (room.current === state ? { ...s, error: '无法开启，请使用本机工作台' } : s))
  }
  function publish(frame) {
    const state = room.current
    if (!state?.ready || state.sessionId !== sessionId || state.ws.readyState !== 1) return
    const graph = frame?.infinite?.graph,
      focus = frame?.infinite?.view?.focusId || frame?.infinite?.view?.anchor?.primaryId
    if (state.version && state.graph === graph && state.focus === focus && state.black === !!frame?.blackout)
      return
    Object.assign(state, { graph, focus, black: !!frame?.blackout })
    let map, err
    try {
      map = audienceMap(frame)
    } catch {
      err = '公开画布过大或格式不符，已暂停观众显示'
    }
    if (state.err !== err) {
      state.err = err
      set((s) => ({ ...s, error: err }))
    }
    const version = ++state.version
    state.ws.send(JSON.stringify(map ? { type: 'publish', version, map } : { type: 'blackout', version }))
    if (map) shadow.current?.mapTiming('mobile-publish', version)
  }
  const trigger = sessionId && (
    <button
      aria-label="观众扫码浏览"
      title="观众扫码浏览 · 只读"
      onClick={() => setVisible(true)}
      aria-pressed={!!status.link}
    >
      <QrCode size={17} />
      <span className="room-trigger">扫码{status.link ? ' · ' + (status.members || 0) : '浏览'}</span>
    </button>
  )
  const close = () => setVisible(false)
  const dialog = visible && sessionId && (
    <ModalLayer label="观众扫码浏览" close={close}>
      <section className="dialog map-room">
        <div className="side-title">
          <h2>观众扫码浏览</h2>
          <button className="tool" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        {status.link ? (
          <>
            <img className="room-qr" alt="观众只读画布二维码" src={status.qr} />
            <p>
              <strong>{status.members || 0} 人在线</strong> ·{' '}
              {new Date(status.expiresAt).toLocaleTimeString('zh-CN', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              })}{' '}
              失效
            </p>
            {status.code && (
              <p>
                入场码 <strong className="pin">{status.code}</strong> · 仅告诉受邀观众
              </p>
            )}
            <label>
              <input type="checkbox" checked={show} onChange={(e) => project(e.target.checked)} />
              在大屏右下角展示二维码
            </label>
            <p>扫码后可自由缩放和查看公开节点。黑屏会同步到手机，关闭此面板后分享继续。</p>
            <div className="cta">
              <button
                className="secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(status.link)
                    set((s) => ({ ...s, copied: true }))
                  } catch {
                    set((s) => ({ ...s, manual: true }))
                  }
                }}
              >
                {status.copied ? '已复制' : '复制链接'}
              </button>
              <button className="confirm" onClick={stop}>
                结束分享
              </button>
            </div>
            {status.manual && (
              <input readOnly value={status.link} aria-label="浏览链接" onFocus={(e) => e.target.select()} />
            )}
          </>
        ) : (
          <>
            <QrCode size={48} />
            <p>同一可信局域网内，最多 100 人浏览这张公开画布。每个人可以独立探索，也可以跟随讲者。</p>
            <label>
              <input
                type="checkbox"
                checked={restricted}
                onChange={(e) => lock(e.target.checked)}
                disabled={status.connecting}
              />
              需要六位入场码
            </label>
            <p>
              局域网 HTTP
              连接。链接两小时内有效，退出新版画布即失效。观众无法遥控讲台，无法查看未公开的原话与核对内容。
            </p>
            <div className="cta">
              <button className="confirm" disabled={status.connecting} onClick={start}>
                {status.connecting ? '正在开启…' : '开启只读浏览'}
              </button>
            </div>
          </>
        )}
        {status.error && <p role="alert">{status.error}</p>}
      </section>
    </ModalLayer>
  )
  return { trigger, dialog, publish, qr: show && sessionId ? status.qr : undefined }
}

export function MapBadge({ qr }) {
  return qr ? (
    <aside className="map-join">
      <img src={qr} alt="扫码进入本场公开画布" />
      <span>扫码看画布</span>
    </aside>
  ) : null
}

import React, { useRef, useState, useEffect, useCallback } from 'react'
import QRCode from 'qrcode'
import { X, Smartphone } from 'lucide-react'
export function useRemote({ nodes, focus, title, demo, playing, command }) {
  const sock = useRef(null),
    handler = useRef(command),
    view = useRef(null),
    presenter = useRef(null)
  const [info, set] = useState({})
  handler.current = command
  const display = () => presenter.current?.message || view.current
  const bindPresenter = useCallback((data, action) => {
    const previous = display()
    presenter.current = data ? { message: JSON.stringify({ type: 'view', ...data }), action } : null
    if (previous !== display() && sock.current?.readyState === 1) sock.current.send(display())
  }, [])
  useEffect(() => {
    const items = nodes
      .filter((n) => n.kind === 'branch')
      .flatMap((hub) => [hub, ...nodes.filter((n) => n.group === hub.id && n.id !== hub.id)])
      .map((n) => ({ id: n.id, label: n.headline || n.label, branch: n.kind === 'branch' }))
    view.current = JSON.stringify({ type: 'view', title, focus, items, playing, demo })
    if (!presenter.current && sock.current?.readyState === 1) sock.current.send(view.current)
  }, [nodes, focus, title, playing, demo])
  function stop() {
    const old = sock.current
    sock.current = null
    old?.close()
    set({})
  }
  useEffect(() => () => sock.current?.close(), [])
  function start() {
    stop()
    const socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/forma/remote')
    sock.current = socket
    set({ starting: true })
    socket.onopen = () => socket.send(display())
    socket.onmessage = async ({ data }) => {
      if (sock.current !== socket) return
      const msg = JSON.parse(data)
      if (msg.error) set({ error: msg.error })
      if (msg.link) {
        const qr = await QRCode.toDataURL(msg.link, { width: 420, margin: 2, color: { dark: '#14234b' } })
        if (sock.current === socket) set((v) => ({ ...v, link: msg.link, qr, starting: false }))
      }
      if ('connected' in msg) set((v) => ({ ...v, connected: msg.connected }))
      if (msg.command) {
        if (presenter.current) presenter.current.action(msg)
        else if (!msg.revision) handler.current(msg)
      }
    }
    socket.onclose = () => {
      if (sock.current === socket) set((v) => ({ error: v.error || '连接已结束，可重新启用遥控' }))
    }
  }
  const dialog = (close) => (
    <div className="veil" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <section className="dialog remote" role="dialog" aria-label="手机遥控">
        <div className="side-title">
          <h2>手机遥控</h2>
          <button className="tool" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        {info.qr ? (
          <>
            <img src={info.qr} width="214" alt="手机遥控配对二维码" />
            <p>
              <strong>{info.connected ? '手机已连接' : '请用同一局域网的手机扫码'}</strong>
            </p>
            <p>关闭此面板后遥控继续有效。连接结束后二维码失效。</p>
            <div className="cta">
              <button
                className="secondary"
                onClick={() =>
                  navigator.clipboard
                    .writeText(info.link)
                    .then(() => set((v) => ({ ...v, copied: true })))
                    .catch(() => set((v) => ({ ...v, copyFailed: true })))
                }
              >
                {info.copied ? '已复制' : '复制配对链接'}
              </button>
              <button className="confirm" onClick={stop}>
                停止遥控
              </button>
            </div>
            {info.copyFailed && (
              <input aria-label="配对链接" value={info.link} readOnly onFocus={(e) => e.target.select()} />
            )}
          </>
        ) : (
          <>
            <Smartphone size={42} color="#345eff" />
            <p>手机可聚焦导图。打开工作台后，手机可按编号和类型选画面、确认上屏。请只让讲者本人配对。</p>
            <p>请在可信局域网使用。临时配对链接支持一部手机，采用局域网 HTTP 连接。</p>
            {info.error && <p className="error">{info.error}</p>}
            <div className="cta">
              <button className="confirm" disabled={info.starting} onClick={start}>
                {info.starting ? '正在开启…' : '启用手机遥控'}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  )
  return { dialog, bindPresenter, active: !!info.link, connected: info.connected, stop }
}

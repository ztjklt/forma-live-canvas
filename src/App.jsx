import React, { useState, useRef, useMemo, useEffect, useLayoutEffect, useCallback } from 'react'
import {
  ArrowLeft,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  Scan,
  Focus,
  Minus,
  Plus,
  X,
  Trash2,
} from 'lucide-react'
import { savePoster } from './Poster'
import { useRemote } from './Remote'
import { StudioSetup, useStudio } from './Studio.jsx'
import { liveMap, liveMarkdown } from './live'
import { Board, Spotlight } from './Board'
import { Header, Transcript, Dialog } from './Controls'
import { Player, duration, transcript } from './Player'
import {
  scenes,
  titles,
  createMap,
  portraitMap,
  balancedMap,
  boardLayout,
  parentOf,
  getCamera,
  zoomAt,
  phaseAt,
  durationLabel,
  exportMarkdown,
  speakers,
  clamp,
  soundtrack,
} from './model'

const DOC = 'forma-interview-1'
const fresh = { name: '创作者访谈 · 第 01 期', positions: {}, extras: [] }
const isAudience = location.hash.startsWith('#project-')
function loadDoc() {
  try {
    const stored = JSON.parse(localStorage.getItem(DOC))
    if (stored?.name && stored.positions && Array.isArray(stored.extras)) return stored
  } catch {}
  return fresh
}
const channelId = isAudience ? location.hash.slice(1) : 'project-' + Math.random().toString(36).slice(2)
const relay =
  location.protocol !== 'file:' && typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel(channelId)
    : null
const yes = (e) => e.target.closest('input,select,textarea,[contenteditable=true]')
const full = () => {
  const el = document.documentElement
  if (!document.fullscreenElement) el.requestFullscreen?.().catch(() => {})
}
const closeFull = () => {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
}

export default function App() {
  const [doc, change] = useState(loadDoc)
  const [saved, setSaved] = useState(true)
  const [menu, setMenu] = useState('')
  const [modal, setModal] = useState('')
  const [sidebar, toggleSide] = useState(false)
  const [stage, setStage] = useState(isAudience)
  const [toast, notify] = useState('')
  const [playing, setPlaying] = useState(false),
    [time, setTime] = useState(0),
    [preview, setPreview] = useState(true)
  const [focus, setFocus] = useState('root'),
    [follow, setFollow] = useState(true)
  const [muted, setMute] = useState(false),
    [rate, setRate] = useState(1)
  const [manual, setManual] = useState(null),
    [instant, setInstant] = useState(false)
  const [size, measure] = useState({ w: window.innerWidth, h: window.innerHeight - 68 })
  const [busy, setBusy] = useState(false)
  const [projected, setProjected] = useState(null)
  const [positions, reposition] = useState({})
  const [remote, setRemote] = useState(null)
  const [audienceConnected, setAudienceConnected] = useState(false)
  const [selection, setSelection] = useState(null)
  const audio = useRef(null),
    viewport = useRef(null),
    messageTimeout = useRef(0),
    wheelTimeout = useRef(0)
  const gestures = useRef({ pointers: new Map() }),
    blockClick = useRef(false),
    stageTimeout = useRef(null)
  const audienceWindow = useRef(null),
    latest = useRef(null),
    camRef = useRef(null)
  const say = useCallback((msg) => {
    notify(msg)
    clearTimeout(messageTimeout.current)
    messageTimeout.current = setTimeout(() => notify(''), 2900)
  }, [])
  const studio = useStudio({
    positions,
    followPage: !manual && focus === 'root',
    say,
    openPanel: toggleSide,
    resetCamera: () => {
      reposition({})
      go('root', false)
    },
  })
  const live = isAudience ? projected : studio.session
  const layout = boardLayout(size.w, size.h)
  const portrait = layout === 'portrait'
  const balanced = layout === 'balanced'
  const index = phaseAt(transcript, time)
  const line = transcript[index]
  const ended = time >= duration - 0.02 && !playing
  const replay = !preview && !ended
  const nodes = useMemo(() => {
    const items = live ? liveMap(live, positions) : createMap(doc.positions, doc.extras)
    return portrait ? portraitMap(items) : balanced ? balancedMap(items) : items
  }, [doc, live, positions, portrait, balanced])
  const sceneList = scenes.filter((id) => nodes.some((n) => n.id === id))
  const labelOf = (id) => nodes.find((n) => n.id === id)?.label || titles[id]
  const group = parentOf(nodes, focus)
  useEffect(() => {
    if (live && !nodes.some((n) => n.id === focus)) setFocus('root')
  }, [nodes, focus, live])
  const shown = useMemo(() => {
    if (live || preview || ended || !follow || manual) return new Set(nodes.map((n) => n.id))
    const ids = new Set(transcript.slice(0, index + 1).map((t) => t.node))
    for (const n of nodes) if (n.user && ids.has(n.group)) ids.add(n.id)
    return ids
  }, [index, preview, ended, follow, !!manual, nodes, live])
  const isNarrow = size.w < 790
  const selected = nodes.find((n) => n.id === focus)
  const closeup = !!selected && focus !== group && !manual
  const sub = !live && !stage && !isAudience && replay && !closeup
  const top = !stage && (manual || focus !== 'root') ? 48 : 0
  const bottom = stage ? 0 : (isNarrow ? 130 : 92) + (sub ? (isNarrow ? 94 : 71) : 0)
  const space = {
    x: size.w / 2,
    y: (size.h + top - bottom) / 2,
    w: size.w,
    h: Math.max(80, size.h - top - bottom),
  }
  // Reserve all four speaking positions from the first point onward.
  const frameNodes = useMemo(
    () =>
      live && !portrait && !balanced
        ? [...nodes, { x: -633, y: -236, w: 0, h: 0 }, { x: 633, y: 236, w: 0, h: 0 }]
        : nodes,
    [nodes, portrait, live],
  )
  const fit = getCamera(frameNodes, 'root', space)
  const story = !live && replay && follow && !manual
  const intro = (story && index === 0) || (live && nodes.length === 1)
  const targetCam = getCamera(frameNodes, focus, space, { story, intro })
  const localCam = manual || targetCam
  const cam =
    isAudience && remote
      ? {
          s: remote.k * fit.s,
          x: space.x - remote.x * remote.k * fit.s,
          y: space.y - remote.y * remote.k * fit.s,
        }
      : localCam
  camRef.current = cam
  const zoom = Math.round((cam.s / fit.s) * 100)

  const go = useCallback((id, manualChoice = true) => {
    setInstant(false)
    setManual(null)
    setFocus(id)
    if (manualChoice) setFollow(false)
    setSelection(null)
    setMenu('')
  }, [])
  const all = () => go('root')
  function seek(to, play = false) {
    const a = audio.current
    if (!a) return
    const t = clamp(to, 0, duration)
    a.currentTime = t
    setPreview(false)
    setTime(t)
    setSelection(null)
    if (t >= duration) {
      a.pause()
      setPlaying(false)
      go('root', false)
      return
    }
    if (follow || play || !playing) {
      const id = transcript[phaseAt(transcript, t)].node
      go(parentOf(nodes, id), false)
      setFollow(true)
    }
    if (play) a.play().catch(() => say('请点击播放按钮启用声音'))
  }
  function togglePlayback() {
    if (live) return
    if (playing) {
      audio.current.pause()
      return
    }
    if (ended || preview) {
      if (!follow && !ended) {
        setPreview(false)
        setTime(0)
        audio.current.currentTime = 0
        audio.current.play().catch(() => say('请点击播放按钮重试'))
        return
      }
      seek(0, true)
      return
    }
    audio.current.play().catch(() => say('请点击播放按钮重试'))
  }
  function resetPlayback() {
    audio.current?.pause()
    if (audio.current) audio.current.currentTime = 0
    setPlaying(false)
    setPreview(true)
    setTime(0)
    setFollow(true)
    go('root', false)
  }
  function turnAuto() {
    const next = !follow
    setFollow(next)
    if (next) go(replay ? parentOf(nodes, line.node) : 'root', false)
  }
  function openModal(type) {
    if (type !== 'remote') audio.current?.pause()
    setMenu('')
    setModal(type)
  }
  function saveView(value, g, img) {
    if (modal === 'rename') {
      change({ ...doc, name: value })
    } else if (modal === 'reset') {
      resetPlayback()
      change(fresh)
      say('已恢复示例画布')
    } else if (modal === 'add') {
      const side = ['idea', 'limits'].includes(g) ? -1 : 1
      const upper = ['idea', 'time'].includes(g)
      const siblings = nodes.filter((n) => n.group === g && n.id !== g)
      const h = img ? 136 : value.length > 10 ? 76 : 52
      const y = upper
        ? Math.min(...siblings.map((i) => i.y - i.h / 2)) - 26 - h / 2
        : Math.max(...siblings.map((i) => i.y + i.h / 2)) + 26 + h / 2
      const n = {
        id: 'u-' + Date.now(),
        x: side * 505,
        y,
        group: g,
        w: img ? 214 : 212,
        h,
        label: value,
        kind: img ? 'photo' : 'text',
        image: img,
        user: true,
      }
      change({ ...doc, extras: [...doc.extras, n] })
      go(g)
      say('已添加到「' + titles[g] + '」')
    }
    setModal('')
  }
  function removeNote() {
    const { id } = selection
    change({ ...doc, extras: doc.extras.filter((n) => n.id !== id) })
    go(group)
  }
  function download() {
    const text = live ? liveMarkdown(live) : exportMarkdown(doc.name, nodes, transcript)
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = (live?.title || doc.name) + '.md'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
    setMenu('')
    say('已导出 Markdown 纪要')
  }
  async function poster() {
    setMenu('')
    try {
      const raw = live ? liveMap(live, positions) : createMap(doc.positions, doc.extras)
      await savePoster(raw, live ? live.title + '-' + (live.page + 1) : doc.name)
      say('已导出当前页全景图')
    } catch {
      say('图片导出失败，请检查配图或换用 Chrome')
    }
  }
  function moveStep(delta) {
    const now = sceneList.indexOf(group)
    if (
      live &&
      studio.pages > 1 &&
      ((now + delta >= sceneList.length && live.page < studio.pages - 1) ||
        (now + delta < 0 && live.page > 0))
    ) {
      studio.flip(delta)
      return
    }
    go(sceneList[(now + delta + sceneList.length) % sceneList.length])
  }
  function clickNode(node, event) {
    if (blockClick.current && event.detail) return
    if (isAudience) {
      full()
      return
    }
    if (focus === node.id && !manual) {
      go(node.id === node.group ? 'root' : node.group)
      return
    }
    const target = node.id
    go(target)
    if (node.user) setSelection(node)
  }
  function toggleStage() {
    setMenu('')
    toggleSide(false)
    setInstant(false)
    setManual(null)
    if (stage) {
      closeFull()
      setStage(false)
    } else {
      setStage(true)
      showTools()
      full()
    }
  }
  function showTools() {
    setBusy(true)
    clearTimeout(stageTimeout.current)
    stageTimeout.current = setTimeout(() => setBusy(false), 3100)
  }
  function sendAudience(data) {
    relay?.postMessage(data)
    const w = audienceWindow.current
    if (!relay && w && !w.closed)
      w.postMessage({ ...data, id: channelId }, location.origin === 'null' ? '*' : location.origin)
  }
  function openAudience() {
    const url = new URL(location.href)
    url.hash = channelId
    const win = window.open(url.href, 'forma-' + channelId, 'popup,width=1280,height=760')
    setMenu('')
    if (!win) {
      say('请允许弹出窗口，或使用全屏演示')
      return
    }
    audienceWindow.current = win
    setAudienceConnected(true)
    say('投影窗口已打开，双击投影画面可全屏')
  }

  useLayoutEffect(() => {
    const el = viewport.current
    const update = () => measure({ w: el.clientWidth, h: el.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (isAudience) return
    if (live) {
      document.title = live.title + ' · Forma'
      return
    }
    try {
      localStorage.setItem(DOC, JSON.stringify(doc))
      setSaved(true)
    } catch {
      setSaved(false)
      say('当前浏览器空间不足，新增内容仅保存在本页')
    }
    document.title = doc.name + ' · Forma'
  }, [doc, live, say])
  useEffect(() => {
    const close = () => {
      if (!document.fullscreenElement && !isAudience) setStage(false)
    }
    const dismiss = (e) => {
      if (!e.target.closest('.menu-wrap')) setMenu('')
    }
    document.addEventListener('fullscreenchange', close)
    document.addEventListener('pointerdown', dismiss)
    return () => {
      document.removeEventListener('fullscreenchange', close)
      document.removeEventListener('pointerdown', dismiss)
    }
  }, [])
  useEffect(() => {
    if (isAudience) return
    if (playing && follow && !manual) go(parentOf(nodes, line.node), false)
  }, [index, playing, follow, !!manual, go])
  useEffect(() => {
    if (isAudience) return
    const a = audio.current
    a.playbackRate = rate
    a.muted = muted
  }, [rate, muted])
  useEffect(() => {
    if (!playing || isAudience) return
    const update = () => setTime(Math.min(duration, audio.current.currentTime))
    const timer = setInterval(update, 100)
    return () => clearInterval(timer)
  }, [playing])
  latest.current = {
    live: live
      ? {
          title: live.title,
          subtitle: live.subtitle,
          outline: live.outline,
          cover: live.cover,
          photos: live.photos,
          citations: live.citations,
          page: live.page,
        }
      : null,
    doc: live ? fresh : doc,
    positions,
    focus,
    preview,
    index,
    follow,
    playing,
    ended,
    manual: manual ? { x: (space.x - cam.x) / cam.s, y: (space.y - cam.y) / cam.s, k: cam.s / fit.s } : null,
    instant,
  }
  useEffect(() => {
    if (isAudience || !audienceConnected) return
    sendAudience({ type: 'show', data: latest.current })
  }, [
    audienceConnected,
    doc,
    live,
    positions,
    preview,
    playing,
    follow,
    focus,
    index,
    ended,
    manual,
    size.w,
    size.h,
    instant,
  ])
  useEffect(() => {
    function handle(e) {
      if (
        e.target !== relay &&
        (e.source !== (isAudience ? window.opener : audienceWindow.current) || e.data?.id !== channelId)
      )
        return
      const { type, data } = e.data || {}
      if (type === 'hello' && !isAudience) {
        setAudienceConnected(true)
        sendAudience({ type: 'show', data: latest.current })
      }
      if (type === 'gone' && !isAudience) setAudienceConnected(false)
      if (type === 'show' && isAudience) {
        change(data.doc)
        setProjected(data.live)
        reposition(data.positions)
        setFocus(data.focus)
        setPreview(data.preview)
        setPlaying(data.playing)
        setFollow(data.follow)
        setTime(data.ended ? duration : transcript[data.index].at)
        setRemote(data.manual)
        setInstant(data.instant)
      }
    }
    function signal(type) {
      if (relay) relay.postMessage({ type })
      else window.opener?.postMessage({ type, id: channelId }, '*')
    }
    const bye = () => signal('gone')
    if (relay) relay.onmessage = handle
    window.addEventListener('message', handle)
    if (isAudience) {
      signal('hello')
      window.addEventListener('pagehide', bye)
    }
    return () => {
      window.removeEventListener('message', handle)
      window.removeEventListener('pagehide', bye)
    }
  }, [])
  function takeover(next, immediate = true) {
    setFollow(false)
    setInstant(immediate)
    setManual(next)
    setSelection(null)
    setFocus('root')
  }
  function zoomTo(factor) {
    takeover(zoomAt(cam, space, cam.s * factor), false)
  }
  useEffect(() => {
    const el = viewport.current
    if (isAudience) return
    function wheel(e) {
      if (e.target.closest('.player,.stage-controls')) return
      e.preventDefault()
      const r = el.getBoundingClientRect(),
        c = camRef.current
      const delta = e.deltaY * (e.deltaMode === 1 ? 20 : 1)
      const p = { x: e.clientX - r.left, y: e.clientY - r.top }
      const scale = c.s * Math.exp(-clamp(delta, -120, 120) * (e.ctrlKey ? 0.009 : 0.002))
      camRef.current = zoomAt(c, p, scale)
      takeover(camRef.current)
      clearTimeout(wheelTimeout.current)
      wheelTimeout.current = setTimeout(() => setInstant(false), 160)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  function down(e) {
    if (
      isAudience ||
      e.button !== 0 ||
      e.target.closest(
        'button:not(.node),.dock,.popover,.caption,.focus-indicator,.stage-controls,.mini-back',
      )
    )
      return
    const rec = gestures.current
    const point = { x: e.clientX, y: e.clientY }
    rec.pointers.set(e.pointerId, point)
    rec.start = point
    rec.initial = cam
    rec.moved = false
    rec.hit = !stage && !portrait && !balanced && e.target.closest('.node')?.dataset.id
    rec.elem = nodes.find((n) => n.id === rec.hit)
    blockClick.current = false
    if (rec.pointers.size === 2) {
      const [a, b] = [...rec.pointers.values()]
      const rect = viewport.current.getBoundingClientRect()
      rec.pinch = {
        d: Math.hypot(a.x - b.x, a.y - b.y),
        x: (a.x + b.x) / 2 - rect.left,
        y: (a.y + b.y) / 2 - rect.top,
      }
      rec.hit = null
    }
  }
  function move(e) {
    if (stage && !isAudience) showTools()
    const rec = gestures.current
    if (!rec.start || !rec.pointers.has(e.pointerId)) return
    rec.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const dx = e.clientX - rec.start.x,
      dy = e.clientY - rec.start.y,
      c = rec.initial
    if (!rec.moved && Math.hypot(dx, dy) < 5) return
    if (!rec.moved) {
      rec.moved = true
      blockClick.current = true
      viewport.current.setPointerCapture(e.pointerId)
    }
    if (rec.pinch && rec.pointers.size === 2) {
      const [a, b] = [...rec.pointers.values()]
      takeover(zoomAt(c, rec.pinch, (c.s * Math.hypot(a.x - b.x, a.y - b.y)) / Math.max(rec.pinch.d, 1)))
    } else if (rec.hit && rec.hit !== 'root' && rec.elem) {
      const m = rec.elem
      if (!manual) takeover(c)
      const target = { x: Math.round(m.x + dx / c.s), y: Math.round(m.y + dy / c.s) }
      if (live) reposition((old) => ({ ...old, [m.id]: target }))
      else change((d) => ({ ...d, positions: { ...d.positions, [m.id]: target } }))
    } else takeover({ ...c, x: c.x + dx, y: c.y + dy })
  }
  function up(e) {
    const rec = gestures.current
    if (!rec.pointers.has(e.pointerId)) return
    rec.pointers.delete(e.pointerId)
    if (rec.pinch) {
      rec.pointers.clear()
      rec.pinch = null
    }
    if (!rec.pointers.size) {
      rec.start = null
      setInstant(false)
    }
  }
  useEffect(() => {
    function keys(e) {
      if (isAudience) {
        if (e.key.toLowerCase() === 'f') document.fullscreenElement ? closeFull() : full()
        return
      }
      if (studio.picture) {
        if (e.key === 'Escape') studio.hidePicture()
        return
      }
      if (e.key === 'Escape') {
        if (modal) {
          setModal('')
          return
        }
        if (menu) {
          setMenu('')
          return
        }
        if (stage) {
          toggleStage()
          return
        }
        if (sidebar) {
          toggleSide(false)
          return
        }
        if (focus !== 'root' || manual) all()
        return
      }
      if (modal || yes(e) || e.metaKey || e.ctrlKey || e.altKey) return
      const key = e.key.toLowerCase()
      if (key === ' ' && e.target.closest('button') && e.target.matches(':focus-visible')) return
      const action = {
        ' ': togglePlayback,
        f: toggleStage,
        arrowleft: () => moveStep(-1),
        arrowright: () => moveStep(1),
        pagedown: () => moveStep(1),
        pageup: () => moveStep(-1),
        0: all,
        '+': () => zoomTo(1.2),
        '=': () => zoomTo(1.2),
        '-': () => zoomTo(1 / 1.2),
        t: () => {
          if (!stage) toggleSide((s) => !s)
        },
        '?': () => {
          if (!live) openModal('help')
        },
      }[key]
      if (action) {
        e.preventDefault()
        action()
        if (stage) showTools()
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  const handset = useRemote({
    nodes,
    focus,
    title: live?.title || doc.name,
    demo: !live,
    playing,
    command: ({ command, id }) => {
      if (command === 'home') all()
      if (command === 'next') moveStep(1)
      if (command === 'previous') moveStep(-1)
      if (command === 'play') togglePlayback()
      if (command === 'focus' && nodes.some((n) => n.id === id)) go(id)
    },
  })
  const selectedLine =
    focus === 'root' || focus === group ? line : transcript.find((l) => l.node === focus) || line
  const cueVisible =
    !live &&
    !stage &&
    ((replay && playing) ||
      (focus !== 'root' && focus !== group && !manual && !selection) ||
      (replay && !manual && follow))
  const cue = playing || focus === 'root' || focus === group ? line : selectedLine
  const choose = (key) => setMenu(menu === key ? '' : key)
  const handleFocus = focus !== 'root' || manual
  return (
    <div className={'app' + (stage ? ' presenting' : '') + (isAudience ? ' audience' : '')}>
      {!isAudience && (
        <audio
          src={soundtrack}
          preload="auto"
          ref={audio}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setTime(duration)
            go('root', false)
            setPlaying(false)
          }}
        />
      )}
      {!stage && (
        <Header
          name={live?.title || doc.name}
          saved={!live && saved}
          live={live}
          handset={handset}
          capturing={studio.state}
          startLive={() => openModal('studio')}
          exitLive={() => {
            if (studio.exit()) {
              handset.stop()
              resetPlayback()
            }
          }}
          menu={menu}
          choose={choose}
          present={toggleStage}
          open={openModal}
          reset={() => openModal('reset')}
          openAudience={openAudience}
          poster={poster}
          sidebar={sidebar}
          changeSidebar={() => toggleSide(!sidebar)}
          download={download}
        />
      )}
      <main>
        <section
          className={'viewport ' + layout + (instant ? ' manipulating' : '')}
          ref={viewport}
          aria-label="无限画布"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onDoubleClick={(e) => {
            if (isAudience) {
              full()
              return
            }
            if (!e.target.closest('button, .dock, .caption')) all()
          }}
        >
          <div
            className="grid-bg"
            style={{
              backgroundPosition: cam.x + 'px ' + cam.y + 'px',
              backgroundSize: 22 * clamp(cam.s, 0.76, 1.46) + 'px ' + 22 * clamp(cam.s, 0.76, 1.46) + 'px',
            }}
          />
          {closeup ? (
            <Spotlight
              key={focus}
              node={selected}
              branch={nodes.find((n) => n.id === group)}
              space={space}
              source={
                !live &&
                !selected.user && {
                  name: speakers[selectedLine.who],
                  text: selectedLine.text,
                  time: durationLabel(selectedLine.at),
                }
              }
              onBack={() => go(group)}
            />
          ) : (
            <Board
              nodes={nodes}
              focus={focus}
              camera={cam}
              instant={instant}
              manual={manual}
              playing={playing}
              current={line.node}
              shown={shown}
              onNode={clickNode}
              story={story}
            />
          )}
          {!stage && (
            <>
              {handleFocus && (
                <div className="mini-back dock">
                  <button onClick={all} aria-label="回到全景">
                    <ArrowLeft size={16} />
                    全景
                  </button>
                  {focus !== 'root' && (
                    <>
                      <i className="v-rule" />
                      <button onClick={() => go(group)}>{labelOf(group)}</button>
                    </>
                  )}
                  {closeup && !live && !selection && (
                    <button onClick={() => seek(selectedLine.at, true)} aria-label="播放这句">
                      <Play size={13} />
                      {durationLabel(selectedLine.at)}
                    </button>
                  )}
                  {selection && (
                    <button className="tool" aria-label="删除此观点" onClick={removeNote}>
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              )}
              {cueVisible && !closeup && (
                <div className="caption" key={cue.at}>
                  <span className={'avatar ' + (cue.who ? '' : 'host')}>{speakers[cue.who][0]}</span>
                  <b>{speakers[cue.who]}</b>
                  <span>{cue.text}</span>
                  {!playing && (
                    <button
                      className="inline-play"
                      title="播放这句"
                      aria-label="播放这句"
                      onClick={() => seek(cue.at, true)}
                    >
                      <Play fill="currentColor" size={12} />
                      {durationLabel(cue.at)}
                    </button>
                  )}
                </div>
              )}
              <div className="dock-belt">
                <div className="left-tools">
                  <div className="dock zoom">
                    <button
                      className="tool"
                      aria-label="缩小"
                      data-tip="缩小  −"
                      onClick={() => zoomTo(0.84)}
                    >
                      <Minus />
                    </button>
                    <button className="readout" data-tip="重置缩放" onClick={all}>
                      {closeup ? '全景' : zoom + '%'}
                    </button>
                    <button
                      className="tool"
                      aria-label="放大"
                      data-tip="放大  +"
                      onClick={() => zoomTo(1 / 0.84)}
                    >
                      <Plus />
                    </button>
                    <div className="v-rule" />
                    <button className="tool" aria-label="适应画布" data-tip="回到全景  0" onClick={all}>
                      <Scan />
                    </button>
                  </div>
                </div>
                {live ? (
                  studio.bar
                ) : (
                  <Player
                    {...{ playing, ended, time, seek, muted, rate }}
                    toggle={togglePlayback}
                    mute={() => setMute(!muted)}
                    speed={() => setRate({ 1: 1.25, 1.25: 1.5, 1.5: 2, 2: 0.75, 0.75: 1 }[rate])}
                  />
                )}
                {live ? (
                  <div className="right-tools">
                    <button
                      className="secondary back-demo"
                      onClick={() => {
                        if (studio.exit()) {
                          handset.stop()
                          resetPlayback()
                        }
                      }}
                    >
                      <ArrowLeft size={15} />
                      返回示例
                    </button>
                  </div>
                ) : (
                  <div className="right-tools">
                    <div className="dock follow">
                      <button
                        onClick={turnAuto}
                        aria-label="自动跟随"
                        role="switch"
                        aria-checked={follow}
                        data-tip="回放时跟随当前话题"
                      >
                        <Focus className="follow-icon" size={17} />
                        自动跟随
                        <span className={'toggle' + (follow ? ' on' : '')}>
                          <i />
                        </span>
                      </button>
                    </div>
                    <button
                      className="dock add-note"
                      data-tip="添加观点或配图"
                      aria-label="添加观点"
                      onClick={() => openModal('add')}
                    >
                      <Plus size={20} />
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
          {stage && !isAudience && (
            <div onMouseEnter={showTools} className={'stage-controls dock' + (busy ? ' awake' : '')}>
              {live && studio.state && (
                <button className="tool" onClick={studio.toggle} aria-label="停止收音">
                  <span className="rec-dot">停止收音</span>
                </button>
              )}
              {!live && (
                <>
                  <button className="tool" aria-label={playing ? '暂停' : '播放'} onClick={togglePlayback}>
                    {playing ? <Pause /> : <Play />}
                  </button>
                  <div className="v-rule" />
                </>
              )}
              <button className="tool" aria-label="上一话题" onClick={() => moveStep(-1)}>
                <ChevronLeft />
              </button>
              <button className="stage-title" onClick={all}>
                {group === 'root' ? '全景' : labelOf(group)}
              </button>
              <button className="tool" aria-label="下一话题" onClick={() => moveStep(1)}>
                <ChevronRight />
              </button>
              <div className="v-rule" />
              <button className="tool" aria-label="退出演示" onClick={toggleStage}>
                <X />
              </button>
            </div>
          )}
        </section>
        {!stage &&
          sidebar &&
          (live ? (
            studio.panel(download, group !== 'root' ? labelOf(group) : null)
          ) : (
            <Transcript
              index={index}
              active={!preview}
              playing={playing}
              close={() => toggleSide(false)}
              download={download}
              jump={(t) => {
                if (window.innerWidth < 800) toggleSide(false)
                seek(t, true)
              }}
            />
          ))}
      </main>
      {studio.illustration}
      {modal === 'studio' && (
        <StudioSetup
          close={() => setModal('')}
          enter={(data) => {
            resetPlayback()
            setModal('')
            handset.stop()
            reposition(data.positions || {})
            studio.enter(data)
          }}
        />
      )}
      {modal === 'remote' && handset.dialog(() => setModal(''))}
      {modal && !['remote', 'studio'].includes(modal) && (
        <Dialog view={modal} close={() => setModal('')} name={doc.name} save={saveView} group={group} />
      )}
      {toast && !isAudience && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}

import { RepairDesk } from './RepairDesk'
import { ModalLayer } from './ModalLayer'
import { useArtMist } from './useArtMist.js'
import { ThemeMark } from './ThemeMark.jsx'
import { LabButton, VisualLab } from './VisualLab.jsx'
import React, { useLayoutEffect, useEffect, useRef, useState, useMemo } from 'react'
import { useInbox, Inbox } from './Polls.jsx'
import { chooseVisual } from './visualDecision.js'
import { storyFor } from './story.js'
import { SceneMode } from './SceneMode.jsx'
import { programFor, cueKey, defaultPreview } from './playbook'
import { Topics } from './Topics.jsx'
import { CueGallery } from './CueGallery.jsx'
import { ShowHistory } from './ShowHistory.jsx'
import { useCueRemote } from './cueRemote.js'
import { BrainstormPicker } from './Brainstorm.jsx'
import { DebatePicker } from './Relations.jsx'
import { cueList, reviewFor, findCorrections, snapshot, sourcesFor } from './playbook'
import {
  ArrowRight,
  WandSparkles,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Check,
  Users,
  Projector,
  Clock3,
  Pause,
  Play,
  RotateCcw,
  X,
  Square,
  Scale,
  Smartphone,
  StickyNote,
  History,
  AlertTriangle,
  BookOpen,
  AudioLines,
  MessagesSquare,
  EyeOff,
  Eye,
  FileSearch,
  LayoutGrid,
  ListFilter,
  MonitorOff,
  Star,
} from 'lucide-react'
import { cardName, publishScene } from './composition'
import { PublicCard, MapProof, StageCard } from './StageCard'
import { InfiniteStage } from './InfiniteStage.jsx'

import { styles } from './visuals'
import { systemFor } from './visualSystem.js'
import { rememberDesk } from './deskResume.js'
import { serverAvailable } from './ai'
import { clockLabel } from './listen'
import symbol from '../desktop/icons/weave.svg?inline'
import './director.css'

function Watch() {
  const [start, run] = useState(null),
    [ms, set] = useState(0),
    [now, tick] = useState(Date.now)
  useEffect(() => {
    if (!start) return
    const t = setInterval(() => tick(Date.now()), 250)
    return () => clearInterval(t)
  }, [start])
  return (
    <div className="dr-clock">
      <Clock3 size={16} />
      <time>{clockLabel((ms + (start ? now - start : 0)) / 1000)}</time>
      <button
        title={start ? '暂停计时' : '开始计时'}
        onClick={() => {
          const t = Date.now()
          if (start) set(ms + t - start)
          tick(t)
          run(start ? null : t)
        }}
      >
        {start ? <Pause /> : <Play />}
      </button>
      <button
        title="重置计时"
        onClick={() => {
          set(0)
          run(null)
        }}
      >
        <RotateCcw />
      </button>
    </div>
  )
}

export function Director({
  bookmark,
  infinite,
  restoreSample,
  handset,
  inspect,
  repair,
  desk,
  setDesk,
  saveState,
  live,
  records,
  frame,
  visuals,
  connected,
  openAudience,
  blackout,
  toggleBlackout,
  publish,
  close,
  demo,
  recording,
  partial,
  warning,
  stop,
}) {
  const program = desk.sceneMode || live?.sceneMode || 'auto'
  const {
    deck: cues,
    recent,
    all,
  } = useMemo(
    () => cueList(records, live, visuals.emphasis !== false, desk.topicRules, program, visuals.reactions),
    [
      records,
      live?.outline,
      live?.photos,
      live?.sources,
      live?.needsReview,
      live?.autoArt,
      live?.emphasis,
      visuals.emphasis,
      desk.topicRules,
      program,
      visuals.reactions,
    ],
  )
  const normalDeck = useMemo(() => programFor(cues, program), [cues, program])
  const checks = useMemo(() => findCorrections(records), [records])
  const makeRoute = () => {
    const cards = storyFor(cues, live, program, desk.stars || [], checks)
    return cards.length
      ? { cards, records, wasReview: live.needsReview, outline: live.outline, stars: desk.stars }
      : null
  }
  const [route, setRoute] = useState(() =>
    live && (bookmark?.curated ?? live.previewRoute) ? makeRoute() : null,
  )
  const [routeEmpty, setRouteEmpty] = useState(false)
  const deck = route?.cards || normalDeck
  const refresh =
    route &&
    (route.records.length !== records.length || route.stars !== desk.stars || route.outline !== live?.outline)
  const changeRoute = (start) => {
    const next = start ? makeRoute() : null
    setRoute(next)
    setRouteEmpty(start && !next)
    setExtra(null)
    pick(null)
    confirm(null)
    rephrase(false)
    select(!start && selected !== 'atlas' ? selected : undefined)
  }
  const [extra, setExtra] = useState(null)
  const [panel, open] = useState(() =>
    !bookmark && program === 'brainstorm' && (records.length || desk.ideas.length) ? 'brainstorm' : '',
  )
  const [confirmed, confirm] = useState(null)
  const [selected, select] = useState(() => {
    const prior = bookmark && deck.find((card) => cueKey(card) === bookmark.preview)
    return prior?.id ?? (demo ? 'r5' : undefined)
  })
  const [mode, choose] = useState(() =>
    styles.some((style) => style.id === bookmark?.theme) || systemFor(bookmark?.theme)
      ? bookmark.theme
      : visuals.theme,
  )
  const names = !desk.hideNames
  const showNames = (value) => setDesk((old) => ({ ...old, hideNames: !value }))
  const [followText, readLive] = useState(!!recording || !!bookmark?.recording)
  const tail = records.at(-1)
  const currentWords = useRef(null)
  const previewFrame = useRef(null)
  useArtMist(previewFrame, mode, visuals.motion)
  const speechMode = live?.speech && live.speech !== 'local'
  useEffect(() => {
    const el = currentWords.current
    if (el) el.scrollTop = el.scrollHeight
  }, [partial, tail, followText])
  const [asText, rephrase] = useState(bookmark?.asText === true)
  const [sent, mark] = useState('')
  const [inboxOpen, showInbox] = useState(false)
  const [picked, pick] = useState(null)
  const entryId = picked?.id
  const dialog = useRef(null),
    strip = useRef(null)
  const inbox = useInbox(desk.ideas, setDesk, desk.poll)
  const entry =
    inbox.result && inbox.result.id === entryId
      ? inbox.result
      : inbox.ideas.find((idea) => idea.id === entryId)
  const shared = new Set(inbox.sharedIds || [])
  const invalidGuest =
    !!(picked && (!entry || shared.has(entryId) || picked.text !== entry.text)) ||
    !!extra?.items?.some(
      (n) =>
        n.ideaId &&
        (shared.has(n.ideaId) ||
          !inbox.ideas.some((idea) => idea.id === n.ideaId && idea.text.includes(n.text))),
    )
  useEffect(() => {
    if (invalidGuest) {
      setExtra(null)
      pick(null)
      showInbox(true)
    }
  }, [invalidGuest])
  const found = deck.findIndex((c) => c.id === selected)
  const preferred = useMemo(
    () =>
      live && program === 'auto' && !route
        ? chooseVisual(live, { mode: program, reactions: visuals.reactions }).winner.card
        : null,
    [live, route, program, visuals.reactions],
  )
  const suggested = preferred
    ? deck.findIndex((c) => c.kind === preferred.kind && c.indices?.at(-1) === records.length - 1)
    : -1
  const i =
    found < 0 ? (route ? 0 : suggested >= 0 ? suggested : defaultPreview(deck, program, recent)) : found
  const item =
    extra ||
    (entry
      ? entry.kind === 'poll'
        ? entry
        : { ...entry, kind: 'idea', source: entry.curated ? '原文摘选' : '观众投稿' }
      : deck[i])
  const alt =
    !!item?.text && Array.from(item.text).length <= 64 && item.source === '原文' && item.kind !== 'quote'
  const draft = item ? publishScene(asText && alt ? { ...item, kind: 'quote' } : item, mode, names) : null
  const review = reviewFor(item, live, checks)
  const stale =
    !!route &&
    !entry &&
    !extra &&
    ((route.records !== records &&
      route.records.some(
        (r, k) => r.text !== records[k]?.text || r.speaker !== records[k]?.speaker || r.at !== records[k]?.at,
      )) ||
      (!!live?.needsReview && item?.kind === 'atlas' && !route.wasReview))
  const anchor = sourcesFor(item, live).at(-1)
  const approval = review ? JSON.stringify([item.id, review, draft, records[review.after]]) : null
  const pending = !!review && (review.attribution || confirmed !== approval)
  const rehearsal = !connected && repair.pending?.rehearsal
  const stars = desk.stars || []
  const toggleStar = (key) =>
    setDesk((old) => {
      const previous = old.stars || []
      return {
        ...old,
        stars: previous.includes(key) ? previous.filter((x) => x !== key) : [...previous, key],
      }
    })
  const preview = !extra && !entry && item ? cueKey(item) : null
  const starKey = item?.kind === 'atlas' ? null : preview
  const current = frame.quote
  const id = live?.saving ? live.id : undefined
  const sample = !id && live?.showcase ? live.sampleMode : undefined
  const scene = !blackout && current?.scene
  const shotAt = id ? scene?.revision : undefined
  const sampleCard = !id && scene ? cueKey(scene) : undefined
  const curated = !!route
  const capturing = !!recording
  useLayoutEffect(() => {
    if (!id && !demo && !sample) return
    rememberDesk({
      id,
      demo,
      sample,
      shot: shotAt,
      preview,
      curated,
      theme: mode,
      asText,
      infinite,
      recording: capturing,
      ...(!id && { program, hideNames: !names, sampleCard, sampleTheme: scene?.theme }),
    })
  }, [
    id,
    demo,
    sample,
    shotAt,
    preview,
    curated,
    mode,
    asText,
    infinite,
    capturing,
    program,
    names,
    sampleCard,
    scene?.theme,
  ])
  useLayoutEffect(() => {
    if (bookmark?.sampleCard != null && !id) {
      const theme = bookmark.sampleTheme
      const card = deck.find((c) => cueKey(publishScene(c, theme, names)) === bookmark.sampleCard)
      if (card) restoreSample(publishScene(card, theme, names))
    }
    return () => rememberDesk(null)
  }, [])
  const jump = (index) => {
    if (!deck[index]) return
    setExtra(null)
    confirm(null)
    pick(null)
    select(deck[index].id)
    rephrase(false)
  }
  const send = () => {
    if (!draft || blackout || invalidGuest || stale) return
    if (pending) {
      open('check')
      return
    }
    const shot = snapshot(draft, item, live, records)
    setDesk((old) => ({ ...old, history: [...(old.history || []), shot] }))
    publish(draft, shot.at, sourcesFor(item, live))
    confirm(null)
    mark(item.id)
    if (extra) {
      if (extra.kind === 'brainstorm')
        for (const note of extra.items) if (note.ideaId) inbox.markShown(note.ideaId)
      setExtra(null)
    } else if (entry) {
      inbox.markShown(entry.id)
      pick(null)
    } else if (i < deck.length - 1) jump(i + 1)
  }
  useCueRemote({
    bindPresenter: handset.bindPresenter,
    deck,
    i,
    item,
    draft,
    connected,
    paused: blackout || !!panel || inboxOpen || invalidGuest || stale,
    pending,
    jump,
    send,
    serial: desk.history?.length,
  })
  const startIndex = deck.length <= 36 ? 0 : Math.floor(i / 24) * 24
  const visible = deck.length <= 36 ? deck : deck.slice(startIndex, startIndex + 24)
  // Mount the outer dialog before a scene picker opens its own modal.
  useLayoutEffect(() => {
    const el = dialog.current
    el.showModal()
    el.focus({ preventScroll: true })
    return () => el.close()
  }, [])
  useEffect(() => {
    if (!panel && !inboxOpen && document.activeElement === document.body)
      dialog.current?.focus({ preventScroll: true })
  }, [panel, inboxOpen, blackout, connected])
  useEffect(() => {
    const target = strip.current?.querySelector('[aria-pressed=true]')
    // Centre only the filmstrip. Scrolling its ancestors hides the controls on small screens.
    if (!target) return
    const rail = strip.current
    const itemBounds = target.getBoundingClientRect()
    rail.scrollLeft +=
      itemBounds.left - rail.getBoundingClientRect().left + (itemBounds.width - rail.clientWidth) / 2
  }, [i, entry])
  function control(e) {
    if (e.key === 'Escape') {
      e.stopPropagation()
      return
    }
    if (
      e.isComposing ||
      panel ||
      inboxOpen ||
      e.target.closest('input,select,textarea') ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return
    const key = e.key.toLowerCase()
    if (['arrowleft', 'arrowright', 'pageup', 'pagedown', 'home', 'end'].includes(key)) {
      e.preventDefault()
      jump(
        key === 'home'
          ? 0
          : key === 'end'
            ? deck.length - 1
            : i + (['arrowleft', 'pageup'].includes(key) ? -1 : 1),
      )
    } else if (!e.repeat && key === 'g' && deck.length) {
      e.preventDefault()
      open('number')
    } else if (!e.repeat && (key === 'o' || key === '/')) {
      e.preventDefault()
      open('gallery')
    } else if (!e.repeat && key === 'b' && (connected || blackout)) {
      e.preventDefault()
      toggleBlackout()
    } else if (!e.repeat && key === 's' && starKey !== null) {
      e.preventDefault()
      toggleStar(starKey)
    }
  }
  // A button becoming disabled while the projection reloads can move focus
  // onto the document. Preserve presenter controls through that transition.
  useEffect(() => {
    function fallback(e) {
      if (e.target === document.body && !panel && !inboxOpen && dialog.current?.open) control(e)
    }
    window.addEventListener('keydown', fallback)
    return () => window.removeEventListener('keydown', fallback)
  })
  return (
    <dialog
      className="director"
      ref={dialog}
      aria-label="讲者工作台"
      onCancel={(e) => {
        e.preventDefault()
        panel ? open('') : inboxOpen ? showInbox(false) : close()
      }}
      onKeyDown={control}
    >
      <div className="dr-head">
        <div className="dr-brand">
          <img src={symbol} alt="" />
          <strong>讲者工作台</strong>
          <small>{demo ? '示例访谈' : live?.title}</small>
        </div>
        <Watch />
        <div className="dr-actions">
          {recording && (
            <button className="dr-stop" disabled={recording === '收尾中'} onClick={stop}>
              <Square size={12} fill="currentColor" />
              停止{recording.startsWith('导入') ? '导入' : '收音'}
            </button>
          )}
          <button aria-label="演示回放" title="回放及导出已确认的画面" onClick={() => open('history')}>
            <History size={17} />
            <span>回放</span>
          </button>
          <button
            className={handset.connected ? 'dr-paired' : ''}
            aria-label="配对讲者手机"
            title="手机遥控"
            onClick={() => open('remote')}
            disabled={!serverAvailable}
          >
            <Smartphone size={17} />
            <span>遥控</span>
          </button>
          <button aria-label="头脑风暴" title="将发言和投稿编排成便签" onClick={() => open('brainstorm')}>
            <StickyNote size={17} />
            <span>便签</span>
          </button>
          <button aria-label="编排辩论" title="选择两段真实发言，编排观点交锋" onClick={() => open('debate')}>
            <Scale size={17} />
            <span>辩论</span>
          </button>
          <button onClick={() => showInbox(true)} aria-label="观众投稿" title="观众投稿与投票">
            <Users size={17} />
            <span>观众投稿</span>
            {inbox.ideas.length > 0 && <b>{inbox.ideas.length}</b>}
          </button>
          <button aria-label="独立投影" title="独立投影窗口" className="dr-connect" onClick={openAudience}>
            <Projector size={17} />
            <span>{connected ? '投影已连接' : '打开投影'}</span>
          </button>
          <button onClick={close} title="退出工作台" aria-label="退出工作台">
            <X size={19} />
          </button>
        </div>
      </div>
      <div className="dr-room">
        <div className="dr-monitors">
          <section>
            <header>
              <strong>
                <i />
                {rehearsal ? '仅本机预演' : blackout ? '投影已黑屏' : connected ? '观众正在看' : '当前画面'}
              </strong>
              {live && records.length > 0 && (
                <button className="repair-trigger" onClick={() => open('repair')}>
                  <FileSearch size={15} /> {repair.pending ? '继续核对' : '查原话纠错'}
                </button>
              )}
              {connected || blackout ? (
                <button
                  className="dr-black"
                  aria-keyshortcuts="B"
                  aria-pressed={blackout}
                  title="仅让独立投影黑屏，保留当前画面 · B"
                  onClick={blackout && repair.pending ? () => open('repair') : toggleBlackout}
                >
                  <MonitorOff size={14} />
                  {blackout ? '恢复投影' : '临时黑屏'}
                  <kbd aria-hidden="true">B</kbd>
                </button>
              ) : (
                <small>本机预演</small>
              )}
            </header>
            <div className="dr-monitor" data-screen="program">
              {rehearsal ? (
                <StageCard scene={rehearsal} />
              ) : blackout ? (
                <div className="dr-dark">
                  <MonitorOff size={28} />
                  观众看到纯黑画面
                </div>
              ) : current ? (
                <PublicCard quote={current} motion={frame.motion ?? visuals.motion} theme={visuals.theme} />
              ) : frame.infinite ? (
                <InfiniteStage {...frame.infinite} motion={frame.visuals.motion} />
              ) : (
                <MapProof surface frame={frame} />
              )}
            </div>
            <div className="dr-hint">
              {speechMode ? (
                <button
                  aria-label={followText ? '切换到讲者备注' : '工作台实时转写'}
                  title={followText ? '切换到讲者备注' : '查看最新转写'}
                  className="dr-listen"
                  onClick={() => readLive(!followText)}
                >
                  {followText ? <AudioLines size={16} /> : <BookOpen size={16} />}
                  <span>{followText ? '转写' : '备注'}</span>
                </button>
              ) : (
                <BookOpen size={17} />
              )}
              {speechMode && followText ? (
                <div className="dr-words" aria-label="工作台转写内容" ref={currentWords}>
                  {tail && (
                    <span>
                      <time>{tail.at}</time>
                      {tail.speaker && <b>{tail.speaker}　</b>}
                      {tail.text}　
                    </span>
                  )}
                  {partial ? (
                    <em>{partial}</em>
                  ) : (
                    !tail && <span>{recording ? '等待语音输入…' : '收音已停止'}</span>
                  )}
                  {bookmark?.recording && !recording && <small>页面已恢复，收音或导入已停止。</small>}
                  {warning && <small>{warning}</small>}
                </div>
              ) : (
                <>
                  <textarea
                    aria-label="讲者备注"
                    placeholder="写下提词或下一句提醒，仅自己可见…"
                    value={desk.notes}
                    onChange={(e) => {
                      const notes = e.target.value
                      setDesk((old) => ({ ...old, notes }))
                    }}
                  />
                  <small
                    className="dr-saved"
                    title={
                      live?.saving
                        ? '备注和投稿随画布保存在本机，仅讲者可见'
                        : '备注和投稿留在本场，返回首页后清空'
                    }
                  >
                    {saveState}
                  </small>
                </>
              )}
            </div>
          </section>
          <section>
            <header>
              <strong>
                <i />
                {connected ? '待上屏' : '下一屏预览'}
              </strong>
              <div className="dr-mode">
                {styles.slice(0, 3).map((s) => (
                  <button key={s.id} aria-pressed={s.id === mode} onClick={() => choose(s.id)}>
                    <i className={'vs-chip vs-' + s.id}>
                      <ThemeMark theme={s.id} size={17} />
                    </i>
                    {s.name}
                  </button>
                ))}
                <LabButton theme={mode} open={() => open('styles')} />
              </div>
            </header>
            <div className="dr-monitor" data-screen="preview" ref={previewFrame}>
              {draft ? (
                <StageCard
                  surface
                  motion={visuals.motion}
                  key={item.id}
                  scene={draft}
                  onChapter={
                    item.kind === 'atlas' && route && !extra ? (k) => jump(item.items[k].slide) : undefined
                  }
                />
              ) : (
                <div className="dr-blank">
                  <MessagesSquare />
                  <strong>等待完整发言</strong>
                  <span>定稿和提纲会自动排成候选画面</span>
                </div>
              )}
            </div>
            <div className="dr-send">
              <div>
                <button aria-label="上一张候选" disabled={!i} onClick={() => jump(i - 1)}>
                  <ChevronLeft />
                </button>
                <button
                  className="dr-number"
                  aria-keyshortcuts="G"
                  aria-label="按编号跳转"
                  disabled={!deck.length}
                  title="按编号跳转 · G"
                  onClick={() => open('number')}
                >
                  <span>
                    {extra
                      ? '手选'
                      : entry
                        ? cardName(item)
                        : (deck.length ? i + 1 : 0) + ' / ' + deck.length}
                  </span>
                </button>
                <button aria-label="下一张候选" disabled={i >= deck.length - 1} onClick={() => jump(i + 1)}>
                  <ChevronRight />
                </button>
              </div>
              {starKey !== null && (
                <button
                  aria-label="星标当前候选"
                  aria-pressed={stars.includes(starKey)}
                  className="dr-star"
                  title="星标当前候选 · S"
                  onClick={() => toggleStar(starKey)}
                >
                  <Star fill={stars.includes(starKey) ? 'currentColor' : 'none'} />
                </button>
              )}
              <button className="dr-go" disabled={!draft || blackout || invalidGuest || stale} onClick={send}>
                {blackout ? '已黑屏' : pending ? '核对原文' : connected ? '确认上屏' : '切换画面'}
                <ArrowRight size={18} />
              </button>
            </div>
          </section>
        </div>
        <header className="dr-section">
          <strong>
            <SceneMode
              value={program}
              onChange={(next) => {
                setRoute(null)
                setRouteEmpty(false)
                setDesk((old) => ({ ...old, sceneMode: next }))
                setExtra(null)
                pick(null)
                confirm(null)
                rephrase(false)
                select(undefined)
                if (next === 'brainstorm') open('brainstorm')
                if (next === 'debate' && !cues.some((card) => card.kind === 'debate')) open('debate')
              }}
            />{' '}
            {live && (
              <button
                className="dr-curate"
                onClick={() => changeRoute(!route)}
                disabled={!route && !cues.length}
                aria-pressed={!!route}
                title="优先星标和场景适配的内容，跳过待核对片段。只改变预览，不自动上屏。"
              >
                <WandSparkles size={15} />
                {route ? '退出精编' : '一键编排'}
              </button>
            )}
            {refresh && (
              <button
                className="dr-refresh"
                aria-label="重新编排"
                title="按最新内容重新编排"
                onClick={() => changeRoute(true)}
              >
                <RefreshCw size={15} />
              </button>
            )}
            <button
              className="dr-gallery"
              onClick={() => open('gallery')}
              aria-label="候选总览"
              aria-keyshortcuts="O /"
              title="搜索所有候选 · O 或 /"
            >
              <LayoutGrid size={15} />
              总览 <small>{deck.length}</small>
            </button>
            {!!live?.outline?.length && visuals.emphasis !== false && (
              <button
                className="dr-gallery"
                onClick={() => open('topics')}
                title="调整自动放大、指定重点和合并别称"
                aria-label="画布重点"
              >
                <ListFilter size={16} />
                重点
              </button>
            )}
          </strong>
          <div>
            {routeEmpty && <span role="status">暂无可编排的已核对内容</span>}
            {stale && <button onClick={() => changeRoute(true)}>来源有变，重新编排</button>}
            {!route && recent && (all.length > 0 || recent.cards.length > 0) && (
              <button
                className="dr-priority"
                disabled={!recent.cards.length}
                onClick={() => jump(deck.indexOf(recent.cards[0]))}
              >
                {recent.scope} · {recent.cards[0]?.label || '暂无焦点'}
              </button>
            )}
            {!route && !!all.length && (
              <button className="dr-priority" onClick={() => jump(deck.indexOf(all[0]))}>
                {recent ? '全场' : '焦点'} · {all[0].label}
              </button>
            )}
            {(extra || entry) && (
              <button
                onClick={() => {
                  pick(null)
                  setExtra(null)
                }}
              >
                返回候选
              </button>
            )}
            {alt && (
              <button aria-pressed={asText} onClick={() => rephrase(!asText)}>
                {asText ? '恢复自动排版' : '只看原话'}
              </button>
            )}
            <button
              title="隐藏卡片和导图中的发言人署名，正文和文字纪要保留原文"
              aria-pressed={names}
              onClick={() => showNames(!names)}
            >
              {names ? <Eye size={15} /> : <EyeOff size={15} />}
              {names ? '显示署名' : '已隐藏署名'}
            </button>
          </div>
        </header>
        <div className="dr-strip" ref={strip}>
          {startIndex > 0 && (
            <button className="dr-skip" onClick={() => jump(startIndex - 1)}>
              ← 前一组
            </button>
          )}
          {visible.map((c, j) => {
            const k = startIndex + j
            const name = cardName(c)
            const meta = c.scope || (recent && c.kind === 'focus' ? '全场' : c.at || c.source)
            return (
              <button
                key={c.id}
                aria-pressed={!entry && !extra && i === k}
                onClick={() => jump(k)}
                title={c.text || c.label}
              >
                <div>
                  <StageCard scene={publishScene(c, mode, names)} />
                </div>
                <span>
                  {stars.includes(cueKey(c)) && <Star size={12} fill="currentColor" />}
                  {c.id === sent ? <Check size={14} /> : String(k + 1).padStart(2, '0')}　{name}
                  {meta && meta !== name && <time>{meta}</time>}
                </span>
              </button>
            )
          })}
          {startIndex + visible.length < deck.length && (
            <button className="dr-skip" onClick={() => jump(startIndex + 24)}>
              后一组 →
            </button>
          )}
          {!deck.length && <p>暂时没有候选。长段发言可在「访谈取句」中手动摘选。</p>}
        </div>
        <div className="dr-origin">
          <b>{item?.source || '原文'}</b>
          {pending && (
            <button className="dr-check" onClick={() => open('check')}>
              <AlertTriangle size={14} />
              {review.reason}
            </button>
          )}
          {live && Number.isInteger(anchor) && (
            <button onClick={() => inspect(anchor)}>
              <FileSearch size={14} />
              查看原文
            </button>
          )}
          <span>{item?.text || item?.points?.join(' · ') || item?.label || '尚未收到内容'}</span>
        </div>
      </div>
      {panel === 'repair' && (
        <RepairDesk
          live={live}
          frame={frame}
          repair={repair}
          connected={connected}
          blackout={blackout}
          withdraw={toggleBlackout}
          theme={mode}
          close={() => open('')}
          recording={recording}
          stop={stop}
        />
      )}
      {panel === 'styles' && (
        <VisualLab
          theme={mode}
          motion={visuals.motion}
          current={draft}
          apply={choose}
          close={() => open('')}
        />
      )}
      {panel === 'topics' && (
        <Topics
          live={live}
          visuals={visuals}
          rules={desk.topicRules}
          close={() => open('')}
          save={(rules) => {
            setRoute(null)
            setRouteEmpty(false)
            setDesk((old) => ({ ...old, topicRules: rules }))
            const pin = rules.find((r) => r.mode === 'pin' && live.outline.some((b) => b.label === r.label))
            if (pin) {
              setExtra(null)
              pick(null)
              rephrase(false)
              confirm(null)
              select('focus-' + pin.label)
            }
            open('')
          }}
        />
      )}
      {(panel === 'gallery' || panel === 'number') && (
        <CueGallery
          byNumber={panel === 'number'}
          deck={deck}
          current={i}
          mode={mode}
          names={names}
          live={live}
          checks={checks}
          stars={stars}
          toggleStar={toggleStar}
          choose={jump}
          close={() => open('')}
        />
      )}
      {panel === 'history' && (
        <ShowHistory
          history={desk.history}
          initialHideNames={!names}
          edit={desk.reel}
          saveEdit={(reel) => setDesk((old) => ({ ...old, reel }))}
          saveState={saveState}
          project={connected && !blackout ? publish : undefined}
          toggleBlackout={toggleBlackout}
          blackout={blackout}
          records={records}
          outline={live?.outline}
          title={live?.title || '织语'}
          close={() => open('')}
          select={(shot) => {
            pick(null)
            setExtra({ ...shot.scene, id: 'replay-' + shot.at, indices: shot.ids })
            choose(shot.scene.theme)
            rephrase(false)
            open('')
          }}
        />
      )}
      {panel === 'remote' && <div className="dr-curtain">{handset.dialog(() => open(''))}</div>}
      {panel === 'brainstorm' && (
        <BrainstormPicker
          records={records}
          example={live?.showcase && live?.demoWall}
          ideas={inbox.ideas.filter((idea) => !idea.curated && !shared.has(idea.id))}
          theme={mode}
          showNames={names}
          close={() => open('')}
          select={(card) => {
            pick(null)
            setExtra(card)
            rephrase(false)
            open('')
          }}
          addIdeas={
            serverAvailable && !inbox.active && !inbox.collaborating
              ? (texts) => {
                  const fresh = texts
                    .filter((text) => !inbox.ideas.some((idea) => idea.text === text))
                    .map((text) => ({ id: crypto.randomUUID(), text, curated: true, shown: false }))
                  setDesk((old) => ({ ...old, ideas: [...fresh, ...old.ideas] }))
                  inbox.choosePoll(
                    texts
                      .map((text) => [...fresh, ...inbox.ideas].find((i) => i.text === text)?.id)
                      .filter(Boolean)
                      .slice(0, 5),
                  )
                  open('')
                  showInbox(true)
                }
              : undefined
          }
        />
      )}
      {panel === 'debate' && (
        <DebatePicker
          records={records}
          theme={mode}
          showNames={names}
          close={() => open('')}
          select={(card) => {
            pick(null)
            setExtra(card)
            rephrase(false)
            open('')
          }}
        />
      )}
      {panel === 'check' && (
        <ModalLayer label="上屏前核对" close={() => open('')} className="dr-curtain" outside={false}>
          <section className="dr-inbox dr-recheck">
            <header>
              <h2>上屏前核对</h2>
              <button aria-label="关闭核对" onClick={() => open('')}>
                <X size={18} />
              </button>
            </header>
            <p>{review?.reason}</p>
            {[review?.before, review?.after].filter(Number.isInteger).map((index) => (
              <article key={index}>
                <b>
                  {checks.rows[index]?.at}　{checks.rows[index]?.speaker}
                </b>
                <p>{checks.rows[index]?.text}</p>
                {live && <button onClick={() => inspect(index)}>定位原文</button>}
              </article>
            ))}
            <footer>
              <button onClick={() => open('')}>返回预览</button>
              <button
                className="dr-go"
                disabled={review?.attribution}
                onClick={() => {
                  confirm(approval)
                  open('')
                }}
              >
                已核对，保留候选
              </button>
            </footer>
          </section>
        </ModalLayer>
      )}
      {inboxOpen && (
        <Inbox
          inbox={inbox}
          previewWall={(card) => {
            setExtra(card)
            pick(null)
            rephrase(false)
            showInbox(false)
          }}
          savedLocally={live?.saving}
          back={() => showInbox(false)}
          select={(idea) => {
            setExtra(null)
            pick(idea)
            rephrase(false)
            showInbox(false)
          }}
        />
      )}
    </dialog>
  )
}

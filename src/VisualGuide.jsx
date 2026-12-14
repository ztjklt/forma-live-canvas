import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, ScanEye, X } from 'lucide-react'
import { api, serverAvailable } from './ai.js'
import { analysisInput, attachEvents, bindEvents, eventKey } from './meetingGraph.js'
import { nextScene, sameScene, validScene } from './guidePacing.js'
import { chooseVisual, criteria } from './visualDecision.js'
import { cardName, publishScene } from './composition.js'
import { StageCard } from './StageCard.jsx'
import './visualGuide.css'

// The switch and preview are presenter state. Neither is put in a saved
// session. User navigation, a separate manual cue and the audience lock win.
export function useVisualGuide({ live, current, update, width, visuals, paused, names, say, mode }) {
  const [on, enable] = useState(null)
  const [frame, show] = useState(null)
  const [open, inspect] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [feedback, report] = useState('')
  const active = !!live && on === live.id
  const decision = useMemo(
    () =>
      live && chooseVisual(live, { width, mode, current: frame?.card?.kind, reactions: visuals.reactions }),
    [live, width, frame, visuals.reactions, mode],
  )
  const asset = decision?.prep?.asset?.src
  useEffect(() => {
    if (!asset || !/^(?:data:image\/|\/art\/)/u.test(asset)) return
    const img = new Image()
    img.src = asset
    img.decode?.().catch(() => {})
    return () => {
      img.removeAttribute('src')
    }
  }, [asset])
  useEffect(() => {
    enable(null)
    show(null)
    inspect(false)
    report('')
  }, [live?.id])
  const valid = active && validScene(frame, live, decision, visuals.reactions)
  const waiting = useRef(null)
  useLayoutEffect(() => {
    if (frame && !valid) show(null)
    if (!active || paused || open || !live || (frame && !valid)) {
      waiting.current = null
      return
    }
    const now = Date.now()
    const next = nextScene({
      live,
      decision,
      frame,
      pending: waiting.current,
      reactions: visuals.reactions,
      mode,
      now,
    })
    waiting.current = next
    if (!next) return
    const timer = setTimeout(
      () => {
        waiting.current = null
        show({ ...next, revision: Date.now() })
      },
      Math.max(0, next.due - now),
    )
    return () => clearTimeout(timer)
  }, [active, paused, open, live, mode, frame, valid, decision, visuals.reactions])
  function toggle() {
    enable(active ? null : live.id)
    say(active ? '已暂停智能跟随' : '本场开启智能跟随，可随时返回导图')
  }
  async function analyze() {
    const s = current.current
    if (!s || analyzing) return
    const input = analysisInput(s)
    setAnalyzing(true)
    report('')
    try {
      const { events } = await api('analyze-topics', {
        ...input,
        provider: 'deepseek',
        title: s.title.slice(0, 40),
      })
      const now = current.current
      if (now?.id !== s.id) return
      if (s.outline !== now.outline || s.records !== now.records) {
        report('发言或提纲已变化，未使用旧结果')
        return
      }
      const refs = input.turns.map((r) => r.ref)
      const count = bindEvents(now, events, refs).length
      if (count)
        update({ semanticEvents: attachEvents(now, events, refs, 'deepseek-pro'), showcase: now.showcase })
      report(count ? '已核对 ' + count + ' 条原文依据。涉及归组的建议请逐条确认。' : '没有找到可核对的新关系')
    } catch (e) {
      report(e.message || '暂时无法复核，保留原来的画面')
    } finally {
      setAnalyzing(false)
    }
  }
  function resolve(e, accept) {
    const s = current.current
    const field = accept ? 'acceptedEvents' : 'dismissedEvents'
    update({ [field]: [...(s[field] || []), eventKey(e)].slice(-300), showcase: s.showcase })
  }
  const suggestions = live?.structure?.suggestions || []
  return {
    active,
    stop: () => enable(null),
    paused: paused || open,
    startDemo: () => {
      if (live?.showcase && live.rhythmDemo) enable(live.id)
    },
    open,
    decision,
    card: valid ? frame.card : null,
    revision: frame?.revision,
    button: live && (
      <button type="button" className="ve-toggle" aria-label="视觉判断" onClick={() => inspect(true)}>
        <ScanEye size={16} />
        <span>{active ? '智能跟随' : '视觉判断'}</span>
        <strong>
          {suggestions.length
            ? suggestions.length + ' 条待确认'
            : decision.prep && !decision.prep.complete
              ? '预排 ' + decision.prep.count + ' 项'
              : decision.winner.name}
        </strong>
        <ChevronRight size={15} />
      </button>
    ),
    dialog: open && live && (
      <GuideDialog
        {...{ live, decision, names, active, toggle, suggestions, resolve, feedback, analyzing, analyze }}
        onScreen={valid && !paused ? frame.card : null}
        close={() => inspect(false)}
      />
    ),
  }
}

function GuideDialog({
  live,
  decision,
  names,
  active,
  toggle,
  suggestions,
  resolve,
  feedback,
  analyzing,
  analyze,
  onScreen,
  close,
}) {
  const dialog = useRef(null)
  const [choice, select] = useState(null)
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])
  const { winner, ranked, prep } = decision
  const selected = ranked.find((c) => c.kind === choice?.kind && choice.key === decision.key) || winner
  const comparing = onScreen && selected.card && !sameScene(onScreen, selected.card)
  const current = onScreen && (!comparing || (choice?.showCurrent && choice.key === decision.key))
  const preview = current ? onScreen : selected.card
  const { priority = [], events = [] } = live.structure
  const input = analysisInput(live)
  return (
    <dialog
      ref={dialog}
      className="ve-guide"
      aria-label="视觉判断"
      onCancel={close}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div>
        <header>
          <ScanEye size={19} />
          <strong>视觉判断</strong>
          <span>仅讲者可见</span>
          <button className="tool" aria-label="关闭视觉判断" onClick={close}>
            <X size={18} />
          </button>
        </header>
        <div className="ve-body">
          <div className="ve-head">
            <h2>{winner.name}</h2>
            <button className="ve-switch" aria-pressed={active} onClick={toggle}>
              {active ? '暂停智能跟随' : '开启智能跟随'}
            </button>
          </div>
          <p>{winner.reason}</p>
          {preview && (
            <div className="ve-view">
              {comparing ? (
                <div className="ve-compare" role="group" aria-label="对照画面">
                  {[true, false].map((showCurrent) => (
                    <button
                      key={String(showCurrent)}
                      aria-pressed={!!current === showCurrent}
                      onClick={() => select({ key: decision.key, kind: selected.kind, showCurrent })}
                    >
                      {showCurrent ? '当前' : selected === winner ? '推荐' : '备选'} ·{' '}
                      {cardName(showCurrent ? onScreen : selected.card)}
                    </button>
                  ))}
                </div>
              ) : current ? (
                <small className="ve-current">正在展示 · {cardName(onScreen)}</small>
              ) : null}
              <div className="ve-sample">
                <StageCard scene={publishScene(preview, live.theme, names)} motion={false} />
              </div>
            </div>
          )}
          <small>
            {active ? '关闭此窗口后继续跟随，返回导图可暂停。' : '开启后自动切换画面，仅在本场生效。'}
          </small>
          {prep && !prep.complete && (
            <section className="ve-prep">
              <strong>
                {prep.subject} · {prep.filled} / {prep.count} 个{prep.noun}
              </strong>
              <div>
                {prep.slots.map((s) => (
                  <span key={s.order}>
                    {s.order}　{s.text || '待讲述'}
                  </span>
                ))}
              </div>
              <small>
                {prep.asset ? '已找到本地配图 · ' + prep.asset.caption : '未命中合适的本地配图'} ·
                预排不调用生图接口
              </small>
            </section>
          )}
          {suggestions.map((e) => (
            <section key={eventKey(e)} className="ve-suggestion">
              <strong>
                {e.relation} · {e.concept}
              </strong>
              　{e.labels.join('、')}
              <p>
                第 {e.ref + 1} 段　“{e.quote}”
              </p>
              <button onClick={() => resolve(e, true)}>采用{e.intent === 'group' ? '归组' : '建议'}</button>
              <button onClick={() => resolve(e, false)}>忽略</button>
            </section>
          ))}
          {ranked.length > 1 && (
            <details
              onToggle={(e) => {
                if (!e.currentTarget.open) select(null)
              }}
            >
              <summary>
                比较候选画面 <small>本机评分，满分 100</small>
              </summary>
              <div className="ve-scores">
                {ranked.map((c) => (
                  <button
                    key={c.kind}
                    aria-pressed={selected === c}
                    onClick={() => select({ key: decision.key, kind: c.kind })}
                  >
                    {c.name}
                    <span>{c.score}</span>
                  </button>
                ))}
              </div>
              {selected !== winner && <p>{selected.reason}</p>}
              <div className="ve-criteria">
                {Object.entries(criteria).map(([key, name]) => (
                  <span key={key}>
                    {name} {selected.scores[key]}
                  </span>
                ))}
              </div>
            </details>
          )}
          {!!priority.length && (
            <details>
              <summary>
                话题权重 <small>前四项</small>
              </summary>
              {priority.slice(0, 4).map((t) => (
                <div className="ve-priority" key={t.index + ':' + t.label}>
                  <strong>{t.label}</strong>
                  <span>
                    {[
                      t.explicit && '明确强调',
                      t.decision && '决定',
                      t.links && t.links + ' 项关联',
                      t.count + ' 段',
                      t.seconds && t.seconds + ' 秒',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <b>{t.score}</b>
                </div>
              ))}
              <small>明确强调 25　关联 20　决策 20　提及 15　时长 10　近期 10</small>
            </details>
          )}
          {events.length > 0 && (
            <details>
              <summary>查看原话依据 · {events.length}</summary>
              {events
                .slice()
                .reverse()
                .map((e, i) => (
                  <p key={i}>
                    第 {e.ref + 1} 段 · {e.relation} · {e.concept}
                    <br />
                    {e.quote || live.records[e.ref].text}
                  </p>
                ))}
            </details>
          )}
          {serverAvailable && !!input.turns.length && (
            <details>
              <summary>用 DeepSeek V4 Pro 复核关系</summary>
              <p>
                将发送会议标题、{input.topicIndex.length} 个话题名和最近 {input.turns.length}{' '}
                段符合条件的原话，按接口用量计费。
              </p>
              <button className="ve-switch" disabled={analyzing} onClick={analyze}>
                {analyzing ? '正在复核…' : '发送并复核一次'}
              </button>
              <p role="status">{feedback}</p>
            </details>
          )}
        </div>
      </div>
    </dialog>
  )
}

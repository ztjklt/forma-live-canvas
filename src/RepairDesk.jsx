import React, { useState } from 'react'
import { ArrowRight, MonitorOff, Search, X } from 'lucide-react'
import { ModalLayer } from './ModalLayer'
import { Corrections } from './Corrections.jsx'
import { changeParts } from './changeParts.js'
import { currentSources, freshRepair, repairPreview, repairTicket } from './repair.js'
import { publishScene } from './composition'
import './repair.css'

function edit(live, index) {
  const original = live.records[index]
  return { index, original, text: original.text, speaker: original.speaker || '' }
}
export function RepairDesk({
  live,
  frame,
  repair,
  connected,
  blackout,
  withdraw,
  theme,
  close,
  recording,
  stop,
}) {
  const [ids] = useState(() => currentSources(frame, live, repair.projection, repair.rows, repair.origins))
  const [draft, setDraft] = useState(() =>
    !repair.pending && ids.length === 1 && live.records[ids[0]] ? edit(live, ids[0]) : null,
  )
  const [query, search] = useState('')
  const [ticket, setLocalTicket] = useState(repair.pending)
  function setTicket(next) {
    repair.remember(next)
    setLocalTicket(next)
  }
  const [limit, show] = useState(30)
  const preview = ticket && repairPreview(ticket, live, repair.projection)
  const source = ticket && freshRepair(ticket, live) && live.records[ticket.index]
  const [notice, setNotice] = useState('')
  function confirmSpeaker() {
    if (!source?.speakerReview || repair.blocked) return
    try {
      const next = repair.save(edit(live, ticket.index), true)
      setTicket({ ...repairTicket(next, ticket.index), before: ticket.before })
      setNotice('')
    } catch (error) {
      setNotice(error.message)
    }
  }
  const diff = ticket && changeParts(ticket.before, ticket.text)
  const stale = draft && draft.original !== live.records[draft.index]
  const busy = repair.blocked || stale
  function save() {
    if (busy) throw Error('原话已变化，请重新选择')
    const next = repair.save(draft)
    setTicket({
      ...repairTicket(next, draft.index),
      before: ticket?.before === draft.text ? draft.original.text : (ticket?.before ?? draft.original.text),
    })
    setDraft(null)
  }
  function send() {
    if (!preview || repair.blocked || !repairPreview(ticket, live, repair.projection)) return
    const scene = publishScene(preview, theme, false)
    if (connected) repair.send(scene, ticket.index)
    else setTicket({ ...ticket, rehearsal: scene })
    close()
  }
  const hits =
    !draft && !ticket
      ? live.records
          .map((r, i) => i)
          .reverse()
          .filter((i) => {
            const r = live.records[i]
            return r.text && [r.text, r.speaker, r.at, String(i + 1)].some((v) => v?.includes(query.trim()))
          })
          .sort((a, b) => Number(ids.includes(b)) - Number(ids.includes(a)))
      : []
  return (
    <ModalLayer
      label="现场记录校对"
      className="dr-curtain repair-layer"
      outside={false}
      close={draft && draft.text !== draft.original.text ? () => {} : close}
    >
      <div className="repair-sheet" onKeyDown={(e) => e.stopPropagation()}>
        <div className="repair-head">
          <small>{!connected ? '本机预演' : blackout ? '观众端已黑屏' : '观众画面已锁定'}</small>
          {connected && !blackout && (
            <button className="repair-hide" onClick={withdraw}>
              <MonitorOff size={15} />
              撤下错误画面
            </button>
          )}
          <button aria-label="退出校对" onClick={close}>
            <X size={18} />
          </button>
        </div>
        <h2>
          {draft ? '校对原话' : ticket ? (connected ? '核对上屏原话' : '本机预演原话') : '查找现场记录'}
        </h2>
        {recording ? (
          <p>
            请先停止收音，等当前发言保存后再校对。<button onClick={stop}>停止收音</button>
          </p>
        ) : stale ? (
          <p>
            这段发言已更新。<button onClick={() => setDraft(null)}>重新选择</button>
          </p>
        ) : draft ? (
          <>
            <button
              className="repair-other"
              onClick={() => {
                setDraft(null)
                setLocalTicket(null)
              }}
            >
              <Search size={14} />
              换一段
            </button>
            <Corrections
              compact
              rows={live.records}
              draft={draft}
              change={(v) => {
                if (v || ticket) setDraft(v)
                else close()
              }}
              blocked={busy}
              save={save}
            />
            <p className="repair-note">
              {busy
                ? '请先完成正在进行的编辑或整理。'
                : connected && !blackout
                  ? '保存时会撤下投影，核对后再上屏。'
                  : '保存只更新现场记录，核对后再上屏。'}
            </p>
          </>
        ) : ticket ? (
          <div className="repair-review">
            <small>现场记录 · 第 {ticket.index + 1} 段 · 已保存</small>
            <div className="repair-delta">
              <del>{diff.removed || '新增'}</del>
              <ArrowRight size={20} />
              <ins>{diff.added || '已删除'}</ins>
            </div>
            <p className="repair-copy">
              {diff.prefix}
              <strong>{diff.added}</strong>
              {diff.suffix}
            </p>
            {preview?.metric && (
              <div className="repair-metric">
                数值核对{' '}
                <b>
                  {preview.metric.mark.a} → {preview.metric.mark.b} {preview.metric.mark.unit}
                </b>{' '}
                {preview.metric.deltaLabel}
              </div>
            )}
            <p className="repair-note" role="status">
              {source?.speakerReview ? (
                <>
                  发言人待核对　{source.speaker}
                  <button disabled={repair.blocked} onClick={confirmSpeaker}>
                    {source.speaker ? '署名无误' : '保留未署名'}
                  </button>
                  {notice}
                </>
              ) : !preview
                ? '来源已变化、受限或超过 100 字，暂不能上屏。'
                : live.needsReview
                  ? '提纲仍待核对。本次只发送修正后的原话。'
                  : connected
                    ? '只发送修正后的原话，投影保持锁定。'
                    : '尚未连接投影，仅在本机查看。'}
            </p>
            <div className="edit-row">
              <button
                className="repair-dismiss"
                onClick={() => {
                  setTicket(null)
                  close()
                }}
              >
                仅保存记录
              </button>
              <button
                onClick={() =>
                  live.records === ticket.records ? setDraft(edit(live, ticket.index)) : setTicket(null)
                }
              >
                {live.records === ticket.records ? '再改一下' : '重新选择'}
              </button>
              <button disabled={!preview || repair.blocked} onClick={send}>
                {connected ? '确认原话上屏' : '预演修正原话'} <ArrowRight size={16} />
              </button>
            </div>
          </div>
        ) : (
          <>
            <input
              type="search"
              data-initial-focus
              aria-label="查找现场记录"
              placeholder="搜原话、发言人或段号"
              value={query}
              onChange={(e) => {
                search(e.target.value)
                show(30)
              }}
            />
            <div className="repair-list">
              {hits.slice(0, limit).map((i) => (
                <button key={i} onClick={() => setDraft(edit(live, i))}>
                  <small>
                    {ids.includes(i) ? '当前画面 · ' : ''}第 {i + 1} 段　{live.records[i].at}{' '}
                    {live.records[i].speaker}
                  </small>
                  {live.records[i].text}
                </button>
              ))}
              {!hits.length && <p>没找到这句话，试试换个关键词。</p>}
              {hits.length > limit && <button onClick={() => show(limit + 30)}>更多记录</button>}
            </div>
          </>
        )}
      </div>
    </ModalLayer>
  )
}

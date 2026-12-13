import { brainstormCard } from './brainstorm.js'
import { pollResult, totalVotes, wallGroups, mergeNotes } from './polls.js'
import React, { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { Users, X, Check, ArrowUpRight, MessagesSquare, Trash2 } from 'lucide-react'
import { serverAvailable } from './ai'
import './polls.css'

export function useInbox(ideas, setDesk, savedResult = null) {
  const socket = useRef(null),
    [status, update] = useState({})
  const [question, setQuestion] = useState('你最想接着讨论哪一项？')
  const [chosen, setChosen] = useState([])
  const sources = useRef(new Map())
  const [wallTab, pickWallTab] = useState(false)
  const [wallText, setWallText] = useState('优先尝试、值得讨论、稍后再看')
  const [chosenWall, mark] = useState([])
  const wall = status.wall
  // Lock selected drafts as soon as the request leaves this tab.
  const sharedIds = [...(wall?.items || []), ...(status.sending || [])].map((card) => card.key)
  function share(data) {
    if (socket.current?.readyState !== WebSocket.OPEN || status.wallPending) return
    update((s) => ({ ...s, wallPending: true, sending: data.items, wallError: '' }))
    socket.current.send(JSON.stringify(data))
  }
  const [lastResult, setResult] = useState(savedResult)
  const result = savedResult || lastResult
  const active = status.poll?.open ? status.poll : null
  const choices = chosen.map((id) => ideas.find((idea) => idea.id === id)).filter(Boolean)
  function request(data) {
    if (socket.current?.readyState !== WebSocket.OPEN) return
    update((s) => ({ ...s, pending: true, pollError: '' }))
    socket.current.send(JSON.stringify(data))
  }
  const change = (fn) =>
    setDesk((desk) => {
      const next = fn(desk.ideas)
      return next === desk.ideas ? desk : { ...desk, ideas: next }
    })
  function stop() {
    const ws = socket.current
    socket.current = null
    ws?.close()
    sources.current.clear()
    mark([])
    pickWallTab(false)
    update({})
  }
  useEffect(
    () => () => {
      socket.current?.close()
      socket.current = null
    },
    [],
  )
  function start() {
    stop()
    update({ busy: true })
    const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/forma/contribute')
    socket.current = ws
    ws.onmessage = async (e) => {
      if (socket.current !== ws) return
      const msg = JSON.parse(e.data)
      if (msg.error) update({ error: msg.error })
      if (msg.link) {
        const qr = await QRCode.toDataURL(msg.link, { width: 360, margin: 2 })
        if (socket.current === ws) update((s) => ({ ...s, qr, busy: false }))
      }
      if ('wall' in msg) {
        update((s) => ({
          ...s,
          wall: msg.wall,
          ...(msg.wallDone && !msg.wall && s.wall ? { lastWall: s.wall } : {}),
          ...(msg.wallDone || msg.wallError
            ? { wallPending: false, sending: undefined, wallError: msg.wallError || '' }
            : {}),
        }))
        if (msg.wallDone && msg.wall)
          mark((ids) => ids.filter((id) => !msg.wall.items.some((i) => i.key === id)))
        if (msg.wall) change((old) => mergeNotes(old, msg.wall.items))
      }
      if (msg.pollError) update((s) => ({ ...s, pollError: msg.pollError, pending: false }))
      if (msg.poll) {
        update((s) => ({ ...s, poll: msg.poll, pending: false, pollError: '' }))
        const closed = pollResult(msg.poll)
        if (closed) {
          setResult(closed)
          setDesk((desk) => ({ ...desk, poll: closed }))
          setChosen([])
        }
      }
      if ('members' in msg) update((s) => ({ ...s, count: msg.members }))
      if (msg.idea) {
        const idea = { id: crypto.randomUUID(), text: msg.idea.text, shown: false }
        sources.current.set(idea.id, msg.idea.id)
        change((old) => [idea, ...old])
      }
    }
    ws.onclose = () => {
      if (socket.current === ws) update((s) => ({ error: s.error || '连接已结束，可重新开启。' }))
    }
  }
  return {
    ideas,
    status,
    start,
    stop,
    active,
    wall,
    wallText,
    setWallText,
    wallTab,
    pickWallTab,
    chosenWall,
    collaborating: !!sharedIds.length,
    fromCurrentRoom: (id) => sources.current.has(id),
    sharedIds,
    selectForWall: (id) => mark((old) => (old.includes(id) ? old.filter((i) => i !== id) : [...old, id])),
    submitWall: (items, groups) =>
      share({
        type: wall ? 'addToWall' : 'openWall',
        wall: wall?.id,
        groups,
        items: items.map(({ id, text, group }) => ({
          key: id,
          text,
          group,
          source: sources.current.get(id),
        })),
      }),
    saveGroup: (card, group) =>
      share({ type: 'patchWall', wall: wall.id, id: card.id, rev: card.rev, group }),
    retract: (card) => share({ type: 'unshare', wall: wall.id, id: card.id }),
    endWall: () => share({ type: 'closeWall', wall: wall.id }),
    result: active ? null : result,
    question,
    setQuestion,
    choices,
    choosePoll: (ids) => {
      if (!wall) pickWallTab(false)
      setChosen(ids)
    },
    toggle: (id) => setChosen((old) => (old.includes(id) ? old.filter((v) => v !== id) : [...old, id])),
    openPoll: () => request({ type: 'openPoll', label: question, options: choices.map((o) => o.text) }),
    closePoll: () => request({ type: 'closePoll', id: active.id }),
    markShown(id) {
      if (id !== result?.id) return change((old) => old.map((i) => (i.id === id ? { ...i, shown: true } : i)))
      const shown = { ...result, shown: true }
      setResult(shown)
      setDesk((desk) => ({ ...desk, poll: shown }))
    },
    remove: (id) => change((old) => old.filter((i) => i.id !== id)),
  }
}

function WallControls({ inbox, previewWall }) {
  const {
    status,
    wall,
    wallText,
    setWallText,
    selectForWall,
    chosenWall,
    submitWall,
    saveGroup,
    endWall,
    retract,
  } = inbox
  const shared = wall?.items.map((card) => card.key) || []
  const remaining = inbox.ideas.filter((i) => !i.curated && !shared.includes(i.id))
  const labels = wallGroups(wallText)
  const ready = remaining.filter((i) => chosenWall.includes(i.id))
  const frozen =
    !wall &&
    status.lastWall?.items.filter((card) =>
      inbox.ideas.some((i) => i.id === card.key && i.text === card.text && (i.group || '') === card.group),
    )
  const preview =
    frozen?.length > 1 &&
    frozen.length === status.lastWall.items.length &&
    brainstormCard(
      '大家的想法',
      frozen.map((i) => ({ key: 'i' + i.key, ideaId: i.key, text: i.text, group: i.group || '未分类' })),
    )
  return (
    <>
      {frozen?.length > 0 && (
        <div className="dr-freeze">
          <Check size={16} />
          <span>{preview ? '已结束共编，分组保留在投稿中' : '分组已保留，整组预览需至少两张完整便签'}</span>
          {previewWall && preview && (
            <button onClick={() => previewWall(preview)}>
              预览整组
              <ArrowUpRight size={14} />
            </button>
          )}
        </div>
      )}
      <section className="dr-poll-box dr-wall-box" aria-label="共编设置">
        <strong>
          {wall ? '正在共编' : '一起整理便签'}
          <span>{shared.length + ready.length} / 6</span>
        </strong>
        {!wall ? (
          <>
            <input
              aria-label="共编分组"
              value={wallText}
              maxLength={40}
              placeholder="输入 2 至 4 个分组，用顿号隔开"
              onChange={(e) => setWallText(e.target.value)}
            />
            <small>
              {!labels.length
                ? '请输入 2 至 4 个不同分组，每个最多 8 字。「未分类」由系统提供。'
                : '用顿号分隔 2 至 4 组。勾选公开后，扫码者可共同分组，本场原作者还能修改文字。'}
            </small>
          </>
        ) : (
          <>
            <small>结束共编后才能预览这组便签或发起投票。新投稿需单独勾选公开。</small>
            <div className="dr-wall-live">
              {wall.items.map((card) => (
                <article key={card.id}>
                  <p>{card.text}</p>
                  <div>
                    <select
                      disabled={status.wallPending}
                      data-group={wall.groups.indexOf(card.group)}
                      aria-label={'调整分组 · ' + card.text}
                      value={card.group}
                      onChange={(e) => saveGroup(card, e.target.value)}
                    >
                      <option value="">未分类</option>
                      {wall.groups.map((g) => (
                        <option key={g}>{g}</option>
                      ))}
                    </select>
                    <button
                      aria-label={'撤下 · ' + card.text}
                      disabled={status.wallPending}
                      onClick={() => retract(card)}
                    >
                      撤下
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
        {ready.some((i) => i.group && !(wall?.groups || labels).includes(i.group)) && (
          <small role="status">所选便签中有旧分组不在本轮列表内，公开时将改为「未分类」。</small>
        )}
        <div className="dr-wall-actions">
          {(!wall || ready.length > 0) && (
            <button
              className="dr-poll-action"
              disabled={status.wallPending || !ready.length || (!wall && !labels.length)}
              onClick={() => submitWall(ready, labels)}
            >
              {wall ? '追加所选便签' : '公开所选并开始共编'}
            </button>
          )}
          {wall && (
            <button className="dr-poll-action" disabled={status.wallPending} onClick={endWall}>
              结束共编
            </button>
          )}
        </div>
        {status.wallError && <p role="alert">{status.wallError}</p>}
      </section>
      {shared.length < 6 && (
        <div className="dr-messages dr-wall-queue">
          <b>待公开投稿　{remaining.length}</b>
          {!remaining.length && <p>观众扫码提交的想法先到这里，勾选后才能公开。</p>}
          {remaining.map((idea) => (
            <label key={idea.id}>
              <input
                type="checkbox"
                aria-label={'共编选项 · ' + idea.text}
                checked={chosenWall.includes(idea.id)}
                disabled={
                  status.wallPending || (!chosenWall.includes(idea.id) && shared.length + ready.length >= 6)
                }
                onChange={() => selectForWall(idea.id)}
              />
              <span>
                {idea.group && <small>{idea.group}　</small>}
                {idea.text}
              </span>
              {!inbox.fromCurrentRoom(idea.id) && <small>仅分组</small>}
            </label>
          ))}
        </div>
      )}
    </>
  )
}

export function Inbox({ inbox, select, back, savedLocally, previewWall }) {
  const { status, start, stop, ideas, remove, active, result, choices, toggle, question, setQuestion } = inbox
  const unique = new Set(choices.map((entry) => entry.text)).size === choices.length
  return (
    <div
      className="dr-curtain"
      onClick={(e) => {
        if (e.target === e.currentTarget) back()
      }}
    >
      <section className="dr-inbox" aria-label="观众投稿">
        <header>
          <h2>
            <Users size={19} />
            观众投稿
          </h2>
          <button aria-label="收起投稿" onClick={back}>
            <X size={18} />
          </button>
        </header>
        <div>
          <div className="dr-invite">
            {status.qr ? (
              <>
                <img alt="观众投稿二维码" src={status.qr} />
                <strong>已连接 {status.count || 0} 人</strong>
                <p>
                  {inbox.collaborating
                    ? '本场扫码观众可见共编便签。结束后需手动确认上屏。'
                    : '同一局域网扫码投稿、共编或投票。收起后仍可接收，退出工作台后链接失效。'}
                </p>
                <button
                  disabled={!!active || !!inbox.wall || status.wallPending || status.pending}
                  onClick={stop}
                >
                  停止收集
                </button>
              </>
            ) : (
              <>
                <MessagesSquare size={36} />
                <strong>把问题交给讲者</strong>
                <p>观众可匿名投稿，讲者可挑选便签共编或投票。请在可信局域网使用临时 HTTP 链接。</p>
                {status.error && <p role="alert">{status.error}</p>}
                {serverAvailable ? (
                  <button disabled={status.busy} onClick={start}>
                    {status.busy ? '正在连接…' : '开启扫码投稿'}
                  </button>
                ) : (
                  <p>请在 Mac 应用或本机服务版网页开启。</p>
                )}
              </>
            )}
          </div>
          <div className="dr-poll-panel">
            {status.qr && (
              <nav aria-label="观众互动">
                <button
                  aria-pressed={!inbox.wallTab}
                  disabled={!!inbox.wall || status.wallPending}
                  onClick={() => inbox.pickWallTab(false)}
                >
                  投稿与投票
                </button>
                <button
                  aria-pressed={inbox.wallTab}
                  disabled={!!active || status.pending}
                  onClick={() => inbox.pickWallTab(true)}
                >
                  共编便签
                </button>
              </nav>
            )}
            {status.qr && inbox.wallTab ? (
              <WallControls inbox={inbox} previewWall={previewWall} />
            ) : (
              <>
                {active ? (
                  <section className="dr-poll-box" aria-label="投票中">
                    <strong>
                      投票中 <span aria-live="polite">已收 {totalVotes(active.options)} 票</span>
                    </strong>
                    <b>{active.label}</b>
                    {active.options.map((opt, i) => (
                      <p key={i}>
                        <span>{opt.label}</span>
                        <b>{opt.count} 票</b>
                      </p>
                    ))}
                    <button className="dr-poll-action" disabled={status.pending} onClick={inbox.closePoll}>
                      结束投票并揭晓
                    </button>
                    <small>手机将显示票数。投影仍需手动确认。</small>
                  </section>
                ) : (
                  <>
                    {result && (
                      <section className="dr-poll-box" aria-label="投票结果">
                        <strong>
                          已揭晓 <span>共 {totalVotes(result.options)} 票</span>
                        </strong>
                        <b>{result.label}</b>
                        {result.options.map((opt, i) => (
                          <p key={i}>
                            <span>{opt.label}</span>
                            <b>{opt.count} 票</b>
                          </p>
                        ))}
                        <button className="dr-poll-action" onClick={() => select(result)}>
                          {result.shown ? '再次预览结果' : '预览投票结果'} <ArrowUpRight size={14} />
                        </button>
                        <small>保留最近一轮结果，确认后上屏。</small>
                      </section>
                    )}
                    {status.qr && (
                      <section className="dr-poll-box" aria-label="设置投票">
                        <strong>
                          现场单选 <span>已选 {choices.length} / 5</span>
                        </strong>
                        <input
                          aria-label="投票题目"
                          maxLength={36}
                          placeholder="输入投票题目"
                          value={question}
                          onChange={(e) => setQuestion(e.target.value)}
                        />
                        <small>
                          {!unique
                            ? '选项内容重复，请重新选择。'
                            : '从下方勾选 2 至 5 条投稿，发起后扫码者可见。'}
                        </small>
                        <button
                          className="dr-poll-action"
                          disabled={!question.trim() || choices.length < 2 || !unique || status.pending}
                          onClick={inbox.openPoll}
                        >
                          发起投票
                        </button>
                      </section>
                    )}
                  </>
                )}
                {status.pollError && <p role="alert">{status.pollError}</p>}
                <div className="dr-messages">
                  <b>
                    观众投稿　{ideas.length}　·　未展示 {ideas.filter((i) => !i.shown).length}
                  </b>
                  {!ideas.length && <p>收到的投稿会先出现在这里。选入预览后，仍需你确认上屏。</p>}
                  {ideas.map((idea) => (
                    <div key={idea.id}>
                      <p>
                        {idea.group && <small>{idea.group}　</small>}
                        {idea.curated && <small>原文摘选　</small>}
                        {idea.text}
                      </p>
                      {status.qr && !active && (
                        <label>
                          <input
                            type="checkbox"
                            aria-label={'投票选项 · ' + idea.text}
                            checked={choices.some((o) => o.id === idea.id)}
                            disabled={choices.length >= 5 && !choices.some((o) => o.id === idea.id)}
                            onChange={() => toggle(idea.id)}
                          />
                          投票选项
                        </label>
                      )}
                      <button title="移除投稿" onClick={() => remove(idea.id)}>
                        <Trash2 size={15} />
                      </button>
                      <button onClick={() => select(idea)}>
                        {idea.shown ? '再次预览' : '选入预览'}
                        <ArrowUpRight size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
        <small>
          {savedLocally ? '投稿、备注和最近一轮结果随画布保存在本机。' : '本场暂存，返回首页后清空。'}
          不写入逐字稿或 AI 纪要。投稿需手动确认上屏。
        </small>
      </section>
    </div>
  )
}

export function PollResult({ scene }) {
  const { label, options } = scene
  const total = totalVotes(options)
  const longest = Math.max(...options.map((opt) => Array.from(opt.label).length))
  const max = Math.max(...options.map((opt) => opt.count))
  return (
    <div
      className="sf-poll-results"
      style={{ '--option-size': (longest > 32 ? 2.04 : longest > 25 ? 2.36 : 2.85) + 'cqw' }}
    >
      <div className="sf-poll-meta">
        <span>现场投票</span>
        <b>共 {total} 票</b>
      </div>
      <h2 style={{ fontSize: (Array.from(label).length > 20 ? 3.1 : 4.05) + 'cqw' }}>{label}</h2>
      <div className="sf-poll-list">
        {options.map(({ label, count }, i) => (
          <div key={i} data-leading={max > 0 && max === count}>
            <span>{label}</span>
            <b>{count} 票</b>
            <div>
              <i style={{ width: (total ? (count / total) * 100 : 0) + '%' }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

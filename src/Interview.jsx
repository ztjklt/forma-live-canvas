import { InkStage } from './InkStage.jsx'
import { nativeTheme } from './visualIdentity.js'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Pause,
  Play,
  Projector,
  Quote,
  Search,
  X,
  Network,
} from 'lucide-react'
import { interviewRows, possibleQuestion, makeCard, quoteLimit, promptLimit } from './interview.js'
import './interview.css'

function Identity({ line, role }) {
  return (
    <div className="iv-by">
      <strong>{line.speaker || role}</strong>
      {line.at && <time>{line.at}</time>}
    </div>
  )
}

const chinese =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'word' }) : null
export function Phrasing({ text }) {
  if (!chinese) return text
  return Array.from(chinese.segment(text), ({ segment, index }) =>
    segment.length > 1 && segment.length <= 5 ? (
      <span key={index} style={{ whiteSpace: 'nowrap' }}>
        {segment}
      </span>
    ) : (
      segment
    ),
  )
}
export function InterviewCard({ card, theme, motion, paused }) {
  const { prompt, answer } = card
  const size = Array.from(answer.text).reduce((n, c) => n + (/[ -~]/.test(c) ? 0.61 : 1), 0)
  return (
    <div
      className="iv-art"
      data-ink-card={nativeTheme(theme) === 'ink' ? '' : undefined}
      aria-label="访谈画面"
    >
      {nativeTheme(theme) === 'ink' && (
        <InkStage setting="dialogue" motion={motion} paused={paused} cue={answer.text} />
      )}
      <section className={'iv-sheet' + (prompt ? ' paired' : '')}>
        {prompt && (
          <div className="iv-question">
            <Identity line={prompt} role="提问" />
            <p>
              <Phrasing text={prompt.text} />
            </p>
          </div>
        )}
        <div className="iv-line">
          <Quote aria-hidden="true" fill="currentColor" />
          <blockquote className={size > 44 ? 'long' : size > 27 ? 'medium' : ''}>
            <Phrasing text={answer.text} />
          </blockquote>
          <Identity line={answer} role="原话" />
        </div>
      </section>
    </div>
  )
}

export function InterviewPicker({
  visuals,
  initialNames = true,
  records,
  close,
  commit,
  connected,
  held,
  initial,
  demo,
}) {
  const rows = useMemo(() => interviewRows(records), [records])
  const dialog = useRef(null)
  const source = useRef(null)
  const [query, search] = useState('')
  const [names, reveal] = useState(initialNames)
  const [index, select] = useState(initial)
  const [question, ask] = useState(() => possibleQuestion(rows, initial))
  const [excerpt, choose] = useState('')
  const current = rows[index]
  const selection = excerpt || current?.text || ''
  const card = makeCard(rows, index, question, selection, names)
  const filtered = rows
    .filter((r) => [r.speaker, r.at, r.text].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
    .reverse()
  const count = Array.from(selection).length
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    el.querySelector('.iv-results [aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
    return () => el.close()
  }, [])
  useEffect(() => {
    const el = source.current
    const selectText = () => {
      const text = el.value.slice(el.selectionStart, el.selectionEnd).trim()
      if (text) choose(text)
    }
    el.addEventListener('select', selectText)
    return () => el.removeEventListener('select', selectText)
  }, [index])
  return (
    <dialog
      ref={dialog}
      className="iv-picker"
      aria-label="访谈取句"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header>
        <strong>
          <Quote size={18} />
          访谈取句
        </strong>
        <small>
          {demo ? '示例访谈' : '已定稿'} · {rows.length} 段
        </small>
        <button aria-label="关闭取句" onClick={close}>
          <X size={19} />
        </button>
      </header>
      <div className="iv-body">
        <div className="iv-source">
          <label>
            <Search size={16} />
            <input
              type="search"
              placeholder="搜索原话、发言人、时间"
              aria-label="搜索原话"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className="iv-results">
            {!filtered.length && <p>没有匹配的原文</p>}
            {filtered.map((r) => (
              <button
                key={r.index}
                aria-pressed={r.index === index}
                onClick={() => {
                  select(r.index)
                  ask(possibleQuestion(rows, r.index))
                  choose('')
                }}
              >
                <small>
                  {r.speaker || '第 ' + (r.index + 1) + ' 段'}
                  <time>{r.at}</time>
                  {r.index === index && <Check size={14} />}
                </small>
                <span>{r.text}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="iv-proof">
          <div className="iv-paper">
            {card ? (
              <InterviewCard key={index} card={card} theme={visuals.theme} motion={visuals.motion} />
            ) : (
              <div className="iv-large">
                <Quote size={25} />
                <strong>请在下方选取一段连续原话</strong>
                <span>最多 {quoteLimit} 字，避免大屏文字过小</span>
              </div>
            )}
          </div>
          <div className="iv-tools">
            <label>
              搭配提问
              <select aria-label="搭配提问" value={question} onChange={(e) => ask(Number(e.target.value))}>
                <option value={-1}>只展示原话</option>
                {rows
                  .slice(0, index)
                  .reverse()
                  .filter((r) => Array.from(r.text).length <= promptLimit)
                  .map((r) => (
                    <option key={r.index} value={r.index}>
                      {r.at || '第 ' + (r.index + 1) + ' 段'}　{r.text}
                    </option>
                  ))}
              </select>
              <ChevronDown size={14} />
            </label>
            <label>
              <input type="checkbox" checked={names} onChange={(e) => reveal(e.target.checked)} />
              显示署名
            </label>
          </div>
          <div className="iv-selection">
            <span>拖选下方文字可摘录原句</span>
            <button disabled={!excerpt} onClick={() => choose('')}>
              恢复整段
            </button>
            <b data-long={count > quoteLimit}>
              {count} / {quoteLimit}
            </b>
          </div>
          <textarea
            key={index}
            aria-label="选取原话"
            readOnly
            value={current?.text || ''}
            rows={3}
            ref={source}
          />
        </div>
      </div>
      <footer>
        <small>
          {!connected ? '仅在本窗口展示' : held ? '投影已锁定，观众仍看上一屏' : '投影同步中，确认后观众可见'}
        </small>
        <button disabled={!card} onClick={() => commit(card, names)}>
          {connected && !held ? '确认并上屏' : '在画布展示'}
          <ArrowUpRight size={16} />
        </button>
      </footer>
    </dialog>
  )
}

export function ProjectionBar({
  blackout,
  toggleBlackout,
  capturing,
  stop,
  connected,
  held,
  freeze,
  push,
  resume,
  quote,
  back,
}) {
  return (
    <div className="iv-bar" data-held={connected && !!held}>
      {blackout ? (
        <>
          <span>投影已黑屏</span>
          <button className="iv-push" onClick={toggleBlackout}>
            恢复投影
          </button>
        </>
      ) : (
        connected && (
          <>
            <span role="status">
              <Projector size={16} />
              {held ? '投影已锁定' : '投影同步中'}
            </span>
            {held && (
              <small>
                观众正在看
                {held.quote?.scene
                  ? '演示画面'
                  : held.quote
                    ? '访谈原话'
                    : held.infinite
                      ? '无限画布'
                      : held.focus === 'root' && !held.manual
                        ? '画布全景'
                        : '上一处焦点'}
              </small>
            )}
            <button title="临时黑屏 · B" onClick={toggleBlackout}>
              黑屏
            </button>
            {!held ? (
              <button onClick={freeze} title="观众保留当前画面，讲者可以继续操作">
                <Pause size={14} />
                锁定投影
              </button>
            ) : (
              <>
                <button className="iv-push" onClick={push} title="只更新这一次，送出后继续锁定">
                  <ArrowUpRight size={15} />
                  单次上屏
                </button>
                <button onClick={resume}>
                  <Play size={13} />
                  恢复同步
                </button>
              </>
            )}
          </>
        )
      )}
      {quote && capturing && (
        <button disabled={capturing === '收尾中'} className="iv-stop" onClick={stop}>
          {capturing.startsWith('导入') || capturing === '读取中' ? '停止导入' : '停止收音'}
        </button>
      )}
      {quote && (
        <button onClick={back}>
          <Network size={15} />
          返回导图
        </button>
      )}
    </div>
  )
}

import React, { useRef, useEffect, useLayoutEffect, useState } from 'react'
import { api } from '../ai.js'
import { hiddenSpeech } from '../speechRelations.js'

export function useResearchPanel({
  research,
  stage,
  showRecord,
  rows,
  projection,
  proofs,
  reviews,
  setReviews,
  paused,
  authority,
}) {
  const [options, setOptions] = useState({ images: true, search: false, discover: false, verify: false })
  const [provider, setProvider] = useState('gemini')
  const [automatic, setAutomatic] = useState(false)
  const [busy, setBusy] = useState('')
  const [notice, note] = useState('')
  const [slide, setSlide] = useState(null)
  const [count, mark] = useState(0)
  const inFlight = useRef(),
    automaticKeys = useRef(new Set())
  const pending = projection?.knowledge?.pendingFormulas || []
  const id = stage?.id
  const allowed = research.permitted && !paused
  const relevant = (p) => {
    if (!p.reviewable || !p.key) return
    const ref = p.conflict || p.refs[0]
    const index = rows.findIndex((r) => r.sourceId === ref?.sourceId && r.revision === ref.revision)
    if (index < 0 || projection.blocked?.has(index)) return
    const proof = proofs.get(ref.sourceId)
    const clip = proof?.revision === ref.revision && !hiddenSpeech(proof.text) ? proof.text : ''
    return { sourceId: ref.sourceId, revision: ref.revision, index, clip }
  }
  function cancel() {
    const old = inFlight.current
    inFlight.current = null
    old?.abort()
  }
  useLayoutEffect(() => {
    setSlide(null)
    note('')
    setBusy('')
    setAutomatic(false)
    mark(0)
    automaticKeys.current.clear()
    return cancel
  }, [id])
  useLayoutEffect(() => {
    if (!research.permitted) {
      setAutomatic(false)
      setSlide(null)
    }
    if (slide && !pending.some((p) => p.key === slide.key)) setSlide(null)
    if (inFlight.current && (!allowed || !pending.some((p) => p.key === busy))) {
      cancel()
      setBusy('')
    }
  }, [allowed, projection, busy, slide, research.permitted])
  async function review(p, attachment) {
    const evidence = relevant(p)
    if (!allowed || !evidence || inFlight.current || (!evidence.clip && !attachment)) return
    const { sourceId, revision, clip } = evidence
    const task = new AbortController()
    inFlight.current = task
    setBusy(p.key)
    note('')
    const service = provider === 'openai' ? 'GPT' : 'Gemini'
    try {
      const result = await api(
        'formula-review',
        {
          key: p.key,
          sourceId,
          revision,
          provider,
          approved: true,
          ...(clip ? { transcript: clip, relistened: true } : {}),
          ...(attachment ? { slide: attachment, slideApproved: true } : {}),
        },
        task.signal,
      )
      if (
        task.signal.aborted ||
        result.key !== p.key ||
        !authority.current ||
        authority.current.current(sourceId)?.revision !== revision
      )
        return
      setReviews((old) => [...old, result])
      setSlide(null)
      note(service + ' 已返回独立读式。未通过结构核对的算式仍保留待核。')
    } catch (e) {
      if (!task.signal.aborted) note(e.message + '。可直接核对原话。')
    } finally {
      if (inFlight.current === task) {
        inFlight.current = null
        setBusy('')
      }
    }
  }
  // Keep listening when the presenter closes the sidebar.
  useEffect(() => {
    if (!automatic || !allowed || busy || count >= 6) return
    const p = pending.find(
      (p) => !automaticKeys.current.has(p.key) && !reviews.some((r) => r.key === p.key) && relevant(p)?.clip,
    )
    if (!p) return
    automaticKeys.current.add(p.key)
    mark((n) => n + 1)
    review(p)
  }, [automatic, allowed, busy, count, proofs, projection, reviews])
  function check(field, label, disabled = false) {
    return (
      <label>
        <input
          type="checkbox"
          disabled={research.enabled || research.busy || disabled}
          checked={!!options[field]}
          onChange={(e) => setOptions({ ...options, [field]: e.target.checked })}
        />
        {label}
      </label>
    )
  }
  const files = useRef(null)
  if (!stage || !projection?.graph) return null
  function choose(file, key) {
    if (!file) return
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 1048576) {
      note('请选取不超过 1 MB 的 PNG 或 JPEG 公式局部。')
      return
    }
    const reader = new FileReader()
    reader.onload = () => setSlide({ key, data: reader.result, name: file.name })
    reader.onerror = () => note('未能读取投影片')
    reader.readAsDataURL(file)
  }
  return (
    <div className="research-panel">
      <details>
        <summary>
          知识补充 · {research.enabled ? '本场已联网' : '本地资料'}
          {research.count ? ' · ' + research.count + ' 条自备资料' : ''}
        </summary>
        <p>只给已公开的概念挂资料，来源可点开查看。自备词表仅在本场使用。</p>
        <input
          ref={files}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            research.importGlossary(e.target.files[0])
            e.target.value = ''
          }}
        />
        <button disabled={research.enabled || research.busy} onClick={() => files.current.click()}>
          导入公开词表
        </button>
        {!!research.count && <button onClick={research.clearWords}>清除本场词表</button>}
        {research.permitted ? (
          <>
            <section>
              {check('images', '从开放媒体库查找校园实景', stage.allowArt === false)}
              {check('search', '用 DeepSeek 检索机构与术语')}
              {options.search && check('discover', '识别重要的其他高校全称')}
              {options.search && check('verify', '同时在线核验已有资料的出处')}
            </section>
            <p>只发送公开名称及必要的消歧词。每次开启最多 6 次检索，文字搜索成功一次约 ¥0.005。</p>
            {research.enabled ? (
              <button onClick={research.revoke}>停止外查并移除联网资料</button>
            ) : (
              <button
                disabled={paused || research.busy || (!options.search && !options.images)}
                onClick={() =>
                  research.authorize({
                    ...options,
                    discover: options.search && options.discover,
                    verify: options.search && options.verify,
                  })
                }
              >
                {research.busy ? '正在开启…' : '确认本场公开，允许所选检索'}
              </button>
            )}
          </>
        ) : (
          <p>本机双屏试用且允许外发时可开启检索。</p>
        )}
        {research.message && <p role="status">{research.message}</p>}
      </details>
      <details>
        <summary>公式复核 · {automatic ? '自动 ' + count + '/6' : '按需确认'}</summary>
        <p>本地先检查结构、单位和代入。复杂公式可另请模型独立读式。投影片只在点选发送时上传。</p>
        <label>
          独立读式
          <select
            aria-label="复核模型"
            value={provider}
            disabled={!!busy || automatic}
            onChange={(e) => setProvider(e.target.value)}
          >
            <option value="gemini">Gemini</option>
            <option value="openai">GPT</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            disabled={!research.permitted || count >= 6}
            checked={automatic}
            onChange={(e) => {
              setAutomatic(e.target.checked)
              if (!e.target.checked) {
                cancel()
                setBusy('')
              }
            }}
          />
          允许发送本场公式复听短文，最多 6 次
        </label>
        <p>仅使用已有本机复听证据，按所选服务计费。没有第二份证据时由讲者核对。</p>
      </details>
      {pending
        .filter((p) => p.key)
        .map((p) => {
          const proof = relevant(p)
          const conflict = p.conflict || p.refs[0],
            index = rows.findIndex(
              (r) => r.sourceId === conflict?.sourceId && r.revision === conflict.revision,
            )
          if (index < 0 || projection.blocked?.has(index)) return null
          const attached = slide?.key === p.key && slide
          const last = reviews.findLast((r) => r.key === p.key)
          return (
            <section key={p.key} className="math-check">
              <strong>{p.label || '公式'} · 仅讲者核对</strong>
              <p>{p.question}</p>
              {p.reason !== p.question && <p>{p.reason}</p>}
              <button onClick={() => showRecord(index)}>核对原话 {index + 1}</button>
              {p.choices?.map((choice) => (
                <button
                  className="math-option"
                  key={choice.id}
                  onClick={() => {
                    setReviews((old) => [...old, { key: p.key, choice: choice.id }])
                    note('讲者已确认，内容更正后需重新核对。')
                  }}
                >
                  {choice.label} · {choice.plain}
                </button>
              ))}
              {last?.kind === 'independent' && (
                <p>
                  独立读式 · {last.slideFormula || last.formula || '没有读清'}
                  {last.uncertain ? '（不确定）' : ''}
                </p>
              )}
              {proof && research.permitted && (
                <details>
                  <summary>独立读式与投影片</summary>
                  {proof.clip && <p>本机复听 · {proof.clip}</p>}
                  <label>
                    公式局部
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      aria-label="公式投影片局部"
                      onChange={(e) => {
                        choose(e.target.files[0], p.key)
                        e.target.value = ''
                      }}
                    />
                  </label>
                  {attached && (
                    <>
                      <img src={attached.data} alt="将发送的投影片局部" />
                      <button onClick={() => setSlide(null)}>移除图片</button>
                    </>
                  )}
                  <button
                    disabled={!allowed || !!busy || (!proof.clip && !attached)}
                    onClick={() => review(p, attached?.data)}
                  >
                    {busy === p.key
                      ? '正在独立复核…'
                      : '授权发送' +
                        (attached ? (proof.clip ? '复听与局部图' : '局部图') : '复听短文') +
                        '给 ' +
                        (provider === 'gemini' ? 'Gemini' : 'GPT')}
                  </button>
                </details>
              )}
            </section>
          )
        })}
      {notice && <p role="status">{notice}</p>}
      {!!reviews.length && (
        <button
          onClick={() => {
            setReviews((old) => old.slice(0, -1))
            note('已撤销最近一次复核')
          }}
        >
          撤销最近一次复核
        </button>
      )}
    </div>
  )
}

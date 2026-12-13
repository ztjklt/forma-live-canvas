import React, { useState, useEffect, useRef } from 'react'
import {
  SlidersHorizontal,
  KeyRound,
  X,
  ChevronRight,
  Check,
  Copy,
  ShieldCheck,
  Download,
  LoaderCircle,
  Sparkles,
  AudioLines,
  Image,
  Workflow,
  FileText,
  RefreshCw,
  ChevronDown,
  ExternalLink,
  ArrowRight,
} from 'lucide-react'
import {
  api,
  vendors,
  routes,
  providerFor,
  usable,
  routeDefaults,
  prefKey,
  reportGroups,
  reportMarkdown,
} from './ai'
import { CostPanel } from './CostPanel'
import { downloadFile } from './sessions'

const addresses = {
  aliyun: 'https://help.aliyun.com/zh/model-studio/get-api-key/',
  deepseek: 'https://platform.deepseek.com/api_keys',
  gemini: 'https://aistudio.google.com/apikey',
  openai: 'https://platform.openai.com/api-keys',
}
const storeNames = { env: '环境变量', keychain: 'Mac 钥匙串', memory: '仅本次服务', none: '未配置' }
const icons = { minutes: FileText, writer: Workflow, art: Image, speech: AudioLines }
function Frame({ title, close, children, icon: Icon, kind }) {
  const ref = useRef(null)
  useEffect(() => {
    const active = document.activeElement
    ref.current?.focus()
    return () => active?.focus()
  }, [])
  return (
    <div
      className="veil ai-veil"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        className={'ai-window ' + kind}
        aria-label={title}
        role="dialog"
        aria-modal="true"
        ref={ref}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key !== 'Tab') return
          const list = [
            ...ref.current.querySelectorAll(
              'button:not(:disabled),select:not(:disabled),input:not(:disabled),a[href]',
            ),
          ]
          if (e.shiftKey && e.target === list[0]) {
            e.preventDefault()
            list.at(-1)?.focus()
          } else if (!e.shiftKey && e.target === list.at(-1)) {
            e.preventDefault()
            list[0]?.focus()
          }
        }}
      >
        <header>
          <span className="ai-icon">
            <Icon size={19} />
          </span>
          <h2>{title}</h2>
          {kind === 'config' && <kbd>⌘ K</kbd>}
          <button aria-label="关闭" className="tool" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </div>
  )
}

function Protocol({ status, choose, provider, update }) {
  const meta = status.credentials[provider]
  const [persist, keep] = useState(meta.canPersist),
    [feedback, show] = useState(null),
    [busy, wait] = useState(''),
    [replacement, replace] = useState(false),
    [filled, mark] = useState(false)
  const input = useRef(null),
    workspace = useRef(null)
  const connect = async (action) => {
    const secret = input.current?.value.trim() || ''
    if (
      action === 'remove' &&
      !confirm(
        '从 ' +
          storeNames[meta.source] +
          ' 移除本机使用的 ' +
          vendors[provider] +
          ' 密钥？这不会注销服务商账户。',
      )
    )
      return
    wait(action)
    show(null)
    try {
      const next = await api('credentials', {
        provider,
        action,
        secret,
        persist,
        workspace: workspace.current?.value.trim(),
      })
      update(next)
      if (action !== 'test') {
        replace(false)
        mark(false)
        if (input.current) input.current.value = ''
      }
      show({
        ok: true,
        checks: next.checks,
        text:
          action === 'save'
            ? '已保存，立即生效'
            : action === 'test'
              ? '已连接，仅查询了模型列表。实际调用还需对应权限和余额。'
              : '已移除本次配置',
      })
    } catch (e) {
      show({ text: e.message })
    } finally {
      wait('')
    }
  }
  const editing = !meta.enabled || replacement
  return (
    <>
      <div className="vendor-list">
        {Object.entries(vendors).map(([p, name]) => (
          <button key={p} disabled={!!busy} aria-pressed={provider === p} onClick={() => choose(p)}>
            <span className={'service-dot' + (status[p] ? ' on' : '')} />
            {name}
          </button>
        ))}
      </div>
      <div className="connection">
        <div className="key-label">
          <strong>{vendors[provider]} API Key</strong>
          <a href={addresses[provider]} target="_blank" rel="noopener noreferrer">
            获取密钥 <ExternalLink size={13} />
          </a>
        </div>
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (filled && !busy) connect('save')
            }}
          >
            {provider === 'aliyun' && (
              <input
                className="key-input"
                style={{ marginBottom: 9 }}
                type="text"
                spellCheck={false}
                autoComplete="off"
                aria-label="北京工作空间 ID"
                placeholder="北京地域 · 工作空间 ID"
                ref={workspace}
                maxLength={63}
                disabled={!!busy}
              />
            )}
            <input
              ref={input}
              className="key-input"
              aria-label={vendors[provider] + ' API Key'}
              type="password"
              disabled={!!busy}
              spellCheck={false}
              autoComplete="new-password"
              placeholder={'粘贴 ' + vendors[provider] + ' 密钥'}
              maxLength={1024}
              onChange={(e) => {
                mark(!!e.target.value.trim())
                show(null)
              }}
            />
            <label className="persist">
              <input
                type="checkbox"
                checked={persist}
                disabled={!meta.canPersist || !!busy}
                onChange={(e) => keep(e.target.checked)}
              />
              {meta.canPersist ? '保存到这台 Mac 的钥匙串' : '钥匙串不可用，仅在本次服务中使用'}
            </label>
            <div className="key-actions">
              {replacement && (
                <button
                  type="button"
                  className="plain"
                  disabled={!!busy}
                  onClick={() => {
                    replace(false)
                    mark(false)
                    show(null)
                  }}
                >
                  取消
                </button>
              )}
              <button
                type="button"
                className="secondary"
                disabled={!!busy || !filled}
                onClick={() => connect('test')}
              >
                {busy === 'test' ? '测试中…' : '测试连接'}
              </button>
              <button className="confirm" disabled={!filled || !!busy}>
                {busy === 'save' ? '保存中…' : '保存密钥'}
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="saved-key">
              <KeyRound size={16} />
              <code>•••• •••• •••• {meta.tail}</code>
              <span>{meta.deferred ? 'Mac 钥匙串 · 已保存' : storeNames[meta.source]}</span>
            </div>
            <div className="key-actions">
              {meta.source !== 'env' && (
                <button className="plain remove" disabled={!!busy} onClick={() => connect('remove')}>
                  移除
                </button>
              )}
              <button
                className="secondary"
                disabled={!!busy}
                onClick={() => {
                  replace(true)
                  show(null)
                }}
              >
                替换密钥
              </button>
              <button className="confirm" disabled={!!busy} onClick={() => connect('test')}>
                {busy === 'test' ? '测试中…' : '测试连接'}
              </button>
            </div>
          </>
        )}
        {feedback && (
          <div role="status" className={feedback.ok ? 'ai-ok' : 'ai-error'}>
            {feedback.text}
            {!!feedback.checks?.length && (
              <div className="check-list">
                {feedback.checks.map((c) => (
                  <span className={c.listed ? 'listed' : ''} key={c.label}>
                    {c.label} · {c.listed ? '已列出' : '未列出'}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="ai-note">
        <ShieldCheck size={16} />
        <span>
          {provider === 'openai'
            ? '文字默认使用 GPT-4o mini。生图需手动点击，每次一张低质量档预览。'
            : provider === 'aliyun'
              ? 'Fun-ASR 实时听写使用北京地域，需填写工作空间 ID 和对应 API Key。'
              : '每个服务商只使用自己的密钥。'}
          密钥由本机服务保管，独立投影窗口和手机遥控不显示密钥。
        </span>
      </div>
    </>
  )
}
function ModelRoutes({ status, openKeys }) {
  const [pref, set] = useState(() => routeDefaults(status)),
    [saved, say] = useState('')
  function change(task, id) {
    const next = { ...pref, [task]: id }
    try {
      localStorage.setItem(prefKey, JSON.stringify(next))
      set(next)
      say('已保存默认选择')
    } catch {
      say('无法在本机保存设置')
    }
  }
  return (
    <div className="route-list">
      {Object.entries(routes).map(([task, route]) => {
        const Icon = icons[task],
          provider = providerFor(pref[task]),
          meta = status.credentials[provider]
        return (
          <div className="route" key={task}>
            <Icon size={18} />
            <div>
              <strong>{route.label}</strong>
              {meta ? (
                <button className="provider-link" onClick={() => openKeys(provider)}>
                  {vendors[provider]} {meta.enabled ? '··' + meta.tail : '待配置'} <ChevronRight size={12} />
                </button>
              ) : (
                <small>本机处理</small>
              )}
            </div>
            <select
              value={pref[task]}
              aria-label={route.label}
              onChange={(e) => change(task, e.target.value)}
            >
              {Object.entries(route.options).map(([id, name]) => (
                <option key={id} value={id} disabled={task !== 'minutes' && !usable(status, id)}>
                  {name}
                  {usable(status, id) ? '' : ' · 未配置'}
                </option>
              ))}
            </select>
          </div>
        )
      })}
      <div className="ai-note">
        <Check size={16} />
        <span>
          {saved && saved + '。'}
          转写与实时导图的选择用于新画布。纪要和配图在下一次使用时生效。云端调用可能计费。
        </span>
      </div>
    </div>
  )
}
export function AiSettings({ close, initial = 'deepseek', initialTab = 'keys' }) {
  const [provider, choose] = useState(initial),
    [tab, page] = useState(initialTab),
    [status, set] = useState(),
    [error, fail] = useState('')
  useEffect(() => {
    if (tab === 'budget' || status) return
    api('status')
      .then(set)
      .catch((e) => fail(e.message))
  }, [tab, status])
  return (
    <Frame title="AI 设置" icon={SlidersHorizontal} close={close} kind="config">
      <div className="ai-scroll">
        <div className="ai-tabs">
          {[
            ['keys', 'API 密钥'],
            ['routes', '模型分工'],
            ['budget', '用量与费用'],
          ].map(([id, label]) => (
            <button key={id} aria-pressed={tab === id} onClick={() => page(id)}>
              {label}
            </button>
          ))}
        </div>
        {tab === 'budget' ? (
          <CostPanel />
        ) : error ? (
          <p className="ai-error">{error}</p>
        ) : !status ? (
          <p className="loading-model">
            <LoaderCircle size={17} className="spin" />
            读取本机配置…
          </p>
        ) : tab === 'keys' ? (
          <Protocol key={provider} provider={provider} status={status} choose={choose} update={set} />
        ) : (
          <ModelRoutes
            status={status}
            openKeys={(p) => {
              choose(p)
              page('keys')
            }}
          />
        )}
      </div>
    </Frame>
  )
}

function Item({ item, rows }) {
  const [show, toggle] = useState(false)
  return (
    <li>
      {item.title && <strong>{item.title}</strong>}
      <p>{item.text}</p>
      {item.owner !== undefined && (
        <small>
          负责人　{item.owner || '未明确'}　　期限　{item.due || '未明确'}
        </small>
      )}
      <button className="refs" aria-expanded={show} onClick={() => toggle((v) => !v)}>
        {rows[item.refs[0] - 1]?.at || '原文'} · {item.refs.length} 段依据
        <ChevronDown size={12} />
      </button>
      {show && (
        <div className="ref-list">
          {item.refs.map((id) => {
            const r = rows[id - 1]
            return r ? (
              <blockquote key={id}>
                <span>
                  {r.speaker || '原文'}　{r.at}
                </span>
                {r.text}
              </blockquote>
            ) : null
          })}
        </div>
      )}
    </li>
  )
}
export function Minutes({ source, report, commit, close, settings, live, recording, suggested }) {
  const [status, set] = useState(null),
    [model, pick] = useState('deepseek-flash'),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [copied, copy] = useState(false)
  const { title, rows } = source
  const cancel = useRef(null),
    scroll = useRef()
  useEffect(() => {
    api('status')
      .then((s) => {
        set(s)
        const preferred = routeDefaults(s).minutes
        pick(
          suggested && providerFor(preferred) !== suggested
            ? suggested === 'deepseek'
              ? 'deepseek-flash'
              : suggested
            : preferred,
        )
      })
      .catch((e) => fail(e.message))
    return () => cancel.current?.abort()
  }, [])
  const provider = providerFor(model),
    ok = status && usable(status, model)
  const generate = async () => {
    if (!ok || busy) return
    const controller = new AbortController()
    cancel.current = controller
    wait(true)
    fail('')
    copy(false)
    try {
      const result = await api(
        'minutes',
        { provider, model, title, records: rows.map(({ speaker, text }) => ({ speaker, text })) },
        controller.signal,
      )
      if (!controller.signal.aborted) {
        commit(result.report)
        scroll.current?.scrollTo(0, 0)
      }
    } catch (e) {
      if (!controller.signal.aborted) fail(e.message || '生成失败，请重试')
    } finally {
      wait(false)
    }
  }
  const markdown = report ? reportMarkdown(report, rows, title) : ''
  return (
    <Frame title="AI 纪要" icon={Sparkles} close={close} kind="report">
      <div className="ai-scroll report-body" ref={scroll}>
        <div className="report-top">
          <h3>{title}</h3>
          <small>
            {live ? (rows.some((row) => row.at) ? '现场记录' : '手动提纲') : '示例访谈'} · {rows.length} 段
            {recording ? ' · 仅含打开时已完成的发言' : ''}
            {report ? ' · ' + report.model : ''}
          </small>
        </div>
        {busy ? (
          <div className="report-wait">
            <LoaderCircle size={24} className="spin" />
            <strong>
              {vendors[provider]} 正在整理 {rows.length} 段文字
            </strong>
            <p>归纳核心观点，并为结论标注原文出处。</p>
          </div>
        ) : report ? (
          <>
            <div className="abstract">{report.summary}</div>
            {Object.entries(reportGroups).map(([group, label]) =>
              report[group].length ? (
                <section key={group}>
                  <h4>{label}</h4>
                  <ol>
                    {report[group].map((item, i) => (
                      <Item key={i} item={item} rows={rows} />
                    ))}
                  </ol>
                </section>
              ) : null,
            )}
            {!!Object.keys(reportGroups).filter((k) => !report[k].length).length && (
              <small>
                原文未明确提及
                {Object.keys(reportGroups)
                  .filter((k) => !report[k].length)
                  .map((k) => reportGroups[k])
                  .join('、')}
                。
              </small>
            )}
          </>
        ) : (
          <div className="report-intro">
            <FileText size={28} />
            <strong>{rows.length ? '从发言整理一份可核对的纪要' : '等待发言'}</strong>
            <p>
              {rows.length
                ? '提炼核心观点、会议决定、行动项和待讨论问题。展开每条依据即可核对原文。'
                : '开始收音、导入录音或补充文字后，再来生成纪要。'}
            </p>
          </div>
        )}
        {error && (
          <p className="ai-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <footer>
        {report && !busy && (
          <div className="export-report">
            <button
              onClick={() =>
                navigator.clipboard
                  .writeText(markdown)
                  .then(() => copy(true))
                  .catch(() => fail('无法使用剪贴板，请导出纪要'))
              }
            >
              <Copy size={15} />
              {copied ? '已复制' : '复制'}
            </button>
            <button
              onClick={() =>
                downloadFile(
                  title + ' · AI 纪要.md',
                  new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
                )
              }
            >
              <Download size={15} />
              导出 AI 纪要
            </button>
          </div>
        )}
        <div className="report-actions">
          <select
            aria-label="纪要模型"
            value={model}
            disabled={busy}
            onChange={(e) => {
              pick(e.target.value)
              fail('')
            }}
          >
            {Object.entries(routes.minutes.options).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <button
            className="tool"
            disabled={busy}
            title="AI 设置"
            aria-label="配置纪要密钥"
            onClick={() => settings(provider)}
          >
            <SlidersHorizontal />
          </button>
          {status && !ok ? (
            <button className="confirm" onClick={() => settings(provider)}>
              配置密钥 <ArrowRight size={15} />
            </button>
          ) : (
            <button className="confirm" disabled={!ok || !rows.length || busy} onClick={generate}>
              {report ? <RefreshCw size={15} /> : <Sparkles size={15} />}
              {busy ? '整理中…' : report ? '重新生成' : '生成纪要'}
            </button>
          )}
        </div>
        <small>
          生成时将标题、文字和发言人标签发送给 {vendors[provider]}，可能产生费用。不会上传音频或图片。
        </small>
      </footer>
    </Frame>
  )
}

import React, { useState, useEffect } from 'react'
import { api } from './ai'
import { costs, speechRates, writerRates } from './costs'
const yuan = (n) => '¥' + n.toFixed(2)
const companies = { deepseek: 'DeepSeek', openai: 'GPT', gemini: 'Gemini' }
function Usage() {
  const [report, set] = useState(null)
  const [error, fail] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const load = () =>
      api('usage', {}, controller.signal)
        .then((data) => {
          set(data)
          fail('')
        })
        .catch(() => {
          if (!controller.signal.aborted) fail('暂时无法读取本机用量')
        })
    load()
    const timer = setInterval(load, 8000)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [])
  if (error || !report) return <p>{error || '读取本机用量…'}</p>
  return (
    <section className="actual-usage">
      <h3>本机累计用量</h3>
      <small>
        自 {new Date(report.started).toLocaleString('zh-CN', { hour12: false })} 起 · 本机网页版与 Mac 版合计
      </small>
      <table>
        <thead>
          <tr>
            <th>服务商</th>
            <th>请求</th>
            <th>Token</th>
            <th>估算费用</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(companies).map(([id, name]) => {
            const r = report.providers[id]
            const units = [
              r.images > 0 && r.images + ' 张图',
              r.seconds > 0 && r.seconds.toFixed(1) + ' 秒语音',
              r.failed > 0 && r.failed + ' 次失败',
              r.missing > 0 && r.missing + ' 次未返回用量',
              r.unpriced > 0 && r.unpriced + ' 次未计价',
            ].filter(Boolean)
            const money =
              (r.unpriced || r.failed) && !r.cost
                ? '待核对'
                : (id === 'deepseek' ? '¥' : '$') + (r.cost ? r.cost.toFixed(6) : '0')
            return (
              <React.Fragment key={id}>
                <tr>
                  <th>{name}</th>
                  <td>{r.calls}</td>
                  <td>
                    {!r.tokens && (r.missing || r.failed || r.seconds) ? '—' : r.tokens.toLocaleString()}
                  </td>
                  <td>{money}</td>
                </tr>
                {!!units.length && (
                  <tr>
                    <td colSpan="4">{units.join(' · ')}</td>
                  </tr>
                )}
              </React.Fragment>
            )
          })}
        </tbody>
      </table>
      {!report.durable && <p className="ai-error">本地记录不可用，仅统计本次服务启动后的请求。</p>}
      <p>
        按接口回传的用量和公开单价估算。实时语音按完成的分段统计。切换密钥后继续累计。未计价部分及实际扣费请查服务商账单。
      </p>
    </section>
  )
}
export function CostPanel() {
  const [minutes, change] = useState(60),
    [interval, pace] = useState(15)
  const calc = costs(minutes, interval)
  return (
    <section className="budget">
      <Usage />
      <h3>单场费用试算</h3>
      <div className="budget-main">
        <label>
          单场时长<strong>{minutes} 分钟</strong>
        </label>
        <input
          type="range"
          min="5"
          max="180"
          step="5"
          aria-label="单场时长（分钟）"
          value={minutes}
          onChange={(e) => change(+e.target.value)}
        />
        <label>
          提炼频率
          <select aria-label="估算提炼频率" value={interval} onChange={(e) => pace(+e.target.value)}>
            {[10, 15, 30, 60].map((s) => (
              <option key={s} value={s}>
                每 {s} 秒一次
              </option>
            ))}
          </select>
        </label>
        <div className="budget-total">
          <span>百炼实时转写 + DeepSeek 导图与纪要</span>
          <strong>
            {yuan(calc.speech[2] + calc.writer[1])} – {yuan(calc.speech[2] + calc.writer[2])}
          </strong>
        </div>
      </div>
      <h3>实时转写</h3>
      {speechRates.map(([name, rate, note], i) => (
        <div className="budget-line" key={name}>
          <div>
            {name}
            <small>{note}</small>
          </div>
          <strong>{yuan(calc.speech[i])}</strong>
        </div>
      ))}
      <h3>画布提炼 {calc.calls} 次 + 一份纪要</h3>
      {writerRates.map(([name], i) => (
        <div key={name} className="budget-line">
          <div>{name}</div>
          <strong>{yuan(calc.writer[i])}</strong>
        </div>
      ))}
      <p>
        仅供预算，调整不会改动模型或发起调用。每轮按 500 输入和 100 输出 token，纪要每小时按 1.4 万输入、每份
        900 输出 token。每美元按 7 元估算。按 2026 年 12 月 12
        日公开价，不含图片、折扣和缓存。实际用量随停顿、语言和模型变化。
      </p>
    </section>
  )
}

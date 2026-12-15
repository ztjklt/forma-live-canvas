import { durationLabel, speakers } from './model.js'
import { group2, groupName, groupServices, hasGroup } from './modelGroup.js'
export const isDesktop = import.meta.env?.MODE === 'desktop' && globalThis.zhiyu?.desktop === true
export const serverAvailable =
  (import.meta.env?.MODE === 'railway' && location.protocol === 'https:') ||
  ((import.meta.env?.DEV || isDesktop) &&
    location.protocol === 'http:' &&
    ['127.0.0.1', 'localhost'].includes(location.hostname))
export const vendors = { deepseek: 'DeepSeek', openai: 'OpenAI', gemini: 'Gemini', aliyun: '阿里百炼' }
export const routes = {
  minutes: {
    label: '会议纪要',
    options: {
      'deepseek-flash': 'DeepSeek Flash',
      'deepseek-v4-pro': 'DeepSeek V4 Pro',
      openai: 'GPT-4o mini',
      gemini: 'Gemini',
    },
  },
  speech: {
    label: '语音转文字',
    options: {
      'whisper-speakers': '本机 Whisper · 分人',
      whisper: '本机 Whisper',
      local: '文字输入',
      aliyun: 'Fun-ASR 实时',
      openai: 'OpenAI 实时',
      gemini: 'Gemini 分段',
    },
  },
  writer: {
    label: '实时导图',
    options: {
      [group2]: groupName,
      deepseek: 'DeepSeek Flash',
      qwen: '本机千问 3',
      excerpt: '原文摘录',
      openai: 'GPT-4o mini',
      gemini: 'Gemini',
    },
  },
  art: {
    label: '按需配图',
    options: {
      deepseek: 'DeepSeek · 矢量插画',
      gemini: 'Gemini · 图像',
      openai: 'OpenAI · 图像',
      local: '仅本地配图',
    },
  },
}
export const providerFor = (id) => (id?.startsWith('deepseek') ? 'deepseek' : id)
export const isCloud = (id) => id === group2 || Object.hasOwn(vendors, providerFor(id))
export const serviceName = (id) => (id === group2 ? groupServices : vendors[providerFor(id)])
export function usable(status, id) {
  if (id === group2) return hasGroup(status)
  if (id === 'whisper-speakers') return !!(status.whisper && status.speakers)
  return ['local', 'excerpt'].includes(id) || !!status[providerFor(id)]
}
export const prefKey = 'forma.default-models.v1'
export function routeDefaults(status) {
  let prefs = {}
  try {
    prefs = JSON.parse(localStorage.getItem(prefKey)) || {}
  } catch {}
  const result = {
    minutes: status.deepseek
      ? 'deepseek-flash'
      : status.openai
        ? 'openai'
        : status.gemini
          ? 'gemini'
          : 'deepseek-flash',
    speech: status.whisper ? (status.speakers ? 'whisper-speakers' : 'whisper') : 'local',
    writer: hasGroup(status) ? group2 : status.deepseek ? 'deepseek' : status.qwen ? 'qwen' : 'excerpt',
    art: status.openai ? 'openai' : status.deepseek ? 'deepseek' : status.gemini ? 'gemini' : 'local',
  }
  for (const task of Object.keys(routes)) {
    if (
      Object.hasOwn(routes[task].options, prefs[task]) &&
      (task === 'minutes' || usable(status, prefs[task]))
    )
      result[task] = prefs[task]
  }
  return result
}
export async function api(action, body = {}, signal) {
  if (!serverAvailable) throw Error('请打开 织语 本机网页版使用此功能')
  const res = await fetch('/api/forma/' + action, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!res.headers.get('content-type')?.includes('application/json')) throw Error('请启动本机服务')
  const data = await res.json()
  if (!res.ok) throw Error(data.error || '暂时无法连接本机服务')
  return data
}
export function reportSource(live, transcript) {
  const rows = !live
    ? transcript.map((l) => ({ text: l.text, speaker: speakers[l.who], at: durationLabel(l.at) }))
    : live.records.length
      ? live.records.map(({ text, speaker, at }) => ({ text, speaker, at }))
      : live.outline.map((b) => ({ text: b.label + '，' + b.points.join('，'), at: '', speaker: '' }))
  const title = live?.title || 'AI 与创造力'
  // A corrected or re-ordered transcript must never be paired with old citations.
  let stamp = 2166136261
  for (const c of JSON.stringify([title, rows])) stamp = Math.imul(stamp ^ c.codePointAt(0), 16777619)
  return { title, rows, stamp }
}
export const reportGroups = {
  topics: '核心观点',
  decisions: '会议决定',
  actions: '行动项',
  questions: '待讨论问题',
}
export function reportMarkdown(report, rows, title) {
  const lines = ['# ' + title + ' · 会议纪要', '', report.summary, '']
  for (const [group, label] of Object.entries(reportGroups)) {
    lines.push('## ' + label, '')
    if (!report[group].length) lines.push('本次发言中未明确提及。')
    for (const item of report[group]) {
      const metadata = [item.owner, item.due].filter(Boolean).join(' · ')
      const refs = item.refs.map((n) => rows[n - 1]?.at || '第 ' + n + ' 段').join('、')
      lines.push(
        '- ' +
          (item.title ? '**' + item.title + '**　' : '') +
          item.text +
          (metadata ? '（' + metadata + '）' : '') +
          '　[' +
          refs +
          ']',
      )
    }
    lines.push('')
  }
  lines.push('由 ' + report.model + ' 整理，重要信息请对照原文核实。', '')
  return lines.join('\n')
}

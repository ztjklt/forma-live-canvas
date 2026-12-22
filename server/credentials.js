import { spawnSync } from 'node:child_process'
import { dashHost } from './funAsr.js'
const service = 'Forma Canvas · API'
// Only inspect existence. Never request password output or capture any attributes.
// macOS reads the Keychain via /usr/bin/security; other platforms are probed
// through the native keyring inside macEntries()/vault.load(), so defer to it.
export function savedProviders() {
  if (process.platform === 'darwin') {
    return Object.keys(names).filter(
      (p) =>
        spawnSync('/usr/bin/security', ['find-generic-password', '-s', service, '-a', p], {
          stdio: 'ignore',
          timeout: 1500,
        }).status === 0,
    )
  }
  // Windows Credential Manager / Linux Secret Service: macEntries() returns live
  // entries and vault.load() probes each one, so no pre-discovery is needed here.
  return null
}
const names = {
  aliyun: 'DASHSCOPE_API_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  openai: 'OPENAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
}
const endpoints = {
  deepseek: 'https://api.deepseek.com/models',
  openai: 'https://api.openai.com/v1/models',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/models',
}

// Use native bindings so a key is never put on a command line or in a file served by Vite.
// @napi-rs/keyring uses Keychain on macOS, Credential Manager on Windows,
// and Secret Service on Linux. Keep the old name (macEntries) for compatibility.
export async function macEntries() {
  try {
    const { AsyncEntry } = await import('@napi-rs/keyring')
    const entries = Object.fromEntries(Object.keys(names).map((p) => [p, new AsyncEntry(service, p)]))
    // Linux headless systems often have no Secret Service; probe before using.
    if (process.platform === 'linux') {
      await entries.deepseek.getPassword().catch(() => null)
    }
    return entries
  } catch {
    return null
  }
}
export function keyStore(base, entries) {
  const env = { ...base },
    source = {},
    issues = new Set()
  const deferred = new Map()
  const pending = new Map()
  const deniedMessage = '未获钥匙串访问权限。请到「AI 设置 → API 密钥」选择该服务，点「测试连接」重试。'
  function stored(p, value) {
    deferred.delete(p)
    issues.delete(p)
    if (p === 'aliyun') {
      const data = JSON.parse(value)
      dashHost(data.workspace)
      env.DASHSCOPE_WORKSPACE = data.workspace
      value = data.key
    }
    env[names[p]] = value
    source[p] = 'keychain'
  }
  function restore(p) {
    deferred.delete(p)
    if (p === 'aliyun') env.DASHSCOPE_WORKSPACE = base.DASHSCOPE_WORKSPACE || ''
    const field = names[p]
    env[field] = base[field] || ''
    source[p] = env[field] ? 'env' : 'none'
  }
  async function load(discovered = null) {
    await Promise.all(
      Object.keys(names).map(async (p) => {
        restore(p)
        if (!entries) return
        if (discovered) {
          if (discovered.includes(p)) {
            source[p] = 'keychain'
            deferred.set(p, 'saved')
          }
          return
        }
        try {
          const secret = await entries[p].getPassword()
          if (secret) stored(p, secret)
        } catch {
          issues.add(p)
        }
      }),
    )
  }
  async function unlock(p, { retry = false } = {}) {
    if (!deferred.has(p)) return
    if (!pending.has(p)) {
      // Live tasks keep arriving after a refusal. Only a deliberate connection test may ask again.
      if (deferred.get(p) === 'denied' && !retry) throw Error(deniedMessage)
      pending.set(
        p,
        Promise.resolve()
          .then(async () => {
            let value
            try {
              value = await entries[p].getPassword()
            } catch {
              deferred.set(p, 'denied')
              throw Error(deniedMessage)
            }
            if (value) stored(p, value)
            else restore(p)
          })
          .finally(() => pending.delete(p)),
      )
    }
    return pending.get(p)
  }
  function status() {
    return Object.fromEntries(
      Object.keys(names).map((p) => {
        const key = env[names[p]] || ''
        return [
          p,
          {
            enabled: deferred.has(p) || (!!key && (p !== 'aliyun' || !!env.DASHSCOPE_WORKSPACE)),
            deferred: deferred.has(p),
            source: source[p],
            tail: key.length >= 12 ? key.slice(-4) : '',
            canPersist: !!entries && !issues.has(p),
            locked: issues.has(p) || deferred.get(p) === 'denied',
          },
        ]
      }),
    )
  }
  async function change({ provider: p, action, secret, persist, workspace }) {
    if (!Object.hasOwn(names, p)) throw Error('请选择支持的服务商')
    const field = names[p]
    if (pending.has(p)) await pending.get(p)
    if (action === 'remove') {
      if (source[p] === 'keychain') {
        try {
          await entries[p].deleteCredential()
        } catch {
          throw Error('未能从钥匙串移除，请解锁后重试')
        }
      } else if (source[p] !== 'memory') throw Error('环境变量中的密钥需要在原配置中移除')
      restore(p)
      // A temporary override may have covered a previously saved credential.
      if (entries && !issues.has(p)) {
        try {
          const saved = await entries[p].getPassword()
          if (saved) stored(p, saved)
        } catch {
          issues.add(p)
        }
      }
      return
    }
    const input = typeof secret === 'string' ? secret.trim() : ''
    if (input && !/^[!-~]{12,1024}$/.test(input)) throw Error('密钥格式不正确，请粘贴完整的 API Key')
    if (action === 'test' && !input) await unlock(p, { retry: true })
    const space = input ? workspace : env.DASHSCOPE_WORKSPACE
    const api = p === 'aliyun' ? 'https://' + dashHost(space) + '/api/v1/models' : endpoints[p]
    if (action === 'test') {
      const key = input || env[field]
      if (!key) throw Error('请先输入密钥')
      const res = await fetch(api, {
        method: 'GET',
        redirect: 'error',
        headers: p === 'gemini' ? { 'x-goog-api-key': key } : { Authorization: 'Bearer ' + key },
        signal: AbortSignal.timeout(10000),
      })
      if (!res.ok)
        throw Error(
          res.status === 401 || res.status === 403
            ? '密钥无效或权限不足，请检查服务商和密钥'
            : '连接测试未通过，请检查网络或账户状态',
        )
      const data = await res.json()
      if (p === 'aliyun') {
        if (!Array.isArray(data.output?.models)) throw Error('模型列表不可用，请核对工作空间和密钥')
        return []
      }
      if (!Array.isArray(p === 'gemini' ? data.models : data.data)) throw Error('模型列表不可用，请重试')
      const models = (p === 'gemini' ? data.models : data.data).map((m) =>
        p === 'gemini' ? m.name?.replace(/^models\//, '') : m.id,
      )
      const desired =
        p === 'openai'
          ? [
              ['实时转写', 'gpt-live-transcribe'],
              ['文字整理', env.OPENAI_TEXT_MODEL || 'gpt-4o-mini'],
              ['生图', env.OPENAI_IMAGE_MODEL || 'gpt-image-2.5-flare'],
            ]
          : p === 'gemini'
            ? [
                ['分段转写', env.GEMINI_AUDIO_MODEL || 'gemini-3.5-flash-lite'],
                ['文字整理', env.GEMINI_TEXT_MODEL || 'gemini-3.5-flash-lite'],
                ['生图', env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image'],
              ]
            : [
                ['Flash', 'deepseek-flash'],
                ['V4 Pro', 'deepseek-v4-pro'],
              ]
      // Return only the configured capabilities, never the full account or provider response.
      return desired.map(([label, id]) => ({ label, listed: models.includes(id) }))
    }
    if (action !== 'save' || !input || typeof persist !== 'boolean') throw Error('请输入有效密钥')
    if (persist) {
      if (!entries || issues.has(p)) throw Error('系统钥匙串不可用，可改用临时密钥')
      try {
        await entries[p].setPassword(
          p === 'aliyun' ? JSON.stringify({ key: input, workspace: space }) : input,
        )
      } catch {
        throw Error('钥匙串写入失败，可改用临时密钥')
      }
    }
    if (p === 'aliyun') env.DASHSCOPE_WORKSPACE = space
    deferred.delete(p)
    env[field] = input
    source[p] = persist ? 'keychain' : 'memory'
  }
  return { env, load, change, status, unlock }
}

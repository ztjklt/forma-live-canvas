import test from 'node:test'
import assert from 'node:assert/strict'
import { workerEnv } from '../server/local.js'

test('local worker pins UTF-8 even when Windows parent env uses a legacy code page', () => {
  const before = {
    PYTHONIOENCODING: process.env.PYTHONIOENCODING,
    PYTHONUTF8: process.env.PYTHONUTF8,
    DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
  }
  try {
    process.env.PYTHONIOENCODING = 'gbk'
    process.env.PYTHONUTF8 = '0'
    process.env.DEEPSEEK_API_KEY = 'secret-should-not-reach-asr'
    const env = workerEnv()
    assert.equal(env.PYTHONIOENCODING, 'utf-8')
    assert.equal(env.PYTHONUTF8, '1')
    assert.equal(env.HF_HUB_OFFLINE, '1')
    assert.equal(env.DEEPSEEK_API_KEY, '')
    assert.equal(env.OPENAI_API_KEY, '')
    assert.equal(env.GEMINI_API_KEY, '')
    assert.equal(env.DASHSCOPE_API_KEY, '')
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

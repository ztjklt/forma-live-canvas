import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkUpdate, chooseIdentity, runningPid } from '../scripts/mac-app.mjs'

const first = { hash: 'A'.repeat(40), subject: 'one developer', expires: 10 }
const renewed = { hash: 'B'.repeat(40), subject: first.subject, expires: 20 }
const other = { hash: 'C'.repeat(40), subject: 'another developer', expires: 30 }

test(
  'A background installer detects an active Chinese app path even in the C locale',
  {
    skip: process.platform !== 'darwin',
  },
  async (t) => {
    const folder = mkdtempSync(join(realpathSync(tmpdir()), 'install test-'))
    const target = join(folder, '织语.app')
    const binary = join(target, 'Contents/MacOS/Zhiyu')
    const locale = process.env.LC_ALL
    t.after(() => {
      if (locale === undefined) delete process.env.LC_ALL
      else process.env.LC_ALL = locale
      rmSync(folder, { recursive: true, force: true })
    })
    process.env.LC_ALL = 'C'
    mkdirSync(join(target, 'Contents/MacOS'), { recursive: true })
    // Hold a harmless process open on stdin without launching the actual app.
    copyFileSync('/bin/cat', binary)
    const child = spawn(binary)
    const closed = once(child, 'close')
    try {
      await once(child, 'spawn')
      assert.equal(runningPid(target), child.pid)
      assert.equal(runningPid(join(folder, 'another.app')), undefined)
    } finally {
      child.stdin.end()
      await closed
    }
    assert.equal(runningPid(target), undefined)
  },
)

test('Mac builds choose the longest-lived certificate for one developer regardless of lookup order', () => {
  assert.equal(chooseIdentity([first, renewed]), renewed.hash)
  assert.equal(chooseIdentity([renewed, first]), renewed.hash)
  assert.equal(chooseIdentity([]), undefined)
})

test('Mac builds never silently switch developers or ignore an unavailable pinned identity', () => {
  assert.throws(() => chooseIdentity([first, other]), /多个开发者/)
  assert.equal(chooseIdentity([first, other], first.hash.toLowerCase()), first.hash)
  assert.throws(() => chooseIdentity([renewed], first.hash), /ZHIYU_SIGN_IDENTITY/)
  assert.throws(() => chooseIdentity([], '-'), /ZHIYU_SIGN_IDENTITY/)
})

test(
  'macOS checks the previous designated requirement even when both signatures are valid',
  {
    skip: process.platform !== 'darwin',
  },
  () => {
    checkUpdate('/usr/bin/true', '/usr/bin/true')
    assert.throws(() => checkUpdate('/usr/bin/true', '/usr/bin/false'), /保留旧版/)
  },
)

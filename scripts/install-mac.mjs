import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
const apps = join(homedir(), 'Applications')
const target = join(apps, '织语.app')
const speech = join(homedir(), 'Library/Application Support/织语/Speech')
mkdirSync(apps, { recursive: true })
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim()
const source = 'release/织语.app'
run('/usr/bin/codesign', '--verify', '--strict', '--deep', source)
if (existsSync(target)) {
  const id = run(
    '/usr/bin/plutil',
    '-extract',
    'CFBundleIdentifier',
    'raw',
    join(target, 'Contents/Info.plist'),
  )
  if (id !== 'studio.zhiyu.canvas') throw Error('应用目录中已存在其他同名 App，已保留原文件。')
  if (!process.argv.includes('--update'))
    throw Error('已安装。退出当前版本后可用 npm run install:mac -- --update 升级。')
  if (run('/bin/ps', '-A', '-o', 'comm=').includes(join(target, 'Contents/MacOS/Zhiyu')))
    throw Error('请先退出织语再升级')
}
const tmp = mkdtempSync(join(apps, '.zhiyu-'))
const copy = join(tmp, '织语.app')
const previous = join(tmp, 'previous.app')
try {
  run('/usr/bin/ditto', source, copy)
  run('/usr/bin/codesign', '--verify', '--strict', '--deep', copy)
  // An optional local speech environment stays outside the code-signed app.
  // Reuse the Mac's existing Python runtime and model cache, with no network requests.
  mkdirSync(speech, { recursive: true, mode: 0o700 })
  for (const name of ['.venv', '.models/speaker.onnx']) {
    const dest = join(speech, name)
    if (!existsSync(name) || existsSync(dest)) continue
    if (name.includes('/')) mkdirSync(join(speech, '.models'), { recursive: true })
    run('/usr/bin/ditto', name, dest)
  }
  if (existsSync(target)) renameSync(target, previous)
  try {
    renameSync(copy, target)
  } catch (error) {
    if (existsSync(previous)) renameSync(previous, target)
    throw error
  }
  console.log('已安装', target)
} finally {
  if (!existsSync(previous) || existsSync(target)) rmSync(tmp, { recursive: true, force: true })
}

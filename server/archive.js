import { join, dirname } from 'node:path'
import { readFile, lstat } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { usageFile } from './usage.js'

// Public episode excerpts are private, local test fixtures. No user filenames,
// paths or remote fetches are accepted. Served only behind the local POST guard.
export const fixtureDir = join(dirname(usageFile), 'listening-v1')
export async function readFixture({ id, part }, res, reply, base = fixtureDir) {
  if (
    typeof id !== 'string' ||
    !['i1', 'i2', 's1', 's2', 'b2', 'b3', 'b4'].includes(id) ||
    !['audio', 'rows'].includes(part)
  )
    return reply(400, { error: '未知节目' })
  const audio = part === 'audio'
  const path = join(base, id + (audio ? '.mp3' : '.json'))
  try {
    const stat = await lstat(path)
    if (!stat.isFile() || stat.size > (audio ? 100e6 : 4e6)) throw Error()
    if (!audio) return reply(200, JSON.parse(await readFile(path, 'utf8')))
    res.setHeader('Content-Type', 'audio/mpeg')
    res.setHeader('Content-Length', String(stat.size))
    const stream = createReadStream(path)
    res.once('close', () => stream.destroy())
    stream.on('error', () => res.destroy())
    stream.pipe(res)
  } catch {
    return reply(404, { error: '本机没有这段原声或转写，仍可以打开保存的导图。' })
  }
}

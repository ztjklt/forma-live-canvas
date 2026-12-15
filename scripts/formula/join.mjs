// Reconnect at the end of the last confirmed segment, keeping the original
// audio unchanged. Discard any orphaned drafts after the last final.
import { readFileSync, writeFileSync, copyFileSync, renameSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
const [prev, next, out] = process.argv.slice(2)
process.umask(0o077)
const meta = (d) => JSON.parse(readFileSync(join(d, 'input.json'), 'utf8'))
const log = (d) =>
  readFileSync(join(d, 'asr.ndjson'), 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse)
const a = meta(prev),
  b = meta(next)
const prefix = log(prev)
prefix.length = prefix.findLastIndex((e) => e.kind === 'final') + 1
const offset = Math.round((b.start - a.start) * 1000)
if (
  !prefix.length ||
  a.sourceHash !== b.sourceHash ||
  Math.abs(offset - prefix.at(-1).end) > 80 ||
  Math.abs(b.duration + b.start - (a.duration + a.start)) > 0.1
)
  throw Error('重连时间与原始音频不一致')
mkdirSync(out)
for (const path of ['voice.m4a', 'decisions.ndjson']) copyFileSync(join(prev, path), join(out, path))
const file = join(out, 'asr.ndjson')
const deadline = Date.now() + b.duration * 1000 + 60000
for (;;) {
  if (Date.now() > deadline) throw Error('未收到续录结束信号，请检查听写记录')
  const suffix = log(next)
    .filter((r) => r.kind !== 'start')
    .map((e) => ({
      ...e,
      at: offset + e.at,
      ...(e.id ? { id: 'new-' + e.id } : {}),
      ...(e.kind === 'final' ? { begin: e.begin + offset, end: e.end + offset } : {}),
    }))
  writeFileSync(
    file + '.tmp',
    [...prefix, { kind: 'reconnect', at: offset }, ...suffix]
      .sort((x, y) => x.at - y.at)
      .map((e) => JSON.stringify(e))
      .join('\n') + '\n',
  )
  renameSync(file + '.tmp', file)
  if (suffix.at(-1)?.kind === 'done') break
  await wait(250)
}
const finished = meta(next)
writeFileSync(
  join(out, 'input.json'),
  JSON.stringify({
    ...a,
    segments: [a, finished],
    submitted: a.submitted + (finished.submitted ?? finished.duration),
  }),
)

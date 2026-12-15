import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { tour } from './narration.mjs'
const out = process.argv[2]
mkdirSync(out, { recursive: true })
const steps = []
for (const [i, [mode, id, title, line]] of tour.entries()) {
  const base = join(out, createHash('sha256').update(line).digest('hex').slice(0, 14))
  if (!existsSync(base + '.m4a')) {
    execFileSync('say', ['-v', 'Tingting', '-r', '203', '-o', base + '.aiff', line])
    execFileSync('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-y',
      '-i',
      base + '.aiff',
      '-af',
      'adelay=500,apad=pad_dur=0.6',
      '-ar',
      '44100',
      '-c:a',
      'aac',
      '-b:a',
      '112k',
      base + '.m4a',
    ])
  }
  const duration = Number(
    execFileSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', base + '.m4a'],
      { encoding: 'utf8' },
    ),
  )
  steps.push({ mode, id, title, line, duration, file: base + '.m4a' })
  console.log(i, duration, title)
}
writeFileSync(join(out, 'voice.json'), JSON.stringify(steps, null, 2))

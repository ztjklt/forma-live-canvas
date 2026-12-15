import { readFileSync as read, writeFileSync as write, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
export function encodeRecording({ folder, voice, dest, until, rateArg = 30, cleanDest, title, crf = 16 }) {
  const duration = Number(until),
    rate = Number(rateArg || 30)
  if (!Number.isFinite(duration) || !Number.isFinite(rate) || duration <= 0) throw Error('Invalid clock')
  const frames = read(join(folder, 'clock.tsv'), 'utf8')
    .trim()
    .split('\n')
    .map((l) => {
      const [t, n] = l.split('\t')
      return { at: Math.round(Number(t) * 1000), name: n }
    })
    .filter((o) => o.at < duration * 1000)
  if (frames[0]?.at !== 0 || frames.at(-1).at < duration * 1000 - 320) throw Error('Missing start or end')
  const list = join(folder, 'timed.ffconcat')
  let concat = 'ffconcat version 1.0\n',
    maxGap = 0
  function line(n) {
    if (!/^\d+\.jpg$/.test(n)) throw Error('Bad frame name')
    return "file '" + n + "'\noption framerate 1000\n"
  }
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i]
    const gap = (frames[i + 1]?.at ?? Math.round(duration * 1000)) - frame.at
    if (gap <= 0) throw Error('Non-increasing time at ' + frame.name)
    if (gap > maxGap) maxGap = gap
    concat += line(frame.name) + 'duration ' + (gap / 1000).toFixed(3) + '\n'
  }
  concat += line(frames.at(-1).name)
  write(list, concat)
  console.log('Captured samples', frames.length, 'max hold', maxGap, 'ms, duration', duration)
  const meta = join(folder, 'markers.meta')
  const chapters = existsSync(meta)
  const args = [
    '-y',
    '-v',
    'error',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    list,
    '-i',
    voice,
    ...(chapters ? ['-f', 'ffmetadata', '-i', meta] : []),
  ]
  function output(to, clean) {
    const filter = [
      'fps=' + rate + ':round=up',
      clean ? 'crop=1920:1080:0:0' : 'null',
      'scale=out_color_matrix=bt709:in_range=full:out_range=tv',
      'format=yuv420p',
    ].join(',')
    args.push(
      '-map',
      '0:v',
      '-map',
      '1:a',
      ...(chapters ? ['-map_chapters', '2'] : []),
      '-vf',
      filter,
      '-c:v',
      'libx264',
      '-threads',
      clean ? '5' : '7',
      '-preset',
      'veryfast',
      '-crf',
      String(crf),
      '-g',
      String(rate * 3),
      '-pix_fmt',
      'yuv420p',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-c:a',
      'copy',
      '-t',
      String(duration),
      '-movflags',
      '+faststart',
      '-metadata',
      'title=' + (clean ? '现场投影 · 单画布' : title || '实时整理 · 听写与画布同步实录'),
      to,
    )
  }
  output(dest, false)
  if (cleanDest) output(cleanDest, true)
  execFileSync('ffmpeg', [...args, '-progress', join(folder, 'encode-status')], {
    stdio: ['ignore', 'inherit', 'inherit'],
  })
}

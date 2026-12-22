// Rebuild the fictional interview using built-in Chinese voices (macOS `say` / Windows SAPI).
import { execFileSync as run } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const win = process.platform === 'win32'
// macOS voices; on Windows SAPI uses a single zh-CN voice selected below.
const voice = (who) => (who ? 'Tingting' : 'Reed (中文（中国大陆）)')
const speak = (path, text, who) => {
  if (win) {
    // System.Speech via PowerShell; writes WAV. Chinese voice name varies by install,
    // so pick the first installed voice matching zh-CN with a graceful fallback.
    const ps = [
      'Add-Type -AssemblyName System.Speech',
      '$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer',
      '$voice = $synth.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -like "zh-*" } | Select-Object -First 1',
      'if ($voice) { $synth.SelectVoice($voice.VoiceInfo.Name) }',
      `$synth.SetOutputToWaveFile('${path.replace(/'/g, "''")}')`,
      `$synth.Speak([System.Text.Encoding]::UTF8.GetString([byte[]]@(${Array.from(Buffer.from(text, 'utf8')).join(',')})))`,
      '$synth.Dispose()',
    ].join('; ')
    run('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps])
  } else {
    run('say', ['-v', voice(who), '-r', who ? '208' : '197', '-o', path, text])
  }
}

const lines = [
  ['root', 0, '当人工智能也能画画、写作，人类的创造力还独特吗？今天我们从一幅画聊起。'],
  ['idea', 1, '我画一幅画，最难的常常是开头。现在我会请它先帮我打开思路。'],
  ['lake', 1, '比如这张图。我只给了它一句话，夕阳落在蓝色的群山之间，湖面上只有一叶小舟。'],
  ['style', 1, '同样的构图，可以试试木刻、水彩，甚至拼贴。有些组合，我自己根本没想过。'],
  ['time', 0, '听起来像是多了一位助手。它真的让你画得更快了吗？'],
  ['chart', 1, '拿这幅画来说，以前光是出第一轮草图就要两小时。这次，三十分钟就够了。'],
  ['detail', 1, '省下来的时间，我都花在了细节上。只为了找准那条小船的位置，我就试了十几次。'],
  ['limits', 0, '那你会给自己划一条线吗？你会拒绝让它做什么？'],
  ['rights', 1, '我只拿自己的素材做参考。如果要用别人的作品，我会先问清楚有没有授权。'],
  ['bias', 1, '还有个危险是，大家都从相似的答案出发，最后连审美都变得越来越像。'],
  ['human', 0, '当每个人都能轻易得到几十种方案，创作者最重要的能力是什么？'],
  ['taste', 1, '我觉得是判断力。画面再漂亮，如果它表达的不是我想说的，我还是会把它删掉。'],
  ['quote', 1, '人工智能给出可能性，人决定什么值得留下。'],
  ['root', 0, '回到最初的问题。也许，选择一幅画为什么值得留下，本身就是创作。'],
]
const cache = mkdtempSync(join(tmpdir(), 'forma-demo-'))
const chunks = []
const transcript = []
let start = 0
try {
  for (const [i, [node, who, text]] of lines.entries()) {
    const path = join(cache, win ? i + '.wav' : i + '.aiff')
    speak(path, text, who)
    const buf = run('ffmpeg', [
      '-loglevel',
      'error',
      '-i',
      path,
      '-ac',
      '1',
      '-ar',
      '24000',
      '-f',
      's16le',
      '-af',
      'silenceremove=start_periods=1:start_threshold=-53dB:start_silence=0.1,volume=0.93',
      'pipe:1',
    ])
    const pause = Buffer.alloc(24000 * (i === lines.length - 1 ? 2 : 1))
    chunks.push(buf, pause)
    transcript.push({ node, who, text, at: +start.toFixed(3) })
    start += (buf.length + pause.length) / 48000
  }
  const pcm = Buffer.concat(chunks)
  run(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-f',
      's16le',
      '-ar',
      '24000',
      '-ac',
      '1',
      '-i',
      'pipe:0',
      '-af',
      'loudnorm=I=-18:TP=-2:LRA=7',
      '-ar',
      '24000',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '64k',
      'public/art/interview.mp3',
    ],
    { input: pcm },
  )
  const bars = Array.from({ length: 106 }, (_, i) => {
    const from = Math.floor((pcm.length * i) / 212),
      to = Math.floor((pcm.length * (i + 1)) / 212)
    let v = 0
    for (let j = from; j < to; j++) v += Math.abs(pcm.readInt16LE(j * 2))
    return Math.round(v / (to - from))
  })
  writeFileSync(
    'src/interview.json',
    JSON.stringify({ duration: +start.toFixed(3), transcript, bars }, null, 2),
  )
  console.log(
    start,
    transcript.map((t) => t.at),
  )
} finally {
  rmSync(cache, { force: true, recursive: true })
}

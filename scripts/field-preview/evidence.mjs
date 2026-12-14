// Build-time data only. The SRT already uses the edited film's clock.
import { readFileSync } from 'node:fs'

const source = new URL('../../previews/无聊与灵感长演讲/无聊与灵感.srt', import.meta.url)
const seconds = (stamp) => {
  const [h, m, s, ms] = stamp.split(/[:,]/).map(Number)
  return (h * 3600000 + m * 60000 + s * 1000 + ms) / 1000
}

export const transcript = readFileSync(source, 'utf8')
  .trim()
  .split(/\r?\n\r?\n/)
  .map((block, i) => {
    const [number, times, ...lines] = block.split(/\r?\n/)
    const [at, end] = times.split(' --> ').map(seconds)
    const text = lines.join('').trim()
    if (Number(number) !== i + 1 || !(at >= 0 && end > at) || !text)
      throw Error('演讲字幕格式错误，第 ' + (i + 1) + ' 条')
    return { at, end, text }
  })

// Cue numbers are inclusive and one-based. Each short quotation must still
// occur verbatim within the selected playback window after any subtitle edits.
function clip(id, first, last, text, excerpt) {
  const cues = transcript.slice(first - 1, last)
  if (
    cues.length !== last - first + 1 ||
    !cues
      .map((cue) => cue.text)
      .join('')
      .includes(excerpt)
  )
    throw Error('请重新核对演讲原话和时间范围，节点 ' + id)
  return { id, at: cues[0].at, end: cues.at(-1).end, text, excerpt }
}

export const events = [
  clip(
    'stroller',
    34,
    39,
    '推婴儿车时想出好主意',
    '我上一次想出好主意是什么时候的事？对，我正在推那婴儿车的时候。',
  ),
  // The sofa example follows immediately. Keep the coffee clip a little shorter
  // so tapping it doesn't play the next node's evidence too.
  clip('coffee', 40, 41, '等拿铁时查看新闻头条', '我一边等拿铁，一边查看新闻头条'),
  clip('calendar', 42, 45, '坐在沙发上更新日历', '坐在沙发上，我就更新自己的日历。'),
  clip('drift', 58, 61, '白日梦让想法产生新的联系', '产生着不同的思想联系，这其实是很棒的事情。'),
  clip('goal', 64, 67, '回顾生活，设定目标', '回顾自己的生活、记录重要时刻、创建个人叙述、设定目标'),
  clip('focus', 82, 86, '工作时每45秒切换一次注意力', '现在我们每 45 秒就要转换一次'),
  clip('pocket', 132, 135, '第一天把手机放进口袋', '第一天，把它放进你的口袋里。把手机从手中拿开'),
  clip('remove', 186, 189, '第三天，把让你着迷的应用删掉一天', '把它从手机上删掉，哪怕只是一天。'),
  clip(
    'minutes',
    215,
    218,
    '日均用时从120分钟降至114分钟',
    '我们平均每天使用手机的时间，从 120 分钟减少到 114 分钟。',
  ),
  clip('control', 225, 227, '手机从督工变回自己掌控的工具', '他们自己的手机从督工变回了个人控制的工具。'),
  clip('survey', 241, 243, '70%的人有更多时间思考', '70% 的人有更多的时间思考。'),
  clip('window', 261, 265, '放松一下，看看窗外', '放松一下，看看窗外。'),
]

import { useEffect, useRef, useState } from 'react'

// File objects and object URLs live only in the presenter's tab. Identity is
// tied to the exact retained record. An edit, split, restored archive or
// later microphone segment must not borrow another sentence's sound.
export function useOriginal(say) {
  const clips = useRef(new WeakMap())
  const current = useRef()
  const [playing, setPlaying] = useState(null)
  function stop() {
    const source = current.current
    if (!source) return
    current.current = null
    source.player.pause()
    source.player.removeAttribute('src')
    URL.revokeObjectURL(source.url)
    setPlaying(null)
  }
  useEffect(() => stop, [])
  function retain(record, file, start, end) {
    if (
      !(file instanceof Blob) ||
      !Number.isFinite(start) ||
      start < 0 ||
      !Number.isFinite(end) ||
      end <= start
    )
      return
    clips.current.set(record, { file, start, end })
  }
  function play(id, record) {
    const same = playing === id
    stop()
    if (same) return
    const clip = clips.current.get(record)
    if (!clip) return say('本次会话没有对应的本地原声')
    const url = URL.createObjectURL(clip.file)
    const player = new Audio()
    const source = { id, record, url, player }
    current.current = source
    const done = () => {
      if (current.current === source) stop()
    }
    const fail = () => {
      if (current.current === source) {
        stop()
        say('无法播放这段原声')
      }
    }
    player.ontimeupdate = () => {
      if (player.currentTime >= clip.end) done()
    }
    player.onended = done
    player.onerror = fail
    player.onloadedmetadata = () => {
      if (current.current !== source) return
      if (player.duration < clip.start) return fail()
      player.currentTime = clip.start
      player.play().catch(fail)
    }
    setPlaying(id)
    player.src = url + '#t=' + clip.start + ',' + clip.end
  }
  return { playing, retain, stop, play, has: (r) => clips.current.has(r), record: current.current?.record }
}

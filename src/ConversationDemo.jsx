import React, { useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { conversation, conversationRehearsal } from './topicRehearsal.js'

// This control only exists on the offline rehearsal. It feeds complete
// transcript rows through Studio and never publishes a slide of its own.
export function ConversationDemo({ step, guide, advance, stage }) {
  const [playing, play] = useState(false)
  const next = useRef(advance)
  next.current = advance
  const [gap, speaker, text] = conversation[step]
  const running = playing && guide.active && !!gap
  useEffect(() => {
    if (!guide.active || !gap) play(false)
    if (!running || guide.paused) return
    const timer = setTimeout(() => next.current(conversationRehearsal(step + 1)), gap)
    return () => clearTimeout(timer)
  }, [step, gap, running, guide.active, guide.paused])
  if (stage) return null
  const toggle = () => {
    if (!gap) advance(conversationRehearsal())
    if (!running) guide.startDemo()
    play(!running)
  }
  return (
    <div className="ve-conversation" role="group" aria-label="连续发言试演">
      <button onClick={toggle} className="ve-switch">
        {running ? <Pause size={15} /> : gap ? <Play size={15} /> : <RotateCcw size={15} />}
        {running ? '暂停发言' : !gap ? '重新试演' : step ? '继续试演' : '开始试演'}
      </button>
      <div aria-live="polite">
        <strong>{speaker}</strong>
        {text}
      </div>
      {guide.button}
      <progress aria-label="发言进度" value={step} max={conversation.length - 1} />
    </div>
  )
}

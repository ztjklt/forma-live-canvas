import React, { useState, useEffect } from 'react'
import { ChevronLeft, ChevronRight, Play, Pause } from 'lucide-react'
import { artworks } from './art'
import './emphasis.css'

const rows = [
  ['许言', '末班车几点走，决定了活动能办到多晚。'],
  ['许言', '我查过时刻表，末班车比散场早十分钟。'],
  ['陈晨', '我更在意照明，站台附近需要补两盏灯。'],
  ['林舟', '我不同意改末班车时间，可以让表演早点结束。'],
  ['陈晨', '如果末班车不变，建议安排一趟短驳。'],
].map(([speaker, text], i) => ({ speaker, text, at: '00:' + String((i + 1) * 9).padStart(2, '0') }))
export const sampleExcerpt = (n) => rows.slice(0, n)
export function emphasisExample() {
  return {
    title: '老码头之夜',
    subtitle: '话题权重 · 虚构示例',
    speech: 'local',
    writer: 'local',
    showcase: true,
    saving: false,
    repeatSample: true,
    autoArt: false,
    cover: artworks.find((a) => a.id === 'river').src,
    outline: [
      { label: '活动', points: ['周五傍晚开放', '邀请本地乐队'] },
      { label: '末班车', points: ['末班车早于散场', '提前散场或安排短驳'] },
      { label: '照明', points: ['站台增设两盏灯'] },
      { label: '居民休息', points: ['沿岸保留安静区', '耳机替代外放'] },
    ],
    records: sampleExcerpt(rows.length),
  }
}

export function RepetitionDemo({ step, show }) {
  const [playing, set] = useState(false)
  useEffect(() => {
    if (!playing) return
    if (step >= rows.length) {
      set(false)
      return
    }
    const t = setTimeout(() => show(step + 1), 2350)
    return () => clearTimeout(t)
  }, [playing, step])
  const row = rows[step - 1]
  return (
    <div className="em-demo">
      <button
        onClick={() => {
          if (step === rows.length) show(1)
          set(!playing)
        }}
      >
        {playing ? <Pause /> : <Play />}
        {playing ? '暂停' : step === rows.length ? '从头演示' : '播放示例'}
      </button>
      <button
        aria-label="前一段示例"
        disabled={step === 1}
        onClick={() => {
          set(false)
          show(step - 1)
        }}
      >
        <ChevronLeft />
      </button>
      <span>
        {step} / {rows.length}
      </span>
      <button
        aria-label="后一段示例"
        disabled={step === rows.length}
        onClick={() => {
          set(false)
          show(step + 1)
        }}
      >
        <ChevronRight />
      </button>
      <p>
        <strong>{row.speaker}</strong>
        {row.text}
      </p>
    </div>
  )
}

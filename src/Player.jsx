import React from 'react'
import { Volume2, VolumeX, Pause, Play, RotateCcw } from 'lucide-react'
import audio from './interview.json'
import { durationLabel } from './model'
export const { duration, transcript } = audio
const peak = Math.max(...audio.bars)
export const levels = audio.bars
  .filter((_, i) => i % 3 !== 2)
  .map((v) => Math.round(4 + 22 * Math.pow(v / peak, 0.75)))
export function Player({ playing, ended, time, toggle, seek, muted, mute, rate, speed }) {
  const progress = Math.min(1, time / duration)
  const label = playing ? '暂停回放' : ended ? '重新播放' : '播放访谈'
  return (
    <div
      className="player dock"
      data-playing={playing ? '' : undefined}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button className="round play-button" aria-label={label} data-tip={label + ' · 空格'} onClick={toggle}>
        {playing ? (
          <Pause fill="currentColor" size={16} />
        ) : ended ? (
          <RotateCcw size={18} />
        ) : (
          <Play fill="currentColor" size={16} />
        )}
      </button>
      <div className="timeline">
        <div className="wave" aria-hidden="true">
          {levels.map((v, i) => (
            <span key={i} className={i / levels.length < progress ? 'heard' : ''} style={{ height: v }} />
          ))}
        </div>
        <input
          aria-label="访谈进度"
          type="range"
          min="0"
          max={duration}
          step=".05"
          value={Math.min(duration, time)}
          onChange={(e) => seek(+e.target.value)}
        />
        <i className="needle" style={{ left: progress * 100 + '%' }} />
      </div>
      <div className="clock">
        <b>{durationLabel(time)}</b>
        <span>/</span>
        {durationLabel(duration)}
      </div>
      <span className="v-rule" />
      <button className="tool speed" aria-label="切换播放速度" data-tip="播放速度" onClick={speed}>
        {rate}×
      </button>
      <button
        className="tool volume"
        aria-label={muted ? '打开声音' : '静音'}
        data-tip={muted ? '打开声音' : '静音'}
        onClick={mute}
      >
        {muted ? <VolumeX /> : <Volume2 />}
      </button>
    </div>
  )
}

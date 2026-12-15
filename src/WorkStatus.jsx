import React, { useState } from 'react'
import { isCloud } from './ai.js'
import { group2, groupName, groupSummary } from './modelGroup.js'
import {
  AudioLines,
  ArrowRight,
  ChevronDown,
  Check,
  LoaderCircle,
  WandSparkles,
  LayoutDashboard,
} from 'lucide-react'

const speechNames = {
  'whisper-speakers': 'Whisper',
  whisper: 'Whisper',
  openai: 'OpenAI',
  aliyun: 'Fun-ASR',
  gemini: 'Gemini',
  local: '文字',
}
const writerNames = {
  [group2]: groupName,
  local: '手写提纲',
  excerpt: '原文摘录',
  qwen: '千问 3',
  deepseek: 'DeepSeek',
  openai: 'GPT',
  gemini: 'Gemini',
}
function Job({ Icon, label, active, done, children }) {
  return (
    <div className={'model-job' + (active ? ' running' : '')}>
      <Icon size={16} />
      <div>
        <strong>{label}</strong>
        <p>{children}</p>
      </div>
      {active ? <LoaderCircle className="spin" size={14} /> : done ? <Check size={15} /> : null}
    </div>
  )
}
export function WorkStatus({
  session,
  state,
  thinking,
  saved,
  confirmReview,
  disabled,
  drawing,
  stopDrawing,
}) {
  const [open, show] = useState(false)
  const { speech, writer, records, outline } = session
  const n = records.length,
    k = outline.length
  const used = session.artJobs?.length || 0
  const cloud = [speech, writer].some(isCloud) || !!session.artLimit
  const manual = speech === 'local'
  const photos = [session.coverSource, ...Object.values(session.photos || {})].filter((p) => p?.automatic)
  const generated = photos.filter((p) => p.generatedBy === 'openai').length
  const pct = state.match(/(\d+)%/)?.[1]
  const local = !cloud && (writer === 'qwen' || speech.startsWith('whisper'))
  const summary = thinking ? '提炼观点中' : state ? state : k ? k + ' 个话题' : n ? '已收录' : '等待输入'
  return (
    <>
      <section className={'jobs' + (open ? ' opened' : '')} aria-label="处理流程">
        <button
          className="job-summary"
          aria-label="查看处理流程"
          aria-expanded={open}
          onClick={() => show(!open)}
        >
          <span>{cloud ? '云端参与' : local ? '本机 AI' : '本机处理'}</span>
          {speechNames[speech]}
          <ArrowRight size={12} />
          {writerNames[writer]}
          <ChevronDown size={14} />
        </button>
        <div className="job-counts">
          <span>
            {manual ? '输入' : '原文'} {n} 段
          </span>
          <span>{summary}</span>
          <span>{saved ? '已保存' : session.saving ? '保存中' : '临时画布'}</span>
        </div>
        {!!session.artLimit && (
          <div className="art-status" role="status">
            {drawing && <LoaderCircle size={13} className="spin" />}
            <span>
              {drawing
                ? 'GPT 补图中 · ' + drawing
                : used >= session.artLimit
                  ? 'GPT 补图已达上限'
                  : 'GPT 按需补图'}
            </span>
            <small>
              {used} / {session.artLimit} 次
            </small>
            <button onClick={stopDrawing} title="已发送的请求仍可能计费">
              关闭补图
            </button>
          </div>
        )}
        {pct && <progress value={pct} max="100" aria-label="导入录音进度" />}
        {open && (
          <div className="model-info">
            <p className="cost-note">
              {cloud ? '云端调用可能按使用量计费。' : '本机转写和整理不消耗 API 额度。'}
            </p>
            <Job
              Icon={AudioLines}
              label={manual ? '文字输入' : speechNames[speech] + ' · 语音转文字'}
              active={!!state}
              done={n}
            >
              {manual
                ? '直接使用输入的文字。'
                : speech.startsWith('whisper')
                  ? '在本机听写中文。' +
                    (speech === 'whisper-speakers' ? '按声音粗分发言人，编号可以校对。' : '')
                  : '音频和专名提示发送到所选服务。'}
            </Job>
            <Job
              Icon={WandSparkles}
              label={writerNames[writer] + (writer === 'excerpt' || writer === 'local' ? '' : ' · 提炼观点')}
              active={thinking}
              done={k}
            >
              {writer === 'local'
                ? '按手写标题和要点排版。'
                : writer === 'excerpt'
                  ? '从原话截取片段，不调用生成模型。'
                  : writer === 'qwen'
                    ? '提炼话题和要点，点击话题可查原文。'
                    : writer === group2
                      ? session.threadMode ? groupSummary : 'Luna 提炼新发言，Sol 整理整份文字和导入的录音定稿。'
                      : '云端模型根据发言和已有提纲更新要点。'}
            </Job>
            <Job Icon={LayoutDashboard} label="画布 · 图表与配图" done={k} active={!!drawing}>
              程序排版并计算图表。
              {session.autoArt === false
                ? '自动配图已关闭。'
                : '已匹配 ' + (photos.length - generated) + ' 张本机素材。'}
              {generated > 0 && '已采用 ' + generated + ' 张 GPT 插图。'}
            </Job>
          </div>
        )}
      </section>
      {session.needsReview && (
        <div className="review-notice" role="status">
          <span>原文已校对，请核对提纲中的观点与署名。</span>
          <button disabled={disabled} onClick={confirmReview}>
            已核对
          </button>
        </div>
      )}
    </>
  )
}

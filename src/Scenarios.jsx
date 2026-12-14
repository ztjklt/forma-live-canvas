import { InkStage } from './InkStage.jsx'
import { nativeTheme } from './visualIdentity.js'
import { Artwork } from './Media.jsx'
import React, { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  Scale,
  Mic2,
  Presentation,
  Network,
  Group,
  Shuffle,
  Maximize2,
  Minimize2,
  Check,
  Vote,
  Headphones,
  Moon,
  BusFront,
  BookOpen,
  Footprints,
  LampDesk,
  Users,
  Quote,
  CircleHelp,
} from 'lucide-react'
import { artworks } from './art'
import './scenarios.css'

const river = artworks.find((item) => item.id === 'river').src
const modes = [
  ['ideas', '头脑风暴', Lightbulb, '老码头的夜晚，还能做些什么？'],
  ['debate', '辩论', Scale, '老码头应该每晚开放到十点吗？'],
  ['talk', '访谈', Mic2, '在码头边生活，是一种什么体验？'],
  ['solo', '个人演讲', Presentation, ''],
  ['map', '思维导图', Network, '老码头夜间开放计划'],
]
const labels = ['安静的活动', '舒适的空间', '回家的路']
const ideas = [
  ['办一场\n耳机音乐会', '小荷', Headphones, 4, 11, 49, -6],
  ['旧仓库变\n深夜书房', '阿原', BookOpen, 2, 29, 74, 3],
  ['给长椅加\n一盏阅读灯', '林舟', LampDesk, 3, 29, 24, -3],
  ['留一段\n暗岸看月亮', '陈晨', Moon, 1, 71, 75, -4],
  ['末班车\n等散场的人', '小荷', BusFront, 4, 71, 24, 5],
  ['用脚印标出\n回家路线', '林舟', Footprints, 2, 89, 49, 4],
]
function Brainstorm({ grouped, votes, toggle, revealed }) {
  return (
    <div className={'sc-ideas' + (grouped ? ' sorted' : '')}>
      <div className="sc-orbit" aria-hidden="true">
        <svg viewBox="0 0 1000 360" preserveAspectRatio="none">
          <path
            d="M500 180C390 180 460 85 290 85M500 180C352 180 325 210 110 175M500 180C410 175 460 258 290 267M500 180C590 155 563 74 710 85M500 180C630 202 660 156 890 175M500 180C616 165 550 270 710 270"
            fill="none"
            stroke="#adb9cc"
            strokeWidth="1.5"
            strokeDasharray="5 6"
          />
        </svg>
        <div>
          <Lightbulb />
          <b>夜晚提案</b>
        </div>
      </div>
      {labels.map((name, i) => (
        <div
          key={name}
          className="sc-zone"
          aria-hidden={!grouped}
          style={{ left: 5 + 31 * i + '%', '--row': i * 34 + '%' }}
        >
          {name} <span>02</span>
        </div>
      ))}
      {ideas.map(([text, author, Icon, count, x, y, angle], i) => {
        const voted = votes.includes(i)
        const total = count + Number(voted)
        const winner = revealed && ideas.every((entry, k) => entry[3] + Number(votes.includes(k)) <= total)
        return (
          <button
            key={text}
            className={'sc-note paper-' + Math.floor(i / 2)}
            data-revealed={revealed}
            data-winner={winner}
            aria-pressed={voted}
            aria-label={
              text.replace('\n', '') +
              (revealed
                ? '，' + total + ' 票' + (winner ? '，最高票' : '')
                : voted
                  ? '，撤回一票'
                  : '，投一票')
            }
            disabled={revealed || (!voted && votes.length === 3)}
            onClick={() => toggle(i)}
            style={{
              '--sx': x + '%',
              '--sy': y + '%',
              '--tx': 19 + 31 * Math.floor(i / 2) + '%',
              '--ty': 34 + 42 * (i % 2) + '%',
              '--angle': angle + 'deg',
              '--col': (i < 3 ? 26 : 74) + '%',
              '--row': 16 + 34 * (i % 3) + '%',
              '--gcol': 26 + 48 * (i % 2) + '%',
              '--grow': 18 + 34 * Math.floor(i / 2) + '%',
            }}
          >
            <Icon />
            <strong>{text}</strong>
            <span>
              {author}
              {revealed ? (
                <b>
                  {winner ? '最高 · ' : ''}
                  {total} 票
                </b>
              ) : voted ? (
                <b>
                  <Check size={13} />
                  已投
                </b>
              ) : (
                <b>＋ 投票</b>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}
const issues = [
  {
    name: '居民休息',
    question: '不放外音，就够安静吗？',
    verify: '待核实 · 散场时住宅窗边的音量',
    sides: [
      ['用耳机替代外放', '把音乐留在耳机里，晚上也能在岸边办活动。', '林舟', '01:12', '可行方案'],
      ['人群散场也会有声音', '耳机管得住音乐，管不住几百个人同时下楼。', '陈晨', '01:38', '风险假设'],
    ],
  },
  {
    name: '离场交通',
    question: '十点散场，还能坐车吗？',
    verify: '待核实 · 末班车时刻与加班车安排',
    sides: [
      ['让末班车等散场', '如果加开一班十点半的接驳车，就能接上地铁。', '小荷', '02:06', '条件建议'],
      ['加班车还没落实', '谁来出这笔钱？车队也还没有答应加班。', '阿原', '02:29', '追问前提'],
    ],
  },
  {
    name: '开放范围',
    question: '整段河岸都要开放吗？',
    verify: '待核实 · 仓库与住宅之间的距离',
    sides: [
      ['先开仓库这一段', '开放到十点可以只针对书房，住宅这一段照常关门。', '林舟', '03:42', '缩小范围'],
      ['散场绕不开居民区', '从仓库回车站要经过小区门口，得先找一条别的路。', '陈晨', '04:11', '路线质疑'],
    ],
  },
]
function Debate({ index }) {
  const issue = issues[index]
  return (
    <div className="sc-debate sc-appear" key={index}>
      <div className="sc-crux">
        <span>争点 0{index + 1}</span>
        <strong>{issue.question}</strong>
        <div>
          <ArrowLeftRight />
          回应
        </div>
      </div>
      {issue.sides.map(([title, line, name, time, type], i) => (
        <div key={title} className={'sc-side camp-' + i}>
          <b>
            {i ? '反方' : '正方'}
            <i />
            {type}
          </b>
          <strong>{title}</strong>
          <blockquote>“{line}”</blockquote>
          <span>
            <i>{name[0]}</i>
            {name}
            <time>{time}</time>
          </span>
        </div>
      ))}
      <div className="sc-check">
        <CircleHelp />
        {issue.verify}
      </div>
    </div>
  )
}

const people = [
  ['许言', '主持人'],
  ['林舟', '沿岸居民'],
  ['小荷', '活动策划'],
]
const chapters = [
  [
    '初印象',
    '00:18',
    '你第一次觉得码头属于自己，是在什么时候？',
    '那天我没赶船，\n只是坐下来看了一会儿水。',
    '我们在这里办的第一场活动，其实就是一群人坐着看日落。',
    '00:34',
    '00:57',
  ],
  [
    '夜里的声音',
    '02:08',
    '你担心夜里太热闹吗？',
    '我不怕有人来，\n我怕的是所有人一起走。',
    '那我们把演出拆成三小场，让大家慢慢散开。',
    '02:21',
    '02:45',
  ],
  [
    '最后一班车',
    '04:10',
    '大家如果留到十点，怎么回家？',
    '灯亮多久，要看\n最后一班车几点走。',
    '我们在问车队，能不能加开一班接驳车。',
    '04:25',
    '04:49',
  ],
]
function Speaker({ person, time }) {
  const [name, role] = people[person]
  return (
    <span className={'sc-person voice-' + person}>
      <i>{name[0]}</i>
      <strong>{name}</strong>
      {role}
      <time>{time}</time>
    </span>
  )
}
function Interview({ index, trio }) {
  const [, start, question, answer, reply, at, end] = chapters[index]
  return (
    <div className={'sc-talk sc-appear' + (trio ? ' sc-trio' : '')} key={index}>
      <div className="sc-prompt">
        <Speaker person={0} time={start} />
        <p>{question}</p>
        {trio && (
          <div className="sc-reply">
            <Speaker person={2} time={end} />
            <p>{reply}</p>
          </div>
        )}
      </div>
      <div className="sc-quote">
        <Quote fill="currentColor" />
        <blockquote>{answer}</blockquote>
        <Speaker person={1} time={at} />
      </div>
      <div className="sc-track" aria-label="这一段的发言顺序">
        {(trio ? [0, 1, 2] : [0, 1]).map((p) => (
          <div key={p} className={'voice-' + p}>
            <span>{people[p][0]}</span>
            <svg viewBox="0 0 240 28" preserveAspectRatio="none" aria-hidden="true">
              {Array.from({ length: 60 }, (_, i) => {
                const h = 2 + 10 * Math.abs(Math.sin((i + index * 12) * 0.45 + p) * Math.cos(i * 1.43))
                return (
                  <path
                    key={i}
                    d={'M' + (i * 4 + 2) + ' ' + (14 - h) + 'v' + h * 2}
                    stroke="currentColor"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                  />
                )
              })}
            </svg>
          </div>
        ))}
      </div>
    </div>
  )
}

const slides = [
  ['缘起', '把夜晚，\n还给河岸。', '老码头夜间开放提案'],
  ['观察', '人们想留下来，\n也想安心回家。', '模拟调查 · 30 人，可多选'],
  ['行动', '先试两个周五。', '老仓库书房试开到 22:00'],
]
const survey = [
  ['想多坐一会儿', 24],
  ['担心赶不上车', 18],
  ['怕影响邻居', 12],
]
function Speech({ index, theme }) {
  const [part, title, sub] = slides[index]
  return (
    <div className={'sc-solo sc-appear frame-' + index} key={index}>
      <section>
        <span>
          0{index + 1}　/　{part}
        </span>
        <h1>{title}</h1>
        <p>{sub}</p>
      </section>
      {index === 0 ? (
        <Artwork src={river} visuals={{ theme }} alt="河畔的城市与大桥" />
      ) : index === 1 ? (
        <div className="sc-bars">
          {survey.map(([name, n]) => (
            <div key={name}>
              <span>
                {name}
                <b>{n} 人</b>
              </span>
              <div>
                <i style={{ width: (n / 30) * 100 + '%' }} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="sc-steps">
          {[
            ['18:00', '打开书房'],
            ['21:30', '分批离场'],
            ['22:00', '沿岸巡查'],
          ].map(([time, name]) => (
            <div key={time}>
              <time>{time}</time>
              <span />
              {name}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
const branches = [
  ['活动', '耳机音乐会', '仓库书房'],
  ['邻里', '散场音量', '居民反馈'],
  ['交通', '步行路线', '末班接驳'],
]
function MindMap({ branch, focus, theme }) {
  return (
    <div className="sc-map">
      <div className="sc-root">
        <Artwork src={river} visuals={{ theme }} alt="" />
        老码头之夜
      </div>
      {branches.map(([item, a, b], i) => (
        <div className={'sc-branch branch-' + i} key={item} data-dim={branch !== -1 && branch !== i}>
          <svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
            <path
              className="sc-echo"
              pathLength="1"
              d={
                'M240 150C374 146 305 ' +
                (55 + i * 100) +
                ' 449 ' +
                (50 + i * 100) +
                'M550 ' +
                (50 + i * 100) +
                'c106 2 38 -26 154 -21M550 ' +
                (50 + i * 100) +
                'c95 -1 48 26 154 21'
              }
            />
            <path d={'M240 150C380 150 300 ' + (50 + i * 100) + ' 449 ' + (50 + i * 100)} />
            <path
              d={
                'M550 ' +
                (50 + i * 100) +
                'c100 0 45 -21 154 -21M550 ' +
                (50 + i * 100) +
                'c100 0 45 21 154 21'
              }
            />
          </svg>
          <button onClick={() => focus(i)} aria-pressed={branch === i}>
            {item}
          </button>
          <div>{a}</div>
          <div>{b}</div>
        </div>
      ))}
    </div>
  )
}
function Pages({ items, index, select }) {
  return (
    <div className="sc-pages">
      <button aria-label="上一段" disabled={index === 0} onClick={() => select(index - 1)}>
        <ChevronLeft size={18} />
      </button>
      {items.map((name, i) => (
        <button key={name} aria-pressed={index === i} onClick={() => select(i)}>
          {name}
        </button>
      ))}
      <button aria-label="下一段" disabled={index === items.length - 1} onClick={() => select(index + 1)}>
        <ChevronRight size={18} />
      </button>
    </div>
  )
}
export function Scenarios({ close, modal, theme, motion }) {
  const [mode, change] = useState(0)
  const [wide, expand] = useState(false)
  const [sorted, sort] = useState(false)
  const [revealed, reveal] = useState(false)
  const [votes, vote] = useState([])
  const [trio, setTrio] = useState(false)
  const [indexes, setIndexes] = useState([0, 0, 0, 0, -1])
  const [id, , , title] = modes[mode]
  const index = indexes[mode]
  function select(i) {
    setIndexes((prev) => prev.map((value, k) => (k === mode ? i : value)))
  }
  function toggle(i) {
    vote((prev) => (prev.includes(i) ? prev.filter((n) => n !== i) : prev.length < 3 ? [...prev, i] : prev))
  }
  function focus(i) {
    select(i === index ? -1 : i)
  }
  const pages =
    id === 'talk'
      ? chapters.map((c) => c[0])
      : id === 'solo'
        ? slides.map((s) => s[0])
        : id === 'debate'
          ? issues.map((t) => t.name)
          : null
  useEffect(() => {
    if (modal) return
    function keys(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape') wide ? expand(false) : close()
      if (pages && e.key === 'ArrowRight' && index < pages.length - 1) select(index + 1)
      if (pages && e.key === 'ArrowLeft' && index > 0) select(index - 1)
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  return (
    <section className={'sc-lab sc-' + id + '-mode' + (wide ? ' sc-wide' : '')} aria-label="场景预览">
      <header className="sc-head">
        <button onClick={close}>
          <ArrowLeft size={16} />
          返回首页
        </button>
        <nav aria-label="编排场景">
          {modes.map(([key, name, Icon], i) => (
            <button key={key} aria-pressed={mode === i} onClick={() => change(i)}>
              <Icon size={17} />
              {name}
            </button>
          ))}
        </nav>
        <div>
          <span>虚构样例</span>
          <button title="仅看画布" aria-label="仅看画布" onClick={() => expand(true)}>
            <Maximize2 size={17} />
          </button>
        </div>
      </header>
      {wide && (
        <button className="sc-exit" aria-label="退出画布预览" onClick={() => expand(false)}>
          <Minimize2 size={16} />
        </button>
      )}
      <div className="sc-room">
        {nativeTheme(theme) === 'ink' && (
          <InkStage
            setting={id === 'talk' ? 'detail' : 'work'}
            motion={motion}
            paused={!!modal}
            cue={[id, index, sorted, trio, revealed].join('/')}
          />
        )}
        <div className="sc-stage" key={id}>
          {title && <h1>{title}</h1>}
          {id === 'ideas' && (
            <Brainstorm revealed={revealed} grouped={sorted} votes={votes} toggle={toggle} />
          )}
          {id === 'debate' && <Debate index={index} />}
          {id === 'talk' && <Interview index={index} trio={trio} />}
          {id === 'solo' && <Speech theme={theme} index={index} />}
          {id === 'map' && <MindMap theme={theme} branch={index} focus={focus} />}
        </div>
      </div>
      <footer className="sc-foot">
        {id === 'ideas' && (
          <>
            <button className="sc-action" onClick={() => sort(!sorted)}>
              {sorted ? <Shuffle size={16} /> : <Group size={16} />}
              {sorted ? '散开便签' : '按主题归类'}
            </button>
            <span aria-live="polite">
              <Vote size={17} />
              {revealed ? '模拟票数已揭晓' : '点便签投票 · 还剩 ' + (3 - votes.length) + ' 票'}
            </span>
            <button
              className="sc-reveal"
              onClick={() => {
                if (revealed) vote([])
                reveal(!revealed)
              }}
            >
              {revealed ? '重新投票' : '揭晓票数'}
            </button>
          </>
        )}
        {pages && <Pages items={pages} index={index} select={select} />}
        {id === 'talk' && (
          <button className="sc-action" onClick={() => setTrio(!trio)}>
            <Users size={16} />
            {trio ? '切换双人' : '加入第三人'}
          </button>
        )}
        {id === 'map' && (
          <>
            <button className="sc-action" onClick={() => select(-1)}>
              <Network size={17} />
              全部分支
            </button>
            <span>点击主题聚焦，再次点击还原</span>
          </>
        )}
      </footer>
    </section>
  )
}

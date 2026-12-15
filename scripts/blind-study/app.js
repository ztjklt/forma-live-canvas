'use strict'
const B = globalThis.BlindStudy
const root = document.getElementById('view'),
  notice = document.getElementById('notice')
const seconds = (ms) => Math.floor(ms / 60000) + ':' + String(Math.floor((ms / 1000) % 60)).padStart(2, '0')
const assert = (value, message) => {
  if (!value) throw Error(message)
}
function el(tag, cls, ...children) {
  const n = document.createElement(tag)
  if (cls) n.className = cls
  n.append(...children.filter((c) => c !== null && c !== undefined))
  return n
}
const txt = (s, cls) => el('p', cls, s)
const row = (...children) => el('div', 'row', ...children)
const card = (...children) => el('article', 'card', ...children)
const stack = (...children) => el('div', 'stack', ...children)
const title = (s) => el('h2', '', s)
const input = (hint = '') => Object.assign(el('input'), { placeholder: hint })
function select(choices, hint) {
  const n = el('select')
  if (hint) n.add(new Option(hint, ''))
  for (const [key, label] of Object.entries(choices)) n.add(new Option(label, key))
  return n
}
const choices = (list) => Object.fromEntries(list.map((k) => [k, k]))
const concepts = (s) => Object.fromEntries(s.concepts.map((c) => [c.id, c.label + ' · ' + c.id]))
function notify(e) {
  notice.textContent = e.message || String(e)
  notice.hidden = false
  clearTimeout(notify.timer)
  notify.timer = setTimeout(() => (notice.hidden = true), 8000)
}
function button(label, action, primary = false) {
  const b = el('button', primary ? 'primary' : '', label)
  b.onclick = async () => {
    notice.hidden = true
    b.disabled = true
    try {
      await action()
    } catch (e) {
      notify(e)
    } finally {
      b.disabled = false
    }
  }
  return b
}
function picker(label, accept, multiple, action, primary = false) {
  const inp = Object.assign(el('input'), { type: 'file', accept, multiple })
  inp.onchange = async () => {
    try {
      await action([...inp.files])
    } catch (e) {
      notify(e)
    }
    inp.value = ''
  }
  return button(label, () => inp.click(), primary)
}
function download(data, name) {
  const link = el('a')
  link.download = name + '.json'
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}
function link(title, url) {
  return Object.assign(el('a', '', title), { href: url, download: '' })
}
const getJSON = async (file) => JSON.parse(await file.text())
const mediaPicker = (label, act) => picker(label, 'audio/*,video/*', true, act, true)
const jsonPicker = (label, act, multi = false) =>
  picker(label, '.json', multi, async (list) => act(...(await Promise.all(list.map(getJSON)))))
const show = (...nodes) => {
  root.replaceChildren(...nodes)
  scrollTo(0, 0)
}
const nav = (name, caption, back = () => location.reload()) =>
  el(
    'div',
    'study-nav',
    el('div', '', txt(caption, 'kicker'), el('h1', '', name)),
    back ? button('返回', back) : null,
  )
const rubric = (s) =>
  el(
    'details',
    '',
    el('summary', '', '查看参考答案'),
    ...Object.entries(B.questions).map(([id, q]) => txt(q + ' ' + s[id])),
  )
const format = (obj) => el('pre', '', JSON.stringify(obj, null, 2))
const consent = (label) => {
  const box = Object.assign(el('input'), { type: 'checkbox' })
  return { box, label: el('label', '', box, ' ' + label) }
}

const demos = [
  {
    id: 'D1',
    file: 'market.mp3',
    joinMs: 0,
    heading: '夜市散场',
    subject: '怎样让大家方便地回家？',
    first: ['原方案', '末班车延至 22:30'],
    proof: ['照明测试', '步行从 12 分钟缩至 7 分钟'],
    last: ['修正决定', '保留 22:00，先补西门照明'],
    retrieve: '请找回第一次完整显示步行时间测试结果的画面。',
    answers: {
      topic: '夜市散场后的返程安排',
      evidence: '开灯让步行更快，应先改进西门照明。',
      main: '比较末班车和夜间步行问题，优先缩短到站时间。',
      correction: '取消延至 22:30 的想法，保留 22:00。',
    },
  },
  {
    id: 'D2',
    file: 'book.mp3',
    joinMs: 0,
    heading: '社区图书馆',
    subject: '怎样缩短借书队伍？',
    first: ['原方案', '增开两个借书窗口'],
    proof: ['入口试验', '等待从 9 分钟缩至 4 分钟'],
    last: ['修正决定', '暂不加窗口，先设还书箱'],
    retrieve: '请找回第一次完整显示等待时间试验结果的画面。',
    answers: {
      topic: '图书馆借书排队问题',
      evidence: '分开还书和借书队伍能减少等待。',
      main: '还书读者比例高，设置入口还书箱可以分流。',
      correction: '暂时不新增窗口，先试用独立还书箱。',
    },
  },
]
function board(demo, ms) {
  const pending = ['下一步', '核对现场情况']
  const evidence = ms >= 18000 ? demo.proof : demo.first
  const decision = ms >= 22500 ? demo.last : pending
  const part = ([label, text]) => el('section', '', el('strong', '', label), text)
  return el(
    'div',
    'board',
    el('article', '', el('em', '', demo.heading), demo.subject),
    part(evidence),
    part(decision),
  )
}
function home() {
  const launch = () =>
    viewer(
      {
        schema: 1,
        type: 'viewer',
        study: 'DEMO',
        simulation: true,
        trials: demos,
        viewer: '模拟',
        volume: 1,
      },
      new Map(),
    )
  show(
    el(
      'div',
      'hero',
      el(
        'div',
        '',
        txt('本地测试包　 /　01', 'kicker'),
        el('h1', '', '看懂眼前的讨论，\n找回前面的依据。'),
        txt('先静看画布 5 秒，再听 30 秒讲述。用两段合成示例体验观众答题与旧点查找。'),
        row(button('开始合成演练', launch, true), jsonPicker('打开任务文件', openPacket)),
        txt('演练结果单独保存，不计入正式成绩。', 'hint'),
      ),
      board(demos[0], 25000),
    ),
    el(
      'div',
      'grid',
      card(
        title('准备正式试验'),
        txt('四场未参与调参的材料，分别配套同一原声和两版画布录像。'),
        row(jsonPicker('导入真实清单', openPacket), link('空白清单', 'manifest.json')),
      ),
      card(
        title('评审与汇总'),
        txt('打开主持文件，导入两份标注、裁决、观众答卷、盲评和逐句观察结果。'),
        row(jsonPicker('打开主持文件', openPacket), link('观察模板', 'observations.json')),
      ),
      card(
        title('当前准入状态'),
        txt('尚未录入真实材料与观众结果。', 'warn'),
        txt('加载主持文件后逐项检查漏判、答题差异、延时和红线事件。', 'hint'),
        row(
          button('查看缺失项', () => report({ study: 'DEMO', simulation: true }, [])),
          link('操作手册', 'README.md'),
        ),
      ),
    ),
  )
}

// Hash every chunk. File names and local paths stay in the coordinator's
// manifest and never appear in a viewer's task or a score sheet.
async function fingerprint(file) {
  const digest = async (a) => new Uint8Array(await crypto.subtle.digest('SHA-256', a))
  const pieces = []
  for (let pos = 0; pos < file.size; pos += 8388608)
    pieces.push(await digest(await file.slice(pos, pos + 8388608).arrayBuffer()))
  const joined = new Uint8Array(pieces.length * 32)
  pieces.forEach((v, i) => joined.set(v, i * 32))
  return Array.from(await digest(joined), (x) => x.toString(16).padStart(2, '0')).join('')
}
function mediaElement(kind, file) {
  const m = el(kind)
  m.preload = 'auto'
  m.playsInline = true
  m.muted = kind === 'video'
  m.src = typeof file === 'string' ? file : URL.createObjectURL(file)
  return m
}
function loaded(m) {
  if (m.readyState >= 1) return Promise.resolve()
  return new Promise((resolve, reject) => {
    m.onloadedmetadata = resolve
    m.onerror = () => reject(Error('无法解码本机音视频。请使用浏览器支持的 MP4 或 MP3 格式。'))
  })
}
async function mapFiles(files, message) {
  const media = new Map()
  for (const [i, file] of files.entries()) {
    message.textContent = '本机核对媒体内容　' + (i + 1) + ' / ' + files.length
    const key = await fingerprint(file)
    media.set(key, file)
  }
  return media
}
async function prepare(m) {
  B.validateManifest(m)
  const progress = txt('选择 4 份原声与 8 份录像。请保留完整原速时间轴。', 'hint')
  const pick = mediaPicker('核对 12 个媒体文件', async (files) => {
    assert(files.length === 12, '请选择清单对应的 12 个文件。')
    const media = await mapFiles(files, progress)
    assert(media.size === 12, '发现内容完全相同的媒体文件，无法确认版本或来源。')
    for (const s of m.scenes) {
      s.fingerprints = {}
      for (const key of ['audio', 'old', 'next']) {
        const pair = Array.from(media).find(([, file]) => file.name === s[key])
        assert(pair, '找不到清单中的 ' + s[key])
        const video = mediaElement(key === 'audio' ? 'audio' : 'video', pair[1])
        await loaded(video)
        assert(
          Math.abs(video.duration * 1000 - s.durationMs) < 1000 && video.duration * 1000 >= s.joinMs + 30000,
          '时长不匹配或剩余时间不足 ' + s[key],
        )
        if (key !== 'audio') assert(video.videoWidth > 0, '录像缺少画面。')
        URL.revokeObjectURL(video.src)
        s.fingerprints[key] = pair[0]
      }
    }
    const plan = {
      ...m,
      type: 'director',
      study: crypto.randomUUID(),
      schedule: B.allocate(
        m.scenes.map((s) => s.id),
        () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296,
      ),
    }
    director(plan)
    download(plan, '主持密钥-' + plan.study)
  })
  show(
    nav('核对场次', '主持人准备'),
    card(
      ...m.scenes.map((s) =>
        txt(s.category + '　' + seconds(s.durationMs) + '　' + s.turns.length + ' 条定稿'),
      ),
      progress,
      row(pick),
    ),
  )
}
async function openPacket(task) {
  switch (task.type) {
    case 'manifest':
      return prepare(task)
    case 'director':
      return director(task)
    case 'viewer':
    case 'annotate': {
      const status = txt(
        task.type === 'viewer' ? '请主持人在交给观众前装入媒体。文件名不会显示。' : '请装入四场对应的原声。',
      )
      const pick = mediaPicker('选择本地媒体', async (files) => {
        const media = await mapFiles(files, status)
        const keys =
          task.type === 'viewer'
            ? task.trials.flatMap((t) => [t.audioKey, t.videoKey])
            : task.scenes.map((s) => s.audioKey)
        assert(
          keys.every((k) => media.has(k)),
          '文件内容与任务记录不同。请使用冻结时的原始文件。',
        )
        if (task.type === 'viewer') viewer(task, media)
        else annotate(task, media)
      })
      return show(nav('装入素材', task.type === 'viewer' ? '观众试次' : '独立标注'), card(status, row(pick)))
    }
    case 'judge':
      return judge(task)
    case 'grade':
      return grade(task)
    case 'report':
      return show(nav(task.status, '已保存的评估'), format(task))
    case 'answers':
      assert(task.simulation, '观众答卷需要通过主持文件导入。')
      return demoReview(task)
    default:
      throw Error('无法单独打开此文件。请先打开主持文件，再导入结果。')
  }
}

function director(plan, files = []) {
  assert(plan.simulation === false && plan.schedule.length === 12, '主持文件无效。')
  B.validatePlan(plan)
  const find = (kind) => files.find((f) => f.type === kind)
  const a = files.find((f) => f.type === 'labels' && f.code === 'A'),
    b = files.find((f) => f.type === 'labels' && f.code === 'B')
  const answers = files.filter((f) => f.type === 'answers')
  const exportJudgement = () => {
    const { conflicts, common } = B.reconcile(plan, a, b)
    const scenes = B.annotatePacket(plan, 'C').scenes
    download(B.packet(plan, 'judge', { scenes, common, conflicts }), '裁决任务')
  }
  const scoring = () => download(B.blindAnswers(plan, answers), '匿名盲评任务')
  const controls = el(
    'details',
    '',
    el('summary', '', '场次分配 · 仅主持人可见'),
    txt('请以随机顺序分配空闲编号。每位观众只接收本人的任务。评分人只接收匿名盲评任务。', 'hint'),
    ...plan.schedule.map((v) =>
      el(
        'div',
        'line',
        txt(
          v.viewer +
            '　' +
            v.trials.map((t) => t.scene + ' · ' + (t.version === 'old' ? '原版' : '新版')).join('　→　'),
        ),
        button('导出 ' + v.viewer, () => download(B.viewerPacket(plan, v), v.viewer)),
      ),
    ),
  )
  const load = jsonPicker(
    '导入结果文件',
    (...items) => {
      const key = (f) => [f.type, f.code || f.viewer || ''].join('-')
      const merged = new Map(files.map((f) => [key(f), f]))
      for (const f of items) {
        assert(
          ['labels', 'verdict', 'answers', 'scores', 'observations'].includes(f.type),
          '请选择标注结果、裁决、答卷、评分或观察记录。',
        )
        B.belongs(plan, f, f.type)
        assert(
          !merged.has(key(f)),
          '这份结果已导入。若需要替换，请重新打开主持文件并一次选中正确的结果文件。',
        )
        merged.set(key(f), f)
      }
      director(plan, [...merged.values()])
    },
    true,
  )
  const reference = B.packet(plan, 'observations', {
    scenes: plan.scenes.map((s) => ({
      id: s.id,
      events: s.turns.map((t) => ({ turn: t.id, topic: null, wait: null, edges: [] })),
      timing: [],
    })),
  })
  show(
    nav('正式试验', '主持文件　 /　' + plan.study),
    stack(
      card(
        title('保管好主持文件'),
        txt('这个文件包含分配表和答案。导入结果仅在当前窗口有效，请保存各次导出文件。'),
        row(
          button('另存主持文件', () => download(plan, '主持密钥-' + plan.study)),
          button('导出逐句观察骨架', () => download(reference, '观察骨架')),
        ),
      ),
      el(
        'div',
        'grid',
        card(
          title('独立标注'),
          txt('两人分别标注同一时间轴，第三人独立裁决。'),
          row(
            ...['A', 'B'].map((code) =>
              button('导出任务 ' + code, () => download(B.annotatePacket(plan, code), '标注任务-' + code)),
            ),
            a && b ? button('生成裁决任务', exportJudgement, true) : null,
          ),
        ),
        card(
          title('观众与评分'),
          txt('已导入 ' + answers.length + ' / 12 份答卷。评分任务将隐藏节目版本、先后顺序和观众编号。'),
          answers.length === 12 ? row(button('生成盲评任务', scoring, true)) : null,
        ),
      ),
      controls,
      card(
        title('汇总记录'),
        txt('已导入 ' + files.length + ' 份结果。可按住多选键批量选取。', 'hint'),
        txt(
          '标注 ' +
            [a, b].filter(Boolean).length +
            '/2　裁决 ' +
            (find('verdict') ? '已收' : '待收') +
            '　盲评 ' +
            (find('scores') ? '已收' : '待收') +
            '　逐句观察 ' +
            (find('observations') ? '已收' : '待收'),
        ),
        row(
          load,
          button('查看逐项评估', () => report(plan, files), true),
        ),
      ),
    ),
  )
}

function report(plan, files) {
  const report = B.evaluate(plan, files)
  show(
    nav(report.status, '门槛核对', plan.simulation ? home : () => director(plan, files)),
    stack(
      card(
        ...report.checks.map((c) =>
          el(
            'div',
            'line',
            el('div', '', el('strong', '', c.name), txt(c.reason, 'hint')),
            el('strong', c.state === '通过' ? 'good' : 'warn', c.state),
          ),
        ),
        row(
          button(
            '保存评估与明细',
            () => download(report, plan.simulation ? '模拟-缺失项' : '正式评估'),
            true,
          ),
        ),
      ),
      el('details', '', el('summary', '', '查看分母、最差片段、时延原值和每题明细'), format(report.details)),
    ),
  )
}

function describe(task, l) {
  const s = task.scenes.find((s) => s.id === l.scene)
  const names = concepts(s)
  const turn = s.turns.find((t) => t.id === l.turn)
  const info =
    l.type === 'edge'
      ? names[l.from] + ' → ' + B.relations[l.kind] + ' → ' + names[l.to]
      : l.type === 'switch'
        ? names[l.target]
        : '保留待核'
  return stack(
    txt(l.scene + '　' + seconds(turn.startMs) + '　' + B.types[l.type] + '　' + info, 'kicker'),
    txt(turn.text),
  )
}
function annotate(task, media) {
  const labels = []
  const actor = input('匿名标注员代号')
  const done = consent('我已独立核对四场样本和反例，没有参考另一份标注。')
  const scene = select(Object.fromEntries(task.scenes.map((s) => [s.id, s.id])))
  const type = select(B.types),
    kind = select(B.relations)
  const panel = stack(),
    list = stack()
  let audio
  function history() {
    list.replaceChildren(
      title('已标 ' + labels.length + ' 条'),
      ...labels.map((l, i) =>
        el(
          'div',
          'line',
          describe(task, l),
          button('移除', () => {
            labels.splice(i, 1)
            history()
          }),
        ),
      ),
    )
  }
  function change() {
    audio?.pause()
    if (audio) URL.revokeObjectURL(audio.src)
    const s = task.scenes.find((s) => s.id === scene.value)
    audio = mediaElement('audio', media.get(s.audioKey))
    audio.controls = true
    const turn = select(
      Object.fromEntries(
        s.turns.map((t) => [t.id, seconds(t.startMs) + '　' + (t.section || '') + ' ' + t.text.slice(0, 32)]),
      ),
    )
    const from = select(concepts(s), '起点概念'),
      to = select(concepts(s), '目标概念')
    const text = txt(''),
      fields = row()
    const current = () => s.turns.find((t) => t.id === turn.value)
    function draw() {
      text.textContent = current().text
      const items = type.value === 'edge' ? [from, kind, to] : type.value === 'switch' ? [to] : []
      fields.replaceChildren(...items)
    }
    type.onchange = draw
    turn.onchange = draw
    const play = button('定位原声', async () => {
      await loaded(audio)
      audio.currentTime = current().startMs / 1000
      await audio.play()
    })
    const add = button(
      '加入标注',
      () => {
        const l = { scene: s.id, turn: turn.value, type: type.value }
        if (l.type === 'edge') Object.assign(l, { kind: kind.value, from: from.value, to: to.value })
        if (l.type === 'switch') l.target = to.value
        assert(B.validLabel(task, l), '请选择有效且不同的概念。')
        assert(!labels.some((r) => B.labelKey(r) === B.labelKey(l)), '这条标注已经存在。')
        labels.unshift(l)
        history()
      },
      true,
    )
    panel.replaceChildren(row(turn, play, audio), text, row(type, fields, add))
    draw()
  }
  scene.onchange = change
  change()
  history()
  const finish = button(
    '保存独立标注',
    () => {
      assert(
        actor.value.trim() &&
          done.box.checked &&
          task.scenes.every((s) => labels.some((l) => l.scene === s.id)),
        '请填写代号、完成四场并确认独立标注。',
      )
      download(
        B.packet(task, 'labels', { rater: actor.value.trim(), code: task.code, independent: true, labels }),
        '独立标注-' + task.code,
      )
    },
    true,
  )
  show(
    nav('独立标注', '标注任务　 /　' + task.code),
    stack(
      card(
        row(actor, scene),
        txt('逐一核对开头、中段、转场、结尾的原声。一次可以在同一句下添加多条独立关系。', 'hint'),
        panel,
      ),
      card(done.label, row(finish)),
      card(list),
    ),
  )
}

function judge(task) {
  const actor = input('匿名裁决员代号')
  const answers = task.conflicts.map((l) => {
    const action = select({ yes: '保留此判断', no: '排除此判断' }, '请选择')
    const reason = input('裁决理由')
    return { key: B.labelKey(l), action, reason, node: card(describe(task, l), row(action, reason)) }
  })
  const save = button(
    '导出裁决',
    () => {
      const decisions = answers.map(({ key, action, reason }) => {
        assert(action.value && reason.value.trim(), '请逐项裁决并填写依据。')
        return { key, accept: action.value === 'yes', reason: reason.value.trim() }
      })
      assert(actor.value.trim(), '请提供匿名代号。')
      download(B.packet(task, 'verdict', { rater: actor.value.trim(), decisions }), '标注裁决')
    },
    true,
  )
  show(
    nav('标注裁决', '第三人复核'),
    stack(
      card(
        row(actor),
        txt(
          '一致 ' +
            task.common.length +
            ' 条，分歧 ' +
            answers.length +
            ' 条。无法确认的判断请选择排除并说明理由。',
        ),
      ),
      el('details', '', el('summary', '', '查看已一致的标注'), ...task.common.map((l) => describe(task, l))),
      ...answers.map((a) => a.node),
      row(save),
    ),
  )
}
function grade(task) {
  const actor = input('匿名盲评员代号')
  const consentBox = consent('未查看试次分配，按既定答案独立评分。')
  const scores = task.tests.map((t) => {
    const fields = {}
    const rows = Object.entries(B.questions).map(([k, prompt]) => {
      const mark = (fields[k] = select(choices(B.errors), '请选择判分'))
      return el(
        'div',
        'line',
        el('div', '', el('strong', '', prompt), txt(t.answers[k]), txt('可接受答案　' + t.rubric[k], 'hint')),
        mark,
      )
    })
    return { id: t.id, fields, node: card(title('试次 ' + t.id), ...rows) }
  })
  const save = button(
    '导出独立评分',
    () => {
      assert(actor.value.trim() && consentBox.box.checked, '请填写代号并确认盲评。')
      const rows = scores.map(({ id, fields }) => {
        const marks = Object.fromEntries(Object.entries(fields).map(([k, select]) => [k, select.value]))
        assert(Object.values(marks).every(Boolean), '试次 ' + id + ' 未打完分。')
        return { id, marks }
      })
      download(B.packet(task, 'scores', { blinded: true, rater: actor.value.trim(), rows }), '匿名评分')
    },
    true,
  )
  show(
    nav('独立盲评', '24 份匿名作答'),
    stack(
      card(txt('选“正确”计 1 分，其他情况选择主要错误类型，计 0 分。'), actor),
      ...scores.map((s) => s.node),
      card(consentBox.label, row(save)),
    ),
  )
}

function viewer(task, media) {
  const demo = task.simulation
  const results = []
  const unexposed = consent('我没有看过这两段材料。')
  const intro = demo ? '合成演练' : '观众试次'
  const prepare = async () => {
    assert(demo || unexposed.box.checked, '请先确认未看过这两段材料。')
    const t = task.trials[results.length]
    const audio = mediaElement('audio', demo ? t.file : media.get(t.audioKey))
    const video = demo ? null : mediaElement('video', media.get(t.videoKey))
    audio.volume = task.volume
    const playhead = t.joinMs / 1000
    await Promise.all([loaded(audio), ...(video ? [loaded(video)] : [])])
    if (video) {
      const ready = new Promise((ok, bad) => {
        video.onseeked = ok
        video.onerror = () => bad(Error('录像定位失败。'))
      })
      video.currentTime = playhead
      audio.currentTime = playhead
      await ready
    }
    document.body.className = 'trial'
    const caption = intro + '　 /　' + (results.length + 1) + ' · 2'
    const answer = { id: t.id, answers: {}, valid: true }
    const screen = el('div', demo ? 'media' : 'media viewing', video || board(t, 0))
    const timer = el('strong', 'timer', '')
    const captionLine = (s) => el('div', 'study-nav', el('h1', '', s), txt(caption, 'hint'), timer)
    const setPicture = () => {
      if (!demo) return
      const ms = audio.currentTime * 1000
      const phase = ms >= 22500 ? 2 : ms >= 18000 ? 1 : 0
      if (screen.dataset.phase !== String(phase)) {
        screen.dataset.phase = String(phase)
        screen.replaceChildren(board(t, ms))
      }
    }
    const invalidate = () => {
      if (document.hidden) answer.valid = false
    }
    document.addEventListener('visibilitychange', invalidate)
    function ask(keys, nextLabel, next) {
      const fields = {}
      const questions = keys.map((k) => {
        const area = (fields[k] = Object.assign(el('textarea'), { rows: 2, placeholder: '可以写“不确定”' }))
        return el('label', '', B.questions[k], area)
      })
      const submit = button(
        nextLabel,
        async () => {
          for (const k of keys) {
            const value = fields[k].value.trim()
            assert(value, '请回答每一题，不确定时可直接写明。')
            answer.answers[k] = value
          }
          await next()
        },
        true,
      )
      show(el('section', 'center', txt(caption, 'kicker'), stack(...questions, row(submit))))
    }
    function locate() {
      screen.classList.remove('viewing')
      const end = t.joinMs + 30000
      const slider = Object.assign(input(), {
        type: 'range',
        min: '0',
        max: String(end),
        step: '100',
        value: String(end),
      })
      slider.ariaLabel = '回看录像'
      timer.textContent = seconds(end)
      slider.oninput = () => {
        const v = Number(slider.value)
        timer.textContent = seconds(v)
        if (video) video.currentTime = v / 1000
        else {
          audio.currentTime = v / 1000
          setPicture()
        }
      }
      const start = performance.now()
      const save = button(
        '选定这一帧',
        () => {
          answer.selectedMs = Number(slider.value)
          answer.searchMs = Math.round(performance.now() - start)
          answer.valid &&=
            answer.staticMs >= 5000 && answer.staticMs <= 6000 && Math.abs(answer.playMs - 30000) <= 500
          document.removeEventListener('visibilitychange', invalidate)
          audio.pause()
          if (video) {
            video.pause()
            URL.revokeObjectURL(video.src)
            URL.revokeObjectURL(audio.src)
          }
          results.push(answer)
          if (!answer.valid && !demo) {
            show(
              el(
                'div',
                'center',
                title('这次观看未完成'),
                txt('播放时长、标签可见性或音画同步超出允许范围。请告知主持人，本次记录不能用于计分。'),
                button('保存异常记录', () =>
                  download(
                    B.packet(task, 'interruption', { viewer: task.viewer, trial: answer.id }),
                    '观看异常',
                  ),
                ),
              ),
            )
          } else if (results.length === task.trials.length) {
            document.body.className = ''
            const done = B.packet(task, 'answers', { viewer: task.viewer, trials: results, unseen: !demo })
            if (demo) demoReview(done)
            else
              show(
                el(
                  'div',
                  'center',
                  title('两段已完成'),
                  txt('感谢参与。请在本机保存答卷，交还主持人。'),
                  row(button('保存答卷', () => download(done, '观众答卷-' + task.viewer), true)),
                ),
              )
          } else
            show(
              el(
                'div',
                'center',
                title('第一段已完成'),
                txt('准备好后开始第二段。'),
                row(button('开始第二段', prepare, true)),
              ),
            )
        },
        true,
      )
      show(
        captionLine(t.retrieve),
        screen,
        slider,
        row(save, txt('拖动时间条回看，再选择符合提示的画面。', 'hint')),
      )
    }
    async function listen() {
      show(captionLine('请看画面，听讲述'), screen)
      timer.textContent = '30 秒'
      await Promise.all([audio.play(), ...(video ? [video.play()] : [])])
      let started = performance.now()
      const tick = () => {
        const ms = audio.currentTime * 1000 - t.joinMs
        if (video && Math.abs(video.currentTime - audio.currentTime) > 0.4) answer.valid = false
        setPicture()
        timer.textContent = Math.max(0, Math.ceil((30000 - ms) / 1000)) + ' 秒'
        if (ms >= 30000 || audio.ended) {
          audio.pause()
          video?.pause()
          answer.playMs = Math.round(ms)
          answer.wallMs = Math.round(performance.now() - started)
          ask(['evidence', 'main', 'correction'], '开始找回旧点', locate)
          return
        }
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }
    timer.textContent = '5 秒'
    show(captionLine('先静看当前画布'), screen)
    requestAnimationFrame((start) => {
      const watch = (now) => {
        const ms = now - start
        timer.textContent = Math.max(0, Math.ceil((5000 - ms) / 1000)) + ' 秒'
        if (ms >= 5000) {
          answer.staticMs = Math.round(ms)
          ask(['topic'], '听 30 秒原声', listen)
        } else requestAnimationFrame(watch)
      }
      requestAnimationFrame(watch)
    })
  }
  show(
    nav('开始前', intro),
    el(
      'div',
      'center',
      card(
        title('两段内容，分别回答'),
        txt(
          '每段先静看一幅画面 5 秒，回答一个问题。接着听 30 秒讲述。回答其余问题后，在时间条上找回指定画面。',
        ),
        txt('请保持窗口在前台，全程使用相同的设备、音量与观看距离。'),
        demo ? txt('这是两段合成语音和示意画布。不会进入真人盲测。', 'warn') : unexposed.label,
        row(button('开始第一段', prepare, true)),
      ),
    ),
  )
}
function demoReview(answer) {
  show(
    nav('合成演练已完成', '独立练习　 /　不计入成绩', home),
    stack(
      txt('练习只记录你的回答与查找用时。正式试验需要其他人对照冻结的答案盲评。'),
      ...answer.trials.map((t, i) =>
        card(
          title(demos[i].heading),
          ...Object.entries(B.questions).map(([k, q]) => txt(q + '　' + t.answers[k])),
          txt(
            '查找用时 ' +
              (t.searchMs / 1000).toFixed(1) +
              ' 秒，选择 ' +
              seconds(t.selectedMs) +
              '。示例证据从 00:18 起出现。',
            'hint',
          ),
          rubric(demos[i].answers),
        ),
      ),
      row(
        button('保存单独的演练答卷', () => download(answer, '模拟-演练答卷'), true),
        button('查看缺失项', () => report({ study: 'DEMO', simulation: true }, [])),
      ),
    ),
  )
}
home()

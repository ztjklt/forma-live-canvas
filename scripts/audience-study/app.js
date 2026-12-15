;(function () {
  const S = ExploreStudy,
    main = document.querySelector('main'),
    tag = document.querySelector('#tag')
  const element = (name, text, parent = main) => {
    const el = document.createElement(name)
    if (text !== undefined) el.textContent = text
    parent.append(el)
    return el
  }
  function view(title, summary) {
    main.className = ''
    main.replaceChildren()
    if (title) element('h1', title)
    if (summary) element('p', summary)
    window.scrollTo(0, 0)
  }
  function warn(error) {
    main.querySelector('output')?.remove()
    const alert = element('output', error.message || '请检查任务文件与录音。')
    alert.role = 'alert'
    alert.scrollIntoView({ block: 'nearest' })
  }
  function button(text, callback, parent = main, primary = false) {
    const b = element('button', text, parent)
    b.type = 'button'
    if (primary) b.className = 'primary'
    b.onclick = async () => {
      b.disabled = true
      try {
        await callback()
      } catch (e) {
        warn(e)
      } finally {
        b.disabled = false
      }
    }
    return b
  }
  function section(title, desc) {
    const box = element('section')
    element('h2', title, box)
    element('p', desc, box)
    return box
  }
  function save(name, data) {
    const blob =
      data instanceof Blob ? data : new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.download = name
    a.href = URL.createObjectURL(blob)
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
  const home = () => button('返回入口', start)
  const json = async (f) => JSON.parse(await f.text())
  const mode = (task) => (task.simulation ? '模拟演练 · 不计正式成绩' : '独立材料 · 本地试验')
  function choose(label, multiple, accept, parent = main) {
    const l = element('label', label, parent)
    const input = element('input', undefined, l)
    input.type = 'file'
    input.multiple = multiple
    input.accept = accept
    return () => {
      S.require(input.files.length, '请先选择本机文件')
      return Array.from(input.files)
    }
  }
  function confirmFirst(label, parent = main) {
    const l = element('label', label, parent)
    const check = document.createElement('input')
    check.type = 'checkbox'
    l.prepend(check)
    return () => S.require(check.checked, '请确认符合条件，并自愿参加。')
  }
  function response(label, options, key) {
    const l = element('label', label)
    if (key) element('span', key, l)
    if (options) {
      const select = element('select', undefined, l)
      select.add(new Option('请选择', ''))
      for (const option of options) select.add(new Option(option, option))
      return select
    }
    const text = element('textarea', undefined, l)
    text.maxLength = 500
    return text
  }
  const collect = (inputs) => {
    const result = {}
    for (const [k, input] of Object.entries(inputs)) {
      result[k] = input.value.trim()
      if (!result[k]) {
        input.focus()
        throw Error('请完成每一项。不清楚时可如实填写。')
      }
    }
    return result
  }
  function start() {
    tag.textContent = '本机离线'
    view(
      '读完一个点，还能跟上现场吗？',
      '按个人任务听两段材料。在同一张画布里找线索，听到新进展时再回到主线。无需登录，答卷只会保存到你的设备。',
    )
    const guest = section('我收到一份任务', '观众、标注员和盲评员从这里开始。只打开自己的文件。')
    const file = choose('匿名任务文件', false, '.json', guest)
    button('打开任务', async () => load(await json(file()[0])), guest, true)
    const test = section(
      '先体验一次',
      '两段编写的场景配本机合成语音，约三分钟。参加正式研究的观众请跳过演练。',
    )
    button(
      '开始双段演练',
      () => {
        const p = S.create(pilot)
        load(S.viewer(p, p.assignments[0]))
      },
      test,
    )
    const host = section('主持人工作区', '生成十二份观众任务和两份独立标注任务，收集答卷后再生成盲评分表。')
    button('生成演练任务', () => issue(S.create(pilot)), host)
    button('登记四场独立材料', enrol, host)
    button('汇总与导出', merge, host)
  }
  const duration = (src) =>
    new Promise((resolve, reject) => {
      const audio = new Audio()
      audio.preload = 'metadata'
      audio.onloadedmetadata = () => resolve(Math.round(audio.duration * 1000))
      audio.onerror = () => reject(Error('浏览器无法读取录音'))
      audio.src = src
    })
  async function match(file, s, register = false) {
    S.require(
      file && file.size > 0 && file.size < 160 * 1024 * 1024,
      '请提供 ' + s.audio + '，单个文件小于 160 MB',
    )
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    const sha256 = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
    const src = URL.createObjectURL(file)
    const durationMs = await duration(src)
    if (register) {
      Object.assign(s, { sha256, durationMs })
      URL.revokeObjectURL(src)
    } else
      S.require(
        sha256 === s.sha256 && Math.abs(durationMs - s.durationMs) <= 500,
        '核验失败，请使用本轮原始录音',
      )
    return src
  }
  function enrol() {
    view(
      '登记四场独立材料',
      '填写包内的四场清单。每类一段 8 到 20 分钟原声。冻结规则后登记，确认公开许可、未参与调参、补充信息和预设答案。',
    )
    const manifest = choose('已填写的四场清单', false, '.json')
    const audio = choose('四条本地原声，可一次多选', true, 'audio/*')
    button(
      '校验并随机分组',
      async () => {
        const input = await json(manifest()[0])
        S.validate(input)
        const files = audio()
        for (const s of input.scenes)
          await match(
            files.find((f) => f.name === s.audio),
            s,
            true,
          )
        issue(S.create(input))
      },
      main,
      true,
    )
    home()
  }
  function issue(plan) {
    tag.textContent = mode(plan)
    view(
      '分配已冻结',
      '主持文件单独保管。每人仅领一份任务，按报名顺序发放。正式录音需另交相应参与者，在受控设备上打开。',
    )
    const files = { 'host.json': plan }
    for (const row of plan.assignments) files[row.viewer + '.json'] = S.viewer(plan, row)
    for (const r of ['A', 'B']) files['annotate-' + r + '.json'] = S.annotate(plan, r)
    element('small', '本轮编号 ' + plan.study)
    element('p', '共十二人，每人两段。两名标注员先独立核对原声。须保留本次压缩包，重新分组会改变编号。')
    button('保存主持文件和十四份任务', () => save('分组-' + plan.study + '.zip', taskZip(files)), main, true)
    home()
  }
  async function load(task) {
    S.require(
      task?.schema === 'explore-1' && ['viewer', 'score', 'annotate'].includes(task.type),
      '请打开自己的任务文件',
    )
    tag.textContent = mode(task)
    if (task.type === 'score') return grade(task, [])
    const viewer = task.type === 'viewer'
    const scenes = viewer ? task.trials : task.scenes
    view(
      viewer ? '两段现场观察' : '独立核对原声',
      viewer
        ? '每段先静看五秒，再听三十秒。只按屏幕与原声答题，不需要猜测。请在安静处打开声音并留在前台。'
        : '核对讲者说过什么，标记相关时刻和歧义。不要与另一位标注员商量。',
    )
    const verified = confirmFirst(
      viewer ? '我未接触过这些材料，自愿匿名参加。' : '我会独立标注，并且没有看过另一份结果。',
    )
    const audio = task.simulation
      ? null
      : choose('选择本机原声 ' + scenes.map((s) => s.audio).join('、'), true, 'audio/*')
    button(
      '进入任务',
      async () => {
        verified()
        const files = audio?.()
        const sources = {}
        for (const s of scenes)
          sources[s.audio] = task.simulation
            ? testAudio[s.audio]
            : await match(
                files.find((f) => f.name === s.audio),
                s,
              )
        if (viewer) trials(task, sources, [])
        else annotate(task, sources, [])
      },
      main,
      true,
    )
    home()
  }
  function mount(trial, staticOnly, ready, event) {
    const frame = element('iframe')
    frame.title = '现场探索'
    frame.setAttribute('sandbox', 'allow-scripts')
    if (staticOnly) {
      frame.style.pointerEvents = 'none'
      frame.tabIndex = -1
    }
    const send = (shift) =>
      frame.contentWindow.postMessage({ action: 'map', map: S.frame(trial, shift) }, '*')
    let initialized = false
    const listen = (e) => {
      if (e.source !== frame.contentWindow) return
      const type = e.data?.action
      if (type === 'ready') send(false)
      if (type === 'painted' && !initialized) {
        initialized = true
        ready()
      }
      if (type === 'open' || type === 'return') event?.(type, e.data.id)
    }
    window.addEventListener('message', listen)
    frame.srcdoc = viewerHTML
    return {
      shift: () => send(true),
      destroy: () => {
        window.removeEventListener('message', listen)
        frame.remove()
      },
    }
  }
  function trials(task, sources, rows) {
    if (rows.length === 2) return done(task, 'answers', { viewer: task.viewer, trials: rows, unseen: true })
    const t = task.trials[rows.length]
    const row = { id: t.id, answers: {}, foreground: true, openedAt: null, returnedAt: null }
    const number = rows.length + 1
    view('第 ' + number + ' 段', '先静看画布，五秒后它将收起。请凭第一印象回答。')
    const audio = new Audio(sources[t.audio])
    audio.volume = task.volume
    audio.currentTime = t.startMs / 1000
    const hidden = () => {
      if (document.hidden) row.foreground = false
    }
    button(
      '静看 5 秒',
      () => {
        view()
        main.className = 'watching'
        document.addEventListener('visibilitychange', hidden)
        hidden()
        const frame = mount(t, true, () => {
          const begin = performance.now()
          setTimeout(() => {
            row.staticMs = Math.round(performance.now() - begin)
            frame.destroy()
            view('刚才的画布')
            const topic = response(S.questions.topic)
            element(
              'p',
              '听讲时点开“' + t.term + '”所在节点。看到新进展后，用“回到现场”接回主线。请勿离开本页。',
            )
            button(
              '听 30 秒',
              () => {
                row.answers = collect({ topic })
                view()
                main.className = 'watching'
                element('p', '点开“' + t.term + '”所在节点，看到新进展后回到现场。')
                const stamp = element('time', '准备播放…')
                let switched = false,
                  started = false,
                  finished = false,
                  beginAudio
                const elapsed = () =>
                  Math.max(0, Math.min(30000, Math.round(audio.currentTime * 1000 - t.startMs)))
                const scene = mount(
                  t,
                  false,
                  () => {
                    audio.onplaying = () => {
                      if (started) return
                      started = true
                      beginAudio = performance.now()
                      tick()
                    }
                    audio.onended = finish
                    audio.play().catch(() => button('点此播放', () => audio.play()))
                  },
                  (type, id) => {
                    if (!started || finished) return
                    if (type === 'open' && id === 'term' && row.openedAt === null) row.openedAt = elapsed()
                    if (
                      type === 'return' &&
                      id === 'shift' &&
                      switched &&
                      row.openedAt !== null &&
                      row.returnedAt === null
                    )
                      row.returnedAt = elapsed()
                  },
                )
                function tick() {
                  if (finished) return
                  const ms = elapsed()
                  if (ms >= t.switchMs && !switched) {
                    scene.shift()
                    switched = true
                  }
                  stamp.textContent = Math.floor(ms / 1000) + ' / 30 秒'
                  if (ms >= 30000) return finish()
                  requestAnimationFrame(tick)
                }
                function finish() {
                  if (finished) return
                  finished = true
                  audio.pause()
                  scene.destroy()
                  document.removeEventListener('visibilitychange', hidden)
                  row.playMs = Math.round(performance.now() - beginAudio)
                  if (elapsed() < 29500) row.foreground = false
                  view(
                    '第 ' + number + ' 段 · 独立作答',
                    '按刚才看到和听到的内容回答。不确定时可以写“不清楚”。',
                  )
                  const inputs = {}
                  for (const k of S.fields.slice(1))
                    inputs[k] = response(k === 'learn' ? t.prompt : S.questions[k])
                  inputs.origin = response('“' + t.claim + '”的依据来自哪里？', S.origins)
                  button(
                    '保存这一段',
                    () => {
                      const { origin, ...answers } = collect(inputs)
                      Object.assign(row.answers, answers)
                      row.origin = origin
                      rows.push(row)
                      trials(task, sources, rows)
                    },
                    main,
                    true,
                  )
                }
              },
              main,
              true,
            )
          }, 5000)
        })
      },
      main,
      true,
    )
  }
  function done(task, type, data) {
    view('已完成', '请将本机保存的 JSON 文件交给主持人。本页不会上传答卷，也不会自动保存。')
    if (data.trials?.some((t) => !t.foreground || t.playMs > 32000 || t.playMs < 29000 || t.staticMs > 6000))
      element('p', '本次有切换窗口或计时异常。请保留记录并告知主持人。')
    const result = S.packet(task, type, data)
    button('保存结果', () => save(type + '-' + (data.viewer || data.rater) + '.json', result), main, true)
    home()
  }
  function annotate(task, sources, rows) {
    if (rows.length === task.scenes.length) return done(task, 'annotations', { rater: task.rater, rows })
    const s = task.scenes[rows.length]
    view(
      '材料核对 ' + (rows.length + 1) + ' / ' + task.scenes.length,
      '听满三十秒后再填写。选择与原声对应的时刻，可多次复听。',
    )
    const player = new Audio(sources[s.audio])
    player.volume = task.volume
    let played = false
    const clock = element('time', '0.0 秒')
    const at = () => Math.min(30000, Math.max(0, Math.round(player.currentTime * 1000 - s.startMs)))
    player.ontimeupdate = () => {
      clock.textContent = (at() / 1000).toFixed(1) + ' 秒'
      if (at() >= 29900) {
        player.pause()
        played = true
      }
    }
    button('从切入点播放', () => {
      player.currentTime = s.startMs / 1000
      return player.play()
    })
    const point = element('input')
    point.type = 'number'
    point.placeholder = '片段内毫秒数 0 至 30000'
    button('标记当前时刻', () => {
      point.value = at()
    })
    const claim = response('讲者是否提到“' + s.claim + '”？', ['提及', '未提及', '不清楚'])
    const match = response('“' + s.term + '”是否与原声语境吻合？', ['吻合', '不吻合', '不清楚'])
    const evidence = response('记下相关原话和理由。若有同名或转写问题，请说明。')
    button(
      '保存此项',
      () => {
        S.require(played, '请先听完本段')
        const atMs = point.valueAsNumber
        S.require(Number.isInteger(atMs) && atMs >= 0 && atMs <= 30000, '请标记原声时间')
        player.pause()
        rows.push({ id: s.id, atMs, ...collect({ claim, match, evidence }) })
        annotate(task, sources, rows)
      },
      main,
      true,
    )
  }
  function grade(task, rows) {
    if (rows.length === task.rows.length) return done(task, 'scores', { rater: task.rater, rows })
    const current = task.rows[rows.length]
    view(
      '独立盲评 ' + (rows.length + 1) + ' / ' + task.rows.length,
      '正确选“正确”，其余选择最主要的错误。题序已打散。',
    )
    const inputs = {}
    for (const key of S.fields) {
      const area = section(
        key === 'learn' ? current.prompt : S.questions[key],
        '参考要点　' + current.key[key],
      )
      element('b', '答卷　' + current.answers[key], area)
      inputs[key] = response('判定', BlindStudy.errors)
    }
    button(
      '下一份',
      () => {
        rows.push({ id: current.id, ...collect(inputs) })
        grade(task, rows)
      },
      main,
      true,
    )
  }
  function merge() {
    view(
      '汇总与导出',
      '先汇总观众答卷与独立材料标注。收齐十二份后生成盲评分表，最后再加入两份评分文件。缺项会明确保留。',
    )
    const host = choose('主持文件 host.json', false, '.json')
    const files = choose('同轮结果，可多选。不要选任务文件。', true, '.json')
    button(
      '核验文件',
      async () => {
        const plan = await json(host()[0])
        const data = S.intake(plan, await Promise.all(files().map(json)))
        const report = S.report(plan, data)
        tag.textContent = mode(plan)
        view(
          '本次记录',
          report.issues.join('。') || '人工记录齐备。请复核样本和异常，人数有限，不推断总体效果。',
        )
        for (const [key, title] of [
          ['old', '无补充卡'],
          ['next', '有补充卡'],
        ]) {
          const g = report.totals[key]
          const card = section(
            title,
            g.n +
              ' 次观察，打开 ' +
              g.opened +
              ' 次，回到现场 ' +
              g.returned +
              ' 次，未返回 ' +
              g.unreturned +
              ' 次。',
          )
          if (g.n)
            element(
              'p',
              '来源正确 ' + g.source + ' / ' + g.n + '，误归讲者 ' + g.attributionErrors + ' 次。',
              card,
            )
          element(
            'small',
            S.fields
              .map((k) => S.questions[k] + ' ' + (g[k].judged ? g[k].correct + '/' + g[k].judged : '未评'))
              .join('　'),
            card,
          )
        }
        if (data.answers.length === 24)
          button('生成两份盲评任务', () =>
            save(
              '盲评任务.zip',
              taskZip({
                'score-A.json': S.scoreSheet(plan, data, 'A'),
                'score-B.json': S.scoreSheet(plan, data, 'B'),
              }),
            ),
          )
        button('保存完整汇总', () => save('汇总-' + plan.study + '.json', report), main, true)
        if (report.rows.length)
          button('导出统计表', () => {
            const keys = Object.keys(report.rows[0])
            const csv = [keys, ...report.rows.map((row) => keys.map((k) => row[k]))]
              .map((line) =>
                line
                  .map((value) => {
                    const text = String(value ?? '').replace(/^[=+@-]/, "'$&")
                    return '"' + text.replaceAll('"', '""') + '"'
                  })
                  .join(','),
              )
              .join('\r\n')
            save('逐段统计.csv', new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
          })
        home()
      },
      main,
      true,
    )
    home()
  }
  start()
})()

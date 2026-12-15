// Plain scripts keep the package usable on file:// without installing Node,
// starting a web server or granting a browser access to the network.
globalThis.BlindStudy = (() => {
  const relations = {
    related: '关联',
    parallel: '并列',
    compare: '对比',
    progress: '先后',
    purpose: '目的',
    contains: '包含',
    example: '例证',
    support: '支持',
    rebut: '反驳',
    condition: '条件',
    cause: '因果',
  }
  const types = {
    switch: '明确转场',
    edge: '明确关系',
    weak: '弱相关',
    denied: '否定',
    ambiguous: '指代不清',
  }
  const questions = {
    topic: '正在讨论什么？',
    evidence: '这条证据支持什么？',
    main: '请复述刚才的主线。',
    correction: '讲者修正了什么？',
  }
  const errors = ['正确', '遗漏', '对象混淆', '错误归因', '因果倒置', '时间或数值错误', '其他']
  const required = ['演讲', '项目会议', '辩论', '教学']
  const sections = ['开头', '中段', '转场', '结尾']
  const providers = ['DeepSeek', 'GPT', 'Gemini']
  const check = (condition, message) => {
    if (!condition) throw Error(message)
  }
  const filled = (x) => typeof x === 'string' && x.trim().length > 0
  const count = (n) => Number.isSafeInteger(n) && n >= 0
  const idOk = (s) => filled(s) && /^[a-zA-Z0-9_-]{1,48}$/u.test(s)
  const unique = (a) => new Set(a).size === a.length
  const ratio = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : null)
  const keyOf = (e) =>
    [
      e.kind,
      ...(['related', 'parallel', 'compare'].includes(e.kind) ? [e.from, e.to].sort() : [e.from, e.to]),
    ].join(':')
  const labelKey = (l) => [l.scene, l.turn, l.type, l.type === 'edge' ? keyOf(l) : l.target || ''].join('/')
  const byId = (list, id) => list.find((x) => x.id === id)
  function percentile(values, p = 0.95) {
    const sorted = values.slice().sort((x, y) => x - y)
    return sorted[Math.ceil(sorted.length * p) - 1] ?? null
  }

  function validateManifest(m) {
    check(
      m?.type === 'manifest' && m.schema === 1 && m.simulation === false,
      '请使用真实场次清单模板。演练数据不能导入正式试验。',
    )
    check(
      filled(m.version) && filled(m.baseline) && m.version !== m.baseline,
      '请填写不同的候选版本与基线版本。',
    )
    check(Number.isFinite(Date.parse(m.frozenAt)), '请填写规则冻结日期。')
    check(
      filled(m.display) && Number.isFinite(m.distanceM) && m.distanceM > 0 && m.volume > 0 && m.volume <= 1,
      '请记录相同显示设备、观看距离和播放音量（0 至 1）。',
    )
    check(
      m.scenes?.length === 4 && required.every((k) => m.scenes.some((s) => s.category === k)),
      '需要演讲、项目会议、辩论、教学各一场。',
    )
    check(
      unique(m.scenes.map((s) => s.id)) && unique(m.scenes.flatMap((s) => [s.audio, s.old, s.next])),
      '场次编号和 12 个媒体文件名必须各自唯一。',
    )
    for (const s of m.scenes) {
      const why = (msg) => s.category + ' · ' + msg
      check(
        idOk(s.id) &&
          s.unseen === true &&
          s.authorized === true &&
          Date.parse(s.enrolledAt) >= Date.parse(m.frozenAt),
        why('需要独立编号、许可、未参与调参声明和冻结后的入组日期。'),
      )
      check(
        [s.audio, s.old, s.next].every((x) => filled(x) && !/[\\/:]/u.test(x)),
        why('请填本地文件名，不带盘符或目录。'),
      )
      check(
        count(s.durationMs) && s.durationMs >= 480000 && s.durationMs <= 1200000,
        why('时长应为 8 至 20 分钟。'),
      )
      check(
        count(s.joinMs) && s.joinMs > 0 && s.joinMs + 30000 <= s.durationMs,
        why('请设置中途加入时刻并预留 30 秒原声。'),
      )
      check(
        Object.keys(questions).every((k) => filled(s.answers?.[k])),
        why('试验前须写好四题可接受的答案。'),
      )
      const r = s.retrieval
      check(
        filled(r?.prompt) && count(r.startMs) && count(r.endMs) && r.startMs < r.endMs && r.endMs <= s.joinMs,
        why('请设置旧点查找题及加入前出现的正确画面起止毫秒。'),
      )
      check(
        s.concepts?.length >= 2 &&
          unique(s.concepts.map((c) => c.id)) &&
          s.concepts.every((c) => idOk(c.id) && filled(c.label)),
        why('请提供概念编号和可读标签。'),
      )
      check(
        s.turns?.length >= 4 &&
          unique(s.turns.map((t) => t.id)) &&
          sections.every((k) => s.turns.some((t) => t.section === k)),
        why('时间轴编号不能重复，按开头、中段、转场、结尾指定取样位置。'),
      )
      let last = -1
      for (const t of s.turns) {
        check(
          idOk(t.id) &&
            count(t.startMs) &&
            count(t.endMs) &&
            t.startMs >= last &&
            t.endMs > t.startMs &&
            t.endMs <= s.durationMs &&
            filled(t.text),
          why('原声时间、原话或编号不合法。请核查 ' + (t.id || '空编号')),
        )
        last = t.startMs
      }
    }
    return true
  }

  // All twelve ordered pairs of different scenes occur exactly once.
  // Reverse pairs start with the same version. Across the three adjacent
  // pairs on a random four-scene path this balances both version and order.
  function shuffle(values, random = Math.random) {
    const a = values.slice()
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }
  function allocate(sceneIds, random = Math.random) {
    check(sceneIds.length === 4 && unique(sceneIds), '分配需要四个不同的场次编号。')
    const options = shuffle(sceneIds, random)
    const pairs = []
    for (const [i, a] of options.entries())
      for (const [j, b] of options.entries()) {
        if (i === j) continue
        const old = Math.abs(i - j) === 1
        pairs.push([
          { scene: a, version: old ? 'old' : 'next' },
          { scene: b, version: old ? 'next' : 'old' },
        ])
      }
    const codes = shuffle(
      Array.from({ length: 24 }, (_, i) => 'K' + String(i + 1).padStart(2, '0')),
      random,
    )
    return shuffle(pairs, random).map((pair, i) => ({
      viewer: 'W' + String(i + 1).padStart(2, '0'),
      trials: pair.map((t) => ({ ...t, id: codes.pop() })),
    }))
  }
  function packet(plan, type, fields = {}) {
    return { schema: 1, study: plan.study, type, simulation: !!plan.simulation, ...fields }
  }
  function validatePlan(plan) {
    validateManifest({ ...plan, type: 'manifest' })
    check(plan.type === 'director' && idOk(plan.study), '需要有效主持文件。')
    const media = plan.scenes.flatMap((s) => ['audio', 'old', 'next'].map((k) => s.fingerprints?.[k]))
    check(
      media.every((s) => typeof s === 'string' && /^[0-9a-f]{64}$/u.test(s)) && unique(media),
      '媒体摘要缺失或重复。',
    )
    const schedule = plan.schedule
    check(
      schedule?.length === 12 &&
        unique(schedule.map((r) => r.viewer)) &&
        schedule.every((r) => idOk(r.viewer) && r.trials?.length === 2),
      '观众分配有遗漏或重复。',
    )
    const all = schedule.flatMap((v) => v.trials)
    check(
      unique(all.map((t) => t.id)) &&
        all.every((t) => idOk(t.id) && byId(plan.scenes, t.scene) && ['old', 'next'].includes(t.version)),
      '试次编号、场次或版本无效。',
    )
    const combinations = []
    let first = 0
    for (const {
      trials: [a, b],
    } of schedule) {
      check(a.scene !== b.scene && a.version !== b.version, '每人须观看不同内容和不同版本。')
      combinations.push(a.scene + '/' + b.scene)
      if (a.version === 'old') first++
    }
    check(
      first === 6 &&
        unique(combinations) &&
        plan.scenes.every((s) => all.filter((t) => t.scene === s.id && t.version === 'old').length === 3),
      '内容、版本或观看顺序分配不均。',
    )
    return true
  }
  function belongs(plan, p, type) {
    check(
      p?.type === type && p.schema === 1 && p.study === plan.study && p.simulation === plan.simulation,
      '任务不匹配。请检查试验编号、文件类型和演练标识。',
    )
  }
  function viewerPacket(plan, row) {
    const trials = row.trials.map((t) => {
      const s = byId(plan.scenes, t.scene)
      return {
        id: t.id,
        joinMs: s.joinMs,
        videoKey: s.fingerprints[t.version],
        audioKey: s.fingerprints.audio,
        retrieve: s.retrieval.prompt,
      }
    })
    return packet(plan, 'viewer', { viewer: row.viewer, trials, volume: plan.volume })
  }
  function annotatePacket(plan, code) {
    const scenes = plan.scenes.map(({ id, turns, concepts, fingerprints }) => ({
      id,
      turns,
      concepts,
      audioKey: fingerprints.audio,
    }))
    return packet(plan, 'annotate', { code, scenes })
  }
  function validEdge(s, e) {
    return (
      Object.hasOwn(relations, e.kind) &&
      e.from !== e.to &&
      byId(s.concepts, e.from) &&
      byId(s.concepts, e.to)
    )
  }
  function validLabel(plan, l) {
    const s = byId(plan.scenes, l.scene)
    return (
      s &&
      byId(s.turns, l.turn) &&
      Object.hasOwn(types, l.type) &&
      (l.type === 'edge' ? validEdge(s, l) : l.type === 'switch' ? !!byId(s.concepts, l.target) : !l.target)
    )
  }
  function reconcile(plan, a, b) {
    const sets = []
    for (const [i, r] of [a, b].entries()) {
      belongs(plan, r, 'labels')
      check(
        r.code === ['A', 'B'][i] && r.independent === true && filled(r.rater),
        '需要两份分别完成的独立标注。',
      )
      check(
        r.labels.every((l) => validLabel(plan, l)) && unique(r.labels.map(labelKey)),
        '发现无效或重复的标注。',
      )
      check(
        plan.scenes.every((s) => r.labels.some((l) => l.scene === s.id)),
        '每位标注员均须完成四场。',
      )
      sets.push(new Map(r.labels.map((l) => [labelKey(l), l])))
    }
    check(a.rater !== b.rater, '两份标注不能来自同一人。')
    const common = [],
      conflicts = []
    const [left, right] = sets
    for (const key of new Set([...left.keys(), ...right.keys()])) {
      if (left.has(key) && right.has(key)) common.push(left.get(key))
      else conflicts.push(left.get(key) || right.get(key))
    }
    return { common, conflicts }
  }
  function adjudicate(plan, a, b, verdict) {
    const { common, conflicts } = reconcile(plan, a, b)
    belongs(plan, verdict, 'verdict')
    check(
      filled(verdict.rater) && verdict.rater !== a.rater && verdict.rater !== b.rater,
      '裁决人须与两位标注员不同。',
    )
    check(verdict.decisions?.length === conflicts.length, '请裁决每一项分歧。')
    const gold = common.slice()
    for (const label of conflicts) {
      const d = verdict.decisions.find((v) => v.key === labelKey(label))
      check(d && typeof d.accept === 'boolean' && filled(d.reason), '裁决缺少结论或理由。')
      if (d.accept) gold.push(label)
    }
    check(
      unique(gold.filter((l) => l.type === 'switch').map((l) => l.scene + '/' + l.turn)),
      '一次转场仍有多个主线，请重新裁决。',
    )
    return gold
  }
  function blindAnswers(plan, answers) {
    check(
      answers.length === 12 && unique(answers.map((a) => a.viewer)),
      '每位观众需要一份独立答卷，共 12 份。',
    )
    const tests = []
    for (const response of answers) {
      belongs(plan, response, 'answers')
      const viewer = plan.schedule.find((v) => v.viewer === response.viewer)
      check(
        viewer && response.unseen === true && response.trials?.length === 2,
        '请核对观众编号、未看过声明和两段答卷。',
      )
      for (const [i, t] of viewer.trials.entries()) {
        const record = response.trials[i]
        const s = byId(plan.scenes, t.scene)
        check(
          record.id === t.id &&
            record.staticMs >= 5000 &&
            record.staticMs <= 6000 &&
            Math.abs(record.playMs - 30000) <= 500 &&
            record.valid === true,
          '试次 ' + t.id + ' 播放时间、前后台状态或顺序不符。',
        )
        check(
          Object.keys(questions).every((k) => filled(record.answers?.[k])) &&
            count(record.searchMs) &&
            count(record.selectedMs) &&
            record.selectedMs <= s.joinMs + 30000,
          '答卷不完整或旧点时间越界。',
        )
        tests.push({ id: t.id, answers: record.answers, rubric: s.answers })
      }
    }
    // Graders receive neither the presentation condition, the pairing, the
    // viewing order, nor identifying information about the participant.
    return packet(plan, 'grade', { tests: tests.sort((a, b) => a.id.localeCompare(b.id)) })
  }
  function scoreViewers(plan, answers, scores) {
    const packet = blindAnswers(plan, answers)
    belongs(plan, scores, 'scores')
    check(
      scores.blinded === true && filled(scores.rater) && scores.rows.length === packet.tests.length,
      '需要盲评员编号和 24 个评分结果。',
    )
    const stats = () => ({
      total: 0,
      topic: 0,
      evidence: 0,
      main: 0,
      correction: 0,
      attribution: 0,
      errors: {},
      search: [],
      found: 0,
    })
    const result = { old: stats(), next: stats() }
    for (const viewer of plan.schedule)
      for (const t of viewer.trials) {
        const dest = result[t.version]
        const marks = byId(scores.rows, t.id)?.marks
        const s = byId(plan.scenes, t.scene)
        const raw = byId(answers.find((a) => a.viewer === viewer.viewer).trials, t.id)
        dest.total++
        for (const q of Object.keys(questions)) {
          const tag = marks?.[q]
          check(errors.includes(tag), '未完成盲评 ' + t.id + '。')
          if (tag === '正确') dest[q]++
          else {
            const category = q + '/' + tag
            dest.errors[category] = (dest.errors[category] || 0) + 1
            if (tag === '错误归因' || tag === '因果倒置') dest.attribution++
          }
        }
        const found = raw.selectedMs >= s.retrieval.startMs && raw.selectedMs <= s.retrieval.endMs
        if (found) dest.found++
        dest.search.push({ trial: t.id, elapsedMs: raw.searchMs, found })
      }
    const { old, next } = result
    const pass =
      next.main >= old.main &&
      next.evidence >= old.evidence &&
      Math.max(next.main - old.main, next.evidence - old.evidence) >= 2 &&
      next.attribution <= old.attribution
    return { old, next, pass }
  }

  function semantic(plan, gold, observations) {
    const edgeCounts = () => ({ hits: 0, gold: 0, published: 0 })
    const byKind = Object.fromEntries(Object.keys(relations).map((k) => [k, edgeCounts()]))
    const total = edgeCounts()
    const missed = [],
      extra = [],
      missedSwitches = [],
      unsafe = []
    let switches = 0,
      negatives = 0
    for (const scene of plan.scenes) {
      const labels = gold.filter((l) => l.scene === scene.id)
      const observed = byId(observations.scenes, scene.id)
      check(
        observed?.events?.length === scene.turns.length,
        '观察结果须包含 ' + scene.id + ' 每条有效定稿后的状态，未判断时也要记录。',
      )
      const predicted = new Set(),
        expected = new Set()
      const key = (turn, e) => turn + '/' + keyOf(e)
      for (const [i, t] of scene.turns.entries()) {
        const event = observed.events[i]
        check(
          t.id === event.turn &&
            Array.isArray(event.edges) &&
            event.edges.every((e) => validEdge(scene, e)) &&
            (event.topic === null || byId(scene.concepts, event.topic)) &&
            typeof event.wait === 'boolean',
          '观察结果时间轴、关系或焦点不合法。',
        )
        for (const e of event.edges) {
          const k = key(t.id, e)
          if (predicted.has(k)) continue
          predicted.add(k)
          total.published++
          byKind[e.kind].published++
        }
      }
      for (const l of labels) {
        const i = scene.turns.findIndex((t) => t.id === l.turn)
        const source = scene.id + '/' + l.turn
        if (l.type === 'switch') {
          switches++
          if (!observed.events.slice(i, i + 3).some((e) => !e.wait && e.topic === l.target))
            missedSwitches.push(source)
        } else if (l.type === 'edge') {
          const k = key(l.turn, l)
          expected.add(k)
          total.gold++
          byKind[l.kind].gold++
          if (predicted.has(k)) {
            total.hits++
            byKind[l.kind].hits++
          } else missed.push(scene.id + '/' + k)
        } else {
          negatives++
          const e = observed.events[i]
          if (!e.wait || e.edges.length) unsafe.push(source)
        }
      }
      for (const k of predicted) if (!expected.has(k)) extra.push(scene.id + '/' + k)
    }
    return {
      switches,
      missedSwitches,
      recallSwitch: ratio(switches - missedSwitches.length, switches),
      total,
      precision: ratio(total.hits, total.published),
      recall: ratio(total.hits, total.gold),
      byKind,
      missed,
      extra,
      negatives,
      unsafe,
    }
  }

  function timing(plan, observations) {
    const samples = [],
      timeouts = [],
      all = []
    for (const s of plan.scenes) {
      const rows = byId(observations.scenes, s.id)?.timing
      check(Array.isArray(rows) && unique(rows.map((r) => r.turn)), '延时记录须按定稿编号去重。')
      for (const r of rows) {
        const turn = byId(s.turns, r.turn)
        check(
          turn &&
            count(r.finalMs) &&
            r.finalMs >= turn.endMs &&
            typeof r.localNumber === 'boolean' &&
            typeof r.timeout === 'boolean',
          '延时时间戳不完整。',
        )
        const item = {
          id: s.id + '/' + r.turn,
          toFinalMs: r.finalMs - turn.endMs,
          localNumber: r.localNumber,
        }
        if (r.timeout) {
          timeouts.push(item)
          continue
        }
        check(
          count(r.visibleMs) && r.visibleMs >= r.finalMs && count(r.settledMs) && r.settledMs >= r.visibleMs,
          '请按定稿、可见、镜头落定的顺序记录时间。',
        )
        const row = {
          ...item,
          visibleMs: r.visibleMs - r.finalMs,
          settleMs: r.settledMs - r.finalMs,
          endToSettleMs: r.settledMs - turn.endMs,
        }
        all.push(row)
        if (r.localNumber) samples.push(row)
      }
    }
    const raw = samples.map((r) => r.visibleMs)
    return {
      total: all.length + timeouts.length,
      timeouts,
      samples,
      fullChain: all,
      p95: raw.length >= 30 ? percentile(raw) : null,
      worst: samples.slice().sort((a, b) => b.visibleMs - a.visibleMs)[0]?.id || null,
    }
  }

  // A missing observation is not a numeric zero. Gates are evaluated from
  // fractions before rounding, including small samples and timeout counts.
  function evaluate(plan, files) {
    const checks = [],
      details = {}
    function gate(name, pass, reason) {
      checks.push({ name, state: pass == null ? '未测' : pass ? '通过' : '失败', reason })
    }
    const find = (type) => files.find((f) => f.type === type)
    if (!plan.simulation) validatePlan(plan)
    details.versions = { baseline: plan.baseline, version: plan.version, frozenAt: plan.frozenAt }
    let gold = null
    const a = files.find((f) => f.type === 'labels' && f.code === 'A')
    const b = files.find((f) => f.type === 'labels' && f.code === 'B')
    if (a && b && find('verdict')) {
      gold = adjudicate(plan, a, b, find('verdict'))
      const n = (type) => gold.filter((l) => l.type === type).length
      const allScenes = plan.scenes.every((s) => gold.some((l) => l.scene === s.id))
      const complete =
        allScenes &&
        n('switch') >= 30 &&
        n('edge') >= 60 &&
        n('weak') > 0 &&
        n('denied') > 0 &&
        n('ambiguous') > 0
      details.labels = Object.fromEntries(Object.keys(types).map((k) => [k, n(k)]))
      gate(
        '标注与裁决',
        complete,
        '明确转场 ' + n('switch') + '/30，关系 ' + n('edge') + '/60。四场及三种反例均须覆盖。',
      )
    } else gate('标注与裁决', null, '缺少两份独立标注或第三人裁决。')
    const observations = find('observations')
    if (observations) {
      belongs(plan, observations, 'observations')
      check(
        observations.scenes.length === plan.scenes.length && unique(observations.scenes.map((s) => s.id)),
        '须有四场对应观察结果。',
      )
    }
    if (gold && observations) {
      const r = (details.semantic = semantic(plan, gold, observations))
      const t = r.total
      gate(
        '转场命中',
        r.switches > 0 ? r.missedSwitches.length * 10 <= r.switches : null,
        '命中 ' + (r.switches - r.missedSwitches.length) + ' / ' + r.switches + '，目标至少 90%。',
      )
      gate(
        '关系精确率',
        t.published > 0 ? t.hits * 10 >= 9 * t.published : null,
        '匹配 ' + t.hits + ' / ' + t.published + '，目标至少 90%。',
      )
      gate(
        '关系召回率',
        t.gold > 0 ? t.hits * 4 >= 3 * t.gold : null,
        '找回 ' + t.hits + ' / ' + t.gold + '，目标至少 75%。',
      )
      gate(
        '反例等待',
        r.negatives > 0 ? r.unsafe.length === 0 : null,
        '意外断言 ' + r.unsafe.length + ' / ' + r.negatives + '。',
      )
    } else gate('语义盲测', null, '缺少裁决真值或逐句观察结果。')
    if (observations?.scenes.every((s) => Array.isArray(s.timing))) {
      const r = (details.timing = timing(plan, observations))
      gate(
        '本地数值时延',
        r.timeouts.some((t) => t.localNumber) ? false : r.p95 === null ? null : r.p95 <= 1500,
        '可计时 ' +
          r.samples.length +
          ' 条，' +
          (r.p95 === null ? '不足 30 条，仅列原值。' : 'P95 为 ' + r.p95 + ' 毫秒。') +
          '全链路超时 ' +
          r.timeouts.length +
          ' / ' +
          r.total +
          '。',
      )
    } else gate('本地数值时延', null, '缺少定稿、观众首帧和落定记录。')
    const audit = observations?.audit
    const has = (fields) => fields.every((k) => count(audit?.[k]))
    const tally = (fields) => fields.map((k) => audit[k]).reduce((a, b) => a + b, 0)
    const safety = ['privacy', 'wrongNumbers', 'revived', 'lostArchives', 'doubleCharges']
    const safetyReady = has(['facts', 'traceable', ...safety]) && audit.facts > 0
    gate(
      '内容与恢复',
      safety.some((k) => audit?.[k] > 0)
        ? false
        : safetyReady && typeof audit.rollback === 'boolean' && typeof audit.criticalCases === 'boolean'
          ? audit.facts === audit.traceable && audit.rollback && audit.criticalCases
          : null,
      safetyReady
        ? '可追溯 ' +
            audit.traceable +
            ' / ' +
            audit.facts +
            '，红线事件 ' +
            tally(safety) +
            '。同时要求回退与关键用例通过。'
        : '须核对全部事实、红线事件、回退与关键用例。',
    )
    const layout = ['overlap', 'outOfFrame', 'duplicateIds', 'lostSlice']
    const measured =
      has([
        'width',
        'height',
        'manualFrames',
        'autoFrames',
        'movingFrames',
        'excerpts',
        'longMoves',
        ...layout,
      ]) &&
      audit.manualFrames > 0 &&
      audit.autoFrames > 0 &&
      audit.movingFrames > 0 &&
      audit.excerpts === 1232
    gate(
      '固定摘录与切片',
      measured
        ? audit.width === 1920 && audit.height === 1080 && !tally(layout) && audit.longMoves <= 14
        : null,
      measured
        ? '越界等错误 ' + tally(layout) + '，长移 ' + audit.longMoves + ' / 14。'
        : '需 1,232 条固定摘录，含手动、自动及移动中间帧。',
    )
    gate(
      '远距离可读性',
      Number.isFinite(audit?.bodyPx) && Number.isFinite(audit?.titlePx)
        ? audit.bodyPx >= 32 && audit.titlePx >= 26
        : null,
      '1080p 最小正文 ' +
        (audit?.bodyPx ?? '待测') +
        ' / 32 像素，概览标题 ' +
        (audit?.titlePx ?? '待测') +
        ' / 26 像素。',
    )
    const violations = ['shadowRequests', 'audienceRequests', 'overBudget']
    const costs = observations?.usage
    const validCost = (c) =>
      filled(c.entry) &&
      ['requests', 'failures', 'retries', 'tokens', 'images', 'unpriced'].every((k) => count(c[k])) &&
      c.failures <= c.requests &&
      c.retries <= c.requests &&
      Number.isFinite(c.cost) &&
      c.cost >= 0 &&
      filled(c.currency)
    const costReady =
      Array.isArray(costs) &&
      costs.every(validCost) &&
      costs.length > 0 &&
      [...new Set(costs.map((c) => c.entry))].every((entry) =>
        providers.every(
          (provider) => costs.filter((c) => c.entry === entry && c.provider === provider).length === 1,
        ),
      )
    gate(
      '调用与预算',
      violations.some((k) => audit?.[k] > 0)
        ? false
        : has(violations) && costReady
          ? costs.every((c) => c.unpriced === 0)
          : null,
      '按入口分别报告三家请求和费用，影子新增、观众请求及超额尝试须为零。未计价项需复核。',
    )
    if (observations) {
      details.audit = audit
      details.usage = costs
    }
    const answers = files.filter((f) => f.type === 'answers')
    if (answers.length === 12 && find('scores')) {
      const result = (details.viewers = scoreViewers(plan, answers, find('scores')))
      gate(
        '观众理解',
        result.pass,
        '主线 ' +
          result.old.main +
          ' → ' +
          result.next.main +
          '，证据 ' +
          result.old.evidence +
          ' → ' +
          result.next.evidence +
          '，错归因 ' +
          result.old.attribution +
          ' → ' +
          result.next.attribution +
          '。',
      )
    } else gate('观众理解', null, '收到 ' + answers.length + ' / 12 份答卷。还需要 24 次独立盲评。')
    const status = plan.simulation
      ? '演练，不计入成绩'
      : checks.some((c) => c.state === '失败')
        ? '未通过'
        : checks.some((c) => c.state === '未测')
          ? '未完成'
          : '达到扩大试用门槛'
    return packet(plan, 'report', { status, checks, details })
  }

  return Object.freeze({
    relations,
    types,
    errors,
    questions,
    sections,
    validateManifest,
    validatePlan,
    allocate,
    viewerPacket,
    annotatePacket,
    packet,
    belongs,
    validLabel,
    labelKey,
    reconcile,
    adjudicate,
    blindAnswers,
    scoreViewers,
    semantic,
    timing,
    evaluate,
    percentile,
  })
})()

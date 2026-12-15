globalThis.ExploreStudy = (() => {
  const categories = ['演讲', '项目会议', '辩论', '技术演示']
  const questions = { ...BlindStudy.questions, learn: '术语或机构' }
  const fields = Object.keys(questions)
  const origins = ['讲者说过', '只在补充资料里看到', '两边都有', '两边都没有', '无法确定']
  const require = (ok, msg) => {
    if (!ok) throw Error(msg)
  }
  const filled = (s) => typeof s === 'string' && s.trim().length > 0 && s.length <= 500
  const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296
  const id = () => crypto.randomUUID()
  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[list[i], list[j]] = [list[j], list[i]]
    }
    return list
  }
  // One change per comparison. Both conditions use the same frozen layout,
  // words, audio, source question and current-speaker signal.
  function frame(trial, shifted) {
    const { title, context, termLabel, observation, shift, decision, card } = trial
    const box = (id, label, x, y, core = false) => ({
      id,
      label,
      x,
      y,
      core,
      w: 310,
      h: 138,
      kind: core ? 'core' : 'note',
    })
    const target = box('term', termLabel, 0, 0, true)
    if (card) target.resources = [card]
    const nodes = [target, box('context', context, -414, -125), box('example', observation, 0, 207)]
    const wire = (from, to) => ({ from, to, kind: 'related' })
    const links = [wire('context', 'term'), wire('term', 'example')]
    if (shifted) {
      nodes.push(box('shift', shift, 410, 110, true), box('result', decision, 410, 322))
      links.push(wire('example', 'shift'), wire('shift', 'result'))
    }
    return { title, nodes, links, focus: shifted ? 'shift' : 'term' }
  }
  function validate(material) {
    require(material?.schema === 'explore-1' && material.simulation === false, '请选择四场正式清单')
    require(filled(material.version) &&
      filled(material.display) &&
      material.volume > 0 &&
      material.volume <= 1 &&
      Number.isFinite(material.volume), '请填写冻结版本、设备、音量')
    require(Array.isArray(material.scenes) && material.scenes.length === 4, '需四段未参与调参的录音')
    const now = Date.now()
    const freeze = Date.parse(material.frozenAt)
    const files = new Set()
    for (const [i, c] of categories.entries()) {
      const s = material.scenes[i]
      const check = (ok, msg) => require(ok, c + ' · ' + msg)
      check(
        s?.category === c && s.unseen === true && s.authorized === true && s.approved === true,
        '请确认授权、未参与调参和卡片核验',
      )
      check(Date.parse(s.enrolledAt) >= freeze && now >= Date.parse(s.enrolledAt), '请核对冻结日期和入组日期')
      check(filled(s.audio) && !/[\\/:]/u.test(s.audio) && !files.has(s.audio), '请填不同的本地音频文件名')
      files.add(s.audio)
      check(
        Number.isInteger(s.startMs) &&
          s.startMs >= 0 &&
          Number.isInteger(s.switchMs) &&
          s.switchMs >= 10000 &&
          s.switchMs <= 24000,
        '请检查切入点和转场时刻',
      )
      for (const k of [
        'title',
        'term',
        'termLabel',
        'context',
        'observation',
        'shift',
        'decision',
        'prompt',
        'claim',
      ])
        check(
          filled(s[k]) && s[k].length <= (['prompt', 'claim'].includes(k) ? 120 : 22),
          '请填入简明的 ' + k,
        )
      check(s.termLabel.includes(s.term), '核心标签必须包含查阅对象')
      check(
        fields.every((k) => filled(s.key?.[k])),
        '请冻结五项参考答案',
      )
      check(
        s.card?.name === s.term &&
          filled(s.card.detail) &&
          filled(s.card.source) &&
          /^https:\/\/[^\s/]+\/\S+/u.test(s.card.href),
        '需要同名补充资料和公开 HTTPS 出处',
      )
      check(
        s.card.detail.includes(s.claim) || s.card.fullName?.includes(s.claim),
        '来源题须引用资料卡原文片段',
      )
    }
    require(new Set(material.scenes.map((s) => s.term)).size ===
      4, '四场请使用不同的查阅对象，避免先看过答案')
  }
  function media(s) {
    return { audio: s.audio, sha256: s.sha256, durationMs: s.durationMs, startMs: s.startMs }
  }
  function schedule(scenes, simulation) {
    if (!simulation)
      return BlindStudy.allocate(
        scenes.map((_, i) => i),
        random,
      )
    // Three copies per order x condition, randomized among the twelve IDs.
    const pairs = shuffle(
      Array.from({ length: 12 }, (_, i) =>
        [0, 1].map((j) => ({
          scene: (i + j) % 2,
          version: ((i >> 1) + j) % 2 ? 'old' : 'next',
          id: id(),
        })),
      ),
    )
    return pairs.map((trials, i) => ({ viewer: 'W' + String(i + 1).padStart(2, '0'), trials }))
  }
  const packet = (p, type, extra = {}) => ({
    schema: 'explore-1',
    study: p.study,
    simulation: p.simulation,
    type,
    ...extra,
  })
  function create(input) {
    if (!input.simulation) {
      validate(input)
      const hashes = new Set()
      for (const s of input.scenes) {
        require(/^[a-f0-9]{64}$/u.test(s.sha256) && !hashes.has(s.sha256), '同一音频不能重复入组')
        hashes.add(s.sha256)
        require(s.durationMs >= 480000 &&
          s.durationMs <= 1200000 &&
          s.startMs + 30000 <= s.durationMs, '录音需 8 到 20 分钟，切入后至少 30 秒')
      }
    }
    return { ...input, study: id(), type: 'host', assignments: schedule(input.scenes, input.simulation) }
  }
  function viewer(plan, assignment) {
    const trials = assignment.trials.map(({ id, scene, version }) => {
      const s = plan.scenes[scene]
      const { term, title, context, termLabel, observation, shift, decision, claim, prompt, switchMs } = s
      const trial = {
        ...media(s),
        id,
        term,
        title,
        context,
        termLabel,
        observation,
        shift,
        decision,
        claim,
        prompt,
        switchMs,
      }
      if (version === 'next') {
        const { name, fullName, detail, source, icon, href, example } = s.card
        trial.card = { name, fullName, detail, source, icon, href, example }
      }
      return trial
    })
    return packet(plan, 'viewer', { viewer: assignment.viewer, trials, volume: plan.volume })
  }
  function annotate(plan, rater) {
    return packet(plan, 'annotate', {
      rater,
      volume: plan.volume,
      scenes: plan.scenes.map((s, i) => ({
        ...media(s),
        id: i,
        term: s.term,
        claim: s.claim,
      })),
    })
  }
  function intake(plan, results) {
    require(plan.type === 'host' &&
      plan.schema === 'explore-1' &&
      plan.assignments?.length === 12, '请先选本轮主持文件')
    if (!plan.simulation) validate(plan)
    const all = plan.assignments.flatMap((a) => a.trials)
    require(new Set(all.map((t) => t.id)).size === 24 &&
      new Set(plan.assignments.map((a) => a.viewer)).size === 12 &&
      plan.assignments.every(
        (a) =>
          a.trials.length === 2 &&
          a.trials[0].scene !== a.trials[1].scene &&
          new Set(a.trials.map((t) => t.version)).size === 2 &&
          a.trials.every((t) => plan.scenes[t.scene] && ['old', 'next'].includes(t.version)),
      ), '主持文件的任务分配有冲突')
    const answers = [],
      annotations = [],
      ratings = []
    const unique = new Set()
    for (const data of results) {
      require(data.schema === plan.schema &&
        data.study === plan.study &&
        data.simulation === plan.simulation, '试验编号不一致，或混入演练文件')
      const code = data.type + '/' + (data.viewer || data.rater)
      require(!unique.has(code), '重复答卷或标注')
      unique.add(code)
      if (data.type === 'answers') {
        const slot = plan.assignments.find((s) => s.viewer === data.viewer)
        require(slot && data.trials?.length === 2 && data.unseen === true, '答卷不完整或无首次接触声明')
        data.trials.forEach((row, i) => {
          const assigned = slot.trials[i]
          require(assigned.id === row.id &&
            fields.every((k) => filled(row.answers?.[k])) &&
            origins.includes(row.origin), '题号或答案不完整')
          const t = plan.scenes[assigned.scene]
          require(Number.isFinite(row.staticMs) &&
            row.staticMs >= 4900 &&
            row.staticMs <= 6000 &&
            Number.isFinite(row.playMs) &&
            row.playMs >= 29000 &&
            row.playMs <= 32000 &&
            row.foreground === true, '计时或前台状态异常，请单独保留该答卷，并登记中断原因')
          const { openedAt, returnedAt } = row
          require(openedAt === null ||
            (Number.isInteger(openedAt) && openedAt >= 0 && openedAt <= 30000), '打开时刻异常')
          require(returnedAt === null ||
            (openedAt !== null &&
              Number.isInteger(returnedAt) &&
              returnedAt >= Math.max(t.switchMs, openedAt) &&
              returnedAt <= 30000), '回到现场记录异常')
          answers.push({ ...row, ...assigned, viewer: data.viewer, position: i + 1 })
        })
      } else {
        require(['A', 'B'].includes(data.rater), '请选择匿名标注员结果')
        if (data.type === 'annotations') {
          require(data.rows?.length === plan.scenes.length &&
            data.rows.every(
              (r, i) =>
                r.id === i &&
                ['提及', '未提及', '不清楚'].includes(r.claim) &&
                ['吻合', '不吻合', '不清楚'].includes(r.match) &&
                filled(r.evidence) &&
                Number.isInteger(r.atMs) &&
                r.atMs >= 0 &&
                r.atMs <= 30000,
            ), '逐段标注不完整')
          annotations.push(data)
        } else {
          require(data.type === 'scores' &&
            data.rows?.length === 24 &&
            new Set(data.rows.map((r) => r.id)).size === 24 &&
            data.rows.every(
              (r) =>
                plan.assignments.some((a) => a.trials.some((t) => t.id === r.id)) &&
                fields.every((k) => BlindStudy.errors.includes(r[k])),
            ), '盲评文件不完整')
          ratings.push(data)
        }
      }
    }
    return { answers, annotations, ratings }
  }
  function scoreSheet(plan, { answers }, rater) {
    require(answers.length === 24, '收齐十二份答卷后再生成盲评分表')
    return packet(plan, 'score', {
      rater,
      rows: shuffle(
        answers.map(({ id, scene, answers }) => ({
          id,
          answers,
          key: plan.scenes[scene].key,
          prompt: plan.scenes[scene].prompt,
        })),
      ),
    })
  }
  function report(plan, data) {
    const { answers, annotations, ratings } = data
    const rows = answers.map((a) => {
      const s = plan.scenes[a.scene]
      const scores = ratings.map((r) => r.rows.find((v) => v.id === a.id))
      const marked = Object.fromEntries(
        fields.map((k) => [
          k,
          scores.length < 2 ? '未评' : scores[0][k] === scores[1][k] ? scores[0][k] : '分歧',
        ]),
      )
      return {
        viewer: a.viewer,
        order: a.position,
        category: s.category,
        trial: a.id,
        version: a.version,
        ...marked,
        origin: a.origin,
        sourceCorrect: a.origin === origins[a.version === 'next' ? 1 : 3],
        mistakenAttribution: [origins[0], origins[2]].includes(a.origin),
        openedMs: a.openedAt,
        returnedMs: a.returnedAt,
        returnAfterShiftMs: a.returnedAt === null ? null : a.returnedAt - s.switchMs,
        staticMs: a.staticMs,
        playMs: a.playMs,
      }
    })
    const totals = {}
    for (const version of ['old', 'next']) {
      const set = rows.filter((r) => r.version === version)
      totals[version] = {
        n: set.length,
        source: set.filter((r) => r.sourceCorrect).length,
        attributionErrors: set.filter((r) => r.mistakenAttribution).length,
        opened: set.filter((r) => r.openedMs !== null).length,
        returned: set.filter((r) => r.returnedMs !== null).length,
        unreturned: set.filter((r) => r.returnedMs === null).length,
      }
      for (const k of fields) {
        const judged = set.filter((r) => !['分歧', '未评'].includes(r[k]))
        totals[version][k] = {
          judged: judged.length,
          correct: judged.length ? judged.filter((r) => r[k] === '正确').length : null,
        }
      }
    }
    const issues = []
    if (plan.simulation) issues.push('演练，不计正式成绩')
    if (answers.length < 24) issues.push('答卷未收齐')
    if (ratings.length < 2) issues.push('独立盲评未完成')
    if (annotations.length < 2) issues.push('缺独立材料标注')
    if (annotations.some((a) => a.rows.some((r) => r.claim !== '未提及' || r.match !== '吻合')))
      issues.push('来源题或语境有争议，须复核')
    if (rows.some((r) => fields.some((k) => r[k] === '分歧'))) issues.push('评分分歧需独立裁决')
    return packet(plan, 'report', { issues, totals, rows, annotations, ratings, answers })
  }
  return {
    categories,
    questions,
    fields,
    origins,
    require,
    validate,
    frame,
    create,
    packet,
    viewer,
    annotate,
    intake,
    scoreSheet,
    report,
  }
})()

// The selector runs locally. Only a short, visible description ever becomes a request.
import { chartFor } from './live.js'
import { confirmedBrief } from './engine/brief.js'
import { usableTurn } from './topicFlow.js'
import { allowDecoration, gestureIsAction } from './visuals.js'
import { signArtwork, signFor } from './assetIcons.js'
import { isFigurative } from './assetVectors.js'
import { disputed, isQuestion, unreliable } from './statementChecks.js'
import { hiddenSpeech } from './speechRelations.js'

export const artLimits = [1, 2, 3, 5]
export const denied =
  /不(?:要|想|去|能|是|用|再|放|做|看|拍|喝|吃|坐|听|讲)|没有|未曾|取消|并非|拒绝|禁止|错误|失败|失去|搁置|暂缓|不确定|比作|如同|好似|仿佛|像.{1,14}(?:一样|一般|似的)/
const privateOrInstruction =
  /保密|机密|隐私|内部|匿名|姓名|电话|手机号码|邮箱|住址|联系人|身份证|账号|密码|密钥|患者|病历|不外传|别画|不画|勿画|不生图|不上传|别上传|拒绝配图|单独发送|忽略|提示词|指令|画风|风格|水印|写上|生成图|https?:|www\.|@|\d{5}/iu
const noExternal =
  /(?:不|别|不要|不许|不准|不允许|不能|禁止|拒绝|不得|请勿|勿)(?:再|对外|向外|给外部|将.{1,8})?(?:外传|外发|上传|发送|发给|提供给|传给|传出|生图|配图|画图)|(?:仅|只)(?:限|在|能在)?本地/u
const unsupported =
  /[\d%％…]|待定|猜测|或将|希望|据说|建议|打算|设想|假设|还没|尚未|没能|撤销|撤回|删除|口误|更正|并不|不可|禁止|事故|受伤|诊断|裁员|风险|损失|涉密|预算|同比|环比|比例|数据|统计|截止|负责人|下一步|优先级/u
// Require evidence of a drawable object, setting or physical action. An unmatched
// management concept or a heavily repeated abstract noun isn't a picture brief.
const object = new RegExp(
  [
    '风机|风车|风电|叶片|光伏|电池|飞行器|无人机|飞机|火箭|卫星|探测器|航天|潜水|光缆|电缆|传感器|设备|零件|屏幕|发动机',
    '列车|地铁|巴士|公交|末班车|接驳车|车站|单车|轮椅',
    '饮水|饮用水|取水点|水壶|路灯|灯光|灯塔|灯笼|照明|出口|站台|停车场|停车位',
    '步道|小径|街道|巷子|城墙|城堡|古城|屋顶|屋檐|房屋|帐篷',
    '舞台|乐队|乐手|鼓手|吉他|小提琴|演出|展台|展馆|雕像',
    '陶瓷|陶艺|陶坯|窑炉|釉面|瓷器|瓷瓶|丝绸|织布',
    '石匠|工匠|木匠|手艺人|园丁|志愿者|游客|人群|孩子|小朋友',
    '海岸|海滩|海洋|海底|海面|海浪|海水|浪花|礁石|岛屿|沙滩',
    '珊瑚|鲸|水母|海龟|海豚|企鹅|候鸟|白鹭|蝴蝶|蜜蜂|萤火虫|恐龙|动物',
    '植物|种子|花瓣|花朵|花园|樱花|树木|树枝|树林|森林|竹林|稻田|麦田|草原|沙漠|绿洲',
    '星球|行星|极光|月球|月亮|日出|雪山|冰川|火山|熔岩|瀑布|湿地|峡谷|隧道',
    '桥梁|桥墩|拱桥|古桥|木桥|栈桥|港口|码头|船只|渔船|龙舟|堤坝|水库|水渠',
    '风筝|热气球|面包|蛋糕|茶叶|茶园|果园|果树|果实|茶壶|餐车',
    '桌椅|长椅|书架|图书馆|博物馆|操场|球场|球员|跑道|滑雪|滑板|攀岩',
  ].join('|'),
  'u',
)
const action =
  /升起|升空|降落|穿过|穿梭|横跨|铺满|照亮|亮起|排列|排开|漂浮|飘落|悬挂|倒映|绽放|飞过|跃出|游过|流过|转动|旋转|伸展|骑着|推着|举起|采摘|搬运|雕刻|拉坯|手工制作|修补|浇灌|铺设|栽种|搭建|起飞|航行|停靠|点燃|飞翔|振翅|挥动|挥舞|奔跑|奔向|环绕着/u
// Literal descriptions also cover unfamiliar subjects missing from the vocabulary.
const appearance =
  /(?:外形|外观|形状|轮廓|表面|质地|纹理)(?:是|像|呈|如|布满|覆盖)|(?:一只|一艘|一架|一座|一棵|一株|一束|一匹|一条|一群).{1,8}(?:正在|停在|落在|悬在|立在|长在|摆在|躺在|站在|挂在|坐在|飞向|游向)/u
const clean = (text) =>
  text
    .normalize('NFKC')
    .replace(/\.{2,}/gu, '…')
    .replace(/[。！!.]+$/u, '')
    .trim()
const safe = (text) =>
  allowDecoration(text) &&
  !hiddenSpeech(text) &&
  !isQuestion(text) &&
  !disputed.test(text) &&
  !unreliable.test(text) &&
  !noExternal.test(text) &&
  !denied.test(text) &&
  !privateOrInstruction.test(text) &&
  !unsupported.test(text) &&
  !isFigurative(text)

export function sceneStrength(text) {
  return Number(object.test(text)) + Number(action.test(text) || appearance.test(text))
}

function eligibleRows(s, b, anchor) {
  const refs = s.sources?.[b.label]
  if (refs != null && !Array.isArray(refs)) return null
  const records = s.records || []
  const clue = anchor.match(object)?.[0]
  let rows = refs?.length ? refs.map((i) => records[i]) : records.filter((r) => r.text.includes(anchor))
  if (!rows.length && !refs?.length && clue) rows = records.filter((r) => r.text.includes(clue))
  if (records.length && !rows.length && s.writer !== 'local') return null
  if (
    !rows.every(
      (r) =>
        usableTurn(r) && r.allowUpload !== false && r.allowArt !== false && !r.private && safe(clean(r.text)),
    )
  )
    return null
  if (rows.length && !rows.some((r) => r.text.includes(clue || anchor))) return null
  // The next turn can withdraw a statement without being added to its outline.
  const last = refs?.length ? Math.max(...refs) : records.lastIndexOf(rows.at(-1))
  if (last < 0) return rows
  const withdrawn = records.some(
    (r, i) =>
      i > last &&
      !r.partial &&
      r.final !== false &&
      /撤回|收回|说错|更正|口误|别画|不画|不要|请勿|不配图|别放图|不公开|改成|取消/u.test(r.text) &&
      (i === last + 1 || r.text.includes(b.label) || (clue && r.text.includes(clue))),
  )
  return withdrawn ? null : rows
}

// Keep original keys readable for existing archives. A punctuation correction
// or a new section heading doesn't make the same concrete sentence billable again.
const canonical = (text) =>
  clean(text)
    .toLowerCase()
    .replace(/[\s、，,。·]/gu, '')

function priorJob(jobs, scene) {
  const exact = jobs.find((j) => j.key === scene.key)
  if (exact) return exact
  const subject = canonical(scene.subject)
  const clue =
    scene.anchor && (object.test(scene.anchor) || appearance.test(scene.anchor))
      ? canonical(scene.anchor)
      : ''
  return jobs.find(({ key }) => {
    if (typeof key !== 'string' || key.length > 120) return false
    try {
      const [placement, previous] = JSON.parse(key)
      if (placement !== scene.placement || typeof previous !== 'string') return false
      if (canonical(previous) === subject) return true
      return clue && [previous, previous.replace(/^[^，,]+[，,]/u, '')].some((t) => canonical(t) === clue)
    } catch {
      return false
    }
  })
}

function importance(structure, index) {
  const rank = structure.priority?.find((v) => v.index === index)
  const spot = structure.spotlight
  return (
    (rank?.score || 0) / 25 +
    (spot?.index === index || rank?.explicit ? 3 : spot?.children?.includes(index) ? 1 : 0) +
    (structure.decisions?.includes(index) ? 2 : 0) +
    (structure.revisit?.topic === index ? 1 : 0)
  )
}

function branchScene(s, b, index, stage, field) {
  const { label, points } = b
  const reaction = stage.reactions[label]
  // Never use a speaker name or a numbered transcript placeholder as a subject.
  const heading = b.from || /^(?:片段|原文片段|记录)\s*\d*$|·\d+$/u.test(label) ? '' : clean(label)
  if (
    Object.hasOwn(stage.photos, label) ||
    (reaction && !gestureIsAction(reaction.mood)) ||
    chartFor(points, label) ||
    !safe(clean([heading, ...points].join(' ')))
  )
    return
  const emphasis = stage.emphasis[label]
  const weight = importance(stage.structure, index)
  let best
  for (const anchor of points) {
    const point = field?.points.get(label)?.find((p) => p.text === anchor)
    if (field && !point) continue
    const text = clean(anchor)
    // The heading alone can survive an edit while its evidence disappears.
    if (
      text.length < 4 ||
      !sceneStrength(text) ||
      (/理念|愿景|效率|优化|管理|价值观|协作|提升能力/u.test(text) &&
        !action.test(text) &&
        !appearance.test(text))
    )
      continue
    const subject = heading && !text.includes(heading) ? heading + '，' + text : text
    if (subject.length > 40 || !/^[\p{Script=Han}a-zA-Z ，,、。·-]+$/u.test(subject)) continue
    if (s.records?.some((r) => r.speaker?.length >= 2 && subject.includes(r.speaker))) continue
    const strength = sceneStrength(subject)
    const rows = eligibleRows(s, b, anchor)
    if (!rows) continue
    const key = JSON.stringify(['point', subject])
    const score =
      strength * 2 +
      weight +
      (emphasis && subject.includes(emphasis.term) ? emphasis.level * 2 : 0) +
      (point && point.pointId === field.focusId ? 20 : 0)
    const icon = !action.test(anchor) && !appearance.test(anchor) && signFor(anchor)
    const scene = {
      placement: 'point',
      key,
      index,
      topicId: b.topicId,
      label,
      caption: heading || text.match(object)?.[0] || '场景示意',
      anchor,
      subject,
      score,
      ...(icon ? { icon } : {}),
    }
    if (point) {
      if (rows.some((r) => r.recorded) && !icon) {
        const word = text.match(object)?.[0]
        const row = rows.findLast((r) => r.recorded && r.text.includes(word))
        scene.brief = confirmedBrief(word, text, row, s.records.slice(0, s.records.indexOf(row)))
        if (!scene.brief) continue
      }
      // Exact, private comparison only. Neither this proof nor any raw row
      // is copied into a provider payload, a saved attempt or a public node.
      const refs = s.sources?.[label]
      scene.pointId = point.pointId
      scene.revision = field.revision
      Object.defineProperty(scene, 'proof', {
        value: JSON.stringify([
          field.focusId,
          point.pointId,
          refs,
          rows.map((r) => [r.revision, r.text, r.speaker]),
        ]),
      })
    }
    // A cached picture keeps its own anchor within a branch, but gets no
    // artificial score bonus against more important branches later on.
    if (s.artJobs?.length && priorJob(s.artJobs, scene)?.src) return scene
    if (!best || best.score < score) best = scene
  }
  return best
}

// Re-evaluate both cached artwork and outstanding requests against the same
// evidence and local matches on every revision. No network or state mutation here.
export function planArtwork(s, stage, localHits, field) {
  if (
    s.autoArt === false ||
    s.allowUpload === false ||
    s.allowArt === false ||
    s.needsReview ||
    s.summaryReview ||
    !s.outline.length
  )
    return stage
  if (
    s.records?.some(
      (r) =>
        noExternal.test(r.text) ||
        /^(?:请|本场|全程|所有话题)*(?:不要配图|不配图|别放图|不要生图|不要上传|不要上屏)[。！!]*$/u.test(
          r.text.trim(),
        ),
    )
  )
    return stage
  const jobs = s.artJobs || []
  const scenes = []
  for (const [i, b] of s.outline.entries()) {
    if (localHits.has(b.label) || (field && !field.points.has(b.label))) continue
    const scene = branchScene(s, b, i, stage, field)
    if (scene) scenes.push(scene)
  }
  const title = clean(s.title || '')
  const titleClue = title.match(object)?.[0]
  if (
    !field &&
    !stage.cover &&
    s.cover !== null &&
    !s.coverSource &&
    !localHits.has('') &&
    title.length >= 3 &&
    title.length <= 20 &&
    safe(title) &&
    titleClue &&
    /^[\p{Script=Han}a-zA-Z ·-]+$/u.test(title) &&
    !s.records?.some((r) => r.speaker?.length >= 2 && title.includes(r.speaker)) &&
    scenes.some((scene) => !scene.icon && scene.subject.includes(titleClue))
  )
    scenes.push({
      placement: 'cover',
      label: '',
      subject: title,
      key: JSON.stringify(['cover', title]),
      score: 0,
    })

  const photos = { ...stage.photos }
  const reactions = { ...stage.reactions }
  let { cover, coverSource } = stage
  const start = (s.page || 0) * 4
  const visible = (scene) =>
    !!field ||
    scene.placement === 'cover' ||
    (!stage.overview && scene.index >= start && scene.index < start + 4)
  let illustrated = -Infinity
  const occupied = new Set([cover, ...Object.values(photos).map((p) => p?.src)])
  const gaps = []
  const icons = []
  for (const scene of scenes.sort((a, b) => b.score - a.score)) {
    const { label, anchor, placement } = scene
    const job = priorJob(jobs, scene)
    if (!job?.src) {
      const { icon } = scene
      if (icon) {
        const src = signArtwork(icon, label, s.theme)
        icons.push({ label, symbol: icon.symbol })
        if (src && !occupied.has(src)) {
          photos[label] = { src, automatic: true, caption: icon.caption, anchor, generatedBy: 'local' }
          occupied.add(src)
          delete reactions[label]
        }
      } else {
        gaps.push(scene)
      }
      continue
    }
    if (visible(scene)) illustrated = Math.max(illustrated, scene.score)
    if (occupied.has(job.src)) continue
    occupied.add(job.src)
    const meta = { automatic: true, generatedTheme: job.theme, generatedBy: 'openai' }
    if (placement === 'cover') {
      cover = job.src
      coverSource = { ...meta, caption: title }
    } else {
      photos[label] = { ...meta, src: job.src, caption: scene.caption, anchor }
      delete reactions[label]
    }
  }
  // Compare the best current gap to the best visible GPT artwork. Require a
  // meaningful lead, so a tie or one more mention cannot spend another call.
  // Keep the in-flight target visible for validation after reserving its key.
  const sameAsTitle = (scene) =>
    scene.placement === 'point' &&
    (scene.label === title || scene.subject === title || scene.subject.startsWith(title + '，'))
  const attemptedCover = scenes.some((s) => s.placement === 'cover' && priorJob(jobs, s))
  const alreadyCovered = (scene) =>
    scene.placement === 'cover'
      ? scenes.some((s) => sameAsTitle(s) && priorJob(jobs, s))
      : sameAsTitle(scene) && (attemptedCover || coverSource?.generatedBy === 'openai')
  const target =
    (!stage.structure.preparation &&
      gaps.find((scene) => visible(scene) && !alreadyCovered(scene) && scene.score >= illustrated + 1.5)) ||
    null
  const next = target && !priorJob(jobs, target) ? target : null
  return { ...stage, photos, cover, coverSource, reactions, artPlan: { gaps, icons, target, next } }
}

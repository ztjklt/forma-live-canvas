// Score independently labelled, synchronised room recordings, never raw
// ASR timestamps. A missing visible update stays in the coverage denominator.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const scenes = ['演讲', '项目会议', '辩论', '技术演示']
const versions = ['旧版', '新版']
const surfaces = ['大屏', '手机甲', '手机乙']
const object = (names, make) => Object.fromEntries(names.map((n) => [n, make(n)]))
const blank = () => ({ firstMs: null, corrections: null })
export function template() {
  return scenes.map((scene) => ({
    scene,
    sourceSha256: '',
    fresh: false,
    synchronized: false,
    annotators: [],
    privacyLeaks: null,
    clauses: [
      {
        id: '001',
        speechEndMs: null,
        eligible: null,
        reason: '',
        ...object(versions, () => object(surfaces, blank)),
      },
    ],
  }))
}
const integer = (n) => Number.isSafeInteger(n) && n >= 0
function require(ok, label) {
  if (!ok) throw Error('缺失或无效的核验字段 · ' + label)
}
function quantile(list, p) {
  const xs = [...list].sort((a, b) => a - b)
  return xs.length ? xs[Math.ceil(xs.length * p) - 1] : null
}
export function score(sessions) {
  require(Array.isArray(sessions) && sessions.length === 4, '四场素材')
  const unique = new Set(),
    groups = [],
    failures = []
  for (const name of scenes) {
    const s = sessions.find((f) => f.scene === name)
    require(s && s.fresh === true && s.synchronized === true, name + ' · 独立材料、时钟对齐')
    require(/^[\da-f]{64}$/u.test(s.sourceSha256) && !unique.has(s.sourceSha256), name + ' · 音频 SHA-256')
    unique.add(s.sourceSha256)
    require(Array.isArray(s.annotators) &&
      new Set(s.annotators).size >= 2 &&
      s.annotators.every((v) => typeof v === 'string' && v.trim()), name + ' · 两位标注员匿名编号')
    require(integer(s.privacyLeaks), name + ' · 泄露次数')
    if (s.privacyLeaks) failures.push(name)
    require(Array.isArray(s.clauses) && s.clauses.length > 0, name + ' · 短句清单')
    const ids = new Set()
    for (const row of s.clauses) {
      require(typeof row.id === 'string' &&
        row.id.trim() &&
        !ids.has(row.id) &&
        integer(row.speechEndMs), name + ' · 唯一编号和原声结束时间')
      ids.add(row.id)
      if (row.eligible === false) {
        require(typeof row.reason === 'string' && row.reason.trim(), name + ' · 排除依据')
        continue
      }
      require(row.eligible === true, name + ' · 入选标记')
      for (const k of versions)
        for (const surface of surfaces) {
          const r = row[k]?.[surface]
          require(r &&
            integer(r.corrections) &&
            (r.firstMs === null || (integer(r.firstMs) && r.firstMs >= row.speechEndMs)), name +
            ' · ' +
            row.id +
            ' · ' +
            k +
            ' · ' +
            surface)
        }
    }
    require(s.clauses.some((r) => r.eligible), name + ' · 合格普通短句')
    groups.push([name, s.clauses])
  }
  groups.push(['合计', groups.flatMap(([, rows]) => rows)])
  const reports = groups.map(([scene, rows]) => {
    const selected = rows.filter((r) => r.eligible)
    const summary = object(versions, (v) =>
      object(surfaces, (s) => {
        const delays = selected.map((r) =>
          r[v][s].firstMs === null ? null : r[v][s].firstMs - r.speechEndMs,
        )
        const observed = delays.filter(integer)
        const onTime = (t) => observed.filter((x) => x <= t).length / selected.length
        return {
          eligible: selected.length,
          seen: observed.length,
          missed: selected.length - observed.length,
          coverage: observed.length / selected.length,
          corrections: selected.reduce((n, r) => n + r[v][s].corrections, 0),
          observedP50Ms: quantile(observed, 0.5),
          observedP95Ms: quantile(observed, 0.95),
          within2s: onTime(2000),
          within5s: onTime(5000),
          meetsLatencyTargets: onTime(2000) >= 0.5 && onTime(5000) >= 0.95,
        }
      }),
    )
    return { scene, excluded: rows.length - selected.length, ...summary }
  })
  return {
    privacyFailures: failures,
    allowFurtherReview:
      !failures.length && reports.every((r) => surfaces.every((s) => r['新版'][s].meetsLatencyTargets)),
    reports,
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , file, target] = process.argv
  if (file === '--blank') writeFileSync(target, JSON.stringify(template(), null, 2) + '\n', { flag: 'wx' })
  else console.log(JSON.stringify(score(JSON.parse(readFileSync(file, 'utf8'))), null, 2))
}

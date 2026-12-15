const by = (id) => document.getElementById(id)
const fields = {
  name: '对象',
  cat: '分组',
  evidence: '证据类型',
  kind: '形式',
  structure: '如何形成',
  control: '控场与修订',
  view: '观众端',
  after: '会后与数据',
  fee: '定价或额度',
  probe: '建议复测',
}
function tidy(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
const anchors = (p) =>
  `<div class="refs">${p.refs.map((r) => `<a target="_blank" rel="noreferrer" href="${tidy(r.url)}">${tidy(r.label)}</a>`).join('')}</div>`
const picks = new Set()
let filtered = []
function sheet() {
  const target = location.hash.slice(1),
    tab = ['matrix', 'cost'].includes(target) ? target : 'report'
  for (const p of ['matrix', 'cost', 'report']) by(p).hidden = tab !== p
  document.querySelectorAll('[data-tab]').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab))
  document
    .querySelectorAll('aside a')
    .forEach((a) => a.classList.toggle('active', a.hash === (location.hash || '#s01')))
  if (tab === 'report' && /^s\d\d$/.test(target) && by(target)) by(target).scrollIntoView()
  else window.scrollTo(0, 0)
}
window.addEventListener('hashchange', sheet)
by('print').onclick = () => window.print()
function pick() {
  by('count').textContent = `${filtered.length} / 32 项　·　已选 ${picks.size} / 4`
  by('compare').disabled = picks.size < 1
  by('clearPick').hidden = !picks.size
  by('csv').disabled = !filtered.length
  document.querySelectorAll('[data-pick]').forEach((input) => {
    input.checked = picks.has(+input.dataset.pick)
    input.disabled = !input.checked && picks.size >= 4
    input.closest('tr').classList.toggle('picked', input.checked)
  })
}
function render() {
  const cat = by('cat').value,
    search = by('q').value.toLowerCase().trim(),
    tag = by('tag').value
  filtered = items.filter(
    (p) =>
      (!cat || p.cat === cat) &&
      (!tag || p.tags.some((t) => t.includes(tag))) &&
      (!search || Object.keys(fields).some((k) => p[k].toLowerCase().includes(search))),
  )
  by('tgrid').innerHTML = filtered.length
    ? `<div class="wide"><table><thead><tr><th>选</th><th>对象</th><th>核心动作</th><th>观众看什么</th><th>定价或额度</th></tr></thead><tbody>${filtered
        .map(
          (p) => `<tr>
 <td><input type="checkbox" data-pick="${p.id}" aria-label="选择${tidy(p.name)}"></td>
 <td><button class="detail" data-item="${p.id}">${tidy(p.name)} ↗</button><small>${p.cat} · ${p.evidence}</small></td>
 <td><b>${p.kind}</b><br>${tidy(p.structure)}</td><td>${tidy(p.view)}</td><td>${tidy(p.fee)}</td></tr>`,
        )
        .join('')}</tbody></table></div>`
    : '<p class="note">没有匹配项。请减少筛选条件或重置。</p>'
  pick()
}
const own = {
  name: '织语 · 本机版',
  cat: '产品基线',
  evidence: '本地摘录复跑、项目实录与 62 项测试',
  kind: '中文现场画布、独立投影',
  structure: '语音定稿、要点提炼与依据检查后更新话题和关系。可回到旧题。实时画布为可选能力。',
  control:
    '讲者端可预览、锁定、单次送出或黑屏。自动与手动模式分开。书展案例中离线摘录漏了撤回，需验证正式收音。',
  view: '开启分享后，可信局域网内扫码只读，独立缩放、回看和回到现场。HTTP、最多 100 个连接、2 小时。投稿另限 20 台。',
  after: '画布本地存档、全景图、演示卡回放。录制演示卡不含原声。公开图与完整原稿分开。',
  fee: '未设公开售价。历史 920 秒混合模型文本费约 ¥0.30 至 ¥2.94，另计语音、图片、部署和驻场。',
  probe: '同一音轨测更正、旧值过期、手机保位、当前结论和个人回看。优先验证主持人能否独立完成。',
  refs: [],
}
let chosenIds = []
function details(chosen) {
  chosenIds = chosen
  const list = chosen.map((n) => items[n - 1])
  if (by('withOwn').checked) list.unshift(own)
  by('dtitle').textContent = list.length > 1 ? '并排对照' : '产品档案'
  by('content').innerHTML =
    `<div class="wide"><table style="min-width:${list.length * 216 + 108}px"><thead><tr><th>查看维度</th>${list.map((p) => `<th>${tidy(p.name)}</th>`).join('')}</tr></thead><tbody>${Object.entries(
      fields,
    )
      .slice(1)
      .map(
        ([key, label]) => `<tr><td>${label}</td>${list.map((p) => `<td>${tidy(p[key])}</td>`).join('')}</tr>`,
      )
      .join(
        '',
      )}<tr><td>原始资料</td>${list.map((p) => `<td>${p === own ? '<button class="detail" id="ownLink">报告第 07 页 ↗</button>' : anchors(p)}</td>`).join('')}</tr></tbody></table></div>`
  if (by('ownLink'))
    by('ownLink').onclick = () => {
      by('details').close()
      location.hash = 's07'
    }
  if (!by('details').open) by('details').showModal()
  by('content').querySelector('.wide').scrollTop = 0
}
by('tgrid').onchange = (ev) => {
  const n = +ev.target.dataset.pick
  if (n) {
    if (ev.target.checked) picks.add(n)
    else picks.delete(n)
    pick()
  }
}
by('tgrid').onclick = (ev) => {
  const n = +ev.target.dataset.item
  if (n) details([n])
}
by('withOwn').onchange = () => details(chosenIds)
by('close').onclick = () => by('details').close()
by('compare').onclick = () => details([...picks])
by('clearPick').onclick = () => {
  picks.clear()
  pick()
}
by('clear').onclick = () => {
  for (const k of ['q', 'tag', 'cat']) by(k).value = ''
  picks.clear()
  render()
}
for (const k of ['q', 'tag', 'cat']) by(k).oninput = render
by('csv').onclick = () => {
  const header = [...Object.values(fields), '出处链接', '查阅日期']
  const csv = [
    header,
    ...filtered.map((p) => [
      ...Object.keys(fields).map((k) => p[k]),
      p.refs.map((r) => r.label + ' ' + r.url).join('\n'),
      '2026-12-15',
    ]),
  ]
    .map((row) => row.map((s) => '"' + s.replaceAll('"', '""') + '"').join(','))
    .join('\r\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = '织语竞品对照-' + filtered.length + '项.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
const params = Array.from(document.querySelectorAll('#cost input'))
const ceil = Math.ceil
const money = (v) => Number(v.toFixed(2)).toLocaleString('en-US', { maximumFractionDigits: 2 })
function calculate() {
  if (!params.every((p) => p.value !== '' && p.checkValidity())) {
    by('total').textContent = '请输入有效整数。场次 1–24，时长 1–180，人数 1–100，组数 1–12。'
    by('est').innerHTML = ''
    return
  }
  const [n, t, h, g] = params.map((p) => +p.value),
    mins = n * t
  const pts = Math.max(0, mins - n * 5) * 15
  const plans = [
    ['每日免费', 0, 0],
    ['Starter Pass 一次包', 500, 5],
    ['Spark 月付', 1200, 9],
    ['Story 月付', 3600, 24],
    ['Studio 月付', 10000, 59],
  ]
  const tv = plans.find((p) => p[1] >= pts)
  const wp =
    mins <= 15
      ? '免费档'
      : mins <= 100
        ? 'Pro £4.99'
        : mins <= 1200
          ? 'Meetings £12.99'
          : `Meetings 加 ${ceil((mins - 1200) / 60)} 份 60 分钟包，£${money(12.99 + ceil((mins - 1200) / 60) * 3.99)}`
  const credit = ceil((t * 60) / 36) * g + 20 * g * 2 + 30 * g
  const rows = [
    [
      1,
      `${pts.toLocaleString()} 点 · Live Sketch`,
      tv ? `${tv[0]}　$${tv[2]}` : '超过所列最大单档，请核加购',
      `每天 5 分钟免费，超出每分钟 15 点。仅比较单档，不计结转或叠加。`,
    ],
    [
      2,
      `${mins} 分钟 · 当月语音`,
      wp,
      `免费 15，Pro 100，Meetings 1,200。超出按 £3.99 / 60 分钟加购。未优化小额补足。`,
    ],
  ]
  let desc
  if (h > 30) desc = '超过 Team 房间上限，须询价'
  else if (h <= 2 && mins <= 30) desc = '免费档'
  else {
    const pro = h <= 10,
      base = pro ? 20 : 45,
      quota = pro ? 180 : 450
    const packs = []
    for (let a = 0; a <= 4; a++)
      for (let b = 0; a + b <= 4; b++)
        if (quota + a * 90 + b * 240 >= mins) packs.push([base + a * 10 + b * 25, a, b])
    const best = packs.sort((a, b) => a[0] - b[0])[0]
    desc = best
      ? `${pro ? 'Pro' : 'Team 三席'} $${best[0]}${best[1] ? ' · 90 分钟包 × ' + best[1] : ''}${best[2] ? ' · 240 分钟包 × ' + best[2] : ''}`
      : '已超示例档和四次加包，请核扩席'
  }
  rows.push(
    [
      5,
      `${h} 人 · ${mins} 分钟`,
      desc,
      'Pro 含 180 分钟，10 人内。Team 3 席含 450 分钟，30 人内。月付加包每 90 分钟 $10、240 分钟 $25，限四次。未用新人优惠。',
    ],
    [
      9,
      `${g} 组 · ${n * credit} 点`,
      `税前 ${money(n * credit * 3)} 日元`,
      `每组每场连续录制，36 秒一档向上取整。另计 20 条详情或要点、1 张组图，无全体图或翻译。预存门槛 1 万日元。`,
    ],
  )
  by('total').textContent = `单路每月 ${mins} 分钟　 /　多组总计 ${mins * g} 分钟`
  by('est').innerHTML =
    `<div class="estimate">${rows.map(([id, amount, cost, rule]) => `<article><small>${items[id - 1].name}　 /　${amount}</small><h2>${tidy(cost)}</h2><p>${rule}</p>${anchors(items[id - 1])}</article>`).join('')}</div>`
}
params.forEach((p) => (p.oninput = calculate))
by('default').onclick = () => {
  params.forEach((p) => (p.value = p.defaultValue))
  calculate()
}
render()
calculate()
sheet()

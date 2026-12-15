import React, { memo } from 'react'
import { FieldScene } from './FieldScene.jsx'
import {
  BookOpen,
  Factory,
  Waves,
  UsersRound,
  MessagesSquare,
  AudioLines,
  Scale,
  Banknote,
  FlaskConical,
  BusFront,
  BrainCircuit,
  Leaf,
  Landmark,
  Lightbulb,
  CloudSun,
  Boxes,
  Route,
  MapPin,
  Milestone,
  FileText,
  Clock3,
  Layers3,
  CircleHelp,
  ChartNoAxesCombined,
  BadgeCheck,
  Stethoscope,
  Handshake,
  Palette,
  Bike,
  Globe2,
  Code2,
  Camera,
} from 'lucide-react'

// Deliberately generic subject marks. They use only published labels. No
// place, institution, time code or local event is mapped to a particular sign.
// Icons signal a category, never the likeness of a site or a real photograph.
const library = [
  [/学科|教师|大学|学校|课堂|教学|学生|课本|教育|教材|读书|图书|学习/, BookOpen],
  [/数字化|编程|计算机|软件|代码|数据结构|网站|云端/, Code2],
  [/气候|温度|天气|气象|大气|降雨/, CloudSun],
  [/海洋|海岸|海边|河流|湖泊|河道|湿地|港口|水域|江河|滨水|流域|水系|水资源|海域|填海|海滩/, Waves],
  [/花草|森林|生态|生物|动植物|农业|保护区|自然|环保|绿化|植物|树木|绿地|林业/, Leaf],
  [/旅游|运动|骑行|健身|体育|跑步|球赛/, Bike],
  [/合同|法律|法规|条例|制度|公正|正义|权利|法案|司法/, Scale],
  [/成本|经济|财务|利润|投资|支出|货币|金额|经费|企业|银行|预算|销售/, Banknote],
  [/测量|实验|科学|化学|研究院|物理|技术|实验室/, FlaskConical],
  [/模型|算法|认知|人工智能|神经|大脑|思维|机器学习/, BrainCircuit],
  [/门诊|医学|医疗|健康|临床|患者|医院|疾病|营养/, Stethoscope],
  [/工厂|厂房|制造|生产线|工业|能源|产业/, Factory],
  [/交通|地铁|高铁|公路|公交|线路|列车|铁路|轨道|机场|高速/, BusFront],
  [/建筑|城市|市区|文化|博物馆|拆迁|街区|旧城|古城|街道|遗址|纪念馆|文物|场馆|村庄|楼房|城乡|市政/, Landmark],
  [/群众|公众|家庭|团队|居民|社区|市民|人才|青年|志愿者|人群|观众|用户/, UsersRound],
  [/访谈|沟通|反馈|讨论|交流|协商|征询|听证|发言|意见|交互/, MessagesSquare],
  [/国际|海外|全球|世界|跨国|地球|宇宙/, Globe2],
  [/摄影|影像|电影|照片|录制|录像/, Camera],
  [/绘画|艺术|创意|设计|色彩|图案/, Palette],
  [/时间|期限|年限|时效|耗时|延迟|周期|时长|进度/, Clock3],
  [/增长|减少|比例|统计|趋势|比率|数据分析/, ChartNoAxesCombined],
  [/录音|声音|语音|音频|音响|音乐|演唱/, AudioLines],
  [/举措|方案|步骤|过程|流程|路线|计划|策略|渠道|方法|途径/, Route],
  [/报告|新闻|文章|文件|标准|规范|公示|公告|申请|审批|政策/, FileText],
  [/协议|共同|合作|联合|承诺/, Handshake],
  [/成果|完成|发布|结果|通过|验收/, BadgeCheck],
  [/案例|地点|位置|地区|所在/, MapPin],
  [/什么|怎么|如何|为什么|是否|吗|？|问题|疑问/, CircleHelp],
  [/关键|要点|重点|价值|影响/, Lightbulb],
]
const genres = {
  case: MapPin,
  method: Route,
  action: Milestone,
  question: CircleHelp,
  subject: Layers3,
  aside: Boxes,
}
const scenes = new Map([
  [Waves, 'shore'],
  [Leaf, 'green'],
  [Factory, 'work'],
  [BusFront, 'travel'],
  [Landmark, 'city'],
  [BookOpen, 'study'],
  [UsersRound, 'meeting'],
  [MessagesSquare, 'meeting'],
  [Handshake, 'meeting'],
  [Code2, 'desktop'],
  [FileText, 'study'],
])

// Keep a primary motif stable. If another area would repeat it, use
// a second subject attested by that area's own public captions.
export function districtIllustrations(branches) {
  const used = new Set(),
    icons = new Map()
  for (const b of branches) {
    const matches = (text) => library.filter(([re]) => re.test(text)).map(([, icon]) => icon)
    const source = b.groups.flatMap((g) => [g.label, ...g.items.map((p) => p.text)]).join(' ')
    const options = [...new Set([...matches(b.label), ...matches(source)])]
    const first = options[0]
    if (!first) continue
    const pick = options.find((icon) => !used.has(scenes.get(icon) || icon)) || first
    used.add(scenes.get(pick) || pick)
    icons.set(b.id, pick)
  }
  return icons
}
export const FieldGlyph = memo(function FieldGlyph({ title, kind, context, preferred }) {
  const Icon =
    preferred ||
    library.find(([re]) => re.test(title))?.[1] ||
    library.find(([re]) => re.test(context))?.[1] ||
    genres[kind] ||
    Layers3
  const scene = scenes.get(Icon)
  if (scene)
    return (
      <span className="field-print field-panorama" aria-hidden="true">
        <FieldScene scene={scene} />
      </span>
    )
  return (
    <span className="field-print" aria-hidden="true">
      <svg viewBox="0 0 210 126" fill="none">
        <circle cx="105" cy="65" r="55" fill="currentColor" opacity=".068" />
        <path d="M25 83 Q60 53 108 78 T189 70 L182 105 Q104 118 30 100Z" fill="currentColor" opacity=".08" />
        <circle cx="144" cy="34" r="15" fill="var(--print-accent)" opacity=".86" />
        <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity=".56">
          <path d="M11 103H200 M48 110H70 M78 110H168 M105 117H149 M25 95H45 M157 95H190 M159 57H183 M25 43H54 M39 36H58" />
        </g>
        <path
          d="M33 85 Q26 72 38 63 Q49 76 39 90L38 102H36Z M52 94 Q42 79 56 75Q65 86 56 95L55 103H53Z M178 96Q188 83 177 74Q164 83 174 94L174 103H176Z"
          fill="currentColor"
          opacity=".6"
        />
      </svg>
      <Icon strokeWidth={1.35} className="field-print-symbol" />
    </span>
  )
})

// A small sparse concept space shared by the offline shelf and live matcher.
// A dimension represents one concrete subject. Words that often co-occur
// (coffee + laptop, a city + bike) deliberately do not share a dimension.
const concepts = {
  sailing: /帆船|船帆|扬帆|风帆|航海|远航|远洋航行|起帆|海上航行|乘风破浪的船|\bsail(?:boat|ing)\b/iu,
  cycling: /自行车|脚踏车|单车|骑车|骑行|骑游|踩单车|\b(?:cycling|bicycle|bike)\b/iu,
  coffee: /咖啡|浓缩拿铁|拿铁|卡布奇诺|卡布其诺|摩卡壶|意式浓缩|\b(?:coffee|espresso|latte|cappuccino)\b/iu,
  rail: /铁路|铁轨|火车|蒸汽机车|铁道|高铁列车|动车组|高速列车|绿皮车|\b(?:railroad|railway|train)\b/iu,
  lab: /实验室|研究室|化学实验|试管|显微镜|实验台|培养皿|\b(?:laboratory|microscope)\b/iu,
  market: /市集|夜市|集市|市集摊位|摆摊|小摊|赶集|跳蚤市场|赶大集|创意集市|\bflea market\b/iu,
  music: /音乐会|演奏|音乐节|交响乐|弦乐|独奏会|管弦乐|音乐厅|钢琴|提琴|乐团|\b(?:concert|recital)\b/iu,
  recording: /话筒|麦克风|播客|录音设备|录音棚|电台|广播室|录音间|\b(?:podcast|microphone)\b/iu,
  film: /电影|胶片|影片|纪录片|电影院|银幕|影院|放映机|电影节|\b(?:cinema|film)\b/iu,
  camera: /照相机|相机|摄影师|拍照|摄影|单反|微单|\b(?:photography|camera)\b/iu,
  cat: /猫咪|宠物猫|小猫|橘猫|狸花猫|布偶猫|家猫|猫科宠物|\b(?:cat|kitten)\b/iu,
  planting: /种植|树苗|幼苗|发芽|新芽|萌芽|破土而出|栽树|植树|育苗|\bseedling\b/iu,
  stars: /望远镜|观星|天文|星空|星系|银河系|星云|繁星|星河|\b(?:telescope|stargazing)\b/iu,
  delivery: /快递|寄件|快件|包裹|物流|配送员|送货|快递箱|\b(?:parcel|courier)\b/iu,
  production: /流水线|机械臂|生产线|制造车间|装配线|厂房|生产车间|自动化车间|\bassembly line\b/iu,
  running: /跑步|晨跑|夜跑|长跑|慢跑|马拉松|田径|\b(?:jogging|marathon)\b/iu,
  reading: /读书|阅读|翻书|翻开书本|看书|书页|书籍|读物|\breading\b/iu,
  conversation: /访谈|受访者|接受采访|对谈|专访|采访|面对面交谈|\binterview\b/iu,
  river: /江边|河边|河岸|江畔|河畔|沿河|江岸|滨河|滨江|河堤|\briverbank\b/iu,
  turbine: /风机|风力涡轮机|风力发电机|风电机组|\bwind turbine\b/iu,
  solar: /光伏板|太阳能电池板|太阳能板|光伏组件|\bsolar panel\b/iu,
  lantern: /灯笼|花灯|宫灯|灯会|\blantern\b/iu,
  publicTransport: /巴士|公交车|公共汽车|公交大巴|接驳车|\b(?:shuttle|bus)\b/iu,
  wheelchair: /轮椅|\bwheelchair\b/iu,
  lighthouse: /灯塔|航标灯塔|\blighthouse\b/iu,
  bridge: /拱桥|石桥|桥梁|大桥|高架桥|\bbridge\b/iu,
  ceramics: /陶瓷|陶艺|陶坯|拉坯|陶器|制陶|\b(?:ceramics|pottery)\b/iu,
  aurora: /北极光|南极光|极光|\baurora\b/iu,
  drone: /航拍机|无人机|无人飞行器|\bdrone\b/iu,
}
const dimensions = Object.entries(concepts)
const normalized = (s) => s.normalize('NFKC').toLowerCase()
const metaphor =
  /(?:企业|业务|产品|品牌|资本|公司|市场|游戏|团队|技术)(?:的|全球|集体|布局|加速|成功)?(?:出海|远航|扬帆)|扬帆起航的(?:公司|梦想)|人生的马拉松|代码的海洋|思想的火花|梦想的种子|萌芽阶段|概念验证|火车头作用|比如说|打个比方|好比|就像/u

// Preserve field weights without counting the same synonym twice.
export function topicVector(...fields) {
  const vector = new Map()
  for (const [text, weight] of fields) {
    if (!text) continue
    const value = normalized(text)
    if (metaphor.test(value)) continue
    for (const [concept, pattern] of dimensions) {
      if (pattern.test(value)) vector.set(concept, Math.max(vector.get(concept) || 0, weight))
    }
  }
  return vector
}

const vectors = new WeakMap()
export function assetVector(asset) {
  const terms = asset.tags.join(' ')
  const signature = terms + '\n' + asset.caption
  const existing = vectors.get(asset)
  if (existing?.signature === signature) return existing.vector
  // A setting only present in the caption (河畔 in 河畔骑行) is weak
  // evidence compared with the tags chosen for the subject.
  const vector = topicVector([terms, 1], [asset.caption, 0.5])
  vectors.set(asset, { signature, vector })
  return vector
}

export function cosine(a, b) {
  if (!a.size || !b.size) return 0
  let dot = 0,
    left = 0,
    right = 0
  for (const [key, weight] of a) {
    dot += weight * (b.get(key) || 0)
    left += weight * weight
  }
  if (!dot) return 0
  for (const weight of b.values()) right += weight * weight
  return dot / Math.sqrt(left * right)
}

export function isFigurative(value) {
  return metaphor.test(value)
}

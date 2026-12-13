import { specimen, options, ranges, format, validateStyle } from './visualSystem.js'
export function designPrompt(intent = '', seed = specimen) {
  return [
    '为「织语 VoxWeave」设计一套可以直接导入的中文实时演示视觉系统。请用深度推理完成内部推敲、对比与自检，最后只输出一个合法 JSON 对象，不要展示推理过程、Markdown、注释或代码。',
    '希望的方向为 ' +
      (intent.trim() || '基于示例重新设计，兼顾中文访谈、辩论和大会演讲。') +
      '。把需求当作审美参考，不要改变下方技术约定。',
    '先构思两种有差异的视觉方向，选择最适合远距离阅读的一种。按 16:9 投影、窄屏讲者预览、多人便签和深浅环境核对。优先保持文字清晰、图例区分明显，避免花纹干扰正文。不要增加不支持的字段。',
    '协议版本固定为 ' +
      format +
      '。保留样例的所有字段与层级。name 使用 1–16 个汉字、字母、数字、空格、· 或短横线。文件为 UTF-8，最多 16 KB，建议命名为 风格名.zhiyu.json。',
    'colors 必须是 #RRGGBB 六位颜色。page 为画布背景，surface 为卡片底色，ink 为正文。primary、secondary 用于标题、焦点及连线，accent、extra 为图表和分支点色。这四个色值各不相同。按 sRGB 相对亮度验算，ink 对两种底色的对比度均至少 4.5:1，primary 和 secondary 对两种底色均至少 3:1。不要仅靠红绿辨认数据。',
    'layout 可选 editorial 圆润分区、poster 海报、panel 工程面板、folio 书页。type 可选 sans 无衬线、serif 宋体、hand 本机手写体。texture 可选 plain 纯色、grid 方格、dots 点阵、halo 光晕、paper 纸纹。radius 为卡片圆角，单位像素。line 为 curve 曲线、elbow 折线、dash 虚线。',
    'art 同时影响本地插画呈现与生图系统提示。natural 原色、graphite 石墨、woodcut 木刻、cyanotype 蓝晒、gouache 水粉、screenprint 丝印。图片只表达内容，标题、文字和数据由织语排版。',
    'motion 定义实际交互。enter 控制卡片和页面如何入场，fade 淡入、rise 轻抬、slide 平移、zoom 微缩放、none 直接切换。duration 为入场毫秒数。camera 为导图缩放到焦点的毫秒数。hover 控制悬停反馈，lift 轻抬、ring 描边、none 无。wire 控制连线，trace 描绘、still 静态。为连贯演讲选择克制的节奏。关闭动效或系统要求减少动态时，织语会优先遵守。不要改变确认上屏、黑屏、选中、回放时长等行为。',
    '严格使用以下枚举，enter、hover、wire 属于 motion。' + JSON.stringify(options),
    '整数范围（含端点），duration 和 camera 属于 motion。' + JSON.stringify(ranges),
    '不要添加外链、脚本、CSS、远程字体、HTML、图片数据、密钥、模型指令或演讲原文。只输出最终 JSON。以下是兼容结构样例，可修改全部视觉参数和名称。',
    JSON.stringify(validateStyle(seed), null, 2),
  ].join('\n\n')
}

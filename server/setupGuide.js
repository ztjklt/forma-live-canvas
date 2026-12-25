import { group2, groupProviders } from '../src/modelGroup.js'
import { presetCatalog } from '../src/termPresets.js'
import { pricingTable } from './usage.js'

// Model-setup guidance, computed from the same status the client already fetches.
// Everything here is declarative: no credentials, no prompts, no network.
// The client can consume these fields to offer three presets, explain where data
// goes, show the cost basis, and turn a disabled Whisper into an actionable hint.

const hasGroup = (status) =>
  !!status?.modelGroups?.includes(group2) && groupProviders.every((id) => status?.[id] === true)

// Presets are ordered by how much they rely on the network. Each carries full
// route values so the client can apply it with a single state update.
export function presets(status = {}) {
  const recommended = {
    speech: status.whisper ? (status.speakers ? 'whisper-speakers' : 'whisper') : 'local',
    writer: hasGroup(status) ? group2 : status.deepseek ? 'deepseek' : status.qwen ? 'qwen' : 'excerpt',
    art: status.openai ? 'openai' : status.deepseek ? 'deepseek' : status.gemini ? 'gemini' : 'local',
    minutes: status.deepseek ? 'deepseek-flash' : status.openai ? 'openai' : status.gemini ? 'gemini' : null,
  }
  const localOnly = {
    speech: status.whisper ? 'whisper' : 'local',
    writer: status.qwen ? 'qwen' : 'excerpt',
    art: 'local',
    minutes: null,
  }
  return [
    {
      id: 'recommended',
      label: '推荐默认',
      description: '按本机已配置的能力自动选择，云端为本机兜底。',
      leavesDevice: true,
      routes: recommended,
    },
    {
      id: 'localOnly',
      label: '只在本机',
      description: '音频与文字都留在本机；无本机模型时退到文字输入与原文摘录，会议纪要不可用。',
      leavesDevice: false,
      routes: localOnly,
    },
    {
      id: 'custom',
      label: '自定义',
      description: '逐项选择模型与服务，适合按需组合。',
      leavesDevice: null,
      routes: null,
    },
  ]
}

// A one-line, per-provider account of what leaves the device. Kept in sync with
// the wording already shown in the settings panel; no new claims about storage.
export function dataFlow() {
  return {
    summary: '只有公开画面所需的文字会发给云端模型；本机听写的音频不上传、不落盘。密钥只存在本机，不随内容发送。',
    items: [
      { id: 'whisper', label: '本机 Whisper', leavesDevice: false, sends: '音频在本机听写，不上传、不落盘' },
      { id: 'qwen', label: '本机千问', leavesDevice: false, sends: '文字在本机处理' },
      { id: 'deepseek', label: 'DeepSeek', leavesDevice: true, sends: '公开要点、相关录音定稿、标题与人名提示' },
      { id: 'openai', label: 'OpenAI', leavesDevice: true, sends: '实时转写音频流、生成图请求、要点文字' },
      { id: 'gemini', label: 'Gemini', leavesDevice: true, sends: '分段音频、要点文字、生成图请求' },
      { id: 'aliyun', label: '阿里百炼 Fun-ASR', leavesDevice: true, sends: '实时音频流' },
    ],
  }
}

// Turn "未配置（禁用）" into a reason plus an actionable way to enable it.
// A disabled local model is an environment result, not a program fault.
export function localStatus(status = {}) {
  const whisper = {
    available: !!status.whisper,
    label: status.whisper ? '已就绪' : '未配置（禁用）',
    reason: status.whisper
      ? '已找到本机 Python 环境与 Whisper 模型。'
      : '未找到本机 Python 环境或 Whisper 模型，本机听写不可用。',
    howToEnable: '放置 .venv 与 .models/whisper（含 model.bin、tokenizer.json、config.json），或设置 ZHIYU_SPEECH_HOME / FORMA_ASR_PATH 指向已有环境。',
    impact: '不影响云端转写或文字输入；这是环境探测结果，不是程序故障。',
  }
  const speakers = {
    available: !!status.speakers,
    label: status.speakers ? '已就绪' : '未配置（禁用）',
    reason: status.speakers ? '已找到本机声纹模型。' : '未找到 speaker.onnx，无法按声音粗分发言人。',
    howToEnable: '将 speaker.onnx 放到 .models/ 下（或在 ZHIYU_SPEECH_HOME 指定目录）。',
    impact: '仅影响分人，不影响普通本机听写。',
  }
  const qwen = {
    available: !!status.qwen,
    label: status.qwen ? '已就绪' : '未配置（禁用）',
    reason: status.qwen ? '已检测到本机千问。' : '未检测到本机千问服务。',
    howToEnable: '启动本机 Ollama 并拉取千问模型后重试。',
    impact: '不影响云端模型与原文摘录。',
  }
  return { whisper, speakers, qwen }
}

export function setupGuide(status = {}) {
  return {
    presets: presets(status),
    dataFlow: dataFlow(),
    pricing: pricingTable(),
    local: localStatus(status),
    termPresets: presetCatalog(),
  }
}

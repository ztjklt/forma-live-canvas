import { readFileSync } from 'node:fs'
import { usageFile } from '../server/usage.js'
try {
  const r = JSON.parse(readFileSync(usageFile, 'utf8'))
  console.log('织语 本机累计，自 ' + r.started + ' 起。金额为估算，未计价部分以服务商账单为准。')
  for (const [key, name] of Object.entries({ deepseek: 'DeepSeek', openai: 'GPT', gemini: 'Gemini' })) {
    const s = r.providers[key]
    console.log(
      name,
      s.calls +
        ' 次，其中失败 ' +
        s.failed +
        ' 次，已知 ' +
        s.tokens +
        ' token，' +
        s.images +
        ' 张位图，' +
        s.seconds.toFixed(1) +
        ' 秒音频，估算 ' +
        (key === 'deepseek' ? '¥' : '$') +
        s.cost.toFixed(6) +
        '，另有 ' +
        s.unpriced +
        ' 次未计价',
    )
  }
} catch {
  console.log('未找到可核实的本机用量，不能推定为零。')
  process.exitCode = 1
}

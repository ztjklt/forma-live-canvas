import { glossary, creditLine } from '../src/terms.js'
import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const speechHome = process.env.ZHIYU_SPEECH_HOME || root
// Windows venv puts the interpreter in Scripts/, macOS/Linux in bin/.
// Resolve against speechHome so the desktop app's relocated Speech dir also works.
const python =
  [
    join(speechHome, '.venv/Scripts/python.exe'),
    join(speechHome, '.venv/bin/python'),
    join(speechHome, '.venv/bin/python3'),
  ].find(existsSync) ||
  join(speechHome, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python')
const embedding = join(speechHome, '.models/speaker.onnx')
function modelDir() {
  const cached = join(
    homedir(),
    '.cache/huggingface/hub/models--mobiuslabsgmbh--faster-whisper-large-v3-turbo/snapshots',
  )
  let dirs = []
  try {
    dirs = readdirSync(cached).map((id) => join(cached, id))
  } catch {}
  return [process.env.FORMA_ASR_PATH, join(speechHome, '.models/whisper'), ...dirs].find(
    (p) => p && ['model.bin', 'tokenizer.json', 'config.json'].every((file) => existsSync(join(p, file))),
  )
}
export const localSupport = () => ({
  whisper: !!modelDir() && existsSync(python),
  speakers: existsSync(embedding),
})
// JSON lines carry raw Chinese (ensure_ascii=False) and Node reads stdout as
// UTF-8. Pin the child's encoding so Windows launches from Explorer (system
// code page GBK, no PYTHONUTF8 in the environment) never turn words into U+FFFD.
export function workerEnv() {
  return {
    ...process.env,
    PYTHONIOENCODING: 'utf-8',
    PYTHONUTF8: '1',
    HF_HUB_OFFLINE: '1',
    OMP_NUM_THREADS: '4',
    OPENAI_API_KEY: '',
    GEMINI_API_KEY: '',
    DEEPSEEK_API_KEY: '',
    DASHSCOPE_API_KEY: '',
  }
}
export function createWorker(hints, groupSpeakers, onReady, onError) {
  let terms = glossary(hints)
  const child = spawn(
    python,
    [join(root, 'server/local_asr.py'), modelDir(), ...(groupSpeakers ? [embedding] : [])],
    {
      stdio: ['pipe', 'pipe', 'ignore'],
      env: workerEnv(),
    },
  )
  let stopped = false,
    job
  function fail() {
    if (stopped) return
    stop()
    onError('本机听写未完成，请检查语音环境与模型')
  }
  function stop() {
    stopped = true
    job?.reject(new Error('stopped'))
    job = null
    child.kill()
  }
  child.on('exit', fail)
  child.on('error', fail)
  child.stdin.on('error', fail)
  createInterface({ input: child.stdout }).on('line', (line) => {
    let msg
    try {
      msg = JSON.parse(line)
    } catch {
      return fail()
    }
    if (msg.ready) onReady()
    else if (job) {
      if (creditLine(msg.text)) {
        msg.uncertainText = msg.text
        msg.text = ''
      }
      const correct = job.correct || terms.correct
      const corrected = correct(msg.text)
      job.resolve(corrected === msg.text ? msg : { ...msg, text: corrected, heard: msg.text })
      job = null
    }
  })
  return {
    stop,
    // Refresh decoding context without restarting the Python worker.
    setContext(context) {
      if (stopped) return
      terms =
        context && typeof context === 'object'
          ? { prompt: context.prompt || terms.prompt, correct: context.correct || terms.correct }
          : glossary(context ?? '')
    },
    run(pcm, mode = 'final', promptOverride) {
      return new Promise((resolve, reject) => {
        if (stopped || job) return reject(new Error('worker unavailable'))
        const active = terms
        job = { resolve, reject, correct: active.correct }
        child.stdin.write(
          JSON.stringify({ audio: pcm.toString('base64'), hints: promptOverride || active.prompt, mode }) + '\n',
        )
      })
    },
  }
}

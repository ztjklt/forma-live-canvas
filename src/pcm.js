// AudioWorklet running at 24 kHz. Send 100 ms frames to the page.
class MicFrames extends AudioWorkletProcessor {
  constructor() {
    super()
    this.frame = new Int16Array(2400)
    this.used = 0
    this.port.onmessage = () => {
      if (this.used) this.port.postMessage(this.frame.buffer)
      this.port.postMessage('stop')
    }
  }
  process(inputs) {
    for (const v of inputs[0]?.[0] || []) {
      this.frame[this.used++] = Math.round(Math.min(1, Math.max(-1, v)) * 32767)
      if (this.used === 2400) {
        this.port.postMessage(this.frame.buffer, [this.frame.buffer])
        this.frame = new Int16Array(2400)
        this.used = 0
      }
    }
    return true
  }
}
registerProcessor('mic-frames', MicFrames)

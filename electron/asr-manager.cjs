const { EventEmitter } = require('events')
const path = require('path')

class AsrManager extends EventEmitter {
  constructor() {
    super()
    this.provider = 'sherpa'
    this.recognizer = null
    this.buffer = []
    this.bufferedSeconds = 0
    this.finalText = ''
    this.processing = false
    this.config = null
    this.timer = null
    this.lastError = ''
  }

  configure(config = {}) {
    this.stop()
    this.config = config
    this.provider = config.provider || 'sherpa'
    this.lastError = ''

    if (this.provider !== 'sherpa') {
      this.emit('status', this.getStatus())
      return this.getStatus()
    }

    try {
      const sherpa = require('sherpa-onnx-node')
      const modelPath = config.modelPath
      if (!modelPath || !modelPath.endsWith('.onnx')) {
        this.lastError = '请选择 SenseVoice ONNX 模型文件'
        this.emit('status', this.getStatus())
        return this.getStatus()
      }

      const recognizerConfig = {
        modelConfig: {
          senseVoice: {
            model: modelPath,
            language: config.language || 'auto',
            useInverseTextNormalization: config.useItn ? 1 : 0,
          },
          numThreads: Number(config.numThreads) || 4,
          provider: 'cpu',
          debug: 0,
        },
      }

      this.recognizer = new sherpa.OfflineRecognizer(recognizerConfig)
      this.timer = setInterval(() => this.flush(), 4000)
      this.emit('status', this.getStatus())
    } catch (error) {
      this.recognizer = null
      this.lastError = error?.message || String(error)
      this.emit('status', this.getStatus())
    }

    return this.getStatus()
  }

  pushPcm(data, sampleRate = 16000) {
    if (!this.recognizer) return

    let samples
    if (data instanceof Float32Array) {
      samples = data
    } else if (data instanceof ArrayBuffer) {
      samples = new Float32Array(data)
    } else if (ArrayBuffer.isView(data)) {
      samples = new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4)
    } else {
      return
    }

    const resampled = this.resampleIfNeeded(samples, sampleRate, 16000)
    this.buffer.push(resampled)
    this.bufferedSeconds += resampled.length / 16000

    if (this.bufferedSeconds >= 5) {
      this.flush()
    }
  }

  resampleIfNeeded(samples, fromRate, toRate) {
    if (!fromRate || fromRate === toRate) return samples
    const ratio = fromRate / toRate
    const outputLength = Math.max(1, Math.round(samples.length / ratio))
    const output = new Float32Array(outputLength)
    for (let i = 0; i < outputLength; i += 1) {
      const sourceIndex = Math.min(samples.length - 1, Math.round(i * ratio))
      output[i] = samples[sourceIndex]
    }
    return output
  }

  async flush() {
    if (!this.recognizer || this.processing || this.buffer.length === 0) return
    this.processing = true

    const totalLength = this.buffer.reduce((sum, chunk) => sum + chunk.length, 0)
    const samples = new Float32Array(totalLength)
    let offset = 0
    for (const chunk of this.buffer) {
      samples.set(chunk, offset)
      offset += chunk.length
    }
    this.buffer = []
    this.bufferedSeconds = 0

    try {
      const stream = this.recognizer.createStream()
      stream.acceptWaveform({ samples, sampleRate: 16000 })
      await this.recognizer.decodeAsync(stream)
      const result = this.recognizer.getResult(stream)
      const text = String(result?.text || '').trim()
      if (text) {
        this.finalText += (this.finalText ? '\n' : '') + text
        this.emit('text', text)
      }
    } catch (error) {
      this.lastError = error?.message || String(error)
      this.emit('status', this.getStatus())
    } finally {
      this.processing = false
    }
  }

  getTranscript() {
    return this.finalText
  }

  clearTranscript() {
    this.finalText = ''
  }

  getStatus() {
    return {
      provider: this.provider,
      ready: Boolean(this.recognizer),
      modelPath: this.config?.modelPath || '',
      message: this.recognizer
        ? 'SenseVoice 离线识别已就绪'
        : this.lastError || '未配置离线模型，字幕处于待命状态',
    }
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.buffer = []
    this.bufferedSeconds = 0
    this.recognizer = null
    this.processing = false
  }
}

module.exports = {
  AsrManager,
}

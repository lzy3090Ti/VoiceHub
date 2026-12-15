const { EventEmitter } = require('events')
const fs = require('fs')
const path = require('path')

const WAV_HEADER_SIZE = 44

function pad(value) {
  return String(value).padStart(2, '0')
}

function fileTimestamp(date = new Date()) {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

function createWavHeader({ sampleRate, channels = 1, bitsPerSample = 16, dataBytes = 0 }) {
  const header = Buffer.alloc(WAV_HEADER_SIZE)
  const byteRate = (sampleRate * channels * bitsPerSample) / 8
  const blockAlign = (channels * bitsPerSample) / 8

  header.write('RIFF', 0)
  header.writeUInt32LE(36 + dataBytes, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(channels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(byteRate, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(bitsPerSample, 34)
  header.write('data', 36)
  header.writeUInt32LE(dataBytes, 40)
  return header
}

function float32ToInt16Buffer(samples) {
  const buffer = Buffer.allocUnsafe(samples.length * 2)
  for (let i = 0; i < samples.length; i += 1) {
    const value = Math.max(-1, Math.min(1, samples[i]))
    buffer.writeInt16LE(value < 0 ? Math.round(value * 0x8000) : Math.round(value * 0x7fff), i * 2)
  }
  return buffer
}

function readFloat32(data) {
  if (data instanceof Float32Array) return data
  if (data instanceof ArrayBuffer) return new Float32Array(data)
  if (ArrayBuffer.isView(data)) {
    return new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4)
  }
  return new Float32Array(0)
}

class RecordingManager extends EventEmitter {
  constructor() {
    super()
    this.session = null
  }

  get active() {
    return Boolean(this.session)
  }

  getStatus() {
    if (!this.session) return { active: false }
    return {
      active: true,
      id: this.session.id,
      filePath: this.session.filePath,
      name: this.session.name,
      sampleRate: this.session.sampleRate,
      startedAt: this.session.startedAt,
      duration: this.session.dataBytes / (this.session.sampleRate * 2),
    }
  }

  start({ directory, sampleRate = 48000 }) {
    if (this.session) return this.getStatus()
    if (!directory) throw new Error('未配置录音保存目录')

    fs.mkdirSync(directory, { recursive: true })
    const name = `课堂录音-${fileTimestamp()}.wav`
    let filePath = path.join(directory, name)
    let suffix = 1
    while (fs.existsSync(filePath)) {
      filePath = path.join(directory, `课堂录音-${fileTimestamp()}-${suffix}.wav`)
      suffix += 1
    }

    const fd = fs.openSync(filePath, 'w')
    const normalizedRate = Math.max(8000, Math.min(96000, Number(sampleRate) || 48000))
    fs.writeSync(fd, createWavHeader({ sampleRate: normalizedRate }), 0, WAV_HEADER_SIZE, 0)

    this.session = {
      id: `recording-${Date.now()}`,
      fd,
      filePath,
      name: path.basename(filePath),
      sampleRate: normalizedRate,
      startedAt: Date.now(),
      dataBytes: 0,
    }
    this.emit('started', this.getStatus())
    return this.getStatus()
  }

  pushPcm(data, sampleRate) {
    const session = this.session
    if (!session) return
    const samples = readFloat32(data)
    if (!samples.length) return

    if (sampleRate && Number(sampleRate) !== session.sampleRate) {
      return
    }

    const pcm = float32ToInt16Buffer(samples)
    fs.writeSync(session.fd, pcm)
    session.dataBytes += pcm.length
  }

  stop() {
    const session = this.session
    if (!session) return null
    this.session = null

    try {
      fs.writeSync(
        session.fd,
        createWavHeader({
          sampleRate: session.sampleRate,
          dataBytes: session.dataBytes,
        }),
        0,
        WAV_HEADER_SIZE,
        0,
      )
    } finally {
      fs.closeSync(session.fd)
    }

    const info = {
      id: session.id,
      filePath: session.filePath,
      name: session.name,
      sampleRate: session.sampleRate,
      startedAt: session.startedAt,
      duration: session.dataBytes / (session.sampleRate * 2),
      size: fs.statSync(session.filePath).size,
    }
    this.emit('stopped', info)
    return info
  }
}

module.exports = {
  RecordingManager,
  createWavHeader,
  float32ToInt16Buffer,
}

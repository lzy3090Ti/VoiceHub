export interface LocalChannelInput {
  id: string
  deviceId: string
  label: string
  model: string
  enabled: boolean
  volume: number
  muted: boolean
}

export interface RemoteChannelInput {
  id: string
  name: string
  model: string
}

interface LocalRuntime {
  stream: MediaStream
  source: MediaStreamAudioSourceNode
  gain: GainNode
  analyser: AnalyserNode
  volume: number
  muted: boolean
  enabled: boolean
}

interface RemoteRuntime {
  gain: GainNode
  volume: number
  muted: boolean
  level: number
  lastSampleAt: number
}

export class AudioEngine {
  private ctx: AudioContext | null = null
  private inputBus: GainNode | null = null
  private processor: ScriptProcessorNode | null = null
  private monitorSilentGain: GainNode | null = null
  private masterGain: GainNode | null = null
  private outputDeviceId = ''
  private masterVolume = 0.86
  private masterEnabled = true
  private localChannels = new Map<string, LocalRuntime>()
  private remoteChannels = new Map<string, RemoteRuntime>()
  private asrHandler: ((data: Float32Array, sampleRate: number) => void) | null = null
  private recordingHandler: ((data: Float32Array, sampleRate: number) => void) | null = null
  private animationFrame = 0
  private lastTick = performance.now()

  get running() {
    return Boolean(this.ctx)
  }

  get contextSampleRate() {
    return this.ctx?.sampleRate || 48000
  }

  async ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume()
      return this.ctx
    }

    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) throw new Error('当前环境不支持 Web Audio')

    this.ctx = new Ctx({ latencyHint: 'interactive' })
    this.inputBus = this.ctx.createGain()
    this.masterGain = this.ctx.createGain()
    this.monitorSilentGain = this.ctx.createGain()
    this.monitorSilentGain.gain.value = 0
    this.processor = this.ctx.createScriptProcessor(1024, 1, 1)

    this.inputBus.connect(this.masterGain)
    this.masterGain.connect(this.ctx.destination)
    this.inputBus.connect(this.processor)
    this.processor.connect(this.monitorSilentGain)
    this.monitorSilentGain.connect(this.ctx.destination)

    this.processor.onaudioprocess = (event) => {
      if (!this.ctx) return
      const input = event.inputBuffer.getChannelData(0)
      if (this.recordingHandler) {
        this.recordingHandler(input, this.ctx.sampleRate)
      }
      if (!this.asrHandler) return
      const pcm = this.downsample(input, this.ctx.sampleRate, 16000)
      this.asrHandler(pcm, 16000)
    }

    this.applyMasterGain()
    await this.applyOutputDevice()
    if (this.ctx.state === 'suspended') await this.ctx.resume()
    this.startLevelLoop()
    return this.ctx
  }

  private downsample(input: Float32Array, fromRate: number, toRate: number) {
    const ratio = fromRate / toRate
    const length = Math.max(1, Math.round(input.length / ratio))
    const output = new Float32Array(length)
    for (let i = 0; i < length; i += 1) {
      const sourceIndex = Math.min(input.length - 1, Math.round(i * ratio))
      output[i] = input[sourceIndex]
    }
    return output
  }

  setAsrHandler(handler: ((data: Float32Array, sampleRate: number) => void) | null) {
    this.asrHandler = handler
  }

  setRecordingHandler(handler: ((data: Float32Array, sampleRate: number) => void) | null) {
    this.recordingHandler = handler
  }

  setMasterEnabled(enabled: boolean) {
    this.masterEnabled = enabled
    this.applyMasterGain()
  }

  setMasterVolume(volume: number) {
    this.masterVolume = Math.max(0, Math.min(1, volume))
    this.applyMasterGain()
  }

  private applyMasterGain() {
    if (!this.masterGain || !this.ctx) return
    const target = this.masterEnabled ? this.masterVolume : 0
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015)
  }

  async setOutputDevice(deviceId: string) {
    this.outputDeviceId = deviceId
    await this.applyOutputDevice()
  }

  private async applyOutputDevice() {
    if (!this.ctx) return
    const audioContextWithSink = this.ctx as AudioContext & {
      setSinkId?: (deviceId: string) => Promise<void>
    }
    if (typeof audioContextWithSink.setSinkId === 'function') {
      const target = this.outputDeviceId || 'default'
      try {
        await audioContextWithSink.setSinkId(target)
      } catch {
        // Keep the system default when a device is no longer available.
      }
    }
  }

  async addLocalChannel(input: LocalChannelInput) {
    const ctx = await this.ensureContext()
    if (this.localChannels.has(input.id)) return

    const constraints: MediaStreamConstraints = {
      audio: {
        deviceId: input.deviceId && input.deviceId !== 'default' ? { exact: input.deviceId } : undefined,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
      video: false,
    }

    const stream = await navigator.mediaDevices.getUserMedia(constraints)
    const source = ctx.createMediaStreamSource(stream)
    const gain = ctx.createGain()
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    analyser.smoothingTimeConstant = 0.72

    source.connect(gain)
    gain.connect(this.inputBus!)
    source.connect(analyser)

    gain.gain.value = input.muted ? 0 : input.volume
    this.localChannels.set(input.id, {
      stream,
      source,
      gain,
      analyser,
      volume: input.volume,
      muted: input.muted,
      enabled: input.enabled,
    })
  }

  removeLocalChannel(id: string) {
    const runtime = this.localChannels.get(id)
    if (!runtime) return
    runtime.source.disconnect()
    runtime.gain.disconnect()
    runtime.analyser.disconnect()
    for (const track of runtime.stream.getTracks()) track.stop()
    this.localChannels.delete(id)
  }

  setLocalVolume(id: string, volume: number) {
    const runtime = this.localChannels.get(id)
    if (!runtime) return
    runtime.volume = Math.max(0, Math.min(1, volume))
    if (!runtime.muted && runtime.enabled) {
      runtime.gain.gain.setTargetAtTime(runtime.volume, this.ctx!.currentTime, 0.02)
    }
  }

  setLocalMuted(id: string, muted: boolean) {
    const runtime = this.localChannels.get(id)
    if (!runtime) return
    runtime.muted = muted
    runtime.gain.gain.setTargetAtTime(
      muted || !runtime.enabled ? 0 : runtime.volume,
      this.ctx!.currentTime,
      0.02,
    )
  }

  setLocalEnabled(id: string, enabled: boolean) {
    const runtime = this.localChannels.get(id)
    if (!runtime) return
    runtime.enabled = enabled
    runtime.gain.gain.setTargetAtTime(
      enabled && !runtime.muted ? runtime.volume : 0,
      this.ctx!.currentTime,
      0.02,
    )
  }

  addRemoteChannel(input: RemoteChannelInput) {
    if (!this.ctx) return
    if (this.remoteChannels.has(input.id)) return
    const gain = this.ctx.createGain()
    gain.gain.value = 0.88
    gain.connect(this.inputBus!)
    this.remoteChannels.set(input.id, {
      gain,
      volume: 0.88,
      muted: false,
      level: 0,
      lastSampleAt: performance.now(),
    })
  }

  removeRemoteChannel(id: string) {
    const runtime = this.remoteChannels.get(id)
    if (!runtime) return
    runtime.gain.disconnect()
    this.remoteChannels.delete(id)
  }

  setRemoteVolume(id: string, volume: number) {
    const runtime = this.remoteChannels.get(id)
    if (!runtime || !this.ctx) return
    runtime.volume = Math.max(0, Math.min(1, volume))
    if (!runtime.muted) {
      runtime.gain.gain.setTargetAtTime(runtime.volume, this.ctx.currentTime, 0.02)
    }
  }

  setRemoteMuted(id: string, muted: boolean) {
    const runtime = this.remoteChannels.get(id)
    if (!runtime || !this.ctx) return
    runtime.muted = muted
    runtime.gain.gain.setTargetAtTime(muted ? 0 : runtime.volume, this.ctx.currentTime, 0.02)
  }

  playRemoteAudio(id: string, data: ArrayBuffer | Uint8Array, sampleRate: number) {
    const runtime = this.remoteChannels.get(id)
    if (!runtime || !this.ctx) return

    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
    const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
    if (!samples.length) return

    let peak = 0
    for (let i = 0; i < samples.length; i += 8) {
      peak = Math.max(peak, Math.abs(samples[i]))
    }
    runtime.level = Math.max(0, Math.min(1, peak * 3.2))
    runtime.lastSampleAt = performance.now()

    const buffer = this.ctx.createBuffer(1, samples.length, sampleRate || 16000)
    const channelData = new Float32Array(samples.length)
    channelData.set(samples)
    buffer.copyToChannel(channelData, 0)
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.connect(runtime.gain)
    source.start()
    source.stop(this.ctx.currentTime + samples.length / (sampleRate || 16000) + 0.06)
  }

  getLocalLevel(id: string) {
    const runtime = this.localChannels.get(id)
    if (!runtime) return 0
    const data = new Uint8Array(runtime.analyser.frequencyBinCount)
    runtime.analyser.getByteTimeDomainData(data)
    let sum = 0
    for (let i = 0; i < data.length; i += 1) {
      const value = (data[i] - 128) / 128
      sum += value * value
    }
    return Math.min(1, Math.sqrt(sum / data.length) * 3.4)
  }

  getRemoteLevel(id: string) {
    const runtime = this.remoteChannels.get(id)
    if (!runtime) return 0
    const age = performance.now() - runtime.lastSampleAt
    const decay = Math.max(0, 1 - age / 700)
    return runtime.level * decay
  }

  private startLevelLoop() {
    if (this.animationFrame) return
    const tick = (now: number) => {
      const elapsed = now - this.lastTick
      this.lastTick = now
      for (const runtime of this.remoteChannels.values()) {
        runtime.level *= Math.max(0, 1 - elapsed / 650)
      }
      this.animationFrame = requestAnimationFrame(tick)
    }
    this.animationFrame = requestAnimationFrame(tick)
  }

  async destroy() {
    if (this.animationFrame) {
      cancelAnimationFrame(this.animationFrame)
      this.animationFrame = 0
    }

    for (const id of [...this.localChannels.keys()]) this.removeLocalChannel(id)
    for (const id of [...this.remoteChannels.keys()]) this.removeRemoteChannel(id)

    if (this.processor) {
      this.processor.disconnect()
      this.processor = null
    }
    if (this.monitorSilentGain) {
      this.monitorSilentGain.disconnect()
      this.monitorSilentGain = null
    }
    if (this.inputBus) {
      this.inputBus.disconnect()
      this.inputBus = null
    }
    if (this.masterGain) {
      this.masterGain.disconnect()
      this.masterGain = null
    }
    if (this.ctx) {
      await this.ctx.close()
      this.ctx = null
    }
  }
}

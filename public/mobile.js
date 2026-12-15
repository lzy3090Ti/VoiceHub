const intro = document.getElementById('intro')
const live = document.getElementById('live')
const errorPanel = document.getElementById('errorPanel')
const startButton = document.getElementById('startButton')
const retryButton = document.getElementById('retryButton')
const stopButton = document.getElementById('stopButton')
const muteButton = document.getElementById('muteButton')
const passwordField = document.getElementById('passwordField')
const passwordInput = document.getElementById('passwordInput')
const statusDot = document.getElementById('statusDot')
const connectionText = document.getElementById('connectionText')
const meterFill = document.getElementById('meterFill')
const levelValue = document.getElementById('levelValue')
const waveformCanvas = document.getElementById('waveformCanvas')
const signalHint = document.getElementById('signalHint')
const errorText = document.getElementById('errorText')

let socket = null
let stream = null
let audioContext = null
let processor = null
let silentGain = null
let currentLevel = 0
let muted = false
let stoppedByUser = false
const waveformSamples = []
let waveformContext = null

function show(element) {
  for (const panel of [intro, live, errorPanel]) {
    panel.classList.toggle('hidden', panel !== element)
  }
}

function setConnection(text, online = false) {
  connectionText.textContent = text
  statusDot.classList.toggle('online', online)
}

function getToken() {
  return new URLSearchParams(location.search).get('token') || passwordInput.value.trim() || ''
}

function buildSocketUrl() {
  const token = getToken()
  const query = token ? `?token=${encodeURIComponent(token)}` : ''
  return `wss://${location.host}/ws${query}`
}

function downsample(input, fromRate, toRate) {
  const ratio = fromRate / toRate
  const length = Math.max(1, Math.round(input.length / ratio))
  const output = new Float32Array(length)
  for (let i = 0; i < length; i += 1) {
    const sourceIndex = Math.min(input.length - 1, Math.round(i * ratio))
    output[i] = input[sourceIndex]
  }
  return output
}

async function startCapture() {
  stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
    video: false,
  })

  audioContext = new (window.AudioContext || window.webkitAudioContext)()
  const source = audioContext.createMediaStreamSource(stream)
  processor = audioContext.createScriptProcessor(1024, 1, 1)
  silentGain = audioContext.createGain()
  silentGain.gain.value = 0

  source.connect(processor)
  processor.connect(silentGain)
  silentGain.connect(audioContext.destination)

  processor.onaudioprocess = (event) => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return
    const input = event.inputBuffer.getChannelData(0)
    const pcm = downsample(input, audioContext.sampleRate, 16000)

    let peak = 0
    for (let i = 0; i < input.length; i += 4) {
      peak = Math.max(peak, Math.abs(input[i]))
    }
    currentLevel = Math.max(0, Math.min(1, peak * 2.4))

    waveformSamples.push(currentLevel)
    if (waveformSamples.length > 260) {
      waveformSamples.splice(0, waveformSamples.length - 260)
    }

    socket.send(pcm.buffer)
  }
}

function drawWaveform() {
  if (!waveformCanvas || !waveformContext) return
  const rect = waveformCanvas.getBoundingClientRect()
  const width = Math.max(1, rect.width)
  const height = Math.max(1, rect.height)
  const dpr = window.devicePixelRatio || 1
  if (waveformCanvas.width !== Math.floor(width * dpr) || waveformCanvas.height !== Math.floor(height * dpr)) {
    waveformCanvas.width = Math.floor(width * dpr)
    waveformCanvas.height = Math.floor(height * dpr)
    waveformContext.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  waveformContext.clearRect(0, 0, width, height)
  waveformContext.strokeStyle = 'rgba(88, 121, 110, 0.28)'
  waveformContext.lineWidth = 1
  waveformContext.beginPath()
  waveformContext.moveTo(0, height / 2)
  waveformContext.lineTo(width, height / 2)
  waveformContext.stroke()

  waveformContext.strokeStyle = '#58796e'
  waveformContext.lineWidth = 2
  waveformContext.lineCap = 'round'
  waveformContext.lineJoin = 'round'
  waveformContext.beginPath()
  const step = width / 260
  for (let i = 0; i < waveformSamples.length; i += 1) {
    const x = i * step
    const level = Math.max(0, Math.min(1, waveformSamples[i]))
    const y = height / 2 - (level * height * 0.48)
    if (i === 0) waveformContext.moveTo(x, y)
    else waveformContext.lineTo(x, y)
  }
  waveformContext.stroke()
}

function updateSignalHint() {
  const active = currentLevel > 0.035 && !muted
  signalHint.textContent = active ? '检测到声音' : '等待输入'
  signalHint.classList.toggle('active', active)
}

function connect() {
  if (socket) socket.close()
  socket = new WebSocket(buildSocketUrl())
  socket.binaryType = 'arraybuffer'
  show(live)
  setConnection('正在连接')

  socket.addEventListener('open', async () => {
    setConnection('已连接 · 正在推流', true)
    errorPanel.classList.add('hidden')

    if (!stream) {
      try {
        await startCapture()
      } catch (error) {
        setConnection('麦克风不可用')
        errorText.textContent = error?.message || '请允许浏览器访问麦克风后重试。'
        show(errorPanel)
        socket.close()
        return
      }
    }

    const hello = {
      type: 'hello',
      name: `手机音源 ${navigator.userAgent.includes('iPhone') ? 'iPhone' : 'Android'}`,
      model: /Android/i.test(navigator.userAgent)
        ? 'Android 手机'
        : /iPhone|iPad/.test(navigator.userAgent)
          ? 'iOS 手机'
          : '手机浏览器',
      sampleRate: 16000,
      channelCount: 1,
    }
    socket.send(JSON.stringify(hello))
  })

  socket.addEventListener('message', (event) => {
    try {
      const message = JSON.parse(event.data)
      if (message.type === 'ready') {
        setConnection('已连接 · 正在推流', true)
      }
    } catch {
      // Ignore non-JSON messages.
    }
  })

  socket.addEventListener('close', (event) => {
    setConnection('已断开', false)
    if (stoppedByUser) return

    if (event.code === 4001) {
      passwordField.classList.remove('hidden')
      errorText.textContent = '接入密码不正确，请重新输入。'
    } else {
      errorText.textContent = '连接中断，请确认手机与大屏处于同一热点，并重新扫码。'
    }
    show(errorPanel)
  })

  socket.addEventListener('error', () => {
    setConnection('连接失败', false)
    errorText.textContent = '无法建立安全连接，请确认大屏服务已开启。'
    show(errorPanel)
  })
}

function stopAll() {
  stoppedByUser = true
  if (socket) {
    socket.close()
    socket = null
  }
  if (processor) {
    processor.disconnect()
    processor = null
  }
  if (silentGain) {
    silentGain.disconnect()
    silentGain = null
  }
  if (stream) {
    for (const track of stream.getTracks()) track.stop()
    stream = null
  }
  if (audioContext) {
    audioContext.close().catch(() => {})
    audioContext = null
  }
  setConnection('已断开', false)
  show(intro)
}

startButton.addEventListener('click', () => {
  stoppedByUser = false
  passwordField.classList.add('hidden')
  connect()
})

retryButton.addEventListener('click', () => {
  stoppedByUser = false
  passwordField.classList.add('hidden')
  connect()
})

stopButton.addEventListener('click', stopAll)

muteButton.addEventListener('click', () => {
  muted = !muted
  if (silentGain) silentGain.gain.value = muted ? 0 : 0
  if (processor && stream) {
    for (const track of stream.getAudioTracks()) track.enabled = !muted
  }
  muteButton.textContent = muted ? '取消静音' : '静音'
})

function updateMeter() {
  const level = muted ? 0 : currentLevel * 100
  meterFill.style.width = `${level}%`
  levelValue.textContent = `${Math.round(level)}%`
  if (!waveformContext) {
    waveformContext = waveformCanvas.getContext('2d')
  }
  drawWaveform()
  updateSignalHint()
  requestAnimationFrame(updateMeter)
}

updateMeter()

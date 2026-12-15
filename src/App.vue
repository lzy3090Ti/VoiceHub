<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import gsap from 'gsap'
import AppHeader from './components/AppHeader.vue'
import LibraryView from './components/LibraryView.vue'
import NetworkPanel from './components/NetworkPanel.vue'
import OnboardingOverlay from './components/OnboardingOverlay.vue'
import SettingsDrawer from './components/SettingsDrawer.vue'
import SourcePanel from './components/SourcePanel.vue'
import SubtitlePanel from './components/SubtitlePanel.vue'
import SummaryPanel from './components/SummaryPanel.vue'
import { AudioEngine } from './lib/audioEngine'
import { createDefaultConfig } from './defaults'

const config = ref<VoiceHubConfig>(createDefaultConfig())
const inputDevices = ref<MediaDeviceInfo[]>([])
const outputDevices = ref<MediaDeviceInfo[]>([])
const serverStatus = ref<ServerStatus>({
  running: false,
  ip: '',
  port: 0,
  url: '',
  qrDataUrl: '',
  wifiQrDataUrl: '',
  passwordEnabled: false,
  clients: [],
  startedAt: 0,
})
const serverStarting = ref(false)
const serverError = ref('')
const asrStatus = ref<AsrStatus>({
  provider: 'sherpa',
  ready: false,
  modelPath: '',
  message: '正在检查本地识别模型',
})
const remoteClients = ref<RemoteClient[]>([])
const transcriptLines = ref<string[]>([])
const summaryText = ref('')
const summaryLoading = ref(false)
const summaryError = ref('')
const showSettings = ref(false)
const showGuide = ref(false)
const showLibrary = ref(false)
const toastMessage = ref('')
const modelDownloading = ref(false)
const modelProgress = reactive({ phase: 'model', received: 0, total: 0 })
const storagePaths = ref<StoragePaths>({ audioDirectory: '', notesDirectory: '' })
const librarySnapshot = ref<LibrarySnapshot>({
  audioDirectory: '',
  notesDirectory: '',
  recordings: [],
  notes: [],
})
const libraryLoading = ref(false)
const recordingActive = ref(false)
const recordingInfo = ref<RecordingInfo | null>(null)
const recordingElapsed = ref('00:00')
const lastRecordingPath = ref('')
const summarySavedPath = ref('')
const selectedTranscript = ref('')
const levels = reactive<Record<string, number>>({})
const remoteVolumes = reactive<Record<string, number>>({})
const inputErrors = reactive<Record<string, string>>({})
const sideWidth = ref(370)
const summaryHeight = ref(230)
const dragState = ref<null | 'vertical' | 'horizontal'>(null)

const engine = new AudioEngine()
let saveTimer: ReturnType<typeof setTimeout> | undefined
let levelTimer: ReturnType<typeof setInterval> | undefined
let recordingTimer: ReturnType<typeof setInterval> | undefined
let toastTimer: ReturnType<typeof setTimeout> | undefined
const cleanupFns: Array<() => void> = []

const workspaceStyle = computed(() => ({
  '--side-width': `${sideWidth.value}px`,
  '--summary-height': `${summaryHeight.value}px`,
}))

function snapshot<T>(value: T): T {
  return JSON.parse(JSON.stringify(value))
}

function startPanelResize(direction: 'vertical' | 'horizontal', event: PointerEvent) {
  dragState.value = direction
  const startX = event.clientX
  const startY = event.clientY
  const startSideWidth = sideWidth.value
  const startSummaryHeight = summaryHeight.value

  const handleMove = (moveEvent: PointerEvent) => {
    if (dragState.value === 'vertical') {
      sideWidth.value = Math.max(320, Math.min(560, startSideWidth + startX - moveEvent.clientX))
    } else if (dragState.value === 'horizontal') {
      summaryHeight.value = Math.max(150, Math.min(480, startSummaryHeight + startY - moveEvent.clientY))
    }
  }

  const handleUp = () => {
    dragState.value = null
    window.removeEventListener('pointermove', handleMove)
    window.removeEventListener('pointerup', handleUp)
    document.body.classList.remove('is-resizing')
    delete document.body.dataset.resize
  }

  window.addEventListener('pointermove', handleMove)
  window.addEventListener('pointerup', handleUp)
  document.body.classList.add('is-resizing')
  document.body.dataset.resize = direction
}

const transcriptText = computed(() => transcriptLines.value.join('\n'))
const selectedTranscriptLength = computed(() => selectedTranscript.value.length)
const summaryInputText = computed(() => selectedTranscript.value || transcriptText.value)
const canGenerate = computed(() =>
  Boolean(
    config.value.summary.baseUrl &&
      config.value.summary.apiKey &&
      config.value.summary.model &&
      summaryInputText.value.trim(),
  ),
)

function normalizeServerStatus(status: ServerStatus) {
  return {
    ...status,
    qrDataUrl: (status as ServerStatus & { qrDataUrl?: string }).qrDataUrl || '',
    wifiQrDataUrl: (status as ServerStatus & { wifiQrDataUrl?: string }).wifiQrDataUrl || '',
    clients: status.clients || [],
  }
}

function showToast(message: string) {
  toastMessage.value = message
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastMessage.value = ''
  }, 2200)
}

function applyTheme(theme: string) {
  document.documentElement.dataset.theme = theme
}

function saveNow() {
  if (!window.voicehub) return
  window.voicehub.saveConfig(snapshot(config.value)).catch(() => {})
}

function saveSoon() {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(saveNow, 180)
}

function formatElapsed(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function localFileStamp(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`
}

function updateRecordingElapsed() {
  if (!recordingActive.value || !recordingInfo.value) {
    recordingElapsed.value = '00:00'
    return
  }
  recordingElapsed.value = formatElapsed(Date.now() - recordingInfo.value.startedAt)
}

function startRecordingTimer() {
  if (recordingTimer) clearInterval(recordingTimer)
  updateRecordingElapsed()
  recordingTimer = setInterval(updateRecordingElapsed, 500)
}

function stopRecordingTimer() {
  if (recordingTimer) {
    clearInterval(recordingTimer)
    recordingTimer = undefined
  }
  recordingElapsed.value = '00:00'
}

async function refreshStoragePaths() {
  if (!window.voicehub) return
  storagePaths.value = await window.voicehub.getStoragePaths()
}

async function refreshLibrary() {
  if (!window.voicehub) return
  libraryLoading.value = true
  try {
    const snapshot = await window.voicehub.listLibrary()
    librarySnapshot.value = snapshot
    storagePaths.value = {
      audioDirectory: snapshot.audioDirectory,
      notesDirectory: snapshot.notesDirectory,
    }
  } catch (error) {
    showToast(error instanceof Error ? error.message : '读取资料库失败')
  } finally {
    libraryLoading.value = false
  }
}

function getSelectedSubtitleText() {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || !selection.rangeCount) {
    return ''
  }

  const list = document.querySelector('.subtitle-list')
  const anchor = selection.anchorNode
  const focus = selection.focusNode
  if (list && anchor && focus && (list.contains(anchor) || list.contains(focus))) {
    return selection.toString().trim()
  }
  return ''
}

function handleSelectionChange() {
  selectedTranscript.value = getSelectedSubtitleText()
}

async function toggleRecording() {
  if (recordingActive.value) {
    await stopRecordingSession()
  } else {
    await startRecordingSession()
  }
}

async function startRecordingSession() {
  if (recordingActive.value) return
  try {
    await ensureEngine()
    await syncAllLocalInputs()
    const info = await window.voicehub.startRecording({
      sampleRate: engine.contextSampleRate,
    })
    recordingInfo.value = info
    recordingActive.value = true
    lastRecordingPath.value = ''
    startRecordingTimer()
    showToast('已开始实时录音与转写')
  } catch (error) {
    recordingActive.value = false
    recordingInfo.value = null
    showToast(error instanceof Error ? error.message : String(error))
  }
}

async function stopRecordingSession() {
  if (!recordingActive.value) return
  recordingActive.value = false
  stopRecordingTimer()
  try {
    const info = await window.voicehub.stopRecording()
    recordingInfo.value = null
    if (info) {
      lastRecordingPath.value = info.filePath
      showToast(`录音已保存：${info.name}`)
    }
    window.voicehub.flushAsr().catch(() => {})
    await refreshLibrary()
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error))
  }
}

function isAuxiliaryAudioDevice(label: string) {
  return /bluetooth|virtual|blackhole|steam|desktop/i.test(label)
}

function preferredOutputDevice() {
  const concrete = outputDevices.value.filter((device) => device.deviceId !== 'default')
  const builtInSpeaker = concrete.find(
    (device) =>
      /speaker|扬声器|built-in|内置/i.test(device.label) &&
      !isAuxiliaryAudioDevice(device.label),
  )
  if (builtInSpeaker) return builtInSpeaker

  const nonVirtual = concrete.find((device) => !isAuxiliaryAudioDevice(device.label))
  if (nonVirtual) return nonVirtual

  return concrete[0] || outputDevices.value.find((device) => device.deviceId === 'default') || null
}

function resolveOutputDevice(preferredId: string) {
  if (preferredId && preferredId !== 'default') {
    const existing = outputDevices.value.find((device) => device.deviceId === preferredId)
    if (existing) return existing
  }
  return preferredOutputDevice()
}

async function syncOutputDevice(options: { notify?: boolean } = {}) {
  if (!outputDevices.value.length) return
  const chosen = resolveOutputDevice(config.value.output.deviceId)
  if (!chosen) return

  const changed = chosen.deviceId !== config.value.output.deviceId
  if (changed) {
    config.value.output.deviceId = chosen.deviceId
    if (!config.value.output.model || config.value.output.model === '自动识别') {
      config.value.output.model = chosen.label.replace(/\s*\((Built-in|Bluetooth|Virtual)\)\s*$/i, '') || chosen.label
    }
    saveSoon()
  }

  if (engine.running) {
    let applied = await engine.setOutputDevice(chosen.deviceId)
    let appliedDevice = chosen
    if (!applied) {
      const candidates = outputDevices.value
        .filter((candidate) => candidate.deviceId !== chosen.deviceId)
        .sort((a, b) => {
          const score = (device: MediaDeviceInfo) => {
            if (device.deviceId === 'default') return 100
            if (isAuxiliaryAudioDevice(device.label)) return 50
            return 0
          }
          return score(a) - score(b)
        })
      for (const candidate of candidates) {
        applied = await engine.setOutputDevice(candidate.deviceId)
        if (applied) {
          appliedDevice = candidate
          config.value.output.deviceId = candidate.deviceId
          if (!config.value.output.model || config.value.output.model === '自动识别') {
            config.value.output.model = candidate.label.replace(/\s*\((Built-in|Bluetooth|Virtual)\)\s*$/i, '') || candidate.label
          }
          saveSoon()
          break
        }
      }
    }
    if (applied && (changed || appliedDevice.deviceId !== chosen.deviceId) && options.notify) {
      showToast(`输出已切换到：${appliedDevice.label}`)
    }
  }
}

async function refreshDevices(probe = true, notifyOutput = false) {
  if (probe) {
    try {
      const permissionStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      })
      for (const track of permissionStream.getTracks()) track.stop()
    } catch {
      // The device list still returns IDs without labels until permission is granted.
    }
  }

  const devices = await navigator.mediaDevices.enumerateDevices()
  inputDevices.value = devices.filter((device) => device.kind === 'audioinput')
  outputDevices.value = devices.filter((device) => device.kind === 'audiooutput')
  await syncOutputDevice({ notify: notifyOutput })
}

async function handleDeviceChange() {
  await refreshDevices(false, true)
  await syncAllLocalInputs()
}

async function ensureEngine() {
  try {
    await engine.ensureContext()
    await syncOutputDevice()
    engine.setMasterVolume(config.value.output.volume)
    engine.setMasterEnabled(config.value.masterEnabled)
    engine.setAsrHandler((data, sampleRate) => {
      if (window.voicehub && recordingActive.value) {
        window.voicehub.sendPcm({ data: data.slice().buffer as ArrayBuffer, sampleRate })
      }
    })
    engine.setRecordingHandler((data, sampleRate) => {
      if (window.voicehub && recordingActive.value) {
        window.voicehub.sendRecordingPcm({
          data: data.slice().buffer as ArrayBuffer,
          sampleRate,
        })
      }
    })
  } catch (error) {
    showToast(error instanceof Error ? error.message : '无法启动音频引擎')
  }
}

async function syncLocalInput(input: InputChannelConfig) {
  if (!input.enabled) {
    engine.removeLocalChannel(input.id)
    return
  }

  if (
    input.deviceId &&
    input.deviceId !== 'default' &&
    !inputDevices.value.some((device) => device.deviceId === input.deviceId)
  ) {
    input.deviceId = 'default'
    engine.removeLocalChannel(input.id)
    saveSoon()
  }

  try {
    await ensureEngine()
    await engine.addLocalChannel(input)
    delete inputErrors[input.id]
  } catch (error) {
    inputErrors[input.id] = error instanceof Error ? error.message : '麦克风启动失败'
  }
}

async function syncAllLocalInputs() {
  const wanted = new Set(config.value.inputs.filter((input) => input.enabled).map((input) => input.id))
  for (const input of config.value.inputs) {
    if (wanted.has(input.id)) {
      await syncLocalInput(input)
    } else {
      engine.removeLocalChannel(input.id)
    }
  }
}

async function startServer() {
  serverStarting.value = true
  serverError.value = ''
  try {
    const status = await window.voicehub.startServer(snapshot(config.value.server))
    serverStatus.value = normalizeServerStatus(status)
    showToast('内网接入服务已开启')
  } catch (error) {
    console.error('[VoiceHub] startServer failed', error)
    serverError.value = error instanceof Error ? error.message : String(error)
    showToast(serverError.value)
  } finally {
    serverStarting.value = false
  }
}

async function stopServer() {
  await window.voicehub.stopServer()
  serverStatus.value = normalizeServerStatus(await window.voicehub.getServerStatus())
  showToast('内网接入服务已停止')
}

async function toggleServer() {
  if (serverStatus.value.running) {
    await stopServer()
  } else {
    await startServer()
  }
}

async function toggleMaster() {
  config.value.masterEnabled = !config.value.masterEnabled
  await ensureEngine()
  engine.setMasterEnabled(config.value.masterEnabled)
  saveSoon()
  showToast(config.value.masterEnabled ? '课堂扩音已开启' : '课堂扩音已暂停')
}

function addInput() {
  if (config.value.inputs.length >= 6) {
    showToast('最多同时启用 6 路本机麦克风')
    return
  }
  const input: InputChannelConfig = {
    id: `local-${Date.now()}`,
    deviceId: '',
    label: `麦克风 ${config.value.inputs.length + 1}`,
    model: '自动识别',
    enabled: true,
    volume: 0.9,
    muted: false,
  }
  config.value.inputs.push(input)
  saveSoon()
  syncLocalInput(input)
}

function removeInput(id: string) {
  if (config.value.inputs.length <= 1) return
  const index = config.value.inputs.findIndex((input) => input.id === id)
  if (index === -1) return
  config.value.inputs.splice(index, 1)
  engine.removeLocalChannel(id)
  delete levels[id]
  saveSoon()
}

async function updateInput(id: string, patch: Partial<InputChannelConfig>) {
  const input = config.value.inputs.find((item) => item.id === id)
  if (!input) return
  const previousDeviceId = input.deviceId
  Object.assign(input, patch)

  if ('volume' in patch) engine.setLocalVolume(id, input.volume)
  if ('muted' in patch) engine.setLocalMuted(id, input.muted)
  if ('enabled' in patch) engine.setLocalEnabled(id, input.enabled)
  if ('deviceId' in patch && patch.deviceId !== previousDeviceId) {
    engine.removeLocalChannel(id)
    await syncLocalInput(input)
  }
  saveSoon()
}

function updateOutput(patch: Partial<OutputConfig>) {
  Object.assign(config.value.output, patch)
  if ('deviceId' in patch) {
    engine.setOutputDevice(config.value.output.deviceId)
  }
  if ('volume' in patch) {
    engine.setMasterVolume(config.value.output.volume)
  }
  saveSoon()
}

function setRemoteVolume(id: string, volume: number) {
  remoteVolumes[id] = volume
  engine.setRemoteVolume(id, volume)
}

function setRemoteMuted(id: string, muted: boolean) {
  engine.setRemoteMuted(id, muted)
}

async function disconnectRemote(id: string) {
  await window.voicehub.disconnectRemote(id)
  removeRemoteClient(id)
}

function addRemoteClient(client: RemoteClient) {
  if (remoteClients.value.some((item) => item.id === client.id)) return
  remoteClients.value.push(client)
  remoteVolumes[client.id] = 0.88
  levels[client.id] = 0
  engine.addRemoteChannel({ id: client.id, name: client.name, model: client.model })
}

function removeRemoteClient(id: string) {
  remoteClients.value = remoteClients.value.filter((client) => client.id !== id)
  engine.removeRemoteChannel(id)
  delete levels[id]
  delete remoteVolumes[id]
}

function appendTranscript(text: string) {
  const normalized = text.trim()
  if (!normalized) return
  if (transcriptLines.value.at(-1) === normalized) return
  transcriptLines.value.push(normalized)
  if (transcriptLines.value.length > 300) {
    transcriptLines.value.splice(0, transcriptLines.value.length - 300)
  }
}

async function generateSummary() {
  if (!canGenerate.value || summaryLoading.value) return
  const liveSelection = getSelectedSubtitleText()
  const sourceText = liveSelection || summaryInputText.value
  summaryLoading.value = true
  summaryError.value = ''
  try {
    const markdown = await window.voicehub.generateSummary({
      config: snapshot(config.value.summary),
      transcript: sourceText,
    })
    summaryText.value = markdown
    const saved = await window.voicehub.saveSummaryMarkdown({
      markdown,
      title: `课堂纪要-${localFileStamp()}`,
    })
    summarySavedPath.value = saved.filePath
    await refreshLibrary()
    showToast('课堂纪要已生成并保存为 Markdown')
  } catch (error) {
    summaryError.value = error instanceof Error ? error.message : String(error)
    showToast(summaryError.value)
  } finally {
    summaryLoading.value = false
  }
}

async function copyText(text: string, label = '内容') {
  if (!text) return
  await navigator.clipboard.writeText(text)
  showToast(`${label}已复制`)
}

async function exportTranscript() {
  if (!transcriptText.value) return
  const result = await window.voicehub.exportFile({
    kind: 'text',
    content: transcriptText.value,
    defaultName: `课堂转写-${localFileStamp()}.txt`,
  })
  if (result.saved) showToast('文件已导出')
}

async function exportSummary(format: 'md' | 'docx' | 'pdf') {
  if (!summaryText.value) return
  try {
    const extension = format
    const baseName = summarySavedPath.value
      ? summarySavedPath.value.split(/[\\/]/).pop()?.replace(/\.md$/i, '') || `课堂纪要-${localFileStamp()}`
      : `课堂纪要-${localFileStamp()}`
    const result = await window.voicehub.exportDocument({
      markdown: summaryText.value,
      format,
      defaultName: `${baseName}.${extension}`,
    })
    if (result.saved) showToast(`已导出 ${format.toUpperCase()}`)
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error))
  }
}

function clearTranscript() {
  transcriptLines.value = []
  selectedTranscript.value = ''
  showToast('字幕已清空')
}

function clearSummary() {
  summaryText.value = ''
  summaryError.value = ''
  summarySavedPath.value = ''
  showToast('纪要已清空')
}

async function openSettings() {
  await refreshDevices(false)
  await refreshStoragePaths()
  showSettings.value = true
}

async function saveSettings(nextConfig: VoiceHubConfig) {
  const oldServerEnabled = config.value.server.enabled
  config.value = nextConfig
  applyTheme(config.value.theme)
  await ensureEngine()
  await syncOutputDevice()
  engine.setMasterVolume(config.value.output.volume)
  engine.setMasterEnabled(config.value.masterEnabled)
  window.voicehub.configureAsr(snapshot(config.value.asr))
  await syncAllLocalInputs()
  await refreshDevices(false)

  if (config.value.server.enabled && !oldServerEnabled) {
    await startServer()
  } else if (!config.value.server.enabled && serverStatus.value.running) {
    await stopServer()
  } else if (config.value.server.enabled && serverStatus.value.running) {
    await startServer()
  }

  saveNow()
  await refreshStoragePaths()
  await refreshLibrary()
  showSettings.value = false
  showToast('设置已保存')
}

async function resetSettings() {
  const fresh = await window.voicehub.resetConfig()
  config.value = fresh
  applyTheme(config.value.theme)
  await ensureEngine()
  await refreshDevices(false)
  await syncOutputDevice()
  await syncAllLocalInputs()
  await window.voicehub.configureAsr(snapshot(config.value.asr))
  saveNow()
  await refreshStoragePaths()
  await refreshLibrary()
  showToast('已恢复默认设置')
}

async function pickModel() {
  const modelPath = await window.voicehub.pickModelFile()
  if (!modelPath) return
  config.value.asr.modelPath = modelPath
  asrStatus.value = await window.voicehub.configureAsr(snapshot(config.value.asr))
  saveSoon()
  showToast(asrStatus.value.ready ? '离线识别模型已加载' : asrStatus.value.message)
}

async function downloadRecommendedModel() {
  if (modelDownloading.value) return
  modelDownloading.value = true
  modelProgress.received = 0
  modelProgress.total = 0
  try {
    const modelPath = await window.voicehub.downloadModel()
    config.value.asr.modelPath = modelPath
    asrStatus.value = await window.voicehub.configureAsr(snapshot(config.value.asr))
    saveSoon()
    showToast(asrStatus.value.ready ? '推荐模型已下载并加载' : asrStatus.value.message)
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error))
  } finally {
    modelDownloading.value = false
  }
}

async function completeOnboarding(payload: {
  inputDeviceId: string
  outputDeviceId: string
  serverEnabled: boolean
  password: string
}) {
  config.value.onboarded = true
  if (config.value.inputs[0]) {
    config.value.inputs[0].deviceId = payload.inputDeviceId
    config.value.inputs[0].enabled = true
  }
  config.value.output.deviceId = payload.outputDeviceId
  config.value.server.enabled = payload.serverEnabled
  config.value.server.password = payload.password
  saveNow()

  applyTheme(config.value.theme)
  await ensureEngine()
  await syncOutputDevice()
  engine.setMasterVolume(config.value.output.volume)
  engine.setMasterEnabled(config.value.masterEnabled)
  await syncAllLocalInputs()
  await refreshDevices(false)
  window.voicehub.configureAsr(snapshot(config.value.asr))

  if (payload.serverEnabled) await startServer()
  showGuide.value = false
  showToast('初始设置完成')
}

function openGuide() {
  showGuide.value = true
}

async function openLibrary() {
  await refreshLibrary()
  showLibrary.value = true
}

async function copyServerUrl() {
  if (!serverStatus.value.url) return
  await navigator.clipboard.writeText(serverStatus.value.url)
  showToast('手机访问地址已复制')
}

function startLevelLoop() {
  if (levelTimer) clearInterval(levelTimer)
  levelTimer = setInterval(() => {
    for (const input of config.value.inputs) {
      levels[input.id] = engine.getLocalLevel(input.id)
    }
    for (const client of remoteClients.value) {
      levels[client.id] = engine.getRemoteLevel(client.id)
    }
  }, 110)
}

function registerEvents() {
  cleanupFns.push(
    window.voicehub.onServerStatus((status) => {
      serverStatus.value = normalizeServerStatus(status)
    }),
    window.voicehub.onRemoteConnected((client) => {
      addRemoteClient(client)
      showToast(`${client.name} 已接入`)
    }),
    window.voicehub.onRemoteDisconnected(({ id }) => {
      removeRemoteClient(id)
      showToast('手机音源已断开')
    }),
    window.voicehub.onRemoteAudio((payload) => {
      engine.playRemoteAudio(payload.id, payload.data, payload.sampleRate)
    }),
    window.voicehub.onAsrStatus((status) => {
      asrStatus.value = status
    }),
    window.voicehub.onAsrText((text) => {
      appendTranscript(text)
    }),
    window.voicehub.onModelProgress((progress) => {
      modelProgress.phase = progress.phase
      modelProgress.received = progress.received
      modelProgress.total = progress.total
    }),
    window.voicehub.onRecordingStopped((info) => {
      recordingActive.value = false
      recordingInfo.value = null
      lastRecordingPath.value = info.filePath
      stopRecordingTimer()
      refreshLibrary()
    }),
  )
}

onMounted(async () => {
  applyTheme(config.value.theme)
  gsap.from('.topbar', { opacity: 0, y: -14, duration: 0.45, ease: 'power2.out' })
  gsap.from('.workspace > *', {
    opacity: 0,
    y: 16,
    duration: 0.5,
    stagger: 0.08,
    delay: 0.08,
    ease: 'power2.out',
    clearProps: 'transform',
  })

  if (!window.voicehub) return

  try {
    config.value = await window.voicehub.loadConfig()
    applyTheme(config.value.theme)
  } catch {
    config.value = createDefaultConfig()
  }

  registerEvents()
  document.addEventListener('selectionchange', handleSelectionChange)
  navigator.mediaDevices?.addEventListener('devicechange', handleDeviceChange)
  await refreshDevices(false)
  await refreshStoragePaths()
  await refreshLibrary()
  try {
    await ensureEngine()
    await syncAllLocalInputs()
  } catch {
    // Local devices can be started later after explicit microphone permission.
  }
  await refreshDevices(false)

  asrStatus.value = await window.voicehub.getModelStatus()
  if (config.value.server.enabled) {
    await startServer()
  } else {
    serverStatus.value = normalizeServerStatus(await window.voicehub.getServerStatus())
  }

  startLevelLoop()
  if (!config.value.onboarded) {
    await nextTick()
    showGuide.value = true
  }
})

onBeforeUnmount(() => {
  if (saveTimer) clearTimeout(saveTimer)
  if (levelTimer) clearInterval(levelTimer)
  if (toastTimer) clearTimeout(toastTimer)
  if (recordingTimer) clearInterval(recordingTimer)
  dragState.value = null
  document.body.classList.remove('is-resizing')
  document.removeEventListener('selectionchange', handleSelectionChange)
  navigator.mediaDevices?.removeEventListener('devicechange', handleDeviceChange)
  for (const cleanup of cleanupFns) cleanup()
  engine.destroy()
})
</script>

<template>
  <div class="app-shell">
    <AppHeader
      :master-enabled="config.masterEnabled"
      :server-running="serverStatus.running"
      :asr-ready="asrStatus.ready"
      :theme="config.theme"
      :recording="recordingActive"
      @toggle-master="toggleMaster"
      @toggle-server="toggleServer"
      @open-settings="openSettings"
      @open-guide="openGuide"
      @open-library="openLibrary"
      @theme-change="(theme) => { config.theme = theme; applyTheme(theme); saveSoon() }"
    />

    <main class="workspace" :style="workspaceStyle">
      <div class="main-column">
        <SubtitlePanel
          :lines="transcriptLines"
          :asr-status="asrStatus"
          :recording="recordingActive"
          :recording-time="recordingElapsed"
          @copy="copyText(transcriptText, '课堂转写')"
          @export-text="exportTranscript"
          @clear="clearTranscript"
          @toggle-recording="toggleRecording"
        />

        <div
          class="panel-splitter horizontal"
          title="拖动调整字幕与纪要高度"
          @pointerdown="startPanelResize('horizontal', $event)"
        />

        <SummaryPanel
          :summary-text="summaryText"
          :loading="summaryLoading"
          :can-generate="canGenerate"
          :transcript-length="summaryInputText.length"
          :selected-length="selectedTranscriptLength"
          :saved-path="summarySavedPath"
          @generate="generateSummary"
          @copy="copyText(summaryText, '课堂纪要')"
          @export-markdown="exportSummary('md')"
          @export-word="exportSummary('docx')"
          @export-pdf="exportSummary('pdf')"
          @clear="clearSummary"
        />
      </div>

      <div
        class="panel-splitter vertical"
        title="拖动调整侧边栏宽度"
        @pointerdown="startPanelResize('vertical', $event)"
      />

      <aside class="side-column">
        <NetworkPanel
          :server-status="serverStatus"
          :server-starting="serverStarting"
          @start="startServer"
          @stop="stopServer"
          @copy-url="copyServerUrl"
        />
        <SourcePanel
          :config="config"
          :input-devices="inputDevices"
          :output-devices="outputDevices"
          :remote-clients="remoteClients"
          :levels="levels"
          :remote-volumes="remoteVolumes"
          :server-running="serverStatus.running"
          @add-input="addInput"
          @remove-input="removeInput"
          @update-input="updateInput"
          @update-output="updateOutput"
          @set-remote-volume="setRemoteVolume"
          @set-remote-muted="setRemoteMuted"
          @disconnect-remote="disconnectRemote"
          @toggle-master="toggleMaster"
          @refresh-devices="refreshDevices(true, true)"
        />
      </aside>
    </main>

    <SettingsDrawer
      :open="showSettings"
      :config="config"
      :asr-status="asrStatus"
      :server-status="serverStatus"
      :input-devices="inputDevices"
      :output-devices="outputDevices"
      :model-downloading="modelDownloading"
      :model-progress="modelProgress"
      :storage-paths="storagePaths"
      @close="showSettings = false"
      @save="saveSettings"
      @reset="resetSettings"
      @pick-model="pickModel"
      @download-model="downloadRecommendedModel"
    />

    <OnboardingOverlay
      :open="showGuide"
      :input-devices="inputDevices"
      :output-devices="outputDevices"
      :initial-input-device-id="config.inputs[0]?.deviceId || ''"
      :initial-output-device-id="config.output.deviceId"
      @close="showGuide = false"
      @complete="completeOnboarding"
    />

    <LibraryView
      :open="showLibrary"
      :snapshot="librarySnapshot"
      :loading="libraryLoading"
      @close="showLibrary = false"
      @refresh="refreshLibrary"
      @toast="showToast"
    />

    <Transition name="toast">
      <div v-if="toastMessage" class="toast">{{ toastMessage }}</div>
    </Transition>
  </div>
</template>

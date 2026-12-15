/// <reference types="vite/client" />

export {}

declare global {
  interface InputChannelConfig {
    id: string
    deviceId: string
    label: string
    model: string
    enabled: boolean
    volume: number
    muted: boolean
  }

  interface OutputConfig {
    deviceId: string
    label: string
    model: string
    volume: number
  }

  interface ServerConfig {
    enabled: boolean
    port: number
    password: string
    hotspot: {
      enabled: boolean
      ssid: string
      password: string
    }
  }

  interface AsrConfig {
    provider: 'sherpa' | 'browser'
    language: string
    modelPath: string
    tokensPath: string
    numThreads: number
    useItn: boolean
    fallbackToBrowser: boolean
  }

  interface SummaryConfig {
    baseUrl: string
    apiKey: string
    model: string
    temperature: number
    prompt: string
  }

  interface CaptureConfig {
    audioDirectory: string
    notesDirectory: string
  }

  interface VoiceHubConfig {
    onboarded: boolean
    theme: string
    masterEnabled: boolean
    inputs: InputChannelConfig[]
    output: OutputConfig
    server: ServerConfig
    asr: AsrConfig
    summary: SummaryConfig
    capture: CaptureConfig
  }

  interface ServerStatus {
    running: boolean
    ip: string
    port: number
    url: string
    qrDataUrl: string
    wifiQrDataUrl: string
    passwordEnabled: boolean
    clients: RemoteClient[]
    startedAt: number
  }

  interface RemoteClient {
    id: string
    name: string
    model: string
    sampleRate: number
    channelCount: number
    connectedAt: number
  }

  interface RemoteAudioPayload {
    id: string
    sampleRate: number
    channelCount: number
    data: ArrayBuffer | Uint8Array
  }

  interface AsrStatus {
    provider: string
    ready: boolean
    modelPath: string
    message: string
  }

  interface SummaryRequest {
    config: SummaryConfig
    transcript: string
  }

  interface ExportRequest {
    kind: 'text' | 'markdown' | 'docx' | 'pdf'
    content: string
    defaultName: string
  }

  interface StoragePaths {
    audioDirectory: string
    notesDirectory: string
  }

  interface RecordingInfo {
    id: string
    filePath: string
    name: string
    sampleRate: number
    startedAt: number
    duration: number
    size?: number
  }

  interface LibraryItem {
    name: string
    path: string
    url?: string
    size: number
    modifiedAt: number
  }

  interface LibrarySnapshot {
    audioDirectory: string
    notesDirectory: string
    recordings: LibraryItem[]
    notes: LibraryItem[]
  }

  interface VoiceHubApi {
    platform: string
    loadConfig(): Promise<VoiceHubConfig>
    saveConfig(config: VoiceHubConfig): Promise<VoiceHubConfig>
    resetConfig(): Promise<VoiceHubConfig>
    startServer(config: ServerConfig): Promise<ServerStatus>
    stopServer(): Promise<void>
    getServerStatus(): Promise<ServerStatus>
    disconnectRemote(id: string): Promise<void>
    generateSummary(payload: SummaryRequest): Promise<string>
    exportFile(payload: ExportRequest): Promise<{ saved: boolean; path?: string }>
    exportDocument(payload: { markdown: string; format: 'md' | 'docx' | 'pdf'; defaultName: string; filePath?: string }): Promise<{ saved: boolean; path?: string }>
    saveSummaryMarkdown(payload: { markdown: string; title?: string }): Promise<{ filePath: string; name: string }>
    getStoragePaths(): Promise<StoragePaths>
    pickStorageDirectory(kind: 'audio' | 'notes'): Promise<string>
    startRecording(payload: { sampleRate: number }): Promise<RecordingInfo>
    stopRecording(): Promise<RecordingInfo | null>
    getRecordingStatus(): Promise<{ active: boolean } & Partial<RecordingInfo>>
    sendRecordingPcm(payload: { data: ArrayBuffer; sampleRate: number }): void
    listLibrary(): Promise<LibrarySnapshot>
    readNote(filePath: string): Promise<string>
    openFolder(kind: 'audio' | 'notes'): Promise<boolean>
    pickModelFile(): Promise<string>
    pickDirectory(): Promise<string>
    getModelStatus(): Promise<AsrStatus>
    configureAsr(config: AsrConfig): Promise<AsrStatus>
    flushAsr(): Promise<void>
    downloadModel(): Promise<string>
    sendPcm(payload: { data: ArrayBuffer; sampleRate: number }): void
    openExternal(url: string): Promise<boolean>
    onRemoteConnected(callback: (client: RemoteClient) => void): () => void
    onRemoteDisconnected(callback: (payload: { id: string }) => void): () => void
    onRemoteAudio(callback: (payload: RemoteAudioPayload) => void): () => void
    onServerStatus(callback: (status: ServerStatus) => void): () => void
    onAsrStatus(callback: (status: AsrStatus) => void): () => void
    onAsrText(callback: (text: string) => void): () => void
    onModelProgress(callback: (progress: { phase: string; received: number; total: number }) => void): () => void
    onRecordingStopped(callback: (info: RecordingInfo) => void): () => void
  }

  interface Window {
    voicehub: VoiceHubApi
    webkitAudioContext?: typeof AudioContext
    SpeechRecognition?: typeof SpeechRecognition
    webkitSpeechRecognition?: typeof SpeechRecognition
  }
}

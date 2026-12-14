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

  interface VoiceHubConfig {
    onboarded: boolean
    theme: string
    masterEnabled: boolean
    inputs: InputChannelConfig[]
    output: OutputConfig
    server: ServerConfig
    asr: AsrConfig
    summary: SummaryConfig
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
    kind: 'text' | 'markdown'
    content: string
    defaultName: string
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
    pickModelFile(): Promise<string>
    pickDirectory(): Promise<string>
    getModelStatus(): Promise<AsrStatus>
    configureAsr(config: AsrConfig): Promise<AsrStatus>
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
  }

  interface Window {
    voicehub: VoiceHubApi
    webkitAudioContext?: typeof AudioContext
    SpeechRecognition?: typeof SpeechRecognition
    webkitSpeechRecognition?: typeof SpeechRecognition
  }
}

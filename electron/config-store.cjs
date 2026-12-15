const fs = require('fs')
const path = require('path')

const DEFAULT_CONFIG = {
  onboarded: false,
  theme: 'mint',
  masterEnabled: true,
  inputs: [
    {
      id: 'local-1',
      deviceId: '',
      label: '讲台麦克风',
      model: '自动识别',
      enabled: true,
      volume: 0.92,
      muted: false,
    },
  ],
  output: {
    deviceId: '',
    label: '教室音响',
    model: '自动识别',
    volume: 0.86,
  },
  server: {
    enabled: true,
    port: 47831,
    password: '',
    hotspot: {
      enabled: false,
      ssid: 'VoiceHub-Classroom',
      password: '12345678',
    },
  },
  asr: {
    provider: 'sherpa',
    language: 'auto',
    modelPath: '',
    tokensPath: '',
    numThreads: 4,
    useItn: true,
    fallbackToBrowser: true,
  },
  summary: {
    baseUrl: '',
    apiKey: '',
    model: '',
    temperature: 0.2,
    prompt: '你是一名严谨的课堂记录助手，请忠实于转写内容整理课堂笔记。',
  },
  capture: {
    audioDirectory: '',
    notesDirectory: '',
  },
}

function deepMerge(base, extra) {
  if (Array.isArray(base) || Array.isArray(extra)) {
    return Array.isArray(extra) ? extra : base
  }

  if (typeof base !== 'object' || base === null) {
    return extra === undefined ? base : extra
  }

  if (typeof extra !== 'object' || extra === null) {
    return extra === undefined ? base : extra
  }

  const result = { ...base }
  for (const [key, value] of Object.entries(extra)) {
    result[key] = deepMerge(result[key], value)
  }
  return result
}

class ConfigStore {
  constructor(filePath) {
    this.filePath = filePath
    this.data = this.read()
  }

  read() {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8')
      return deepMerge(DEFAULT_CONFIG, JSON.parse(raw))
    } catch {
      return structuredClone(DEFAULT_CONFIG)
    }
  }

  get(key) {
    if (!key) return this.data
    return key.split('.').reduce((value, part) => value?.[part], this.data)
  }

  set(key, value) {
    const parts = key.split('.')
    let cursor = this.data
    for (const part of parts.slice(0, -1)) {
      cursor[part] ||= {}
      cursor = cursor[part]
    }
    cursor[parts.at(-1)] = value
    this.persist()
    return this.data
  }

  replace(nextConfig) {
    this.data = deepMerge(DEFAULT_CONFIG, nextConfig)
    this.persist()
    return this.data
  }

  persist() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true })
    const tempPath = `${this.filePath}.tmp`
    fs.writeFileSync(tempPath, JSON.stringify(this.data, null, 2), 'utf8')
    fs.renameSync(tempPath, this.filePath)
  }
}

module.exports = {
  ConfigStore,
  DEFAULT_CONFIG,
}

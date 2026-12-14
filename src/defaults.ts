export function createDefaultConfig(): VoiceHubConfig {
  return {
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
      prompt:
        '你是一名严谨的课堂记录助手。请根据课堂转写文本整理课堂纪要，输出：一、课堂知识点；二、核心要点；三、关键词；四、待办或疑问。保留中英文原文中的关键术语。',
    },
  }
}

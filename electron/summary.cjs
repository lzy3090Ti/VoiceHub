const axios = require('axios')

function normalizeEndpoint(baseUrl) {
  let value = String(baseUrl || '').trim().replace(/\/+$/, '')
  if (!value) return ''
  if (value.endsWith('/chat/completions')) return value
  return `${value}/chat/completions`
}

async function generateSummary(config, transcript) {
  const endpoint = normalizeEndpoint(config.baseUrl)
  if (!endpoint) {
    throw new Error('请先填写大模型接口地址')
  }
  if (!config.apiKey) {
    throw new Error('请先填写 API Key')
  }
  if (!config.model) {
    throw new Error('请先填写模型名称')
  }
  if (!transcript.trim()) {
    throw new Error('当前没有可总结的课堂转写文本')
  }

  const prompt =
    config.prompt ||
    '你是一名严谨的课堂记录助手。请根据课堂转写文本整理课堂纪要，输出：一、课堂知识点；二、核心要点；三、关键词；四、待办或疑问。'

  const response = await axios.post(
    endpoint,
    {
      model: config.model,
      temperature: Number(config.temperature ?? 0.2),
      messages: [
        {
          role: 'system',
          content: prompt,
        },
        {
          role: 'user',
          content: `以下是课堂实时转写文本，请整理纪要：\n\n${transcript}`,
        },
      ],
    },
    {
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: 120000,
    },
  )

  const content = response.data?.choices?.[0]?.message?.content
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('大模型接口未返回有效纪要')
  }

  return content.trim()
}

module.exports = {
  generateSummary,
  normalizeEndpoint,
}

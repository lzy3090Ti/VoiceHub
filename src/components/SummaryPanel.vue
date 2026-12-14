<script setup lang="ts">
import { Bot, Copy, Download, FileText, Sparkles, Trash2 } from 'lucide-vue-next'

defineProps<{
  summaryText: string
  loading: boolean
  canGenerate: boolean
  transcriptLength: number
}>()

const emit = defineEmits<{
  generate: []
  copy: []
  exportMarkdown: []
  clear: []
}>()
</script>

<template>
  <section class="panel summary-panel">
    <header class="panel-header">
      <div>
        <span class="eyebrow">AI Minutes</span>
        <h2>课堂纪要</h2>
      </div>
      <div class="panel-actions">
        <span class="count-chip">{{ transcriptLength }} 字转写</span>
        <button class="icon-button" type="button" title="复制纪要" :disabled="!summaryText" @click="emit('copy')">
          <Copy :size="17" />
        </button>
        <button class="icon-button" type="button" title="导出 Markdown" :disabled="!summaryText" @click="emit('exportMarkdown')">
          <Download :size="17" />
        </button>
        <button class="icon-button" type="button" title="清空纪要" :disabled="!summaryText" @click="emit('clear')">
          <Trash2 :size="17" />
        </button>
      </div>
    </header>

    <div class="summary-content">
      <div v-if="!summaryText" class="summary-empty">
        <Bot :size="30" />
        <span>{{ canGenerate ? '生成纪要前可先检查外部接口配置' : '请先在高级设置中填写大模型接口信息' }}</span>
      </div>
      <div v-else class="summary-markdown">
        <FileText :size="18" />
        <pre>{{ summaryText }}</pre>
      </div>
    </div>

    <footer class="summary-footer">
      <button
        class="primary-button"
        type="button"
        :disabled="!canGenerate || loading"
        @click="emit('generate')"
      >
        <Sparkles :size="17" />
        {{ loading ? '正在生成纪要…' : '生成课堂纪要' }}
      </button>
    </footer>
  </section>
</template>

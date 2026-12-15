<script setup lang="ts">
import { Bot, Copy, Download, FileDown, FileText, FileType2, Sparkles, Trash2 } from 'lucide-vue-next'
import MarkdownView from './MarkdownView.vue'

defineProps<{
  summaryText: string
  loading: boolean
  canGenerate: boolean
  transcriptLength: number
  selectedLength: number
  savedPath: string
}>()

const emit = defineEmits<{
  generate: []
  copy: []
  exportMarkdown: []
  exportWord: []
  exportPdf: []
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
        <span class="count-chip">
          {{ selectedLength ? `已选 ${selectedLength} 字` : `全部 ${transcriptLength} 字` }}
        </span>
        <button class="icon-button" type="button" title="复制纪要" :disabled="!summaryText" @click="emit('copy')">
          <Copy :size="17" />
        </button>
        <button class="icon-button" type="button" title="导出 Markdown" :disabled="!summaryText" @click="emit('exportMarkdown')">
          <Download :size="17" />
        </button>
        <button class="icon-button" type="button" title="导出 Word" :disabled="!summaryText" @click="emit('exportWord')">
          <FileDown :size="17" />
        </button>
        <button class="icon-button" type="button" title="导出 PDF" :disabled="!summaryText" @click="emit('exportPdf')">
          <FileType2 :size="17" />
        </button>
        <button class="icon-button" type="button" title="清空纪要" :disabled="!summaryText" @click="emit('clear')">
          <Trash2 :size="17" />
        </button>
      </div>
    </header>

    <div class="summary-content">
      <div v-if="!summaryText" class="summary-empty">
        <Bot :size="30" />
        <span>{{ loading ? '正在生成课堂笔记…' : canGenerate ? '可在字幕里选中一段文字，再生成对应纪要' : '请先在高级设置中填写大模型接口信息' }}</span>
      </div>
      <div v-else class="summary-markdown">
        <MarkdownView :source="summaryText" />
      </div>
    </div>

    <footer class="summary-footer">
      <div v-if="savedPath" class="summary-saved-path" :title="savedPath">
        <FileText :size="14" />
        <span>已保存 Markdown · {{ savedPath }}</span>
      </div>
      <button
        class="primary-button"
        type="button"
        :disabled="!canGenerate || loading"
        @mousedown.prevent
        @click="emit('generate')"
      >
        <Sparkles :size="17" />
        {{ loading ? '正在生成纪要…' : selectedLength ? '总结选中文本' : '生成课堂纪要' }}
      </button>
    </footer>
  </section>
</template>

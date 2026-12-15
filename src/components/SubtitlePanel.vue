<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import gsap from 'gsap'
import { Captions, Circle, Copy, Download, Languages, Square, Trash2 } from 'lucide-vue-next'

const props = defineProps<{
  lines: string[]
  asrStatus: AsrStatus
  recording: boolean
  recordingTime: string
}>()

const emit = defineEmits<{
  copy: []
  exportText: []
  clear: []
  toggleRecording: []
}>()

const list = ref<HTMLElement | null>(null)

watch(
  () => props.lines.length,
  async (next, previous) => {
    if (next <= (previous || 0)) return
    await nextTick()
    const items = list.value?.querySelectorAll('.subtitle-line')
    const last = items?.[items.length - 1]
    if (last) {
      gsap.fromTo(
        last,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out' },
      )
      last.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
  },
)
</script>

<template>
  <section class="panel subtitle-panel">
    <header class="panel-header">
      <div>
        <span class="eyebrow">Live Captions</span>
        <h2>课堂实时字幕</h2>
      </div>
      <div class="panel-actions">
        <span class="asr-chip" :class="{ ready: asrStatus.ready }">
          <Languages :size="14" />
          {{ recording ? (asrStatus.ready ? '离线识别中' : '录音中 · 字幕待命') : '转写未开启' }}
        </span>
        <button
          class="record-button"
          :class="{ active: recording }"
          type="button"
          :title="recording ? '结束录音与转写并保存 WAV' : '开始实时录音与转写'"
          @click="emit('toggleRecording')"
        >
          <Square v-if="recording" :size="12" fill="currentColor" />
          <Circle v-else :size="12" fill="currentColor" />
          <span>{{ recording ? `结束 ${recordingTime}` : '录音与转写' }}</span>
        </button>
        <button class="icon-button" type="button" title="复制全部转写" @click="emit('copy')">
          <Copy :size="17" />
        </button>
        <button class="icon-button" type="button" title="导出 TXT" @click="emit('exportText')">
          <Download :size="17" />
        </button>
        <button class="icon-button" type="button" title="清空字幕" @click="emit('clear')">
          <Trash2 :size="17" />
        </button>
      </div>
    </header>

    <div ref="list" class="subtitle-list">
      <div v-if="!lines.length" class="subtitle-empty">
        <Captions :size="30" />
        <span>{{ recording ? '正在监听输入，识别文本会实时出现在这里' : '点击“录音与转写”开始录制并生成字幕' }}</span>
      </div>
      <div v-for="(line, index) in lines" :key="`${index}-${line}`" class="subtitle-line" :class="{ latest: index === lines.length - 1 }">
        <span class="line-index">{{ String(index + 1).padStart(2, '0') }}</span>
        <p>{{ line }}</p>
      </div>
    </div>
  </section>
</template>

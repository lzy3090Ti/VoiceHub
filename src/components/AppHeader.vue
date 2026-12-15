<script setup lang="ts">
import {
  AudioLines,
  CircleHelp,
  LibraryBig,
  Power,
  RadioTower,
  Settings2,
} from 'lucide-vue-next'

defineProps<{
  masterEnabled: boolean
  serverRunning: boolean
  asrReady: boolean
  theme: string
  recording: boolean
}>()

const emit = defineEmits<{
  toggleMaster: []
  toggleServer: []
  openSettings: []
  openGuide: []
  openLibrary: []
  themeChange: [theme: string]
}>()
</script>

<template>
  <header class="topbar">
    <div class="brand">
      <div class="brand-icon">
        <AudioLines :size="20" :stroke-width="2.2" />
      </div>
      <div class="brand-copy">
        <strong>课声通</strong>
        <span>VoiceHub</span>
      </div>
    </div>

    <div class="topbar-actions">
      <div class="status-cluster">
        <span
          class="status-chip"
          :class="{ online: serverRunning, warn: !serverRunning }"
          :title="serverRunning ? '内网接入服务已开启' : '内网接入服务未开启'"
        >
          <RadioTower :size="14" />
          {{ serverRunning ? '内网在线' : '服务关闭' }}
        </span>
        <span
          class="status-chip"
          :class="{ online: asrReady, warn: !asrReady }"
          :title="asrReady ? '本地离线转写已就绪' : '本地离线模型未配置'"
        >
          <span class="mini-dot" />
          {{ asrReady ? '离线转写' : '字幕待命' }}
        </span>
      </div>

      <label class="theme-picker" title="切换配色">
        <select
          :value="theme"
          @change="emit('themeChange', ($event.target as HTMLSelectElement).value)"
        >
          <option value="mint">青瓷</option>
          <option value="clay">陶土</option>
          <option value="mist">雾蓝</option>
        </select>
      </label>

      <button
        class="nav-button"
        :class="{ recording }"
        type="button"
        title="查看全部录音与课堂笔记"
        @click="emit('openLibrary')"
      >
        <LibraryBig :size="17" />
        <span>资料库</span>
        <i v-if="recording" />
      </button>

      <button
        class="icon-button"
        type="button"
        title="使用引导"
        @click="emit('openGuide')"
      >
        <CircleHelp :size="19" />
      </button>

      <button
        class="icon-button"
        type="button"
        title="高级设置"
        @click="emit('openSettings')"
      >
        <Settings2 :size="19" />
      </button>

      <button
        class="power-button"
        :class="{ active: masterEnabled }"
        type="button"
        :title="masterEnabled ? '停止扩音与采集' : '开始扩音与采集'"
        @click="emit('toggleMaster')"
      >
        <Power :size="18" />
        <span>{{ masterEnabled ? '课堂运行中' : '开始上课' }}</span>
      </button>
    </div>
  </header>
</template>

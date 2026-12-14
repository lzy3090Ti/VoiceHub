<script setup lang="ts">
import {
  MonitorSpeaker,
  Plus,
  Power,
  RefreshCw,
  Smartphone,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-vue-next'
import MiniWaveform from './MiniWaveform.vue'

defineProps<{
  config: VoiceHubConfig
  inputDevices: MediaDeviceInfo[]
  outputDevices: MediaDeviceInfo[]
  remoteClients: RemoteClient[]
  levels: Record<string, number>
  remoteVolumes: Record<string, number>
  serverRunning: boolean
}>()

const emit = defineEmits<{
  addInput: []
  removeInput: [id: string]
  updateInput: [id: string, patch: Partial<InputChannelConfig>]
  updateOutput: [patch: Partial<OutputConfig>]
  setRemoteVolume: [id: string, volume: number]
  setRemoteMuted: [id: string, muted: boolean]
  disconnectRemote: [id: string]
  toggleMaster: []
  refreshDevices: []
}>()

function levelPercent(id: string) {
  return `${Math.min(100, Math.round((arguments[1] ?? 0) * 100))}%`
}
</script>

<template>
  <section class="panel source-panel">
    <header class="panel-header">
      <div>
        <span class="eyebrow">Audio Routing</span>
        <h2>音源与输出</h2>
      </div>
      <button class="icon-button" type="button" title="刷新设备列表" @click="emit('refreshDevices')">
        <RefreshCw :size="17" />
      </button>
    </header>

    <div class="master-row">
      <div class="master-copy">
        <div class="master-icon" :class="{ active: config.masterEnabled }">
          <MonitorSpeaker :size="21" />
        </div>
        <div>
          <strong>课堂扩音</strong>
          <span>{{ config.masterEnabled ? '混音输出已开启' : '当前未输出到音响' }}</span>
        </div>
      </div>
      <button
        class="switch"
        :class="{ on: config.masterEnabled }"
        type="button"
        @click="emit('toggleMaster')"
      >
        <span />
      </button>
    </div>

    <div class="source-group">
      <div class="group-title">
        <span>本机麦克风</span>
        <button class="text-button" type="button" @click="emit('addInput')">
          <Plus :size="15" />
          添加
        </button>
      </div>

      <div class="source-list">
        <article v-for="(input, index) in config.inputs" :key="input.id" class="source-item">
          <div class="source-head">
            <div class="source-identity">
              <span class="source-index">{{ index + 1 }}</span>
              <div>
                <input
                  class="inline-input"
                  :value="input.label"
                  type="text"
                  @change="emit('updateInput', input.id, { label: ($event.target as HTMLInputElement).value })"
                />
                <small>{{ input.model || '未填写型号' }}</small>
              </div>
            </div>
            <div class="source-actions">
              <button
                class="mini-icon-button"
                :class="{ active: !input.muted && input.enabled }"
                type="button"
                :title="input.muted ? '取消静音' : '静音'"
                @click="emit('updateInput', input.id, { muted: !input.muted })"
              >
                <VolumeX v-if="input.muted" :size="16" />
                <Volume2 v-else :size="16" />
              </button>
              <button
                class="mini-icon-button danger"
                type="button"
                title="移除该路输入"
                :disabled="config.inputs.length <= 1"
                @click="emit('removeInput', input.id)"
              >
                <Trash2 :size="16" />
              </button>
            </div>
          </div>

          <div class="source-fields">
            <select
              :value="input.deviceId"
              @change="emit('updateInput', input.id, { deviceId: ($event.target as HTMLSelectElement).value })"
            >
              <option value="">系统默认麦克风</option>
              <option v-for="device in inputDevices" :key="device.deviceId" :value="device.deviceId">
                {{ device.label || `输入设备 ${device.deviceId.slice(0, 8)}` }}
              </option>
            </select>
            <input
              :value="input.model"
              type="text"
              placeholder="型号备注"
              @change="emit('updateInput', input.id, { model: ($event.target as HTMLInputElement).value })"
            />
          </div>

          <div class="level-row">
            <div class="level-track">
              <span :style="{ width: `${Math.min(100, (levels[input.id] || 0) * 100)}%` }" />
            </div>
            <input
              :value="input.volume"
              type="range"
              min="0"
              max="1"
              step="0.01"
              @input="emit('updateInput', input.id, { volume: Number(($event.target as HTMLInputElement).value) })"
            />
            <strong>{{ Math.round(input.volume * 100) }}%</strong>
          </div>
          <MiniWaveform :level="levels[input.id] || 0" class="source-waveform" />
        </article>
      </div>
    </div>

    <div class="source-group">
      <div class="group-title">
        <span>手机远端音源</span>
        <span class="group-badge">{{ remoteClients.length }} 在线</span>
      </div>

      <div v-if="!remoteClients.length" class="empty-sources">
        <Smartphone :size="21" />
        <span>{{ serverRunning ? '等待手机扫码接入' : '请先开启内网服务' }}</span>
      </div>

      <div v-else class="source-list">
        <article v-for="client in remoteClients" :key="client.id" class="source-item remote">
          <div class="source-head">
            <div class="source-identity">
              <span class="source-index phone">
                <Smartphone :size="15" />
              </span>
              <div>
                <strong>{{ client.name }}</strong>
                <small>{{ client.model }}</small>
              </div>
            </div>
            <button
              class="mini-icon-button danger"
              type="button"
              title="断开该手机"
              @click="emit('disconnectRemote', client.id)"
            >
              <Power :size="16" />
            </button>
          </div>

          <div class="level-row">
            <div class="level-track">
              <span :style="{ width: `${Math.min(100, (levels[client.id] || 0) * 100)}%` }" />
            </div>
            <input
              :value="remoteVolumes[client.id] || 0.88"
              type="range"
              min="0"
              max="1"
              step="0.01"
              @input="emit('setRemoteVolume', client.id, Number(($event.target as HTMLInputElement).value))"
            />
            <strong>{{ Math.round((remoteVolumes[client.id] || 0.88) * 100) }}%</strong>
          </div>
          <MiniWaveform :level="levels[client.id] || 0" color="var(--accent)" class="source-waveform" />
        </article>
      </div>
    </div>

    <div class="output-block">
      <div class="group-title">
        <span>输出音响</span>
        <span class="group-badge">{{ config.output.model || '自动识别' }}</span>
      </div>
      <div class="output-grid">
        <select
          :value="config.output.deviceId"
          @change="emit('updateOutput', { deviceId: ($event.target as HTMLSelectElement).value })"
        >
          <option value="">系统默认音响</option>
          <option v-for="device in outputDevices" :key="device.deviceId" :value="device.deviceId">
            {{ device.label || `输出设备 ${device.deviceId.slice(0, 8)}` }}
          </option>
        </select>
        <input
          :value="config.output.model"
          type="text"
          placeholder="型号备注"
          @change="emit('updateOutput', { model: ($event.target as HTMLInputElement).value })"
        />
      </div>
      <div class="level-row">
        <div class="level-track">
          <span :style="{ width: `${config.output.volume * 100}%` }" />
        </div>
        <input
          :value="config.output.volume"
          type="range"
          min="0"
          max="1"
          step="0.01"
          @input="emit('updateOutput', { volume: Number(($event.target as HTMLInputElement).value) })"
        />
        <strong>{{ Math.round(config.output.volume * 100) }}%</strong>
      </div>
    </div>
  </section>
</template>

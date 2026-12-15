<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  AudioLines,
  Bot,
  Download,
  FolderOpen,
  Network,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  Trash2,
  X,
} from 'lucide-vue-next'
import { createDefaultConfig } from '../defaults'

const props = defineProps<{
  open: boolean
  config: VoiceHubConfig
  asrStatus: AsrStatus
  serverStatus: ServerStatus
  inputDevices: MediaDeviceInfo[]
  outputDevices: MediaDeviceInfo[]
  modelDownloading: boolean
  modelProgress: { phase: string; received: number; total: number }
  storagePaths: StoragePaths
}>()

const emit = defineEmits<{
  close: []
  save: [config: VoiceHubConfig]
  reset: []
  pickModel: []
  downloadModel: []
}>()

const tabs = [
  { id: 'audio', label: '音频', icon: AudioLines },
  { id: 'network', label: '内网', icon: Network },
  { id: 'asr', label: '识别', icon: Settings2 },
  { id: 'summary', label: '纪要', icon: Bot },
  { id: 'storage', label: '存储', icon: FolderOpen },
  { id: 'appearance', label: '外观', icon: Palette },
]

const activeTab = ref('audio')
const draft = ref<VoiceHubConfig>(createDefaultConfig())

watch(
  () => props.open,
  (open) => {
    if (open) {
      draft.value = JSON.parse(JSON.stringify(props.config))
      activeTab.value = 'audio'
    }
  },
)

function save() {
  emit('save', JSON.parse(JSON.stringify(draft.value)))
}

function addInput() {
  draft.value.inputs.push({
    id: `local-${Date.now()}`,
    deviceId: '',
    label: `麦克风 ${draft.value.inputs.length + 1}`,
    model: '自动识别',
    enabled: true,
    volume: 0.9,
    muted: false,
  })
}

function removeInput(index: number) {
  if (draft.value.inputs.length <= 1) return
  draft.value.inputs.splice(index, 1)
}

function openWindowsHotspotSettings() {
  window.voicehub.openExternal('ms-settings:network-mobilehotspot')
}

const resolvedStoragePaths = computed(() => ({
  audioDirectory: draft.value.capture.audioDirectory || props.storagePaths.audioDirectory,
  notesDirectory: draft.value.capture.notesDirectory || props.storagePaths.notesDirectory,
}))

async function pickStorageDirectory(kind: 'audio' | 'notes') {
  const directory = await window.voicehub.pickStorageDirectory(kind)
  if (!directory) return
  if (kind === 'audio') draft.value.capture.audioDirectory = directory
  else draft.value.capture.notesDirectory = directory
}
</script>

<template>
  <Teleport to="body">
    <Transition name="drawer">
      <div v-if="open" class="drawer-backdrop" @click.self="emit('close')">
        <aside class="settings-drawer">
          <header class="drawer-header">
            <div>
              <span class="eyebrow">VoiceHub</span>
              <h2>高级设置</h2>
            </div>
            <button class="icon-button" type="button" title="关闭" @click="emit('close')">
              <X :size="19" />
            </button>
          </header>

          <nav class="drawer-tabs">
            <button
              v-for="tab in tabs"
              :key="tab.id"
              type="button"
              :class="{ active: activeTab === tab.id }"
              @click="activeTab = tab.id"
            >
              <component :is="tab.icon" :size="17" />
              {{ tab.label }}
            </button>
          </nav>

          <div class="drawer-body">
            <template v-if="activeTab === 'audio'">
              <section class="settings-section">
                <div class="section-heading">
                  <strong>本机麦克风</strong>
                  <span>可分别设置每路输入的名称与型号</span>
                </div>

                <div class="input-list">
                  <article v-for="(input, index) in draft.inputs" :key="input.id" class="input-editor">
                    <div class="input-editor-title">
                      <span class="source-index">{{ index + 1 }}</span>
                      <input v-model="input.label" type="text" />
                      <button
                        class="mini-icon-button danger"
                        type="button"
                        title="移除该路输入"
                        :disabled="draft.inputs.length <= 1"
                        @click="removeInput(index)"
                      >
                        <Trash2 :size="16" />
                      </button>
                    </div>
                    <div class="input-editor-grid">
                      <label>
                        <span>设备</span>
                        <select v-model="input.deviceId">
                          <option value="">系统默认麦克风</option>
                          <option v-for="device in inputDevices" :key="device.deviceId" :value="device.deviceId">
                            {{ device.label || `输入设备 ${device.deviceId.slice(0, 8)}` }}
                          </option>
                        </select>
                      </label>
                      <label>
                        <span>型号备注</span>
                        <input v-model="input.model" type="text" placeholder="例如：领夹麦、USB 无线麦" />
                      </label>
                    </div>
                    <div class="range-row">
                      <span>音量</span>
                      <input v-model.number="input.volume" type="range" min="0" max="1" step="0.01" />
                      <strong>{{ Math.round(input.volume * 100) }}%</strong>
                    </div>
                  </article>
                </div>

                <button class="soft-button full" type="button" @click="addInput">
                  <Plus :size="17" />
                  添加一路本机麦克风
                </button>
              </section>

              <section class="settings-section">
                <div class="section-heading">
                  <strong>输出音响</strong>
                  <span>混音后输出到教室大屏音响</span>
                </div>
                <div class="compact-grid">
                  <label>
                    <span>输出设备</span>
                    <select v-model="draft.output.deviceId">
                      <option value="">系统默认音响</option>
                      <option v-for="device in outputDevices" :key="device.deviceId" :value="device.deviceId">
                        {{ device.label || `输出设备 ${device.deviceId.slice(0, 8)}` }}
                      </option>
                    </select>
                  </label>
                  <label>
                    <span>型号备注</span>
                    <input v-model="draft.output.model" type="text" />
                  </label>
                </div>
                <div class="range-row">
                  <span>主音量</span>
                  <input v-model.number="draft.output.volume" type="range" min="0" max="1" step="0.01" />
                  <strong>{{ Math.round(draft.output.volume * 100) }}%</strong>
                </div>
              </section>
            </template>

            <template v-else-if="activeTab === 'network'">
              <section class="settings-section">
                <div class="section-heading">
                  <strong>内网接入服务</strong>
                  <span>手机扫码后通过 HTTPS + WSS 推流</span>
                </div>
                <div class="toggle-row">
                  <div>
                    <strong>自动启动服务</strong>
                    <span>打开软件后自动生成二维码</span>
                  </div>
                  <button
                    class="switch"
                    :class="{ on: draft.server.enabled }"
                    type="button"
                    @click="draft.server.enabled = !draft.server.enabled"
                  >
                    <span />
                  </button>
                </div>
                <div class="compact-grid">
                  <label>
                    <span>服务端口</span>
                    <input v-model.number="draft.server.port" type="number" min="1024" max="65535" />
                  </label>
                  <label>
                    <span>接入密码</span>
                    <input v-model="draft.server.password" type="password" placeholder="留空表示不设密码" />
                  </label>
                </div>

                <div class="toggle-row">
                  <div>
                    <strong>Windows 热点二维码</strong>
                    <span>让手机先扫码连接电脑热点</span>
                  </div>
                  <button
                    class="switch"
                    :class="{ on: draft.server.hotspot.enabled }"
                    type="button"
                    @click="draft.server.hotspot.enabled = !draft.server.hotspot.enabled"
                  >
                    <span />
                  </button>
                </div>

                <div v-if="draft.server.hotspot.enabled" class="compact-grid">
                  <label>
                    <span>热点名称 SSID</span>
                    <input v-model="draft.server.hotspot.ssid" type="text" />
                  </label>
                  <label>
                    <span>热点密码</span>
                    <input v-model="draft.server.hotspot.password" type="text" />
                  </label>
                </div>

                <button
                  class="soft-button full"
                  type="button"
                  @click="openWindowsHotspotSettings"
                >
                  打开 Windows 移动热点设置
                </button>
              </section>

              <section class="settings-section">
                <div class="section-heading">
                  <strong>当前服务</strong>
                  <span>仅在课堂热点内网可用</span>
                </div>
                <div class="server-fact">
                  <span>{{ serverStatus.running ? '服务运行中' : '服务未启动' }}</span>
                  <strong>{{ serverStatus.url || '尚未生成访问地址' }}</strong>
                  <small v-if="serverStatus.clients?.length">
                    {{ serverStatus.clients.length }} 台手机在线
                  </small>
                </div>
              </section>
            </template>

            <template v-else-if="activeTab === 'asr'">
              <section class="settings-section">
                <div class="section-heading">
                  <strong>本地离线转写</strong>
                  <span>推荐使用 sherpa-onnx + SenseVoice，模型不离开本机</span>
                </div>
                <div class="status-banner" :class="{ ready: asrStatus.ready }">
                  <span class="mini-dot" />
                  {{ asrStatus.message }}
                </div>
                <div class="compact-grid">
                  <label>
                    <span>识别后端</span>
                    <select v-model="draft.asr.provider">
                      <option value="sherpa">sherpa-onnx 离线</option>
                      <option value="browser">浏览器演示转写</option>
                    </select>
                  </label>
                  <label>
                    <span>语言</span>
                    <select v-model="draft.asr.language">
                      <option value="auto">自动识别中英</option>
                      <option value="zh">中文优先</option>
                      <option value="en">英文优先</option>
                    </select>
                  </label>
                </div>
                <label class="path-field">
                  <span>SenseVoice ONNX 模型</span>
                  <div>
                    <input v-model="draft.asr.modelPath" type="text" placeholder="选择 model.onnx" readonly />
                    <button class="soft-button" type="button" @click="emit('pickModel')">
                      <FolderOpen :size="16" />
                      选择
                    </button>
                  </div>
                </label>
                <div class="model-download">
                  <button
                    class="soft-button"
                    type="button"
                    :disabled="modelDownloading"
                    @click="emit('downloadModel')"
                  >
                    <Download :size="16" />
                    {{ modelDownloading ? '正在下载推荐模型' : '下载推荐 SenseVoice 模型' }}
                  </button>
                  <div v-if="modelDownloading" class="download-progress">
                    <span>
                      {{
                        modelProgress.total
                          ? `${Math.round((modelProgress.received / modelProgress.total) * 100)}%`
                          : `${Math.round(modelProgress.received / 1024 / 1024)} MB`
                      }}
                    </span>
                    <div class="level-track">
                      <span
                        :style="{
                          width: `${modelProgress.total ? (modelProgress.received / modelProgress.total) * 100 : 0}%`,
                        }"
                      />
                    </div>
                  </div>
                </div>
                <div class="range-row">
                  <span>推理线程</span>
                  <input v-model.number="draft.asr.numThreads" type="range" min="1" max="16" step="1" />
                  <strong>{{ draft.asr.numThreads }}</strong>
                </div>
              </section>
            </template>

            <template v-else-if="activeTab === 'summary'">
              <section class="settings-section">
                <div class="section-heading">
                  <strong>AI 课堂纪要</strong>
                  <span>仅生成纪要时请求使用者配置的外部接口</span>
                </div>
                <div class="stack-fields">
                  <label>
                    <span>接口地址</span>
                    <input v-model="draft.summary.baseUrl" type="text" placeholder="https://api.example.com/v1" />
                  </label>
                  <label>
                    <span>API Key</span>
                    <input v-model="draft.summary.apiKey" type="password" placeholder="sk-..." />
                  </label>
                  <label>
                    <span>模型名称</span>
                    <input v-model="draft.summary.model" type="text" placeholder="例如：gpt-4o-mini / qwen-plus" />
                  </label>
                  <label>
                    <span>摘要提示词</span>
                    <textarea v-model="draft.summary.prompt" rows="7" />
                  </label>
                </div>
              </section>
            </template>

            <template v-else-if="activeTab === 'storage'">
              <section class="settings-section">
                <div class="section-heading">
                  <strong>课堂录音</strong>
                  <span>开始录音与转写后，混音音频会实时写入 WAV 文件；结束录制后文件会保留。</span>
                </div>
                <label class="path-field">
                  <span>录音保存位置</span>
                  <div>
                    <input :value="resolvedStoragePaths.audioDirectory" type="text" readonly />
                    <button class="soft-button" type="button" @click="pickStorageDirectory('audio')">
                      <FolderOpen :size="16" />
                      更改
                    </button>
                  </div>
                </label>
              </section>

              <section class="settings-section">
                <div class="section-heading">
                  <strong>课堂笔记</strong>
                  <span>AI 生成的结构化笔记默认保存为 Markdown，可在资料库中继续查看和导出。</span>
                </div>
                <label class="path-field">
                  <span>笔记保存位置</span>
                  <div>
                    <input :value="resolvedStoragePaths.notesDirectory" type="text" readonly />
                    <button class="soft-button" type="button" @click="pickStorageDirectory('notes')">
                      <FolderOpen :size="16" />
                      更改
                    </button>
                  </div>
                </label>
              </section>

              <section class="settings-section">
                <div class="section-heading">
                  <strong>保存规则</strong>
                  <span>录音文件不会在结束后自动删除。AI 纪要固定保存为 `.md`，可在资料库导出 Word 或 PDF。</span>
                </div>
                <div class="status-banner ready">
                  <span class="mini-dot" />
                  默认路径位于系统的“文稿/VoiceHub”目录
                </div>
              </section>
            </template>

            <template v-else>
              <section class="settings-section">
                <div class="section-heading">
                  <strong>界面配色</strong>
                  <span>低饱和 M3E 风格，适合教室大屏长时间查看</span>
                </div>
                <div class="theme-options">
                  <button
                    v-for="item in [
                      { id: 'mint', label: '青瓷', color: '#58796e' },
                      { id: 'clay', label: '陶土', color: '#846a5b' },
                      { id: 'mist', label: '雾蓝', color: '#5d7286' },
                    ]"
                    :key="item.id"
                    type="button"
                    :class="{ active: draft.theme === item.id }"
                    @click="draft.theme = item.id"
                  >
                    <span class="theme-swatch" :style="{ background: item.color }" />
                    {{ item.label }}
                  </button>
                </div>
              </section>
            </template>
          </div>

          <footer class="drawer-footer">
            <button class="ghost-button" type="button" @click="emit('reset')">
              <RotateCcw :size="17" />
              恢复默认
            </button>
            <div class="footer-spacer" />
            <button class="ghost-button" type="button" @click="emit('close')">取消</button>
            <button class="primary-button" type="button" @click="save">
              <Save :size="17" />
              保存设置
            </button>
          </footer>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

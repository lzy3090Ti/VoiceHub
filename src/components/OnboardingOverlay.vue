<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import gsap from 'gsap'
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Check,
  MonitorSpeaker,
  ScanLine,
  ShieldCheck,
  Sparkles,
} from 'lucide-vue-next'

const props = defineProps<{
  open: boolean
  inputDevices: MediaDeviceInfo[]
  outputDevices: MediaDeviceInfo[]
  initialInputDeviceId: string
  initialOutputDeviceId: string
}>()

const emit = defineEmits<{
  close: []
  complete: [payload: { inputDeviceId: string; outputDeviceId: string; serverEnabled: boolean; password: string }]
}>()

const step = ref(0)
const inputDeviceId = ref(props.initialInputDeviceId || '')
const outputDeviceId = ref(props.initialOutputDeviceId || '')
const serverEnabled = ref(true)
const password = ref('')
const card = ref<HTMLElement | null>(null)

const steps = [
  { title: '让教室大屏成为扩音中心', subtitle: '本机麦克风、手机扫码推流、本地字幕与 AI 纪要集中在一处。' },
  { title: '选择输入与输出设备', subtitle: '可先使用系统默认设备，之后仍可在音源面板中自由调整。' },
  { title: '开启内网手机接入', subtitle: '设置可选密码，避免无关设备误接入课堂热点。' },
]

const inputLabel = computed(() => {
  const device = props.inputDevices.find((item) => item.deviceId === inputDeviceId.value)
  return device?.label || '系统默认麦克风'
})

const outputLabel = computed(() => {
  const device = props.outputDevices.find((item) => item.deviceId === outputDeviceId.value)
  return device?.label || '系统默认音响'
})

watch(
  () => props.open,
  async (open) => {
    if (open) {
      step.value = 0
      inputDeviceId.value = props.initialInputDeviceId || ''
      outputDeviceId.value = props.initialOutputDeviceId || ''
      password.value = ''
      await nextTick()
      gsap.fromTo(
        card.value,
        { opacity: 0, y: 24, scale: 0.98 },
        { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: 'power3.out' },
      )
    }
  },
)

async function animateStep() {
  await nextTick()
  gsap.fromTo(
    '.onboarding-content',
    { opacity: 0, x: 22 },
    { opacity: 1, x: 0, duration: 0.34, ease: 'power2.out', clearProps: 'all' },
  )
}

function next() {
  if (step.value >= steps.length - 1) {
    emit('complete', {
      inputDeviceId: inputDeviceId.value,
      outputDeviceId: outputDeviceId.value,
      serverEnabled: serverEnabled.value,
      password: password.value,
    })
    return
  }
  step.value += 1
  animateStep()
}

function back() {
  if (step.value === 0) {
    emit('close')
    return
  }
  step.value -= 1
  animateStep()
}
</script>

<template>
  <Transition name="fade">
    <div v-if="open" class="overlay">
      <div ref="card" class="onboarding-card">
        <div class="onboarding-progress">
          <span
            v-for="(_, index) in steps"
            :key="index"
            :class="{ active: index <= step }"
          />
        </div>

        <div class="onboarding-content">
          <template v-if="step === 0">
            <div class="welcome-emblem">
              <AudioLines :size="34" />
            </div>
            <h2>{{ steps[0].title }}</h2>
            <p>{{ steps[0].subtitle }}</p>

            <div class="feature-grid">
              <div class="feature-item">
                <MonitorSpeaker :size="21" />
                <span>多路麦克风混音扩音</span>
              </div>
              <div class="feature-item">
                <ScanLine :size="21" />
                <span>手机扫码安全推流</span>
              </div>
              <div class="feature-item">
                <Sparkles :size="21" />
                <span>离线中英文字幕</span>
              </div>
              <div class="feature-item">
                <ShieldCheck :size="21" />
                <span>外部纪要接口自备凭证</span>
              </div>
            </div>
          </template>

          <template v-else-if="step === 1">
            <div class="welcome-emblem compact">
              <MonitorSpeaker :size="30" />
            </div>
            <h2>{{ steps[1].title }}</h2>
            <p>{{ steps[1].subtitle }}</p>

            <div class="device-stack">
              <label>
                <span>输入麦克风</span>
                <select v-model="inputDeviceId">
                  <option value="">系统默认麦克风</option>
                  <option v-for="device in inputDevices" :key="device.deviceId" :value="device.deviceId">
                    {{ device.label || `音频输入 ${device.deviceId.slice(0, 8)}` }}
                  </option>
                </select>
                <small>当前：{{ inputLabel }}</small>
              </label>

              <label>
                <span>输出音响</span>
                <select v-model="outputDeviceId">
                  <option value="">系统默认音响</option>
                  <option v-for="device in outputDevices" :key="device.deviceId" :value="device.deviceId">
                    {{ device.label || `音频输出 ${device.deviceId.slice(0, 8)}` }}
                  </option>
                </select>
                <small>当前：{{ outputLabel }}</small>
              </label>
            </div>
          </template>

          <template v-else>
            <div class="welcome-emblem compact">
              <ScanLine :size="30" />
            </div>
            <h2>{{ steps[2].title }}</h2>
            <p>{{ steps[2].subtitle }}</p>

            <div class="toggle-row">
              <div>
                <strong>允许手机扫码接入</strong>
                <span>建议在教室热点中保持开启</span>
              </div>
              <button
                class="switch"
                :class="{ on: serverEnabled }"
                type="button"
                @click="serverEnabled = !serverEnabled"
              >
                <span />
              </button>
            </div>

            <label class="password-input">
              <span>接入密码（可选）</span>
              <input v-model="password" type="password" placeholder="留空表示不设密码" />
            </label>
          </template>
        </div>

        <div class="onboarding-footer">
          <button class="ghost-button" type="button" @click="back">
            <ArrowLeft v-if="step > 0" :size="17" />
            {{ step === 0 ? '稍后再说' : '上一步' }}
          </button>
          <button class="primary-button" type="button" @click="next">
            {{ step === steps.length - 1 ? '完成设置' : '继续' }}
            <Check v-if="step === steps.length - 1" :size="17" />
            <ArrowRight v-else :size="17" />
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

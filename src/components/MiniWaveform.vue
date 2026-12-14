<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    level: number
    color?: string
  }>(),
  {
    color: 'var(--primary)',
  },
)

const canvas = ref<HTMLCanvasElement | null>(null)
const samples = ref<number[]>([])
let frame = 0
let context: CanvasRenderingContext2D | null = null
let resizeObserver: ResizeObserver | null = null

watch(
  () => props.level,
  (level) => {
    samples.value.push(Math.max(0, Math.min(1, level)))
    if (samples.value.length > 140) {
      samples.value.splice(0, samples.value.length - 140)
    }
  },
)

function draw() {
  const element = canvas.value
  if (!element || !context) return
  const rect = element.getBoundingClientRect()
  const width = Math.max(1, rect.width)
  const height = Math.max(1, rect.height)
  const dpr = window.devicePixelRatio || 1
  if (element.width !== Math.floor(width * dpr) || element.height !== Math.floor(height * dpr)) {
    element.width = Math.floor(width * dpr)
    element.height = Math.floor(height * dpr)
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  context.clearRect(0, 0, width, height)
  context.strokeStyle = 'rgba(37, 51, 47, 0.16)'
  context.lineWidth = 1
  context.beginPath()
  context.moveTo(0, height / 2)
  context.lineTo(width, height / 2)
  context.stroke()

  context.strokeStyle = props.color
  context.lineWidth = 1.8
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.beginPath()
  const step = width / 140
  for (let i = 0; i < samples.value.length; i += 1) {
    const x = i * step
    const level = samples.value[i] || 0
    const y = height / 2 - level * height * 0.46
    if (i === 0) context.moveTo(x, y)
    else context.lineTo(x, y)
  }
  context.stroke()
  frame = requestAnimationFrame(draw)
}

onMounted(() => {
  context = canvas.value?.getContext('2d') || null
  if (canvas.value && 'ResizeObserver' in window) {
    resizeObserver = new ResizeObserver(() => {
      if (canvas.value && context) {
        canvas.value.width = Math.floor(canvas.value.getBoundingClientRect().width * (window.devicePixelRatio || 1))
        canvas.value.height = Math.floor(canvas.value.getBoundingClientRect().height * (window.devicePixelRatio || 1))
      }
    })
    resizeObserver.observe(canvas.value)
  }
  frame = requestAnimationFrame(draw)
})

onBeforeUnmount(() => {
  if (frame) cancelAnimationFrame(frame)
  resizeObserver?.disconnect()
})
</script>

<template>
  <canvas ref="canvas" class="mini-waveform" aria-label="实时波形" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import DOMPurify from 'dompurify'
import { marked } from 'marked'

const props = defineProps<{
  source: string
}>()

const html = computed(() => {
  const raw = marked.parse(props.source || '', {
    gfm: true,
    breaks: false,
  })
  return DOMPurify.sanitize(typeof raw === 'string' ? raw : '', {
    ADD_TAGS: ['input'],
    ADD_ATTR: ['checked', 'disabled', 'type', 'align'],
  })
})

function handleClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null
  const link = target?.closest('a')
  if (!link) return
  const href = link.getAttribute('href')
  if (!href) return
  event.preventDefault()
  window.voicehub.openExternal(href)
}
</script>

<template>
  <div class="markdown-body" v-html="html" @click="handleClick" />
</template>

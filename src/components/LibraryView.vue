<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  Clock3,
  FileDown,
  FileText,
  FileType2,
  FolderOpen,
  HardDrive,
  Music2,
  NotebookPen,
  Play,
  RefreshCw,
  Volume2,
  X,
} from 'lucide-vue-next'
import MarkdownView from './MarkdownView.vue'

const props = defineProps<{
  open: boolean
  snapshot: LibrarySnapshot
  loading: boolean
}>()

const emit = defineEmits<{
  close: []
  refresh: []
  toast: [message: string]
}>()

const filters = [
  { id: 'all' as const, label: '全部' },
  { id: 'audio' as const, label: '音频' },
  { id: 'notes' as const, label: '笔记' },
]
const filter = ref<(typeof filters)[number]['id']>('all')
const selectedAudio = ref<LibraryItem | null>(null)
const selectedNote = ref<LibraryItem | null>(null)
const noteContent = ref('')
const noteLoading = ref(false)
const audioElement = ref<HTMLAudioElement | null>(null)
const exporting = ref<'' | 'md' | 'docx' | 'pdf'>('')

const visibleRecordings = computed(() =>
  filter.value === 'notes' ? [] : props.snapshot.recordings,
)
const visibleNotes = computed(() =>
  filter.value === 'audio' ? [] : props.snapshot.notes,
)

watch(
  () => props.snapshot,
  (snapshot) => {
    if (selectedAudio.value && !snapshot.recordings.some((item) => item.path === selectedAudio.value?.path)) {
      selectedAudio.value = null
    }
    if (selectedNote.value && !snapshot.notes.some((item) => item.path === selectedNote.value?.path)) {
      selectedNote.value = null
      noteContent.value = ''
    }
  },
)

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function formatDate(timestamp: number) {
  return new Date(timestamp).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function stripExtension(name: string) {
  return name.replace(/\.(md|markdown)$/i, '')
}

async function selectAudio(item: LibraryItem) {
  selectedAudio.value = item
  selectedNote.value = null
  noteContent.value = ''
  await nextTick()
  audioElement.value?.play().catch(() => {})
}

async function selectNote(item: LibraryItem) {
  selectedNote.value = item
  selectedAudio.value = null
  noteLoading.value = true
  try {
    noteContent.value = await window.voicehub.readNote(item.path)
  } catch (error) {
    emit('toast', error instanceof Error ? error.message : String(error))
    noteContent.value = ''
  } finally {
    noteLoading.value = false
  }
}

async function exportNote(format: 'md' | 'docx' | 'pdf') {
  if (!selectedNote.value || !noteContent.value || exporting.value) return
  exporting.value = format
  try {
    const baseName = stripExtension(selectedNote.value.name)
    const extension = format === 'md' ? 'md' : format === 'docx' ? 'docx' : 'pdf'
    const result = await window.voicehub.exportDocument({
      markdown: noteContent.value,
      format,
      defaultName: `${baseName}.${extension}`,
    })
    if (result.saved) emit('toast', `已导出 ${extension.toUpperCase()}`)
  } catch (error) {
    emit('toast', error instanceof Error ? error.message : String(error))
  } finally {
    exporting.value = ''
  }
}

async function openFolder(kind: 'audio' | 'notes') {
  const opened = await window.voicehub.openFolder(kind)
  if (!opened) emit('toast', '无法打开保存目录')
}
</script>

<template>
  <Teleport to="body">
    <Transition name="library">
      <div v-if="open" class="library-view">
        <header class="library-header">
          <div class="library-title">
            <div class="brand-icon">
              <NotebookPen :size="20" />
            </div>
            <div>
              <span class="eyebrow">Library</span>
              <h2>音频与笔记</h2>
            </div>
          </div>

          <div class="library-header-actions">
            <button class="ghost-button" type="button" @click="emit('refresh')">
              <RefreshCw :size="16" />
              刷新
            </button>
            <button class="ghost-button" type="button" @click="openFolder('audio')">
              <FolderOpen :size="16" />
              录音目录
            </button>
            <button class="ghost-button" type="button" @click="openFolder('notes')">
              <FolderOpen :size="16" />
              笔记目录
            </button>
            <button class="icon-button" type="button" title="关闭资料库" @click="emit('close')">
              <X :size="19" />
            </button>
          </div>
        </header>

        <div class="library-layout">
          <aside class="library-sidebar">
            <div class="library-filter">
              <button
                v-for="item in filters"
                :key="item.id"
                type="button"
                :class="{ active: filter === item.id }"
                @click="filter = item.id"
              >
                {{ item.label }}
              </button>
            </div>

            <div class="library-lists">
              <section v-if="visibleRecordings.length" class="library-group">
                <div class="library-group-title">
                  <Music2 :size="15" />
                  <span>课堂录音</span>
                  <em>{{ visibleRecordings.length }}</em>
                </div>
                <button
                  v-for="item in visibleRecordings"
                  :key="item.path"
                  class="library-item"
                  :class="{ active: selectedAudio?.path === item.path }"
                  type="button"
                  @click="selectAudio(item)"
                >
                  <span class="library-item-icon"><Play :size="15" /></span>
                  <span class="library-item-copy">
                    <strong>{{ item.name }}</strong>
                    <small>{{ formatDate(item.modifiedAt) }} · {{ formatSize(item.size) }}</small>
                  </span>
                </button>
              </section>

              <section v-if="visibleNotes.length" class="library-group">
                <div class="library-group-title">
                  <FileText :size="15" />
                  <span>课堂笔记</span>
                  <em>{{ visibleNotes.length }}</em>
                </div>
                <button
                  v-for="item in visibleNotes"
                  :key="item.path"
                  class="library-item"
                  :class="{ active: selectedNote?.path === item.path }"
                  type="button"
                  @click="selectNote(item)"
                >
                  <span class="library-item-icon note"><FileText :size="15" /></span>
                  <span class="library-item-copy">
                    <strong>{{ item.name }}</strong>
                    <small>{{ formatDate(item.modifiedAt) }} · {{ formatSize(item.size) }}</small>
                  </span>
                </button>
              </section>

              <div v-if="!visibleRecordings.length && !visibleNotes.length" class="library-empty-list">
                <HardDrive :size="26" />
                <span>{{ loading ? '正在读取资料库…' : '还没有音频或笔记' }}</span>
              </div>
            </div>

            <div class="library-storage-note">
              <span>录音目录</span>
              <strong>{{ snapshot.audioDirectory }}</strong>
              <span>笔记目录</span>
              <strong>{{ snapshot.notesDirectory }}</strong>
            </div>
          </aside>

          <section class="library-content">
            <div v-if="selectedAudio" class="audio-detail">
              <div class="detail-heading">
                <div class="detail-icon"><Volume2 :size="24" /></div>
                <div>
                  <span class="eyebrow">Recording</span>
                  <h3>{{ selectedAudio.name }}</h3>
                </div>
              </div>
              <div class="audio-card">
                <audio ref="audioElement" :src="selectedAudio.url" controls />
                <div class="audio-meta">
                  <span><Clock3 :size="14" /> {{ formatDate(selectedAudio.modifiedAt) }}</span>
                  <span><HardDrive :size="14" /> {{ formatSize(selectedAudio.size) }}</span>
                </div>
                <p class="file-path">{{ selectedAudio.path }}</p>
              </div>
            </div>

            <div v-else-if="selectedNote" class="note-detail">
              <div class="detail-heading note-heading">
                <div>
                  <span class="eyebrow">Markdown Note</span>
                  <h3>{{ selectedNote.name }}</h3>
                </div>
                <div class="note-export-actions">
                  <button
                    class="soft-button"
                    type="button"
                    :disabled="Boolean(exporting)"
                    @click="exportNote('md')"
                  >
                    <FileText :size="16" />
                    Markdown
                  </button>
                  <button
                    class="soft-button"
                    type="button"
                    :disabled="Boolean(exporting)"
                    @click="exportNote('docx')"
                  >
                    <FileDown :size="16" />
                    Word
                  </button>
                  <button
                    class="soft-button"
                    type="button"
                    :disabled="Boolean(exporting)"
                    @click="exportNote('pdf')"
                  >
                    <FileType2 :size="16" />
                    PDF
                  </button>
                </div>
              </div>

              <div v-if="noteLoading" class="library-empty-content">正在加载 Markdown…</div>
              <div v-else class="note-reader">
                <MarkdownView :source="noteContent" />
              </div>
            </div>

            <div v-else class="library-empty-content">
              <NotebookPen :size="38" />
              <strong>选择一段录音或一篇笔记</strong>
              <span>录音会保留在录音目录，AI 纪要默认保存为 Markdown。</span>
            </div>
          </section>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

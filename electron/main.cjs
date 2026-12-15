const { app, BrowserWindow, Menu, dialog, ipcMain, shell, protocol } = require('electron')
const path = require('path')
const fs = require('fs')
const { Readable } = require('stream')
const axios = require('axios')
const { ConfigStore } = require('./config-store.cjs')
const { LanServer } = require('./lan-server.cjs')
const { generateSummary } = require('./summary.cjs')
const { AsrManager } = require('./asr-manager.cjs')
const { RecordingManager } = require('./recording-manager.cjs')
const { exportDocx, exportPdf } = require('./document-export.cjs')

let mainWindow = null
let configStore = null
let lanServer = null
let asrManager = null
let recordingManager = null
let quitting = false

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'voicehub-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
])

const RECOMMENDED_MODEL_URL =
  'https://hf-mirror.com/csukuangfj/sherpa-onnx-sense-voice-funasr-nano-int8-2025-12-17/resolve/main/model.int8.onnx'

function resolveStoragePaths() {
  const capture = configStore?.get('capture') || {}
  const baseDirectory = path.join(app.getPath('documents'), 'VoiceHub')
  return {
    audioDirectory: path.resolve(capture.audioDirectory || path.join(baseDirectory, '录音')),
    notesDirectory: path.resolve(capture.notesDirectory || path.join(baseDirectory, '笔记')),
  }
}

function ensureDirectory(directory) {
  fs.mkdirSync(directory, { recursive: true })
  return directory
}

function isInsideDirectory(filePath, directory) {
  const target = path.resolve(filePath)
  const base = path.resolve(directory)
  return target === base || target.startsWith(`${base}${path.sep}`)
}

function listLibraryFiles(directory, extensions) {
  if (!fs.existsSync(directory)) return []
  return fs
    .readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && extensions.includes(path.extname(entry.name).toLowerCase()))
    .map((entry) => {
      const filePath = path.join(directory, entry.name)
      const stats = fs.statSync(filePath)
      return {
        name: entry.name,
        path: filePath,
        size: stats.size,
        modifiedAt: stats.mtimeMs,
      }
    })
    .sort((a, b) => b.modifiedAt - a.modifiedAt)
}

function sanitizeFilePart(value) {
  return String(value || '')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
}

function timestampForFile(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

function getWebRoot() {
  if (app.isPackaged) {
    return path.join(__dirname, '..', 'dist')
  }
  const publicRoot = path.join(__dirname, '..', 'public')
  return fs.existsSync(path.join(publicRoot, 'mobile.html')) ? publicRoot : path.join(__dirname, '..', 'dist')
}

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload)
  }
}

function registerMediaProtocol() {
  protocol.handle('voicehub-media', async (request) => {
    try {
      const url = new URL(request.url)
      const filePath = url.searchParams.get('path') || ''
      if (!filePath || !fs.existsSync(filePath)) {
        return new Response('Not found', { status: 404 })
      }

      const storage = resolveStoragePaths()
      const allowed =
        isInsideDirectory(filePath, storage.audioDirectory) ||
        isInsideDirectory(filePath, storage.notesDirectory)
      if (!allowed) return new Response('Forbidden', { status: 403 })

      const extension = path.extname(filePath).toLowerCase()
      const contentType =
        {
          '.wav': 'audio/wav',
          '.mp3': 'audio/mpeg',
          '.m4a': 'audio/mp4',
          '.aac': 'audio/aac',
          '.ogg': 'audio/ogg',
          '.flac': 'audio/flac',
        }[extension] || 'application/octet-stream'
      const stats = fs.statSync(filePath)
      const range = request.headers.get('range')

      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/i.exec(range.trim())
        if (match) {
          const start = match[1] ? Number(match[1]) : 0
          const end = match[2] ? Math.min(Number(match[2]), stats.size - 1) : stats.size - 1
          if (start <= end && start < stats.size) {
            const stream = fs.createReadStream(filePath, { start, end })
            return new Response(Readable.toWeb(stream), {
              status: 206,
              headers: {
                'Content-Type': contentType,
                'Content-Length': String(end - start + 1),
                'Content-Range': `bytes ${start}-${end}/${stats.size}`,
                'Accept-Ranges': 'bytes',
              },
            })
          }
        }
      }

      return new Response(Readable.toWeb(fs.createReadStream(filePath)), {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(stats.size),
          'Accept-Ranges': 'bytes',
        },
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    backgroundColor: '#eaf1ee',
    title: '课声通 VoiceHub',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
}

function registerIpc() {
  ipcMain.handle('config:load', () => configStore.get())
  ipcMain.handle('config:save', (_event, config) => configStore.replace(config))
  ipcMain.handle('config:reset', () => configStore.replace({}))

  ipcMain.handle('server:start', async (_event, serverConfig) => {
    configStore.set('server', serverConfig)
    console.log('[VoiceHub] server:start', JSON.stringify(serverConfig))
    try {
      return await lanServer.start({
        ...serverConfig,
        webRoot: getWebRoot(),
      })
    } catch (error) {
      console.error('[VoiceHub] server:start failed', error)
      throw error
    }
  })

  ipcMain.handle('server:stop', () => lanServer.stop())
  ipcMain.handle('server:status', () => lanServer.getStatus())
  ipcMain.handle('server:disconnect', (_event, id) => lanServer.disconnect(id))

  ipcMain.handle('summary:generate', async (_event, payload) => {
    return generateSummary(payload.config, payload.transcript)
  })

  ipcMain.handle('export:file', async (_event, payload) => {
    const extension = payload.kind === 'markdown' ? 'md' : 'txt'
    const filters =
      payload.kind === 'markdown'
        ? [{ name: 'Markdown', extensions: ['md'] }]
        : [{ name: 'Text', extensions: ['txt'] }]

    const result = await dialog.showSaveDialog(mainWindow, {
      title: payload.kind === 'markdown' ? '导出 Markdown' : '导出 TXT',
      defaultPath: path.join(app.getPath('documents'), payload.defaultName || `voicehub.${extension}`),
      filters,
    })

    if (result.canceled || !result.filePath) return { saved: false }
    fs.writeFileSync(result.filePath, payload.content, 'utf8')
    return { saved: true, path: result.filePath }
  })

  ipcMain.handle('export:document', async (_event, payload) => {
    const format = payload.format === 'docx' ? 'docx' : payload.format === 'pdf' ? 'pdf' : 'md'
    const extensions = format === 'docx' ? ['docx'] : format === 'pdf' ? ['pdf'] : ['md']
    const name = format === 'docx' ? 'Word 文档' : format === 'pdf' ? 'PDF 文档' : 'Markdown 文档'
    const result = await dialog.showSaveDialog(mainWindow, {
      title: `导出${name}`,
      defaultPath: path.join(app.getPath('documents'), payload.defaultName || `VoiceHub-课堂笔记.${format}`),
      filters: [{ name, extensions }],
    })
    if (result.canceled || !result.filePath) return { saved: false }

    const markdown = String(payload.markdown || '')
    if (format === 'md') {
      fs.writeFileSync(result.filePath, markdown, 'utf8')
    } else if (format === 'docx') {
      await exportDocx(markdown, result.filePath)
    } else {
      await exportPdf(markdown, result.filePath, path.basename(result.filePath, path.extname(result.filePath)))
    }
    return { saved: true, path: result.filePath }
  })

  ipcMain.handle('notes:save', async (_event, payload) => {
    const { notesDirectory } = resolveStoragePaths()
    ensureDirectory(notesDirectory)
    const requestedName =
      sanitizeFilePart(payload.title) || `课堂纪要-${timestampForFile()}`
    const baseName = requestedName.endsWith('.md') ? requestedName.slice(0, -3) : requestedName
    let filePath = path.join(notesDirectory, `${baseName}.md`)
    let suffix = 2
    while (fs.existsSync(filePath)) {
      filePath = path.join(notesDirectory, `${baseName}-${suffix}.md`)
      suffix += 1
    }
    fs.writeFileSync(filePath, String(payload.markdown || ''), 'utf8')
    return { filePath, name: path.basename(filePath) }
  })

  ipcMain.handle('storage:paths', () => resolveStoragePaths())

  ipcMain.handle('dialog:pick-storage-directory', async (_event, kind) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: kind === 'notes' ? '选择课堂笔记保存目录' : '选择课堂录音保存目录',
      properties: ['openDirectory', 'createDirectory'],
    })
    return result.canceled ? '' : result.filePaths[0]
  })

  ipcMain.handle('dialog:pick-model', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择 SenseVoice ONNX 模型',
      properties: ['openFile'],
      filters: [{ name: 'ONNX 模型', extensions: ['onnx'] }],
    })
    return result.canceled ? '' : result.filePaths[0]
  })

  ipcMain.handle('dialog:pick-directory', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择模型目录',
      properties: ['openDirectory', 'createDirectory'],
    })
    return result.canceled ? '' : result.filePaths[0]
  })

  ipcMain.handle('recording:start', async (_event, payload) => {
    const { audioDirectory } = resolveStoragePaths()
    ensureDirectory(audioDirectory)
    return recordingManager.start({
      directory: audioDirectory,
      sampleRate: payload?.sampleRate || 48000,
    })
  })

  ipcMain.handle('recording:stop', () => recordingManager.stop())
  ipcMain.handle('recording:status', () => recordingManager.getStatus())
  ipcMain.on('recording:pcm', (_event, payload) => {
    if (!payload) return
    recordingManager.pushPcm(payload.data, payload.sampleRate)
  })

  ipcMain.handle('asr:status', () => asrManager.getStatus())
  ipcMain.handle('asr:configure', (_event, config) => asrManager.configure(config))
  ipcMain.handle('asr:flush', () => asrManager.flush())
  ipcMain.on('asr:pcm', (_event, payload) => {
    if (!payload) return
    asrManager.pushPcm(payload.data, payload.sampleRate)
  })

  ipcMain.handle('library:list', () => {
    const storage = resolveStoragePaths()
    ensureDirectory(storage.audioDirectory)
    ensureDirectory(storage.notesDirectory)
    const recordings = listLibraryFiles(storage.audioDirectory, ['.wav', '.mp3', '.m4a', '.aac', '.ogg', '.flac']).map(
      (item) => ({
        ...item,
        url: `voicehub-media://file?path=${encodeURIComponent(item.path)}`,
      }),
    )
    const notes = listLibraryFiles(storage.notesDirectory, ['.md', '.markdown'])
    return {
      ...storage,
      recordings,
      notes,
    }
  })

  ipcMain.handle('library:read-note', (_event, filePath) => {
    const { notesDirectory } = resolveStoragePaths()
    if (!isInsideDirectory(filePath, notesDirectory)) {
      throw new Error('无法读取保存目录之外的笔记')
    }
    return fs.readFileSync(filePath, 'utf8')
  })

  ipcMain.handle('library:open-folder', async (_event, kind) => {
    const storage = resolveStoragePaths()
    const directory = kind === 'notes' ? storage.notesDirectory : storage.audioDirectory
    ensureDirectory(directory)
    const error = await shell.openPath(directory)
    return !error
  })

  ipcMain.handle('model:download', async () => {
    const modelDir = path.join(app.getPath('userData'), 'models', 'sense-voice-int8')
    const modelPath = path.join(modelDir, 'model.int8.onnx')
    fs.mkdirSync(modelDir, { recursive: true })
    if (fs.existsSync(modelPath) && fs.statSync(modelPath).size > 10_000_000) {
      return modelPath
    }

    const tempPath = `${modelPath}.download`
    const response = await axios.get(RECOMMENDED_MODEL_URL, {
      responseType: 'stream',
      timeout: 0,
      headers: { 'User-Agent': 'VoiceHub-Classroom/0.1' },
    })

    const total = Number(response.headers['content-length'] || 0)
    let received = 0
    sendToRenderer('model:progress', { phase: 'model', received, total })

    response.data.on('data', (chunk) => {
      received += chunk.length
      sendToRenderer('model:progress', { phase: 'model', received, total })
    })

    const writer = fs.createWriteStream(tempPath)
    await new Promise((resolve, reject) => {
      response.data.pipe(writer)
      writer.on('finish', resolve)
      writer.on('error', reject)
      response.data.on('error', reject)
    })
    fs.renameSync(tempPath, modelPath)
    return modelPath
  })

  ipcMain.handle('app:open-external', (_event, url) => {
    if (typeof url === 'string' && /^(https?:\/\/|ms-settings:)/i.test(url)) {
      return shell.openExternal(url)
    }
    return false
  })
}

function bindServices() {
  lanServer.on('status', (status) => sendToRenderer('server:status', status))
  lanServer.on('remote-connected', (client) => sendToRenderer('remote:connected', client))
  lanServer.on('remote-disconnected', (payload) => sendToRenderer('remote:disconnected', payload))
  lanServer.on('remote-audio', (payload) => sendToRenderer('remote:audio', payload))

  asrManager.on('status', (status) => sendToRenderer('asr:status', status))
  asrManager.on('text', (text) => sendToRenderer('asr:text', text))

  recordingManager.on('stopped', (info) => sendToRenderer('recording:stopped', info))
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  configStore = new ConfigStore(path.join(app.getPath('userData'), 'voicehub-config.json'))
  lanServer = new LanServer()
  asrManager = new AsrManager()
  recordingManager = new RecordingManager()

  registerMediaProtocol()
  registerIpc()
  bindServices()
  createWindow()

  const savedAsr = configStore.get('asr')
  asrManager.configure(savedAsr)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', async (event) => {
  if (quitting) return
  const hasResources = Boolean(recordingManager?.active || lanServer?.running)
  if (!hasResources) return

  event.preventDefault()
  quitting = true
  if (recordingManager?.active) recordingManager.stop()
  if (lanServer?.running) await lanServer.stop()
  app.quit()
})

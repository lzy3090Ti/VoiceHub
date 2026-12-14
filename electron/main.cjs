const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron')
const path = require('path')
const fs = require('fs')
const axios = require('axios')
const { ConfigStore } = require('./config-store.cjs')
const { LanServer } = require('./lan-server.cjs')
const { generateSummary } = require('./summary.cjs')
const { AsrManager } = require('./asr-manager.cjs')

let mainWindow = null
let configStore = null
let lanServer = null
let asrManager = null

const RECOMMENDED_MODEL_URL =
  'https://hf-mirror.com/csukuangfj/sherpa-onnx-sense-voice-funasr-nano-int8-2025-12-17/resolve/main/model.int8.onnx'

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

  ipcMain.handle('asr:status', () => asrManager.getStatus())
  ipcMain.handle('asr:configure', (_event, config) => asrManager.configure(config))
  ipcMain.on('asr:pcm', (_event, payload) => {
    if (!payload) return
    asrManager.pushPcm(payload.data, payload.sampleRate)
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
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  configStore = new ConfigStore(path.join(app.getPath('userData'), 'voicehub-config.json'))
  lanServer = new LanServer()
  asrManager = new AsrManager()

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
  if (lanServer?.running) {
    event.preventDefault()
    await lanServer.stop()
    app.quit()
  }
})

const { EventEmitter } = require('events')
const crypto = require('crypto')
const fs = require('fs')
const https = require('https')
const os = require('os')
const path = require('path')
const express = require('express')
const QRCode = require('qrcode')
const selfsigned = require('selfsigned')
const { WebSocketServer } = require('ws')

function pickLanAddress() {
  const interfaces = os.networkInterfaces()
  const candidates = []

  for (const [name, addresses] of Object.entries(interfaces)) {
    for (const address of addresses || []) {
      if (address.family !== 'IPv4' || address.internal) continue
      const lower = name.toLowerCase()
      const priority = lower.includes('wlan') || lower.includes('wi-fi')
        ? 0
        : lower.includes('en0') || lower.includes('以太网')
          ? 1
          : 2
      candidates.push({ address: address.address, priority })
    }
  }

  candidates.sort((a, b) => a.priority - b.priority)
  return candidates[0]?.address || '127.0.0.1'
}

class LanServer extends EventEmitter {
  constructor() {
    super()
    this.server = null
    this.wss = null
    this.clients = new Map()
    this.info = null
  }

  get running() {
    return Boolean(this.server)
  }

  async start(options = {}) {
    if (this.server) await this.stop()

    const port = options.port || 47831
    const password = String(options.password || '')
    const hotspot = options.hotspot || {}
    const webRoot = options.webRoot
    const ip = pickLanAddress()
    const pems = selfsigned.generate(
      [
        { name: 'commonName', value: ip },
        { name: 'subjectAltName', value: `IP:${ip},DNS:localhost` },
      ],
      {
        days: 3650,
        keySize: 2048,
        algorithm: 'sha256',
        extensions: [
          {
            name: 'basicConstraints',
            cA: true,
          },
          {
            name: 'keyUsage',
            keyCertSign: true,
            digitalSignature: true,
            nonRepudiation: true,
            keyEncipherment: true,
            dataEncipherment: true,
          },
          {
            name: 'subjectAltName',
            altNames: [
              { type: 7, ip },
              { type: 2, value: 'localhost' },
            ],
          },
        ],
      },
    )

    const app = express()
    app.disable('x-powered-by')
    app.use((req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'no-store')
      next()
    })

    app.get('/health', (_req, res) => {
      res.json({
        ok: true,
        service: 'voicehub',
        clients: this.clients.size,
      })
    })

    app.get('/mobile', (_req, res) => {
      res.sendFile(path.join(webRoot, 'mobile.html'))
    })

    app.use(express.static(webRoot, { index: false }))

    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next()
      res.sendFile(path.join(webRoot, 'index.html'))
    })

    const server = https.createServer(
      {
        key: pems.private,
        cert: pems.cert,
      },
      app,
    )

    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, '0.0.0.0', () => {
        server.off('error', reject)
        resolve()
      })
    })

    const wss = new WebSocketServer({ server, path: '/ws' })
    this.attachWebSocket(wss, password)

    const url = `https://${ip}:${port}/mobile`
    const qrDataUrl = await QRCode.toDataURL(url, {
      width: 360,
      margin: 1,
      color: {
        dark: '#1d2c28',
        light: '#ffffff',
      },
    })
    const wifiQrDataUrl =
      hotspot.enabled && hotspot.ssid && hotspot.password
        ? await QRCode.toDataURL(
            `WIFI:T:WPA;S:${hotspot.ssid};P:${hotspot.password};;`,
            {
              width: 360,
              margin: 1,
              color: {
                dark: '#1d2c28',
                light: '#ffffff',
              },
            },
          )
        : ''

    this.server = server
    this.wss = wss
    this.info = {
      running: true,
      ip,
      port,
      url,
      qrDataUrl,
      wifiQrDataUrl,
      passwordEnabled: Boolean(password),
      startedAt: Date.now(),
    }

    this.emit('status', this.getStatus())
    return this.info
  }

  attachWebSocket(wss, password) {
    wss.on('connection', (socket, request) => {
      const requestUrl = new URL(request.url || '/', `https://${request.headers.host}`)
      const token = requestUrl.searchParams.get('token') || ''

      if (password && token !== password) {
        socket.close(4001, 'password required')
        return
      }

      const client = {
        id: crypto.randomUUID(),
        socket,
        name: '手机音源',
        model: '手机浏览器',
        sampleRate: 16000,
        channelCount: 1,
        connectedAt: Date.now(),
      }

      this.clients.set(client.id, client)

      const helloTimeout = setTimeout(() => {
        socket.close(4002, 'hello timeout')
      }, 5000)

      socket.on('message', (raw, isBinary) => {
        if (!isBinary) {
          try {
            const message = JSON.parse(raw.toString())
            if (message.type === 'hello') {
              clearTimeout(helloTimeout)
              client.name = message.name || client.name
              client.model = message.model || client.model
              client.sampleRate = Number(message.sampleRate) || client.sampleRate
              client.channelCount = Number(message.channelCount) || client.channelCount
              socket.send(JSON.stringify({ type: 'ready' }))
              this.emit('remote-connected', this.publicClient(client))
            }
          } catch {
            socket.close(4003, 'bad hello')
          }
          return
        }

        if (!client.name) return

        const bytes = Buffer.from(raw)
        const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
        this.emit('remote-audio', {
          id: client.id,
          sampleRate: client.sampleRate,
          channelCount: client.channelCount,
          data: buffer,
        })
      })

      socket.on('close', () => {
        clearTimeout(helloTimeout)
        if (this.clients.delete(client.id)) {
          this.emit('remote-disconnected', { id: client.id })
        }
      })

      socket.on('error', () => {
        socket.close()
      })
    })
  }

  publicClient(client) {
    return {
      id: client.id,
      name: client.name,
      model: client.model,
      sampleRate: client.sampleRate,
      channelCount: client.channelCount,
      connectedAt: client.connectedAt,
    }
  }

  getStatus() {
    return {
      running: this.running,
      ip: this.info?.ip || pickLanAddress(),
      port: this.info?.port || 0,
      url: this.info?.url || '',
      qrDataUrl: this.info?.qrDataUrl || '',
      wifiQrDataUrl: this.info?.wifiQrDataUrl || '',
      passwordEnabled: this.info?.passwordEnabled || false,
      clients: [...this.clients.values()].map((client) => this.publicClient(client)),
      startedAt: this.info?.startedAt || 0,
    }
  }

  disconnect(id) {
    const client = this.clients.get(id)
    if (client) client.socket.close(4000, 'disconnected by host')
  }

  async stop() {
    for (const client of this.clients.values()) {
      try {
        client.socket.close(4000, 'server stopped')
      } catch {
        // Ignore socket close errors during shutdown.
      }
    }
    this.clients.clear()

    if (this.wss) {
      await new Promise((resolve) => this.wss.close(resolve))
      this.wss = null
    }

    if (this.server) {
      await new Promise((resolve) => this.server.close(resolve))
      this.server = null
    }

    this.info = null
    this.emit('status', this.getStatus())
  }
}

module.exports = {
  LanServer,
  pickLanAddress,
}

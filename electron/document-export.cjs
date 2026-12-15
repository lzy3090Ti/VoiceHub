const fs = require('fs')
const os = require('os')
const path = require('path')
const { BrowserWindow } = require('electron')
const HTMLtoDOCX = require('html-to-docx')

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

async function markdownToHtml(markdown) {
  const { marked, Renderer } = await import('marked')
  const renderer = new Renderer()

  renderer.html = ({ text }) => escapeHtml(text)
  renderer.link = function ({ href, title, tokens }) {
    const safeHref = /^(https?:|mailto:|#)/i.test(href || '') ? href : '#'
    const titleAttribute = title ? ` title="${escapeHtml(title)}"` : ''
    return `<a href="${escapeHtml(safeHref)}"${titleAttribute}>${this.parser.parseInline(tokens)}</a>`
  }
  renderer.image = ({ href, title, text }) => {
    const safeHref = /^https?:/i.test(href || '') ? href : ''
    if (!safeHref) return escapeHtml(text || '')
    const titleAttribute = title ? ` title="${escapeHtml(title)}"` : ''
    return `<img src="${escapeHtml(safeHref)}" alt="${escapeHtml(text || '')}"${titleAttribute}>`
  }

  return marked.parse(String(markdown || ''), {
    gfm: true,
    breaks: false,
    renderer,
  })
}

function documentStyles() {
  return `
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0 auto;
        max-width: 860px;
        padding: 36px 42px;
        color: #25332f;
        font-family: "PingFang SC", "Microsoft YaHei", "Segoe UI", Arial, sans-serif;
        font-size: 14px;
        line-height: 1.75;
      }
      h1 { font-size: 26px; margin: 0 0 20px; border-bottom: 2px solid #58796e; padding-bottom: 10px; }
      h2 { font-size: 20px; margin: 26px 0 12px; color: #42655a; }
      h3 { font-size: 16px; margin: 20px 0 9px; }
      h4, h5, h6 { font-size: 14px; margin: 16px 0 8px; }
      p { margin: 8px 0; }
      ul, ol { padding-left: 24px; margin: 8px 0; }
      li { margin: 4px 0; }
      blockquote {
        margin: 12px 0;
        padding: 8px 14px;
        border-left: 3px solid #58796e;
        background: #edf4f0;
        color: #586a63;
      }
      code {
        padding: 2px 5px;
        border-radius: 4px;
        background: #edf2ef;
        font-family: "SFMono-Regular", Consolas, monospace;
        font-size: 12px;
      }
      pre { padding: 12px; background: #edf2ef; border-radius: 6px; overflow: auto; }
      pre code { padding: 0; background: transparent; }
      table { width: 100%; border-collapse: collapse; margin: 14px 0; }
      th, td { border: 1px solid #cfdad4; padding: 7px 9px; text-align: left; vertical-align: top; }
      th { background: #edf4f0; }
      a { color: #42655a; text-decoration: underline; }
      hr { border: 0; border-top: 1px solid #d7e1dc; margin: 22px 0; }
      img { max-width: 100%; }
    </style>
  `
}

async function renderHtmlDocument(markdown, title = 'VoiceHub 课堂笔记') {
  const body = await markdownToHtml(markdown)
  return `<!doctype html>
  <html lang="zh-CN">
    <head>
      <meta charset="UTF-8" />
      <title>${escapeHtml(title)}</title>
      ${documentStyles()}
    </head>
    <body>${body}</body>
  </html>`
}

async function exportDocx(markdown, filePath) {
  const html = await renderHtmlDocument(markdown)
  const buffer = await HTMLtoDOCX(html, null, {
    table: { row: { cantSplit: true } },
    footer: false,
    pageNumber: false,
  })
  fs.writeFileSync(filePath, buffer)
}

async function exportPdf(markdown, filePath, title) {
  const tempPath = path.join(os.tmpdir(), `voicehub-export-${Date.now()}-${Math.random().toString(16).slice(2)}.html`)
  fs.writeFileSync(tempPath, await renderHtmlDocument(markdown, title), 'utf8')
  const printWindow = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    webPreferences: {
      sandbox: true,
    },
  })

  try {
    await printWindow.loadFile(tempPath)
    const pdf = await printWindow.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: {
        top: 0.5,
        bottom: 0.5,
        left: 0.5,
        right: 0.5,
      },
    })
    fs.writeFileSync(filePath, pdf)
  } finally {
    printWindow.destroy()
    try {
      fs.unlinkSync(tempPath)
    } catch {
      // Ignore temporary-file cleanup errors.
    }
  }
}

module.exports = {
  markdownToHtml,
  renderHtmlDocument,
  exportDocx,
  exportPdf,
}

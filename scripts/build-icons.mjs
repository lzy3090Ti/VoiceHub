import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import pngToIco from 'png-to-ico'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const buildDir = path.join(root, 'build')
const svgPath = path.join(buildDir, 'icon.svg')
const iconsetDir = path.join(buildDir, 'icon.iconset')
const svg = fs.readFileSync(svgPath)

fs.rmSync(iconsetDir, { recursive: true, force: true })
fs.mkdirSync(iconsetDir, { recursive: true })

async function renderPng(size, target) {
  await sharp(svg, { density: 300 })
    .resize(size, size, { fit: 'contain' })
    .png()
    .toFile(target)
  return target
}

const iconTargets = [
  [16, 'icon_16x16.png'],
  [32, 'icon_16x16@2x.png'],
  [32, 'icon_32x32.png'],
  [64, 'icon_32x32@2x.png'],
  [128, 'icon_128x128.png'],
  [256, 'icon_128x128@2x.png'],
  [256, 'icon_256x256.png'],
  [512, 'icon_256x256@2x.png'],
  [512, 'icon_512x512.png'],
  [1024, 'icon_512x512@2x.png'],
]

for (const [size, name] of iconTargets) {
  await renderPng(size, path.join(iconsetDir, name))
}

await renderPng(1024, path.join(buildDir, 'icon.png'))
execFileSync('iconutil', ['-c', 'icns', iconsetDir, '-o', path.join(buildDir, 'icon.icns')])

const icoSourcePath = path.join(buildDir, '.icon-256.png')
await renderPng(256, icoSourcePath)
fs.writeFileSync(path.join(buildDir, 'icon.ico'), await pngToIco(icoSourcePath))
fs.unlinkSync(icoSourcePath)

fs.rmSync(iconsetDir, { recursive: true, force: true })
console.log('Generated build/icon.png, build/icon.icns and build/icon.ico')

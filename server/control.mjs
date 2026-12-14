import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { root, state, guard, asset } from './storage.mjs'
import { contactSheet } from './media.mjs'
import { duration, frameSize } from '../shared/model.js'
import { guide } from './actions.mjs'
export function installControl(app, port) {
  app.get('/api/guide', (_, res) =>
    res.json({
      guide,
      nativeDirector: process.platform === 'darwin' && port === 4317 && process.argv.includes('--production'),
      config: {
        mcpServers: {
          framepath: {
            command: path.join(root, 'scripts/node'),
            args: [path.join(root, 'server/mcp.mjs')],
            env: { PORT: String(port) },
          },
        },
      },
    }),
  )
  app.post('/api/analyze', async (req, res) => {
    const a = asset(req.body.media),
      file = await contactSheet(a)
    try {
      res.json({
        summary:
          a.kind === 'image'
            ? a.name
            : '12 samples of ' +
              a.name +
              ' at ' +
              (a.duration / 12).toFixed(3) +
              ' second intervals in reading order.',
        data: fs.readFileSync(file, 'base64'),
      })
    } finally {
      fs.rmSync(file, { force: true })
    }
  })
  app.post('/api/preview', async (req, res) => {
    const ac = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) ac.abort()
    })
    res.json(await previewFrames(req.body, port, ac.signal))
  })
  app.post('/api/render-stage', async (req, res) => res.json(await renderStage(req.body, port)))
}
let reviewing = false
export async function previewFrames(body, port, signal) {
  guard(body)
  const { doc, id, rev } = state()
  const { source, times, shot } = body
  if (!['stage', 'timeline'].includes(source)) throw Error('Choose stage or timeline')
  if (shot != null && (source !== 'stage' || !Number.isInteger(shot) || !doc.shots[shot]))
    throw Error('Invalid shot index')
  const len = source === 'timeline' ? duration(doc) : (shot == null ? doc.scene : doc.shots[shot]).duration
  if (
    !len ||
    !Array.isArray(times) ||
    !times.length ||
    times.length > 6 ||
    times.some((t) => !Number.isFinite(t) || t < 0 || t > len)
  )
    throw Error('Choose one to six times inside the scene or timeline')
  if (reviewing) throw Error('Another preview is running')
  reviewing = true
  const [width, height] = frameSize(doc.ratio, 450)
  let browser
  const abort = () => browser?.close().catch(() => {})
  signal?.addEventListener('abort', abort, { once: true })
  try {
    browser = await chromium.launch({
      channel: 'chrome',
      headless: true,
      args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    })
    const page = await browser.newPage({ viewport: { width, height } })
    await page.goto('http://127.0.0.1:' + port + '/?worker=preview')
    await page.waitForFunction(() => typeof window.previewWorker === 'function')
    const frames = []
    for (const t of times) {
      signal?.throwIfAborted()
      guard(body)
      await page.evaluate((args) => window.previewWorker(args), { source, shot, t, id, rev })
      const jpeg = await page.screenshot({ type: 'jpeg', quality: 88 })
      frames.push({ t, data: jpeg.toString('base64') })
    }
    guard(body)
    return { source, id, rev, width, height, frames }
  } finally {
    signal?.removeEventListener('abort', abort)
    await browser?.close()
    reviewing = false
  }
}
let busy = false
export async function renderStage(body, port, signal) {
  guard(body)
  if (busy) throw Error('Stage is busy')
  const { stillAt = null, res: resolution = 720, append = false } = body
  if (
    ![360, 720, 1080].includes(resolution) ||
    (stillAt != null && !(stillAt >= 0 && stillAt <= state().doc.scene.duration))
  )
    throw Error('Invalid stage render parameters')
  busy = true
  let browser
  const abort = () => browser?.close().catch(() => {})
  signal?.addEventListener('abort', abort, { once: true })
  try {
    browser = await chromium.launch({
      channel: 'chrome',
      headless: true,
      args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    })
    const page = await browser.newPage()
    await page.goto('http://127.0.0.1:' + port + '/?worker=stage')
    await page.waitForFunction(() => typeof window.renderWorker === 'function')
    signal?.throwIfAborted()
    guard(body)
    const result = await page.evaluate((options) => window.renderWorker(options), {
      stillAt,
      resolution,
      append,
      expected: { id: body.id, rev: body.rev },
    })
    return result
  } finally {
    signal?.removeEventListener('abort', abort)
    busy = false
    await browser?.close()
  }
}

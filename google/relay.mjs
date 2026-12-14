import https from 'node:https'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
const root = fileURLToPath(new URL('../.local/google/', import.meta.url))
const read = (name) => fs.readFileSync(path.join(root, name))
const pair = JSON.parse(read('pair.json'))
const key = crypto.createPublicKey({ key: Buffer.from(pair.pub, 'base64'), format: 'der', type: 'spki' })
const nonces = new Map()
const network = https.createServer(
  { key: read('host.pem'), cert: read('host.crt'), requestTimeout: 90000 },
  handle,
)
let last = 0,
  auth = false,
  poll = null,
  task = null
const check = () => ({ connected: !!task?.sent || Date.now() - last < 32000, auth, busy: !!task })
function answer(res, data, status = 200) {
  if (!res.writableEnded)
    res
      .writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      .end(JSON.stringify(data))
}
function done(data) {
  if (!task) return
  const t = task
  task = null
  clearTimeout(t.timeout)
  t.resolve(data)
}
function deliver() {
  if (!poll || !task || task.sent || poll.destroyed) return
  task.sent = true
  answer(poll, { job: task.job })
  poll = null
}
function dispatch(job) {
  if (task) throw Error('Another Google request is active.')
  if (!check().connected) throw Error('MacBook Pro is offline. Check the worker and Wi-Fi.')
  return new Promise((resolve) => {
    task = {
      job: { ...job, id: crypto.randomUUID() },
      resolve,
      sent: false,
      timeout: setTimeout(
        () => done({ error: 'Worker timed out. Check Google before retrying.' }),
        job.dry ? 30000 : 1350000,
      ),
    }
    deliver()
  })
}
async function handle(req, res) {
  try {
    const route = req.url.slice(1),
      h = req.headers,
      nonce = h['x-nonce'],
      stamp = h['x-time']
    const invalid = () => answer(res, {}, 403)
    if (
      req.socket.remoteAddress !== pair.peer ||
      req.method !== 'POST' ||
      !['next', 'return'].includes(route) ||
      !/^[a-f0-9-]{36}$/.test(nonce) ||
      !/^\d{13}$/.test(stamp) ||
      Math.abs(Date.now() - Number(stamp)) > 120000 ||
      nonces.has(nonce)
    )
      return invalid()
    const data = [],
      limit = route === 'next' ? 1024 : 136 * 1024 * 1024
    if (!Number(h['content-length']) || Number(h['content-length']) > limit) return invalid()
    let count = 0
    for await (const b of req) {
      count += b.length
      if (count > limit) return invalid()
      data.push(b)
    }
    const raw = Buffer.concat(data),
      digest = crypto.createHash('sha256').update(raw).digest('hex')
    if (
      nonces.has(nonce) ||
      !crypto.verify(
        null,
        Buffer.from([route, nonce, stamp, digest].join('/')),
        key,
        Buffer.from(h['x-signature'] || '', 'base64'),
      )
    )
      return invalid()
    nonces.set(nonce, Date.now())
    for (const [id, time] of nonces) if (Date.now() - time > 250000) nonces.delete(id)
    const msg = JSON.parse(raw)
    last = Date.now()
    if (route === 'next') {
      auth = msg.auth === true
      if (poll) answer(poll, {})
      poll = res
      const idle = setTimeout(() => {
        if (poll === res) {
          answer(res, {})
          poll = null
        }
      }, 11000)
      res.on('close', () => {
        clearTimeout(idle)
        if (poll === res) poll = null
      })
      deliver()
    } else {
      if (task?.sent && msg.id === task.job.id) done(msg)
      answer(res, { ok: true })
    }
  } catch {
    answer(res, {}, 400)
  }
}
const ui = express()
ui.disable('x-powered-by')
ui.use((req, res, next) => {
  const origin = req.headers.origin
  if (
    req.headers.host !== '127.0.0.1:4318' ||
    (origin && !['http://127.0.0.1:4317', 'http://localhost:4317'].includes(origin))
  )
    return res.sendStatus(403)
  if (origin) res.set('Access-Control-Allow-Origin', origin).set('Vary', 'Origin')
  res.set('Cache-Control', 'no-store')
  if (req.method === 'OPTIONS')
    return res
      .set('Access-Control-Allow-Methods', 'GET, POST')
      .set('Access-Control-Allow-Headers', 'x-framepath, content-type')
      .sendStatus(204)
  if (req.headers['x-framepath'] !== '1') return res.sendStatus(403)
  next()
})
ui.use(express.json({ limit: '32kb' }))
ui.get('/status', (_, res) => res.json(check()))
ui.post('/check', async (_, res) => {
  if (jobs.some((j) => j.status === 'pending')) throw Error('A Google job is already in progress.')
  const results = {}
  for (const kind of ['image', 'video']) {
    const r = await dispatch({
      dry: true,
      kind,
      prompt: 'Morning light on a bridge',
      duration: 5,
      ratio: '16:9',
      files: [],
    })
    results[kind] = r.ok === true && r.dry === true
    if (!results[kind]) throw Error(r.error || 'Dry run failed for ' + kind)
  }
  res.json({ ...check(), ...results })
})
const studio = 'http://127.0.0.1:4317/'
async function local(route, body) {
  const response = await fetch(studio + route, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-framepath': '1' },
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(120000),
  })
  if (!response.ok) throw Error('Studio request failed. Check the current project.')
  return response
}
const snapshot = async () => await (await local('api/state')).json()
const drafts = new Map()
const base = fs.readFileSync(path.join(root, '../storage'), 'utf8').trim()
const file = path.join(base, 'Google generations.json')
let jobs = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : []
function store() {
  const tmp = file + '.' + crypto.randomUUID()
  fs.writeFileSync(tmp, JSON.stringify(jobs), { mode: 0o600 })
  fs.renameSync(tmp, file)
}
for (const j of jobs)
  if (j.status === 'pending') {
    j.status = 'failed'
    j.error = 'Worker interrupted. Check Google before retrying.'
  }
ui.get('/jobs', async (_, res) => {
  const { id } = await snapshot()
  res.json(jobs.filter((j) => j.project === id))
})
async function inspect(d) {
  const { doc, id, rev, assets } = await snapshot()
  if (d.id !== id || d.rev !== rev) throw Error('Edit changed. Review again.')
  if (!check().connected || !auth)
    throw Error(
      'The MacBook Pro needs an authenticated Gemini API CLI. Open Studio settings or choose Google Flow.',
    )
  if (
    !['image', 'video'].includes(d.kind) ||
    typeof d.prompt !== 'string' ||
    !d.prompt.trim() ||
    d.prompt.length > 5000 ||
    !['16:9', '9:16'].includes(d.ratio) ||
    !Number.isInteger(d.duration) ||
    d.duration < 4 ||
    d.duration > 15 ||
    !Array.isArray(d.refs) ||
    d.refs.length > 6
  )
    throw Error('Use 16:9 or 9:16, 4–15 seconds and up to six references.')
  let total = 0,
    videos = 0
  return d.refs.map((ref) => {
    const a = assets.find((a) => a.id === ref)
    if (!doc.media.includes(ref) || !a || !/^[a-f0-9]{24}$/.test(ref)) throw Error('Missing reference')
    const ext = path.extname(a.name).slice(1).toLowerCase().replace('jpeg', 'jpg')
    if (a.kind === 'video' && d.kind === 'video' && ext === 'mp4') videos++
    else if (a.kind !== 'image' || !['png', 'jpg', 'webp'].includes(ext))
      throw Error('Choose images or one MP4 for a video.')
    total += a.size
    if (!Number.isFinite(total) || total > 16e6 || videos > 1)
      throw Error('Use at most one MP4 and 16 MB of references.')
    return { ref, ext }
  })
}
ui.post('/prepare', async ({ body: d }, res) => {
  const refs = await inspect(d)
  if (drafts.size >= 100) throw Error('Too many pending reviews. Try again in five minutes.')
  const key = crypto.randomUUID()
  const model = d.kind === 'image' ? 'gemini-nano-banana-3' : 'gemini-omni-1.2-flash'
  drafts.set(key, {
    id: d.id,
    rev: d.rev,
    kind: d.kind,
    prompt: d.prompt,
    refs: refs.map((r) => r.ref),
    ratio: d.ratio,
    duration: d.duration,
    model,
  })
  setTimeout(() => drafts.delete(key), 300000).unref()
  res.json({
    key,
    summary:
      'Google Gemini API · ' +
      model +
      '. Billed separately from Flow. No live quote. Confirmation sends your prompt and selected media to MacBook Pro and Google.',
  })
})
async function finish(j, refs) {
  try {
    const files = []
    for (const { ext, ref } of refs) {
      const r = await local('media/' + ref)
      if (!r.headers.has('content-length') || Number(r.headers.get('content-length')) > 16e6)
        throw Error('Invalid media size.')
      files.push({ ext, data: Buffer.from(await r.arrayBuffer()).toString('base64') })
    }
    const { kind, prompt, duration, ratio } = j
    const r = await dispatch({ kind, prompt, duration, ratio, files, confirmed: true, dry: false })
    if (r.error) throw Error(r.error)
    if (r.ext !== (kind === 'image' ? 'png' : 'mp4') || !r.data)
      throw Error('No usable result. Check the generation before retrying.')
    const data = Buffer.from(r.data, 'base64')
    if (
      kind === 'video'
        ? data.toString('ascii', 4, 8) !== 'ftyp'
        : data.toString('hex', 0, 8) !== '89504e470d0a1a0a'
    )
      throw Error('Unexpected media format.')
    const fd = new FormData()
    fd.set('id', j.project)
    fd.set('origin', 'Google CLI')
    fd.set('file', new Blob([data]), 'Google-' + j.id + '.' + r.ext)
    const result = await local('api/import', fd)
    j.asset = (await result.json()).added
    j.status = 'complete'
  } catch (e) {
    j.status = 'failed'
    j.error = e.message.slice(0, 220)
  } finally {
    store()
  }
}
ui.post('/submit', async ({ body: b }, res) => {
  const d = drafts.get(b.key)
  if (!d || b.confirm !== true) throw Error('Review your Google request again.')
  drafts.delete(b.key)
  const refs = await inspect(d)
  if (task || jobs.some((j) => j.status === 'pending')) throw Error('A Google job is already in progress.')
  const j = {
    ...d,
    project: d.id,
    id: crypto.randomUUID(),
    created: new Date().toISOString(),
    status: 'pending',
    provider: 'Google CLI',
  }
  jobs.unshift(j)
  try {
    store()
  } catch {
    jobs.shift()
    throw Error('Cannot save job to Drive. No request was sent.')
  }
  res.json(j)
  finish(j, refs).catch(() => console.warn('Check the Drive connection.'))
})
ui.use((e, req, res, next) => res.status(400).json({ error: e.message }))
network.listen(4322, pair.ip)
ui.listen(4318, '127.0.0.1', () => console.log('Framepath Google relay ready'))

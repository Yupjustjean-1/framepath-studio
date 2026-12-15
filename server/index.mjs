import express from 'express'
import multer from 'multer'
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { execFile, spawn } from 'node:child_process'
import {
  root,
  temp,
  folder,
  state,
  select,
  commit,
  create,
  guard,
  navigate,
  previous,
  projectAssets,
  library,
  asset,
  mediaPath,
  driveStatus,
} from './storage.mjs'
import { uid, makeClip, end } from '../shared/model.js'
import { ingest, extension, detectSilence, scenes } from './media.mjs'
const app = express(),
  server = http.createServer(app)
const port = +(process.env.PORT || 4317),
  production = process.argv.includes('--production')
const clients = new Set()
function event(data) {
  for (const c of clients) c.write('data: ' + JSON.stringify(data) + '\n\n')
}
function send(res, s) {
  event({ rev: s.rev, id: s.id })
  res.json(s)
}
import { installSignIn } from './connect.mjs'
app.disable('x-powered-by')
app.use((req, res, next) => {
  const hosts = ['localhost:' + port, '127.0.0.1:' + port]
  // Allow top-level links into the static editor shell. API and media stay same-origin.
  const landing =
    req.method === 'GET' &&
    req.path === '/' &&
    req.headers['sec-fetch-mode'] === 'navigate' &&
    req.headers['sec-fetch-dest'] === 'document'
  const callback =
    req.method === 'GET' && req.path === '/oauth/higgsfield' && req.headers.host === '127.0.0.1:' + port
  if (
    !callback &&
    (!hosts.includes(req.headers.host) ||
      (req.headers.origin && !hosts.includes(req.headers.origin.replace(/^http:\/\//, ''))) ||
      (req.headers['sec-fetch-site'] === 'cross-site' && !landing))
  )
    return res.sendStatus(403)
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-framepath'] !== '1')
    return res.sendStatus(403)
  res.set('X-Content-Type-Options', 'nosniff')
  res.set('X-Frame-Options', 'DENY')
  res.set('Referrer-Policy', 'no-referrer')
  next()
})
app.use(express.json({ limit: '32mb' }))
app.get('/api/health', (_, res) => res.json({ name: 'framepath-studio', version: 1 }))
app.get('/api/state', (_, res) => res.json(state()))
app.get('/api/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
  res.flushHeaders()
  clients.add(res)
  const ping = setInterval(() => res.write(': ping\n\n'), 20000)
  req.on('close', () => {
    clearInterval(ping)
    clients.delete(res)
  })
})
app.post('/api/save', (req, res) => {
  guard(req.body)
  send(res, commit(req.body.doc, req.body.label))
})
app.post('/api/history', (req, res) => {
  guard(req.body)
  send(res, navigate(req.body.mode, req.body.revTo))
})
app.get('/api/version/:rev', (req, res) => {
  const doc = previous(+req.params.rev)
  res.json(req.query.assets === '1' ? { doc, assets: projectAssets(doc) } : doc)
})
app.post('/api/projects', (req, res) => {
  guard(req.body)
  const { target, name, copy } = req.body
  send(res, target ? select(target) : create(name, copy ? { ...state().doc, name } : undefined))
})
app.get('/api/storage', (_, res) =>
  res.json({
    ...driveStatus(),
    inbox: fs
      .readdirSync(folder('Inbox'), { withFileTypes: true })
      .filter((d) => d.isFile() && extension.test(d.name))
      .map((d) => d.name),
    library: library.map(({ file, dir, ...a }) => a),
  }),
)
// Only launch this checkout's fixed, interactive local client. No prompt enters a shell.
app.post('/api/launch-director', (req, res) => {
  guard(req.body)
  if (process.platform !== 'darwin' || port !== 4317 || !production)
    return res.status(409).json({ error: 'Use Open Director.command on this Mac.' })
  execFile('/usr/bin/open', ['-a', 'Terminal', path.join(root, 'Open Director.command')], (err) => {
    if (err) return res.status(503).json({ error: 'Open Director.command manually.' })
    res.json({ opened: true })
  })
})
app.post('/api/reveal', (req, res) => {
  const name = ['Media', 'Inbox', 'Exports', 'Projects'].includes(req.body.folder) ? req.body.folder : ''
  execFile('open', [folder(name)])
  res.json({ ok: true })
})
app.get('/media/:id', (req, res) => {
  const a = asset(req.params.id)
  res.sendFile(mediaPath(a))
})
app.use('/previews', express.static(folder('Previews'), { index: false, dotfiles: 'deny' }))
app.use('/exports', express.static(folder('Exports'), { index: false, dotfiles: 'deny' }))
const upload = multer({
  storage: multer.diskStorage({
    destination: temp,
    filename: (_, file, cb) => cb(null, uid() + path.extname(file.originalname).toLowerCase().slice(0, 9)),
  }),
  limits: { files: 1, fileSize: 30 * 1024 ** 3 },
})
function attach(res, a, body) {
  const s = state()
  if (body.rev !== undefined) guard({ id: body.id, rev: Number(body.rev) })
  if (body.id !== s.id) throw Error('Project changed. Your media is available in Drive.')
  const p = structuredClone(s.doc)
  if (!p.media.includes(a.id)) p.media.push(a.id)
  if (body.append === 'yes' || body.append === true) {
    const track = a.kind === 'audio' ? 'A1' : 'V1'
    p.clips.push(makeClip(a, Math.max(0, ...p.clips.filter((c) => c.track === track).map(end)), track))
  }
  if (body.reference === 'yes' && a.kind === 'image')
    p.scene.references = [...new Set([...p.scene.references, a.id])].slice(-12)
  const snap = commit(p, 'Added ' + a.name)
  send(res, { ...snap, added: a.id })
}
app.post('/api/board-source', upload.single('file'), async (req, res) => {
  if (!req.file) throw Error('No rendered shot')
  try {
    guard({ id: req.body.id, rev: Number(req.body.rev) })
    const name = Buffer.from(req.file.originalname, 'latin1').toString('utf8')
    const { id, kind, duration } = await ingest(req.file.path, name, 'Stage')
    res.json({ id, kind, duration })
  } finally {
    fs.rmSync(req.file.path, { force: true })
  }
})
app.post('/api/import', upload.single('file'), async (req, res) => {
  if (!req.file) throw Error('No media supplied')
  try {
    attach(
      res,
      await ingest(
        req.file.path,
        Buffer.from(req.file.originalname, 'latin1').toString('utf8'),
        String(req.body.origin || 'Import').slice(0, 40),
      ),
      req.body,
    )
  } finally {
    fs.rmSync(req.file.path, { force: true })
  }
})
app.post('/api/inbox', async (req, res) => {
  const { file, media } = req.body
  if (media) return attach(res, asset(media), req.body)
  if (
    !extension.test(file) ||
    path.basename(file) !== file ||
    !fs.lstatSync(folder('Inbox/' + file)).isFile()
  )
    throw Error('Select a file from Inbox')
  attach(res, await ingest(folder('Inbox/' + file), file, 'Drive Inbox', true), req.body)
})
app.post('/api/silence', async (req, res) => res.json(await detectSilence(asset(req.body.media))))
import { installExports } from './export.mjs'
installExports(app)
import { installPhone } from './phone.mjs'
installPhone(app, server, port)
import { installDirector } from './director.mjs'
installDirector(app, send, event, port)
import { installLocations } from './locations.mjs'
installLocations(app, attach)
import { installCards } from './cards.mjs'
installCards(app, attach)
import { installControl } from './control.mjs'
installControl(app, port)
import { installProviders } from './provider.mjs'
installProviders(app, event)
app.post('/api/scenes', async (req, res) => res.json(await scenes(asset(req.body.media))))
installSignIn(app, port)
app.use('/api', (_, res) => res.status(404).json({ error: 'Unknown studio command' }))
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err)
  console.error(err.message.slice(0, 400))
  res.status(err.status || 400).json({ error: err.issues?.[0]?.message || err.message })
})
if (production) app.use(express.static(path.join(root, 'dist')))
else {
  const vite = await import('vite')
  const v = await vite.createServer({
    root,
    server: {
      middlewareMode: true,
      hmr: { server },
      fs: { deny: ['**/.local/**', '**/research/**', '**/.git/**', '**/*.pem', '**/.env*'] },
    },
    appType: 'mpa',
  })
  app.use(v.middlewares)
}
server.listen(port, '127.0.0.1', () => {
  console.log('Framepath • http://127.0.0.1:' + port)
  if (
    production &&
    port === 4317 &&
    !process.env.FRAMEPATH_STORAGE &&
    fs.existsSync(path.join(root, '.local/google/pair.json'))
  ) {
    // The launcher exits immediately when a standalone relay already owns the port.
    const relay = spawn(path.join(root, 'Start Google relay.command'), [], { cwd: root, stdio: 'inherit' })
    relay.on('error', () => console.warn('Google relay unavailable'))
    process.once('exit', () => {
      if (relay.exitCode === null && !relay.signalCode) relay.kill()
    })
  }
})
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit())

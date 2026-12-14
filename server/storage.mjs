import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { uid, validate, newProject } from '../shared/model.js'
export const root = fileURLToPath(new URL('../', import.meta.url))
export const settings = path.join(root, '.local')
fs.mkdirSync(settings, { recursive: true, mode: 0o700 })
const location = path.join(settings, 'storage')
export const drive = process.env.FRAMEPATH_STORAGE || fs.readFileSync(location, 'utf8').trim()
if (!path.isAbsolute(drive) || !fs.existsSync(drive))
  throw Error('Your studio folder is offline. Start Google Drive, then reopen Framepath.')
export const folder = (name) => path.join(drive, name)
for (const d of ['Media', 'Projects', 'Previews', 'Exports', 'Inbox'])
  fs.mkdirSync(folder(d), { recursive: true })
// Only reclaim scratch directories created by a Framepath process that has exited.
for (const name of fs.readdirSync(settings)) {
  const owner = /^cache-(\d+)-[a-zA-Z0-9]{6}$/.exec(name)
  if (!owner) continue
  try {
    process.kill(Number(owner[1]), 0)
  } catch (e) {
    if (e.code === 'ESRCH')
      try {
        fs.rmSync(path.join(settings, name), { recursive: true, force: true })
      } catch {}
  }
}
export const temp = fs.mkdtempSync(path.join(settings, 'cache-' + process.pid + '-'))
process.on('exit', () => fs.rmSync(temp, { recursive: true, force: true }))
export function atomic(file, object) {
  const scratch = path.join(path.dirname(file), '.save-' + uid())
  try {
    fs.writeFileSync(scratch, JSON.stringify(object), { mode: 0o600 })
    fs.renameSync(scratch, file)
  } finally {
    fs.rmSync(scratch, { force: true })
  }
}
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const catalog = folder('Library.json')
export const library = fs.existsSync(catalog) ? read(catalog) : []
export function register(a) {
  if (!library.some((x) => x.id === a.id)) library.push(a)
  atomic(catalog, library)
  return a
}
export const asset = (id) => {
  const a = library.find((a) => a.id === id)
  if (!a) throw Error('Media not found')
  return a
}
export const mediaPath = (a) => {
  if (!a.file || a.file !== path.basename(a.file)) throw Error('Invalid source')
  return path.join(folder(a.dir === 'Inbox' ? 'Inbox' : 'Media'), a.file)
}
const indexFile = folder('Projects/index.json')
const db = fs.existsSync(indexFile) ? read(indexFile) : { active: '', projects: [] }
let project
const projectFile = (id) => folder('Projects/' + id + '.json')
const snapshots = (id) => folder('Projects/' + id + '-versions')
export const projectAssets = (doc) =>
  library.filter((a) => doc.media.includes(a.id)).map(({ file, dir, ...a }) => a)
export function state() {
  const { id, rev, doc, history, undo, redo } = project
  const assets = projectAssets(doc)
  return { id, rev, doc, history, assets, undo: !!undo.length, redo: !!redo.length, projects: db.projects }
}
export function select(id) {
  if (!db.projects.some((p) => p.id === id)) throw Error('Unknown project')
  const data = read(projectFile(id))
  data.doc = validate(data.doc, library)
  if (db.active !== id) {
    db.active = id
    atomic(indexFile, db)
  }
  project = data
  return state()
}
export function create(name, doc) {
  const id = uid(),
    data = { id, rev: 0, doc: validate(doc || newProject(name), library), history: [], undo: [], redo: [] }
  fs.mkdirSync(snapshots(id))
  atomic(projectFile(id), data)
  db.projects.push({ id, name: data.doc.name })
  return select(id)
}
export function guard({ id, rev }) {
  if (id !== project.id || rev !== project.rev)
    throw Object.assign(Error('Another edit arrived. Refresh and retry.'), { status: 409 })
}
function write(data) {
  atomic(projectFile(data.id), data)
  project = data
  const entry = db.projects.find((x) => x.id === data.id)
  if (data.doc.name !== entry.name) {
    entry.name = data.doc.name
    atomic(indexFile, db)
  }
  return state()
}
export function commit(doc, label, mode = 'edit') {
  const p = project,
    valid = validate(doc, library)
  const file = path.join(snapshots(p.id), p.rev + '.json')
  if (!fs.existsSync(file)) atomic(file, p.doc)
  const undo = mode === 'undo' ? p.undo.slice(0, -1) : [...p.undo, p.rev].slice(-150)
  const redo = mode === 'undo' ? [...p.redo, p.rev] : mode === 'redo' ? p.redo.slice(0, -1) : []
  const rev = p.rev + 1,
    record = { rev, at: new Date().toISOString(), label: String(label || 'Edit').slice(0, 1200) }
  return write({ ...p, rev, doc: valid, history: [record, ...p.history].slice(0, 500), undo, redo })
}
export function previous(rev) {
  if (!Number.isInteger(rev) || rev < 0 || rev > project.rev) throw Error('Unknown revision')
  return rev === project.rev ? project.doc : read(path.join(snapshots(project.id), rev + '.json'))
}
export function navigate(mode, rev) {
  const n = mode === 'restore' ? rev : project[mode]?.at(-1)
  if (n == null) throw Error('No version available')
  return commit(previous(n), mode + ' → v' + n, mode)
}
export const driveStatus = () => ({
  name: path.basename(drive),
  cloud: drive.includes('/CloudStorage/GoogleDrive-'),
  online: fs.existsSync(drive),
})
if (db.active) select(db.active)
else create('Solstice', newProject('Solstice', true))

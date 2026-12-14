import { parseArgs } from 'node:util'
import { readFileSync } from 'node:fs'
import { manual, preview, script } from './plan.mjs'
const print = (x) => console.log(JSON.stringify(x, null, 2))
const stamp = (s) => s.id + '@' + s.rev
const summary = (s) => ({
  stamp: stamp(s),
  project: s.doc.name,
  clips: s.doc.clips.length,
  notes: s.doc.notes.length,
  shots: s.doc.shots.length,
})
async function api(route, body) {
  const port = Number(process.env.FRAMEPATH_PORT || 4317)
  const response = await fetch('http://127.0.0.1:' + port + '/api/' + route, {
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    ...(body
      ? {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-framepath': '1' },
          body: JSON.stringify(body),
        }
      : {}),
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.error || response.statusText)
  return result
}
async function main() {
  const {
    positionals: [cmd, ...arg],
    values: { apply, file, code },
  } = parseArgs({
    allowPositionals: true,
    options: { apply: { type: 'string' }, file: { type: 'string' }, code: { type: 'boolean' } },
  })
  if (cmd === 'search')
    return console.log(
      manual
        .split('\n')
        .filter((l) => l.toLowerCase().includes(arg.join(' ').toLowerCase()))
        .join('\n') || 'No matches',
    )
  if (!['state', 'execute', 'undo', 'redo'].includes(cmd))
    return console.log(
      'scripts/framepath state | search [term] | execute [--code] [--file path | JSON] [--apply id@rev] | undo/redo --apply id@rev',
    )
  const s = await api('state'),
    { id, rev, doc, assets } = s
  if (cmd === 'state') return print({ stamp: stamp(s), project: doc, assets, undo: s.undo, redo: s.redo })
  if (apply !== undefined && stamp(s) !== apply)
    throw Error('Project or revision changed. Read state and preview again.')
  if (cmd !== 'execute') {
    if (!apply) throw Error('Pass --apply id@rev from state')
    return print(summary(await api('history', { id, rev, mode: cmd })))
  }
  if (file && arg.length) throw Error('Supply one input')
  if (!file && !arg.length && process.stdin.isTTY) throw Error('Supply JSON or --file')
  const raw = file ? readFileSync(file, 'utf8') : arg.length ? arg.join(' ') : readFileSync(0, 'utf8')
  const plan = code ? await script(raw, doc, assets) : JSON.parse(raw)
  const actions = plan.actions ?? plan
  const next = await preview(s, actions)
  if (!apply) return print({ preview: true, ...summary({ ...s, doc: next }), actions })
  const { snapshot } = await api('actions', { id, rev, actions, label: 'Framepath • assistant batch' })
  print({ applied: true, ...summary(snapshot) })
}
main().catch((e) => {
  console.error(e.message === 'fetch failed' ? 'Start Framepath on this Mac first.' : e.message)
  process.exitCode = 1
})

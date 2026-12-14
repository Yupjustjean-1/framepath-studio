// Keep a single short AAC mix in memory. The key excludes picture-only changes.
import fs from 'node:fs'
import { asset, mediaPath } from './storage.mjs'
import { duration } from '../shared/model.js'
let mix
const limit = 8 * 1024 * 1024
export function clearMix() {
  mix = undefined
}
function signature(p) {
  const rows = []
  for (const c of p.clips) {
    if (c.track === 'T1' || p.muted.includes(c.track) || !c.volume) continue
    const a = asset(c.asset)
    if (!a.audio) continue
    const file = mediaPath(a),
      s = fs.statSync(file, { bigint: true })
    rows.push([
      file,
      String(s.size),
      String(s.mtimeNs),
      String(s.ctimeNs),
      c.asset,
      c.track,
      c.at,
      c.in,
      c.length,
      c.volume,
      c.speed,
      c.fadeIn,
      c.fadeOut,
    ])
  }
  return JSON.stringify([duration(p), rows])
}
export async function soundtrack(p, dest, signal, render) {
  signal?.throwIfAborted()
  const key = signature(p)
  if (mix?.key === key) {
    await fs.promises.writeFile(dest, mix.data, { signal, flag: 'wx' })
    return true
  }
  await render(dest, signal)
  if (fs.statSync(dest).size <= limit && signature(p) === key) {
    const data = await fs.promises.readFile(dest, { signal })
    mix = { key, data }
  }
  return false
}

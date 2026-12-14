// Rerender only groups of pictures affected by a title or fade. An untouched range
// starts at an original keyframe, so it never depends on a replaced sample.
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { asset, settings, temp } from './storage.mjs'
import { soundtrack as renderAudio, clearMix } from './sound-cache.mjs'
import { metadata, splice } from './splice.mjs'
import { transcode, probe } from './media.mjs'
import { duration, end } from '../shared/model.js'
const binary = path.join(settings, 'patch')
const cache = new Map()
const cap = 32 * 1024 * 1024
function remember(key, entry) {
  if (entry.bytes.length > cap) return
  cache.delete(key)
  cache.set(key, entry)
  if (cache.size > 64) cache.delete(cache.keys().next().value)
  let size = 0
  for (const [k, v] of [...cache.entries()].reverse()) {
    size += v.bytes.length
    if (size > cap) cache.delete(k)
  }
}
function check(ok) {
  if (!ok) throw Error('Selective export unavailable')
}
function run(plan, signal) {
  return new Promise((resolve, reject) => {
    const cp = spawn(binary, [], { signal, timeout: 600000 })
    const stdout = [],
      stderr = []
    cp.stdout.on('data', (b) => stdout.push(b))
    cp.stderr.on('data', (b) => stderr.push(b))
    cp.on('error', reject)
    cp.stdin.on('error', reject)
    cp.on('close', (code) => {
      try {
        if (code !== 0) throw Error(Buffer.concat(stderr).toString().trim() || 'Camera patch interrupted')
        resolve(JSON.parse(Buffer.concat(stdout).toString()))
      } catch (e) {
        reject(e)
      }
    })
    cp.stdin.end(JSON.stringify(plan))
  })
}
function tile(c, w, h, title, file) {
  const rgba = title(c, w, h)
  let left = w,
    right = 0,
    top = h,
    bottom = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!rgba[(y * w + x) * 4 + 3]) continue
      left = Math.min(left, x & ~1)
      right = Math.max(right, (x + 2) & ~1)
      top = Math.min(top, y & ~1)
      bottom = Math.max(bottom, (y + 2) & ~1)
    }
  if (right <= left) return null
  const width = right - left,
    height = bottom - top
  const rows = Buffer.allocUnsafe(width * height * 4)
  for (let y = 0; y < height; y++) {
    const start = ((top + y) * w + left) * 4
    rows.set(rgba.subarray(start, start + width * 4), y * width * 4)
  }
  fs.writeFileSync(file, rows)
  return { effect: c, file, width, height, left, top }
}
function table(ref, sizes, keys, bytes) {
  const count = sizes.length,
    offsets = new Uint32Array(count + 1),
    data = Buffer.alloc(count * 4)
  let offset = 0
  for (let i = 0; i < count; i++) {
    const n = sizes[i]
    check(Number.isSafeInteger(n) && n > 0)
    data.writeUInt32BE(n, i * 4)
    offsets[i] = offset
    offset += n
  }
  check(
    offset === bytes && bytes < 4200000000 && keys.every((k) => Number.isInteger(k) && k >= 0 && k < count),
  )
  offsets[count] = offset
  return { ...ref, count, offsets, sizes: data, sync: new Set(keys) }
}
async function render(parts, media, ref, config, w, h, fps, signal, title, dir, progress) {
  const pending = [],
    entries = []
  let cached = 0,
    total = 0
  for (const part of parts) {
    if (!part.win) continue
    const { win, titles } = part
    const stat = fs.statSync(win.file, { bigint: true })
    const key = crypto
      .createHash('sha256')
      .update(JSON.stringify([win, titles, config, fps, w, h, String(stat.size), String(stat.mtimeNs)]))
      .digest('hex')
    let entry = cache.get(key)
    const filename = path.join(dir, 'tile-' + cached)
    if (entry) {
      cached += win.count
      fs.writeFileSync(filename, entry.bytes)
      media.set(filename, table(ref, entry.sizes, entry.keys, entry.bytes.length))
      part.file = filename
      part.start = 0
    } else {
      entries.push({ part, key, start: total })
      pending.push(win)
      total += win.count
    }
  }
  if (!pending.length) return cached
  const all = [...new Set(entries.flatMap(({ part }) => part.titles))]
  const tiles = all.map((c, i) => tile(c, w, h, title, path.join(dir, 'title-' + i))).filter(Boolean)
  progress(0.11)

  // Keep at most two VT encoders in flight. Each range starts at a forced IDR.
  const groups = [entries]
  if (entries.length > 1 && total >= 120 && w * h <= 2073600) {
    const split = entries
      .slice(1)
      .reduce((best, e) => (Math.abs(e.start - total / 2) < Math.abs(best.start - total / 2) ? e : best))
    if (Math.min(split.start, total - split.start) >= 36)
      groups.push(groups[0].splice(entries.indexOf(split)))
  }
  const controller = new AbortController()
  const groupSignal = AbortSignal.any([signal, controller.signal])
  async function encode(group, index) {
    const output = path.join(dir, 'packets-' + index)
    const { sizes, keys } = await run(
      { width: w, height: h, fps, config, output, windows: group.map(({ part }) => part.win), titles: tiles },
      groupSignal,
    )
    check(sizes.length === group.reduce((n, e) => n + e.part.win.count, 0))
    const data = table(ref, sizes, keys, fs.statSync(output).size)
    media.set(output, data)
    const fd = fs.openSync(output, 'r')
    try {
      for (const { part, key, start: initial } of group) {
        const start = initial - group[0].start
        check(data.sync.has(start))
        part.file = output
        part.start = start / fps
        const end = start + part.win.count,
          n = data.offsets[end] - data.offsets[start]
        if (n <= cap) {
          const bytes = Buffer.allocUnsafe(n)
          if (fs.readSync(fd, bytes, 0, n, data.offsets[start]) === n)
            remember(key, {
              bytes,
              sizes: sizes.slice(start, end),
              keys: keys.filter((k) => k >= start && k < end).map((k) => k - start),
            })
        }
      }
    } finally {
      fs.closeSync(fd)
    }
  }
  const tasks = groups.map(encode)
  try {
    await Promise.all(tasks)
  } finally {
    controller.abort()
    await Promise.allSettled(tasks)
  }
  return cached
}
export async function patchFilm(p, w, h, dest, signal, progress, planFor, title, mix) {
  if (!fs.existsSync(binary) || w > 4096 || h > 4096) return
  const visible = p.clips.filter(
    (c) => !p.hidden.includes(c.track) && !c.track.startsWith('A') && c.opacity > 0,
  )
  const titles = visible.filter((c) => c.track === 'T1')
  const clips = visible.filter((c) => c.track !== 'T1').sort((a, b) => a.at - b.at)
  if (
    !clips.length ||
    clips.length > 500 ||
    titles.length > 64 ||
    (!titles.length && !clips.some((c) => c.fadeIn || c.fadeOut)) ||
    clips.some((c) => c.track !== 'V1' || asset(c.asset).origin !== 'Stage' || asset(c.asset).audio) ||
    titles.some((c) => c.tone !== 'Original' || c.speed !== 1)
  )
    return
  const clean = clips.map((c) => ({ ...c, fadeIn: 0, fadeOut: 0 }))
  const plan = planFor({ ...p, clips: clean }, w, h)
  if (!plan || Math.abs(end(clips.at(-1)) - duration(p)) > 0.0001) return
  const { fps } = p,
    media = new Map(),
    parts = []
  let changed = 0,
    timeline = 0,
    ref
  for (const [i, s] of plan.entries()) {
    signal?.throwIfAborted()
    const m = media.get(s.file) || (await metadata(s.file))
    media.set(s.file, m)
    ref ??= m
    const base = clips[i],
      start = Math.round(s.start * fps),
      n = Math.round(s.length * fps)
    if (
      !ref.stsd.equals(m.stsd) ||
      m.fps !== fps ||
      !m.sync.has(start) ||
      n < 1 ||
      start + n > m.count ||
      Math.abs(s.start * fps - start) > 0.01 ||
      Math.abs(s.length * fps - n) > 0.01 ||
      Math.abs(base.at * fps - timeline) > 0.01
    )
      return
    const cuts = [...m.sync].filter((k) => k >= start && k < start + n).sort((a, b) => a - b)
    cuts.push(start + n)
    let previous = null
    for (let j = 0; j < cuts.length - 1; j++) {
      const first = cuts[j],
        count = cuts[j + 1] - first,
        a = timeline / fps,
        b = (timeline + count) / fps
      const active = titles.filter((c) => c.at < b && end(c) > a)
      const render =
        active.length > 0 ||
        (base.fadeIn && a < base.at + base.fadeIn) ||
        (base.fadeOut && b > end(base) - base.fadeOut)
      if (render) changed += count
      if (previous && !!previous.win === !!render) {
        if (previous.win) {
          previous.win.count += count
          previous.titles = titles.filter((c) => c.at < b && end(c) > previous.win.timeline / fps)
        }
        previous.length += count / fps
      } else {
        previous = { file: s.file, start: first / fps, length: count / fps }
        if (render)
          Object.assign(previous, { win: { file: s.file, first, count, timeline, base }, titles: active })
        parts.push(previous)
      }
      timeline += count
    }
  }
  if (
    !changed ||
    changed > timeline * 0.6 ||
    changed > 7200 ||
    parts.length > 512 ||
    Math.abs(duration(p) * fps - timeline) > 0.01
  )
    return
  const i = ref.stsd.indexOf('avcC')
  if (i < 4) return
  const config = ref.stsd.subarray(i + 4, i - 4 + ref.stsd.readUInt32BE(i - 4)).toString('base64')
  const withAudio = p.clips.some(
    (c) => c.track !== 'T1' && asset(c.asset).audio && !p.muted.includes(c.track) && c.volume > 0,
  )
  const dir = fs.mkdtempSync(path.join(temp, 'patch-'))
  const pic = withAudio ? path.join(dir, 'picture.mp4') : dest,
    audio = path.join(dir, 'mix.mp4')
  const cancel = new AbortController()
  const stop = signal ? AbortSignal.any([signal, cancel.signal]) : cancel.signal
  const soundtrack = withAudio ? renderAudio(p, audio, stop, mix) : Promise.resolve(false)
  soundtrack.catch(() => {})
  try {
    const cached = await render(parts, media, ref, config, w, h, fps, stop, title, dir, progress)
    progress(0.78)
    const info = await splice(parts, pic, fps, stop, media)
    check(info.frames === timeline)
    const audioReused = await soundtrack
    progress(0.9)
    if (withAudio) {
      await transcode(
        ['-i', pic, '-i', audio, '-map', '0:v', '-map', '1:a', '-c', 'copy', '-movflags', '+faststart', dest],
        { signal: stop },
      )
    }
    const verified = await probe(dest)
    check(verified.audio === withAudio)
    return {
      verified,
      partial: {
        audioReused,
        frames: timeline,
        copied: timeline - changed,
        rendered: changed - cached,
        cached,
      },
    }
  } finally {
    cancel.abort()
    await soundtrack.catch(() => {})
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
// For reproducible measurements and terminating a workspace session.
export function clearPatchCache() {
  cache.clear()
  clearMix()
}

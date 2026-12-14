import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const scratch = (process.env.FRAMEPATH_STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), 'framepath-media-')))
const { temp, folder, state, guard, commit, previous, navigate, library, mediaPath } =
  await import('../server/storage.mjs')
const { transcode, ingest, probe, scenes, detectSilence } = await import('../server/media.mjs')
const { exportFilm, planFor } = await import('../server/export.mjs')
const { makeClip, Clip, frameSize } = await import('../shared/model.js')
after(() => fs.rmSync(scratch, { recursive: true, force: true }))
const source = folder('Inbox/sequence.mp4')
await transcode([
  '-filter_complex',
  'color=red:s=640x360:r=24:d=1[a];color=blue:s=640x360:r=24:d=1[b];[a][b]concat=n=2:v=1:a=0[v];sine=frequency=600:duration=1,apad=pad_dur=1[aud]',
  '-map',
  '[v]',
  '-map',
  '[aud]',
  '-c:v',
  'libx264',
  '-c:a',
  'aac',
  source,
])
const a = await ingest(source, 'sequence.mp4', 'Drive Inbox', true)
const p = structuredClone(state().doc)
p.media = [a.id]
p.clips = [makeClip(a, 0, 'V1')]
test('Inbox links the source in place and deduplicates repeats', async () => {
  assert.equal(mediaPath(a), source)
  assert.equal((await ingest(source, 'second.mp4')).id, a.id)
  assert.equal(library.length, 1)
  assert.equal(fs.readdirSync(folder('Media')).length, 0)
  assert(a.wave.length > 10)
  assert.equal(a.audio, true)
  const spans = await scenes(a)
  assert.equal(spans.length, 2)
  assert(Math.abs(spans[1].start - 1) < 0.01)
  assert((await detectSilence(a)).length > 0)
})
test('restore, undo, redo and revision conflict preserve the project', () => {
  const first = state()
  const one = commit(p, 'Add video')
  assert.throws(() => guard(first))
  assert.deepEqual(previous(0), first.doc)
  assert.deepEqual(navigate('undo').doc, first.doc)
  assert.deepEqual(navigate('redo').doc, one.doc)
  assert.deepEqual(navigate('restore', 0).doc, first.doc)
})
test('alpha title, mixed audio, speed, portrait crop, overlay, and software export', async () => {
  const doc = structuredClone(p)
  const v = doc.clips[0]
  doc.ratio = '9:16'
  Object.assign(v, { length: 1.5, speed: 1.25, tone: 'Warm', fadeOut: 0.1 })
  doc.clips.push({
    ...makeClip(a, 0.35, 'V2'),
    in: 1,
    length: 0.5,
    volume: 0,
    zoom: 0.6,
    opacity: 0.5,
    x: 0.1,
  })
  doc.clips.push({ ...makeClip(a, 0, 'A2'), volume: 0.5, length: 1 })
  doc.clips.push(
    Clip.parse({
      id: 'text',
      track: 'T1',
      text: 'Two\nlines',
      length: 1,
      at: 0.1,
      fadeIn: 0.1,
      opacity: 0.78,
    }),
  )
  assert.equal(planFor(doc, 640, 360), null)
  const dest = path.join(temp, 'portrait.mp4')
  const result = await exportFilm(doc, { destination: dest, res: 360, mode: 'software' })
  const info = await probe(dest)
  assert.equal(result.engine, 'H.264 software')
  assert(info.audio)
  assert.equal(info.fps, 24)
  assert.deepEqual([info.width, info.height], frameSize(doc.ratio, 360))
  assert(Math.abs(info.duration - 1.5) < 0.02)
})
test('compatible cut retains source order and audio, even between keyframes', async () => {
  const doc = structuredClone(p)
  doc.clips = [
    { ...makeClip(a, 0, 'V1'), in: 1.125, length: 0.625 },
    { ...makeClip(a, 0.625, 'V1'), in: 0.125, length: 0.625 },
  ]
  const dest = path.join(temp, 'ordered.mp4')
  const r = await exportFilm(doc, { destination: dest, res: 360 })
  console.log('Trim engine', r.engine)
  assert((await probe(dest)).audio)
  const pixels = await transcode([
    '-i',
    dest,
    '-an',
    '-vf',
    'scale=1:1',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    'pipe:1',
  ])
  assert.equal(pixels.length, 90)
  for (let i = 0; i < 30; i++)
    assert((i < 15 ? pixels[i * 3 + 2] : pixels[i * 3]) > 180, 'Unexpected color at frame ' + i)
})
test('proxy preserves original file and outputs browser-ready video', async () => {
  const f = path.join(temp, 'intermediate.mkv')
  await transcode(['-i', source, '-pix_fmt', 'yuv444p', '-c:v', 'libx264', '-c:a', 'aac', f])
  const b = await ingest(f, 'intermediate.mkv')
  assert(b.src.endsWith('.mp4'))
  assert.equal((await probe(folder(b.src.slice(1).replace('previews/', 'Previews/')))).pix, 'yuv420p')
  assert.equal((await probe(mediaPath(b))).pix, 'yuv444p')
})

test('Rush keeps all camera frames intact while mixing sound across two tracks', async () => {
  const doc = structuredClone(p)
  doc.clips[0].volume = 0.45
  doc.clips.push({ ...makeClip(a, 0.25, 'A1'), in: 0.1, length: 0.73, volume: 0.5, fadeIn: 0.05 })
  doc.clips.push({ ...makeClip(a, 0.8, 'A2'), in: 0, length: 0.8, speed: 1.25, volume: 0.7, fadeOut: 0.1 })
  const destination = path.join(temp, 'audio-only-mix.mp4')
  const result = await exportFilm(doc, { res: 360, destination })
  assert.equal(result.engine, 'Rush • soundtrack')
  const frames = async (file) =>
    (await transcode(['-i', file, '-map', '0:v', '-f', 'framemd5', 'pipe:1']))
      .toString()
      .split('\n')
      .filter((x) => x.startsWith('0,'))
      .map((line) => line.split(',').at(-1))
  const old = await frames(source)
  assert.equal(old.length, 48)
  assert.deepEqual(await frames(destination), old)
  const pcm = async (file) =>
    transcode(['-i', file, '-vn', '-ar', '8000', '-ac', '1', '-f', 's16le', 'pipe:1'])
  const track = await pcm(destination)
  assert.notDeepEqual(track, await pcm(source))
  const stereo = path.join(temp, 'mixed-compositor.mp4')
  await exportFilm(doc, { res: 360, destination: stereo, mode: 'software' })
  assert.deepEqual(track, await pcm(stereo))
  doc.clips.push(Clip.parse({ id: 'overlay', track: 'T1', at: 0, length: 1, text: 'Force composite' }))
  const withTitle = await exportFilm(doc, { res: 360, destination: path.join(temp, 'audio-title.mp4') })
  assert.notEqual(withTitle.engine, 'Rush • soundtrack')
})

test('AAC reuse invalidates on each audible edit and on a linked file change', async () => {
  const { soundtrack, clearMix } = await import('../server/sound-cache.mjs')
  const d = structuredClone(p)
  const render = async (file) => fs.writeFileSync(file, 'mix')
  let i = 0
  const test = async (want) =>
    assert.equal(await soundtrack(d, path.join(temp, 'cache-' + i++), undefined, render), want)
  await test(false)
  await test(true)
  d.clips.push(Clip.parse({ id: 'demo', text: 'New title', track: 'T1', at: 0, length: 1 }))
  await test(true)
  const c = d.clips[0]
  for (const k of ['volume', 'speed', 'fadeIn', 'fadeOut', 'at', 'in', 'length']) {
    c[k] += 0.01
    await test(false)
    await test(true)
  }
  d.muted.push('V1')
  await test(false)
  d.muted = []
  await test(false)
  fs.utimesSync(source, new Date(), new Date(Date.now() + 500))
  await test(false)
  clearMix()
  await test(false)
})

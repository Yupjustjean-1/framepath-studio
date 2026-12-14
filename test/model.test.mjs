import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Actor,
  Clip,
  newProject,
  shot,
  validate,
  upsert,
  transformAt,
  makeClip,
  split,
  removeRange,
  end,
  duration,
  frameSize,
} from '../shared/model.js'
const source = { id: 'A', kind: 'video', duration: 10, audio: true }
function project() {
  const p = newProject()
  p.media = ['A']
  p.clips = [makeClip(source, 0, 'V1')]
  return p
}
test('ripple cut trims and keeps source in-points at 2× across layers', () => {
  const p = project()
  Object.assign(p.clips[0], { speed: 2, length: 5 })
  p.clips.push(Clip.parse({ id: 'title', track: 'T1', text: 'Hello', length: 2, at: 1 }))
  p.notes = [{ id: 'n', t: 4, text: 'mark' }]
  removeRange(p, 1.5, 2.5)
  const d = validate(p, [source])
  assert.deepEqual(
    d.clips.map((c) => [c.at, c.in, c.length]),
    [
      [0, 0, 1.5],
      [1.5, 5, 2.5],
      [1, 0, 0.5],
      [1.5, 1.5, 0.5],
    ],
  )
  assert.equal(duration(d), 4)
  assert.equal(d.notes[0].t, 3)
})
test('clip boundaries are half-open, split preserves elapsed source time', () => {
  const p = project(),
    c = p.clips[0]
  Object.assign(c, { at: 2, in: 1, speed: 1.5, length: 6 })
  const id = split(p, c.id, 4)
  assert.equal(end(c), 4)
  assert.equal(p.clips[1].id, id)
  assert.equal(p.clips[1].in, 4)
  assert.equal(duration(p), 8)
  assert.throws(() => split(p, c.id, 4))
  validate(p, [source])
})
test('no negative clips, unknown sources or missing targets', () => {
  const p = project()
  assert.throws(() => validate(p, []))
  p.clips[0].in = 1
  assert.throws(() => validate(p, [source]))
  p.clips[0].length = -2
  assert.throws(() => validate(p, [source]))
  p.clips = []
  p.scene.keys[0].t = 10
  assert.throws(() => validate(p, [source]))
})
test('interpolate, hold, insert, and maintain a fixed subject size with a dolly zoom', () => {
  const ks = shot('Dolly zoom', 4)
  for (const k of ks)
    assert.ok(
      Math.abs(k.pos[2] * Math.tan((k.fov * Math.PI) / 360) - 5 * Math.tan((43 * Math.PI) / 360)) < 0.00001,
    )
  const a = shot('Push', 5)
  a[0].ease = 'hold'
  assert.deepEqual(transformAt(a, 4).pos, a[0].pos)
  assert.deepEqual(transformAt(a, 5).pos, a[1].pos)
  assert.equal(upsert(a, { ...a[0], t: 0.001 }).length, 2)
  const actor = Actor.parse({ id: 'a', shape: 'person', name: 'person', color: '#123456', pos: [0, 0, 0] })
  assert.deepEqual(actor.scale, [1, 1, 1])
})
test('all aspect ratios export even pixels', () => {
  for (const res of [360, 720, 1080, 2160])
    for (const r of ['2.39:1', '9:16', '16:9', '1:1', '4:5']) assert(frameSize(r, res).every((n) => !(n % 2)))
})

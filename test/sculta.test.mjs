import test from 'node:test'
import assert from 'node:assert/strict'
import { newProject, setPieces } from '../shared/model.js'
import { evaluateActions } from '../shared/planner.js'
import { reviewWindow } from '../shared/review.js'
import kit from '../src/setpieces.json' with { type: 'json' }
test('all ten Sculta meshes have a floor pivot, valid triangles and closed edges', () => {
  assert.deepEqual(Object.keys(kit), Object.keys(setPieces))
  for (const [name, { pts, indices }] of Object.entries(kit)) {
    assert.equal(Math.min(...pts.filter((_, i) => i % 3 === 1)), 0, name)
    assert.ok(pts.every(Number.isFinite))
    assert.equal(indices.length % 3, 0)
    const edges = new Map()
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices.slice(i, i + 3)
      assert.equal(new Set(a).size, 3)
      for (let j = 0; j < 3; j++) {
        const x = a[j],
          y = a[(j + 1) % 3]
        assert.ok(Number.isInteger(x) && x >= 0 && x < pts.length / 3)
        const key = [Math.min(x, y), Math.max(x, y)].join('/')
        edges.set(key, (edges.get(key) || 0) + (x < y ? 1 : -1))
      }
    }
    assert.ok(
      [...edges.values()].every((v) => v === 0),
      name,
    )
  }
})
test('a row has unique editable parts and cannot change the saved shot or input', async () => {
  const doc = newProject()
  const action = { op: 'row', actor: { shape: 'arcade', pos: [-6.6, 0, -4] }, count: 3, step: [6.6, 0, 0] }
  const run = (op) => evaluateActions({ doc, library: [] }, [op, { op: 'saveShot', name: 'Loggia' }])
  const result = (await run(action)).doc
  assert.equal(doc.scene.actors.length, 1)
  const parts = result.scene.actors.slice(1)
  assert.deepEqual(
    parts.map((v) => v.pos[0]),
    [-6.6, 0, 6.6],
  )
  assert.equal(new Set(parts.map((v) => v.id)).size, 3)
  parts[0].pos[0] = 9
  assert.equal(result.shots[0].actors[1].pos[0], -6.6)
  for (const patch of [
    { count: 33 },
    { count: 1.5 },
    { step: [0, 0, 0] },
    { step: [1, 2] },
    { actor: { shape: 'unknown' } },
  ])
    await assert.rejects(run({ ...action, ...patch }))
})
test('audio review stays within source trim and maps speed to timeline seconds', () => {
  const a = { id: 'A', duration: 90, audio: true }
  const clip = { asset: 'A', id: 'clip', in: 7, at: 10, length: 15, speed: 2 }
  assert.equal(reviewWindow(a, clip, 0).start, 7)
  assert.equal(reviewWindow(a, clip, 40).start, 25)
  assert.equal(reviewWindow(a, clip, 18).timelineStart, 15)
  assert.equal(reviewWindow(a, { ...clip, length: 1.2 }, 15).length.toFixed(1), '2.4')
  assert.equal(reviewWindow(a, null, 55).start, 0)
  assert.equal(reviewWindow({ ...a, audio: false }, clip, 18), null)
})
test('the follow camera matches a walking actor at every key including held endpoints', async () => {
  const doc = newProject(),
    actor = doc.scene.actors[0]
  actor.keys = [1, 3].map((t) => ({ t, pos: [t, 0, -t], rotation: [0, 0, 0] }))
  const run = (op) => evaluateActions({ doc, library: [] }, [{ op: 'follow', id: actor.id, ...op }])
  const camera = (await run({})).doc.scene.keys
  assert.deepEqual(
    camera.map((k) => k.t),
    [0, 1, 3, 5],
  )
  assert.deepEqual(camera[2].target, [3, 1.1, -3])
  assert.deepEqual(camera[2].pos, [5, 1.55, 1])
  await assert.rejects(run({ id: 'missing' }))
  await assert.rejects(run({ offset: [0, 1.1, 0] }))
})

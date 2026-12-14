import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { actor, newProject } from '../shared/model.js'
import { frameGuide, quarterScene, isQuarter, validateLocation } from '../shared/location.js'

const root = (process.env.FRAMEPATH_STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-location-')))
after(() => fs.rmSync(root, { recursive: true, force: true }))
const { locationPrompt, imageBytes } = await import('../server/location-image.mjs')
const { installLocations } = await import('../server/locations.mjs')
const { state, commit, guard } = await import('../server/storage.mjs')
const { transcode } = await import('../server/media.mjs')

test('guide removes cast, screens, hidden actors and textures without touching film keys', () => {
  const scene = newProject('demo', true).scene
  scene.actors.push(
    actor('screen'),
    actor('person'),
    { ...actor('box'), visible: false },
    { ...actor('plane'), texture: 'private' },
  )
  const original = structuredClone(scene)
  for (const corner of ['auto', 'front left', 'front right', 'back left', 'back right']) {
    const guide = quarterScene(scene, 2, corner)
    assert.deepEqual(
      guide.actors.map((a) => a.shape),
      ['arch', 'arch', 'arch'],
    )
    assert.equal(guide.keys.length, 1)
    for (const pan of [-18, 0, 18]) assert.ok(isQuarter(frameGuide(guide.keys[0], 15, pan)))
  }
  assert.deepEqual(scene, original)
  assert.throws(() => quarterScene(newProject().scene, 0), /Place a wall/)
})
test('empty-set validation rejects straight-on, animated and non-environment plans', () => {
  const scene = quarterScene(newProject('Test', true).scene, 0)
  scene.actors.push(actor('chair'))
  validateLocation(scene)
  assert.throws(() => validateLocation({ ...scene, keys: newProject().scene.keys }), /three-quarter/)
  assert.throws(
    () => validateLocation({ ...scene, actors: [...scene.actors, actor('person')] }),
    /stationary/,
  )
  scene.actors[0].keys.push({ t: 0 })
  assert.throws(() => validateLocation(scene), /stationary/)
})
test('location prompt is diagonal, empty and honors composition only when guided', () => {
  assert.match(locationPrompt('room', '4:5'), /three-quarter/)
  assert.match(locationPrompt('room', '4:5'), /4:5/)
  assert.match(locationPrompt('room', '4:5'), /No people/)
  assert.doesNotMatch(locationPrompt('room', '4:5'), /attached image/)
  assert.match(locationPrompt('room', '4:5', true), /Preserve its viewpoint/)
  assert.throws(() => imageBytes({ savedPath: import.meta.filename }), /Unexpected/)
  assert.throws(() => imageBytes({ result: 'invalid' }), /Unexpected/)
})
test('location routes enforce ownership, reject stale state and clean up guides', async (t) => {
  const file = path.join(root, 'source.png')
  await transcode(['-filter_complex', 'color=red:s=64x64:d=1', '-frames:v', '1', file])
  const data = fs.readFileSync(file)
  const image = imageBytes({ result: data.toString('base64') })
  const app = express()
  app.use(express.json())
  let sent,
    request,
    draws = 0
  installLocations(
    app,
    (res, a, stamp) => {
      guard(stamp)
      const doc = structuredClone(state().doc)
      if (!doc.media.includes(a.id)) doc.media.push(a.id)
      res.json({ ...commit(doc, 'image'), added: a.id })
    },
    {
      draw: async (prompt, guide) => {
        draws++
        sent = guide
        if (guide) assert.deepEqual(fs.readFileSync(guide), data)
        return image
      },
      build: async (draft) => {
        request = draft
        return { name: 'preview' }
      },
    },
  )
  app.use((err, req, res, next) => res.status(err.status || 400).json({ error: err.message }))
  const server = app.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await new Promise((resolve) => server.once('listening', resolve))
  const api = (route, body) =>
    fetch(
      'http://127.0.0.1:' + server.address().port + '/api/location/' + route,
      body instanceof FormData
        ? { method: 'POST', body }
        : { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } },
    )
  const { id, rev, doc } = state()
  assert.equal((await api('image', { id, rev, source: 'stage' })).status, 400)
  assert.equal((await api('image', { id, rev, source: 'brief', prompt: '  ' })).status, 400)
  assert.equal((await api('build', { id, rev, media: 'missing' })).status, 400)
  assert.equal(draws, 0)
  const snap = await (await api('image', { id, rev, source: 'brief', prompt: 'Room' })).json()
  assert.ok(snap.added)
  assert.deepEqual(snap.doc.scene, doc.scene)
  assert.equal((await api('build', { id, rev, media: snap.added })).status, 409)
  const r = await api('build', { id, rev: snap.rev, media: snap.added })
  assert.equal(r.status, 200)
  assert.deepEqual(request.refs, [snap.added])
  assert.equal(request.location, true)
  assert.equal(state().rev, snap.rev)
  const form = new FormData()
  form.set('id', id)
  form.set('rev', String(snap.rev))
  form.set('source', 'stage')
  form.set('guide', new Blob([data]), 'guide.png')
  assert.equal((await api('image', form)).status, 200)
  assert.ok(sent && !fs.existsSync(sent))
  assert.deepEqual(state().doc.scene, doc.scene)
})

test('Director can open the workflow without editing, generating or chaining actions', async () => {
  const { evaluateActions } = await import('../shared/planner.js')
  const ctx = { doc: newProject('Unchanged') }
  const op = { op: 'location', mode: 'stage', prompt: 'After rain' }
  const result = await evaluateActions(ctx, [op], undefined, true)
  assert.equal(result.doc, null)
  assert.equal(result.ui.location.mode, 'stage')
  await assert.rejects(evaluateActions(ctx, [op, { op: 'export' }], undefined, true))
  await assert.rejects(evaluateActions(ctx, [op]))
  await assert.rejects(evaluateActions(ctx, [{ ...op, mode: 'photo', media: 'other' }], undefined, true))
})

test('a steep low shot makes an above-ground location guide without the grid', () => {
  const scene = newProject().scene
  scene.actors.push(actor('chair'))
  scene.keys[0].pos = [0, -20, 12]
  const guide = quarterScene(scene, 0)
  assert.equal(guide.set, 'blank')
  assert.ok(guide.keys[0].pos[1] > 0.5)
  assert.ok(isQuarter(guide.keys[0]))
  assert.equal(scene.set, 'studio')
})

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import express from 'express'
import { createCanvas } from '@napi-rs/canvas'
import { createLogin } from '../server/connect.mjs'
const sandbox = (process.env.FRAMEPATH_STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), 'framepath-suite-')))
process.env.KIE_API_KEY = 'test-only-key'
const { state, commit, temp, asset, mediaPath } = await import('../server/storage.mjs')
const { installProviders } = await import('../server/provider.mjs')
const { transcode, ingest } = await import('../server/media.mjs')
const app = express()
app.use(express.json())
const events = []
installProviders(app, (e) => events.push(e))
app.use((err, req, res, next) => res.status(400).json({ error: err.message }))
const server = app.listen(0, '127.0.0.1')
const nativeFetch = globalThis.fetch
after(() => {
  server.close()
  globalThis.fetch = nativeFetch
  fs.rmSync(sandbox, { recursive: true, force: true })
})
const send = async (route, body = {}, status = 200) => {
  const r = await nativeFetch('http://127.0.0.1:' + server.address().port + '/api/' + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await r.json()
  assert.equal(r.status, status, JSON.stringify(data))
  return data
}
test('direct sign-in uses PKCE, unique state and a single-use loopback callback', async () => {
  const issuer = 'https://higgsfield.ai/_clerk',
    meta = {
      issuer,
      registration_endpoint: issuer + '/oauth/register',
      authorization_endpoint: issuer + '/oauth/authorize',
      token_endpoint: issuer + '/oauth/token',
      response_types_supported: ['code'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
    }
  globalThis.fetch = async (u, options) => {
    const url = String(u.url || u)
    if (url.includes('oauth-protected-resource'))
      return Response.json({ resource: 'https://mcp.higgsfield.ai/mcp', authorization_servers: [issuer] })
    if (url.includes('oauth-authorization-server')) return Response.json(meta)
    if (url.endsWith('/register'))
      return Response.json({ ...JSON.parse(options.body), client_id: 'local-test' })
    if (url.endsWith('/token')) {
      const form = new URLSearchParams(options.body)
      assert.equal(form.get('code'), 'test-code')
      assert(form.get('code_verifier')?.length >= 43)
      return Response.json({ token_type: 'Bearer', access_token: 'mock-only' })
    }
    throw Error('Unplanned network request ' + url)
  }
  const login = createLogin(4317)
  const uri = new URL(await login.start())
  assert.equal(uri.searchParams.get('redirect_uri'), 'http://127.0.0.1:4317/oauth/higgsfield')
  assert.equal(uri.searchParams.get('code_challenge_method'), 'S256')
  const query = { code: 'test-code', state: uri.searchParams.get('state') }
  await assert.rejects(login.finish({ ...query, state: 'wrong' }))
  await login.finish(query)
  assert.equal(login.provider.tokens().access_token, 'mock-only')
  await assert.rejects(login.finish(query))
})
test('Kie quote stays local, explicit confirmation once, poll ingests real video and image', async () => {
  const video = path.join(temp, 'take.mp4')
  await transcode([
    '-filter_complex',
    'color=c=blue:size=1280x720:duration=2:rate=24',
    '-c:v',
    'libx264',
    video,
  ])
  const a = await ingest(video, 'test.mp4')
  const doc = structuredClone(state().doc)
  doc.media.push(a.id)
  commit(doc, 'Fixture')
  const draft = {
    provider: 'Kie.ai',
    kind: 'video',
    model: 'auto',
    refs: [a.id],
    duration: 5,
    ratio: '16:9',
    prompt: 'Follow the camera',
    sound: true,
    payment: 'credits',
  }
  const prepare = () => send('prepare', { ...draft, id: state().id, rev: state().rev })
  const png = createCanvas(160, 90).toBuffer('image/png')
  let uploads = 0,
    started = 0
  globalThis.fetch = async (u, o) => {
    if (u === 'https://media.example.test/image')
      return new Response(png, { headers: { 'content-type': 'image/png' } })
    if (u === 'https://media.example.test/video') return new Response(fs.readFileSync(video))
    assert.equal(o.headers.Authorization, 'Bearer test-only-key')
    const ok = (data) => Response.json({ code: 200, data })
    if (u === 'https://kieai.redpandaai.co/api/file-stream-upload') {
      uploads++
      assert(o.body.get('file').size)
      return ok({ downloadUrl: 'https://example.test/ref.mp4' })
    }
    if (u === 'https://api.kie.ai/api/v1/jobs/createTask') {
      const { model, input } = JSON.parse(o.body)
      assert.equal(model, draft.kind === 'video' ? 'bytedance/seedance-2-5' : 'nano-banana-2')
      if (draft.kind === 'video')
        assert.deepEqual(input.reference_video_urls, ['https://example.test/ref.mp4'])
      started++
      return ok({ taskId: 'job' + started })
    }
    if (u.startsWith('https://api.kie.ai/api/v1/jobs/recordInfo?taskId='))
      return ok({
        state: 'success',
        resultJson: JSON.stringify({ resultUrls: ['https://media.example.test/' + draft.kind] }),
      })
    throw Error('Unexpected call')
  }
  const stale = await prepare()
  commit(doc, 'New revision')
  await send('submit', { key: stale.key, confirm: true }, 400)
  for (const kind of ['video', 'image']) {
    draft.kind = kind
    if (kind === 'image') draft.refs = []
    const before = started
    const { key } = await prepare()
    await send('submit', { key, confirm: false }, 400)
    assert.equal(started, before)
    const j = await send('submit', { key, confirm: true })
    await send('submit', { key, confirm: true }, 400)
    assert.equal(started, before + 1)
    const result = await send('poll/' + j.id)
    assert.equal(result.status, 'complete')
    assert.equal(asset(result.asset).kind, kind)
    assert(fs.existsSync(mediaPath(asset(result.asset))))
    assert(state().doc.media.includes(result.asset))
  }
  assert.equal(uploads, 1)
  assert.equal(events.length, 2)
  assert(!fs.readFileSync(path.join(sandbox, 'Generations.json'), 'utf8').includes('test-only-key'))
})

test('Director concept preserves the locked camera and rejects invalid takes or unrelated textures', async () => {
  const { sceneFromPlan } = await import('../server/concepts.mjs')
  const doc = state().doc
  const body = {
    actors: [{ shape: 'car', pos: [0, 0, 0] }],
    keys: [{ t: 0, pos: [7, 1, 4], target: [0, 0, 0], fov: 55 }],
  }
  const opts = { prompt: 'Concept', refs: [], duration: 8, lock: true }
  const scene = sceneFromPlan([body], doc, opts)
  assert.deepEqual(scene.keys, doc.scene.keys)
  assert.equal(scene.duration, doc.scene.duration)
  assert.deepEqual(
    scene.actors.map((x) => x.shape),
    ['car'],
  )
  assert.equal(sceneFromPlan([body], doc, { ...opts, lock: false }).duration, 8)
  assert.throws(() =>
    sceneFromPlan([{ ...body, actors: [{ ...body.actors[0], texture: 'unknown' }] }], doc, opts),
  )
  assert.throws(() =>
    sceneFromPlan([{ ...body, keys: [body.keys[0], body.keys[0]] }], doc, { ...opts, lock: false }),
  )
  assert.throws(() => sceneFromPlan([{ op: 'delete', id: 'clip' }], doc, opts))
  assert.throws(() => sceneFromPlan([body, body], doc, opts))
})

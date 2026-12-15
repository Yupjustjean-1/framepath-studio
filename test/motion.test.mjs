import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { paint } from '../shared/motion.js'
import { videoOptions, shotPrompt } from '../shared/happy.js'
test('HappyWan maps ordered references and defaults to 480p', () => {
  const d = {
    kind: 'video',
    duration: 12,
    sound: true,
    ratio: '16:9',
    model: 'Happy Wan',
    prompt: 'Overhead ocean',
  }
  const source = ['video', 'image', 'audio'].map((role, i) => ({ role, value: String(i) }))
  const q = videoOptions(d, source)
  assert.equal(q.model, 'happy_wan')
  assert.equal(q.resolution, '480p')
  assert.equal(q.generate_audio, true)
  assert.deepEqual(
    q.medias.map((m) => m.role),
    ['video_references', 'image_references', 'audio_references'],
  )
  assert.deepEqual(videoOptions({ ...d, model: 'auto' }, source).medias, source)
  assert.equal(videoOptions({ ...d, model: 'auto' }, source).resolution, undefined)
  assert.equal(videoOptions({ ...d, model: 'happy-wan', resolution: '1080p' }, []).resolution, '1080p')
  const p = shotPrompt('Close shot', 12, ['image', 'video', 'image'])
  assert.match(p, /image 2/)
  assert.match(p, /video 1/)
  assert.match(p, /7.2–12s/)
})
test('Motion cards render deterministically on the same frame after a seek', () => {
  for (const style of ['Undertow', 'Reveal', 'Punch', 'Showreel', 'Pulse', 'Write-on', 'Launch']) {
    const canvas = createCanvas(360, 640)
    const frame = (i) => {
      paint(canvas.getContext('2d'), i, 24, 3, 'The Tide Above', style, '#d0fc78')
      return canvas.toBuffer('image/png')
    }
    const first = frame(0),
      middle = frame(26)
    assert.notDeepEqual(first, middle)
    assert.deepEqual(first, frame(0))
  }
})
test('Blocking plans preserve a camera cut and tilt without adding new shots', () => {
  const key = (t, x, y) => ({ t, pos: [x, 1, 0], target: [0, y, 1], fov: 35 })
  const plan = shotPrompt('A silver droplet', 12, ['video'], {
    duration: 12,
    keys: [key(0, 3, 2), key(4, 3, 2), key(4.01, 0, 2), key(12, 0, 4)],
  })
  assert.match(plan, /4.01–12s/)
  assert.match(plan, /tilt up/)
  assert.doesNotMatch(plan, /Three shots/)
})

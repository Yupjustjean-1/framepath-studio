import test from 'node:test'
import assert from 'node:assert/strict'
import { playbackRuns, playbackTime, shouldSeek } from '../shared/playback.js'
const a = { id: 'first', track: 'V1', at: 0, length: 3.2917, in: 60.0833, speed: 1, asset: 'take' }
const b = { ...a, id: 'second', at: 3.2917, in: 63.375 }
const video = { readyState: 4, currentTime: 60.5833, seeking: false, ended: false }
test('split pieces keep one player while source jumps, overlaps and different layers stay separate', () => {
  const audio = { ...a, id: 'music', track: 'A1' }
  const keys = playbackRuns([b, audio, a])
  assert.equal(keys.get('second'), 'first')
  assert.equal(keys.get('music'), 'music')
  for (const patch of [{ in: 20 }, { asset: 'another' }, { at: 2 }, { at: 4 }]) {
    assert.equal(playbackRuns([a, { ...b, ...patch }]).get('second'), 'second')
  }
  assert.equal(
    playbackRuns([
      { ...a, speed: 2 },
      { ...b, in: 66.6667, speed: 0.5 },
    ]).get('second'),
    'first',
  )
})
test('the primary media clock honors speed, buffers without skipping, and hands off at cuts', () => {
  const active = { clip: { ...a, speed: 2 }, video }
  assert.ok(Math.abs(playbackTime(active, 0, 0.8) - 0.25) < 0.00001)
  for (const patch of [{ seeking: true }, { readyState: 1 }, { currentTime: 59 }])
    assert.equal(playbackTime({ ...active, video: { ...video, ...patch } }, 0.2, 0.5), 0.2)
  assert.equal(playbackTime({ ...active, video: { ...video, ended: true } }, 2, 0.01), b.at)
  assert.equal(playbackTime({ ...active, video: { ...video, currentTime: 100 } }, 2, 0.01), b.at)
  assert.equal(playbackTime(null, 0.25, 0.5), 0.75)
})
test('only seek to position paused media or correct a drifted secondary track after startup', () => {
  assert.equal(shouldSeek(video, 62, 1, true, true, 0, 999), false)
  assert.equal(shouldSeek(video, 62, 1, true, false, 0, 200), false)
  assert.equal(shouldSeek({ ...video, seeking: true }, 62, 1, true, false, 0, 999), false)
  assert.equal(shouldSeek(video, 62, 1, true, false, 0, 999), true)
  assert.equal(shouldSeek(video, 62, 1, false, true, 0, 1), true)
})

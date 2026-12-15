import test, { after } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import { cards, themes, cardSize, soundSamples } from '../shared/cards.js'
import { evaluateActions } from '../shared/planner.js'
import { newProject } from '../shared/model.js'

const scratch = (process.env.FRAMEPATH_STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), 'framepath-cards-')))
after(() => fs.rmSync(scratch, { recursive: true, force: true }))
const { cardDocument } = await import('../server/cards.mjs')

test('all catalog entries load local GSAP and have a fixed timeline', () => {
  assert.equal(cards.length, 27)
  for (const c of cards) {
    const { html, size } = cardDocument({ template: c.id, theme: themes[0] })
    assert.ok(html.includes('Content-Security-Policy'))
    assert.doesNotMatch(html, /<script src=/)
    assert.ok(html.includes('window.__timelines.main'))
    assert.ok(html.includes('data-duration="' + size.seconds + '"'))
  }
  const portrait = cardSize(
    cards.find((c) => c.id === 'chapter-title'),
    '9:16',
  )
  assert.deepEqual([portrait.width, portrait.height, portrait.seconds], [1080, 1920, 5])
})
test('template IDs are allowlisted, user text stays text, mismatched charts cannot render', () => {
  const theme = themes[0]
  assert.throws(() => cardDocument({ template: '../file', theme }))
  assert.throws(() => cardDocument({ template: 'bar-chart-grow', theme, fields: { values: '1,2,3' } }))
  const attack = '</script><script>alert(1)</script>'
  const { html } = cardDocument({ template: 'chapter-title', theme, fields: { title: attack } })
  assert.ok(!html.includes(attack))
  assert.ok(html.includes('\\u003c/script>'))
})
test('timed cues are deterministic, bounded and pan from left to right', () => {
  const cues = [
    { at: 0.1, width: 300, x: 0 },
    { at: 0.6, width: 900, x: 1920 },
  ]
  const samples = soundSamples(cues, 1)
  assert.equal(samples.length, 96000)
  assert.deepEqual(soundSamples(cues, 1), samples)
  assert.ok(samples[10000] !== 0 && samples[10001] === 0)
  assert.ok(samples[58000] === 0 && samples[58001] !== 0)
  assert.ok(samples.every((n) => Math.abs(n) < 6500))
})
test('Director can draft a card for review without changing the edit', async () => {
  const ctx = { doc: newProject('Motion') }
  const op = { op: 'motion', template: 'number-counter', fields: { title: 'Visitors', targetValue: 312 } }
  const r = await evaluateActions(ctx, [op], undefined, true)
  assert.equal(r.doc, null)
  assert.deepEqual(r.ui.motion.fields, op.fields)
  await assert.rejects(evaluateActions(ctx, [op, { op: 'export' }], undefined, true))
  await assert.rejects(evaluateActions(ctx, [{ ...op, fields: { targetValue: 'oops' } }], undefined, true))
})

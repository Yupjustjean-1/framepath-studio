import { test } from 'node:test'
import assert from 'node:assert/strict'
import { script, preview } from '../scripts/plan.mjs'
import { newProject } from '../shared/model.js'
test('sandbox plans TypeScript edits against copies without host functions', async () => {
  const s = { doc: newProject('First'), assets: [] }
  const a = await script(
    'const t:number=1; project.name="Other";return [{op:"note",t,text:[typeof require,typeof fetch,typeof process].join(",")}]',
    s.doc,
    s.assets,
  )
  const result = await preview(s, a)
  assert.equal(result.name, 'First')
  assert.equal(result.notes[0].text, 'undefined,undefined,undefined')
  assert.equal(s.doc.notes.length, 0)
  await assert.rejects(preview(s, [...a, { op: 'delete', id: 'missing' }]))
  await assert.rejects(preview(s, [{ op: 'generate' }]))
  await assert.rejects(preview(s, [{ op: 'add', clip: { asset: 'missing' } }]))
})
test('sandbox interrupts infinite loops and recovers', async () => {
  await assert.rejects(script('while(true){}', {}, []), /timed out/)
  assert.deepEqual(await script('return []', {}, []), [])
})

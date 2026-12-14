import { getQuickJS } from 'quickjs-emscripten'
import { stripTypeScriptTypes } from 'node:module'
import { evaluateActions, guide } from '../shared/planner.js'
const excluded = new Set(['render', 'export', 'generate', 'seek', 'view', 'captions', 'silence'])
export const manual = guide
  .replace(/Call read_project.*?via edit_project\./, 'Use state then execute.')
  .replace(/\{op:"(silence|captions|generate|seek|view|export)"[^}]*\}[^.]*\./g, '')
  .replace(/Use preview_frames.*$/, 'Use the editor to check framing and render.')
  .replaceAll('. {op:', '.\n{op:')
export async function script(source, doc, assets) {
  if (source.length > 64000) throw Error('Program too large')
  const js = stripTypeScriptTypes('function plan(project,assets){\n' + source + '\n}')
  const Q = await getQuickJS()
  const rt = Q.newRuntime()
  rt.setMemoryLimit(32 * 1024 * 1024)
  rt.setMaxStackSize(512 * 1024)
  const until = Date.now() + 400
  rt.setInterruptHandler(() => Date.now() > until)
  const vm = rt.newContext()
  try {
    const literal = (x) => 'JSON.parse(' + JSON.stringify(JSON.stringify(x)) + ')'
    const result = vm.evalCode(
      '"use strict";\n' + js + '\nJSON.stringify(plan(' + literal(doc) + ',' + literal(assets) + '))',
    )
    if (result.error) {
      result.error.dispose()
      throw Error('Program failed or timed out. Return a synchronous action array.')
    }
    const val = result.value
    try {
      if (vm.typeof(val) !== 'string') throw Error('Return an action array')
      const raw = vm.getString(val)
      if (raw.length > 500000) throw Error('Plan too large')
      return JSON.parse(raw)
    } finally {
      val.dispose()
    }
  } finally {
    vm.dispose()
    rt.dispose()
  }
}
export async function preview(s, actions) {
  if (!Array.isArray(actions) || !actions.length || actions.length > 600)
    throw Error('Return 1 to 600 actions')
  for (const a of actions) if (!a?.op || excluded.has(a.op)) throw Error('Unsupported local edit ' + a?.op)
  const asset = (id) => {
    const a = s.assets.find((x) => x.id === id)
    if (!a) throw Error('Unknown project media ' + id)
    return a
  }
  const { doc } = await evaluateActions({ doc: s.doc, asset, library: s.assets }, actions)
  if (!doc) throw Error('No edits')
  return doc
}

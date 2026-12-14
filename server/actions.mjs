import { state, asset, library } from './storage.mjs'
import { detectSilence } from './media.mjs'
import { transcribe } from './voice.mjs'
import { evaluateActions } from '../shared/planner.js'
export { guide } from '../shared/planner.js'
export function applyActions(actions, signal, direct = false) {
  return evaluateActions(
    { doc: state().doc, asset, library, detectSilence, transcribe },
    actions,
    signal,
    direct,
  )
}

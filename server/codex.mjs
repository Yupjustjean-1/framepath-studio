import fs from 'node:fs'
import readline from 'node:readline'
import { spawn } from 'node:child_process'
import { temp } from './storage.mjs'
const installed = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex'
const exe = process.env.CODEX_BIN || (fs.existsSync(installed) ? installed : 'codex')
export function bridge(integrations = false) {
  const child = spawn(
    exe,
    [
      'app-server',
      '--stdio',
      '--disable',
      'shell_tool',
      '--disable',
      'multi_agent',
      '-c',
      'web_search="disabled"',
      ...(integrations ? [] : ['--disable', 'apps', '--disable', 'plugins']),
    ],
    { cwd: temp, stdio: ['pipe', 'pipe', 'pipe'] },
  )
  let counter = 0,
    last = '',
    closed = false
  const waiting = new Map(),
    listeners = new Set()
  child.stderr.on('data', (b) => (last = (last + String(b)).slice(-400)))
  const send = (msg) => {
    if (!closed && child.stdin.writable) child.stdin.write(JSON.stringify(msg) + '\n')
  }
  function fail(err) {
    closed = true
    for (const item of waiting.values()) item.reject(err)
    waiting.clear()
    for (const notify of listeners) notify({ method: 'closed', params: { error: err.message } })
  }
  child.on('error', fail)
  child.stdin.on('error', fail)
  child.on('exit', () => fail(Error('Codex connection closed. Check the desktop app.')))
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    let m
    try {
      m = JSON.parse(line)
    } catch {
      return
    }
    if (m.method && m.id != null) {
      send({ id: m.id, error: { code: -32601, message: 'Interactive tools disabled in Framepath' } })
      return
    }
    if (m.method) {
      for (const notify of listeners) notify(m)
      return
    }
    const item = waiting.get(m.id)
    if (!item) return
    waiting.delete(m.id)
    if (m.error) item.reject(Error(m.error.message))
    else item.resolve(m.result)
  })
  function call(method, params = {}, ms = 30000) {
    if (closed) return Promise.reject(Error('Codex unavailable'))
    const id = ++counter
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiting.delete(id)
        reject(Error(method + ' timed out'))
      }, ms)
      waiting.set(id, {
        resolve: (v) => {
          clearTimeout(timer)
          resolve(v)
        },
        reject: (e) => {
          clearTimeout(timer)
          reject(e)
        },
      })
      send({ id, method, params })
    })
  }
  const ready = call('initialize', {
    clientInfo: { name: 'framepath_studio', title: 'Framepath Studio', version: '0.1.0' },
    capabilities: { experimentalApi: true },
  }).then(() => send({ method: 'initialized', params: {} }))
  return {
    call,
    ready,
    listeners,
    close: () => {
      child.stdin.end()
      child.kill()
    },
  }
}
export const recommended = 'gpt-6.3-astra'
async function directorModel(c) {
  const { data } = await c.call('model/list', { limit: 100 }, 10000)
  const match = data.find((m) => m.id === recommended || m.model === recommended)
  return { model: match?.model || match?.id, audio: !!match?.inputModalities?.includes('audio') }
}
export async function account() {
  const c = bridge()
  try {
    await c.ready
    const a = (await c.call('account/read', { refreshToken: false })).account
    const caps = a?.type === 'chatgpt' ? await directorModel(c).catch(() => ({})) : {}
    return {
      ...caps,
      label: a?.type === 'chatgpt' ? 'ChatGPT · Codex' : a ? 'Codex API' : 'Connect ChatGPT',
      connected: !!a,
      plan: a?.planType,
    }
  } finally {
    c.close()
  }
}
let login
export async function loginURL() {
  login?.close()
  const c = (login = bridge())
  try {
    await c.ready
    const info = await c.call('account/login/start', { type: 'chatgpt' })
    const timer = setTimeout(() => c.close(), 300000)
    timer.unref()
    c.listeners.add((m) => {
      if (m.method === 'account/login/completed') {
        clearTimeout(timer)
        c.close()
      }
    })
    if (!info.authUrl?.startsWith('https://')) throw Error('No secure sign-in link')
    return { url: info.authUrl }
  } catch (e) {
    c.close()
    throw e
  }
}
export async function ask(instructions, text, images, signal, audioFile) {
  const c = bridge(),
    abort = () => c.close()
  signal?.addEventListener('abort', abort, { once: true })
  try {
    await c.ready
    const a = (await c.call('account/read', { refreshToken: false })).account
    if (a?.type !== 'chatgpt') throw Error('Connect your ChatGPT plan in Studio settings.')
    const caps = await directorModel(c).catch(() => ({}))
    if (audioFile && !caps.audio)
      throw Error(
        'This Codex session does not offer Astra audio. Deselect audio or check the connected ChatGPT account.',
      )
    const { thread, model } = await c.call('thread/start', {
      ...(caps.model ? { model: caps.model } : {}),
      ephemeral: true,
      cwd: temp,
      approvalPolicy: 'never',
      sandbox: 'read-only',
      baseInstructions: instructions,
      config: { web_search: 'disabled', 'features.shell_tool': false, 'features.apps': false },
    })
    if (audioFile && model !== recommended) throw Error('Astra was not selected. No audio was sent.')
    const input = [{ type: 'text', text }, ...images.map((path) => ({ type: 'localImage', path }))]
    if (audioFile) input.push({ type: 'localAudio', path: audioFile })
    return await new Promise((resolve, reject) => {
      let message = ''
      const timer = setTimeout(() => reject(Error('Director timed out. Try a shorter edit.')), 240000)
      timer.unref()
      c.listeners.add((m) => {
        if (m.method === 'closed') {
          clearTimeout(timer)
          reject(Error('Director disconnected'))
          return
        }
        if (m.params?.threadId !== thread.id) return
        if (m.method === 'item/completed' && m.params.item.type === 'agentMessage')
          message = m.params.item.text
        if (m.method === 'turn/completed') {
          clearTimeout(timer)
          if (m.params.turn.status !== 'completed' || !message)
            reject(Error(m.params.turn.error?.message || 'Director did not return an edit.'))
          else
            try {
              const r = JSON.parse(message)
              resolve({ message: r.message, actions: JSON.parse(r.actions), model })
            } catch {
              reject(Error('The plan could not be read. No changes made.'))
            }
        }
      })
      c.call('turn/start', {
        threadId: thread.id,
        input,
        effort: 'low',
        outputSchema: {
          type: 'object',
          properties: {
            message: { type: 'string' },
            actions: {
              type: 'string',
              description: 'JSON-encoded array of Framepath commands; use [] for advice only.',
            },
          },
          required: ['message', 'actions'],
          additionalProperties: false,
        },
      }).catch(reject)
    })
  } finally {
    signal?.removeEventListener('abort', abort)
    c.close()
  }
}

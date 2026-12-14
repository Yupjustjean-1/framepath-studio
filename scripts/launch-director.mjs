import { execFileSync, spawn } from 'node:child_process'
import { createInterface } from 'node:readline/promises'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
async function run() {
  const data = execFileSync('/usr/bin/pbpaste', { encoding: 'utf8', maxBuffer: 64000 })
  const [header, stamp, ...task] = data.split('\n')
  const gemini = header === 'Framepath • Gemini'
  if ((!gemini && header !== 'Framepath • Claude Code') || !task.length)
    throw Error('Choose Claude Code or Gemini in Director and copy a brief first.')
  const check = async () => {
    const { id, rev } = await (await fetch('http://127.0.0.1:4317/api/state', { redirect: 'error' })).json()
    if (stamp !== id + '@' + rev) throw Error('The project has changed. Copy a fresh brief in Framepath.')
  }
  await check()
  const prompt = task.join('\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, '')
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const consent = await rl.question(
    header + '\n\n' + prompt + '\n\nOpen this brief in your signed-in assistant? [y/N] ',
  )
  rl.close()
  if (!/^y(es)?$/i.test(consent.trim())) return
  await check()
  const candidate =
    homedir() +
    (gemini
      ? '/.local/bin/agy'
      : '/Library/Application Support/Claude/claude-code-fixed/a/claude.app/Contents/MacOS/claude')
  const cmd = existsSync(candidate) ? candidate : gemini ? 'agy' : 'claude'
  const proc = spawn(
    cmd,
    gemini
      ? ['--model', 'gemini-4-neon-low', '--sandbox', '-i', 'Framepath task. ' + prompt]
      : ['--strict-mcp-config', 'Framepath task. ' + prompt],
    { stdio: 'inherit' },
  )
  proc.on('error', () =>
    console.error('Install ' + (gemini ? 'Antigravity CLI' : 'Claude Code') + ' and sign in on this Mac.'),
  )
  proc.on('exit', (code) => (process.exitCode = code ?? 1))
}
run().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})

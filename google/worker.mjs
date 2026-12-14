// Framepath's MacBook Pro worker. Only outbound HTTPS to the paired studio.
// Requires Node 22+, the official gemini-api executable and worker.pem in this folder.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import https from 'node:https'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
const root = path.dirname(fileURLToPath(import.meta.url))
const local = (name) => path.join(root, name)
const cli = local('gemini-api')
function hasCredential() {
  const r = spawnSync(cli, ['whoami', '--output-format', 'json'], { encoding: 'utf8', timeout: 8000 })
  try {
    return ['env', 'keyring', 'config'].includes(JSON.parse(r.stdout).credentials['api-key'].source)
  } catch {
    return false
  }
}
export function command(job, inputs, out) {
  if (
    !['image', 'video'].includes(job.kind) ||
    !['16:9', '9:16'].includes(job.ratio) ||
    !Number.isInteger(job.duration) ||
    job.duration < 4 ||
    job.duration > 15 ||
    typeof job.prompt !== 'string' ||
    job.prompt.length > 5000
  )
    throw Error('Bad job')
  const fmt = { type: 'video', aspect_ratio: job.ratio, duration: job.duration + 's', resolution: '720p' }
  return [
    job.kind,
    '--stdin',
    '--out',
    out,
    '--timeout',
    '8m',
    ...inputs.flatMap((f) => ['-i', f]),
    ...(job.kind === 'image'
      ? [
          '-m',
          'gemini-nano-banana-3',
          '--auto-continue=false',
          '--aspect-ratio',
          job.ratio,
          '--output-mime-type',
          'image/png',
        ]
      : [
          '-m',
          'gemini-omni-1.2-flash',
          '--body',
          JSON.stringify({ response_format: fmt }),
          '--poll-timeout',
          '18m',
        ]),
    ...(job.dry === true ? ['--dry-run'] : []),
  ]
}
function perform(job, ready) {
  if (!job.dry && (!ready || job.confirmed !== true))
    return { error: 'Sign in to the Gemini API CLI on MacBook Pro first.' }
  if (!Array.isArray(job.files) || job.files.length > 6) throw Error('References')
  const dir = fs.mkdtempSync(local('work-'))
  try {
    const inputs = job.files.map((f, i) => {
      if (!['png', 'jpg', 'webp', 'mp4'].includes(f.ext)) throw Error('Format')
      const dst = path.join(dir, i + '.' + f.ext)
      fs.writeFileSync(dst, Buffer.from(f.data, 'base64'), { mode: 0o600 })
      return dst
    })
    const ext = job.kind === 'image' ? 'png' : 'mp4'
    const out = path.join(dir, 'media.' + ext)
    const r = spawnSync(cli, command(job, inputs, out), {
      cwd: dir,
      input: job.prompt,
      encoding: 'utf8',
      timeout: 1250000,
      maxBuffer: 36 * 1024 * 1024,
      killSignal: 'SIGKILL',
    })
    if (r.status !== 0)
      return {
        error:
          r.status === 3
            ? 'Gemini API authorization failed.'
            : 'Google CLI did not complete. Check Google AI Studio before retrying.',
      }
    if (job.dry)
      return {
        dry: true,
        ok:
          (r.stdout + r.stderr).includes('Network call skipped') &&
          (r.stdout + r.stderr).includes(
            job.kind === 'image' ? 'gemini-nano-banana-3' : 'gemini-omni-1.2-flash',
          ),
      }
    if (!fs.existsSync(out) || fs.statSync(out).size > 96 * 1024 * 1024)
      return { error: 'Missing or oversized Google result. Check Google before retrying.' }
    return { ext, data: fs.readFileSync(out).toString('base64') }
  } finally {
    fs.rmSync(dir, { force: true, recursive: true })
  }
}
async function main() {
  const { ip, ca } = JSON.parse(fs.readFileSync(local('studio.json'), 'utf8'))
  if (!/^192\.168\.\d+\.\d+$/.test(ip)) throw Error('Expected private studio IP')
  const key = crypto.createPrivateKey(fs.readFileSync(local('worker.pem')))
  const agent = new https.Agent({ keepAlive: true, maxSockets: 1, ca })
  function post(route, msg) {
    const body = Buffer.from(JSON.stringify(msg))
    const nonce = crypto.randomUUID()
    const stamp = Date.now().toString()
    const digest = crypto.createHash('sha256').update(body).digest('hex')
    const sig = crypto
      .sign(null, Buffer.from([route, nonce, stamp, digest].join('/')), key)
      .toString('base64')
    return new Promise((resolve, reject) => {
      const r = https.request(
        {
          method: 'POST',
          hostname: ip,
          port: 4322,
          path: '/' + route,
          agent,
          headers: {
            'content-type': 'application/json',
            'content-length': body.length,
            'x-nonce': nonce,
            'x-time': stamp,
            'x-signature': sig,
          },
        },
        (res) => {
          const buf = []
          let size = 0
          res.on('data', (b) => {
            size += b.length
            if (size > 32 * 1024 * 1024) res.destroy()
            else buf.push(b)
          })
          res.on('error', reject)
          res.on('end', () => {
            try {
              if (res.statusCode !== 200) throw Error('Studio unavailable: ' + res.statusCode)
              resolve(JSON.parse(Buffer.concat(buf).toString()))
            } catch (e) {
              reject(e)
            }
          })
        },
      )
      r.setTimeout(28000, () => r.destroy(Error('Timeout')))
      r.on('error', reject)
      r.end(body)
    })
  }
  let pending = null,
    last = '',
    auth = false,
    checked = 0
  const report = (s) => {
    if (last !== s) console.log(new Date().toISOString(), s)
    last = s
  }
  while (true) {
    try {
      if (pending) {
        await post('return', pending)
        pending = null
      }
      if (Date.now() - checked > 30000) {
        auth = hasCredential()
        checked = Date.now()
      }
      const { job } = await post('next', { auth, version: 1 })
      report('Studio connected')
      if (job) {
        let result
        try {
          result = perform(job, auth)
        } catch {
          result = { error: 'Worker error. Inspect Google before retrying.' }
        }
        pending = { id: job.id, ...result }
      }
    } catch (e) {
      report(e.code || 'Reconnecting')
      await wait(10000)
    }
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()

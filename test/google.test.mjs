import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import express from 'express'
import multer from 'multer'
import { command } from '../google/worker.mjs'

const sample = { kind: 'video', prompt: '--out different.mp4', duration: 5, ratio: '9:16' }
test('Google requests use stdin, allowlisted formats and explicit dry runs', () => {
  const args = command({ ...sample, dry: true }, ['ref.png'], 'video.mp4')
  assert(args.includes('--stdin') && args.includes('--dry-run'))
  assert(!args.includes(sample.prompt))
  assert.equal(JSON.parse(args[args.indexOf('--body') + 1]).response_format.duration, '5s')
  for (const patch of [{ ratio: 'Other' }, { duration: 20 }, { kind: 'upload' }])
    assert.throws(() => command({ ...sample, ...patch }, [], 'out'))
})

// Isolate both endpoints and their keys. A local CLI fixture only echoes the input image.
test(
  'Google relay validates project, consent, reference transfer and import exactly once',
  { timeout: 25000 },
  async (t) => {
    const host = '127.0.0.1'
    const root = fs.mkdtempSync(path.resolve('.local/relay-test-'))
    const dir = path.join(root, 'google')
    const conf = path.join(root, '.local/google')
    fs.mkdirSync(dir)
    fs.mkdirSync(conf, { recursive: true })
    const children = []
    const app = express()
    const server = app.listen(0, host)
    t.after(async () => {
      for (const child of children)
        if (child.exitCode === null && !child.signalCode) {
          const closed = once(child, 'exit')
          child.kill()
          await closed
        }
      server.close()
      fs.rmSync(root, { recursive: true, force: true })
    })
    await once(server, 'listening')
    const port = server.address().port
    const id = 'test-project',
      ref = 'b'.repeat(24)
    const source = Buffer.from('89504e470d0a1a0a0102', 'hex')
    let rev = 1,
      imports = 0
    app.get('/api/state', (_, res) =>
      res.json({
        id,
        rev,
        doc: { media: [ref] },
        assets: [{ id: ref, kind: 'image', name: 'sample.png', size: source.length }],
      }),
    )
    app.get('/media/' + ref, (_, res) => res.send(source))
    app.post('/api/import', multer().single('file'), (req, res) => {
      if (req.body.id !== id || req.body.origin !== 'Google CLI' || !req.file.buffer.equals(source))
        return res.sendStatus(400)
      imports++
      res.json({ added: ref })
    })
    const write = (name, s) => fs.writeFileSync(path.join(root, name), s, { mode: 0o700 })
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519')
    write('google/worker.pem', privateKey.export({ format: 'pem', type: 'pkcs8' }))
    write(
      '.local/google/pair.json',
      JSON.stringify({
        ip: host,
        peer: host,
        pub: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
      }),
    )
    write('.local/storage', root)
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=localhost',
        '-addext',
        'subjectAltName=IP:' + host,
        '-out',
        'host.crt',
        '-keyout',
        'host.pem',
      ],
      { cwd: conf, stdio: 'ignore' },
    )
    write(
      'google/studio.json',
      JSON.stringify({ ip: host, ca: fs.readFileSync(path.join(conf, 'host.crt'), 'utf8') }),
    )
    write(
      'google/gemini-api',
      `#!/bin/sh
if [ "$1" = "whoami" ]; then
  echo '{"credentials":{"api-key":{"source":"keyring"}}}'
  exit 0
fi
[ "$1" = "image" ] && [ "$2" = "--stdin" ] && [ "$3" = "--out" ] && [ "$7" = "-i" ] || exit 1
[ "$(cat)" = "--out different.mp4" ] || exit 1
cp "$8" "$4"`,
    )
    const sourceCode = (name) =>
      fs.readFileSync(new URL('../google/' + name + '.mjs', import.meta.url), 'utf8')
    write(
      'google/relay.mjs',
      sourceCode('relay')
        .replaceAll('4317', String(port))
        .replaceAll('4318', '15418')
        .replaceAll('4322', '15422'),
    )
    write(
      'google/worker.mjs',
      sourceCode('worker')
        .replaceAll('4322', '15422')
        .replace(
          /if \(!\/\^192.*throw Error\('Expected private studio IP'\)/,
          "if(ip!=='127.0.0.1')throw Error('Test only')",
        ),
    )
    const start = (name) =>
      children.push(
        spawn(process.execPath, ['google/' + name + '.mjs'], {
          cwd: root,
          stdio: ['ignore', 'ignore', 'inherit'],
          env: { PATH: '/bin:/usr/bin' },
        }),
      )
    const endpoint = 'http://' + host + ':15418/'
    const request = async (route, body, status = 200) => {
      const r = await fetch(endpoint + route, {
        method: body ? 'POST' : 'GET',
        headers: { 'x-framepath': '1', 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await r.json()
      assert.equal(r.status, status, JSON.stringify(data))
      return data
    }
    const until = async (fn) => {
      for (let i = 0; i < 100; i++) {
        if (await fn()) return
        await wait(70)
      }
      assert.fail('Local relay did not reach requested state')
    }
    start('relay')
    await until(() =>
      request('status').then(
        () => true,
        () => false,
      ),
    )
    assert.equal((await fetch(endpoint + 'status')).status, 403)
    assert.equal(
      (await fetch(endpoint + 'status', { headers: { origin: 'https://example.org', 'x-framepath': '1' } }))
        .status,
      403,
    )
    const draft = { ...sample, id, rev, kind: 'image', refs: [ref] }
    await request('prepare', draft, 400)
    start('worker')
    await until(async () => (await request('status')).auth)
    await request('prepare', { ...draft, refs: ['missing'] }, 400)
    const stale = await request('prepare', draft)
    draft.rev = ++rev
    await request('submit', { key: stale.key, confirm: true }, 400)
    const { key } = await request('prepare', draft)
    await request('submit', { key, confirm: false }, 400)
    assert.equal(imports, 0)
    await request('submit', { key, confirm: true })
    await request('submit', { key, confirm: true }, 400)
    await until(async () => (await request('jobs'))[0]?.status !== 'pending')
    const [result] = await request('jobs')
    assert.equal(result.status, 'complete', result.error)
    assert.equal(result.asset, ref)
    assert.equal(imports, 1)
  },
)

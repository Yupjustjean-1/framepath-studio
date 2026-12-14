import os from 'node:os'
import https from 'node:https'
import crypto from 'node:crypto'
import selfsigned from 'selfsigned'
import express from 'express'
import path from 'node:path'
import fs from 'node:fs'
import { WebSocketServer } from 'ws'
import { root } from './storage.mjs'
export function installPhone(app, server, port) {
  const ws = new WebSocketServer({ noServer: true, maxPayload: 550000 })
  let pair = null,
    lan,
    desktop,
    remote,
    idle,
    epoch = 0
  const send = (socket, data) => {
    if (socket?.readyState === 1 && socket.bufferedAmount < 600000) socket.send(data)
  }
  function stop() {
    epoch++
    if (idle) clearTimeout(idle)
    pair = null
    desktop?.close()
    remote?.close(1000, 'Pairing ended')
    desktop = remote = null
    lan?.close()
    lan = null
  }
  function input(value) {
    if (
      ['motion', 'record', 'recenter', 'stop', 'pad', 'fov', 'tracking', 'pose', 'smoothing'].includes(
        value?.type,
      )
    ) {
      const msg = JSON.stringify(value)
      if (Buffer.byteLength(msg) < 2048) send(desktop, msg)
    }
  }
  // Some phone browsers allow HTTPS requests to the paired page but reject WSS.
  // Retain only the newest preview and status. A missing heartbeat ends the live take.
  function exchange(req, res) {
    if (!pair || req.headers.authorization !== 'Bearer ' + pair.phone) return res.sendStatus(403)
    const { id, commands } = req.body || {}
    if (
      typeof id !== 'string' ||
      !/^[0-9a-f]{32}$/.test(id) ||
      !Array.isArray(commands) ||
      commands.length > 32
    )
      return res.sendStatus(400)
    if (remote && remote.id !== id) return res.sendStatus(409)
    if (!remote) {
      let timer
      const peer = {
        id,
        readyState: 1,
        bufferedAmount: 0,
        frame: null,
        status: null,
        send(data) {
          if (Buffer.isBuffer(data)) this.frame = data.toString('base64')
          else this.status = JSON.parse(data)
        },
        close() {
          clearTimeout(timer)
          if (remote === peer) {
            remote = null
            send(desktop, '{"type":"connected","value":false}')
          }
        },
        heartbeat() {
          clearTimeout(timer)
          timer = setTimeout(() => peer.close(), 3000)
        },
      }
      remote = peer
      send(desktop, '{"type":"connected","value":true}')
    }
    remote.heartbeat()
    if (desktop) commands.forEach(input)
    res.json({ ready: !!desktop, frame: remote.frame, status: remote.status })
    remote.frame = remote.status = null
  }
  function onConnect(req, socket, head, local) {
    let u
    try {
      u = new URL(req.url, 'https://local')
    } catch {
      socket.destroy()
      return
    }
    if (!pair || u.pathname !== '/camera' || u.searchParams.get('key') !== (local ? pair.desk : pair.phone)) {
      socket.destroy()
      return
    }
    if (
      local &&
      req.headers.origin !== 'http://127.0.0.1:' + port &&
      req.headers.origin !== 'http://localhost:' + port
    ) {
      socket.destroy()
      return
    }
    ws.handleUpgrade(req, socket, head, (c) => {
      if (local) {
        desktop?.close()
        desktop = c
      } else {
        remote?.close(1000, 'Pairing ended')
        remote = c
        let alive = true
        c.on('pong', () => {
          alive = true
        })
        const watchdog = setInterval(() => {
          if (!alive) return c.terminate()
          alive = false
          if (c.readyState === 1) c.ping()
        }, 2500)
        c.once('close', () => clearInterval(watchdog))
      }
      send(desktop, JSON.stringify({ type: 'connected', value: !!remote }))
      send(remote, JSON.stringify({ type: 'connected', value: !!desktop }))
      c.on('message', (buf, binary) => {
        if (local && desktop === c) send(remote, binary ? buf : buf.toString())
        if (!local && remote === c && !binary && buf.length < 2048) {
          try {
            input(JSON.parse(buf.toString()))
          } catch {}
        }
      })
      c.on('error', () => c.close())
      c.on('close', () => {
        if (desktop === c) {
          desktop = null
          stop()
        }
        if (remote === c) {
          remote = null
          send(desktop, '{"type":"connected","value":false}')
        }
      })
    })
  }
  server.on('upgrade', (req, socket, head) => {
    if (req.url?.startsWith('/camera?')) onConnect(req, socket, head, true)
  })
  app.post('/api/phone/stop', (_, res) => {
    stop()
    res.json({ ok: true })
  })
  app.post('/api/phone/start', async (req, res) => {
    stop()
    const attempt = epoch
    const ips = Object.entries(os.networkInterfaces())
      .flatMap(([k, net]) =>
        net
          .filter(
            (a) =>
              !a.internal &&
              a.family === 'IPv4' &&
              /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address),
          )
          .map((a) => ({ name: k, address: a.address })),
      )
      .sort((a, b) => Number(b.name === 'en0') - Number(a.name === 'en0'))
    if (!ips.length) throw Error('Connect this Mac and your phone to the same Wi-Fi.')
    const ip = ips.find((a) => a.address === req.body.ip)?.address || ips[0].address
    const creds = await selfsigned.generate([{ name: 'commonName', value: ip }], {
      keySize: 2048,
      algorithm: 'sha256',
      extensions: [
        { name: 'subjectAltName', altNames: [{ type: 7, ip }] },
        { name: 'basicConstraints', cA: false },
        { name: 'extKeyUsage', serverAuth: true },
      ],
    })
    if (attempt !== epoch) throw Error('Pairing ended')
    const phone = express()
    phone.disable('x-powered-by')
    phone.use((_, res, next) => {
      res.set('Referrer-Policy', 'no-referrer')
      res.set('X-Frame-Options', 'DENY')
      res.set('X-Content-Type-Options', 'nosniff')
      res.set('Cache-Control', 'no-store')
      next()
    })
    const html = path.join(root, 'dist/phone.html')
    if (!fs.existsSync(html)) throw Error('Build the phone bundle first.')
    const safe = fs.readFileSync(html, 'utf8')
    phone.post(
      '/camera/exchange',
      (req, res, next) => {
        if (!pair || req.headers.authorization !== 'Bearer ' + pair.phone) return res.sendStatus(403)
        next()
      },
      express.json({ limit: '48kb' }),
      exchange,
    )
    phone.get('/phone', (_, res) => res.type('html').send(safe))
    phone.get('/assets/:file', (req, res) => {
      const f = req.params.file
      if (!/^[a-zA-Z0-9_.-]+$/.test(f) || (!safe.includes('/assets/' + f) && !f.endsWith('.woff2')))
        return res.sendStatus(404)
      res.sendFile(path.join(root, 'dist/assets', f))
    })
    lan = https.createServer({ cert: creds.cert, key: creds.private }, phone)
    lan.on('upgrade', (req, socket, head) => onConnect(req, socket, head, false))
    await new Promise((ok, no) => {
      lan.once('error', no)
      lan.listen(0, ip, ok)
    })
    if (attempt !== epoch) throw Error('Pairing ended')
    pair = { desk: crypto.randomBytes(18).toString('hex'), phone: crypto.randomBytes(20).toString('hex') }
    idle = setTimeout(stop, 3600000)
    res.json({
      url: 'https://' + ip + ':' + lan.address().port + '/phone#' + pair.phone,
      desk: pair.desk,
      ip,
      ips,
      fingerprint: new crypto.X509Certificate(creds.cert).fingerprint256,
    })
  })
}

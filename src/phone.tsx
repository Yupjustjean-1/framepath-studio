import React, { useState, useRef, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import './phone.css'
import { httpsCamera, type Channel } from './channel'
import { trackRoom } from './tracking'
const control = location.hash.slice(1)
function Camera() {
  const [ready, connect] = useState(false),
    [motion, allow] = useState(false),
    [rec, record] = useState(false),
    [ended, end] = useState(false),
    [tc, time] = useState(0),
    [msg, note] = useState(''),
    [fov, lens] = useState(42)
  const [supportsRoom, support] = useState(false),
    [tracking, track] = useState(false),
    [starting, begin] = useState(false),
    [damping, damp] = useState(25)
  const overlay = useRef<HTMLElement>(null),
    xr = useRef<XRSession | null>(null),
    preference = useRef(25)
  async function room() {
    if (xr.current) {
      await xr.current.end().catch(() => {})
      return
    }
    if (!overlay.current || starting) return
    begin(true)
    try {
      await trackRoom(
        overlay.current,
        send,
        (session) => {
          xr.current = session
          track(!!session)
          allow(false)
          enabled.current = false
          if (session && socket.current?.readyState !== 1) session.end().catch(() => {})
        },
        note,
      )
    } catch (e) {
      note('Room tracking unavailable. Try Enable motion or use the pads.')
    } finally {
      begin(false)
    }
  }
  const socket = useRef<Channel | WebSocket | null>(null),
    screen = useRef<HTMLImageElement>(null),
    enabled = useRef(false),
    lastSample = useRef(0)
  const wake = useRef<WakeLockSentinel | null>(null)
  function send(x: any) {
    const s = socket.current
    if (s?.readyState === 1 && s.bufferedAmount < 8192) s.send(JSON.stringify(x))
  }
  useEffect(() => {
    let quit = false,
      timer = 0,
      attempts = 0,
      url = ''
    navigator.xr
      ?.isSessionSupported('immersive-ar')
      .then((value) => {
        if (!quit) support(value)
      })
      .catch(() => {})
    let fallback = false
    function start() {
      let s: Channel | WebSocket
      if (!fallback) {
        try {
          s = new WebSocket('wss://' + location.host + '/camera?key=' + control)
        } catch {
          fallback = true
          start()
          return
        }
      } else s = httpsCamera(control)
      socket.current = s
      let seen = false
      const deadline = window.setTimeout(() => {
        if (!seen) s.close()
      }, 4500)
      s.onmessage = (e: MessageEvent) => {
        if (quit || socket.current !== s) return
        seen = true
        clearTimeout(deadline)
        attempts = 0
        if (e.data instanceof Blob) {
          if (url) URL.revokeObjectURL(url)
          url = URL.createObjectURL(e.data)
          if (screen.current) screen.current.src = url
          return
        }
        const data = JSON.parse(e.data)
        if (data.type === 'connected') {
          connect(data.value)
          if (data.value) send({ type: 'smoothing', value: preference.current })
        }
        if (data.type === 'status') {
          record(data.recording)
          time(data.t)
          lens(Math.round(data.fov))
        }
      }
      s.onclose = (event: CloseEvent) => {
        clearTimeout(deadline)
        if (quit || socket.current !== s) return
        if (!seen && !fallback && event.code !== 1000) {
          fallback = true
          start()
          return
        }
        connect(false)
        record(false)
        xr.current?.end().catch(() => {})
        if (event.code === 1000 || ++attempts > 6) {
          end(true)
          enabled.current = false
          wake.current?.release().catch(() => {})
          note('Pairing ended. Scan a new code on the Mac.')
          if (screen.current) screen.current.removeAttribute('src')
          URL.revokeObjectURL(url)
          return
        }
        timer = window.setTimeout(start, 1800)
      }
    }
    start()
    let accel = [0, 0, 0],
      last = 0
    function update(e: DeviceOrientationEvent) {
      if (xr.current || !enabled.current || e.beta == null || performance.now() - last < 15) return
      last = lastSample.current = performance.now()
      allow(true)
      note('')
      send({
        type: 'motion',
        a: e.alpha || 0,
        b: e.beta,
        g: e.gamma || 0,
        o: window.screen.orientation?.angle ?? window.orientation ?? 0,
        accel,
      })
    }
    function velocity(e: DeviceMotionEvent) {
      const a = e.acceleration
      if (a) accel = [a.x || 0, a.y || 0, a.z || 0]
    }
    window.addEventListener('deviceorientation', update)
    window.addEventListener('devicemotion', velocity)
    return () => {
      quit = true
      wake.current?.release().catch(() => {})
      xr.current?.end().catch(() => {})
      clearTimeout(timer)
      socket.current?.close()
      URL.revokeObjectURL(url)
      window.removeEventListener('deviceorientation', update)
      window.removeEventListener('devicemotion', velocity)
    }
  }, [])
  async function enable() {
    try {
      const sensors = [window.DeviceOrientationEvent, window.DeviceMotionEvent] as any[]
      const response = await Promise.all(
        sensors.map((s) => (s?.requestPermission ? s.requestPermission() : 'granted')),
      )
      if (response[0] !== 'granted') throw Error('Allow motion access or use the touch controls.')
      enabled.current = true
      note('Hold steady to center')
      send({ type: 'recenter' })
      setTimeout(
        () =>
          note(
            window.isSecureContext && lastSample.current
              ? ''
              : 'No motion data. Check permissions or use the touch controls.',
          ),
        2500,
      )
      navigator.wakeLock
        ?.request('screen')
        .then((lock) => {
          wake.current = lock
        })
        .catch(() => {})
    } catch (e: any) {
      note(e.message)
    }
  }
  function pad(ev: React.PointerEvent<HTMLDivElement>, side: string) {
    const el = ev.currentTarget,
      box = el.getBoundingClientRect()
    el.setPointerCapture(ev.pointerId)
    const move = (e: PointerEvent) => {
      const x = Math.max(-1, Math.min(1, (2 * (e.clientX - box.left)) / box.width - 1)),
        y = Math.max(-1, Math.min(1, (2 * (e.clientY - box.top)) / box.height - 1))
      el.style.setProperty('--x', x * 38 + '%')
      el.style.setProperty('--y', y * 38 + '%')
      send({ type: 'pad', side, x, y })
    }
    el.onpointermove = move
    el.onlostpointercapture = () => {
      el.onpointermove = null
      el.style.setProperty('--x', '0%')
      el.style.setProperty('--y', '0%')
      send({ type: 'pad', side, x: 0, y: 0 })
    }
    move(ev.nativeEvent)
  }
  return (
    <main ref={overlay} className={tracking ? 'tracking' : ''}>
      <img ref={screen} />
      <header>
        <strong>FRAMEPATH</strong>
        <span>{ended ? '○ ENDED' : ready ? '● LIVE' : '○ CONNECTING'}</span>
        <b className={rec ? 'red' : ''}>
          {rec ? 'REC ' : ''}
          {tc.toFixed(1)}s
        </b>
      </header>
      <div className="phoneTop">
        <button disabled={!ready} onClick={motion || tracking ? () => send({ type: 'recenter' }) : enable}>
          {motion || tracking ? 'Recenter' : 'Enable motion'}
        </button>
        {supportsRoom && (
          <button disabled={!ready || starting || rec} onClick={room}>
            {tracking ? 'Exit room' : starting ? 'Starting…' : 'Track room'}
          </button>
        )}
        <select
          aria-label="Motion smoothing"
          value={damping}
          onChange={(e) => {
            preference.current = +e.target.value
            damp(preference.current)
            send({ type: 'smoothing', value: preference.current })
          }}
        >
          <option value={60}>Raw</option>
          <option value={25}>Handheld</option>
          <option value={12}>Smooth</option>
        </select>
        <label>
          FOV {fov}°{' '}
          <input
            type="range"
            min={12}
            max={105}
            value={fov}
            onChange={(e) => {
              lens(+e.target.value)
              send({ type: 'fov', value: +e.target.value })
            }}
          />
        </label>
      </div>
      {tracking && <span className="roomState">Room tracking · Keep your path clear</span>}
      {msg && <output>{msg}</output>}
      <footer>
        <div className="pad" onPointerDown={(e) => pad(e, 'move')}>
          <span>Track / Dolly</span>
        </div>
        <button
          aria-label="Record"
          disabled={!ready}
          className={'rec ' + (rec ? 'on' : '')}
          onClick={() => send({ type: rec ? 'stop' : 'record' })}
        >
          <i />
        </button>
        <div className="pad" onPointerDown={(e) => pad(e, 'look')}>
          <span>{motion || tracking ? 'Pan / Lift' : 'Pan / Tilt'}</span>
        </div>
      </footer>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Camera />)

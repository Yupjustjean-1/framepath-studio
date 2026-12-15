import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Volume2 } from 'lucide-react'
import { cards, themes, soundSamples, cardSize } from '../shared/cards'
import { Modal } from './ui'
import { api, useStudio } from './api'
import './cards.css'

const label = (v: string) =>
  v
    .replace(/-/g, ' ')
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase())
export default function Cards({ back, seed }: { back: () => void; seed?: any }) {
  const s = useStudio()
  const [card, pick] = useState(cards.find((c) => c.id === seed?.template) || cards[0])
  const [fields, edit] = useState<Record<string, string | number>>({ ...card.fields, ...seed?.fields })
  const [theme, change] = useState(themes.includes(seed?.theme) ? seed.theme : themes[0])
  const [html, load] = useState('')
  const [error, warn] = useState('')
  const [paused, pause] = useState(false)
  const [sound, mix] = useState(true)
  const [push, dolly] = useState(false)
  const [ready, enable] = useState(false)
  const [busy, render] = useState(false)
  const [scale, fit] = useState(0.23)
  const preview = useRef<HTMLIFrameElement>(null),
    box = useRef<HTMLDivElement>(null),
    slider = useRef<HTMLInputElement>(null)
  const events = useRef<any[]>([])
  const pos = useRef(0)
  const ctrl = useRef<AbortController | null>(null)
  const audio = useRef<AudioContext | null>(null)
  const size = cardSize(card, s.p.ratio)
  const payload = { template: card.id, fields, theme, push, ratio: s.p.ratio }
  const recent = s.p.clips
    .filter((c) => c.track === 'V1')
    .sort((a, b) => b.at - a.at)
    .slice(0, 2)
  const repeated =
    recent.length === 2 &&
    recent.every((c) => s.snap.assets.find((a) => a.id === c.asset)?.name === card.id + '.mp4')
  function stop() {
    audio.current?.close().catch(() => {})
    audio.current = null
  }
  function seek(t: number) {
    pos.current = t
    if (slider.current) slider.current.value = String(t)
    preview.current?.contentWindow?.postMessage({ seek: t }, '*')
  }
  useEffect(() => {
    const observer = new ResizeObserver(() => fit((box.current?.clientWidth || 400) / size.width))
    observer.observe(box.current!)
    function receive(e: MessageEvent) {
      if (e.source !== preview.current?.contentWindow || !e.data?.motionReady) return
      events.current = e.data.events
      enable(true)
      seek(pos.current)
    }
    window.addEventListener('message', receive)
    return () => {
      observer.disconnect()
      window.removeEventListener('message', receive)
      ctrl.current?.abort()
      stop()
    }
  }, [size.width])
  useEffect(() => {
    const req = new AbortController()
    warn('')
    enable(false)
    stop()
    const delay = setTimeout(async () => {
      try {
        const r = await api('motion/preview', payload, req.signal)
        if (!req.signal.aborted) {
          if (r.html === html) enable(true)
          else load(r.html)
        }
      } catch (e) {
        if (!req.signal.aborted) warn((e as Error).message)
      }
    }, 200)
    return () => {
      clearTimeout(delay)
      req.abort()
    }
  }, [card, fields, theme, push, s.p.ratio])
  useEffect(() => {
    if (!ready || paused || busy) return
    const start = performance.now() - pos.current * 1000
    let id = 0
    function tick() {
      seek(((performance.now() - start) / 1000) % size.seconds)
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [ready, paused, card, busy])
  function listen() {
    stop()
    const ctx = (audio.current = new AudioContext())
    const data = soundSamples(events.current, size.seconds)
    const b = ctx.createBuffer(2, data.length / 2, 48000)
    for (let c = 0; c < 2; c++) {
      const channel = b.getChannelData(c)
      for (let i = 0; i < channel.length; i++) channel[i] = data[i * 2 + c] / 32768
    }
    const source = ctx.createBufferSource()
    source.buffer = b
    source.connect(ctx.destination)
    source.onended = () => {
      if (audio.current === ctx) stop()
    }
    pause(true)
    seek(0)
    source.start()
    function tick() {
      if (audio.current === ctx) {
        seek(Math.min(size.seconds, ctx.currentTime))
        requestAnimationFrame(tick)
      }
    }
    tick()
  }
  async function append() {
    stop()
    render(true)
    warn('')
    const ac = (ctrl.current = new AbortController())
    try {
      await s.queue.current
      const r = await api('motion/append', { ...s.stamp(), ...payload, sound }, ac.signal)
      s.accept(r)
      s.switchMode('Edit')
      s.choose(r.added)
      const clip = r.doc.clips.at(-1)
      s.select(clip.id)
      s.seek(clip.at)
      s.setModal(null)
    } catch (e) {
      if (!ac.signal.aborted) warn((e as Error).message)
    } finally {
      render(false)
    }
  }
  return (
    <Modal
      title="Motion graphics"
      wide
      close={() => {
        ctrl.current?.abort()
        s.setModal(null)
      }}
    >
      <div className="stack">
        <div className="segment" style={{ margin: 0 }}>
          <button disabled={busy} onClick={back}>
            Titles
          </button>
          <button className="on">Template library · {cards.length}</button>
        </div>
        <div className="fpCards">
          <div className="stack">
            <div className="row">
              <select
                className="grow"
                aria-label="Motion template"
                disabled={busy}
                value={card.id}
                onChange={(e) => {
                  const c = cards.find((x) => x.id === e.target.value)!
                  seek(0)
                  pause(false)
                  pick(c)
                  edit({ ...c.fields } as any)
                }}
              >
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {label(c.id)}
                  </option>
                ))}
              </select>
              <select
                aria-label="Motion theme"
                disabled={busy}
                value={theme}
                onChange={(e) => change(e.target.value)}
              >
                {themes.map((t) => (
                  <option key={t} value={t}>
                    {label(t)}
                  </option>
                ))}
              </select>
            </div>
            <div
              ref={box}
              className="fpCardStage"
              style={
                size.portrait ? { aspectRatio: '9 / 16', width: 'min(100%, 19vh)', margin: '0 auto' } : {}
              }
            >
              <iframe
                ref={preview}
                title="Motion preview"
                sandbox="allow-scripts"
                srcDoc={html}
                style={{ width: size.width, height: size.height, transform: 'scale(' + scale + ')' }}
              />
            </div>
            <div className="row">
              <button
                disabled={!ready || busy}
                aria-label={paused ? 'Play' : 'Pause'}
                onClick={() => {
                  stop()
                  pause(!paused)
                }}
              >
                {paused ? <Play /> : <Pause />}
              </button>
              <input
                ref={slider}
                type="range"
                className="grow"
                aria-label="Template time"
                min={0}
                max={size.seconds}
                step={1 / s.p.fps}
                defaultValue={0}
                disabled={!ready || busy}
                onChange={(e) => {
                  stop()
                  pause(true)
                  seek(+e.target.value)
                }}
              />
              <output>
                {size.seconds}s · {s.p.fps} fps
              </output>
            </div>
            <div className="row between">
              <label className="row">
                <input
                  type="checkbox"
                  checked={sound}
                  disabled={busy}
                  onChange={(e) => {
                    stop()
                    mix(e.target.checked)
                  }}
                />
                Sound effects
              </label>
              <label className="row">
                <input
                  type="checkbox"
                  checked={push}
                  disabled={busy}
                  onChange={(e) => dolly(e.target.checked)}
                />
                Camera push
              </label>
              <button className="subtle" disabled={busy || !ready || !sound} onClick={listen}>
                <Volume2 />
                Play with sound
              </button>
            </div>
            <p className="hint">
              {size.portrait
                ? '1080 × 1920'
                : s.p.ratio === '16:9'
                  ? '1920 × 1080'
                  : 'Wide graphic fitted inside ' + s.p.ratio + ' with black padding'}{' '}
              · Edit the sample copy and values before exporting.
            </p>
          </div>
          <div className="stack fpCardFields">
            {Object.entries(card.fields).map(([key, value]) => (
              <label key={key}>
                {label(key)}
                <input
                  aria-label={label(key)}
                  type={typeof value === 'number' ? 'number' : 'text'}
                  maxLength={120}
                  disabled={busy}
                  value={fields[key] ?? ''}
                  onChange={(e) =>
                    edit({
                      ...fields,
                      [key]: typeof value === 'number' ? Number(e.target.value) : e.target.value,
                    })
                  }
                />
              </label>
            ))}
          </div>
        </div>
        {repeated && (
          <p className="hint">
            The last two V1 clips use this layout. Try a different one for a change of pace.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="row right">
          {busy ? (
            <>
              <span className="grow">Rendering {Math.round(size.seconds * s.p.fps)} frames…</span>
              <button onClick={() => ctrl.current?.abort()}>Cancel</button>
            </>
          ) : (
            <button className="primary" disabled={!ready || s.saving} onClick={append}>
              Append to timeline
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}

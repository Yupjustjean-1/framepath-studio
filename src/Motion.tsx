import { useRef, useState, useEffect } from 'react'
import { Modal } from './ui'
import { useStudio } from './api'
import { frameSize } from '../shared/model'
import { paint } from '../shared/motion'
import { encodeFrames } from './render'
import Cards from './Cards'
import { cards } from '../shared/cards'
export default function Motion() {
  const s = useStudio()
  const [seed] = useState(s.request?.cmd === 'card' ? s.request : null)
  const [library, open] = useState(!!seed)
  useEffect(() => {
    if (seed) s.setRequest(null)
  }, [])
  return library ? <Cards seed={seed} back={() => open(false)} /> : <Titles library={() => open(true)} />
}
function Titles({ library }: { library: () => void }) {
  const s = useStudio(),
    { ratio, fps } = s.p
  const [text, title] = useState(s.p.name.slice(0, 50)),
    [style, set] = useState('Undertow'),
    [color, tint] = useState('#40c6c5'),
    [seconds, length] = useState(3),
    [bpm, tempo] = useState(120),
    [paused, pause] = useState(false),
    [busy, work] = useState(-1)
  const ref = useRef<HTMLCanvasElement>(null)
  const timed = style === 'Showreel' || style === 'Pulse'
  const scrub = useRef<HTMLInputElement>(null)
  const position = useRef(0)
  const [w, h] = frameSize(ratio, 360)
  useEffect(() => {
    const c = ref.current!.getContext('2d')!
    let id = 0,
      start = performance.now() - (position.current * 1000) / fps
    let previous = -1
    function draw(now) {
      const frame = paused
        ? position.current
        : Math.max(0, Math.floor(((now - start) * fps) / 1000)) % (seconds * fps)
      if (previous !== frame) {
        paint(c, frame, fps, seconds, text, style, color, bpm)
        previous = position.current = frame
        if (scrub.current) scrub.current.value = String(frame)
      }
      if (!paused) id = requestAnimationFrame(draw)
    }
    id = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(id)
  }, [fps, seconds, text, style, color, w, h, bpm, paused])
  async function create() {
    work(0)
    try {
      const canvas = document.createElement('canvas')
      ;[canvas.width, canvas.height] = frameSize(ratio, 1080)
      const c = canvas.getContext('2d')!
      await document.fonts.ready
      const blob = await encodeFrames(
        canvas,
        fps,
        seconds * fps,
        (i) => paint(c, i, fps, seconds, text, style, color, bpm),
        work,
      )
      const name = text
        .trim()
        .replace(/[^\p{L}\p{N} -]+/gu, '')
        .slice(0, 50)
      await s.upload([new File([blob], style + ' ' + name + '.mp4', { type: 'video/mp4' })], true, 'Motion')
      s.setModal(null)
    } catch (err: any) {
      s.toast(err.message)
    } finally {
      work(-1)
    }
  }
  return (
    <Modal
      title="Motion graphics"
      close={() => {
        if (busy < 0) s.setModal(null)
      }}
    >
      <div style={{ display: 'grid', gap: 15 }}>
        <div className="segment" style={{ margin: 0 }}>
          <button className="on">Titles</button>
          <button disabled={busy >= 0} onClick={library}>
            Template library · {cards.length}
          </button>
        </div>
        <canvas
          ref={ref}
          width={w}
          height={h}
          style={{ width: '100%', maxHeight: '34vh', objectFit: 'contain', borderRadius: 8 }}
        />
        <div className="row">
          <button className="subtle" onClick={() => pause(!paused)}>
            {paused ? 'Play' : 'Pause'}
          </button>
          <input
            type="range"
            aria-label="Preview frame"
            min={0}
            max={seconds * fps - 1}
            defaultValue={0}
            ref={scrub}
            style={{ flex: 1 }}
            onChange={(e) => {
              pause(true)
              position.current = +e.target.value
              paint(ref.current!.getContext('2d')!, position.current, fps, seconds, text, style, color, bpm)
            }}
          />
          {timed && (
            <label className="row">
              <select
                value={bpm}
                disabled={busy >= 0}
                aria-label="Motion tempo"
                onChange={(e) => tempo(+e.target.value)}
              >
                {[80, 90, 100, 110, 120, 125, 128, 130, 140, 150, 160].map((n) => (
                  <option key={n} value={n}>
                    {n} BPM
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {['Undertow', 'Punch', 'Reveal', 'Showreel', 'Pulse', 'Write-on', 'Launch'].map((name, i) => (
            <button
              key={name}
              className={style === name ? 'primary' : 'subtle'}
              aria-pressed={style === name}
              onClick={() => {
                set(name)
                tint(['#40c6c5', '#d0fc78', '#ff663a', '#cdff48', '#ff9762', '#fff5c5', '#b8fa69'][i])
              }}
              disabled={busy >= 0}
            >
              {name}
            </button>
          ))}
        </div>
        <input
          aria-label="Motion title"
          value={text}
          maxLength={50}
          disabled={busy >= 0}
          onChange={(e) => title(e.target.value)}
        />
        <div className="row between">
          <label className="row">
            Accent{' '}
            <input type="color" value={color} onChange={(e) => tint(e.target.value)} disabled={busy >= 0} />
          </label>
          <select
            aria-label="Motion duration"
            value={seconds}
            onChange={(e) => {
              position.current = 0
              length(+e.target.value)
            }}
            disabled={busy >= 0}
          >
            {[2, 3, 4, 5, 6, 8, 10].map((n) => (
              <option key={n} value={n}>
                {n} seconds
              </option>
            ))}
          </select>
          <span>
            {ratio} · {fps} fps
          </span>
        </div>
        <button className="primary" onClick={create} disabled={!text.trim() || busy >= 0}>
          {busy < 0
            ? 'Append to timeline'
            : busy === 1
              ? 'Saving…'
              : 'Rendering ' + Math.round(busy * 100) + '%'}
        </button>
      </div>
    </Modal>
  )
}

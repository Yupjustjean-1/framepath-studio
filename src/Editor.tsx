import { useRef, useState, useEffect, useLayoutEffect, useMemo } from 'react'
import {
  FolderOpen,
  Plus,
  PlusCircle,
  Search,
  AudioLines,
  Images,
  Box,
  Type,
  Copy,
  Trash2,
  Scissors,
  Undo2,
  Redo2,
  Magnet,
  ZoomIn,
  ZoomOut,
  Eye,
  EyeOff,
  Volume2,
  VolumeX,
  MessageSquarePlus,
  Film,
  Sparkles,
  ScanLine,
  Monitor,
  LayoutGrid,
  AudioWaveform,
  SlidersHorizontal,
} from 'lucide-react'
import { duration, clamp, round, end, frameSize, removeRange } from '../shared/model'
import type { Media, Cut, Doc } from './types'
import { Button, Thumb, Wave, Transport, Field, Range, Color, Import, ratios } from './ui'
import { api, useStudio, short, fmt } from './api'
import type { PlaybackClock } from './api'
import { playbackRuns, shouldSeek } from '../shared/playback'
export function Bin() {
  const s = useStudio(),
    [q, query] = useState(''),
    [show, setShow] = useState('All')
  const media = s.snap.assets.filter(
    (a) =>
      (show === 'All' || a.kind === show.toLowerCase()) && a.name.toLowerCase().includes(q.toLowerCase()),
  )
  return (
    <aside className="bin pane">
      <div className="bar">
        <h3>
          <LayoutGrid /> Media
        </h3>
        <div className="row tight">
          <Button label="Drive library" icon={FolderOpen} click={() => s.setModal('storage')} />
          <Import cls="subtle small">
            <Plus /> Import
          </Import>
        </div>
      </div>
      <div className="binSearch row">
        <label className="search grow">
          <Search />
          <input placeholder="Find media" value={q} onChange={(e) => query(e.target.value)} />
        </label>
        <select aria-label="Media type" value={show} onChange={(e) => setShow(e.target.value)}>
          {['All', 'Video', 'Audio', 'Image'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      <div className="scroll grow">
        <div className="sectionName">
          Project files <span>{media.length}</span>
        </div>
        <div className="mediaGrid">
          {media.map((a) => (
            <div
              key={a.id}
              className={'asset ' + (s.media === a.id ? 'picked' : '')}
              title={a.name + ' • Drag or double-click to add'}
              onClick={() => s.choose(a.id)}
              onDoubleClick={() => s.add(a)}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('application/framepath', a.id)}
            >
              <div className="thumb">
                <Thumb a={a} />
                <small>{a.kind === 'image' ? 'IMG' : short(a.duration)}</small>
                <Button
                  icon={Plus}
                  label={'Insert ' + a.name}
                  click={(e) => {
                    e.stopPropagation()
                    s.add(a)
                  }}
                />
              </div>
              <span>{a.name.replace(/\.[^.]+$/, '')}</span>
            </div>
          ))}
        </div>
        {!media.length && (
          <div className="empty">
            <Images />
            <p>{q ? 'No matching media' : 'Drop footage here or import from Drive.'}</p>
          </div>
        )}
      </div>
      {s.item && (
        <div className="mediaActions">
          <div className="row">
            <b className="ellipsis grow">{s.item.name}</b>
            <Button icon={PlusCircle} label="Append to timeline" click={() => s.add(s.item!)} />
          </div>
          <p className="mono muted">
            {s.item.width ? s.item.width + ' × ' + s.item.height : 'Audio'} · {s.item.origin}
          </p>
          <div className="wrap row">
            {
              <button className="subtle" onClick={() => s.setModal('analysis')}>
                <ScanLine /> Source
              </button>
            }
            {s.item.kind === 'image' && (
              <button
                className="subtle"
                onClick={() => {
                  s.edit(
                    'Reference image',
                    (p) => (p.scene.references = [...new Set([...p.scene.references, s.media])]),
                  )
                  s.switchMode('Stage')
                  s.setPanel('Director')
                }}
              >
                <Box /> Block
              </button>
            )}
            <button
              className="subtle"
              onClick={() => {
                s.setRefs([s.media])
                s.switchMode('Generate')
              }}
            >
              <Sparkles /> Generate
            </button>
          </div>
        </div>
      )}
      <button className="driveFoot" onClick={() => s.setModal('storage')}>
        <span className="driveLogo" /> Google Drive <span className="spacer" />
        <FolderOpen />
      </button>
    </aside>
  )
}
function Player({
  a,
  c,
  time,
  playing,
  muted,
  hide,
  clock,
  onBlocked,
  bus,
}: {
  a: Media
  c: Cut
  time: number
  playing: boolean
  muted: boolean
  hide: boolean
  bus?: AudioContext | null
  clock?: PlaybackClock
  onBlocked?: (message: string) => void
}) {
  const output = useRef<MediaElementAudioSourceNode | null>(null)
  const started = useRef(0)
  const previous = useRef<Cut | null>(null)
  const ref = useRef<HTMLVideoElement>(null),
    local = time - c.at
  const live = local >= -0.00001 && local < c.length
  const fade = Math.min(
    1,
    c.fadeIn ? Math.max(0, local / c.fadeIn) : 1,
    c.fadeOut ? Math.max(0, (c.length - local) / c.fadeOut) : 1,
  )
  const styles = {
    position: 'absolute',
    width: '100%',
    height: '100%',
    objectFit: c.fit,
    display: hide || !live ? 'none' : 'block',
    top: c.y * 100 + '%',
    left: c.x * 100 + '%',
    transform: 'scale(' + c.zoom + ')',
    opacity: fade * c.opacity,
    filter: {
      Original: '',
      Mono: 'grayscale(1)',
      Warm: 'sepia(.26) saturate(1.18)',
      Cool: 'hue-rotate(10deg) saturate(.85)',
      Vivid: 'saturate(1.45) contrast(1.08)',
    }[c.tone],
  } as React.CSSProperties
  useLayoutEffect(() => {
    const v = ref.current
    if (!v) return
    return () => {
      v.pause()
    }
  }, [a.src])
  // All cuts share one audio device. Keep the source node bound to the
  // element across pause/resume, and detach it when the decoder retires.
  useLayoutEffect(() => {
    const v = ref.current
    if (!bus || !v || !a.audio) return
    try {
      const source = (output.current ||= bus.createMediaElementSource(v))
      source.connect(bus.destination)
      return () => source.disconnect()
    } catch {
      onBlocked?.('Fast audio unavailable. Select A/V sync in Program and press Play.')
    }
  }, [bus, a.audio, a.src])
  useLayoutEffect(() => {
    const video = ref.current
    if (!clock || !video) return
    clock.current = { video, clip: c }
    return () => {
      if (clock.current?.video === video) clock.current = null
    }
  }, [clock, c, a.src])
  useLayoutEffect(() => {
    const v = ref.current
    if (!v) return
    const silent = muted || !a.audio || c.volume === 0
    const volume = clamp(c.volume * fade, 0, 1)
    if (v.muted !== silent) v.muted = silent
    if (v.volume !== volume) v.volume = volume
    if (v.playbackRate !== c.speed) v.playbackRate = c.speed
    const target = Math.min(a.duration, c.in + Math.max(0, local) * c.speed)
    const run = playing && live
    if (!run && !v.paused) v.pause()
    const now = performance.now()
    const last = previous.current
    previous.current = c
    // Reposition once when an edit retimes the current clip. Crossing a
    // continuous split is a different clip ID and needs no seek.
    const retimed = last?.id === c.id && (last.in !== c.in || last.at !== c.at || last.speed !== c.speed)
    const starting = run && v.paused && (!v.ended || retimed)
    if (shouldSeek(v, target, c.speed, run && !starting && !retimed, !!clock, started.current, now)) {
      v.currentTime = target
      started.current = now
    }
    if (starting) {
      started.current = now
      v.play().catch((e) => {
        if (e.name !== 'AbortError' && v.isConnected && v.paused)
          onBlocked?.('Playback could not start. ' + e.message)
      })
    }
  }, [time, c, a, playing, muted, live, clock])
  return a.kind === 'image' ? (
    <img style={styles} src={a.src} />
  ) : (
    <video ref={ref} playsInline preload="auto" style={styles} src={a.src} />
  )
}
export function MonitorView({
  doc,
  time,
  playing,
  assets,
  clock,
  onBlocked,
  bus,
}: {
  doc: Doc
  time: number
  playing: boolean
  assets: Media[]
  bus?: AudioContext | null
  clock?: PlaybackClock
  onBlocked?: (message: string) => void
}) {
  const len = duration(doc),
    at = Math.min(time, Math.max(0, len - 0.5 / doc.fps))
  const [w, h] = frameSize(doc.ratio)
  const layers = ['V1', 'V2', 'T1', 'A1', 'A2']
  const keys = useMemo(() => playbackRuns(doc.clips), [doc.clips])
  const byId = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets])
  const visible = new Map<string, Cut>()
  for (const c of doc.clips) {
    if (c.at > at + 0.65 || end(c) <= at) continue
    const key = keys.get(c.id)
    if (!visible.has(key) || visible.get(key)!.at > c.at) visible.set(key, c)
  }
  const active = Array.from(visible.values())
  const leader = layers
    .map((track) =>
      active.find((c) => c.track === track && c.at <= at && c.asset && byId.get(c.asset)?.kind !== 'image'),
    )
    .find(Boolean)
  return (
    <div
      className="frame"
      style={{ aspectRatio: w + '/' + h, width: 'min(100cqw, ' + (w / h) * 100 + 'cqh)' }}
    >
      {layers.flatMap((track) =>
        active
          .filter((c) => c.track === track)
          .map((c) => {
            const hide = doc.hidden.includes(track) || track.startsWith('A'),
              a = c.asset ? byId.get(c.asset) : undefined
            if (track === 'T1') {
              const k = at - c.at,
                fade = Math.min(1, c.fadeIn ? k / c.fadeIn : 1, c.fadeOut ? (c.length - k) / c.fadeOut : 1)
              return hide || k < 0 ? null : (
                <div
                  key={c.id}
                  className="titleLayer"
                  style={{
                    color: c.color,
                    opacity: c.opacity * fade,
                    textAlign: c.align,
                    transform: 'translate(' + c.x * 100 + '%,' + c.y * 100 + '%)',
                    fontSize: (c.size / 1080) * 100 * c.zoom + 'cqh',
                  }}
                >
                  <div
                    style={{
                      width: '96%',
                      transform:
                        c.align === 'center'
                          ? 'none'
                          : 'translateX(' + (c.align === 'left' ? 50 : -50) + '%)',
                    }}
                  >
                    {c.text}
                  </div>
                </div>
              )
            }
            return a ? (
              <Player
                key={keys.get(c.id) + '/' + a.id}
                clock={c === leader ? clock : undefined}
                bus={bus}
                onBlocked={onBlocked}
                a={a}
                c={c}
                time={at}
                playing={playing}
                hide={hide}
                muted={doc.muted.includes(track)}
              />
            ) : null
          }),
      )}
    </div>
  )
}
export function MonitorPanel() {
  const s = useStudio(),
    el = useRef<HTMLDivElement>(null)
  return (
    <section ref={el} className="monitor pane">
      <div className="bar">
        <h3>
          <Monitor /> Program
        </h3>
        <div className="row">
          <select
            aria-label="Playback mode"
            value={s.fastPreview ? 'fast' : 'sync'}
            title={
              s.fastPreview
                ? 'Immediate picture response. Use A/V sync to check dialogue on delayed audio devices.'
                : 'Browser compensates for audio device delay. Fast preview starts cuts sooner.'
            }
            onChange={(e) => s.previewMode(e.target.value === 'fast')}
          >
            <option value="fast">Fast preview</option>
            <option value="sync">A/V sync</option>
          </select>
          <select
            aria-label="Canvas aspect ratio"
            value={s.p.ratio}
            onChange={(e) => s.edit('Change aspect ratio', (d) => (d.ratio = e.target.value as any))}
          >
            {ratios.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <Button icon={MessageSquarePlus} label="Add review note" click={() => s.setModal('notes')} />
        </div>
      </div>
      <div className="viewer">
        {s.p.clips.length ? (
          <MonitorView
            key={s.fastPreview ? 'fast' : 'sync'}
            bus={s.bus}
            doc={s.p}
            assets={s.snap.assets}
            time={s.t}
            playing={s.playing}
            clock={s.playbackClock}
            onBlocked={(message) => {
              s.play(false)
              s.toast(message)
            }}
          />
        ) : (
          <div className="empty">
            <Film />
            <h2>Start your first cut</h2>
            <p>Drop a video here, or build a shot in 3D.</p>
            <div className="row">
              <Import append cls="primary" />
              <button className="subtle" onClick={() => s.switchMode('Stage')}>
                <Box /> Open stage
              </button>
            </div>
          </div>
        )}
      </div>
      <input
        aria-label="Scrub video"
        className="scrub"
        type="range"
        min="0"
        max={duration(s.p) || 1}
        step={1 / s.p.fps}
        value={s.t}
        onChange={(e) => s.seek(+e.target.value)}
      />
      <Transport
        fullscreen={() =>
          document.fullscreenElement ? document.exitFullscreen() : el.current?.requestFullscreen()
        }
      />
    </section>
  )
}
const tracks = ['T1', 'V2', 'V1', 'A1', 'A2'] as const
function trackOk(t: string, a: Media) {
  return t.startsWith('A') ? a.audio : t.startsWith('V') && a.kind !== 'audio'
}
export function Timeline() {
  const s = useStudio(),
    { p, t, cut } = s
  const [zoom, setZoom] = useState(1),
    [snap, setSnap] = useState(true),
    [width, setWidth] = useState(1000),
    [draft, setDraft] = useState<Cut | null>(null),
    [dragOver, over] = useState(''),
    [scroll, scrollTop] = useState(0)
  const viewport = useRef<HTMLDivElement>(null),
    body = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => setWidth(viewport.current!.clientWidth))
    ro.observe(viewport.current!)
    return () => ro.disconnect()
  }, [])
  const len = Math.max(8, duration(p)),
    px = ((width - 36) / len) * zoom,
    total = Math.max(width, len * px + 60),
    tick =
      [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600, 1800, 3600, 7200].find((n) => n * px >= 54) ||
      7200
  const frame = (v: number) => round(Math.max(0, Math.round(v * p.fps) / p.fps))
  function hit(x: number) {
    return frame((x - (body.current?.getBoundingClientRect().left || 0)) / px)
  }
  function grab(e: React.PointerEvent, c: Cut, op: 'move' | 'left' | 'right') {
    e.stopPropagation()
    e.preventDefault()
    s.play(false)
    s.select(c.id)
    if (c.asset) s.choose(c.asset)
    const x = e.clientX,
      y = e.clientY
    const a = s.snap.assets.find((a) => a.id === c.asset)
    const limits = !a || a.kind === 'image' ? 86400 : (a.duration - c.in) / c.speed
    let d: Cut | null = null
    const anchors = [0, s.t, ...p.clips.filter((o) => o.id !== c.id).flatMap((o) => [o.at, end(o)])]
    function move(ev: PointerEvent) {
      if (Math.abs(ev.clientX - x) < 3 && Math.abs(ev.clientY - y) < 6 && !d) return
      let dt = (ev.clientX - x) / px
      if (snap && !ev.shiftKey) {
        const values = op === 'left' ? [c.at] : op === 'right' ? [end(c)] : [c.at, end(c)]
        let gap = 7 / px
        for (const v of values)
          for (const anchor of anchors)
            if (Math.abs(anchor - v - dt) < gap) {
              gap = Math.abs(anchor - v - dt)
              dt = anchor - v
            }
      }
      d = { ...c }
      if (op === 'move') {
        d.at = frame(c.at + dt)
        const target = document
          .elementFromPoint(ev.clientX, ev.clientY)
          ?.closest('[data-track]')
          ?.getAttribute('data-track')
        if (a && target && trackOk(target, a)) d.track = target as any
      } else if (op === 'left') {
        const shift = clamp(
          frame(c.at + dt) - c.at,
          a?.kind === 'image' || !a ? -c.at : Math.max(-c.at, -c.in / c.speed),
          c.length - 1 / p.fps,
        )
        d.at = round(c.at + shift)
        d.length = round(c.length - shift)
        d.in = !a || a.kind === 'image' ? 0 : Math.max(0, round(c.in + shift * c.speed))
      } else d.length = round(clamp(frame(c.length + dt), 1 / p.fps, limits))
      setDraft(d)
    }
    function done() {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', done)
      if (d) s.modify(c.id, d, op === 'move' ? 'Move clip' : 'Trim clip')
      else s.seek(clamp(hit(x), c.at, end(c) - 0.01))
      setDraft(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', done)
  }
  function scrub(e: React.PointerEvent) {
    if (e.button !== 0) return
    s.seek(hit(e.clientX))
    const drag = (ev: PointerEvent) => s.seek(hit(ev.clientX))
    window.addEventListener('pointermove', drag)
    window.addEventListener('pointerup', () => window.removeEventListener('pointermove', drag), {
      once: true,
    })
  }
  useEffect(() => {
    const el = viewport.current
    if (s.playing && el && (t * px > el.scrollLeft + width - 6 || t * px < el.scrollLeft))
      el.scrollLeft = Math.max(0, t * px - 30)
  }, [s.playing, t, px, width])
  function toggler(track: string, key: 'hidden' | 'muted') {
    s.edit('Toggle ' + track, (d) => {
      d[key] = d[key].includes(track) ? d[key].filter((v) => v !== track) : [...d[key], track]
    })
  }
  const rows = tracks.filter(
    (k) => k !== 'A2' || p.clips.some((c) => c.track === 'A2') || p.clips.some((c) => c.track === 'A1'),
  )
  return (
    <section className="timeline pane">
      <div className="toolbar row">
        <h3>Timeline</h3>
        <div className="line" />
        <Button icon={Undo2} label="Undo ⌘Z" disabled={!s.snap.undo} click={() => s.history('undo')} />
        <Button icon={Redo2} label="Redo ⇧⌘Z" disabled={!s.snap.redo} click={() => s.history('redo')} />
        <div className="line" />
        <Button icon={Scissors} label="Split at playhead (S)" click={s.cutAt} />
        <Button label="Duplicate clip ⌘D" icon={Copy} click={s.duplicate} disabled={!cut} />
        <Button label="Delete clip (Shift for ripple)" icon={Trash2} click={() => s.del()} disabled={!cut} />
        <Button icon={Type} label="Add title" click={() => s.title()} />
        <Button
          icon={Film}
          label="Motion graphics"
          click={() => {
            s.setModal('motion')
          }}
        >
          Motion
        </Button>
        <div className="line" />
        <Button
          icon={Magnet}
          label="Snapping • hold Shift to bypass"
          active={snap}
          click={() => setSnap(!snap)}
        />
        <div className="spacer" />
        <Button label="Review notes" icon={MessageSquarePlus} click={() => s.setModal('notes')} />
        <Button icon={ZoomOut} label="Zoom out" click={() => setZoom(Math.max(0.5, zoom / 1.4))} />
        <input
          aria-label="Timeline zoom"
          type="range"
          min={0.5}
          max={Math.max(8, zoom)}
          step=".1"
          value={zoom}
          onChange={(e) => setZoom(+e.target.value)}
        />
        <Button icon={ZoomIn} label="Zoom in" click={() => setZoom(Math.min(80, zoom * 1.4))} />
        <button onClick={() => setZoom(1)}>Fit</button>
      </div>
      <div className="trackWrap">
        <div className="headers">
          <div className="ruler mono">{fmt(t, p.fps).slice(3)}</div>
          <div style={{ transform: 'translateY(-' + scroll + 'px)' }}>
            {rows.map((k) => (
              <div className={'trackhead row ' + k} key={k}>
                <b>{k}</b>
                <span className="spacer" />
                {!k.startsWith('A') && (
                  <Button
                    icon={p.hidden.includes(k) ? EyeOff : Eye}
                    label={'Visibility ' + k}
                    click={() => toggler(k, 'hidden')}
                  />
                )}
                {k !== 'T1' && (
                  <Button
                    icon={p.muted.includes(k) ? VolumeX : Volume2}
                    label={'Mute ' + k}
                    click={() => toggler(k, 'muted')}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="timelineScroll" ref={viewport} onScroll={(e) => scrollTop(e.currentTarget.scrollTop)}>
          <div ref={body} className="tracks" style={{ width: total }} onPointerDown={scrub}>
            <div className="ruler" style={{ backgroundSize: (tick * px) / 5 + 'px 5px' }}>
              {Array.from({ length: Math.ceil(total / (tick * px)) }, (_, i) => (
                <span key={i} style={{ left: i * px * tick }}>
                  {tick < 1 ? (i * tick).toFixed(2) : short(i * tick)}
                </span>
              ))}
              {p.notes
                .filter((n) => !n.done)
                .map((n) => (
                  <button
                    className="pin"
                    title={n.text}
                    key={n.id}
                    style={{ left: n.t * px }}
                    onClick={() => s.setModal('notes')}
                  />
                ))}
            </div>
            {rows.map((k) => (
              <div
                key={k}
                className={'lane ' + k + (dragOver === k ? ' over' : '')}
                data-track={k}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('application/framepath')) {
                    e.preventDefault()
                    over(k)
                  }
                }}
                onDragLeave={() => over('')}
                onDrop={(e) => {
                  over('')
                  const a = s.snap.assets.find(
                    (a) => a.id === e.dataTransfer.getData('application/framepath'),
                  )
                  if (a) {
                    e.preventDefault()
                    e.stopPropagation()
                    if (trackOk(k, a)) s.add(a, hit(e.clientX), k)
                    else s.toast('Choose a compatible track')
                  }
                }}
              >
                {p.clips
                  .map((c) => (draft?.id === c.id ? draft : c))
                  .filter((c) => c.track === k)
                  .map((c) => {
                    const a = s.snap.assets.find((a) => a.id === c.asset),
                      audio = k.startsWith('A')
                    return (
                      <div
                        key={c.id}
                        className={
                          'clip ' + (s.sel === c.id ? 'selected ' : '') + (draft?.id === c.id ? 'moving' : '')
                        }
                        style={{
                          left: c.at * px,
                          width: Math.max(3, c.length * px),
                          opacity: p.hidden.includes(k) ? 0.42 : 1,
                        }}
                        onPointerDown={(e) => grab(e, c, 'move')}
                        onDoubleClick={() => s.setPanel('Inspector')}
                        title={a?.name || c.text}
                      >
                        <div className="clipLabel">
                          {audio ? <AudioLines /> : a ? <Film /> : <Type />}
                          {a?.name || c.text}
                        </div>
                        {a && !audio && (
                          <div
                            className="strip"
                            style={{
                              backgroundImage: 'url(' + (a.sheet || a.thumb) + ')',
                              backgroundSize: a.sheet ? (a.duration / c.speed) * px + 'px 100%' : 'auto 100%',
                              backgroundPositionX: (-c.in / c.speed) * px,
                            }}
                          />
                        )}
                        {a?.audio && (
                          <Wave a={a} start={c.in / a.duration} length={(c.length * c.speed) / a.duration} />
                        )}
                        <i onPointerDown={(e) => grab(e, c, 'left')} />
                        <i onPointerDown={(e) => grab(e, c, 'right')} />
                      </div>
                    )
                  })}
              </div>
            ))}
            <div className="needle" style={{ left: Math.min(total - 1, t * px) }}>
              <span />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
export function Inspector() {
  const s = useStudio(),
    c = s.cut,
    a = s.snap.assets.find((a) => a.id === c?.asset)
  if (!c)
    return (
      <div className="empty">
        <SlidersHorizontal />
        <p>Select a timeline clip to adjust its timing, framing, and sound.</p>
      </div>
    )
  const patch = (v: Partial<Cut>) => s.modify(c.id, v)
  const maxLength = a && a.kind !== 'image' ? (a.duration - c.in) / c.speed : 86400
  return (
    <div className="inspector scroll pad" key={c.id}>
      <h3 className="ellipsis">{a?.name || 'Title'}</h3>
      <div className="fieldGrid">
        {[
          ['Start', 'at', 86400],
          ['Duration', 'length', maxLength],
          ...(a && a.kind !== 'image' ? [['Source in', 'in', a.duration - c.length * c.speed]] : []),
        ].map(([title, k, max]) => (
          <label key={k}>
            {title}
            <Field
              label={title}
              value={c[k as keyof Cut]}
              min={k === 'length' ? 0.04 : 0}
              max={max}
              step={0.01}
              onChange={(v) => patch({ [k]: v })}
            />
          </label>
        ))}
      </div>
      {a && a.kind !== 'image' && (
        <label className="row between">
          Speed
          <select
            value={c.speed}
            onChange={(e) =>
              patch({ speed: +e.target.value, length: round((c.length * c.speed) / +e.target.value) })
            }
          >
            {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map((x) => (
              <option key={x} value={x}>
                {x}×
              </option>
            ))}
          </select>
        </label>
      )}
      {c.track === 'T1' && (
        <>
          <textarea key={c.text} defaultValue={c.text} onBlur={(e) => patch({ text: e.target.value })} />
          <Color value={c.color} change={(color) => patch({ color })} />
          <Range
            label="Type size"
            min={8}
            max={260}
            value={c.size}
            step={1}
            onChange={(size) => patch({ size })}
          />
        </>
      )}
      {!c.track.startsWith('A') && (
        <div className="section">
          <h4>Transform</h4>
          {a && (
            <div className="row">
              <select value={c.fit} onChange={(e) => patch({ fit: e.target.value as any })}>
                <option value="cover">Fill frame</option>
                <option value="contain">Fit inside</option>
              </select>
              <select value={c.tone} onChange={(e) => patch({ tone: e.target.value as any })}>
                {['Original', 'Mono', 'Cool', 'Warm', 'Vivid'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </div>
          )}
          {['zoom', 'x', 'y', 'opacity'].map((k, i) => (
            <Range
              key={k}
              label={['Scale', 'Pan X', 'Pan Y', 'Opacity'][i]}
              value={c[k as keyof Cut]}
              min={[0.1, -1, -1, 0][i]}
              max={i === 0 ? 5 : 1}
              onChange={(v) => patch({ [k]: v })}
            />
          ))}
        </div>
      )}
      {a?.audio && (
        <div className="section">
          <h4>Audio</h4>
          <Range label="Volume" value={c.volume} min={0} max={1} onChange={(volume) => patch({ volume })} />
          <button
            className="subtle"
            onClick={() =>
              s.perform(async () => {
                s.setWorking('Creating captions…')
                try {
                  return (
                    await api('actions', {
                      ...s.stamp(),
                      label: 'Auto captions',
                      actions: [{ op: 'captions', id: c.id }],
                    })
                  ).snapshot
                } finally {
                  s.setWorking('')
                }
              })
            }
          >
            <Type /> Auto captions
          </button>
          <button
            className="subtle"
            onClick={async () => {
              s.setWorking('Finding pauses…')
              try {
                const spans = await api('silence', { media: a.id })
                const ranges = spans
                  .map(([l, r]) => [Math.max(l + 0.09, c.in), Math.min(r - 0.09, c.in + c.length * c.speed)])
                  .filter(([l, r]) => r - l > 0.15)
                if (!ranges.length) return s.toast('No pauses found')
                s.edit('Remove ' + ranges.length + ' pauses', (d) => {
                  for (const [l, r] of ranges.reverse())
                    removeRange(d, c.at + (l - c.in) / c.speed, c.at + (r - c.in) / c.speed)
                })
              } catch (e: any) {
                s.toast(e.message)
              } finally {
                s.setWorking('')
              }
            }}
          >
            <AudioWaveform /> Remove pauses
          </button>
        </div>
      )}
      <div className="section">
        <h4>Fades</h4>
        {['fadeIn', 'fadeOut'].map((k) => (
          <Range
            key={k}
            label={k === 'fadeIn' ? 'In' : 'Out'}
            min={0}
            max={c.length}
            unit="s"
            value={c[k as keyof Cut]}
            onChange={(v) => patch({ [k]: v })}
          />
        ))}
      </div>
      <button className="subtle" onClick={() => s.del(true)}>
        <Trash2 /> Ripple delete range
      </button>
    </div>
  )
}

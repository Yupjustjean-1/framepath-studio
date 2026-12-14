import { useRef, useState } from 'react'
import { Modal, Field, Button } from './ui'
import { api, fmt, useStudio } from './api'
import { makeClip, end, round, uid, Clip } from '../shared/model'
import { Sparkles, Plus, AudioLines, Play, LoaderCircle, Subtitles, ScanLine } from 'lucide-react'
export function Source() {
  const s = useStudio(),
    a = s.item!,
    player = useRef<HTMLVideoElement>(null)
  const [t, seek] = useState(0),
    [start, trimIn] = useState(0),
    [stop, trimOut] = useState(a.duration || 4),
    [transcript, words] = useState(a.transcript || []),
    [busy, set] = useState(''),
    [tab, view] = useState(a.kind === 'audio' ? 'Speech' : 'Shots'),
    [shots, detect] = useState<{ start: number; end: number }[]>([])
  const [sel, choose] = useState<number[]>([]),
    [query, search] = useState(''),
    [playRange, range] = useState(false)
  const rows = tab === 'Speech' ? transcript : shots
  async function process() {
    set(tab === 'Speech' ? 'Transcribing locally…' : 'Detecting shot changes…')
    try {
      if (tab === 'Speech') {
        const { transcript } = await api('transcribe', { media: a.id })
        words(transcript)
        if (!transcript.length) s.toast('No speech detected')
      } else detect(await api('scenes', { media: a.id }))
    } catch (e: any) {
      s.toast(e.message)
    } finally {
      set('')
    }
  }
  function cue(l: number, r: number) {
    trimIn(l)
    trimOut(r)
    if (player.current) {
      player.current.currentTime = l
      range(true)
      player.current.play().catch(() => {})
    }
  }
  const selected = sel
    .slice()
    .sort((a, b) => a - b)
    .map((i) => rows[i])
  function add(caption = false) {
    const track = a.kind === 'audio' ? 'A1' : 'V1'
    let cursor = Math.max(...s.p.clips.filter((c) => c.track === track).map(end), 0)
    const first = cursor,
      clips: any[] = []
    for (const seg of selected.length ? selected : [{ start, end: stop }]) {
      const c = makeClip(a, cursor, track)
      c.in = seg.start
      c.length = round(seg.end - seg.start)
      if (c.length < 0.025) continue
      clips.push(c)
      if (caption)
        for (const w of transcript) {
          const x = Math.max(seg.start, w.start),
            y = Math.min(seg.end, w.end)
          if (y - x < 0.04) continue
          clips.push(
            Clip.parse({
              id: uid(),
              track: 'T1',
              text: w.text,
              at: round(cursor + x - seg.start),
              length: round(y - x),
              size: s.p.ratio === '9:16' ? 26 : 44,
              y: 0.33,
            }),
          )
        }
      cursor += c.length
    }
    if (!clips.length) return s.toast('Choose a longer range')
    s.edit('Assemble ' + a.name, (d) => d.clips.push(...clips))
    s.setT(first)
    s.select(clips[0].id)
    s.setModal(null)
  }
  return (
    <Modal title={a.name} wide>
      <div className="sourceGrid">
        <section className="stack">
          <div className="sourceViewer">
            {a.kind === 'image' ? (
              <img src={a.src} />
            ) : (
              <video
                ref={player}
                src={a.src}
                controls
                playsInline
                onTimeUpdate={(e) => {
                  const v = e.currentTarget
                  seek(v.currentTime)
                  if (playRange && v.currentTime >= stop) {
                    v.pause()
                    range(false)
                  }
                }}
              />
            )}
          </div>
          {a.kind !== 'image' && (
            <>
              <div
                className="sourceStrip"
                onClick={(e) => {
                  const b = e.currentTarget.getBoundingClientRect()
                  const v = (a.duration * (e.clientX - b.left)) / b.width
                  if (player.current) player.current.currentTime = v
                  range(false)
                }}
              >
                {a.sheet && <img src={a.sheet} />}
                <div
                  style={{
                    left: (start / a.duration) * 100 + '%',
                    width: ((stop - start) / a.duration) * 100 + '%',
                  }}
                />
                <i style={{ left: (t / a.duration) * 100 + '%' }} />
              </div>
              <div className="row between">
                <span className="row">
                  <button className="subtle" onClick={() => trimIn(Math.min(stop - 0.04, t))}>
                    In
                  </button>
                  <Field
                    label="In point"
                    step={0.01}
                    min={0}
                    max={stop - 0.04}
                    value={+start.toFixed(3)}
                    onChange={trimIn}
                  />
                </span>
                <Button icon={Play} label="Preview range" click={() => cue(start, stop)} />
                <span className="row">
                  <Field
                    label="Out point"
                    min={start + 0.04}
                    max={a.duration}
                    value={+stop.toFixed(3)}
                    step={0.01}
                    onChange={trimOut}
                  />
                  <button
                    className="subtle"
                    onClick={() => trimOut(Math.min(a.duration, Math.max(start + 0.04, t)))}
                  >
                    Out
                  </button>
                </span>
              </div>
            </>
          )}
          <button className="primary" onClick={() => add()}>
            <Plus />
            {sel.length ? 'Append ' + sel.length + ' selections' : 'Append to timeline'}
          </button>
          {transcript.length > 0 && (
            <button className="subtle" onClick={() => add(true)}>
              <Subtitles /> Append with captions
            </button>
          )}
          <button
            className="subtle"
            onClick={() => {
              s.setPanel('Director')
              s.setModal(null)
              s.setRequest({ cmd: 'analyze', name: a.name })
            }}
          >
            <Sparkles /> Ask Director for a breakdown
          </button>
        </section>
        <section className="stack">
          <div className="segment">
            {['Shots', 'Speech'].map((x) => (
              <button
                key={x}
                className={tab === x ? 'on' : ''}
                disabled={!!busy || (x === 'Speech' ? !a.audio : a.kind !== 'video')}
                onClick={() => {
                  view(x)
                  choose([])
                  search('')
                }}
              >
                {x}
              </button>
            ))}
          </div>
          {!rows.length ? (
            <div className="empty">
              {tab === 'Speech' ? <AudioLines /> : <ScanLine />}
              <h3>{tab === 'Speech' ? 'Edit by transcript' : 'Shot detection'}</h3>
              <p>
                {a.kind === 'image'
                  ? 'Insert this still or ask Director to rebuild the composition.'
                  : tab === 'Speech'
                    ? 'Select spoken lines to build a new cut. Transcription runs on your Mac.'
                    : 'Find visual cuts, then choose which shots to keep.'}
              </p>
              {a.kind !== 'image' && (
                <button className="subtle" disabled={!!busy} onClick={process}>
                  {busy ? (
                    <>
                      <LoaderCircle className="spinner" />
                      {busy}
                    </>
                  ) : tab === 'Speech' ? (
                    'Transcribe'
                  ) : (
                    'Find shots'
                  )}
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="row between">
                {tab === 'Speech' && (
                  <input
                    className="grow"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                    placeholder="Search dialogue"
                  />
                )}
                <button onClick={() => choose(sel.length ? [] : rows.map((_, i) => i))}>
                  {sel.length ? 'Clear' : 'Select all'}
                </button>
              </div>
              <div className="scroll transcript">
                {rows.map((x, i) => {
                  const text = 'text' in x ? String(x.text) : 'Shot ' + (i + 1)
                  if (query && !text.toLowerCase().includes(query.toLowerCase())) return null
                  return (
                    <div className={'row ' + (t >= x.start && t < x.end ? 'current' : '')} key={i}>
                      <input
                        type="checkbox"
                        checked={sel.includes(i)}
                        onChange={() => choose(sel.includes(i) ? sel.filter((j) => j !== i) : [...sel, i])}
                      />
                      <button onClick={() => cue(x.start, x.end)}>
                        <span className="mono">
                          {fmt(x.start, s.p.fps).slice(3)} – {fmt(x.end, s.p.fps).slice(3)}
                        </span>
                        {text}
                      </button>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </section>
      </div>
    </Modal>
  )
}

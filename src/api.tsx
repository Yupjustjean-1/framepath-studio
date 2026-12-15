import { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react'
import type { Cut, Media, Edit, Snapshot } from './types'
import { duration, makeClip, uid, Clip, end, round, split, clamp, removeRange } from '../shared/model'
import { playbackTime } from '../shared/playback'
export type PlaybackClock = { current: { video: HTMLVideoElement; clip: Cut } | null }
export const fmt = (sec: number, fps = 24) => {
  const n = Math.round(Math.max(0, sec) * fps)
  return [Math.floor(n / (3600 * fps)), Math.floor(n / (60 * fps)) % 60, Math.floor(n / fps) % 60, n % fps]
    .map((x) => ('0' + x).slice(-2))
    .join(':')
}
export const short = (s: number) => Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2)
export async function api(route: string, body?: any, signal?: AbortSignal) {
  const form = body instanceof FormData
  const res = await fetch('/api/' + route, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-framepath': '1', ...(!form && body ? { 'Content-Type': 'application/json' } : {}) },
    body: form ? body : body ? JSON.stringify(body) : undefined,
    signal,
  })
  const result = await res.json()
  if (!res.ok) throw Error(result.error || 'Connection failed')
  return result
}
export type Mode = 'Edit' | 'Stage' | 'Generate'
type Dialog =
  | 'storage'
  | 'export'
  | 'versions'
  | 'settings'
  | 'projects'
  | 'phone'
  | 'help'
  | 'notes'
  | 'analysis'
  | 'location'
  | 'motion'
  | null
export function useController(initial: Snapshot) {
  const [snap, setSnap] = useState(initial),
    latest = useRef(initial)
  const [mode, setMode] = useState<Mode>('Edit'),
    [modal, setModal] = useState<Dialog>(() =>
      new URLSearchParams(location.search).get('connect') === 'higgsfield' ? 'settings' : null,
    ),
    [message, toast] = useState(''),
    [working, setWorking] = useState(''),
    [saving, setSaving] = useState(false)
  const [panel, setPanel] = useState<'Director' | 'Inspector'>('Director')
  const [sel, select] = useState(''),
    [media, choose] = useState(''),
    [t, setT] = useState(0),
    [playing, play] = useState(false),
    [st, setSt] = useState(0),
    [stagePlay, setStagePlay] = useState(false),
    [actor, pick] = useState(initial.doc.scene.actors[0]?.id || '')
  const [refs, setRefs] = useState<string[]>([]),
    [request, setRequest] = useState<any>(null)
  const playbackClock: PlaybackClock = useRef(null)
  const [fastPreview, setFastPreview] = useState(() => localStorage.getItem('framepath.preview') !== 'sync')
  const [bus, setBus] = useState<AudioContext | null>(null)
  useEffect(
    () => () => {
      if (bus && bus.state !== 'closed') void bus.close()
    },
    [bus],
  )
  useEffect(() => {
    if (!bus || playing) return
    const timer = setTimeout(() => {
      if (bus.state === 'running') void bus.suspend()
    }, 12000)
    return () => clearTimeout(timer)
  }, [bus, playing])
  function previewMode(fast: boolean) {
    play(false)
    setBus(null)
    setFastPreview(fast)
    localStorage.setItem('framepath.preview', fast ? 'fast' : 'sync')
  }
  function unlockAudio() {
    if (!fastPreview || !window.AudioContext) return
    const fallback = () => {
      setBus(null)
      setFastPreview(false)
      toast('Using synced playback because the fast audio output is unavailable.')
    }
    try {
      const audio = bus || new AudioContext({ latencyHint: 'interactive' })
      if (!bus) setBus(audio)
      if (audio.state !== 'running') audio.resume().catch(fallback)
    } catch {
      fallback()
    }
  }
  const queue = useRef(Promise.resolve()),
    pending = useRef(0)
  const p = snap.doc,
    cut = p.clips.find((c) => c.id === sel),
    item = snap.assets.find((a) => a.id === media)
  const accept = useCallback((s: Snapshot) => {
    if (s.id !== latest.current.id) {
      select('')
      choose('')
      setT(0)
      setSt(0)
      pick(s.doc.scene.actors[0]?.id || '')
      setRefs([])
      play(false)
      setStagePlay(false)
    }
    if (s.id === latest.current.id) {
      choose((v) => (s.assets.some((a) => a.id === v) ? v : ''))
      pick((v) => (s.doc.scene.actors.some((a) => a.id === v) ? v : s.doc.scene.actors[0]?.id || ''))
    }
    latest.current = s
    setSnap(s)
  }, [])
  useEffect(() => {
    let current = true
    api('draft')
      .then(({ draft }) => {
        if (current && draft) {
          setRequest({ cmd: 'generate', ...draft })
          switchMode('Generate')
        }
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [snap.id])
  useEffect(() => {
    const es = new EventSource('/api/events')
    es.onmessage = (e) => {
      const msg = JSON.parse(e.data)
      if (msg.cmd === 'ui') {
        if (msg.mode) switchMode(msg.mode)
        if (msg.seek != null) seek(msg.seek)
        if (msg.generate) {
          setRequest({ cmd: 'generate', ...msg.generate })
          switchMode('Generate')
        }
        if (msg.export) setModal('export')
        return
      }
      if (msg.cmd) {
        setRequest(msg)
        return
      }
      if (!pending.current && (msg.id !== latest.current.id || msg.rev !== latest.current.rev))
        api('state').then((s) => {
          if (!pending.current) accept(s)
        })
    }
    es.onopen = () => {
      if (!pending.current)
        api('state').then((s) => {
          if (!pending.current) accept(s)
        })
    }
    return () => es.close()
  }, [])
  useEffect(() => {
    if (message) {
      const id = setTimeout(() => toast(''), 4700)
      return () => clearTimeout(id)
    }
  }, [message])
  function stamp() {
    return { id: latest.current.id, rev: latest.current.rev }
  }
  function perform(fn: () => Promise<any>) {
    pending.current++
    setSaving(true)
    const task = queue.current.then(async () => {
      try {
        const s = await fn()
        if (s?.doc) accept(s)
      } catch (err: any) {
        toast(err.message)
        await api('state')
          .then(accept)
          .catch(() => toast('Studio is offline'))
      } finally {
        pending.current--
        if (!pending.current) setSaving(false)
      }
    })
    queue.current = task
    return task
  }
  const edit: Edit = (label, fn) =>
    perform(async () => {
      const doc = structuredClone(latest.current.doc)
      fn(doc)
      return api('save', { ...stamp(), label, doc })
    })
  function history(mode: string, revTo?: number) {
    play(false)
    setStagePlay(false)
    return perform(() => api('history', { ...stamp(), mode, revTo }))
  }
  function project(opts: any) {
    return perform(() => api('projects', { ...stamp(), ...opts }))
  }
  function seek(at: number) {
    setT(clamp(at, 0, duration(latest.current.doc)))
    play(false)
  }
  function switchMode(m: Mode) {
    play(false)
    setStagePlay(false)
    setMode(m)
  }
  function add(a: Media, at?: number, track?: string) {
    const target = track || (a.kind === 'audio' ? 'A1' : 'V1')
    const start = at ?? Math.max(0, ...p.clips.filter((c) => c.track === target).map(end))
    const c = makeClip(a, start, target)
    edit('Insert ' + a.name, (d) => {
      d.clips.push(c)
    })
    select(c.id)
    setT(start)
    play(false)
  }
  function title(text = 'Your title') {
    const c = Clip.parse({ id: uid(), track: 'T1', at: round(t), length: 3, text, size: 78 })
    edit('Add title', (d) => d.clips.push(c))
    select(c.id)
    setPanel('Inspector')
  }
  function modify(id: string, patch: Partial<Cut>, label = 'Adjust clip') {
    edit(label, (d) => {
      const c = d.clips.find((c) => c.id === id)
      if (c) Object.assign(c, patch)
    })
  }
  function cutAt() {
    const c =
      [...p.clips].reverse().find((c) => c.id === sel && c.at < t && end(c) > t) ||
      p.clips.find((c) => c.at < t && end(c) > t && c.track === 'V1')
    if (!c) {
      toast('Move inside a clip to split it.')
      return
    }
    play(false)
    edit('Split at ' + fmt(t, p.fps), (d) => {
      select(split(d, c.id, Math.round(t * p.fps) / p.fps))
    })
  }
  function del(ripple = false) {
    if (!cut) return
    play(false)
    edit(ripple ? 'Ripple delete' : 'Remove clip', (d) => {
      if (ripple) removeRange(d, cut.at, end(cut))
      else d.clips = d.clips.filter((c) => c.id !== cut.id)
    })
    select('')
  }
  function duplicate() {
    if (cut) {
      const c = { ...cut, id: uid(), at: Math.max(...p.clips.filter((x) => x.track === cut.track).map(end)) }
      edit('Duplicate clip', (d) => d.clips.push(c))
      select(c.id)
      setT(c.at)
    }
  }
  function upload(files: File[], append = false, origin = 'Import', reference = false) {
    return perform(async () => {
      try {
        for (const [i, file] of files.entries()) {
          setWorking('Importing ' + (i + 1) + ' / ' + files.length + ' • ' + file.name)
          const fd = new FormData()
          fd.set('file', file)
          fd.set('id', latest.current.id)
          fd.set('origin', origin)
          if (append) fd.set('append', 'yes')
          if (reference) fd.set('reference', 'yes')
          const s = await api('import', fd)
          accept(s)
          choose(s.added)
          if (append) {
            const c = s.doc.clips.at(-1)
            select(c.id)
            setT(c.at)
          }
        }
      } finally {
        setWorking('')
      }
    })
  }
  function reuse(opts: any) {
    return perform(async () => {
      setWorking('Reading Drive…')
      try {
        const s = await api('inbox', { ...stamp(), ...opts })
        choose(s.added)
        return s
      } finally {
        setWorking('')
      }
    })
  }
  function toggle() {
    if (mode === 'Stage') {
      if (st >= p.scene.duration) setSt(0)
      setStagePlay((x) => !x)
    }
    if (mode === 'Edit' && duration(p)) {
      if (playing) setT(Math.min(duration(p), playbackTime(playbackClock.current, t, 0)))
      else {
        unlockAudio()
        if (t >= duration(p)) setT(0)
      }
      play((x) => !x)
    }
  }
  useEffect(() => {
    if (!playing && !stagePlay) return
    let id = 0
    const start = performance.now(),
      len = stagePlay ? p.scene.duration : duration(p)
    let previous = start,
      cursor = t,
      painted = t
    function tick(now: number) {
      const sec = stagePlay
        ? Math.min(len, st + Math.max(0, now - start) / 1000)
        : Math.min(len, playbackTime(playbackClock.current, cursor, (now - previous) / 1000))
      previous = now
      cursor = sec
      // Video is composited by the browser. Update React at project cadence
      // and at every cut, including cuts between exact frame boundaries.
      if (stagePlay) setSt(sec)
      else if (
        sec >= len ||
        Math.floor(sec * p.fps) !== Math.floor(painted * p.fps) ||
        (playbackClock.current && sec >= end(playbackClock.current.clip))
      ) {
        painted = sec
        setT(sec)
      }
      if (sec >= len) {
        play(false)
        setStagePlay(false)
      } else id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [playing, stagePlay, p])
  useEffect(() => {
    if (t > duration(p)) setT(duration(p))
    if (st > p.scene.duration) setSt(p.scene.duration)
  }, [p])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setModal(null)
        return
      }
      const el = e.target as HTMLElement
      if (!modal && e.code === 'Space' && !e.altKey && el.matches('input.scrub')) {
        e.preventDefault()
        if (!e.repeat) toggle()
        return
      }
      if (modal || /INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable || e.altKey) return
      if (e.metaKey || e.ctrlKey) {
        if (e.key.toLowerCase() === 'z') {
          e.preventDefault()
          history(e.shiftKey ? 'redo' : 'undo')
        }
        if (e.key.toLowerCase() === 'd' && cut) {
          e.preventDefault()
          duplicate()
        }
        return
      }
      if (e.code === 'Space') {
        e.preventDefault()
        if (!e.repeat) toggle()
      }
      if (mode === 'Edit') {
        if (e.key.toLowerCase() === 's') cutAt()
        if (e.key === 'Backspace' || e.key === 'Delete') {
          e.preventDefault()
          del(e.shiftKey)
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          seek(t + ((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1)) / p.fps)
        }
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return {
    snap,
    p,
    saving,
    edit,
    stamp,
    perform,
    accept,
    queue,
    history,
    project,
    mode,
    switchMode,
    modal,
    setModal,
    message,
    toast,
    working,
    setWorking,
    sel,
    select,
    cut,
    media,
    choose,
    item,
    t,
    setT,
    playing,
    playbackClock,
    bus,
    fastPreview,
    previewMode,
    play,
    seek,
    toggle,
    st,
    setSt,
    stagePlay,
    setStagePlay,
    actor,
    pick,
    panel,
    setPanel,
    add,
    title,
    modify,
    cutAt,
    del,
    duplicate,
    upload,
    reuse,
    refs,
    setRefs,
    request,
    setRequest,
  }
}
export const Studio = createContext<ReturnType<typeof useController>>(null!)
export const useStudio = () => useContext(Studio)

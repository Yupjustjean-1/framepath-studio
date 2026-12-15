import { reviewWindow } from '../shared/review'
import { Go, goUrl } from './Go'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  CircleHelp,
  ChevronDown,
  CloudCheck,
  LoaderCircle,
  FolderOpen,
  History,
  Settings2,
  Smartphone,
  ArrowUpRight,
  ArrowUp,
  Copy,
  ArrowDownToLine,
  Plus,
  Clapperboard,
  Box,
  Sparkles,
  SlidersHorizontal,
  WandSparkles,
  Scissors,
  ScanLine,
  Film,
  Check,
  AudioWaveform,
  Square,
  Folder,
  ChevronRight,
  Camera,
  FileVideo,
} from 'lucide-react'
import { Studio, useStudio, useController, api, fmt, short } from './api'
import { Button, Field, Import, Modal, Thumb } from './ui'
import { Source } from './Source'
import { Bin, Timeline, Inspector, MonitorPanel, MonitorView } from './Editor'
import { StageCenter, StageLeft, StageInspector } from './Stage'
import { Generate, Connections } from './Generate'
import { duration, uid, frameSize } from '../shared/model'
import type { Snapshot, Media } from './types'
import '@fontsource-variable/inter/index.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './style.css'

import { lazy, Suspense } from 'react'
const Location = lazy(() => import('./Location'))
const Motion = lazy(() => import('./Motion'))
function Top() {
  const s = useStudio()
  return (
    <header className="top">
      <div className="row">
        <button className="brand" onClick={() => s.setModal('projects')}>
          <svg viewBox="0 0 32 32">
            <path d="M2 4H31L25 11H10V27L2 31ZM13 14H25L19 21H13Z" fill="currentColor" />
          </svg>
          Framepath
        </button>
        <div className="line" />
        <button className="name" onClick={() => s.setModal('projects')}>
          <span className="ellipsis">{s.p.name}</span>
          <ChevronDown />
        </button>
        <Button
          label={s.saving ? 'Saving' : 'Saved to studio folder'}
          icon={s.saving ? LoaderCircle : CloudCheck}
          cls={s.saving ? 'spin' : ''}
          click={() => s.setModal('storage')}
        />
      </div>
      <nav>
        {(
          [
            ['Edit', Clapperboard],
            ['Stage', Box],
            ['Generate', Sparkles],
          ] as const
        ).map(([m, I]) => (
          <button key={m} className={s.mode === m ? 'on' : ''} onClick={() => s.switchMode(m)}>
            <I />
            {m === 'Stage' ? '3D Stage' : m}
          </button>
        ))}
      </nav>
      <div className="row right">
        <Button icon={CircleHelp} label="Studio guide" click={() => s.setModal('help')} />
        <Button icon={History} label="Versions" click={() => s.setModal('versions')} />
        <Button icon={Settings2} label="Studio settings" click={() => s.setModal('settings')} />
        <button
          className="subtle phoneBtn"
          onClick={() => {
            s.switchMode('Stage')
            s.setModal('phone')
          }}
        >
          <Smartphone />
          <span>Phone</span>
        </button>
        <button className="primary" onClick={() => s.setModal('export')}>
          <ArrowUpRight /> Export
        </button>
      </div>
    </header>
  )
}
function Director() {
  const [assistant, chooseAssistant] = useState('ChatGPT')
  const [astra, setAstra] = useState({ ready: false, audio: false })
  const [listening, listen] = useState('')
  const [includeFrame, attachFrame] = useState(false)
  const s = useStudio(),
    [native, setNative] = useState(false),
    [input, write] = useState(''),
    [sending, send] = useState(false),
    [chat, add] = useState<any[]>([]),
    [auth, login] = useState('Checking…')
  const source = s.item ?? s.snap.assets.find((a) => a.id === s.cut?.asset)
  const excerpt = reviewWindow(source, s.cut, s.t)
  const stage = s.mode === 'Stage',
    list = useRef<HTMLDivElement>(null),
    ctrl = useRef<AbortController | null>(null)
  useEffect(() => {
    api('guide')
      .then((g) => setNative(!!g.nativeDirector))
      .catch(() => setNative(false))
    api('auth')
      .then((a) => {
        login(a.label)
        setAstra({ ready: a.model === 'gpt-6.3-astra', audio: !!a.audio })
      })
      .catch(() => login('Connect AI'))
  }, [s.modal])
  useEffect(() => {
    listen('')
  }, [source?.id, s.sel, s.mode, assistant, s.snap.id])
  useEffect(() => {
    add([])
    attachFrame(false)
    write('')
  }, [s.snap.id])
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [chat, sending, s.panel])
  useEffect(() => {
    if (s.request?.cmd === 'analyze') {
      s.setRequest(null)
      if (assistant !== 'ChatGPT') {
        s.toast('Select ChatGPT to analyze video frames in the editor.')
        return
      }
      submit(
        'Review the selected source ' +
          s.request.name +
          ' shot by shot. Give time ranges, framing, camera movement and editing recommendations without changing the timeline.',
      )
    }
  }, [s.request])
  async function submit(prompt = input) {
    if (!prompt.trim() || sending) return
    const loc = prompt.trim().match(/^\/(location|location-image|location-build)(?:\s+([\s\S]*))?$/i)
    if (assistant === 'ChatGPT' && loc) {
      s.setRequest({
        cmd: 'location',
        mode:
          loc[1].toLowerCase() === 'location-image'
            ? 'stage'
            : loc[1].toLowerCase() === 'location-build'
              ? 'photo'
              : 'brief',
        prompt: loc[2] || '',
      })
      s.setModal('location')
      write('')
      return
    }
    await s.queue.current
    if (assistant !== 'ChatGPT') {
      const { id, rev } = s.stamp()
      const brief = [
        'Framepath • ' + assistant,
        id + '@' + rev,
        'Use the framepath-control skill from this Framepath project. Use only ./scripts/framepath for edits. Read state and stop if the stamp differs from ' +
          id +
          '@' +
          rev +
          '. Preview first, apply the requested edits as one batch, verify, and report the revision. No paid generation or uploads.',
        'Context ' +
          JSON.stringify({
            mode: s.mode,
            selected: s.sel,
            media: s.media,
            actor: s.actor,
            at: stage ? s.st : s.t,
          }),
        'Request: ' + prompt.trim().slice(0, 8000),
      ].join('\n')
      try {
        await navigator.clipboard.writeText(brief)
        const opened =
          native &&
          (await api('launch-director', { id, rev })
            .then((v) => v.opened)
            .catch(() => false))
        add((old) => [
          ...old,
          { from: 'You', text: prompt },
          {
            from: 'Framepath',
            text:
              (opened
                ? 'Review the brief in Terminal and press Y to open '
                : 'Brief copied. Double-click Open Director.command in the Framepath folder. Review your request in Terminal and press Y to open ') +
              assistant +
              '. Changes appear here automatically.',
          },
        ])
        write('')
      } catch {
        s.toast('Clipboard unavailable. Allow clipboard access in this browser.')
      }
      return
    }
    if (/^\/animate\b/i.test(prompt))
      prompt =
        'Build a timed storyboard in the current project. Add short beat notes and readable titles using the actual shot boundaries. Preserve existing footage and the last legible frame. Let motion support one idea at a time. Do not generate external media. ' +
        prompt
    if (/^\/tweak\b/i.test(prompt))
      prompt =
        'Make a targeted revision at the specified time. Keep all other elements, framing and timing unchanged. If unclear ask for the exact element. ' +
        prompt
    send(true)
    listen('')
    write('')
    s.play(false)
    s.setStagePlay(false)
    const ac = (ctrl.current = new AbortController())
    add((old) => [...old, { from: 'You', text: prompt }])
    try {
      const result = await api(
        'direct',
        {
          ...s.stamp(),
          prompt,
          mode: s.mode,
          selected: s.sel,
          media: s.media,
          at: stage ? s.st : s.t,
          actor: s.actor,
          listen: !stage && astra.audio && listening && listening === source?.id ? listening : undefined,
          includeFrame: includeFrame && (stage || duration(s.p) > 0),
          chat: chat.slice(-6),
        },
        ac.signal,
      )
      if (result.snapshot) s.accept(result.snapshot)
      if (result.mode && result.mode !== s.mode) s.switchMode(result.mode)
      if (result.seek != null) s.seek(result.seek)
      if (result.motion) {
        s.setRequest({ cmd: 'card', ...result.motion })
        s.setModal('motion')
      }
      if (result.location) {
        s.setRequest({ cmd: 'location', ...result.location })
        s.setModal('location')
      }
      if (result.generate) {
        s.setRequest({ cmd: 'generate', ...result.generate })
        s.switchMode('Generate')
      }
      if (result.export) s.setModal('export')
      add((old) => [
        ...old,
        {
          from: result.model === 'gpt-6.3-astra' ? 'Director · Astra 6.3' : 'Director',
          text: result.message,
          rev: result.snapshot?.rev,
        },
      ])
    } catch (e: any) {
      add((old) => [
        ...old,
        { from: 'Director', text: ac.signal.aborted ? 'Stopped.' : e.message, error: true },
      ])
    } finally {
      send(false)
      ctrl.current = null
    }
  }
  const actions = stage
    ? [
        ...(assistant === 'ChatGPT'
          ? [
              [Sparkles, 'Create a location', '/location'],
              [Camera, 'Stage to location image', '/location-image'],
            ]
          : []),
        [
          Box,
          'Block from references',
          'Build the scene in 3D from the attached reference images. Match the composition and camera.',
        ],
        [
          Camera,
          'Plan camera angles',
          'Create three distinct camera setups for this scene, save each to the shots board and keep the best as the current shot.',
        ],
        [Film, 'Add movement', 'Animate the lead character and create a motivated tracking shot.'],
      ]
    : [
        [
          Scissors,
          'Make a rough cut',
          'Review my footage and build a strong rough cut. Choose the best moments and tighten pacing.',
        ],
        ...(assistant === 'ChatGPT'
          ? [
              [
                Sparkles,
                'Create a motion graphic',
                'Prepare an editable three-step motion graphic that explains the project. Only use details available in the project.',
              ],
            ]
          : []),
        [AudioWaveform, 'Remove pauses', 'Remove long pauses from the dialogue.'],
        [
          ScanLine,
          'Analyze footage',
          'Break down the current footage shot by shot. Suggest edits without changing the timeline.',
        ],
      ]
  return (
    <aside className="director pane">
      <div className="tabs">
        <button className={s.panel === 'Director' ? 'sel' : ''} onClick={() => s.setPanel('Director')}>
          <Sparkles /> Director
        </button>
        <button className={s.panel === 'Inspector' ? 'sel' : ''} onClick={() => s.setPanel('Inspector')}>
          <SlidersHorizontal /> Inspector
        </button>
      </div>
      {s.panel === 'Inspector' ? (
        stage ? (
          <StageInspector />
        ) : (
          <Inspector />
        )
      ) : (
        <>
          <div ref={list} className="scroll grow chat">
            {!chat.length && (
              <>
                <div className="aiGlyph">
                  <WandSparkles />
                </div>
                <h2>{stage ? 'Direct the scene' : 'What’s the cut?'}</h2>
                <p>
                  {stage
                    ? 'Describe the space, blocking, or camera move. Attach a reference to guide the shot.'
                    : 'Describe an edit or start with a suggestion. Every change can be undone.'}
                </p>
                <div className="prompts">
                  {actions.map(([I, label, prompt]: any) => (
                    <button onClick={() => submit(prompt)} key={label}>
                      <I />
                      {label}
                      <span className="spacer" />
                      <ChevronRight />
                    </button>
                  ))}
                </div>
              </>
            )}
            {chat.map((m, i) => (
              <div className={'bubble ' + (m.error ? 'err' : '')} key={i}>
                <strong>{m.from}</strong>
                <div>{m.text}</div>
                {m.rev && (
                  <button onClick={() => s.setModal('versions')}>
                    <History /> Version {m.rev}
                  </button>
                )}
              </div>
            ))}
            {sending && (
              <p className="row">
                <LoaderCircle className="spinner" /> Reviewing your {stage ? 'scene' : 'sequence'}…
              </p>
            )}
          </div>
          <div className="composer">
            {assistant === 'ChatGPT' && astra.ready && (
              <div className="context">GPT-6.3 Astra · Recommended</div>
            )}
            {assistant === 'ChatGPT' && astra.audio && !stage && excerpt && source && (
              <label
                className="context row"
                title={
                  'One request only. Send source audio and, for video, 24 matched frames of ' +
                  source.name +
                  ' to ChatGPT.'
                }
              >
                <input
                  type="checkbox"
                  style={{ width: 14, height: 14, flexShrink: 0 }}
                  checked={listening === source.id}
                  disabled={sending}
                  onChange={(e) => listen(e.target.checked ? source.id : '')}
                />
                <span>
                  Attach audio{source.kind === 'video' ? ' + frames' : ''} · {excerpt.start.toFixed(1)}–
                  {(excerpt.start + excerpt.length).toFixed(1)}s
                </span>
              </label>
            )}
            {assistant !== 'ChatGPT' && (
              <div className="context">
                {native
                  ? 'Review the brief in Terminal before sending.'
                  : 'Copy your brief, then launch Open Director.command on this Mac.'}{' '}
                Text and project details only.
              </div>
            )}
            {(stage ? s.p.scene.references.length > 0 : s.item || s.cut) && (
              <div className="context ellipsis">
                {stage
                  ? s.p.scene.references.length +
                    (s.p.scene.references.length === 1 ? ' image reference' : ' image references')
                  : s.item?.name || s.cut?.text || s.snap.assets.find((a) => a.id === s.cut?.asset)?.name}
              </div>
            )}
            {includeFrame && (
              <div className="context ellipsis">
                {stage ? 'Stage camera' : 'Program'} at {fmt(stage ? s.st : s.t, s.p.fps)} attached
              </div>
            )}
            <textarea
              placeholder={stage ? 'Describe a shot…' : 'Ask Director to edit…'}
              rows={2}
              value={input}
              onChange={(e) => write(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  submit()
                }
              }}
            />
            <div className="row">
              <Import reference={stage} cls="square">
                <Plus />
              </Import>
              {assistant === 'ChatGPT' && (
                <Button
                  icon={Camera}
                  active={includeFrame}
                  label="Include current frame"
                  disabled={!stage && !duration(s.p)}
                  click={() => attachFrame(!includeFrame)}
                />
              )}
              <select
                aria-label="Director assistant"
                title={assistant === 'ChatGPT' ? auth : 'Opens in the native Mac assistant'}
                style={{ minWidth: 0, maxWidth: '48%', fontSize: 12 }}
                value={assistant}
                disabled={sending}
                onChange={(e) => {
                  chooseAssistant(e.target.value)
                  attachFrame(false)
                }}
              >
                <option>ChatGPT</option>
                <option>Claude Code</option>
                <option>Gemini</option>
              </select>
              {assistant === 'ChatGPT' && (
                <button
                  className="auth"
                  aria-label={'Account settings · ' + auth}
                  title={auth}
                  onClick={() => s.setModal('settings')}
                >
                  <i />
                </button>
              )}
              <span className="spacer" />
              <Button
                icon={sending ? Square : assistant === 'ChatGPT' || native ? ArrowUp : Copy}
                label={
                  sending
                    ? 'Stop request'
                    : assistant === 'ChatGPT'
                      ? 'Send to Director'
                      : native
                        ? 'Open ' + assistant
                        : 'Copy brief for ' + assistant
                }
                cls="primary send"
                disabled={!sending && !input.trim()}
                click={() => (sending ? ctrl.current?.abort() : submit())}
              />
            </div>
          </div>
        </>
      )}
    </aside>
  )
}
function Storage() {
  const s = useStudio(),
    [data, set] = useState<any>(null)
  useEffect(() => {
    api('storage')
      .then(set)
      .catch((e) => s.toast(e.message))
  }, [])
  return (
    <Modal title="Drive library" wide>
      <div className="row between">
        <div>
          <h3>
            <span className="driveLogo" />
            {data?.name || 'Studio storage'}
          </h3>
          <p>
            {data?.cloud ? 'Google Drive for desktop' : 'Local workspace'} ·{' '}
            {data?.online ? 'Folder available' : 'Checking…'}
          </p>
        </div>
        <button className="subtle" onClick={() => api('reveal', { folder: '' })}>
          <FolderOpen /> Open folder
        </button>
      </div>
      <Go library={data?.library || []} />
      <div className="section">
        <div className="row between">
          <h4>Inbox</h4>
          <button onClick={() => api('reveal', { folder: 'Inbox' })}>
            <Folder /> Open Inbox
          </button>
        </div>
        <p>
          Put files in Inbox to edit them directly from Drive. Keep linked files there while a project uses
          them.
        </p>
        {data?.inbox.map((file) => (
          <button
            className="listItem"
            key={file}
            onClick={() => {
              s.reuse({ file })
              s.setModal(null)
            }}
          >
            <FileVideo />
            {file}
            <span className="spacer" />
            <Plus />
          </button>
        ))}
      </div>
      <div className="section">
        <h4>All studio media</h4>
        <div className="libraryGrid">
          {data?.library.map((a: Media) => (
            <button
              key={a.id}
              onClick={() => {
                s.reuse({ media: a.id })
                s.setModal(null)
              }}
            >
              <div className="thumb">
                <Thumb a={a} />
              </div>
              <span className="ellipsis">{a.name}</span>
              {s.p.media.includes(a.id) ? <Check /> : <Plus />}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  )
}
function Versions() {
  const s = useStudio(),
    [doc, set] = useState(s.p),
    [assets, showAssets] = useState(s.snap.assets),
    [rev, change] = useState(s.snap.rev),
    [at, seek] = useState(s.t)
  return (
    <Modal title="Version history" wide>
      <div className="versionGrid">
        <div>
          <div className="viewer">
            <MonitorView assets={assets} doc={doc} time={at} playing={false} />
          </div>
          <input
            className="full"
            type="range"
            min={0}
            max={duration(doc)}
            step={0.01}
            value={at}
            onChange={(e) => seek(+e.target.value)}
          />
          <div className="row between">
            <span className="mono">
              v{rev} · {fmt(at, doc.fps)}
            </span>
            <button
              disabled={rev === s.snap.rev}
              className="primary"
              onClick={() => {
                s.history('restore', rev)
                s.setModal(null)
              }}
            >
              Restore version
            </button>
          </div>
        </div>
        <div className="scroll">
          {[...s.snap.history, { rev: 0, label: 'Original', at: '' }].map((h) => (
            <button
              className={'history ' + (h.rev === rev ? 'active' : '')}
              key={h.rev}
              onClick={async () => {
                const { doc, assets } = await api('version/' + h.rev + '?assets=1')
                showAssets(assets)
                set(doc)
                change(h.rev)
                seek(Math.min(at, duration(doc)))
              }}
            >
              <b>v{h.rev}</b>
              <div>
                {h.label}
                <small>{h.at && new Date(h.at).toLocaleString()}</small>
              </div>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  )
}
function Guide() {
  const s = useStudio()
  return (
    <Modal title="A first cut in Framepath">
      <div className="stack">
        <h3>1 · Start with a copy</h3>
        <p>
          Press Space to preview. Click the project name to duplicate a demo or start a new project. Every
          edit saves to your studio folder. Use Versions to step back.
        </p>
        <button className="subtle" onClick={() => s.setModal('projects')}>
          Open projects <ChevronRight />
        </button>
        <div className="section">
          <h3>2 · Edit your footage</h3>
          <p>
            Drop a video on Edit. Or put it in Drive’s Inbox and link it from the library. Double-click media
            to append it. Select a clip, press S to split, or double-click for Inspector. Select a source and
            open Source for shots or speech.
          </p>
          <p>
            Try asking Director “Cut this into a 15-second opener. Keep the best line and add captions.”
            Director receives sampled frames and project context. For sound, select a clip and check Attach
            audio for one request.
          </p>
        </div>
        <div className="section">
          <h3>3 · Direct a shot</h3>
          <p>
            Use Location studio to turn a brief or a three-quarter image into an editable set. Use 3D → Image
            to light the set differently without moving your filming camera. Director shortcuts are /location,
            /location-build and /location-image.
          </p>
          <p>
            In 3D Stage, add an image under References. Ask Director “Rebuild this composition and save a wide
            angle and a close-up.” Switch to Orbit to move objects, or Camera to frame a shot. Save camera
            keys at different times. Phone records a handheld take.
          </p>
          <p>
            To timeline renders one shot. Shots → Board to timeline appends all saved angles. You can also ask
            Director to render a shot and add it to the edit.
          </p>
        </div>
        <div className="section">
          <h3>4 · Finish the film</h3>
          <p>
            In Generate, Director 3D uses your ChatGPT session to design an editable shot and renders it on
            this Mac. Keep stage camera preserves your recorded movement. For generative video, choose
            Higgsfield, Kie.ai or Google CLI. Add a Frame or Shot and review the prompt and cost before
            confirming. For Google Flow, copy the prompt, generate in Flow and import the downloaded result
            here. Use Replace cut to preserve the timing of a selected video clip. Export writes an MP4 to
            Drive.
          </p>
        </div>
        <button className="subtle" onClick={() => s.setModal('settings')}>
          Connections and shortcuts <ChevronRight />
        </button>
      </div>
    </Modal>
  )
}
function Projects() {
  const s = useStudio(),
    [name, set] = useState('')
  return (
    <Modal title="Projects">
      <label className="stack">
        Current project
        <Field
          type="text"
          label="Project name"
          value={s.p.name}
          onChange={(name) => s.edit('Rename project', (d) => (d.name = name))}
        />
      </label>
      <div className="section">
        {s.snap.projects.map((p) => (
          <button
            className="listItem"
            key={p.id}
            onClick={() => {
              s.project({ target: p.id })
              s.setModal(null)
            }}
          >
            <Film />
            {p.name}
            <span className="spacer" />
            {p.id === s.snap.id && <Check />}
          </button>
        ))}
      </div>
      <div className="section stack">
        <input value={name} placeholder="New project name" onChange={(e) => set(e.target.value)} />
        <div className="row">
          <button
            className="subtle"
            onClick={() => {
              s.project({ name: name.trim() || s.p.name + ' copy', copy: true })
              s.setModal(null)
            }}
          >
            Duplicate current
          </button>
          <button
            className="primary grow"
            onClick={() => {
              s.project({ name: name.trim() || 'Untitled film' })
              s.setModal(null)
              s.switchMode('Edit')
            }}
          >
            <Plus /> New project
          </button>
        </div>
      </div>
    </Modal>
  )
}
function Notes() {
  const s = useStudio(),
    [text, set] = useState('')
  return (
    <Modal title="Review notes">
      <p>Notes stay with this project. Ask Director to address open notes when you’re ready.</p>
      <textarea
        rows={4}
        placeholder="Leave a note at the playhead…"
        value={text}
        onChange={(e) => set(e.target.value)}
      />
      <button
        className="primary full"
        disabled={!text.trim()}
        onClick={() => {
          const note = { id: uid(), text, t: s.t, done: false }
          s.edit('Add review note', (p) => p.notes.push(note))
          set('')
        }}
      >
        Add at {fmt(s.t, s.p.fps)}
      </button>
      {s.p.notes.map((n, i) => (
        <div className="section row" key={n.id}>
          <input
            type="checkbox"
            checked={n.done}
            onChange={() => s.edit('Resolve note', (p) => (p.notes[i].done = !n.done))}
          />
          <button
            className="mono"
            onClick={() => {
              s.seek(n.t)
              s.setModal(null)
            }}
          >
            {short(n.t)}
          </button>
          <span className="grow">{n.text}</span>
        </div>
      ))}
    </Modal>
  )
}
function Export() {
  const s = useStudio(),
    [res, quality] = useState(720),
    [mode, method] = useState('auto'),
    [job, set] = useState<any>(null)
  const busy = job?.status === 'rendering'
  useEffect(() => {
    api('export')
      .then((j) => {
        if (j.id) set((current: any) => current || j)
      })
      .catch(() => {})
  }, [])
  useEffect(() => {
    if (!busy) return
    const id = setInterval(
      () =>
        api('export/' + job.id)
          .then(set)
          .catch((e) => set({ error: e.message })),
      550,
    )
    return () => clearInterval(id)
  }, [busy, job?.id])
  async function start() {
    try {
      const j = await api('export', { ...s.stamp(), res, mode })
      set({ ...j, status: 'rendering', progress: 0 })
    } catch (e: any) {
      s.toast(e.message)
    }
  }
  return (
    <Modal title="Export film">
      <div className="stack">
        <div className="viewer mini">
          <MonitorView doc={s.p} time={s.t} playing={false} assets={s.snap.assets} />
        </div>
        <h3>{s.p.name}</h3>
        <p className="mono">
          {frameSize(s.p.ratio, res).join(' × ')} · {s.p.fps} fps · {fmt(duration(s.p), s.p.fps)} · MP4
        </p>
        {!job?.result && (
          <>
            <label className="row between">
              Resolution
              <select disabled={busy} value={res} onChange={(e) => quality(+e.target.value)}>
                {[360, 720, 1080, 2160].map((v) => (
                  <option key={v} value={v}>
                    {v}p
                  </option>
                ))}
              </select>
            </label>
            <label className="row between">
              Engine
              <select disabled={busy} value={mode} onChange={(e) => method(e.target.value)}>
                <option value="auto">Rush · automatic</option>
                <option value="hardware">Hardware first</option>
                <option value="software">Software H.264</option>
              </select>
            </label>
            <p>
              Saved to Framepath Studio / Exports. Rush copies compatible cuts directly and renders layered
              edits with acceleration when available.
            </p>
          </>
        )}
        {job?.error && <p className="error">{job.error}</p>}
        {busy ? (
          <>
            <progress className="full" value={job.progress} max={1} />
            <button onClick={() => api('export/' + job.id + '/cancel', {})}>Cancel export</button>
          </>
        ) : job?.result ? (
          <>
            <h3>
              <Check /> Saved in {job.result.seconds.toFixed(2)}s · {job.result.speed.toFixed(1)}× playback
            </h3>
            <p>
              {job.result.engine} · {job.result.file}
            </p>
            {job.result.partial && (
              <p className="mono">
                {job.result.partial.copied} frames copied · {job.result.partial.rendered} rendered ·{' '}
                {job.result.partial.cached} reused
                {job.result.partial.audioReused ? ' · Soundtrack reused' : ''}
              </p>
            )}
            <div className="row">
              <a className="subtle button" href={job.result.url} target="_blank">
                Play film
              </a>
              {goUrl && <a className="button subtle" href={goUrl} target="_blank" rel="noreferrer">
                Open Go
              </a>}
              <button className="primary grow" onClick={() => api('reveal', { folder: 'Exports' })}>
                <Folder /> Show exports
              </button>
            </div>
          </>
        ) : (
          <button className="primary" disabled={!duration(s.p) || s.saving} onClick={start}>
            <ArrowDownToLine /> Export to Drive
          </button>
        )}
      </div>
    </Modal>
  )
}
function App({ initial }: { initial: Snapshot }) {
  const s = useController(initial)
  const [drop, set] = useState(false)
  useEffect(() => {
    const before = (event: BeforeUnloadEvent) => {
      if (s.saving || s.working) {
        event.preventDefault()
        event.returnValue = true
      }
    }
    window.addEventListener('beforeunload', before)
    return () => window.removeEventListener('beforeunload', before)
  }, [s.saving, s.working])
  return (
    <Studio.Provider value={s}>
      <main
        className={'app ' + s.mode}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault()
            set(true)
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) set(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          set(false)
          if (e.dataTransfer.files.length)
            s.upload(Array.from(e.dataTransfer.files), s.mode === 'Edit', 'Import', s.mode === 'Stage')
        }}
      >
        <Top />
        {s.mode === 'Generate' ? (
          <Generate key={s.snap.id} />
        ) : (
          <div className="workspace">
            {s.mode === 'Edit' ? (
              <>
                <Bin />
                <MonitorPanel />
              </>
            ) : (
              <>
                <StageLeft />
                <StageCenter key={s.snap.id} />
              </>
            )}
            <Director />
          </div>
        )}
        {s.mode === 'Edit' && <Timeline />}
        {s.modal === 'location' && (
          <Suspense fallback={null}>
            <Location key={s.snap.id} />
          </Suspense>
        )}
        {s.modal === 'motion' && (
          <Suspense fallback={null}>
            <Motion />
          </Suspense>
        )}
        {s.modal === 'help' && <Guide />}
        {s.modal === 'settings' && <Connections />}
        {s.modal === 'projects' && <Projects />}
        {s.modal === 'export' && <Export />}
        {s.modal === 'notes' && <Notes />}
        {s.modal === 'versions' && <Versions />}
        {s.modal === 'storage' && <Storage />}
        {s.modal === 'analysis' && s.item && <Source key={s.item.id} />}
        {drop && (
          <div className="drop">
            Drop to import into {s.mode === 'Stage' ? 'scene references' : 'your project'}
          </div>
        )}
        {(s.working || s.message) && (
          <div className="toast" role="status">
            {s.working && <LoaderCircle className="spinner" />}
            {s.working || s.message}
          </div>
        )}
      </main>
    </Studio.Provider>
  )
}
import { renderScene } from './render'
import { flushSync } from 'react-dom'
if (location.search === '?worker=preview') {
  const el = document.getElementById('root')!
  const root = createRoot(el)
  let last = ''
  ;(window as any).previewWorker = async ({ source, shot, t, id, rev }) => {
    const current: Snapshot = await api('state')
    if (current.id !== id || current.rev !== rev) throw Error('Stale preview request')
    const doc = current.doc
    if (source === 'stage') {
      if (shot != null) doc.scene = doc.shots[shot]
      const blob = await renderScene(doc, t, 450, () => {})
      if (last) URL.revokeObjectURL(last)
      last = URL.createObjectURL(blob)
      flushSync(() =>
        root.render(<img style={{ display: 'block', width: '100vw', height: '100vh' }} src={last} />),
      )
      await el.querySelector('img')!.decode()
    } else {
      flushSync(() =>
        root.render(
          <div key={t} className="viewer" style={{ position: 'fixed', inset: 0 }}>
            <MonitorView doc={doc} assets={current.assets} time={t} playing={false} />
          </div>,
        ),
      )
      await Promise.all([...el.querySelectorAll('img')].map((i) => i.decode()))
      const deadline = performance.now() + 12000
      const videos = [...el.querySelectorAll('video')].filter((v) => v.style.display !== 'none')
      while (videos.some((v) => v.readyState < 2 || v.seeking)) {
        if (videos.some((v) => v.error) || performance.now() > deadline)
          throw Error('Could not decode timeline preview')
        await new Promise((resolve) => setTimeout(resolve, 24))
      }
      await document.fonts.ready
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  }
} else if (location.search === '?worker=stage') {
  ;(window as any).renderWorker = async ({ stillAt, resolution, append, expected }) => {
    const { id, rev, doc } = await api('state')
    if (expected?.id !== id || expected?.rev !== rev) throw Error('Project changed before render')
    const blob = await renderScene(doc, stillAt, resolution, () => {})
    const fd = new FormData()
    fd.set('file', blob, doc.scene.name + (stillAt == null ? '.mp4' : '.png'))
    fd.set('id', id)
    fd.set('origin', 'Stage')
    fd.set('rev', String(rev))
    if (append) fd.set('append', 'yes')
    const s = await api('import', fd)
    return { id, rev: s.rev, media: s.added, append }
  }
} else {
  const root = createRoot(document.getElementById('root')!)
  api('state')
    .then((initial) => root.render(<App initial={initial} />))
    .catch((err) => root.render(<div className="empty">{err.message}</div>))
}

import { google, onStudio, GoogleStatus, FlowTransfer } from './GoogleMedia'
import { useRef, useState, useEffect } from 'react'
import { Modal, Button, Thumb, Import, Range } from './ui'
import { useStudio, api } from './api'
import { renderScene } from './render'
import {
  Sparkles,
  Clapperboard,
  Box,
  Settings2,
  ArrowUpRight,
  Image as Picture,
  Video,
  Camera,
  Clipboard,
  Plus,
  CloudCheck,
  X,
  LoaderCircle,
  RefreshCw,
  Film,
} from 'lucide-react'

export function Connections() {
  const s = useStudio(),
    [auth, set] = useState<any>(),
    [key, write] = useState(''),
    [kie, ready] = useState(false),
    [mcp, config] = useState(''),
    [hf, status] = useState(''),
    [waiting, wait] = useState(false),
    [direct, linked] = useState(false),
    [linking, checking] = useState(false)
  useEffect(() => {
    api('auth')
      .then(set)
      .catch((e) => status(e.message))
    api('providers').then((r) => {
      ready(r.kie)
      linked(r.direct)
    })
    api('guide').then((r) => config(JSON.stringify(r.config, null, 2)))
  }, [])
  useEffect(() => {
    if (waiting) {
      const id = setInterval(
        () =>
          api('auth').then((r) => {
            set(r)
            if (r.connected) wait(false)
          }),
        3000,
      )
      return () => clearInterval(id)
    }
  }, [waiting])
  useEffect(() => {
    if (!linking) return
    const timer = setInterval(
      () =>
        api('providers').then((r) => {
          if (r.direct) {
            linked(true)
            checking(false)
            status('Signed in to Higgsfield')
          }
        }),
      2000,
    )
    const end = setTimeout(() => checking(false), 300000)
    return () => {
      clearInterval(timer)
      clearTimeout(end)
    }
  }, [linking])
  async function signIn() {
    if (direct) {
      await api('higgs/disconnect', {})
      linked(false)
      status('Direct session cleared')
      return
    }
    const w = window.open('about:blank', '_blank')
    if (w) w.opener = null
    try {
      status('Connecting…')
      const { url } = await api('higgs/login', {})
      if (!w) throw Error('Allow pop-ups for Framepath and try again.')
      w.location.href = url
      checking(true)
      status('Complete sign-in in the new tab.')
    } catch (e: any) {
      w?.close()
      status(e.message)
    }
  }
  return (
    <Modal title="Studio settings">
      <div className="row between">
        <h3>Project format</h3>
        <select
          aria-label="Frame rate"
          value={s.p.fps}
          onChange={(e) => {
            const fps = Number(e.target.value)
            s.edit('Project frame rate', (p) => (p.fps = fps as any))
          }}
        >
          {[24, 25, 30, 60].map((x) => (
            <option key={x} value={x}>
              {x} fps
            </option>
          ))}
        </select>
      </div>
      <div className="section">
        <h3>Director · ChatGPT</h3>
        <p>
          <strong>Recommended · GPT-6.3 Astra</strong>{' '}
          {auth?.model === 'gpt-6.3-astra'
            ? 'Selected automatically.'
            : 'Uses your Codex default when Astra is unavailable.'}
        </p>
        <p>
          Uses the Codex app’s OAuth session. Director sends your prompt, project details, relevant frames,
          and available transcript to ChatGPT for each request. Attach audio sends up to 12 seconds of the
          selected source with matching video frames for one request.
        </p>
        {auth?.connected && auth.label.includes('ChatGPT') ? (
          <h3 className="lime">
            <CloudCheck /> Signed in with ChatGPT
          </h3>
        ) : (
          <button
            className="subtle"
            onClick={async () => {
              const w = window.open('about:blank', '_blank')
              if (w) w.opener = null
              try {
                if (!w) throw Error('Allow pop-ups for Framepath.')
                const r = await api('login', {})
                w.location.href = r.url
                wait(true)
              } catch (e: any) {
                w?.close()
                s.toast(e.message)
              }
            }}
          >
            {waiting ? 'Waiting for sign-in…' : 'Sign in with ChatGPT'}
            <ArrowUpRight />
          </button>
        )}
      </div>
      <div className="section">
        <h3>Higgsfield MCP</h3>
        <p>
          Use the ChatGPT app connection, or sign in directly for this session. Checking access costs no
          credits.
        </p>
        <div className="row wrap">
          <button className="subtle" onClick={signIn}>
            {direct ? 'Disconnect direct session' : 'Sign in with Higgsfield'}
            <ArrowUpRight />
          </button>
          <button
            className="subtle"
            onClick={async () => {
              status('Checking…')
              try {
                if (direct) {
                  const { id, rev } = s.stamp()
                  await api('prepare', {
                    id,
                    rev,
                    provider: 'Higgsfield',
                    kind: 'video',
                    model: 'auto',
                    resolution: '480p',
                    prompt: 'Morning sky',
                    duration: 5,
                    ratio: '16:9',
                    sound: false,
                    payment: 'credits',
                    refs: [],
                  })
                  status('Connected · Test quote received. No credits spent.')
                  return
                }
                const r = await api('providers/higgs', {})
                status('Connected · ' + r.models.length + ' models returned')
              } catch (e: any) {
                status(e.message)
              }
            }}
          >
            <RefreshCw /> Check access
          </button>
        </div>
        <p>{hf}</p>
      </div>
      {onStudio && <GoogleStatus />}
      <div className="section">
        <h3>Kie.ai {kie ? '· Key loaded' : ''}</h3>
        <p>
          Keys stay in this local server’s memory and are cleared on restart. You can also launch with
          KIE_API_KEY.
        </p>
        <div className="row">
          <input
            type="password"
            autoComplete="off"
            className="grow"
            value={key}
            onChange={(e) => write(e.target.value)}
            placeholder="Kie.ai API key"
          />
          <button
            className="subtle"
            disabled={!key && !kie}
            onClick={async () => {
              const r = await api('providers/kie', { key })
              ready(r.kie)
              write('')
            }}
          >
            {key || !kie ? 'Use key' : 'Forget key'}
          </button>
        </div>
      </div>
      <div className="section">
        <h3>Connect another AI client</h3>
        <p>
          Paste this local MCP server entry into a trusted desktop client. It grants project read and edit
          access while the studio runs. Paid generations need your approval here.
        </p>
        <details>
          <summary>MCP configuration</summary>
          <pre>{mcp}</pre>
        </details>
        <button
          className="subtle"
          onClick={() => navigator.clipboard.writeText(mcp).then(() => s.toast('Configuration copied'))}
        >
          <Clipboard /> Copy MCP configuration
        </button>
      </div>
      <div className="section">
        <h3>Shortcuts</h3>
        <p>
          Space · play or pause
          <br />S · split clip
          <br />← / → · step one frame
          <br />
          Shift + Delete · ripple delete
          <br />
          ⌘D · duplicate clip
          <br />
          ⌘Z / ⇧⌘Z · undo or redo
        </p>
      </div>
    </Modal>
  )
}
import { happyWan, shotPrompt } from '../shared/happy'
export function Generate() {
  const blocking = useRef(new Map<string, typeof s.p.scene>())
  const [supported, setSupported] = useState(false)
  useEffect(() => {
    api('providers')
      .then((x) => setSupported(!!x.happyWan))
      .catch(() => {})
  }, [])
  const s = useStudio(),
    key = 'draft-' + s.snap.id
  const [draft, update] = useState<any>(() => ({
    ...{
      provider: 'Director 3D',
      lock: false,
      kind: 'video',
      model: 'auto',
      prompt: '',
      duration: 5,
      sound: false,
      ratio: ['16:9', '9:16', '1:1'].includes(s.p.ratio) ? s.p.ratio : '16:9',
      payment: 'credits',
    },
    ...JSON.parse(sessionStorage.getItem(key) || '{}'),
  }))
  const patch = (v: any) => update((d: any) => ({ ...d, ...v }))
  const [jobs, setJobs] = useState<any[]>([]),
    [err, error] = useState(''),
    [busy, work] = useState(''),
    [quote, setQuote] = useState<any>(),
    [view, watch] = useState('')
  const refs = s.refs.filter((id) => s.p.media.includes(id)),
    list = s.snap.assets,
    media = list.find((a) => a.id === (view || refs.at(-1))),
    cli = draft.provider === 'Google CLI',
    flow = draft.provider === 'Google Flow',
    hf = draft.provider === 'Higgsfield',
    local = draft.provider === 'Director 3D',
    video = draft.kind === 'video'
  useEffect(() => {
    sessionStorage.setItem(key, JSON.stringify(draft))
    setQuote(null)
  }, [draft, key, s.refs, s.snap.rev])
  useEffect(() => {
    if (s.request?.cmd === 'generate') {
      const { cmd, ...draft } = s.request
      api('draft/read', { id: s.snap.id, draft }).catch(() => {})
      patch({ prompt: s.request.prompt, kind: s.request.kind })
      s.setRefs(s.request.refs || [])
      s.setRequest(null)
    }
  }, [s.request])
  useEffect(() => {
    let stop = false
    Promise.all([api('generations'), onStudio ? google('jobs').catch(() => []) : []]).then(([a, b]) => {
      if (!stop) setJobs([...a, ...b].sort((a, b) => Date.parse(b.created) - Date.parse(a.created)))
    })
    return () => {
      stop = true
    }
  }, [s.snap.id])
  useEffect(() => {
    if (!jobs.some((j) => j.status === 'pending')) return
    const timer = setTimeout(async () => {
      for (const j of jobs.filter((j) => j.status === 'pending'))
        try {
          const result =
            j.provider === 'Google CLI'
              ? (await google('jobs')).find((t: any) => t.id === j.id)
              : await api('poll/' + j.id, {})
          if (!result) throw Error('Open the original project to see this job.')
          if (result.asset) {
            s.accept(await api('state'))
            watch(result.asset)
          }
          setJobs((v) => v.map((x) => (x.id === j.id ? result : x)))
        } catch (e: any) {
          error(e.message)
          setJobs((v) => [...v])
        }
    }, 6000)
    return () => clearTimeout(timer)
  }, [jobs])
  function toggle(id: string) {
    s.setRefs(refs.includes(id) ? refs.filter((x) => x !== id) : [...refs, id])
    watch('')
  }
  async function stage(still: boolean) {
    if (busy) return
    work('Rendering reference…')
    error('')
    try {
      const blob = await renderScene(s.p, still ? s.st : null, 720, (n) =>
        work('Rendering ' + Math.round(n * 100) + '%'),
      )
      const fd = new FormData()
      fd.set('file', blob, s.p.scene.name + (still ? '-frame.png' : '.mp4'))
      fd.set('id', s.snap.id)
      fd.set('rev', String(s.snap.rev))
      fd.set('origin', 'Stage')
      const result = await api('import', fd)
      if (!still) blocking.current.set(result.added, s.p.scene)
      s.accept(result)
      s.setRefs([...new Set([...refs, result.added])])
      watch(result.added)
      if (!still)
        patch({
          kind: 'video',
          duration: Math.min(cli ? 15 : 30, Math.max(4, Math.round(s.p.scene.duration))),
        })
    } catch (e: any) {
      error(e.message)
    } finally {
      work('')
    }
  }
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  async function concept() {
    if (busy) return
    const controller = (active.current = new AbortController())
    const { signal } = controller
    const stamp = { id: s.snap.id, rev: s.snap.rev }
    try {
      error('')
      work('Designing the scene…')
      const { scene, key } = await api(
        'concept',
        {
          ...stamp,
          prompt: draft.prompt,
          kind: draft.kind,
          refs,
          lock: !!draft.lock,
          duration: draft.lock ? 5 : draft.duration,
        },
        signal,
      )
      work('Rendering…')
      const blob = await renderScene(
        { ...s.p, scene },
        video ? null : 0,
        720,
        (n) => work('Rendering ' + Math.round(n * 100) + '%'),
        signal,
      )
      const fd = new FormData()
      fd.set('id', stamp.id)
      fd.set('rev', String(stamp.rev))
      fd.set('file', blob, (scene.name || 'Concept') + (video ? '.mp4' : '.png'))
      const media = await api('board-source', fd, signal)
      const { snapshot, job } = await api('concept/save', { key, media: media.id }, signal)
      s.accept(snapshot)
      setJobs((old) => [job, ...old])
      watch(job.asset)
      s.toast('Saved the render and an editable shot. Your timeline is unchanged.')
    } catch (e: any) {
      error(signal.aborted ? 'Stopped.' : e.message)
    } finally {
      work('')
      active.current = null
    }
  }
  async function submit() {
    if (busy) return
    if (hf && video && happyWan(draft.model) && !supported) {
      error('Restart Framepath to enable exact HappyWan resolution.')
      return
    }
    work(quote ? 'Sending job…' : 'Preparing…')
    error('')
    try {
      if (!quote || quote.form !== JSON.stringify({ draft, refs, rev: s.snap.rev })) {
        const form = JSON.stringify({ draft, refs, rev: s.snap.rev })
        const result = await (cli ? google : api)('prepare', { ...s.stamp(), ...draft, refs })
        setQuote({ ...result, form })
      } else {
        const j = await (cli ? google : api)('submit', { key: quote.key, confirm: true })
        setJobs((old) => [j, ...old])
        s.toast('Generation submitted')
        setQuote(null)
      }
    } catch (e: any) {
      error(e.message)
      setQuote(null)
    } finally {
      work('')
    }
  }
  const cut = s.cut
  function replace() {
    if (!media || !cut) return
    const speed = media.kind === 'image' ? 1 : Math.min(cut.speed, media.duration / cut.length)
    if (speed < 0.25) {
      s.toast('Choose a longer source or trim the selected clip first.')
      return
    }
    s.modify(cut.id, { asset: media.id, in: 0, speed }, 'Replace take • ' + media.name)
    s.seek(cut.at)
    s.switchMode('Edit')
    s.toast(speed < cut.speed ? 'Take slowed to match the cut' : 'Take replaced • edit timing preserved')
  }
  return (
    <div className="genGrid grow">
      <aside className="pane">
        <div className="bar">
          <h3>
            <Box /> References
          </h3>
          <Import cls="small subtle">
            <Plus /> Import
          </Import>
        </div>
        <div className="scroll">
          <div className="pad stack">
            <button className="subtle" disabled={!!busy} onClick={() => s.setModal('location')}>
              <Box />
              Location studio
            </button>
            <h4>From the 3D stage</h4>
            <b>
              {s.p.scene.name} · {s.p.scene.duration.toFixed(1)}s
            </b>
            <div className="row">
              <button className="subtle grow" disabled={!!busy} onClick={() => stage(true)}>
                <Camera /> Frame
              </button>
              <button className="subtle grow" disabled={!!busy} onClick={() => stage(false)}>
                <Film /> Shot
              </button>
            </div>
            <p className="hint">Render the current frame or the full camera move as a reference.</p>
            <h4>From this project</h4>
          </div>
          <div className="mediaGrid">
            {list.map((a) => (
              <div
                key={a.id}
                className={'asset ' + (refs.includes(a.id) ? 'picked' : '')}
                onClick={() => toggle(a.id)}
              >
                <div className="thumb">
                  <Thumb a={a} />
                  <small>{refs.includes(a.id) ? '✓ ' + (refs.indexOf(a.id) + 1) : '+'}</small>
                </div>
                <span>{a.name}</span>
              </div>
            ))}
          </div>
        </div>
      </aside>
      <section className="pane">
        <div className="bar">
          <h3 className="grow">
            <Clapperboard />
            <span className="ellipsis">{media?.name || 'Preview'}</span>
          </h3>
          {media && media.kind !== 'audio' && cut?.track.startsWith('V') && cut.asset !== media.id && (
            <button
              className="subtle small"
              title="Keep the selected video clip’s timing and effects"
              onClick={replace}
            >
              Replace cut
            </button>
          )}
          {media && (
            <button
              className="subtle small"
              onClick={() => {
                s.add(media)
                s.switchMode('Edit')
              }}
            >
              <Plus /> To timeline
            </button>
          )}
        </div>
        <div className="viewer genView">
          {media ? (
            media.kind === 'image' ? (
              <img src={media.src} />
            ) : (
              <video controls key={media.id} src={media.src} />
            )
          ) : (
            <div className="empty">
              <Sparkles />
              <h2>Start with a shot or a prompt</h2>
              <p>Choose media from the left to guide composition or camera movement.</p>
            </div>
          )}
        </div>
        <div className="results scroll pad">
          <h4>Generation history</h4>
          {!jobs.length && <p>Completed results appear here and in your Drive library.</p>}
          {jobs.map((j) => (
            <div className="row section" key={j.id}>
              <div className="grow">
                <b>
                  {j.provider} · {j.status}
                </b>
                <p>{j.error || j.prompt}</p>
              </div>
              <button
                onClick={() => {
                  const { provider, kind, model, prompt, duration, sound, ratio, payment } = j
                  update({
                    provider,
                    kind,
                    model,
                    prompt,
                    duration: Math.max(4, Math.min(30, Math.round(duration))),
                    sound: sound || false,
                    ratio: ['16:9', '9:16', '1:1', '21:9'].includes(ratio) ? ratio : '16:9',
                    resolution: j.resolution || '480p',
                    payment: payment || 'credits',
                    lock: j.lock || false,
                  })
                  s.setRefs(j.refs)
                }}
              >
                Reuse
              </button>
              {j.scene && (
                <button
                  className="subtle"
                  onClick={() => {
                    s.edit('Open concept', (p) => {
                      p.scene = structuredClone(j.scene)
                      for (const id of p.scene.references) if (!p.media.includes(id)) p.media.push(id)
                    })
                    s.setSt(0)
                    s.switchMode('Stage')
                  }}
                >
                  Edit 3D
                </button>
              )}
              {j.asset && (
                <button className="subtle" onClick={() => watch(j.asset)}>
                  View
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
      <aside className="pane">
        <div className="bar">
          <h3>
            <Sparkles /> Generate
          </h3>
          <Button label="Connect providers" icon={Settings2} click={() => s.setModal('settings')} />
        </div>
        <div className="scroll">
          <div className="segment">
            <button onClick={() => patch({ kind: 'video', model: 'auto' })} className={video ? 'on' : ''}>
              <Video /> Video
            </button>
            <button onClick={() => patch({ kind: 'image', model: 'auto' })} className={!video ? 'on' : ''}>
              <Picture /> Image
            </button>
          </div>
          <div className="stack pad">
            <label className="stack">
              Provider
              <select
                aria-label="Provider"
                disabled={!!busy}
                value={draft.provider}
                onChange={(e) =>
                  patch({
                    provider: e.target.value,
                    model: 'auto',
                    ...(e.target.value === 'Google CLI'
                      ? {
                          duration: Math.min(15, draft.duration),
                          ratio: draft.ratio === '9:16' ? '9:16' : '16:9',
                        }
                      : {}),
                  })
                }
              >
                <option>Director 3D</option>
                <option>Google Flow</option>
                {onStudio && <option>Google CLI</option>}
                <option>Higgsfield</option>
                <option>Kie.ai</option>
              </select>
            </label>
            {local ? (
              <>
                <h3>
                  Editable 3D {video ? 'animatic' : 'frame'} · {s.p.ratio}
                </h3>
                <label className="row">
                  <input
                    type="checkbox"
                    checked={!!draft.lock}
                    onChange={(e) => patch({ lock: e.target.checked })}
                  />{' '}
                  Keep stage camera {video ? '· ' + s.p.scene.duration.toFixed(1) + 's' : ''}
                </label>
              </>
            ) : flow ? (
              <h3>Flow · manual transfer</h3>
            ) : cli ? (
              <>
                <h3>{video ? 'Gemini Omni 1.2 Flash · 720p' : 'Nano Banana 3'}</h3>
                <GoogleStatus compact />
              </>
            ) : hf ? (
              <>
                <label className="stack">
                  Model ID
                  <input
                    placeholder="auto"
                    value={draft.model}
                    onChange={(e) => patch({ model: e.target.value })}
                  />
                </label>
                <label className="row between">
                  Payment
                  <select value={draft.payment} onChange={(e) => patch({ payment: e.target.value })}>
                    <option value="credits">Credits</option>
                    <option value="unlimited">Unlimited only</option>
                  </select>
                </label>
              </>
            ) : (
              <h3>{video ? 'Seedance 2.5 · 720p' : 'Nano Banana 2 · 1K'}</h3>
            )}
            <textarea
              rows={6}
              placeholder="Describe the subject, action, lighting, and camera…"
              value={draft.prompt}
              onChange={(e) => patch({ prompt: e.target.value })}
            />
            {video && !local && (
              <div className="row wrap">
                {hf && (
                  <button
                    className="small"
                    onClick={() => patch({ model: 'happy_wan', resolution: '480p', sound: true })}
                  >
                    HappyWan · 480p
                  </button>
                )}
                <button
                  className="small"
                  disabled={
                    !draft.prompt.trim() || draft.prompt.includes('Keep the same subject, scale, wardrobe')
                  }
                  onClick={() =>
                    patch({
                      prompt: shotPrompt(
                        draft.prompt,
                        draft.duration,
                        refs.map((id) => list.find((a) => a.id === id)?.kind),
                        blocking.current.get(
                          refs.find((id) => list.find((a) => a.id === id)?.kind === 'video') || '',
                        ),
                      ),
                    })
                  }
                >
                  Add shot plan
                </button>
              </div>
            )}
            {video && hf && happyWan(draft.model) && (
              <div className="row between">
                <select
                  aria-label="HappyWan resolution"
                  value={draft.resolution}
                  onChange={(e) => patch({ resolution: e.target.value })}
                >
                  {['480p', '720p', '1080p'].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
                <label className="row">
                  <input
                    type="checkbox"
                    checked={draft.sound}
                    onChange={(e) => patch({ sound: e.target.checked })}
                  />
                  Native audio
                </label>
              </div>
            )}
            {!!refs.length && (
              <div className="row wrap">
                {refs.map((id, i) => (
                  <button key={id} className="refTag" onClick={() => toggle(id)}>
                    #{i + 1} {list.find((a) => a.id === id)?.kind}
                    <X />
                  </button>
                ))}
              </div>
            )}
            {flow ? (
              <FlowTransfer watch={watch} prompt={draft.prompt} refs={refs} video={video} />
            ) : (
              <>
                {!local && (
                  <label className="row between">
                    Format
                    <select value={draft.ratio} onChange={(e) => patch({ ratio: e.target.value })}>
                      {(cli ? ['16:9', '9:16'] : ['16:9', '9:16', '1:1', '21:9']).map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                )}
                {video && !(local && draft.lock) && (
                  <Range
                    label="Length"
                    min={4}
                    max={cli ? 15 : 30}
                    step={1}
                    unit="s"
                    value={draft.duration}
                    onChange={(duration) => patch({ duration })}
                  />
                )}
                {video && !cli && !hf && !local && (
                  <label className="row">
                    <input
                      type="checkbox"
                      checked={draft.sound}
                      onChange={(e) => patch({ sound: e.target.checked })}
                    />{' '}
                    Generate sound
                  </label>
                )}
                <p className="hint">
                  {local
                    ? 'Your ChatGPT plan designs a 3D scene from the prompt and selected visual references. This Mac renders it without provider credits. For generative models, choose Google, Higgsfield or Kie.ai.'
                    : cli
                      ? 'Up to six references, 16 MB total. For video you can include one MP4. Google bills your API account separately from Flow.'
                      : hf
                        ? 'Get a quote sends the prompt and any selected references to Higgsfield. A separate confirmation starts generation.'
                        : 'Review the request before sending references and spending Kie.ai credits.'}
                </p>
                <button
                  className="primary generateNow"
                  disabled={!draft.prompt.trim() || !!busy}
                  onClick={local ? concept : submit}
                >
                  {busy ? (
                    <>
                      <LoaderCircle className="spinner" />
                      {busy}
                    </>
                  ) : local ? (
                    video ? (
                      'Create animatic'
                    ) : (
                      'Create frame'
                    )
                  ) : hf ? (
                    'Get a quote'
                  ) : (
                    'Review generation'
                  )}
                </button>
                {busy && active.current && (
                  <button className="subtle" onClick={() => active.current?.abort()}>
                    Cancel concept
                  </button>
                )}
              </>
            )}
            {err && <p className="error">{err}</p>}
          </div>
        </div>
      </aside>
      {quote && quote.form === JSON.stringify({ draft, refs, rev: s.snap.rev }) && (
        <Modal title="Confirm generation" close={() => setQuote(null)}>
          <div className="stack">
            <h3>
              {draft.provider} · {draft.kind} · {draft.ratio}
            </h3>
            <p>{draft.prompt}</p>
            <b>{quote.summary}</b>
            {quote.adjustments && <pre>{JSON.stringify(quote.adjustments, null, 2)}</pre>}
            <p>
              {refs.length} references. This will submit one job and may spend provider credits.{' '}
              {hf ? (
                ''
              ) : (
                <a
                  href={cli ? 'https://ai.google.dev/gemini-api/docs/pricing' : 'https://kie.ai/pricing'}
                  target="_blank"
                  rel="noreferrer"
                >
                  View pricing
                </a>
              )}
            </p>
            <button className="primary" onClick={submit} disabled={!!busy}>
              {busy || 'Confirm and generate'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

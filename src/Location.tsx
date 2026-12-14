import { useEffect, useRef, useState } from 'react'
import { Box, Camera, ImagePlus, Sparkles, Upload } from 'lucide-react'
import { quarterScene, frameGuide } from '../shared/location'
import { api, useStudio } from './api'
import { Modal } from './ui'
import { renderScene } from './render'
import type { Snapshot, Stage } from './types'
import './location.css'

const modes = { brief: 'Brief → 3D', photo: 'Image → 3D', stage: '3D → Image' }
type Mode = keyof typeof modes
type Result = { scene: Stage; rev: number }

function useFrame(scene: Stage | undefined, time: number, angle: string, widen: number, pan: number) {
  const { p } = useStudio()
  const [frame, set] = useState<{ url?: string; blob?: Blob; error?: string }>({})
  useEffect(() => {
    set({})
    if (!scene) return
    const ctrl = new AbortController()
    let url = ''
    async function preview(sc: Stage) {
      try {
        const copy = quarterScene(sc, time, angle) as Stage
        const key = copy.keys[0]
        copy.keys[0] = frameGuide(key, widen, pan)
        const blob = await renderScene({ ...p, scene: copy }, time, 720, () => {}, ctrl.signal)
        if (!ctrl.signal.aborted) {
          url = URL.createObjectURL(blob)
          set({ url, blob })
        }
      } catch (e) {
        if (!ctrl.signal.aborted) set({ error: (e as Error).message })
      }
    }
    const timer = setTimeout(() => preview(scene), 130)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [scene, time, angle, widen, pan, p.ratio])
  return frame
}

export default function Location() {
  const s = useStudio()
  const seed = s.request?.cmd === 'location' ? s.request : null
  const images = s.snap.assets.filter((a) => a.kind === 'image')
  const [mode, setMode] = useState<Mode>(seed?.mode || 'brief')
  const [prompt, describe] = useState<string>(seed?.prompt || '')
  const [source, select] = useState(
    seed?.media ||
      (s.item?.kind === 'image' ? s.item.id : s.p.scene.references.at(-1) || images.at(-1)?.id || ''),
  )
  const [generated, show] = useState('')
  const [plan, preview] = useState<Result>()
  const [angle, corner] = useState('auto')
  const [pan, turn] = useState(0)
  const [widen, frame] = useState(0)
  const [busy, status] = useState('')
  const [error, warn] = useState('')
  const task = useRef<AbortController | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const reverse = mode === 'stage'
  const photo = mode === 'photo'
  // Saving the generated still refreshes project state. Keep the sent guide alongside it.
  const [sentScene, remember] = useState<Stage>()
  const guide = useFrame(
    reverse
      ? sentScene && JSON.stringify(sentScene) === JSON.stringify(s.p.scene)
        ? sentScene
        : s.p.scene
      : plan?.scene,
    reverse ? s.st : 0,
    reverse ? angle : 'auto',
    widen,
    pan,
  )
  const ref = images.find((a) => a.id === (photo ? source : generated))
  const stale = !!plan && plan.rev !== s.snap.rev
  useEffect(() => {
    s.play(false)
    s.setStagePlay(false)
    if (seed) s.setRequest(null)
    return () => task.current?.abort()
  }, [])
  function reset() {
    remember(undefined)
    preview(undefined)
    show('')
    warn('')
    frame(0)
    turn(0)
    corner('auto')
  }
  function change(m: Mode) {
    reset()
    setMode(m)
    describe('')
  }
  async function run(label: string, fn: (signal: AbortSignal) => Promise<void>) {
    if (task.current) return
    const ac = new AbortController()
    task.current = ac
    status(label)
    warn('')
    try {
      await s.queue.current
      ac.signal.throwIfAborted()
      await fn(ac.signal)
    } catch (e) {
      if (!ac.signal.aborted) warn((e as Error).message)
    } finally {
      task.current = null
      status('')
    }
  }
  function form() {
    const fd = new FormData()
    fd.set('id', s.snap.id)
    fd.set('rev', String(s.snap.rev))
    return fd
  }
  function upload(input: File) {
    reset()
    run('Importing image…', async (signal) => {
      const fd = form()
      fd.set('file', input)
      const snap = await api('import', fd, signal)
      s.accept(snap)
      select(snap.added)
    })
  }
  async function reconstruct(snapshot: Snapshot, media: string, signal: AbortSignal) {
    status('Matching camera, lighting and geometry…')
    const { scene } = await api(
      'location/build',
      { id: snapshot.id, rev: snapshot.rev, media, prompt },
      signal,
    )
    preview({ scene, rev: snapshot.rev })
  }
  function generate() {
    if (!reverse) reset()
    else show('')
    run('Creating a three-quarter image…', async (signal) => {
      if (photo) return reconstruct(s.snap, source, signal)
      const fd = form()
      fd.set('source', mode)
      fd.set('prompt', prompt)
      if (reverse && guide.blob) fd.set('guide', guide.blob, 'guide.png')
      const snapshot = await api('location/image', fd, signal)
      if (reverse) remember(s.p.scene)
      s.accept(snapshot)
      show(snapshot.added)
      select(snapshot.added)
      if (!reverse) await reconstruct(snapshot, snapshot.added, signal)
    })
  }
  function apply() {
    run('Saving…', async (signal) => {
      const doc = structuredClone(s.p)
      if (plan) {
        if (stale) throw Error('The project changed. Build the set again.')
        doc.scene = structuredClone(plan.scene)
        doc.scene.keys[0] = frameGuide(doc.scene.keys[0], widen, pan)
      } else {
        if (!doc.scene.references.includes(generated)) {
          if (doc.scene.references.length >= 12)
            throw Error(
              'All 12 reference slots are in use. The image is in project media. Remove a reference before linking it.',
            )
          doc.scene.references.push(generated)
        }
      }
      const snapshot = await api(
        'save',
        {
          id: s.snap.id,
          rev: s.snap.rev,
          doc,
          label: plan ? 'Build 3D location' : 'Link location reference',
        },
        signal,
      )
      s.accept(snapshot)
      if (plan) {
        s.setSt(0)
        s.pick(doc.scene.actors[0].id)
        s.setPanel('Inspector')
      } else s.choose(generated)
      s.switchMode('Stage')
      s.setModal(null)
      s.toast(
        plan ? 'Location ready. Undo restores your previous stage.' : 'Location image linked to your stage.',
      )
    })
  }
  const blocked = !!busy || s.saving
  const ready = reverse ? !!guide.blob : photo ? !!ref : !!prompt.trim()
  const showPair = reverse || !!ref
  const photoView = (
    <figure>
      <figcaption>{reverse ? 'Location image' : photo ? 'Source image' : 'Generated reference'}</figcaption>
      {ref ? (
        <a href={ref.src} target="_blank" rel="noreferrer">
          <img alt="Location reference" src={ref.src} />
        </a>
      ) : (
        <span>
          <ImagePlus />
          Your image will appear here
        </span>
      )}
    </figure>
  )
  const setView = (
    <figure>
      <figcaption>
        {reverse
          ? 'Three-quarter guide'
          : plan
            ? plan.scene.actors.length + ' editable objects'
            : '3D preview'}
      </figcaption>
      {guide.url ? (
        <a href={guide.url} target="_blank" rel="noreferrer">
          <img src={guide.url} alt="3D location preview" />
        </a>
      ) : (
        <span>
          <Box />
          {guide.error || (plan || reverse ? 'Rendering guide…' : 'Camera and objects will appear here')}
        </span>
      )}
    </figure>
  )
  return (
    <Modal
      wide
      title="Location studio"
      close={() => {
        task.current?.abort()
        s.setModal(null)
      }}
    >
      <div className="location stack">
        <div className="segment">
          {(Object.keys(modes) as Mode[]).map((m) => (
            <button
              disabled={blocked}
              key={m}
              className={m === mode ? 'on' : ''}
              onClick={() => {
                if (m !== mode) change(m)
              }}
            >
              {modes[m]}
            </button>
          ))}
        </div>
        <p>
          {reverse
            ? 'Turn this stage into an empty location image. The guide leaves out cast and screens and keeps your filming camera untouched.'
            : photo
              ? 'Choose a three-quarter reference. ChatGPT will estimate depth, lighting and camera position and build an editable set.'
              : 'Describe an empty location. ChatGPT creates a three-quarter image, then uses that exact image to build an editable 3D set.'}
        </p>
        {photo && (
          <div className="row">
            <select
              aria-label="Source image"
              className="grow"
              disabled={blocked}
              value={source}
              onChange={(e) => {
                reset()
                select(e.target.value)
              }}
            >
              <option value="">Choose an image</option>
              {images.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <input
              type="file"
              hidden
              ref={file}
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) upload(f)
                e.target.value = ''
              }}
            />
            <button className="subtle" disabled={blocked} onClick={() => file.current?.click()}>
              <Upload />
              Import image
            </button>
          </div>
        )}
        {showPair && (
          <div className="locationPair">
            {reverse ? setView : photoView}
            {reverse ? photoView : setView}
          </div>
        )}
        {(reverse || plan) && (
          <div className="row wrap">
            {reverse && (
              <>
                <Camera />
                <select
                  aria-label="Guide corner"
                  disabled={blocked}
                  value={angle}
                  onChange={(e) => {
                    corner(e.target.value)
                    show('')
                  }}
                >
                  <option value="auto">Match closest corner</option>
                  {['front left', 'front right', 'back left', 'back right'].map((v) => (
                    <option key={v} value={v}>
                      {v[0].toUpperCase() + v.slice(1)}
                    </option>
                  ))}
                </select>
              </>
            )}
            <label className="row grow">
              Widen view
              <input
                className="grow"
                type="range"
                disabled={blocked}
                min="0"
                max="35"
                step="1"
                value={widen}
                onChange={(e) => {
                  frame(+e.target.value)
                  if (reverse) show('')
                }}
              />
              <output>+{widen}°</output>
            </label>
            <label className="row grow">
              Pan
              <input
                className="grow"
                type="range"
                min="-18"
                max="18"
                disabled={blocked}
                value={pan}
                onChange={(e) => {
                  turn(+e.target.value)
                  if (reverse) show('')
                }}
              />
              <output>{pan}°</output>
            </label>
          </div>
        )}
        <textarea
          aria-label="Location brief"
          maxLength={1800}
          disabled={blocked}
          value={prompt}
          onChange={(e) => {
            describe(e.target.value)
            if (plan) reset()
            if (reverse) show('')
          }}
          rows={3}
          placeholder={
            reverse
              ? 'Optional look • Warm stone, terracotta plaster, late afternoon sunlight'
              : photo
                ? 'Optional notes • Keep the arches open and leave room for a tracking shot'
                : 'A terracotta courtyard with three arches, a round window, a low bench and long afternoon shadows…'
          }
        />
        <p className="hint">
          {plan
            ? 'The set approximates the image. Using it replaces the current stage and links the reference. Undo restores the previous stage.'
            : reverse && ref
              ? 'Saved to project media. Link the image to the current scene or use it to build a new set.'
              : photo
                ? 'Only the chosen image and your notes go to ChatGPT.'
                : 'Uses your ChatGPT image allowance. ' +
                  (reverse ? 'Only the guide and your notes go to ChatGPT. ' : '') +
                  'Images save to project media.'}
        </p>
        {(error || stale) && (
          <p role="alert">{error || 'Project changed. Rebuild the set before applying.'}</p>
        )}
        <div className="row wrap right">
          {busy ? (
            <>
              <span role="status" className="grow">
                {busy}
              </span>
              <button className="subtle" onClick={() => task.current?.abort()}>
                Cancel
              </button>
            </>
          ) : (
            <>
              {generated && !plan && (
                <button
                  className="subtle"
                  onClick={() => {
                    change('photo')
                    select(generated)
                  }}
                >
                  Use image for 3D
                </button>
              )}
              <button
                className={plan || (reverse && ref) ? 'subtle' : 'primary'}
                disabled={blocked || !ready}
                onClick={generate}
              >
                <Sparkles />
                {reverse
                  ? ref
                    ? 'Generate again'
                    : 'Generate location image'
                  : photo
                    ? 'Build 3D preview'
                    : plan
                      ? 'Start again'
                      : 'Create image & build 3D'}
              </button>
              {plan && (
                <button className="primary" disabled={blocked || stale || !guide.url} onClick={apply}>
                  <Box />
                  Use 3D set
                </button>
              )}
              {reverse && ref && (
                <button className="primary" disabled={blocked} onClick={apply}>
                  Link to stage
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}

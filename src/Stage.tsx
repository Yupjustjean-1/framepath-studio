import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import {
  ArrowUp,
  Move3d,
  Rotate3d,
  Scaling,
  Camera,
  Plus,
  Diamond,
  Circle,
  Square,
  Trash2,
  Eye,
  EyeOff,
  Focus,
  Bookmark,
  Copy,
  Film,
  Layers,
  ImagePlus,
  Undo2,
  Redo2,
  X,
} from 'lucide-react'
import { useStudio, api } from './api'
import { Button, Transport, Range, Field, Color, Import, Modal } from './ui'
import {
  actor as createActor,
  transformAt,
  shot,
  round,
  upsert,
  shapes,
  setPieces,
  clamp,
  uid,
  frameSize,
  makeClip,
  end,
} from '../shared/model'
import { world, renderer, readCamera, setCamera, rad } from './world'
import { renderScene } from './render'
import type { Key, V3 } from './types'
import midnight from './midnight.json'
import { Scene } from '../shared/model'
import { Rig } from './rig'
import QRCode from 'qrcode'
type View = 'Camera' | 'Orbit' | 'Top'
type Mode = 'translate' | 'rotate' | 'scale'
export function StageLeft() {
  const s = useStudio(),
    sc = s.p.scene
  const [shape, setShape] = useState('person'),
    [tab, setTab] = useState('Objects')
  const [rendering, showProgress] = useState(false),
    cancel = useRef<AbortController | null>(null)
  useEffect(() => () => cancel.current?.abort(), [])
  async function assemble() {
    if (cancel.current) return
    const ac = (cancel.current = new AbortController())
    showProgress(true)
    s.setStagePlay(false)
    try {
      const doc = structuredClone(s.p),
        stamp = { id: s.snap.id, rev: s.snap.rev }
      let start = Math.max(0, ...doc.clips.filter((c) => c.track === 'V1').map(end)),
        at = start,
        first = ''
      for (const [i, scene] of doc.shots.entries()) {
        const label = 'Rendering shot ' + (i + 1) + ' / ' + doc.shots.length
        s.setWorking(label)
        const blob = await renderScene(
          { ...doc, scene },
          null,
          720,
          (n) => s.setWorking(label + ' · ' + Math.round(n * 100) + '%'),
          ac.signal,
        )
        const fd = new FormData()
        fd.set('file', blob, scene.name + '.mp4')
        fd.set('id', stamp.id)
        fd.set('rev', String(stamp.rev))
        const a = await api('board-source', fd, ac.signal)
        if (!doc.media.includes(a.id)) doc.media.push(a.id)
        const c = makeClip(a, at, 'V1')
        doc.clips.push(c)
        at = end(c)
        first ||= c.id
      }
      ac.signal.throwIfAborted()
      const next = await api('save', { ...stamp, doc, label: 'Assemble ' + doc.shots.length + ' shots' })
      s.accept(next)
      s.select(first)
      s.seek(start)
      s.switchMode('Edit')
    } catch (e: any) {
      s.toast(ac.signal.aborted ? 'Stopped. Finished renders remain in the Drive library.' : e.message)
    } finally {
      cancel.current = null
      showProgress(false)
      s.setWorking('')
    }
  }
  function insert(sh: string, texture?: string) {
    const a = createActor(sh, sc.actors.length)
    if (texture) a.texture = texture
    if (sh === 'tree') a.color = '#65916e'
    a.pos = [Math.min(3, sc.actors.length) * 0.8, 0, 0]
    if (sh === 'skylight') a.pos[1] = 3.6
    s.edit('Add ' + sh, (p) => p.scene.actors.push(a))
    s.pick(a.id)
    s.setPanel('Inspector')
  }
  return (
    <aside className="pane">
      <div className="bar">
        <h3>
          <Layers /> Scene
        </h3>
        <Button
          icon={Bookmark}
          label="Save shot to board"
          click={() => {
            s.edit('Save shot', (p) => p.shots.push(structuredClone(p.scene)))
            setTab('Shots')
          }}
        />
      </div>
      <button
        className="subtle"
        style={{ margin: '10px 14px 0', flexShrink: 0 }}
        onClick={() => s.setModal('location')}
      >
        <Camera />
        Location studio
      </button>
      <div className="segment">
        {['Objects', 'Shots'].map((x) => (
          <button key={x} onClick={() => setTab(x)} className={tab === x ? 'on' : ''}>
            {x} {(x === 'Shots' && sc && s.p.shots.length) || ''}
          </button>
        ))}
      </div>
      <div className="scroll grow">
        {tab === 'Objects' ? (
          <>
            <div className="row pad">
              <select
                aria-label="Object type"
                className="grow caps"
                value={shape}
                onChange={(e) => setShape(e.target.value)}
              >
                {shapes
                  .filter((k) => !Object.hasOwn(setPieces, k))
                  .map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                <optgroup label="Sculta · Set pieces">
                  {Object.entries(setPieces).map(([k, d]) => (
                    <option title={d} value={k} key={k}>
                      {k}
                    </option>
                  ))}
                </optgroup>
              </select>
              <button className="primary small" onClick={() => insert(shape)}>
                <Plus /> Add
              </button>
            </div>
            <div className="objects">
              {sc.actors.map((a) => (
                <div className={'object row ' + (a.id === s.actor ? 'picked' : '')} key={a.id}>
                  <button
                    className="grow"
                    onClick={() => {
                      s.pick(a.id)
                      s.setPanel('Inspector')
                    }}
                  >
                    <i style={{ background: a.color }} />
                    <span className="ellipsis">{a.name}</span>
                  </button>
                  <Button
                    icon={a.visible ? Eye : EyeOff}
                    label="Toggle object"
                    click={() =>
                      s.edit('Visibility', (p) => {
                        const item = p.scene.actors.find((x) => x.id === a.id)!
                        item.visible = !item.visible
                      })
                    }
                  />
                </div>
              ))}
            </div>
            <div className="section pad">
              <div className="row between">
                <h4>References</h4>
                <Import reference cls="subtle small">
                  <ImagePlus /> Add
                </Import>
              </div>
              <p className="hint">The director can see these images when building your scene.</p>
              <div className="mediaGrid">
                {sc.references.map((id) => (
                  <div className="thumb" key={id}>
                    <img src={'/media/' + id} />
                    <Button
                      icon={X}
                      label="Remove reference"
                      click={() =>
                        s.edit(
                          'Remove reference',
                          (p) => (p.scene.references = p.scene.references.filter((i) => i !== id)),
                        )
                      }
                    />
                    <button className="plate" onClick={() => insert('screen', id)}>
                      Place in 3D
                    </button>
                  </div>
                ))}
              </div>
              <select
                className="full"
                aria-label="Choose reference"
                value=""
                onChange={(e) => {
                  const id = e.target.value
                  if (id) s.edit('Link reference', (p) => p.scene.references.push(id))
                }}
              >
                <option value="">From library…</option>
                {s.snap.assets
                  .filter((a) => a.kind === 'image' && !sc.references.includes(a.id))
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </div>
          </>
        ) : (
          <div className="pad stack">
            <button
              className="subtle"
              onClick={() => s.edit('Save shot', (p) => p.shots.push(structuredClone(p.scene)))}
            >
              <Plus /> Save current shot
            </button>
            <button
              className="subtle small"
              disabled={s.p.shots.length >= 60}
              title="Add an editable Sculta set and a four-second tracking shot to the board. Click its name to load it."
              onClick={() => {
                const example = Scene.parse({
                  ...midnight,
                  actors: midnight.actors.map((a) => ({ ...a, id: uid() })),
                })
                s.edit('Add Sculta example', (p) => p.shots.push(example))
                s.toast('Added Midnight Arcade. Click it on the board to load the shot.')
              }}
            >
              {' '}
              <Plus /> Sculta example
            </button>
            {!!s.p.shots.length &&
              (rendering ? (
                <button onClick={() => cancel.current?.abort()}>Cancel assembly</button>
              ) : (
                <button className="primary small" disabled={!!s.working || s.saving} onClick={assemble}>
                  <Film /> Board to timeline
                </button>
              ))}
            {s.p.shots.map((sh, i) => (
              <div className="row shotRow" key={i}>
                <button
                  className="grow"
                  onClick={() => {
                    s.setStagePlay(false)
                    s.setSt(0)
                    s.pick(sh.actors[0]?.id || '')
                    s.edit('Load shot', (p) => (p.scene = structuredClone(sh)))
                  }}
                >
                  <span className="mono muted">{('0' + (i + 1)).slice(-2)}</span>
                  <span className="ellipsis" title={sh.name}>
                    {sh.name}
                  </span>
                  <span className="spacer" />
                  {sh.duration}s
                </button>
                <Button
                  icon={ArrowUp}
                  label="Move shot up"
                  disabled={i === 0}
                  click={() =>
                    s.edit('Reorder shots', (p) => {
                      const [shot] = p.shots.splice(i, 1)
                      p.shots.splice(i - 1, 0, shot)
                    })
                  }
                />
                <Button
                  icon={Trash2}
                  label="Remove saved shot"
                  click={() => s.edit('Remove shot', (p) => p.shots.splice(i, 1))}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  )
}
export function StageInspector() {
  const s = useStudio(),
    sc = s.p.scene,
    a = sc.actors.find((x) => x.id === s.actor)
  const patch = (data: any) => s.edit('Adjust scene', (p) => Object.assign(p.scene, data))
  const obj = (data: any) =>
    s.edit('Transform ' + a?.name, (p) =>
      Object.assign(
        p.scene.actors.find((x) => x.id === s.actor)!,
        data,
      ),
    )
  const update = (field: string, v: V3) => {
    if (!a) return
    obj(
      a.keys.length && field !== 'scale'
        ? { keys: upsert(a.keys, { t: round(s.st), pos: actual.pos, rotation: actual.rotation, [field]: v }) }
        : { [field]: v },
    )
  }
  const actual = a?.keys.length ? transformAt(a.keys, s.st) : a
  const current = transformAt(sc.keys, s.st) as Key
  function setCoord(field: 'pos' | 'target', i: number, n: number) {
    const k = structuredClone(current)
    k.t = round(s.st)
    k[field][i] = n
    patch({ keys: upsert(sc.keys, k) })
  }
  function follow() {
    if (!a) return
    const focus = (t: number) => {
      const pos = a.keys.length ? transformAt(a.keys, t).pos : a.pos
      return [
        pos[0],
        pos[1] + a.scale[1] * (['person', 'astronaut'].includes(a.shape) ? 1.26 : 0.5),
        pos[2],
      ] as V3
    }
    const times = new Set([...a.keys.map((k) => k.t), ...sc.keys.map((k) => k.t)])
    patch({
      keys: [...times]
        .sort((a, b) => a - b)
        .map((t) => ({ ...transformAt(sc.keys, t), t, target: focus(t) })),
    })
  }
  return (
    <div className="scroll pad inspector">
      {a && (
        <>
          <div className="row">
            <Field
              cls="grow"
              type="text"
              label="Object name"
              value={a.name}
              onChange={(name) => obj({ name })}
            />
            <Button
              icon={Copy}
              label="Clone"
              click={() => {
                const n = { ...structuredClone(a), id: uid(), pos: [a.pos[0] + 1, a.pos[1], a.pos[2]] as V3 }
                s.edit('Clone object', (p) => p.scene.actors.push(n))
                s.pick(n.id)
              }}
            />
            <Button
              icon={Trash2}
              label="Delete object"
              click={() => {
                s.edit('Remove object', (p) => (p.scene.actors = p.scene.actors.filter((x) => x.id !== a.id)))
                s.pick('')
              }}
            />
          </div>
          <Color value={a.color} change={(color) => obj({ color })} />
          {['person', 'astronaut'].includes(a.shape) && (
            <label className="row between">
              Pose
              <select value={a.pose} onChange={(e) => obj({ pose: e.target.value })}>
                {['stand', 'walk', 'run', 'sit', 'reach'].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
          <div className="vecHeader row">
            <span /> <b>X</b>
            <b>Y</b>
            <b>Z</b>
          </div>
          {['pos', 'rotation', 'scale'].map((k, i) => (
            <div className="row vector" key={k}>
              <span>{['Position', 'Rotate °', 'Scale'][i]}</span>
              {(k === 'scale' ? a.scale : actual[k]).map((v, j) => (
                <Field
                  label={k + ' ' + 'XYZ'[j]}
                  key={j}
                  value={+v.toFixed(2)}
                  step={k === 'rotation' ? 5 : 0.1}
                  min={k === 'scale' ? 0.01 : -1000}
                  onChange={(val) => {
                    let arr = [...(k === 'scale' ? a.scale : actual[k])]
                    arr[j] = val
                    update(k, arr as V3)
                  }}
                />
              ))}
            </div>
          ))}
          <button
            className="subtle"
            onClick={() =>
              obj({ keys: upsert(a.keys, { t: round(s.st), pos: actual.pos, rotation: actual.rotation }) })
            }
          >
            <Diamond /> Key object · {a.keys.length}
          </button>
          {!!a.keys.length && (
            <div className="wrap row">
              {a.keys.map((k) => (
                <div className="row tight" key={k.t}>
                  <button onClick={() => s.setSt(k.t)}>{k.t.toFixed(2)}s</button>
                  <Button
                    icon={X}
                    label="Remove object key"
                    click={() => obj({ keys: a.keys.filter((x) => x !== k) })}
                  />
                </div>
              ))}
            </div>
          )}
        </>
      )}
      <div className="section">
        <h4>Camera at {s.st.toFixed(2)}s</h4>
        {(['pos', 'target'] as const).map((field, i) => (
          <div key={field} className="row vector">
            <span>{i ? 'Aim at' : 'Position'}</span>
            {current[field].map((v, j) => (
              <Field
                key={j}
                label={'Camera ' + field + ' ' + 'XYZ'[j]}
                value={+v.toFixed(2)}
                step={0.1}
                onChange={(n) => setCoord(field, j, n)}
              />
            ))}
          </div>
        ))}
        {a && (
          <button className="subtle" onClick={follow}>
            <Focus /> Track selected object
          </button>
        )}
      </div>
      <div className="section">
        <h4>Environment</h4>
        <label className="row between">
          Set
          <select
            value={sc.set}
            onChange={(e) =>
              patch({
                set: e.target.value,
                ...(
                  {
                    desert: { sky: '#5295a9', ground: '#d99769' },
                    night: { sky: '#111c39', ground: '#263453' },
                    studio: { sky: '#8e9cab', ground: '#9a9b9e' },
                    blank: { sky: '#d2d2d2', ground: '#cccccc' },
                  } as any
                )[e.target.value],
              })
            }
          >
            {['studio', 'desert', 'night', 'blank'].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <Color label="Sky" value={sc.sky} change={(sky) => patch({ sky })} />
        <Color label="Ground" value={sc.ground} change={(ground) => patch({ ground })} />
        <Range
          label="Sun"
          min={-180}
          max={180}
          step={1}
          unit="°"
          value={sc.sun}
          onChange={(sun) => patch({ sun })}
        />
        <Range label="Fog" min={0} max={0.1} step={0.001} value={sc.fog} onChange={(fog) => patch({ fog })} />
      </div>
    </div>
  )
}
export function StageCenter() {
  const s = useStudio(),
    sc = s.p.scene
  const canvas = useRef<HTMLCanvasElement>(null),
    holder = useRef<HTMLDivElement>(null),
    wrap = useRef<HTMLElement>(null)
  const [guides, showGuides] = useState(false),
    [view, setView] = useState<View>('Camera'),
    [tool, setTool] = useState<Mode>('translate'),
    [preview, setPreview] = useState<Key | null>(null),
    [connected, connect] = useState(false),
    [qr, setQR] = useState<any>(),
    [rec, setRec] = useState(false),
    [warn, setWarn] = useState('')
  const live = useRef<any>({}),
    rig = useRef(new Rig()),
    sock = useRef<WebSocket | null>(null),
    recording = useRef<Key[]>([]),
    start = useRef(0),
    rendering = useRef<AbortController | null>(null)
  const key = preview || (transformAt(sc.keys, s.st) as Key)
  const grid = useRef(new T.Vector3(0, 1, 0))
  const orbitPos = useRef<V3>([6, 5, 8]),
    topPos = useRef<V3>([0, 14, 0.001])
  function moveKey(k: Key, e: React.PointerEvent) {
    e.preventDefault()
    e.stopPropagation()
    s.setStagePlay(false)
    s.setSt(k.t)
    const box = e.currentTarget.parentElement!.getBoundingClientRect()
    let t = k.t
    const move = (ev: PointerEvent) => {
      t = round(
        clamp(
          Math.round(((ev.clientX - box.left) / box.width) * sc.duration * s.p.fps) / s.p.fps,
          0,
          sc.duration,
        ),
      )
      s.setSt(t)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener(
      'pointerup',
      () => {
        window.removeEventListener('pointermove', move)
        if (t !== k.t)
          s.edit('Retime camera key', (p) => {
            p.scene.keys = upsert(
              p.scene.keys.filter((v) => v.t !== k.t),
              { ...k, t },
            )
          })
      },
      { once: true },
    )
  }
  function apply(k: Key) {
    s.edit('Set camera key', (d) => (d.scene.keys = upsert(d.scene.keys, { ...k, t: round(s.st) })))
    setPreview(null)
  }
  function finish() {
    const keys = recording.current
    start.current = 0
    setRec(false)
    if (keys.length > 1) {
      const project = s.snap.id
      s.edit('Handheld take', (d) => {
        if (s.stamp().id !== project) throw Error('Camera take ended because the project changed.')
        d.scene.keys = keys
        d.scene.duration = Math.max(0.5, keys.at(-1)!.t)
        for (const a of d.scene.actors) {
          const end = d.scene.duration
          if (a.keys.some((k) => k.t > end)) {
            const { pos, rotation } = transformAt(a.keys, end)
            a.keys = [...a.keys.filter((k) => k.t < end), { pos, rotation, t: end }]
          }
        }
      })
      s.setSt(0)
      setPreview(null)
      s.toast('Camera take saved • ' + keys.length + ' samples')
    }
    recording.current = []
  }
  function record() {
    s.setStagePlay(false)
    setView('Camera')
    recording.current = []
    setRec(true)
    start.current = performance.now()
  }
  const serial = useRef(0)
  function unpair() {
    serial.current++
    sock.current?.close()
    sock.current = null
    connect(false)
    setQR(null)
    api('phone/stop', {}).catch(() => {})
  }
  async function pair(ip?: string) {
    const attempt = ++serial.current
    setWarn('')
    try {
      const info = await api('phone/start', { ip })
      if (attempt !== serial.current) return
      const src = await QRCode.toDataURL(info.url, { width: 245, margin: 2 })
      if (attempt !== serial.current) return
      setQR({ ...info, src })
      const ws = new WebSocket('ws://' + location.host + '/camera?key=' + info.desk)
      sock.current = ws
      ws.onmessage = (ev) => {
        if (sock.current !== ws) return
        const m = JSON.parse(ev.data),
          l = live.current
        if (m.type === 'connected') {
          connect(m.value)
          if (m.value) {
            setQR(null)
            l.s.setModal(null)
            l.s.setStagePlay(false)
            setView('Camera')
            rig.current.reset(l.key)
          } else if (start.current) l.finish()
        } else if (m.type === 'record' && !start.current) l.record()
        else if (m.type === 'stop' && start.current) l.finish()
        else if (m.type === 'recenter') rig.current.reset(transformAt(l.s.p.scene.keys, l.s.st))
        else rig.current.message(m)
      }
      ws.onclose = () => {
        if (sock.current === ws) {
          connect(false)
          setQR(null)
          if (start.current) live.current.finish()
        }
      }
    } catch (e: any) {
      setWarn(e.message)
    }
  }
  useEffect(() => {
    if (s.modal === 'phone' && connected) {
      s.setModal(null)
      s.toast('Your phone is connected. Use Disconnect below the live preview to end the session.')
    } else if (s.modal === 'phone' && !qr) pair()
  }, [s.modal])
  useEffect(() => {
    if (s.modal !== 'phone' && !connected && qr) unpair()
  }, [s.modal, connected, qr])
  useEffect(
    () => () => {
      if (start.current) live.current.finish()
      if (serial.current) unpair()
    },
    [],
  )
  live.current = { s, view, tool, key, preview, connected, rec, finish, record }
  useEffect(() => {
    setPreview(null)
  }, [s.st, sc])
  useLayoutEffect(() => {
    const el = canvas.current!,
      holderEl = holder.current!
    let r: T.WebGLRenderer
    try {
      r = renderer(el)
    } catch {
      setWarn('Enable hardware acceleration in Chrome to use the 3D stage.')
      return
    }
    const w = world(sc),
      cam = w.camera,
      stage = w.scene
    const controls = new OrbitControls(cam, el)
    controls.enableDamping = false
    controls.minDistance = 0.1
    controls.maxDistance = 150
    controls.target.copy(grid.current)
    const gizmo = new TransformControls(cam, el)
    gizmo.setSize(0.7)
    const helper = gizmo.getHelper()
    stage.add(helper)
    const frameCam = cam.clone(),
      frustum = new T.CameraHelper(frameCam)
    frameCam.far = 1.3
    frameCam.near = 0.09
    frustum.setColors(
      new T.Color(0xd0fc78),
      new T.Color(0xffffff),
      new T.Color(0xffffff),
      new T.Color(0xd0fc78),
      new T.Color(0xffffff),
    )
    stage.add(frustum)
    const path = new T.Line(
      new T.BufferGeometry().setFromPoints(sc.keys.map((k) => new T.Vector3(...k.pos))),
      new T.LineBasicMaterial({ color: 0xcbff73 }),
    )
    stage.add(path)
    const [width, height] = frameSize(s.p.ratio),
      aspect = width / height
    frameCam.aspect = aspect
    const ro = new ResizeObserver(() => {
      const rect = holderEl.getBoundingClientRect()
      const x = Math.max(1, Math.min(rect.width, rect.height * aspect))
      r.setPixelRatio(Math.min(2, window.devicePixelRatio))
      r.setSize(x, x / aspect)
      cam.aspect = aspect
      cam.updateProjectionMatrix()
    })
    ro.observe(holderEl)
    let pointer = [0, 0],
      drag = false,
      interacted = false,
      change = false
    gizmo.addEventListener('dragging-changed', (e) => {
      controls.enabled = !e.value
      drag = !!e.value
      if (drag) interacted = true
    })
    gizmo.addEventListener('mouseUp', () => {
      const obj = gizmo.object!,
        l = live.current
      const pos = obj.position.toArray(),
        scale = obj.scale.toArray().map((x) => Math.max(0.01, x)) as V3,
        rotation = obj.rotation
          .toArray()
          .slice(0, 3)
          .map((x) => Number(x) / rad) as V3
      l.s.edit('Transform object', (p: DocType) => {
        const a = p.scene.actors.find((x) => x.id === obj.userData.id)!
        a.scale = scale
        if (a.keys.length) a.keys = upsert(a.keys, { t: round(l.s.st), pos, rotation })
        else Object.assign(a, { pos, rotation })
      })
    })
    const down = (e: PointerEvent) => {
      pointer = [e.clientX, e.clientY]
      interacted = false
    }
    const up = (e: PointerEvent) => {
      if (interacted || drag || Math.hypot(pointer[0] - e.clientX, pointer[1] - e.clientY) > 4) return
      const box = el.getBoundingClientRect(),
        ray = new T.Raycaster()
      ray.setFromCamera(
        new T.Vector2(
          ((e.clientX - box.left) / box.width) * 2 - 1,
          1 - ((e.clientY - box.top) / box.height) * 2,
        ),
        cam,
      )
      let obj: T.Object3D | null = ray.intersectObjects(
        [...w.objects.values()].filter((o) => o.visible),
        true,
      )[0]?.object
      while (obj && !obj.userData.id) obj = obj.parent
      if (obj) {
        live.current.s.pick(obj.userData.id)
        live.current.s.setPanel('Inspector')
      }
    }
    el.addEventListener('pointerdown', down, true)
    el.addEventListener('pointerup', up)
    controls.addEventListener('change', () => {
      if (
        !change &&
        live.current.view === 'Camera' &&
        !live.current.s.stagePlay &&
        !live.current.connected &&
        !drag
      ) {
        setPreview(readCamera(cam, cam.position.distanceTo(controls.target), live.current.s.st))
      }
    })
    const previewEl = document.createElement('canvas')
    previewEl.width = 640
    previewEl.height = Math.round(640 / aspect)
    const ctx = previewEl.getContext('2d')!
    let prevView = '',
      last = 0,
      raf = 0,
      drawn = '',
      texture = 0
    w.ready.then(() => texture++).catch((e) => setWarn(e.message))
    function loop(now: number) {
      raf = requestAnimationFrame(loop)
      const { s, view, tool, key, connected, finish } = live.current
      const scene = s.p.scene
      if (view !== prevView) {
        change = true
        prevView = view
        if (view !== 'Camera') {
          controls.target.copy(grid.current)
          cam.position.fromArray(view === 'Top' ? topPos.current : orbitPos.current)
          cam.fov = 45
          cam.updateProjectionMatrix()
          controls.update()
        }
        change = false
      }
      controls.enabled = !drag && !connected && !s.stagePlay
      const object = w.objects.get(s.actor)
      if (object && !s.stagePlay && !connected && view !== 'Camera') {
        if (gizmo.object !== object) gizmo.attach(object)
        gizmo.setMode(tool)
      } else if (gizmo.object) gizmo.detach()
      path.visible = view !== 'Camera'
      frustum.visible = path.visible
      if (frustum.visible) {
        setCamera(frameCam, key)
        frustum.update()
      }
      let capture = false
      let k = key
      if (connected && !s.stagePlay) {
        const elapsed = start.current ? (now - start.current) / 1000 : 0
        const time = start.current ? clamp(elapsed, 0, scene.duration) : s.st
        k = rig.current.update(time, now)
        if (
          start.current &&
          (!recording.current.length ||
            time - recording.current.at(-1)!.t >= 1 / 31 ||
            time >= scene.duration)
        ) {
          if (!recording.current.length) k.t = 0
          const old = recording.current.at(-1)
          if (old) {
            while (k.roll - old.roll > 180) k.roll -= 360
            while (k.roll - old.roll < -180) k.roll += 360
          }
          if (!old || old.t < k.t) recording.current.push(k)
          s.setSt(time)
          if (time >= scene.duration) finish()
        }
        if (now - last > 60 && sock.current?.readyState === 1) {
          last = now
          capture = true
          sock.current.send(
            JSON.stringify({ type: 'status', recording: !!start.current, t: time, fov: k.fov }),
          )
        }
      }
      const signature = [
        view,
        s.st,
        s.actor,
        tool,
        texture,
        el.width,
        el.height,
        JSON.stringify(k),
        cam.position.toArray().join(),
        cam.quaternion.toArray().join(),
        gizmo.axis,
      ].join(':')
      if (!drag && drawn === signature && !connected) return
      drawn = signature
      if (!drag) {
        change = true
        if (view === 'Camera') {
          w.apply(s.st, k)
          controls.target.fromArray(k.target)
        } else {
          const copy = cam.clone()
          w.apply(s.st)
          cam.copy(copy)
          grid.current.copy(controls.target)
          ;(view === 'Top' ? topPos : orbitPos).current = cam.position.toArray()
        }
        change = false
      }
      r.render(stage, cam)
      // Read the newly drawn frame before the browser clears the WebGL back buffer.
      const socket = sock.current
      if (capture && socket && socket.bufferedAmount < 180000) {
        ctx.drawImage(el, 0, 0, previewEl.width, previewEl.height)
        previewEl.toBlob(
          (b) => {
            if (b && socket === sock.current && socket.readyState === 1 && socket.bufferedAmount < 180000)
              socket.send(b)
          },
          'image/jpeg',
          0.7,
        )
      }
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      el.removeEventListener('pointerdown', down, true)
      el.removeEventListener('pointerup', up)
      controls.dispose()
      stage.remove(helper)
      frustum.dispose()
      gizmo.dispose()
      w.dispose()
      r.dispose()
    }
  }, [sc, s.p.ratio])
  async function render(still = false, append = true) {
    if (preview) {
      s.toast('Save the camera key or reset your view before rendering.')
      return
    }
    const ac = (rendering.current = new AbortController())
    const stamp = { id: s.snap.id, rev: s.snap.rev }
    try {
      s.setStagePlay(false)
      s.setWorking('Rendering stage…')
      const data = await renderScene(
        s.p,
        still ? s.st : null,
        720,
        (n) => s.setWorking('Rendering shot • ' + Math.round(n * 100) + '%'),
        ac.signal,
      )
      const fd = new FormData()
      fd.set('file', data, sc.name + (still ? '-frame.png' : '.mp4'))
      fd.set('id', stamp.id)
      fd.set('rev', String(stamp.rev))
      fd.set('origin', 'Stage')
      if (append) fd.set('append', 'yes')
      const result = await api('import', fd, ac.signal)
      s.accept(result)
      s.choose(result.added)
      if (append) {
        const c = result.doc.clips.at(-1)
        s.select(c.id)
        s.seek(c.at)
        s.switchMode('Edit')
      }
    } catch (e: any) {
      s.toast(e.message)
    } finally {
      s.setWorking('')
      rendering.current = null
    }
  }
  function preset(move: string) {
    const a = sc.actors.find((a) => a.id === s.actor),
      pos = a?.pos || [0, 0, 0]
    s.edit(
      'Camera • ' + move,
      (p) =>
        (p.scene.keys = shot(
          move,
          sc.duration,
          [pos[0], pos[1] + 1, pos[2]],
          5.6,
          move === 'Orbit' ? -1 : 0,
          key.fov,
        ) as Key[]),
    )
    setView('Camera')
    s.setSt(0)
  }
  const ix = sc.keys.findIndex((k) => Math.abs(k.t - s.st) < 0.018)
  return (
    <section className="stageMain pane" ref={wrap}>
      <div className="bar">
        <div className="row tight">
          {(['Camera', 'Orbit', 'Top'] as View[]).map((v) => (
            <button
              className={v === view ? 'active' : ''}
              key={v}
              onClick={() => setView(v)}
              disabled={connected}
            >
              {v}
            </button>
          ))}
        </div>
        <div className="row tight">
          {view !== 'Camera' &&
            (
              [
                ['translate', Move3d],
                ['rotate', Rotate3d],
                ['scale', Scaling],
              ] as const
            ).map(([k, I]) => (
              <Button key={k} label={k} icon={I} active={k === tool} click={() => setTool(k)} />
            ))}
          <Button icon={Undo2} label="Undo" disabled={!s.snap.undo} click={() => s.history('undo')} />
          <Button icon={Redo2} label="Redo" disabled={!s.snap.redo} click={() => s.history('redo')} />
          <Button icon={Focus} active={guides} label="Framing guides" click={() => showGuides(!guides)} />
          <Button
            icon={Camera}
            label="Save frame to library"
            click={() => render(true, false)}
            disabled={!!s.working}
          />{' '}
          {rendering.current ? (
            <button className="subtle" onClick={() => rendering.current?.abort()}>
              Cancel render
            </button>
          ) : (
            <button
              className="primary small"
              onClick={() => render(false, true)}
              disabled={!!s.working || rec}
            >
              <Film /> To timeline
            </button>
          )}
        </div>
      </div>
      <div className="viewer stageView" ref={holder}>
        <div className="canvasWrap">
          <canvas ref={canvas} />
          {guides && <div className="guides" />}
        </div>
        {warn && <output>{warn}</output>}
        {connected && (
          <div className="recordBar">
            <button onClick={rec ? finish : record}>
              {rec ? <Square /> : <Circle />}
              {rec ? 'Stop' : 'Record'}
            </button>
            <button
              onClick={() => {
                if (rec) finish()
                unpair()
              }}
            >
              Disconnect
            </button>
          </div>
        )}
        {preview && (
          <div className="recordBar">
            <button onClick={() => setPreview(null)}>Reset view</button>
            <button className="primary" onClick={() => apply(preview)}>
              Save camera key
            </button>
          </div>
        )}
      </div>
      <Transport
        stage
        fullscreen={() =>
          document.fullscreenElement ? document.exitFullscreen() : wrap.current?.requestFullscreen()
        }
      />
      <div className="cameraEdit">
        <div className="row between">
          <Field
            type="text"
            cls="grow shotname"
            value={sc.name}
            label="Shot name"
            onChange={(name) => s.edit('Rename shot', (p) => (p.scene.name = name))}
          />
          <label className="row">
            Length
            <Field
              value={sc.duration}
              label="Shot duration"
              min={0.5}
              max={120}
              step={0.5}
              onChange={(v) => {
                s.setSt(0)
                s.edit('Retime shot', (p) => {
                  const scene = p.scene
                  for (const arr of [scene.keys, ...scene.actors.map((a) => a.keys)])
                    for (const k of arr) k.t = round((k.t * v) / scene.duration)
                  scene.duration = v
                })
              }}
            />
            s
          </label>
          <select value="" aria-label="Camera move" onChange={(e) => preset(e.target.value)}>
            <option value="" disabled>
              Camera move
            </option>
            {[
              'Still',
              'Push',
              'Pull',
              'Orbit',
              'Crane',
              'Truck',
              'Dolly zoom',
              'Crash zoom',
              'Bullet time',
              'Low',
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        <div className="row keysBar">
          <Button icon={Diamond} label="Set camera key" active={ix >= 0} click={() => apply(key)} />
          <div className="keyline">
            <input
              type="range"
              aria-label="Shot time"
              min="0"
              max={sc.duration}
              step={0.001}
              value={s.st}
              onChange={(e) => {
                s.setStagePlay(false)
                s.setSt(+e.target.value)
              }}
            />
            {sc.keys
              .filter((_, i) => sc.keys.length < 85 || i % Math.ceil(sc.keys.length / 84) === 0)
              .map((k) => (
                <i
                  title={k.t + ' s'}
                  key={k.t}
                  style={{ left: (k.t / sc.duration) * 100 + '%' }}
                  className={Math.abs(k.t - s.st) < 0.018 ? 'current' : ''}
                  onPointerDown={(e) => moveKey(k, e)}
                />
              ))}
            <span style={{ left: (s.st / sc.duration) * 100 + '%' }} />
          </div>
          <Button
            icon={Trash2}
            label="Delete camera key"
            disabled={ix < 0 || sc.keys.length === 1}
            click={() => s.edit('Delete key', (p) => p.scene.keys.splice(ix, 1))}
          />
        </div>
        <div className="row wrap settingsRow">
          <label>
            FOV{' '}
            <Field
              value={+key.fov.toFixed(1)}
              label="Lens field of view"
              min={5}
              max={130}
              onChange={(fov) => apply({ ...key, fov })}
            />
            °
          </label>
          <label>
            Roll{' '}
            <Field
              value={+key.roll.toFixed(1)}
              label="Roll"
              min={-360}
              max={360}
              onChange={(roll) => apply({ ...key, roll })}
            />
            °
          </label>
          <select
            value={key.ease}
            aria-label="Key easing"
            onChange={(e) => apply({ ...key, ease: e.target.value as Key['ease'] })}
          >
            <option value="linear">Linear</option>
            <option value="smooth">Ease in/out</option>
            <option value="hold">Cut</option>
          </select>
          <span className="spacer" />
          <span className="mono muted">
            {sc.keys.length} {sc.keys.length === 1 ? 'key' : 'keys'}
          </span>
        </div>
      </div>
      {s.modal === 'phone' && (
        <Modal
          title="Phone camera"
          close={() => {
            s.setModal(null)
            if (!connected) unpair()
          }}
        >
          {qr ? (
            <div className="pair">
              <img src={qr.src} />
              <h3>Scan with your phone</h3>
              <p>
                Use the same Wi-Fi as this Mac. Open the link in Safari or Chrome. Enable motion and hold the
                phone steady to center it.
              </p>
              <p>
                The local preview uses a temporary certificate. Verify the address <b>{qr.ip}</b> before
                opening. This link expires in an hour.
              </p>
              <p>
                For real position tracking on compatible AR phones, stand in a clear space and tap Track room.
                The phone sends position and rotation only. Your room camera stays on the device.
              </p>
              <details>
                <summary>Certificate fingerprint</summary>
                <code>{qr.fingerprint}</code>
              </details>
              {qr.ips.length > 1 && (
                <select value={qr.ip} onChange={(e) => pair(e.target.value)}>
                  {qr.ips.map((x) => (
                    <option key={x.address}>{x.address}</option>
                  ))}
                </select>
              )}
              <button className="subtle" onClick={() => navigator.clipboard.writeText(qr.url)}>
                Copy camera link
              </button>
            </div>
          ) : (
            <p>{warn || 'Starting a private camera link…'}</p>
          )}
        </Modal>
      )}
    </section>
  )
}
type DocType = import('./types').Doc

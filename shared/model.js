import { z } from 'zod'
export const uid = () => crypto.randomUUID().slice(0, 12)
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
export const round = (x) => Math.round(x * 10000) / 10000
const num = (a, b) => z.number().min(a).max(b)
const time = num(0, 86400),
  positive = num(0.025, 86400),
  ident = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
  hex = z.string().regex(/^#[0-9a-f]{6}$/i)
const vec = z.tuple([num(-2000, 2000), num(-2000, 2000), num(-2000, 2000)])
export const Camera = z.object({
  t: time,
  pos: vec,
  target: vec,
  fov: num(5, 130),
  roll: num(-720, 720).default(0),
  ease: z.enum(['linear', 'smooth', 'hold']).default('linear'),
})
export const setPieces = {
  portal: '5×4.4×0.48 circular opening, sill 0.48',
  doorway: '4×3.4×0.32 walk-through doorway 1.6 wide',
  loft: '6×3.6×0.23 wall with eight windows',
  arcade: '6.6×4×0.55 three arched passages centered at x=-2,0,2',
  parapet: '4×1.05×0.28 open balustrade',
  bleachers: '4×1.6×3.2 eight steps rising toward -Z',
  roadcase: '1.55×0.98×0.88 recessed equipment case',
  plinth: '1.74×1.05×1.74 round display pedestal',
  skylight: '5×0.2×5 roof with circular opening, elevate above set',
  tunnel: '4×3.5×4 walk-through tunnel along Z',
}
export const setGuide =
  'Sculta set pieces (width × height × depth, meters, pivot at base center): ' +
  Object.entries(setPieces)
    .map(([k, d]) => k + ' ' + d)
    .join(', ') +
  '. Use as editable actor shapes. Position the subject in an opening or let a foreground edge frame the shot. Keep paths clear.'
export const shapes = [
  'person',
  'box',
  'ball',
  'cylinder',
  'wall',
  'arch',
  'tree',
  'car',
  'stairs',
  'chair',
  'table',
  'light',
  'plane',
  'rock',
  'building',
  'astronaut',
  'screen',
  ...Object.keys(setPieces),
]
export const Actor = z.object({
  id: ident,
  name: z.string().max(100),
  shape: z.enum(shapes),
  pos: vec,
  scale: z.tuple([num(0.01, 500), num(0.01, 500), num(0.01, 500)]).default([1, 1, 1]),
  rotation: vec.default([0, 0, 0]),
  color: hex,
  visible: z.boolean().default(true),
  pose: z.enum(['stand', 'walk', 'run', 'sit', 'reach']).default('stand'),
  texture: ident.optional(),
  keys: z
    .array(z.object({ t: time, pos: vec, rotation: vec }))
    .max(600)
    .default([]),
})
export const Scene = z.object({
  name: z.string().max(100),
  duration: num(0.5, 120),
  set: z.enum(['desert', 'studio', 'night', 'blank']),
  sky: hex,
  ground: hex,
  sun: num(-360, 360),
  fog: num(0, 0.2).default(0.015),
  actors: z.array(Actor).max(250),
  keys: z.array(Camera).min(1).max(7500),
  references: z.array(ident).max(12).default([]),
  notes: z.string().max(12000).default(''),
})
export const Clip = z.object({
  id: ident,
  asset: ident.optional(),
  track: z.enum(['V1', 'V2', 'A1', 'A2', 'T1']),
  at: time,
  in: time.default(0),
  length: positive,
  speed: num(0.25, 4).default(1),
  volume: num(0, 3).default(1),
  zoom: num(0.1, 5).default(1),
  x: num(-1, 1).default(0),
  y: num(-1, 1).default(0),
  fit: z.enum(['cover', 'contain']).default('cover'),
  opacity: num(0, 1).default(1),
  fadeIn: time.default(0),
  fadeOut: time.default(0),
  tone: z.enum(['Original', 'Mono', 'Warm', 'Cool', 'Vivid']).default('Original'),
  text: z.string().max(600).optional(),
  color: hex.default('#ffffff'),
  size: num(8, 260).default(70),
  align: z.enum(['center', 'left', 'right']).default('center'),
})
export const Note = z.object({
  id: ident,
  t: time,
  text: z.string().max(2000),
  done: z.boolean().default(false),
})
export const Project = z.object({
  name: z.string().trim().min(1).max(100),
  ratio: z.enum(['16:9', '9:16', '1:1', '4:5', '2.39:1']),
  fps: z.literal([24, 25, 30, 60]),
  clips: z.array(Clip).max(3000),
  scene: Scene,
  media: z.array(ident).max(3000),
  notes: z.array(Note).max(1000),
  muted: z.array(z.string()).default([]),
  hidden: z.array(z.string()).default([]),
  shots: z.array(Scene).max(60).default([]),
})
export const end = (c) => round(c.at + c.length)
export const duration = (p) => Math.max(0, ...p.clips.map(end))
export const frameSize = (ratio, res = 720) => {
  const [a, b] = ratio.split(':').map(Number)
  return a > b ? [2 * Math.round((res * a) / b / 2), res] : [res, 2 * Math.round((res * b) / a / 2)]
}
export const transformAt = (keys, t) => {
  let hi = keys.findIndex((k) => k.t > t)
  if (hi < 0) return keys.at(-1)
  if (!hi) return keys[0]
  const a = keys[hi - 1],
    b = keys[hi]
  let f = (t - a.t) / (b.t - a.t)
  if (a.ease === 'hold') f = 0
  if (a.ease === 'smooth') f = f * f * (3 - 2 * f)
  const mix = (x, y) => x + (y - x) * f
  const lerp = (x, y) => x.map((v, i) => mix(v, y[i]))
  return {
    ...a,
    t,
    pos: lerp(a.pos, b.pos),
    ...(a.target
      ? { target: lerp(a.target, b.target), roll: mix(a.roll || 0, b.roll || 0), fov: mix(a.fov, b.fov) }
      : { rotation: lerp(a.rotation, b.rotation) }),
  }
}
export function upsert(keys, key, tolerance = 0.012) {
  return [...keys.filter((k) => Math.abs(k.t - key.t) > tolerance), key].sort((a, b) => a.t - b.t)
}
export function shot(move, d, focus = [0, 1, 0], radius = 5, angle = 0, fov = 43) {
  const n = ['Orbit', 'Bullet time'].includes(move) ? 60 : move === 'Dolly zoom' ? 24 : 1
  return Array.from({ length: n + 1 }, (_, i) => {
    const f = i / n,
      a = angle + (move === 'Orbit' ? f * Math.PI * 1.1 : move === 'Bullet time' ? 2 * Math.PI * f : 0)
    let r = radius * ({ Push: 1 - 0.55 * f, Pull: 1 + 0.8 * f, 'Dolly zoom': 1 - 0.55 * f }[move] ?? 1)
    let x = move === 'Truck' ? (f - 0.5) * r : 0,
      y = move === 'Crane' ? r * (0.03 + f * 0.95) : move === 'Low' ? -0.7 : 0.55
    return {
      t: round(f * d),
      pos: [focus[0] + r * Math.sin(a) + x, focus[1] + y, focus[2] + r * Math.cos(a)],
      target: [...focus],
      fov:
        move === 'Crash zoom'
          ? i
            ? 14
            : 70
          : move === 'Dolly zoom'
            ? clamp((360 / Math.PI) * Math.atan((Math.tan((fov * Math.PI) / 360) * radius) / r), 5, 125)
            : fov,
      roll: 0,
      ease: n === 1 ? 'smooth' : 'linear',
    }
  })
}
export function actor(shape, i = 0) {
  return Actor.parse({
    id: uid(),
    shape,
    name: shape[0].toUpperCase() + shape.slice(1) + ' ' + (i + 1),
    color: ['#df6742', '#68b2bf', '#e3bd74', '#c1bccd'][i % 4],
    pos: [0, 0, 0],
  })
}
export function newProject(name = 'Untitled film', demo = false) {
  const hero = { ...actor('astronaut'), name: 'Explorer', color: '#ec5120', rotation: [0, -24, 0] }
  const arch = (x, z, s) => ({
    ...actor('arch'),
    name: 'Sandstone gate',
    pos: [x, 0, z],
    scale: [s, s, 0.65 * s],
    color: '#da8961',
  })
  return Project.parse({
    name,
    ratio: '16:9',
    fps: 24,
    media: [],
    clips: [],
    notes: [],
    scene: {
      name: demo ? 'The crossing' : 'Shot 01',
      duration: 5,
      set: demo ? 'desert' : 'studio',
      sky: demo ? '#5295a9' : '#8e9cab',
      ground: demo ? '#d99769' : '#9a9b9e',
      sun: demo ? -62 : 42,
      actors: demo
        ? [hero, arch(0.7, -3, 1.65), arch(1.15, -8, 2.1), arch(1.5, -15, 2.4)]
        : [actor('person')],
      keys: demo ? shot('Push', 5, [0, 1.18, 0], 6, -0.38, 35) : shot('Still', 5),
    },
  })
}
export function makeClip(asset, at, track) {
  return Clip.parse({
    id: uid(),
    asset: asset.id,
    at: round(at),
    track: track || (asset.kind === 'audio' ? 'A1' : 'V1'),
    length: asset.kind === 'image' ? 4 : Math.max(0.04, asset.duration),
  })
}
export function split(p, id, t) {
  const c = p.clips.find((c) => c.id === id)
  if (!c || t - c.at < 0.025 || end(c) - t < 0.025)
    throw Error('Place the playhead inside the selected clip.')
  const next = {
    ...c,
    id: uid(),
    at: round(t),
    in: round(c.in + (t - c.at) * c.speed),
    length: round(end(c) - t),
    fadeIn: 0,
  }
  c.length = round(t - c.at)
  c.fadeOut = 0
  p.clips.splice(p.clips.indexOf(c) + 1, 0, next)
  return next.id
}
export function removeRange(p, start, stop) {
  if (stop <= start) throw Error('Empty cut range')
  p.clips = p.clips.flatMap((c) => {
    if (end(c) <= start) return [c]
    if (c.at >= stop) return [{ ...c, at: round(c.at - (stop - start)) }]
    const items = []
    if (start - c.at >= 0.025) items.push({ ...c, length: round(start - c.at), fadeOut: 0 })
    if (end(c) - stop >= 0.025)
      items.push({
        ...c,
        id: items.length ? uid() : c.id,
        at: start,
        in: round(c.in + (stop - c.at) * c.speed),
        length: round(end(c) - stop),
        fadeIn: 0,
      })
    return items
  })
  p.notes.forEach((n) => (n.t = round(n.t <= start ? n.t : Math.max(start, n.t - stop + start))))
}
export function validate(doc, library) {
  const p = Project.parse(doc)
  const assets = new Map(library.map((a) => [a.id, a]))
  if (p.media.some((id) => !assets.has(id))) throw Error('Unknown media item')
  const ids = new Set()
  for (const c of p.clips) {
    if (ids.has(c.id)) throw Error('Duplicate clip ID')
    ids.add(c.id)
    if (c.track === 'T1') {
      if (!c.text?.trim()) throw Error('Enter title text')
      continue
    }
    const a = assets.get(c.asset)
    if (!a || !p.media.includes(a.id)) throw Error('Clip has no source')
    if (c.track.startsWith('V') && a.kind === 'audio') throw Error('Audio belongs on an audio track')
    if (c.track.startsWith('A') && !a.audio) throw Error('This source has no audio')
    if (a.kind !== 'image' && c.in + c.length * c.speed > a.duration + 0.025)
      throw Error('Trim exceeds the source duration')
  }
  for (const s of [p.scene, ...p.shots]) {
    if (new Set(s.actors.map((a) => a.id)).size !== s.actors.length) throw Error('Duplicate object ID')
    for (const id of [...s.references, ...s.actors.map((a) => a.texture).filter(Boolean)])
      if (!p.media.includes(id) || assets.get(id)?.kind !== 'image') throw Error('Unknown reference image')
    for (const keys of [s.keys, ...s.actors.map((a) => a.keys)]) {
      keys.sort((a, b) => a.t - b.t)
      if (keys.some((k, i) => k.t > s.duration + 0.001 || (i && k.t === keys[i - 1].t)))
        throw Error('Each key needs a unique time inside the shot')
    }
  }
  return p
}

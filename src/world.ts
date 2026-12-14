import * as T from 'three'
import solids from './setpieces.json'
// One shared geometry per piece per stage. The normal stage disposal releases the buffers.
function solidGeometry(shape: string) {
  const { pts, indices } = solids[shape as keyof typeof solids]
  const geo = new T.BufferGeometry()
  const xyz = new Float32Array(indices.length * 3)
  for (let i = 0; i < indices.length; i++) {
    const base = indices[i] * 3
    for (let k = 0; k < 3; k++) xyz[i * 3 + k] = pts[base + k]
  }
  geo.setAttribute('position', new T.BufferAttribute(xyz, 3))
  geo.computeVertexNormals()
  return geo
}
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { transformAt } from '../shared/model'
import type { Stage, Key, Prop } from './types'
export const rad = Math.PI / 180
const box = new T.BoxGeometry(),
  orb = new T.SphereGeometry(0.5, 32, 20),
  tube = new T.CylinderGeometry(0.5, 0.5, 1, 36),
  rock = new T.DodecahedronGeometry(0.5, 0)
const soft = new RoundedBoxGeometry(1, 1, 1, 3, 0.14),
  caps = new T.CapsuleGeometry(0.5, 0.65, 6, 16)
type Parent = T.Object3D
function mesh(
  parent: Parent,
  g: T.BufferGeometry,
  c: string | T.Material,
  x: number,
  y: number,
  z: number,
  w = 1,
  h = 1,
  d = 1,
) {
  const m = new T.Mesh(
    g,
    typeof c === 'string' ? new T.MeshStandardMaterial({ color: c, roughness: 0.78 }) : c,
  )
  m.scale.set(w, h, d)
  m.position.set(x, y, z)
  m.castShadow = m.receiveShadow = true
  parent.add(m)
  return m
}
function group(parent: Parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
const ink = '#212832',
  ivory = '#f1e3c8'
function human(p: Parent, c: string, suit: boolean) {
  const body = group(p, 0, 0.94)
  body.name = 'body'
  const w = suit ? 1 : 0.83
  mesh(body, soft, c, 0, 0.29, 0, 0.49 * w, 0.61, 0.31 * w)
  mesh(body, soft, ink, 0, 0.02, 0, 0.47 * w, 0.105, 0.325 * w)
  mesh(body, tube, ink, 0, 0.61, 0, 0.23, 0.145, 0.23)
  const head = group(body, 0, 0.76, 0)
  head.name = 'head'
  if (suit) {
    mesh(head, orb, ivory, 0, 0.045, 0, 0.438, 0.438, 0.433)
    mesh(head, orb, ink, 0, 0.045, 0.052, 0.433, 0.363, 0.431)
    mesh(
      head,
      orb,
      new T.MeshPhysicalMaterial({ color: '#182332', clearcoat: 1, roughness: 0.18 }),
      0,
      0.055,
      0.091,
      0.414,
      0.321,
      0.382,
    )
    mesh(head, soft, '#f1be81', 0.042, 0.12, 0.262, 0.16, 0.012, 0.009).rotation.z = 0.12
    mesh(body, tube, ivory, 0, 0.606, 0, 0.4, 0.055, 0.4)
    mesh(body, soft, ink, 0, 0.32, -0.247, 0.48, 0.65, 0.265)
    mesh(body, soft, ivory, 0, 0.355, -0.29, 0.41, 0.55, 0.23)
    mesh(body, soft, ink, 0, 0.335, 0.16, 0.25, 0.19, 0.047)
    for (let i = 0; i < 4; i++)
      mesh(body, box, i === 1 ? '#fd5a22' : ivory, -0.08 + i * 0.05, 0.34, 0.19, 0.032, 0.054, 0.012)
  } else mesh(head, orb, c, 0, 0.013, 0.005, 0.285, 0.35, 0.3)
  for (const sign of [-1, 1]) {
    const leg = group(body, sign * 0.128, -0.04)
    leg.name = 'leg' + sign
    mesh(leg, caps, c, 0, -0.205, 0, 0.21 * w, 0.303, 0.247 * w)
    const knee = group(leg, 0, -0.4)
    knee.name = 'knee' + sign
    mesh(knee, orb, ink, 0, 0, 0, 0.191, 0.175, 0.201)
    mesh(knee, caps, c, 0, -0.205, 0, 0.193 * w, 0.267, 0.213 * w)
    mesh(knee, soft, ink, 0, -0.414, 0.044, 0.2 * w, 0.172, 0.326)
    const arm = group(body, sign * 0.297 * w, 0.477)
    arm.name = 'arm' + sign
    mesh(arm, caps, c, 0, -0.102, 0, 0.183 * w, 0.253, 0.205 * w)
    const elbow = group(arm, 0, -0.28)
    elbow.rotation.x = -0.24
    mesh(elbow, caps, c, 0, -0.142, 0.012, 0.16 * w, 0.21, 0.175 * w)
    mesh(elbow, orb, suit ? ink : c, 0, -0.34, 0.012, 0.155 * w, 0.187, 0.153 * w)
    if (suit) {
      mesh(leg, tube, ink, 0, -0.2, 0, 0.224, 0.055, 0.25)
      mesh(knee, tube, ivory, 0, -0.228, 0, 0.202, 0.065, 0.227)
      mesh(knee, soft, ink, 0, 0, 0.088, 0.14, 0.129, 0.08)
      mesh(arm, tube, ivory, 0, -0.14, 0, 0.19, 0.087, 0.213)
      mesh(elbow, tube, ink, 0, -0.225, 0.012, 0.164, 0.073, 0.18)
      mesh(head, tube, ivory, 0.219 * sign, 0.042, 0, 0.152, 0.03, 0.152).rotation.z = Math.PI / 2
      mesh(body, soft, ink, 0.175 * sign, 0.29, 0.151, 0.045, 0.5, 0.04)
      mesh(body, soft, ivory, 0.184 * sign, 0.025, 0.163, 0.12, 0.145, 0.078)
    }
  }
}
function pose(g: Parent, mode: string, t: number) {
  const body = g.getObjectByName('body')!
  const run = mode === 'run',
    walk = mode === 'walk' || run,
    sit = mode === 'sit',
    phase = t * (run ? 11 : 6.4)
  body.position.y = sit ? 0.54 : walk ? 0.917 + 0.035 * Math.cos(phase * 2) : 0.94
  body.rotation.x = run ? 0.17 : 0
  for (const sign of [-1, 1]) {
    const swing = Math.sin(phase) * sign
    body.getObjectByName('leg' + sign)!.rotation.x = sit
      ? -1.57
      : walk
        ? swing * (run ? 0.9 : 0.55) - 0.18
        : sign * 0.074
    body.getObjectByName('knee' + sign)!.rotation.x = sit
      ? 1.57
      : walk
        ? Math.max(0, Math.cos(phase) * sign) * (run ? 1.12 : 0.61)
        : 0
    const arm = body.getObjectByName('arm' + sign)!
    arm.rotation.x = walk ? -swing * (run ? 1 : 0.47) : mode === 'reach' ? -1.45 : sit ? -0.65 : sign * 0.08
    arm.rotation.z = sign * (mode === 'reach' ? 0.33 : 0.109)
  }
}
function buildActor(a: Prop, textures: Map<string, T.Texture>, kit: Map<string, T.BufferGeometry>) {
  const g = new T.Group(),
    c = a.color
  g.userData.id = a.id
  if (Object.hasOwn(solids, a.shape)) {
    if (!kit.has(a.shape)) kit.set(a.shape, solidGeometry(a.shape))
    mesh(g, kit.get(a.shape)!, c, 0, 0, 0)
    return g
  }
  switch (a.shape) {
    case 'astronaut':
    case 'person':
      human(g, c, a.shape === 'astronaut')
      break
    case 'cylinder':
      mesh(g, tube, c, 0, 0.6, 0, 0.88, 1.2, 0.88)
      break
    case 'ball':
      mesh(g, orb, c, 0, 0.5, 0)
      break
    case 'wall':
      mesh(g, box, c, 0, 1.5, 0, 4, 3, 0.16)
      break
    case 'arch': {
      const s = new T.Shape()
      s.moveTo(-2.4, 0)
      s.lineTo(-1.1, 0)
      s.lineTo(-1.1, 1.62)
      s.absarc(0, 1.62, 1.1, Math.PI, 0, true)
      s.lineTo(1.1, 0)
      s.lineTo(2.4, 0)
      s.lineTo(2.4, 3.6)
      s.lineTo(-2.4, 3.6)
      s.closePath()
      mesh(
        g,
        new T.ExtrudeGeometry(s, {
          depth: 0.72,
          bevelThickness: 0.022,
          bevelSize: 0.022,
          bevelSegments: 2,
          curveSegments: 56,
        }),
        c,
        0,
        0,
        -0.36,
      )
      break
    }
    case 'tree':
      mesh(g, tube, '#634337', 0, 0.95, 0, 0.21, 1.9, 0.21)
      for (let i = 0; i < 4; i++)
        mesh(g, rock, c, Math.sin(i * 3.5) * 0.46, 2 + i * 0.24, Math.cos(i * 3.5) * 0.4, 1.6, 1.83, 1.45)
      break
    case 'car':
      mesh(g, soft, c, 0, 0.61, 0, 1.86, 0.8, 4.2)
      mesh(g, soft, ink, 0, 1.11, -0.14, 1.69, 0.88, 2.58)
      mesh(g, soft, c, 0, 1.526, -0.142, 1.5, 0.1, 2)
      for (const i of [-1, 1])
        for (const j of [-1, 1]) {
          mesh(g, tube, ink, i * 0.9, 0.365, j * 1.32, 0.73, 0.238, 0.73).rotation.z = Math.PI / 2
          mesh(g, tube, '#949aa2', i * 1.025, 0.365, j * 1.32, 0.425, 0.02, 0.425).rotation.z = Math.PI / 2
          mesh(g, soft, j === 1 ? ivory : '#ec3210', i * 0.601, 0.73, j * 2.09, 0.42, 0.128, 0.051)
        }
      break
    case 'stairs':
      for (let i = 0; i < 8; i++) mesh(g, box, c, 0, (i + 1) * 0.1, -i * 0.33, 2.1, 0.2 * (i + 1), 0.33)
      break
    case 'table':
    case 'chair': {
      const chair = a.shape === 'chair',
        w = chair ? 0.6 : 1.8,
        h = chair ? 0.47 : 0.8,
        d = chair ? 0.55 : 1
      mesh(g, soft, c, 0, h, 0, w, 0.096, d)
      if (chair) mesh(g, soft, c, 0, 0.77, -0.25, w, 0.58, 0.075)
      for (const i of [-1, 1])
        for (const j of [-1, 1])
          mesh(g, box, ink, i * (w / 2 - 0.07), h / 2, j * (d / 2 - 0.07), 0.06, h, 0.06)
      break
    }
    case 'rock':
      mesh(g, rock, c, 0, 0.25, 0, 1.3, 0.98, 1.03)
      break
    case 'plane':
      mesh(g, box, c, 0, 0, 0, 6, 0.03, 6)
      break
    case 'light': {
      const l = new T.PointLight(c, 28, 16)
      l.position.y = 1.6
      g.add(l)
      mesh(g, orb, new T.MeshBasicMaterial({ color: c }), 0, 1.6, 0, 0.22, 0.22, 0.22)
      break
    }
    case 'screen':
      mesh(
        g,
        new T.PlaneGeometry(3.2, 1.8),
        new T.MeshBasicMaterial({
          color: a.texture ? '#ffffff' : c,
          map: textures.get(a.texture || '') || null,
          side: T.DoubleSide,
          transparent: true,
        }),
        0,
        0.9,
        0,
      )
      break
    case 'building':
      mesh(g, box, c, 0, 4, 0, 4, 8, 4)
      for (let i = 0; i < 6; i++) mesh(g, box, ink, 0, 1.1 + i * 1.13, 0, 4.02, 0.56, 4.02)
      break
    default:
      mesh(g, box, c, 0, 0.5, 0)
  }
  return g
}
function terrain(scene: T.Scene, s: Stage) {
  let seed = 789
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const desert = s.set === 'desert'
  const floor = new T.PlaneGeometry(220, 220, desert ? 280 : 1, desert ? 280 : 1)
  floor.rotateX(-Math.PI / 2)
  if (desert) {
    const a = floor.attributes.position
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i),
        z = a.getZ(i),
        r = Math.sqrt(x * x + z * z)
      a.setY(
        i,
        Math.min(1, Math.max(0, (r - 3) / 17)) *
          (0.58 * Math.sin(x * 0.57 + z * 0.32) + 0.42 * Math.cos(z * 0.7) + rand() * 0.09),
      )
    }
    floor.computeVertexNormals()
  }
  const ground = mesh(scene, floor, s.ground, 0, -0.012, 0)
  ground.castShadow = false
  if (s.set === 'studio') {
    const grid = new T.GridHelper(120, 120, 0x465059, 0x78818c)
    scene.add(grid)
  }
  if (!desert) return
  const colors = ['#994c31', '#c3754a', '#803d32', '#b76442', '#f2b379']
  for (let i = 0; i < 68; i++) {
    let angle = i * 2.4,
      r = 23 + rand() * 48,
      h = 1 + rand() * 8
    const m = mesh(
      scene,
      rock,
      colors[i % 4],
      Math.sin(angle) * r,
      -1,
      Math.cos(angle) * r,
      9 + rand() * 18,
      h * 1.68,
      8 + rand() * 8,
    )
    m.rotation.y = angle
    m.castShadow = false
  }
  const stones = new T.InstancedMesh(rock, new T.MeshStandardMaterial({ roughness: 0.91 }), 1700)
  const o = new T.Object3D()
  for (let i = 0; i < stones.count; i++) {
    let a = i * 2.4,
      r = 0.55 + rand() ** 1.6 * 18,
      b = (0.018 + rand() ** 6 * 0.33) * Math.min(1, r / 4)
    o.position.set(Math.sin(a) * r, 0, Math.cos(a) * r)
    o.scale.set(b * 1.25, b * 0.66, b)
    o.rotation.set(0, a, rand() * 0.66)
    o.updateMatrix()
    stones.setMatrixAt(i, o.matrix)
    stones.setColorAt(i, new T.Color(colors[i % 5]))
  }
  stones.castShadow = stones.receiveShadow = true
  scene.add(stones)
}
export function setCamera(cam: T.PerspectiveCamera, k: Key) {
  cam.position.fromArray(k.pos)
  cam.lookAt(...k.target)
  cam.rotateZ(k.roll * rad)
  cam.fov = k.fov
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld()
}
export function readCamera(cam: T.PerspectiveCamera, dist: number, t: number): Key {
  const target = cam.getWorldDirection(new T.Vector3()).multiplyScalar(dist).add(cam.position)
  const roll = new T.Euler().setFromQuaternion(cam.quaternion, 'YXZ').z / rad
  return { t, pos: cam.position.toArray(), target: target.toArray(), roll, fov: cam.fov, ease: 'linear' }
}
export function world(s: Stage, quality = 1) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(42, 16 / 9, 0.025, 400)
  scene.background = new T.Color(s.sky)
  scene.fog = new T.FogExp2(s.set === 'desert' ? '#f4c694' : s.sky, s.fog)
  const sky = new T.Mesh(
    new T.SphereGeometry(250, 40, 30),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new T.Color(s.sky) },
        horizon: {
          value: new T.Color(s.set === 'desert' ? '#ffd7a5' : s.sky).multiplyScalar(
            s.set === 'night' ? 0.3 : 1.25,
          ),
        },
      },
      vertexShader:
        'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 v;uniform vec3 top,horizon;void main(){vec3 d=normalize(v);float h=clamp(d.y*2.7,0.,1.);vec3 color=mix(horizon,top,pow(h,.42));gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
  }`,
    }),
  )
  scene.add(sky)
  const sun = new T.DirectionalLight(
    s.set === 'desert' ? '#ffdeac' : '#fff6e8',
    s.set === 'night' ? 0.6 : 3.05,
  )
  sun.position.set(Math.sin(s.sun * rad) * 18, s.set === 'desert' ? 6 : 15, Math.cos(s.sun * rad) * 18)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(quality > 1 ? 2048 : 1024)
  Object.assign(sun.shadow.camera, { left: -10, right: 10, bottom: -10, top: 10, near: 0.5, far: 55 })
  sun.shadow.normalBias = 0.012
  sun.shadow.bias = -0.00012
  scene.add(
    sun,
    new T.HemisphereLight(
      '#d6ecff',
      s.set === 'desert' ? '#e09a75' : '#a8acbc',
      s.set === 'night' ? 0.45 : s.set === 'desert' ? 0.85 : 1.65,
    ),
  )
  terrain(scene, s)
  const kit = new Map<string, T.BufferGeometry>(),
    objects = new Map<string, T.Group>(),
    textures = new Map<string, T.Texture>(),
    loaded: Promise<void>[] = []
  for (const a of s.actors) {
    if (a.texture && !textures.has(a.texture)) {
      const texture = new T.TextureLoader().load('/media/' + a.texture)
      texture.colorSpace = T.SRGBColorSpace
      textures.set(a.texture, texture)
      loaded.push(
        new Promise((resolve, reject) => {
          const until = Date.now() + 20000
          const poll = () =>
            texture.image
              ? resolve()
              : Date.now() > until
                ? reject(Error('Reference image could not load'))
                : setTimeout(poll, 40)
          poll()
        }),
      )
    }
    const g = buildActor(a, textures, kit)
    objects.set(a.id, g)
    scene.add(g)
  }
  function apply(t: number, override?: Key) {
    for (const a of s.actors) {
      const obj = objects.get(a.id)!,
        k = a.keys.length ? transformAt(a.keys, t) : a
      obj.position.fromArray(k.pos)
      obj.scale.fromArray(a.scale)
      obj.rotation.set(k.rotation[0] * rad, k.rotation[1] * rad, k.rotation[2] * rad, 'YXZ')
      obj.visible = a.visible
      if (['person', 'astronaut'].includes(a.shape)) pose(obj, a.pose, t)
    }
    setCamera(camera, override || transformAt(s.keys, t))
    sky.position.copy(camera.position)
  }
  function dispose() {
    scene.traverse((o) => {
      if (o instanceof T.Mesh || o instanceof T.Line) {
        o.geometry.dispose()
        ;(Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose())
      }
      if (o instanceof T.InstancedMesh) o.dispose()
    })
    sun.shadow.dispose()
    textures.forEach((t) => t.dispose())
  }
  apply(0)
  return { scene, camera, objects, apply, dispose, ready: Promise.all(loaded) }
}
export function renderer(canvas: HTMLCanvasElement) {
  const r = new T.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  })
  r.shadowMap.enabled = true
  r.shadowMap.type = T.PCFShadowMap
  return r
}

import { clamp, transformAt } from './model.js'

const environment = (a) => a.visible && !a.texture && !['person', 'astronaut', 'screen'].includes(a.shape)
export function isQuarter(k) {
  const [x, y, z] = k.pos.map((v, i) => v - k.target[i])
  const yaw = (Math.atan2(Math.abs(x), Math.abs(z)) * 180) / Math.PI
  return (
    k.pos[1] >= 0.5 &&
    yaw >= 25 &&
    yaw <= 65 &&
    Math.hypot(x, z) > 0.5 &&
    Math.abs(y) <= Math.hypot(x, z) * 0.5 &&
    !k.roll
  )
}

export function validateLocation(scene) {
  if (scene.actors.length < 4 || scene.actors.some((a) => !environment(a) || a.keys.length))
    throw Error(
      'Use at least four stationary visible environment objects. No people, screens, textures or actor keyframes.',
    )
  if (scene.keys.length !== 1 || scene.keys[0].t !== 0 || !isQuarter(scene.keys[0]))
    throw Error(
      'Use one level three-quarter camera at t=0 with similar absolute X and Z distances to target, little vertical tilt and roll 0.',
    )
}

// Work on a separate guide. Never change the camera or tracks used for filming.
export function quarterScene(scene, time, corner = 'auto') {
  const actors = scene.actors.filter(environment)
  if (!actors.length)
    throw Error(
      'Place a wall, set piece or prop on stage first. Cast and screens stay out of location images.',
    )
  const k = transformAt(scene.keys, time)
  const [x, y, z] = k.pos.map((v, i) => v - k.target[i])
  const [sx, sz] =
    corner === 'auto'
      ? [Math.sign(x) || 1, Math.sign(z) || 1]
      : [corner.includes('left') ? -1 : 1, corner.includes('back') ? -1 : 1]
  const d = Math.max(3, Math.hypot(x, z))
  const target = [k.target[0], clamp(k.target[1], 0.7, 2.7), k.target[2]]
  const camera =
    corner === 'auto' && isQuarter(k)
      ? k
      : {
          ...k,
          target,
          pos: [
            target[0] + sx * d * 0.643,
            clamp(target[1] + clamp(y, -0.18 * d, 0.18 * d), 0.7, 3.2),
            target[2] + sz * d * 0.766,
          ],
          fov: clamp(k.fov, 35, 65),
          roll: 0,
        }
  return { ...scene, set: scene.set === 'studio' ? 'blank' : scene.set, actors, keys: [{ ...camera, t: 0 }] }
}

// Pan within the diagonal range for this quadrant, preserving the camera position.
export function frameGuide(key, widen, pan) {
  const [dx, , dz] = key.pos.map((v, i) => v - key.target[i])
  const yaw = Math.atan2(dx, dz)
  const mid = Math.sign(dx) * (dz > 0 ? 45 : 135)
  const a = (clamp((yaw * 180) / Math.PI - pan, mid - 19, mid + 19) * Math.PI) / 180
  const d = Math.hypot(dx, dz)
  return {
    ...key,
    fov: Math.min(110, key.fov + widen),
    target: pan ? [key.pos[0] - Math.sin(a) * d, key.target[1], key.pos[2] - Math.cos(a) * d] : key.target,
  }
}

import * as T from 'three'
import { setCamera, readCamera, rad } from './world'
import { clamp, round } from '../shared/model'
import type { Key } from './types'
export class Rig {
  cam = new T.PerspectiveCamera()
  center = new T.Quaternion()
  first: T.Quaternion | null = null
  target = new T.Quaternion()
  device = new T.Quaternion()
  move = [0, 0]
  look = [0, 0]
  drift = new T.Vector3()
  sway = new T.Vector3()
  sensor = false
  stamp = 0
  last = 0
  dist = 5
  tracked = false
  anchor: T.Vector3 | null = null
  heading = new T.Quaternion()
  desiredOffset = new T.Vector3()
  offset = new T.Vector3()
  damping = 25
  pan = 0
  tilt = 0
  reset(k: Key) {
    this.tracked = false
    this.anchor = null
    this.offset.setScalar(0)
    this.desiredOffset.setScalar(0)
    this.sensor = false
    this.move = [0, 0]
    this.look = [0, 0]
    this.last = this.stamp = 0
    setCamera(this.cam, k)
    this.dist = Math.max(0.1, this.cam.position.distanceTo(new T.Vector3(...k.target)))
    this.center.copy(this.cam.quaternion)
    this.target.copy(this.center)
    this.first = null
    this.pan = this.tilt = 0
    this.drift.setScalar(0)
    this.sway.setScalar(0)
  }
  // Rebase when tracking starts or resumes. Never snap back to a previous room origin.
  rebase(tracked: boolean) {
    this.cam.position.add(this.offset)
    this.offset.setScalar(0)
    this.desiredOffset.setScalar(0)
    this.center.copy(this.cam.quaternion)
    this.target.copy(this.center)
    this.first = null
    this.anchor = null
    this.pan = this.tilt = 0
    this.tracked = tracked
    this.sensor = tracked
    this.drift.setScalar(0)
    this.sway.setScalar(0)
  }
  message(m: any) {
    const finite = (n: any) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 5000
    if (m.type === 'smoothing' && [12, 25, 60].includes(m.value)) this.damping = m.value
    if (m.type === 'tracking') this.rebase(m.value === true)
    if (
      m.type === 'pose' &&
      Array.isArray(m.p) &&
      m.p.length === 3 &&
      m.p.every(finite) &&
      Array.isArray(m.q) &&
      m.q.length === 4 &&
      m.q.every(finite)
    ) {
      this.device.fromArray(m.q)
      if (Math.abs(this.device.lengthSq() - 1) > 0.04) return
      this.device.normalize()
      if (!this.tracked) this.rebase(true)
      const position = new T.Vector3().fromArray(m.p)
      if (!this.anchor || !this.first) {
        this.anchor = position.clone()
        this.first = this.device.clone().invert()
        const yaw = (q: T.Quaternion) => new T.Euler().setFromQuaternion(q, 'YXZ').y
        this.heading.setFromAxisAngle(new T.Vector3(0, 1, 0), yaw(this.center) - yaw(this.device))
      }
      this.target.copy(this.center).multiply(this.first).multiply(this.device)
      this.desiredOffset.copy(position).sub(this.anchor).applyQuaternion(this.heading).clampLength(0, 100)
    }
    if (m.type === 'pad' && finite(m.x) && finite(m.y))
      this[m.side === 'move' ? 'move' : 'look'] = [clamp(m.x, -1, 1), clamp(m.y, -1, 1)]
    if (m.type === 'fov' && finite(m.value)) this.cam.fov = clamp(m.value, 10, 115)
    if (m.type === 'motion' && [m.a, m.b, m.g, m.o].every(finite)) {
      if (this.tracked) return
      this.sensor = true
      this.device.setFromEuler(new T.Euler(m.b * rad, m.a * rad, -m.g * rad, 'YXZ'))
      this.device
        .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2))
        .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -m.o * rad))
      if (!this.first) this.first = this.device.clone().invert()
      this.target.copy(this.center).multiply(this.first).multiply(this.device)
      if (Array.isArray(m.accel) && m.accel.length === 3 && m.accel.every(finite)) {
        const dt = clamp((performance.now() - this.stamp) / 1000, 0, 0.05)
        this.stamp = performance.now()
        const a = new T.Vector3()
          .fromArray(m.accel)
          .applyAxisAngle(new T.Vector3(0, 0, 1), -m.o * rad)
          .applyQuaternion(this.cam.quaternion)
        this.drift.addScaledVector(a, dt * 0.9).clampLength(0, 0.75)
      }
    }
  }
  update(t: number, now: number) {
    const dt = clamp((now - this.last) / 1000, 0, 0.09)
    this.last = now
    this.pan -= this.look[0] * dt * 1.2
    if (this.sensor) this.cam.position.y -= this.look[1] * dt * 2
    else this.tilt = clamp(this.tilt - this.look[1] * dt, -1.56, 1.56)
    const q = new T.Quaternion()
      .setFromAxisAngle(new T.Vector3(0, 1, 0), this.pan)
      .multiply(this.target)
      .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), this.tilt))
    const blend = 1 - Math.exp(-dt * this.damping)
    this.cam.quaternion.slerp(q, blend)
    this.offset.lerp(this.desiredOffset, blend)
    this.cam.translateX(this.move[0] * dt * 2.6)
    this.cam.translateZ(this.move[1] * dt * 2.6)
    this.drift.multiplyScalar(Math.exp(-dt * 4.5))
    this.sway
      .addScaledVector(this.drift, dt)
      .multiplyScalar(Math.exp(-dt * 2))
      .clampLength(0, 0.17)
    this.cam.position.add(this.sway).add(this.offset)
    const k = readCamera(this.cam, this.dist, round(t))
    this.cam.position.sub(this.sway).sub(this.offset)
    return k
  }
}

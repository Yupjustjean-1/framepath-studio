/** WebXR positions are in metres. Keep camera imagery entirely inside the device's AR runtime. */
export async function trackRoom(
  root: HTMLElement,
  send: (message: unknown) => void,
  state: (session: XRSession | null) => void,
  note: (text: string) => void,
) {
  const xr = navigator.xr
  if (!xr) throw Error('Room tracking is unavailable on this phone.')
  const session = await xr.requestSession('immersive-ar', {
    requiredFeatures: ['local', 'dom-overlay'],
    domOverlay: { root },
  })
  let disposed = false,
    gl: WebGLRenderingContext | null = null
  const stop = () => {
    if (disposed) return
    disposed = true
    send({ type: 'tracking', value: false })
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    state(null)
    note('')
  }
  session.addEventListener('end', stop, { once: true })
  try {
    if (!root.isConnected) throw Error('Camera panel is closed.')
    gl = document.createElement('canvas').getContext('webgl', { alpha: true, xrCompatible: true })
    if (!gl) throw Error('This phone cannot start AR. Try Enable motion.')
    await gl.makeXRCompatible()
    if (disposed) return
    const layer = new XRWebGLLayer(session, gl, {
      antialias: false,
      depth: false,
      framebufferScaleFactor: 0.4,
    })
    session.updateRenderState({ baseLayer: layer })
    const space = await session.requestReferenceSpace('local')
    if (disposed) return
    state(session)
    let last = -Infinity,
      tracking = false
    const reset = () => {
      tracking = false
      note('Finding your position…')
    }
    space.addEventListener('reset', reset)
    reset()
    const tick = (timestamp: number, frame: XRFrame) => {
      if (disposed) return
      session.requestAnimationFrame(tick)
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, layer.framebuffer)
      gl!.clearColor(0, 0, 0, 0)
      gl!.clear(gl!.COLOR_BUFFER_BIT)
      if (timestamp - last < 14) return
      last = timestamp
      const pose = frame.getViewerPose(space)
      if (!pose || pose.emulatedPosition) {
        if (tracking) reset()
        return
      }
      if (!tracking) {
        send({ type: 'tracking', value: true })
        tracking = true
        note('')
      }
      const { position: p, orientation: q } = pose.transform
      send({ type: 'pose', p: [p.x, p.y, p.z], q: [q.x, q.y, q.z, q.w] })
    }
    session.requestAnimationFrame(tick)
  } catch (e) {
    stop()
    await session.end().catch(() => {})
    throw e
  }
}

import { Muxer, ArrayBufferTarget } from 'mp4-muxer'
import { renderer, world } from './world'
import type { Doc } from './types'
import { frameSize } from '../shared/model'
export async function renderScene(
  p: Doc,
  at: number | null,
  res: number,
  onProgress: (v: number) => void,
  signal?: AbortSignal,
) {
  const [width, height] = frameSize(p.ratio, res)
  const canvas = document.createElement('canvas')
  const r = renderer(canvas),
    w = world(p.scene, 2)
  r.setSize(width, height, false)
  w.camera.aspect = width / height
  try {
    await w.ready
    if (at !== null) {
      w.apply(at)
      r.render(w.scene, w.camera)
      return await new Promise<Blob>((ok, no) =>
        canvas.toBlob((b) => (b ? ok(b) : no(Error('No frame'))), 'image/png'),
      )
    }
    return await encodeFrames(
      canvas,
      p.fps,
      Math.round(p.fps * p.scene.duration),
      (i) => {
        w.apply(i / p.fps)
        r.render(w.scene, w.camera)
      },
      onProgress,
      signal,
    )
  } finally {
    w.dispose()
    r.dispose()
    r.forceContextLoss()
  }
}

export async function encodeFrames(
  canvas: HTMLCanvasElement,
  fps: number,
  total: number,
  draw: (i: number) => void,
  onProgress: (v: number) => void,
  signal?: AbortSignal,
) {
  const { width, height } = canvas
  let enc: VideoEncoder | undefined
  try {
    const mux = new Muxer({
      target: new ArrayBufferTarget(),
      video: { codec: 'avc', width, height, frameRate: fps },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    })
    let failure: Error | undefined
    enc = new VideoEncoder({
      output: (chunk, meta) => mux.addVideoChunk(chunk, meta),
      error: (e) => (failure = e),
    })
    const config = {
      codec: width * height > 2304000 ? 'avc1.640034' : 'avc1.64002a',
      width,
      height,
      bitrate: Math.round(width * height * fps * 0.235),
      framerate: fps,
      avc: { format: 'avc' as const },
      latencyMode: 'realtime' as const,
    }
    if (!(await VideoEncoder.isConfigSupported(config)).supported)
      throw Error('H.264 encoding unavailable at this size. Try Chrome at 720p.')
    enc.configure(config)
    for (let i = 0; i < total; i++) {
      if (signal?.aborted) throw Error('Cancelled')
      if (failure) throw failure
      draw(i)
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round((i * 1e6) / fps),
        duration: Math.round(1e6 / fps),
      })
      enc.encode(frame, { keyFrame: i % fps === 0 })
      frame.close()
      if (enc.encodeQueueSize > 7) await enc.flush()
      if (i % 4 === 0) {
        onProgress(i / total)
        await new Promise((ok) => setTimeout(ok, 0))
      }
    }
    await enc.flush()
    if (failure) throw failure
    mux.finalize()
    onProgress(1)
    return new Blob([mux.target.buffer], { type: 'video/mp4' })
  } finally {
    if (enc?.state === 'configured') enc.close()
  }
}

import { patchFilm } from './patch.mjs'
import { splice } from './splice.mjs'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createCanvas } from '@napi-rs/canvas'
import { asset, mediaPath, settings, temp, folder } from './storage.mjs'
import { transcode, probe } from './media.mjs'
import { uid, duration, end, frameSize } from '../shared/model.js'
const rush = path.join(settings, 'rush')
const filters = {
  Original: '',
  Mono: 'hue=s=0',
  Warm: 'colorbalance=rm=.10:bm=-.10',
  Cool: 'colorbalance=rm=-.10:bm=.12',
  Vivid: 'eq=saturation=1.45:contrast=1.08',
}
export function planFor(p, width, height) {
  if (!p.clips.length) return null
  const rows = p.clips.slice().sort((a, b) => a.at - b.at),
    segments = []
  let cursor = 0
  for (const c of rows) {
    if (
      c.track !== 'V1' ||
      p.hidden.includes(c.track) ||
      c.opacity !== 1 ||
      c.tone !== 'Original' ||
      c.fadeIn ||
      c.fadeOut ||
      c.zoom !== 1 ||
      c.x ||
      c.y ||
      c.speed !== 1 ||
      Math.abs(c.at - cursor) > 0.0005
    )
      return null
    const a = asset(c.asset),
      audio = !p.muted.includes(c.track) && c.volume > 0 && a.audio
    if (
      (audio && (c.volume !== 1 || a.acodec !== 'aac')) ||
      a.kind !== 'video' ||
      a.codec !== 'h264' ||
      width !== a.width ||
      height !== a.height ||
      Math.abs((a.fps || 24) - p.fps) > 0.01
    )
      return null
    segments.push({ file: mediaPath(a), start: c.in, length: c.length, audio })
    cursor = end(c)
  }
  return segments
}
async function native(segments, output, signal) {
  await new Promise((resolve, reject) => {
    const cp = spawn(rush, { signal, timeout: 600000 }),
      errors = []
    cp.on('error', reject)
    cp.stderr.on('data', (b) => errors.push(b))
    cp.on('close', (code) =>
      code === 0 ? resolve() : reject(Error(Buffer.concat(errors).toString() || 'Passthrough unavailable')),
    )
    cp.stdin.on('error', reject)
    cp.stdin.end(JSON.stringify({ segments, output }))
  })
}
function title(c, w, h, file) {
  const canvas = createCanvas(w, h),
    ctx = canvas.getContext('2d'),
    size = Math.round(((c.size * h) / 1080) * c.zoom)
  ctx.fillStyle = c.color
  ctx.font = 'bold ' + size + 'px Arial'
  ctx.textAlign = c.align
  ctx.textBaseline = 'middle'
  ctx.shadowColor = 'rgba(0,0,0,.6)'
  ctx.shadowBlur = h / 160
  ctx.shadowOffsetY = h / 360
  const lines = c.text.split('\n')
  lines.forEach((line, i) =>
    ctx.fillText(
      line,
      w * (0.5 + c.x),
      h * (0.5 + c.y) + (i - (lines.length - 1) / 2) * size * 1.15,
      w * 0.96,
    ),
  )
  if (!file) return ctx.getImageData(0, 0, w, h).data
  fs.writeFileSync(file, canvas.toBuffer('image/png'))
}
function tempo(speed) {
  const t = []
  while (speed < 0.5) {
    t.push('atempo=0.5')
    speed /= 0.5
  }
  while (speed > 2) {
    t.push('atempo=2')
    speed /= 2
  }
  return [...t, 'atempo=' + speed]
}
// Keep picture packets intact when only the soundtrack needs rendering.
async function mixWithSource(p, width, height, dest, progress, signal) {
  const clips = p.clips.filter(
    (c) => !c.track.startsWith('A') && !p.hidden.includes(c.track) && c.opacity > 0,
  )
  if (!clips.length || Math.abs(duration({ ...p, clips }) - duration(p)) > 0.001) return false
  if (
    !p.clips.some(
      (c) => c.track !== 'T1' && asset(c.asset).audio && c.volume > 0 && !p.muted.includes(c.track),
    )
  )
    return false
  const picture = planFor({ ...p, clips, muted: ['V1'] }, width, height)
  if (!picture) return false
  const merged = path.join(temp, uid() + '-picture.mp4')
  try {
    let source = merged
    const a = asset(clips[0].asset)
    if (
      clips.length === 1 &&
      picture[0].start === 0 &&
      Math.abs(picture[0].length - a.duration) < 0.001 &&
      /\.(mp4|m4v|mov)$/i.test(a.file)
    ) {
      source = picture[0].file
    } else if (clips.every((c) => asset(c.asset).origin === 'Stage')) {
      const info = await splice(picture, merged, p.fps, signal)
      if (Math.abs(info.frames / p.fps - duration(p)) > 0.001) return false
    } else return false
    await composite(p, width, height, dest, 'copy', progress, signal, source)
    const info = await probe(dest)
    if (
      !info.audio ||
      info.width !== width ||
      info.height !== height ||
      Math.abs(info.duration - duration(p)) > 0.05
    )
      throw Error('Audio mix failed validation')
    return info
  } finally {
    fs.rmSync(merged, { force: true })
  }
}
async function composite(p, width, height, dest, codec, progress, signal, picture = null) {
  const length = duration(p),
    fps = p.fps,
    files = [],
    args = [],
    audio = [],
    graph = picture
      ? []
      : ['color=c=black:s=' + width + 'x' + height + ':r=' + fps + ':d=' + length + ',format=yuv420p[base]']
  let layer = 'base',
    i = 0
  if (picture && picture !== true) {
    args.push('-i', picture)
    i = 1
  }
  const order = ['V1', 'V2', 'T1', 'A1', 'A2']
  try {
    for (const c of [...p.clips].sort((a, b) => order.indexOf(a.track) - order.indexOf(b.track))) {
      const isTitle = c.track === 'T1',
        a = isTitle ? null : asset(c.asset),
        still = isTitle || a.kind === 'image'
      const visual = !picture && !p.hidden.includes(c.track) && !c.track.startsWith('A') && c.opacity > 0
      const audible = a?.audio && !p.muted.includes(c.track) && c.volume > 0
      if (!visual && !audible) continue
      let source
      if (isTitle) {
        source = path.join(temp, uid() + '.png')
        files.push(source)
        title(c, width, height, source)
      } else source = mediaPath(a)
      if (still) args.push('-loop', '1', '-framerate', String(fps))
      else args.push('-ss', String(c.in))
      args.push('-t', String(c.length * c.speed + 0.05), '-i', source)
      if (visual) {
        const ratio = isTitle
          ? 1
          : (c.fit === 'contain' ? Math.min : Math.max)(width / a.width, height / a.height) * c.zoom
        const w = isTitle ? width : Math.max(2, Math.round((a.width * ratio) / 2) * 2),
          h = isTitle ? height : Math.max(2, Math.round((a.height * ratio) / 2) * 2)
        const x = isTitle ? 0 : Math.round((width - w) / 2 + c.x * width),
          y = isTitle ? 0 : Math.round((height - h) / 2 + c.y * height)
        const chain = [
          'setpts=(PTS-STARTPTS)/' + c.speed,
          'fps=' + fps,
          'scale=' + w + ':' + h + ':flags=bicubic',
          'setsar=1',
          filters[c.tone],
          'format=yuva420p',
        ]
        if (c.opacity < 1) chain.push('colorchannelmixer=aa=' + c.opacity)
        // Reuse one fully scaled static frame. Apply fades after repetition.
        if (isTitle || (still && ['mjpeg', 'png', 'bmp'].includes(a.codec))) {
          chain.push(
            'trim=end_frame=1',
            'loop=loop=-1:size=1:start=0',
            'trim=duration=' + (c.length + 1 / fps),
          )
        }
        if (c.fadeIn) chain.push('fade=t=in:st=0:d=' + c.fadeIn + ':alpha=1')
        if (c.fadeOut)
          chain.push('fade=t=out:st=' + Math.max(0, c.length - c.fadeOut) + ':d=' + c.fadeOut + ':alpha=1')
        chain.push('setpts=PTS+' + c.at + '/TB')
        graph.push('[' + i + ':v]' + chain.filter(Boolean).join(',') + '[v' + i + ']')
        graph.push(
          '[' +
            layer +
            '][v' +
            i +
            ']overlay=x=' +
            x +
            ':y=' +
            y +
            ":enable='gte(t," +
            c.at +
            ')*lt(t,' +
            end(c) +
            ")':eof_action=pass:repeatlast=0[vout" +
            i +
            ']',
        )
        layer = 'vout' + i
      }
      if (audible) {
        const ms = Math.round(c.at * 1000)
        const chain = [
          'asetpts=PTS-STARTPTS',
          'aresample=48000',
          'aformat=channel_layouts=stereo',
          ...tempo(c.speed),
          'atrim=duration=' + c.length,
          'volume=' + c.volume,
        ]
        if (c.fadeIn) chain.push('afade=t=in:d=' + c.fadeIn)
        if (c.fadeOut) chain.push('afade=t=out:st=' + Math.max(0, c.length - c.fadeOut) + ':d=' + c.fadeOut)
        chain.push('adelay=' + ms + '|' + ms)
        graph.push('[' + i + ':a]' + chain.join(',') + '[a' + i + ']')
        audio.push('[a' + i + ']')
      }
      i++
    }
    if (audio.length)
      graph.push(
        audio.join('') +
          'amix=inputs=' +
          audio.length +
          ':normalize=0:duration=longest,alimiter=limit=.98,apad[audio]',
      )
    args.push('-filter_complex_threads', '4', '-filter_complex', graph.join(';'))
    if (picture !== true) args.push('-map', picture ? '0:v:0' : '[' + layer + ']')
    if (audio.length) args.push('-map', '[audio]', '-c:a', 'aac', '-b:a', '192k')
    if (picture === true) args.push('-vn', '-map_metadata', '-1')
    else if (picture) args.push('-c:v', 'copy', '-map_metadata', '-1')
    else
      args.push(
        '-pix_fmt',
        'yuv420p',
        '-c:v',
        codec,
        ...(codec === 'libx264'
          ? ['-preset', 'veryfast', '-crf', '17']
          : ['-b:v', String(Math.round(width * height * fps * 0.35))]),
      )
    args.push('-t', String(length), '-progress', 'pipe:2', '-movflags', '+faststart', dest)
    await transcode(args, {
      signal,
      timeout: 7200000,
      progress: (msg) => {
        const n = msg.match(/out_time_ms=(\d+)/)
        if (n) progress(Math.min(0.99, +n[1] / 1e6 / length))
      },
    })
  } finally {
    for (const f of files) fs.rmSync(f, { force: true })
  }
}
export async function exportFilm(
  p,
  { res = 720, mode = 'auto', progress = () => {}, signal, destination } = {},
) {
  if (![360, 720, 1080, 2160].includes(res)) throw Error('Choose a supported resolution')
  const length = duration(p)
  if (!length) throw Error('Add clips to the timeline first')
  const [w, h] = frameSize(p.ratio, res),
    start = performance.now()
  const file = (p.name.replace(/[^\w .-]/g, '').slice(0, 65) || 'Film') + ' - ' + uid().slice(0, 6) + '.mp4'
  const dest = destination || folder('Exports/' + file),
    tmp = path.join(temp, uid() + '.mp4')
  const plan = mode === 'auto' ? planFor(p, w, h) : null
  let engine = '',
    verified,
    partial
  try {
    if (plan && p.clips.every((c) => asset(c.asset).origin === 'Stage'))
      try {
        const info = await splice(plan, tmp, p.fps, signal)
        if (Math.abs(info.frames / p.fps - length) > 0.04) throw Error('Verify splice')
        engine = 'Rush • direct'
      } catch (e) {
        if (signal?.aborted) throw e
        fs.rmSync(tmp, { force: true })
      }
    if (plan && !engine && fs.existsSync(rush))
      try {
        await native(plan, tmp, signal)
        const info = await probe(tmp)
        if (
          Math.abs(info.duration - length) > 0.05 ||
          info.width !== w ||
          info.height !== h ||
          info.audio !== plan.some((a) => a.audio)
        )
          throw Error('Passthrough verification failed')
        verified = info
        engine = 'Rush • sample copy'
      } catch (e) {
        if (signal?.aborted) throw e
        console.warn('Using composite path:', e.message)
      }
    if (!engine && mode === 'auto') {
      try {
        verified = await mixWithSource(p, w, h, tmp, progress, signal)
        if (verified) engine = 'Rush • soundtrack'
      } catch (e) {
        if (signal?.aborted) throw e
        fs.rmSync(tmp, { force: true })
        console.warn('Using compositor for audio mix:', e.message)
      }
    }
    if (!engine && mode === 'auto') {
      try {
        const result = await patchFilm(p, w, h, tmp, signal, progress, planFor, title, (audio, stop) =>
          composite(p, w, h, audio, 'copy', () => {}, stop, true),
        )
        if (result) {
          partial = result.partial
          verified = result.verified
          engine = 'Rush • selective'
        }
      } catch (e) {
        if (signal?.aborted) throw e
        fs.rmSync(tmp, { force: true })
        console.warn('Using compositor for effects:', e.message)
      }
    }
    if (!engine) {
      if (mode !== 'software')
        try {
          await composite(p, w, h, tmp, 'h264_videotoolbox', progress, signal)
          engine = 'VideoToolbox'
        } catch (e) {
          if (signal?.aborted) throw e
          console.warn(e.message)
        }
      if (!engine) {
        await composite(p, w, h, tmp, 'libx264', progress, signal)
        engine = 'H.264 software'
      }
    }
    const check =
      engine === 'Rush • direct' ? { width: w, height: h, duration: length } : verified || (await probe(tmp))
    if (
      !fs.statSync(tmp).size ||
      check.width !== w ||
      check.height !== h ||
      Math.abs(check.duration - length) > 0.12
    )
      throw Error('Export check failed')
    await fs.promises.copyFile(tmp, dest, fs.constants.COPYFILE_EXCL)
    const seconds = (performance.now() - start) / 1000
    return {
      file,
      url: '/exports/' + encodeURIComponent(file),
      seconds,
      engine,
      ...(partial ? { partial } : {}),
      speed: length / seconds,
      width: w,
      height: h,
      size: fs.statSync(dest).size,
    }
  } finally {
    fs.rmSync(tmp, { force: true })
  }
}
export function installExports(app) {
  const jobs = new Map()
  app.get('/api/export', (_, res) => {
    const active = [...jobs.values()].find((j) => j.status === 'rendering')
    if (!active) return res.json({})
    const { ac, ...data } = active
    res.json(data)
  })
  app.post('/api/export', async (req, res) => {
    const { state, guard } = await import('./storage.mjs')
    guard(req.body)
    if ([...jobs.values()].some((j) => j.status === 'rendering')) throw Error('An export is running')
    const id = uid(),
      ac = new AbortController(),
      job = { id, status: 'rendering', progress: 0, ac }
    jobs.set(id, job)
    res.json({ id })
    try {
      job.result = await exportFilm(state().doc, {
        mode: req.body.mode,
        res: req.body.res,
        signal: ac.signal,
        progress: (n) => (job.progress = n),
      })
      job.status = 'done'
    } catch (e) {
      job.status = 'failed'
      job.error = ac.signal.aborted ? 'Cancelled' : e.message
    }
    setTimeout(() => jobs.delete(id), 7200000).unref()
  })
  app.get('/api/export/:id', (req, res) => {
    const job = jobs.get(req.params.id)
    if (!job) throw Error('No such export')
    const { ac, ...data } = job
    res.json(data)
  })
  app.post('/api/export/:id/cancel', (req, res) => {
    jobs.get(req.params.id)?.ac.abort()
    res.json({ ok: true })
  })
}

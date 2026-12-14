import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { root, folder, register, library, temp, mediaPath } from './storage.mjs'
import { uid } from '../shared/model.js'
export const ffmpeg = process.env.FFMPEG || path.join(root, '.local/ffmpeg')
export const ffprobe = process.env.FFPROBE || path.join(root, '.local/ffprobe')
export function run(bin, args, { signal, progress, limit = 8000000, timeout = 600000 } = {}) {
  return new Promise((resolve, reject) => {
    const cp = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], signal, timeout })
    let out = [],
      error = '',
      n = 0
    cp.stdout.on('data', (buf) => {
      n += buf.length
      if (n <= limit) out.push(buf)
      else cp.kill()
    })
    cp.stderr.on('data', (buf) => {
      error = (error + buf).slice(-2400)
      progress?.(String(buf))
    })
    cp.on('error', reject)
    cp.on('close', (code) =>
      code === 0
        ? resolve(Buffer.concat(out))
        : reject(Error(error.trim().slice(-540) || 'Media processing interrupted')),
    )
  })
}
export const transcode = (args, opts) =>
  run(ffmpeg, ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', ...args], opts)
export const extension = /\.(mp4|mov|m4v|mkv|webm|avi|mp3|wav|flac|aac|m4a|ogg|png|jpe?g|webp|bmp|gif)$/i
const image = /\.(png|jpe?g|webp|bmp|gif)$/i
const localInput = [
  '-protocol_whitelist',
  'file,pipe',
  '-format_whitelist',
  'mov,matroska,webm,avi,mp3,wav,flac,aac,ogg,image2,png_pipe,jpeg_pipe,webp_pipe,bmp_pipe,gif',
]
export async function probe(file) {
  const data = JSON.parse(
    await run(ffprobe, [
      '-v',
      'error',
      ...localInput,
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      file,
    ]),
  )
  const v = data.streams.find((x) => x.codec_type === 'video' && !x.disposition?.attached_pic),
    a = data.streams.find((x) => x.codec_type === 'audio')
  if (!a && !v) throw Error('No playable streams')
  const flip =
    Math.abs(v?.side_data_list?.find((x) => x.rotation)?.rotation || Number(v?.tags?.rotate) || 0) % 180 ===
    90
  const duration = Number(v?.duration) || Number(data.format.duration) || 0
  const [num, den] = String(v?.avg_frame_rate || '0/1')
    .split('/')
    .map(Number)
  return {
    fps: num / den || 0,
    kind: v ? (image.test(file) ? 'image' : 'video') : 'audio',
    width: (flip ? v?.height : v?.width) || 0,
    height: (flip ? v?.width : v?.height) || 0,
    duration,
    audio: !!a,
    codec: v?.codec_name || a?.codec_name,
    acodec: a?.codec_name,
    pix: v?.pix_fmt,
  }
}
async function digest(file) {
  const h = crypto.createHash('sha256')
  for await (const chunk of fs.createReadStream(file)) h.update(chunk)
  return h.digest('hex').slice(0, 24)
}
export async function ingest(source, name, origin = 'Import', inbox = false) {
  if (!extension.test(name)) throw Error('Unsupported media extension')
  const id = await digest(source),
    existing = library.find((a) => a.id === id)
  if (existing && fs.existsSync(mediaPath(existing))) return existing
  const info = await probe(source)
  if (!info.duration && info.kind !== 'image')
    throw Error('No duration found. Please convert the file to MP4.')
  const safe = path
    .basename(name)
    .normalize()
    .replace(/[^a-zA-Z0-9 ._-]/g, '_')
    .slice(-130)
  const file = inbox ? name : id.slice(0, 8) + '-' + safe
  const a = {
    ...info,
    name: path.basename(name),
    file,
    id,
    origin,
    dir: inbox ? 'Inbox' : 'Media',
    wave: [],
    src: '/media/' + id,
    thumb: '/previews/' + id + '.jpg',
    size: fs.statSync(source).size,
  }
  const dest = mediaPath(a),
    base = folder('Previews/' + id)
  if (!inbox) await fs.promises.copyFile(source, dest)
  try {
    const video = info.kind === 'video'
    const needProxy =
      video &&
      (!['h264', 'av1', 'vp8', 'vp9'].includes(info.codec) ||
        !['yuv420p', 'yuvj420p'].includes(info.pix) ||
        !/\.(mp4|mov|m4v|webm)$/i.test(name) ||
        (a.audio && !['aac', 'vorbis', 'opus', 'mp3'].includes(info.acodec)))
    if (needProxy) {
      const proxy = (codec) =>
        transcode(
          [
            ...localInput,
            '-i',
            dest,
            '-vf',
            'scale=w=min(1920\\,iw):h=min(1920\\,ih):force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p',
            '-c:v',
            codec,
            ...(codec === 'libx264' ? ['-preset', 'veryfast', '-crf', '21'] : ['-b:v', '6M']),
            '-c:a',
            'aac',
            '-movflags',
            '+faststart',
            base + '.mp4',
          ],
          { timeout: 7200000 },
        )
      try {
        await proxy('h264_videotoolbox')
      } catch {
        await proxy('libx264')
      }
      a.src = '/previews/' + id + '.mp4'
    }
    const work = []
    if (info.kind !== 'audio') {
      work.push(
        transcode([
          ...(video ? ['-ss', String(Math.min(0.25, info.duration * 0.25))] : []),
          '-i',
          dest,
          '-vf',
          'scale=480:300:force_original_aspect_ratio=decrease',
          '-frames:v',
          '1',
          '-q:v',
          '3',
          base + '.jpg',
        ]),
      )
      if (video)
        work.push(
          transcode([
            '-i',
            dest,
            '-vf',
            'fps=12/' +
              info.duration +
              ':round=up,scale=160:90:force_original_aspect_ratio=increase,crop=160:90,tile=12x1',
            '-frames:v',
            '1',
            '-q:v',
            '4',
            base + '-strip.jpg',
          ])
            .then(() => (a.sheet = '/previews/' + id + '-strip.jpg'))
            .catch(() => {}),
        )
    }
    if (info.audio) {
      work.push(
        transcode(['-i', dest, '-vn', '-ac', '1', '-ar', '1000', '-f', 's16le', 'pipe:1'], {
          limit: 60000000,
        })
          .then((b) => {
            const pcm = new Int16Array(b.buffer, b.byteOffset, b.length / 2),
              hop = Math.max(1, Math.ceil(pcm.length / 900))
            let peak = 100
            for (let i = 0; i < pcm.length; i += hop) {
              let max = 0
              for (let j = i; j < Math.min(i + hop, pcm.length); j++) max = Math.max(max, Math.abs(pcm[j]))
              peak = Math.max(peak, max)
              a.wave.push(max)
            }
            a.wave = a.wave.map((x) => Math.round((100 * x) / peak))
          })
          .catch(() => {}),
      )
    }
    await Promise.all(work)
    if (existing) {
      Object.assign(existing, a)
      return register(existing)
    }
    return register(a)
  } catch (e) {
    if (!inbox && !existing) fs.rmSync(dest, { force: true })
    throw e
  }
}
export async function detectSilence(a, db = -35, seconds = 0.45) {
  if (!a.audio) throw Error('This source has no audio')
  let log = ''
  await run(
    ffmpeg,
    [
      '-nostdin',
      '-hide_banner',
      '-i',
      mediaPath(a),
      '-vn',
      '-af',
      'silencedetect=n=' + db + 'dB:d=' + seconds,
      '-f',
      'null',
      '-',
    ],
    {
      progress: (b) => {
        log += b
      },
    },
  )
  return Array.from(log.matchAll(/silence_end: ([\d.]+) \| silence_duration: ([\d.]+)/g), (m) => [
    Math.max(0, +m[1] - Number(m[2])),
    +m[1],
  ])
}
export async function contactSheet(a, count = 12) {
  if (a.kind === 'audio') throw Error('Select an image or video')
  const f = path.join(temp, uid() + '.jpg')
  await transcode([
    '-i',
    mediaPath(a),
    '-vf',
    (a.kind === 'video' ? 'fps=' + count + '/' + a.duration + ':round=up,' : '') +
      'scale=384:240:force_original_aspect_ratio=decrease,pad=384:240:(ow-iw)/2:(oh-ih)/2' +
      (a.kind === 'video' ? ',tile=4x' + Math.ceil(count / 4) : ''),
    '-frames:v',
    '1',
    '-q:v',
    '2',
    f,
  ])
  return f
}
export async function scenes(a, threshold = 0.28) {
  if (a.kind !== 'video') throw Error('Select a video')
  const points = [0]
  let rem = ''
  await run(
    ffmpeg,
    [
      '-nostdin',
      '-hide_banner',
      '-i',
      mediaPath(a),
      '-an',
      '-vf',
      "scale=240:-2,select='gt(scene," + threshold + ")',showinfo",
      '-f',
      'null',
      '-',
    ],
    {
      timeout: 1800000,
      progress: (msg) => {
        const chunks = (rem + msg).split(/[\r\n]/)
        rem = chunks.pop()
        for (const line of chunks) {
          const t = Number(line.match(/pts_time:\s*([0-9.]+)/)?.[1])
          if (t > points.at(-1) + 0.14 && t < a.duration - 0.14 && points.length < 1000) points.push(t)
        }
      },
    },
  )
  return points.map((start, i) => ({ start, end: points[i + 1] || a.duration }))
}

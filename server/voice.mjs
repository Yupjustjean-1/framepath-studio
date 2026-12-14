import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { temp, settings, folder, mediaPath, register } from './storage.mjs'
import { transcode, run } from './media.mjs'
import { uid } from '../shared/model.js'
const name = 'ggml-base-q5_1.bin',
  hash = '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898'
let loading
export async function getModel() {
  const file = folder('Models/' + name)
  if (fs.existsSync(file) && fs.statSync(file).size === 59707625) return file
  if (loading) return loading
  loading = (async () => {
    fs.mkdirSync(folder('Models'), { recursive: true })
    const tmp = path.join(temp, name)
    const res = await fetch(
      'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/' + name + '?download=true',
      { signal: AbortSignal.timeout(180000) },
    )
    if (!res.ok) throw Error('Whisper download failed ' + res.status)
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp))
    if (crypto.createHash('sha256').update(fs.readFileSync(tmp)).digest('hex') !== hash)
      throw Error('Whisper checksum mismatch')
    fs.copyFileSync(tmp, file)
    fs.rmSync(tmp)
    return file
  })().finally(() => (loading = null))
  return loading
}
export async function transcribe(a, signal) {
  if (!a.audio) throw Error('No audio track')
  if (a.transcript) return a.transcript
  const binary = path.join(settings, 'whisper-cli')
  if (!fs.existsSync(binary)) throw Error('Whisper is unavailable. Run scripts/whisper.sh to install it.')
  const source = path.join(temp, uid() + '.wav')
  try {
    const model = await getModel()
    await transcode(['-i', mediaPath(a), '-ar', '16000', '-ac', '1', '-vn', '-c:a', 'pcm_s16le', source], {
      signal,
    })
    await run(
      binary,
      ['-m', model, '-f', source, '-of', source, '-t', '4', '-l', 'auto', '-oj', '-ml', '38', '-sow', '-np'],
      { timeout: 7200000, signal },
    )
    const raw = JSON.parse(fs.readFileSync(source + '.json', 'utf8')).transcription
    a.transcript = raw
      .map((x) => ({
        start: x.offsets.from / 1000,
        end: Math.min(a.duration, x.offsets.to / 1000),
        text: x.text.trim(),
      }))
      .filter((x) => x.end > x.start && x.text && !/^\[.*\]$/.test(x.text))
    register(a)
    return a.transcript
  } finally {
    for (const f of [source, source + '.json']) fs.rmSync(f, { force: true })
  }
}

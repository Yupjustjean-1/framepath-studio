import { videoOptions } from '../shared/happy.js'
import fs from 'node:fs'
import { installConcepts } from './concepts.mjs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable, Transform } from 'node:stream'
import { z } from 'zod'
import { atomic, temp, folder, asset, state, guard, commit, mediaPath } from './storage.mjs'
import { hasDirect, directSession } from './connect.mjs'
import { higgs, putRef } from './higgs.mjs'
import { ingest } from './media.mjs'
import { uid } from '../shared/model.js'
const drafts = new Map(),
  busy = new Set()
let keyRevision = 0
const db = folder('Generations.json')
const jobs = fs.existsSync(db) ? JSON.parse(fs.readFileSync(db, 'utf8')) : []
const flush = () => atomic(db, jobs)
let kie = process.env.KIE_API_KEY || ''
const spec = z.object({
  provider: z.enum(['Higgsfield', 'Kie.ai']),
  kind: z.enum(['video', 'image']),
  prompt: z.string().trim().min(1).max(5000),
  refs: z.array(z.string()).max(10),
  duration: z.number().int().min(4).max(30),
  ratio: z.enum(['16:9', '9:16', '1:1', '21:9']),
  model: z.string().trim().max(120),
  sound: z.boolean(),
  resolution: z.enum(['480p', '720p', '1080p']).optional(),
  payment: z.enum(['credits', 'unlimited']),
})
async function kieRequest(url, body) {
  if (!kie) throw Error('Add your Kie.ai API key under Studio settings.')
  const form = body instanceof FormData
  const r = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + kie, ...(form ? {} : { 'Content-Type': 'application/json' }) },
    body: form ? body : body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(120000),
    redirect: 'error',
  })
  if (!r.ok) throw Error('Kie.ai request failed (' + r.status + ')')
  const data = await r.json()
  if ((data.code !== undefined && Number(data.code) !== 200) || data.success === false)
    throw Error(data.msg || data.message || 'Kie.ai rejected this request')
  return data.data
}
export function kiePayload(d, urls) {
  const byType = (type) => urls.filter((u) => u.kind === type).map((u) => u.url)
  const images = byType('image')
  return d.kind === 'image'
    ? {
        model: 'nano-banana-2',
        input: {
          prompt: d.prompt,
          image_input: images,
          output_format: 'png',
          resolution: '1K',
          aspect_ratio: d.ratio,
        },
      }
    : {
        model: 'bytedance/seedance-2-5',
        input: {
          prompt: d.prompt,
          reference_image_urls: images,
          reference_video_urls: byType('video'),
          reference_audio_urls: byType('audio'),
          ...(urls.length ? { omni_reference_task_type: 'reference' } : {}),
          aspect_ratio: d.ratio,
          duration: d.duration,
          resolution: '720p',
          generate_audio: d.sound,
          return_last_frame: false,
        },
      }
}
async function uploadKie(a) {
  const form = new FormData()
  form.set('file', await fs.openAsBlob(mediaPath(a)), a.name)
  form.set('uploadPath', 'framepath/' + a.kind)
  const r = await kieRequest('https://kieai.redpandaai.co/api/file-stream-upload', form)
  if (!r.downloadUrl) throw Error('No reference URL returned by Kie.ai')
  return { kind: a.kind, url: r.downloadUrl }
}
async function prepare(d) {
  const refs = d.refs.map(asset)
  if (d.kind === 'image' && refs.some((a) => a.kind !== 'image'))
    throw Error('Choose image references for still generation.')
  if (d.provider === 'Kie.ai') {
    if (!kie) throw Error('Add your Kie.ai API key in Studio settings.')
    if (d.kind === 'video' && refs.some((a) => a.kind === 'video' && (a.duration < 2 || a.duration > 30)))
      throw Error('Seedance needs a 2–30 second reference video.')
    if (d.kind === 'video') {
      for (const a of refs) {
        if (
          a.kind === 'video' &&
          (!/\.(mp4|mov|mkv)$/i.test(a.name) ||
            a.width * a.height < 409600 ||
            a.width * a.height > 927408 ||
            a.fps < 23.98 ||
            a.fps > 60 ||
            a.size > 200e6 ||
            a.width / a.height < 0.4 ||
            a.width / a.height > 2.5)
        )
          throw Error(
            'Use a 480p or 720p MP4, MOV or MKV reference at 24–60 fps up to 200 MB. Try rendering a 16:9 stage shot.',
          )
        if (
          a.kind === 'audio' &&
          (!/\.(wav|mp3|aac|ogg)$/i.test(a.name) || a.size > 15e6 || a.duration < 2 || a.duration > 30)
        )
          throw Error('Choose 2–30 seconds of WAV, MP3, AAC or OGG audio up to 15 MB.')
        if (a.kind === 'image' && (!/\.(png|jpe?g|webp)$/i.test(a.name) || a.size >= 30e6))
          throw Error('Choose PNG, JPEG or WebP images under 30 MB.')
      }
      for (const kind of ['video', 'audio'])
        if (refs.filter((a) => a.kind === kind).reduce((n, a) => n + a.duration, 0) > 30.001)
          throw Error('Reference ' + kind + ' must total 30 seconds or less.')
    }
    return {
      summary:
        'Kie.ai bills your API account at its published rate. No exact quote is available. Files upload only when you confirm.',
    }
  }
  const medias = []
  for (const a of refs) medias.push(await putRef(a))
  const params = videoOptions(d, medias)
  const quote = await higgs('estimate_' + d.kind + '_cost', { params })
  const price = quote.cost?.credits_exact ?? quote.cost?.credits
  if (price == null || !Number.isFinite(Number(price)) || Number(price) < 0)
    throw Error('Higgsfield returned no credit estimate. Review model settings.')
  if (d.payment === 'unlimited' && Number(price) !== 0)
    throw Error('No zero-credit estimate for this model. Review your allowance.')
  return {
    params: quote.quote_ref ? { ref: quote.quote_ref } : params,
    summary:
      'Higgsfield estimate • ' +
      price +
      ' credits' +
      (params.resolution ? ' • HappyWan ' + params.resolution : ''),
    adjustments: quote.adjustments,
  }
}
async function submit(d, q) {
  if (d.provider === 'Kie.ai') {
    const refs = []
    for (const id of d.refs) refs.push(await uploadKie(asset(id)))
    const r = await kieRequest('https://api.kie.ai/api/v1/jobs/createTask', kiePayload(d, refs))
    if (!r?.taskId) throw Error('No Kie.ai task ID. Check your provider dashboard before retrying.')
    return r.taskId
  }
  const data = await higgs('generate_' + d.kind, { params: q.params })
  const id = data.jobs?.[0]?.job_id || data.results?.[0]?.id
  if (!id)
    throw Error(
      data.unlim_choice?.message ||
        data.message ||
        data.warning ||
        'No job ID returned. Check Higgsfield before retrying.',
    )
  return id
}
async function result(j) {
  if (j.provider === 'Kie.ai') {
    const info = await kieRequest(
      'https://api.kie.ai/api/v1/jobs/recordInfo?taskId=' + encodeURIComponent(j.remote),
    )
    if (info.state === 'fail') return { error: info.failMsg || 'Generation failed' }
    if (info.state !== 'success') return {}
    const obj = info.resultJson ? JSON.parse(info.resultJson) : info.result
    return obj?.resultUrls?.[0] ? { url: obj.resultUrls[0] } : { error: 'No output URL returned by Kie.ai' }
  }
  const resp = await higgs('jobs_wait', { jobs: [{ index: 0, job_id: j.remote }], timeout_seconds: 0 })
  const item = resp.jobs[0]
  return item?.result_url
    ? { url: item.result_url }
    : resp.all_terminal
      ? { error: item?.error || item?.status || 'No result' }
      : {}
}
async function saveResult(url, j) {
  if (new URL(url).protocol !== 'https:') throw Error('Invalid result URL')
  const r = await fetch(url, { signal: AbortSignal.timeout(300000) })
  if (!r.ok || !r.body) throw Error('Could not download provider result')
  const ext = j.kind === 'video' ? '.mp4' : r.headers.get('content-type')?.includes('jpeg') ? '.jpg' : '.png'
  const file = path.join(temp, uid() + ext)
  let n = 0
  try {
    await pipeline(
      Readable.fromWeb(r.body),
      new Transform({
        transform(chunk, _, cb) {
          n += chunk.length
          cb(n > 2e9 ? Error('Result exceeds 2 GB') : null, chunk)
        },
      }),
      fs.createWriteStream(file),
    )
    return await ingest(file, j.provider + ' ' + j.id.slice(0, 6) + ext, j.provider)
  } finally {
    fs.rmSync(file, { force: true })
  }
}
export function installProviders(app, event) {
  installConcepts(app, event, (job) => {
    jobs.unshift(job)
    flush()
  })
  app.get('/api/providers', (_, res) => res.json({ kie: !!kie, direct: hasDirect(), happyWan: true }))
  app.post('/api/providers/kie', (req, res) => {
    keyRevision++
    kie = String(req.body.key || '').trim()
    res.json({ kie: !!kie, direct: hasDirect() })
  })
  app.post('/api/providers/higgs', async (_, res) => {
    if (hasDirect()) {
      await prepare({
        provider: 'Higgsfield',
        kind: 'video',
        prompt: 'Morning sky',
        ratio: '16:9',
        duration: 5,
        refs: [],
      })
      return res.json({ connected: true, models: [], verified: 'estimate' })
    }
    const data = await higgs('models_list', { type: 'video', limit: 100 })
    res.json({
      connected: true,
      models: (data.items || data.models || []).map((x) => ({ name: x.name, id: x.id })),
    })
  })
  app.post('/api/prepare', async (req, res) => {
    guard(req.body)
    const draft = spec.parse(req.body)
    if (draft.refs.some((id) => !state().doc.media.includes(id))) throw Error('Missing reference')
    const connection = draft.provider === 'Kie.ai' ? keyRevision : directSession()
    const quote = await prepare(draft),
      key = crypto.randomUUID()
    guard(req.body)
    drafts.set(key, { draft, quote, connection, project: req.body.id, rev: req.body.rev })
    setTimeout(() => drafts.delete(key), 300000).unref()
    res.json({ key, summary: quote.summary, adjustments: quote.adjustments })
  })
  app.post('/api/submit', async (req, res) => {
    const { key, confirm } = req.body,
      info = drafts.get(key)
    if (!info || confirm !== true || state().id !== info.project || state().rev !== info.rev)
      throw Error('Expired request. Review your settings again.')
    drafts.delete(key)
    if (info.connection !== (info.draft.provider === 'Kie.ai' ? keyRevision : directSession()))
      throw Error('Account changed. Review your request again.')
    const remote = await submit(info.draft, info.quote)
    const job = {
      ...info.draft,
      project: info.project,
      id: uid(),
      remote,
      status: 'pending',
      created: new Date().toISOString(),
    }
    jobs.unshift(job)
    flush()
    res.json(job)
  })
  app.get('/api/generations', (_, res) => res.json(jobs.filter((j) => j.project === state().id)))
  app.post('/api/poll/:id', async (req, res) => {
    const j = jobs.find((x) => x.id === req.params.id)
    if (!j || state().id !== j.project) throw Error('Unknown generation')
    if (j.status !== 'pending' || busy.has(j.id)) return res.json(j)
    busy.add(j.id)
    try {
      const { url, error } = await result(j)
      if (error) {
        j.status = 'failed'
        j.error = error
        flush()
      }
      if (url) {
        const a = await saveResult(url, j)
        if (state().id !== j.project) return res.json(j)
        {
          const doc = structuredClone(state().doc)
          if (!doc.media.includes(a.id)) doc.media.push(a.id)
          const s = commit(doc, 'Generated • ' + j.prompt)
          event({ rev: s.rev, id: s.id })
        }
        j.status = 'complete'
        j.asset = a.id
        flush()
      }
      res.json(j)
    } finally {
      busy.delete(j.id)
    }
  })
}

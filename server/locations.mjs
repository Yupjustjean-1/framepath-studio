import fs from 'node:fs'
import path from 'node:path'
import multer from 'multer'
import { z } from 'zod'
import { asset, guard, state, temp } from './storage.mjs'
import { uid } from '../shared/model.js'
import { ingest } from './media.mjs'
import { design } from './concepts.mjs'
import { drawLocation, locationPrompt } from './location-image.mjs'

const brief = z.string().trim().max(1800).default('')
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: 8 * 1024 * 1024, fields: 5 },
})

export function installLocations(app, attach, { draw = drawLocation, build = design } = {}) {
  let active = false
  const run = (action) => async (req, res) => {
    guard({ id: req.body.id, rev: Number(req.body.rev) })
    if (active) throw Error('Another location is in progress. Wait for it to finish.')
    const ac = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) ac.abort()
    })
    active = true
    try {
      await action(req, res, state(), ac.signal, brief.parse(req.body.prompt))
    } finally {
      active = false
    }
  }
  app.post(
    '/api/location/image',
    upload.single('guide'),
    run(async (req, res, s, signal, prompt) => {
      const stage = z.enum(['brief', 'stage']).parse(req.body.source) === 'stage'
      if (
        stage !== !!req.file ||
        (stage && req.file.buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a')
      )
        throw Error('Expected a PNG only for a stage guide.')
      if (!stage && !prompt) throw Error('Describe the location first.')
      const guide = stage ? path.join(temp, uid() + '.png') : null
      let out
      try {
        if (guide) fs.writeFileSync(guide, req.file.buffer)
        const { data, ext } = await draw(locationPrompt(prompt, s.doc.ratio, stage), guide, signal)
        signal.throwIfAborted()
        out = path.join(temp, uid() + '.' + ext)
        fs.writeFileSync(out, data)
        const a = await ingest(
          out,
          'Location ' + (stage ? 'study' : 'reference') + ' ' + uid().slice(0, 5) + '.' + ext,
          'ChatGPT',
        )
        signal.throwIfAborted()
        attach(res, a, { id: s.id, rev: s.rev })
      } finally {
        for (const file of [guide, out]) if (file) fs.rmSync(file, { force: true })
      }
    }),
  )
  app.post(
    '/api/location/build',
    run(async (req, res, s, signal, prompt) => {
      const id = req.body.media
      if (!s.doc.media.includes(id) || asset(id).kind !== 'image')
        throw Error('Choose an image in this project.')
      const scene = await build(
        {
          location: true,
          kind: 'image',
          duration: 5,
          refs: [id],
          prompt: prompt || 'Recreate the reference location.',
        },
        s.doc,
        signal,
      )
      signal.throwIfAborted()
      guard(s)
      res.json({ scene })
    }),
  )
}

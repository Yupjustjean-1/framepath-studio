import { useRef, useState } from 'react'
import { z } from 'zod'
import { Globe, Download, FolderOpen } from 'lucide-react'
import { Clip, uid, round } from '../shared/model'
import { api, useStudio } from './api'
import type { Media, Cut } from './types'
export const goUrl = (import.meta as any).env.VITE_FRAMEPATH_GO_URL || ''
const spec = z.object({
  format: z.literal('framepath-go-1'),
  title: z.string().max(120),
  filename: z.string().max(255),
  digest: z.string().regex(/^[0-9a-f]{64}$/),
  cuts: z
    .array(
      z
        .object({
          a: z.number().min(0),
          b: z.number().max(86400),
          rate: z.number().min(0.5).max(2),
          mute: z.boolean(),
          title: z.string().max(48),
        })
        .refine((x) => x.b - x.a >= 0.049),
    )
    .min(1)
    .max(180),
})
type GoCut = z.infer<typeof spec>
function assemble(cut: GoCut, a: Media) {
  const clips: Cut[] = []
  let at = 0
  for (const x of cut.cuts) {
    if (x.b > a.duration + 0.025 || x.b <= x.a) throw Error('Source timing differs. Use the original file.')
    const length = round((x.b - x.a) / x.rate)
    clips.push(
      Clip.parse({
        id: uid(),
        track: 'V1',
        asset: a.id,
        in: x.a,
        at,
        length,
        speed: x.rate,
        volume: x.mute ? 0 : 1,
        fit: 'contain',
      }),
    )
    if (x.title.trim())
      clips.push(Clip.parse({ id: uid(), track: 'T1', at, length, text: x.title.trim(), size: 65, y: 0.34 }))
    at = round(at + length)
  }
  if (at > 86400) throw Error('The cut must be shorter than a day.')
  return clips
}
export function Go({ library }: { library: Media[] }) {
  const s = useStudio(),
    input = useRef<HTMLInputElement>(null),
    original = useRef<HTMLInputElement>(null)
  const [pending, set] = useState<GoCut | null>(null),
    [error, fail] = useState('')
  async function read(f: File) {
    fail('')
    set(null)
    if (f.size > 160000) return fail('Choose a Framepath Go cut list.')
    const parsed = spec.safeParse(JSON.parse((await f.text().catch(() => '')) || 'null'))
    if (!parsed.success) return fail('Choose the JSON from Mac cut list in Framepath Go.')
    set(parsed.data)
  }
  const match = library.find((a) => a.kind === 'video' && a.id === pending?.digest.slice(0, 24))
  function apply(cut: GoCut, source?: File) {
    s.perform(async () => {
      const stamp = s.stamp()
      let file = source
      s.setWorking('Matching original…')
      try {
        if (!match && !file) {
          const url = '/exports/' + encodeURIComponent(cut.filename)
          if (!/^[^/\\]+\.(mp4|webm|mov|m4v)$/i.test(cut.filename))
            throw Error('Choose the matching original.')
          const reply = await fetch(url)
          if (!reply.ok || Number(reply.headers.get('content-length')) > 100000000)
            throw Error('Choose the matching original.')
          file = new File([await reply.blob()], cut.filename, { type: 'video/mp4' })
        }
        if (file) {
          if (file.size > 100000000) throw Error('Choose the same file you imported into Go.')
          const hash = Array.from(
            new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())),
            (v) => v.toString(16).padStart(2, '0'),
          ).join('')
          if (hash !== cut.digest)
            throw Error('Source mismatch. Choose ' + cut.filename + ' from the original import.')
        }
        const name = (cut.title.trim() || 'Web cut').slice(0, 92) + ' · Go'
        if (match) assemble(cut, match)
        const p = await api('projects', { ...stamp, name })
        s.accept(p)
        const fd = new FormData()
        if (file) {
          fd.set('file', file)
          fd.set('id', p.id)
          fd.set('rev', p.rev)
          fd.set('origin', 'Framepath Go')
        }
        const r = match
          ? await api('inbox', { id: p.id, rev: p.rev, media: match.id })
          : await api('import', fd)
        s.accept(r)
        const a = r.assets.find((v: Media) => v.id === r.added)
        if (!a || a.kind !== 'video' || a.id !== cut.digest.slice(0, 24)) throw Error('Check the video file.')
        const ratio = ['16:9', '9:16', '4:5', '1:1', '2.39:1']
          .map((v) => {
            const [x, y] = v.split(':').map(Number)
            return { v, d: Math.abs(x / y - a.width / a.height) }
          })
          .sort((a, b) => a.d - b.d)[0].v
        const result = await api('save', {
          id: r.id,
          rev: r.rev,
          label: 'Import Go cut',
          doc: { ...r.doc, clips: assemble(cut, a), ratio },
        })
        s.setModal(null)
        s.switchMode('Edit')
        s.setT(0)
        s.toast('Opened ' + name + ' as a separate project.')
        return result
      } catch (e: any) {
        fail(e.message)
        return
      } finally {
        s.setWorking('')
      }
    })
  }
  return (
    <div className="section stack">
      <div className="row between">
        <h4>Framepath Go</h4>
        {goUrl && <a href={goUrl} target="_blank" rel="noreferrer" className="button subtle">
          <Globe />
          Web editor
        </a>}
      </div>
      <p>Edit a video on another device. Import its Mac cut list as a new project here.</p>
      <input
        type="file"
        accept=".json"
        hidden
        ref={input}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) read(f).catch(() => fail('Unreadable cut list.'))
          e.target.value = ''
        }}
      />
      <input
        type="file"
        accept="video/*"
        hidden
        ref={original}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f && pending) apply(pending, f)
          e.target.value = ''
        }}
      />
      <button className="subtle" onClick={() => input.current?.click()}>
        <Download />
        Import Go cut
      </button>
      {pending && (
        <>
          <b>
            {pending.filename} · {pending.cuts.length} cuts
          </b>
          <div className="row">
            <button disabled={s.saving} className="primary" onClick={() => apply(pending)}>
              {match ? 'Use library video' : 'Match in Exports'}
            </button>
            {!match && (
              <button disabled={s.saving} onClick={() => original.current?.click()}>
                <FolderOpen />
                Choose original
              </button>
            )}
          </div>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  )
}

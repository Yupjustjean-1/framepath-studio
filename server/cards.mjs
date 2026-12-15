import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { root, temp, state, guard } from './storage.mjs'
import { ffmpeg, ingest } from './media.mjs'
import { uid, frameSize } from '../shared/model.js'
import { cards, themes, soundSamples, cardSize } from '../shared/cards.js'

const gsap = fs.readFileSync(path.join(root, 'node_modules/gsap/dist/gsap.min.js'), 'utf8')
export function cardDocument({ template, fields, theme, ratio, push }) {
  const card = cards.find((c) => c.id === template)
  if (!card || !themes.includes(theme)) throw Error('Select a motion template and theme.')
  const values = { styleId: theme, exportMode: 'mp4' }
  for (const [key, original] of Object.entries(card.fields)) {
    const input = fields?.[key] ?? original
    if (typeof original === 'number') {
      if (!Number.isFinite(input) || Math.abs(input) > 1e12) throw Error('Enter a valid number.')
    } else if (typeof input !== 'string' || input.length > 120)
      throw Error('Keep text under 120 characters per field.')
    values[key] = input
  }
  if (Object.hasOwn(values, 'labels')) {
    const a = values.values.split(',').map((v) => v.trim())
    if (
      a.length < 3 ||
      a.length > 7 ||
      a.length !== values.labels.split(',').length ||
      values.labels.split(',').some((l) => !l.trim()) ||
      a.some((n) => !n || !Number.isFinite(+n) || +n < 0 || +n > 1e9) ||
      !a.some((n) => +n > 0)
    )
      throw Error('Use 3 to 7 labels with the same number of positive chart values, separated by commas.')
  }
  if (card.id === 'donut-progress' && (values.value < 0 || values.value > 100))
    throw Error('Progress must be 0 to 100.')
  const size = cardSize(card, ratio)
  const raw = fs.readFileSync(
    path.join(root, 'vendor/motion', card.id + (size.portrait ? '-portrait' : '') + '.html'),
    'utf8',
  )
  const policy =
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'"
  const data = JSON.stringify(values).replaceAll('<', '\\u003c')
  const html = raw
    .replace('>章节<', '>Chapter<')
    .replace('>原因<', '>Cause<')
    .replace('>机制<', '>Process<')
    .replace('>结果<', '>Result<')
    .replace('lang="zh-CN"', 'lang="en"')
    .replace(
      /<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/gsap@3.14.2\/dist\/gsap.min.js"><\/script>/,
      () =>
        `<meta http-equiv="Content-Security-Policy" content="${policy}"><script>${gsap}\nwindow.__hyperframes={getVariables:()=> (${data})}</script>`,
    )
  if (!html.includes('Content-Security-Policy')) throw Error('Template runtime unavailable')
  return {
    size,
    html:
      html +
      `<script>
 const chapter=document.getElementById('sectionNumber');
 if(chapter&&chapter.scrollWidth>chapter.clientWidth&&chapter.clientWidth>0)
   chapter.style.fontSize=(parseFloat(getComputedStyle(chapter).fontSize)*chapter.clientWidth/chapter.scrollWidth*.96)+'px';
 const fpTimeline=window.__timelines.main;
 if(${push === true}){
  fpTimeline.fromTo('#root',{scale:1},{scale:1.038,transformOrigin:'50% 50%',duration:${size.seconds * 0.8},ease:'power1.inOut'},${size.seconds * 0.09});
 }
 window.fpSeek=t=>fpTimeline.pause().totalTime(t,false);
 const fpEvents=fpTimeline.getChildren().flatMap(t=>{
   const el=t.targets?.()[0];
   const box=el?.getBoundingClientRect?.();
   return box&&t.duration()>0?[{at:t.startTime(),width:box.width,x:(box.left+box.width/2)*1920/${size.width}}]:[]
 }).sort((a,b)=>a.at-b.at);
 window.fpEvents=fpEvents;
 if(parent!==window){
  addEventListener('message',e=>{if(e.source===parent&&Number.isFinite(e.data?.seek))window.fpSeek(e.data.seek)});
  parent.postMessage({motionReady:true,events:fpEvents},'*');
 }
 </script>`,
  }
}

export async function filmCard(body, doc, signal) {
  const { size, html } = cardDocument({ ...body, ratio: doc.ratio })
  const { fps } = doc,
    [w, h] = frameSize(doc.ratio, 1080)
  const count = Math.round(size.seconds * fps)
  const dir = fs.mkdtempSync(path.join(temp, 'card-'))
  const output = path.join(dir, uid() + '.mp4')
  let browser, proc
  const stop = () => {
    browser?.close().catch(() => {})
    proc?.kill()
  }
  signal.addEventListener('abort', stop, { once: true })
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    signal.throwIfAborted()
    const page = await browser.newPage({
      viewport: { width: size.width, height: size.height },
      offline: true,
    })
    await page.route('**/*', (r) => r.abort())
    await page.setContent(html)
    const cues = await page.evaluate(async () => {
      await document.fonts.ready
      return window.fpEvents
    })
    const args = [
      '-nostdin',
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-c:v',
      'mjpeg',
      '-i',
      'pipe:0',
    ]
    if (body.sound === true) {
      const audio = path.join(dir, 'cues.pcm')
      fs.writeFileSync(audio, soundSamples(cues, count / fps))
      args.push('-f', 's16le', '-ar', '48000', '-ac', '2', '-i', audio, '-c:a', 'aac', '-b:a', '160k')
    }
    if (w !== size.width || h !== size.height)
      args.push(
        '-vf',
        `scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`,
      )
    proc = spawn(
      ffmpeg,
      [
        ...args,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        output,
      ],
      { stdio: ['pipe', 'ignore', 'pipe'] },
    )
    let failure = ''
    proc.stderr.on('data', (d) => (failure = (failure + String(d)).slice(-450)))
    proc.stdin.on('error', (e) => {
      failure ||= e.message
    })
    const done = once(proc, 'close').catch((e) => {
      failure = e.message
      return [1]
    })
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted()
      if (failure) throw Error(failure)
      await page.evaluate((t) => {
        window.fpSeek(t)
      }, i / fps)
      const jpg = await page.screenshot({ type: 'jpeg', quality: 96, timeout: 15000 })
      await new Promise((resolve, reject) => proc.stdin.write(jpg, (e) => (e ? reject(e) : resolve())))
    }
    proc.stdin.end()
    if ((await done)[0] !== 0) throw Error(failure || 'Motion encoding failed.')
    signal.throwIfAborted()
    return await ingest(output, body.template + '.mp4', 'Motion')
  } finally {
    signal.removeEventListener('abort', stop)
    proc?.kill()
    await browser?.close().catch(() => {})
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

export function installCards(app, attach) {
  let active = false
  app.post('/api/motion/preview', (req, res) => res.json({ html: cardDocument(req.body).html }))
  app.post('/api/motion/append', async (req, res) => {
    guard(req.body)
    if (active) throw Error('Another motion graphic is rendering.')
    active = true
    const ac = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) ac.abort()
    })
    try {
      const { doc, id, rev } = state()
      const media = await filmCard(req.body, doc, ac.signal)
      ac.signal.throwIfAborted()
      attach(res, media, { id, rev, append: true })
    } finally {
      active = false
    }
  })
}

import { createFileRoute } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useState, useRef } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Pause,
  Play,
  Plus,
  X,
  Box,
  Smartphone,
  Scissors,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
} from 'lucide-react'
import { claimAccess } from '@/lib/server-fns'
import { Support, FreeOption, Receipt } from '../Checkout'
import '../showcase.css'

export const Route = createFileRoute('/')({ component: Page })
const films = [
  {
    key: 'crumb',
    name: 'Crumb Run',
    desc: 'Tracking shot',
    movie:
      'https://media.base44.com/videos/public/6b1fe6a6da3143c1916e5a81/50c7dd4428a298cfb5005fbbefc309e0_crumb.mp4',
    block:
      'https://media.base44.com/videos/public/6b1fe6a6da3143c1916e5a81/82b08f83b964a86dd866b6a8edd6fd29_crumb-block.mp4',
    poster:
      'https://media.base44.com/images/public/6b1fe6a6da3143c1916e5a81/a812d318957926bfadd00b7817025601_crumb.jpg',
    wire: 'https://media.base44.com/images/public/6b1fe6a6da3143c1916e5a81/73c728dec8da56a2618287d51b873639_crumb-block.jpg',
  },
  {
    key: 'paper',
    name: 'Paper Sun',
    desc: 'Rooftop leap',
    movie:
      'https://media.base44.com/videos/public/6b1fe6a6da3143c1916e5a81/783d9d17b512afaf823e67f94f6feecd_paper.mp4',
    block:
      'https://media.base44.com/videos/public/6b1fe6a6da3143c1916e5a81/ad6db19ec0421abf8630c542c8255f51_paper-block.mp4',
    poster:
      'https://media.base44.com/images/public/6b1fe6a6da3143c1916e5a81/b27e95f98f82ad0857da6a08a4115e33_paper.jpg',
    wire: 'https://media.base44.com/images/public/6b1fe6a6da3143c1916e5a81/64a402ab1c2cfc12047593f7b2c4418c_paper-block.jpg',
  },
  {
    key: 'tide',
    name: 'The Tide Above',
    desc: 'Camera push',
    movie:
      'https://media.base44.com/videos/public/6b1fe6a6da3143c1916e5a81/0b02434f8d8effa7f4e1b913eb855179_tide.mp4',
    block:
      'https://media.base44.com/videos/public/6b1fe6a6da3143c1916e5a81/6eaef4b81f42829cdb73cf33d841f361_tide-block.mp4',
    poster:
      'https://media.base44.com/images/public/6b1fe6a6da3143c1916e5a81/8a6277c1cf0b95d75cf3f719a83cd553_tide.jpg',
    wire: 'https://media.base44.com/images/public/6b1fe6a6da3143c1916e5a81/f8b568f0be59e264fb53e857132c6cb5_tide-block.jpg',
  },
]
const workflowImages = [
  'https://media.base44.com/images/public/6b1fe6a6da3143c1916e5a81/dd3595b44b1814d3476c0e497fc7788a_stage.jpg',
  'https://media.base44.com/images/public/6b1fe6a6da3143c1916e5a81/a7757509a7ed407f0abaaf3dc85f7b58_handset.jpg',
  'https://media.base44.com/images/public/6b1fe6a6da3143c1916e5a81/04ae6b2406f15bd42a0d7be14ee716c6_edit.jpg',
]
const points = [
  [
    Box,
    'Block the scene',
    'Place characters and props in 3D. Frame the shot and preview the movement before you spend a generation credit.',
  ],
  [
    Smartphone,
    'Move the camera',
    'Pair your phone by QR code on your local network. Tilt and turn it to record a handheld camera move for the scene.',
  ],
  [
    Scissors,
    'Make the cut',
    'Bring the take onto your timeline. Split and trim clips yourself, or ask Director to move a cut a few frames earlier.',
  ],
]
const faq = [
  [
    'What do I get?',
    'The Framepath Studio source code, build scripts and setup guide for an Apple silicon Mac. You get the same features whether you pay or download for free.',
  ],
  [
    'What do I need to run it?',
    'Use an Apple silicon Mac with Google Chrome, Node.js 24 with npm, Python 3 and Apple Command Line Tools. Setup uses Terminal and compiles the video tools on your Mac. This preview doesn’t include a signed installer.',
  ],
  [
    'Which AI do you recommend?',
    'We recommend GPT-6.3 Astra in ChatGPT. Framepath selects it when your Codex account offers it. Attach audio to let Director hear up to 12 seconds alongside 24 matched video frames. You can also ask it to build a 3D set, track an actor or cut on a sound.',
  ],
  [
    'Do I need to pay for AI?',
    'You can block, animate and edit locally for free. Director and AI generation use your own connected accounts. Providers such as Higgsfield and Kie.ai can charge for generations.',
  ],
  [
    'Where are my projects stored?',
    'Your Mac stores the project and media in a folder you choose. You can select a synced folder. When you use a connected AI provider, the references you submit go to that provider.',
  ],
]
function Mark() {
  return (
    <a className="word" href="#top" aria-label="Framepath home">
      <svg aria-hidden="true" viewBox="0 0 33 34">
        <path fill="currentColor" d="M2 4H31L25 11H10V27L2 31ZM13 14H25L19 21H13Z" />
      </svg>
      Framepath
    </a>
  )
}
function Viewer() {
  const [index, pick] = useState(0),
    [split, move] = useState(45),
    [playing, setPlaying] = useState(false),
    [progress, setProgress] = useState(0),
    [failed, fail] = useState(false)
  const a = useRef(null),
    b = useRef(null)
  const film = films[index]
  function stop() {
    a.current?.pause()
    b.current?.pause()
    setPlaying(false)
  }
  async function play() {
    const v = a.current,
      w = b.current
    if (playing) {
      stop()
      return
    }
    try {
      if (v.ended || w.ended) {
        v.currentTime = 0
        w.currentTime = 0
      } else if (w.readyState) w.currentTime = v.currentTime
      await Promise.all([v.play(), w.play()])
      if (v === a.current) setPlaying(true)
    } catch {
      if (v === a.current) {
        stop()
        fail(true)
      }
    }
  }
  useEffect(() => {
    if (!playing) return
    let frame
    function advance() {
      const v = a.current,
        w = b.current
      if (v?.duration && w?.duration) {
        if (Math.abs(w.currentTime - v.currentTime) > 0.085 && !w.seeking)
          w.currentTime = Math.min(v.currentTime, w.duration)
        setProgress((100 * v.currentTime) / v.duration)
      }
      frame = requestAnimationFrame(advance)
    }
    frame = requestAnimationFrame(advance)
    return () => cancelAnimationFrame(frame)
  }, [playing])
  function change(i) {
    if (i === index) return
    stop()
    pick(i)
    move(45)
    setProgress(0)
    fail(false)
  }
  return (
    <section className="viewer" aria-label="Compare the blocking to a generated clip" id="examples">
      <div className="monitor" style={{ '--split': split + '%' }}>
        <video
          key={film.key + 'a'}
          ref={a}
          aria-label={film.name + ' rendered with AI'}
          poster={film.poster}
          muted
          playsInline
          preload="none"
          src={film.movie}
          onEnded={stop}
        />
        <video
          key={film.key + 'b'}
          ref={b}
          className="before"
          aria-label={film.name + ' 3D blocking'}
          poster={film.wire}
          muted
          playsInline
          preload="none"
          src={film.block}
          onEnded={stop}
        />
        <div className="plate left">3D BLOCKING</div>
        <div className="plate right">AI VIDEO</div>
        <div className="seam">
          <span>
            <ChevronLeft size={17} />
            <ChevronRight size={17} />
          </span>
        </div>
        <input
          type="range"
          aria-label="Compare 3D blocking and AI video"
          aria-valuetext={split + '% blocking'}
          value={split}
          min="0"
          max="100"
          onChange={(e) => move(+e.target.value)}
        />
        <div className="transport">
          <button aria-label={playing ? 'Pause comparison' : 'Play comparison'} onClick={play}>
            {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
          </button>
          <span>{failed ? 'Video unavailable · drag to compare stills' : film.name}</span>
          <div className="rail">
            <i style={{ width: progress + '%' }} />
          </div>
          <small>00:0{Math.floor((6 * progress) / 100)} / 00:06</small>
        </div>
      </div>
      <div className="titles">
        {films.map((f, i) => (
          <button key={f.key} onClick={() => change(i)} aria-pressed={index === i}>
            <img src={f.poster} alt="" />
            <strong>{f.name}</strong>
          </button>
        ))}
      </div>
    </section>
  )
}
function Access({ dialog }) {
  const [checkout, allow] = useState(false)
  const [token, setToken] = useState(''),
    [notice, setNotice] = useState('')
  const register = useServerFn(claimAccess)
  const next = useRef(null)
  useEffect(() => {
    if (token) next.current?.focus()
  }, [token])
  const signup = useMutation({
    mutationFn: (data) => register({ data }),
    onSuccess: (r) => {
      allow(r.checkout)
      setToken(r.token)
      setNotice('')
    },
    onError: () => setNotice('We couldn’t save your details. Check your connection and try again.'),
  })
  function submit(e) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const name = f.get('name').trim(),
      email = f.get('email').trim(),
      website = f.get('website')
    if (!name || /^[=+@-]|[<>]/.test(name)) return setNotice('Enter your name to continue.')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setNotice('Enter a valid email address.')
    setNotice('')
    signup.mutate({ name, email, website })
  }
  return (
    <dialog
      ref={dialog}
      className="access"
      aria-labelledby="access-title"
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current.close()
      }}
    >
      <div className="inside">
        <button className="close" type="button" aria-label="Close" onClick={() => dialog.current.close()}>
          <X size={20} />
        </button>
        <p className="kicker">FRAMEPATH STUDIO &nbsp; / &nbsp; {token ? '02' : '01'} OF 02</p>
        {!token ? (
          <>
            <h2 id="access-title">Get Framepath.</h2>
            <p>Enter your name and email, then choose a price or get Framepath for free.</p>
            <form onSubmit={submit}>
              <label>
                Name
                <input name="name" autoComplete="name" placeholder="Your name" maxLength={90} required />
              </label>
              <label>
                Email
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  placeholder="you@example.com"
                  required
                />
              </label>
              <input name="website" autoComplete="off" hidden tabIndex={-1} aria-hidden="true" />
              <small>
                We store your name and email for download access and optional checkout. This doesn’t sign you
                up for marketing.
              </small>
              <button disabled={signup.isPending} className="lime">
                {signup.isPending ? (
                  <>
                    <LoaderCircle size={16} />
                    Saving…
                  </>
                ) : (
                  <>
                    Continue
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>
          </>
        ) : (
          <>
            <h2 id="access-title" ref={next} tabIndex={-1}>
              {checkout ? 'Choose your price.' : 'Get the source.'}
            </h2>
            {checkout ? (
              <Support token={token} />
            ) : (
              <>
                <p>
                  Paid checkout is temporarily unavailable. You can still download the complete Mac source ZIP
                  for free.
                </p>
                <FreeOption />
              </>
            )}
          </>
        )}
        {notice && (
          <p className="error" role="alert">
            {notice}
          </p>
        )}
      </div>
    </dialog>
  )
}
function Page() {
  const dialog = useRef(null)
  const [canceled, setCanceled] = useState(false)
  useEffect(() => {
    setCanceled(new URLSearchParams(window.location.search).get('checkout') === 'canceled')
  }, [])
  if (canceled) return <Receipt cancel />
  function open() {
    dialog.current.showModal()
  }
  return (
    <main className="fp" id="top">
      <header>
        <Mark />
        <nav>
          <a href="#workflow">How it works</a>
          <a href="#faq">FAQ</a>
        </nav>
        <button className="topcta" onClick={open}>
          Get Framepath
          <ArrowUpRight size={16} />
        </button>
      </header>
      <section className="hero">
        <div className="eyebrow">
          <i /> MAC SOURCE PREVIEW &nbsp;·&nbsp; V0.1
        </div>
        <h1>
          Block it. Shoot it. <em>Cut it.</em>
        </h1>
        <p>
          Plan your shot in 3D, move the camera with your phone, and edit the result with AI. All in one
          studio.
        </p>
        <button className="lime" onClick={open}>
          Get Framepath free <ArrowRight size={19} />
        </button>
      </section>
      <Viewer />
      <section className="workflow" id="workflow">
        <p className="kicker">HOW IT WORKS</p>
        <h2>
          From a rough idea to a <em>final cut.</em>
        </h2>
        <div className="points">
          {points.map(([Icon, h, body], i) => (
            <article key={h}>
              <figure>
                <img
                  loading="lazy"
                  src={workflowImages[i]}
                  alt={
                    [
                      'Crumb Run on the Framepath 3D stage',
                      'Simulated mobile camera controls',
                      'Director and the timeline after an eight-frame trim',
                    ][i]
                  }
                />
              </figure>
              <div>
                <Icon size={27} strokeWidth={1.65} />
                <span>0{i + 1}</span>
              </div>
              <h3>{h}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="faqs" id="faq">
        <div>
          <p className="kicker">FAQ</p>
          <h2>
            Before you <em>start.</em>
          </h2>
        </div>
        <div>
          {faq.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Plus size={19} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <section className="end">
        <h2>
          Ready to <em>direct?</em>
        </h2>
        <button className="lime" onClick={open}>
          Get Framepath free <ArrowRight size={18} />
        </button>
        <p>Apple silicon Mac · Terminal setup · Free download</p>
      </section>
      <footer>
        <Mark />
        <span>Framepath Studio · 2026</span>
      </footer>
      <Access dialog={dialog} />
    </main>
  )
}

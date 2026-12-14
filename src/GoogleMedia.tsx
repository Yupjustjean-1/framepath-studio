import { useRef, useEffect, useState } from 'react'
import { ArrowUpRight, CloudCheck, RefreshCw, Download, Upload } from 'lucide-react'
import { api, useStudio } from './api'
export const onStudio = location.port === '4317'
export async function google(route: string, body?: any) {
  if (!onStudio) throw Error('Google relay is only available in your main studio.')
  let response
  try {
    response = await fetch('http://127.0.0.1:4318/' + route, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-framepath': '1', ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(65000),
      redirect: 'error',
      credentials: 'omit',
    })
  } catch {
    throw Error('Google relay offline. Start the Framepath Google relay on this Mac.')
  }
  const data = await response.json()
  if (!response.ok) throw Error(data.error || 'Could not reach MacBook Pro.')
  return data
}
export function GoogleStatus({ compact = false }) {
  const [status, set] = useState<any>()
  const [message, note] = useState('')
  const [busy, work] = useState(false)
  useEffect(() => {
    let stop = false
    function check() {
      google('status')
        .then((x) => {
          if (!stop) set(x)
        })
        .catch(() => {
          if (!stop) set({ offline: true })
        })
    }
    check()
    const t = setInterval(check, 13000)
    return () => {
      stop = true
      clearInterval(t)
    }
  }, [])
  return (
    <div className={compact ? 'stack' : 'section'}>
      <h3>
        {status?.connected && <CloudCheck />} Google CLI ·{' '}
        {status?.connected
          ? 'MacBook Pro online'
          : !status
            ? 'Checking…'
            : status?.offline
              ? 'Relay offline'
              : 'MacBook Pro offline'}
      </h3>
      <p>
        {status?.connected
          ? status.auth
            ? 'API credential configured. Generation may cost money.'
            : 'API login needed on MacBook Pro. Google Flow can be used separately.'
          : 'Both Macs need the paired Wi-Fi connection and running relay.'}
      </p>
      {!compact && (
        <>
          <button
            className="subtle"
            disabled={busy || !status?.connected || status?.busy}
            onClick={async () => {
              work(true)
              note('')
              try {
                const data = await google('check', {})
                set(data)
                note('Image and video dry runs passed. No generation submitted.')
              } catch (e: any) {
                note(e.message)
              } finally {
                work(false)
              }
            }}
          >
            <RefreshCw />
            {busy ? 'Testing…' : 'Test connection'}
          </button>
          {message && <p>{message}</p>}
          <p>
            On the MacBook Pro, open <b>Connect Google.command</b> inside Framepath-Google. Enter your paid
            API key only in Google’s prompt. The worker checks again every 30 seconds. If offline after a
            restart, open <b>Start worker.command</b>.
          </p>
        </>
      )}
    </div>
  )
}
export function FlowTransfer({
  prompt,
  refs,
  video,
  watch,
}: {
  watch: (id: string) => void
  prompt: string
  refs: string[]
  video: boolean
}) {
  const s = useStudio()
  const file = useRef<HTMLInputElement>(null)
  const [notice, note] = useState('')
  return (
    <div className="stack">
      <p>
        Use your Google Flow account. Open Flow, paste the prompt, and attach the references you want. Review
        the cost there before creating.
      </p>
      {refs.map((id) => {
        const a = s.snap.assets.find((x) => x.id === id)
        return a ? (
          <a key={id} className="button subtle" download={a.name} href={'/media/' + id}>
            <Download /> {a.name.slice(0, 26)}
          </a>
        ) : null
      })}
      <button
        className="primary generateNow"
        disabled={!prompt.trim()}
        onClick={() => {
          navigator.clipboard
            .writeText(prompt)
            .then(() => note('Prompt copied. Paste in Flow.'))
            .catch(() => note('Select and copy the prompt above.'))
          window.open('https://flow.google.com/', '_blank', 'noopener,noreferrer')
        }}
      >
        Copy prompt & open Flow <ArrowUpRight />
      </button>
      {notice && <p>{notice}</p>}
      <input
        type="file"
        ref={file}
        hidden
        accept={video ? 'video/*' : 'image/*'}
        onChange={async (e) => {
          const item = e.target.files?.[0]
          if (item) {
            e.target.value = ''
            note('Importing…')
            try {
              const fd = new FormData()
              fd.set('file', item)
              fd.set('id', s.snap.id)
              fd.set('origin', 'Google Flow')
              const result = await api('import', fd)
              s.accept(result)
              watch(result.added)
              note('Imported ' + item.name)
            } catch (err: any) {
              note(err.message)
            }
          }
        }}
      />
      <button className="subtle" onClick={() => file.current?.click()}>
        <Upload />
        Import Flow {video ? 'video' : 'image'}
      </button>
      <p>Import your downloaded result into the Drive library, then choose To timeline or Replace cut.</p>
    </div>
  )
}

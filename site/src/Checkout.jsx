import { prices } from './lib/prices'
import { useState, useRef, useEffect } from 'react'
import { useServerFn } from '@tanstack/react-start'
import { ArrowUpRight, Heart, Check, Download } from 'lucide-react'
import { openCheckout, readReceipt } from './lib/server-fns'

const memory = 'framepath-order'
const download = 'https://github.com/Yupjustjean-1/framepath-studio/archive/refs/heads/main.zip'
const guide = 'https://github.com/Yupjustjean-1/framepath-studio#install'
const dollars = (cents) =>
  (cents / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  })

export function DownloadLinks() {
  return (
    <>
      <a href={download} className="free">
        <Download size={18} />
        Download free · ZIP
      </a>
      <a className="guide" href={guide} target="_blank" rel="noreferrer">
        Read the Mac setup guide <ArrowUpRight size={15} />
      </a>
    </>
  )
}

export function Support({ token }) {
  const create = useServerFn(openCheckout)
  const [amount, change] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, warn] = useState('')
  const sending = useRef(false)
  const attempt = useRef('')
  const cents = amount * 100
  const valid = prices.includes(amount)
  useEffect(() => {
    const reset = () => {
      sending.current = false
      setBusy(false)
    }
    window.addEventListener('pageshow', reset)
    return () => window.removeEventListener('pageshow', reset)
  }, [])
  async function pay(event) {
    event.preventDefault()
    if (sending.current || !valid) return
    sending.current = true
    setBusy(true)
    warn('')
    try {
      attempt.current ||= crypto.randomUUID()
      const result = await create({ data: { cents, token, attempt: attempt.current } })
      if (!result?.url) throw new Error()
      sessionStorage.setItem(memory, JSON.stringify({ token, cents, checkoutId: result.checkoutId }))
      window.location.assign(result.url)
    } catch {
      warn('Checkout couldn’t open. Try again later or download for free.')
      setBusy(false)
      sending.current = false
    }
  }
  return (
    <section className="choice">
      <h3>
        <Heart size={19} />
        What’s it worth to you?
      </h3>
      <p>Choose a one-time price in USD for the Mac source ZIP. The free version has the same files.</p>
      <form onSubmit={pay}>
        <div className="amounts" role="group" aria-label="Choose price in US dollars">
          {prices.map((n) => (
            <button
              type="button"
              key={n}
              disabled={busy}
              aria-pressed={amount === n}
              onClick={() => {
                change(n)
                warn('')
              }}
            >
              {dollars(n * 100)}
            </button>
          ))}
        </div>
        <small>
          No subscription. Review the total at Base44 Payments before paying. Download immediately after
          checkout.
        </small>
        <button disabled={busy || !valid} className="lime">
          {busy
            ? 'Opening checkout…'
            : valid
              ? 'Continue to checkout · ' + dollars(cents)
              : 'Choose a price above'}
          <ArrowUpRight size={16} />
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
    </section>
  )
}

export function Receipt({ cancel = false }) {
  const check = useServerFn(readReceipt)
  const [state, status] = useState(cancel ? 'canceled' : 'checking')
  const [amount, setAmount] = useState(0)
  const [retry, refresh] = useState(0)
  useEffect(() => {
    if (cancel) return
    let active = true,
      timer
    async function poll(count) {
      let s = 'unknown'
      try {
        const data = JSON.parse(sessionStorage.getItem(memory))
        if (!data) {
          if (active) status('missing')
          return
        }
        const result = await check({ data })
        if (!active) return
        setAmount(data.cents)
        s = result
      } catch {
        s = 'unknown'
      }
      if (!active) return
      status(s)
      if ((s === 'pending' || s === 'unknown') && count < 4)
        timer = setTimeout(() => poll(count + 1), 2000 * (count + 1))
    }
    poll(0)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [check, cancel, retry])
  const messages = {
    paid: 'Your payment of ' + dollars(amount) + ' USD was confirmed. Thank you for supporting Framepath.',
    canceled: 'Checkout was canceled. Your Mac source ZIP is still available.',
    checking: 'Checking your payment with Base44…',
    refunded: 'Your payment was refunded.',
    failed: 'Payment was unsuccessful. Your free download is available below.',
    pending: 'Your payment is still processing. Please wait before paying again.',
    unknown: 'We couldn’t confirm the payment. Check your receipt before paying again.',
    missing: 'Open this page in the tab where you started checkout to check payment status.',
  }
  return (
    <main className="fp return">
      <div className="access">
        <div className="inside">
          <p className="kicker">FRAMEPATH STUDIO</p>
          <h2>
            {state === 'paid' ? (
              <>
                <Check /> Thank you.
              </>
            ) : (
              'Your download.'
            )}
          </h2>
          <p role="status">{messages[state] ?? messages.unknown}</p>
          {['pending', 'unknown'].includes(state) && (
            <button
              className="guide"
              onClick={() => {
                status('checking')
                refresh((n) => n + 1)
              }}
            >
              Check again
            </button>
          )}
          <DownloadLinks />
          <a href="/" className="guide">
            Back to Framepath
          </a>
        </div>
      </div>
    </main>
  )
}

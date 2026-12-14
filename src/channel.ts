// One authenticated, ordered exchange at a time. No requests leave the paired host.
export type Channel = {
  readyState: number
  bufferedAmount: number
  send(data: string): void
  close(): void
  onmessage: ((e: MessageEvent) => void) | null
  onclose: ((e: CloseEvent) => void) | null
}
const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
  v.toString(16).padStart(2, '0'),
).join('')
export function httpsCamera(secret: string): Channel {
  const queue: any[] = []
  let abort: AbortController | undefined,
    next = 0,
    connected: boolean | undefined
  const channel: Channel = {
    readyState: 0,
    bufferedAmount: 0,
    onmessage: null,
    onclose: null,
    send(raw) {
      const v = JSON.parse(raw)
      // Coalesce continuous samples without dropping record, stop or recenter.
      if (['pose', 'motion', 'pad', 'fov'].includes(v.type)) {
        for (let i = queue.length - 1; i >= 0; i--) {
          const prev = queue[i]
          if (!['pose', 'motion', 'pad', 'fov'].includes(prev.type)) break
          if (prev.type === v.type && prev.side === v.side) {
            queue.splice(i, 1)
            break
          }
        }
      }
      if (queue.length >= 32) return finish(1006)
      queue.push(v)
    },
    close() {
      finish(1006)
    },
  }
  function finish(code: number) {
    if (channel.readyState === 3) return
    channel.readyState = 3
    abort?.abort()
    clearTimeout(next)
    channel.onclose?.(new CloseEvent('close', { code }))
  }
  function receive(data: Blob | string) {
    channel.onmessage?.(new MessageEvent('message', { data }))
  }
  async function tick() {
    const started = performance.now()
    abort = new AbortController()
    const timeout = window.setTimeout(() => abort?.abort(), 2600)
    try {
      const response = await fetch('/camera/exchange', {
        method: 'POST',
        signal: abort.signal,
        redirect: 'error',
        credentials: 'omit',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + secret },
        body: JSON.stringify({ id, commands: queue.splice(0) }),
      })
      if (!response.ok) return finish(response.status === 403 ? 1000 : 1006)
      const { ready, frame, status } = await response.json()
      if (channel.readyState === 3) return
      channel.readyState = 1
      if (connected !== ready) {
        connected = ready
        receive(JSON.stringify({ type: 'connected', value: ready }))
      }
      if (status?.type === 'status') receive(JSON.stringify(status))
      if (frame) {
        const binary = atob(frame)
        const data = new Uint8Array(binary.length)
        for (let i = 0; i < data.length; i++) data[i] = binary.charCodeAt(i)
        receive(new Blob([data], { type: 'image/jpeg' }))
      }
      next = window.setTimeout(tick, Math.max(1, 20 - (performance.now() - started)))
    } catch {
      finish(1006)
    } finally {
      clearTimeout(timeout)
    }
  }
  next = window.setTimeout(tick, 0)
  return channel
}

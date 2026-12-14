// Ephemeral PKCE flow. Tokens and verifier live only in this server process.
import { auth } from '@modelcontextprotocol/sdk/client/auth.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { randomBytes } from 'node:crypto'
const endpoint = new URL('https://mcp.higgsfield.ai/mcp')
const scope = 'openid email offline_access'
const approved = (url) => ['https://higgsfield.ai', 'https://mcp.higgsfield.ai'].includes(new URL(url).origin)
export function createLogin(port) {
  const redirectUrl = 'http://127.0.0.1:' + port + '/oauth/higgsfield'
  let state,
    verifier,
    info,
    tokens,
    go,
    expires = 0
  const provider = {
    redirectUrl,
    clientMetadata: {
      client_name: 'Framepath Studio',
      redirect_uris: [redirectUrl],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope,
    },
    state: () => state,
    clientInformation: () => info,
    saveClientInformation: (i) => {
      info = i
    },
    tokens: () => tokens,
    saveTokens: (t) => {
      tokens = t
    },
    saveCodeVerifier: (v) => {
      verifier = v
    },
    codeVerifier: () => verifier,
    redirectToAuthorization: (url) => {
      if (!approved(url)) throw Error('Unexpected sign-in service')
      go = String(url)
    },
    invalidateCredentials: (what) => {
      if (what === 'all' || what === 'tokens') tokens = undefined
      if (what === 'all' || what === 'client') info = undefined
      if (what === 'all' || what === 'verifier') verifier = undefined
    },
  }
  const options = {
    serverUrl: endpoint,
    scope,
    resourceMetadataUrl: new URL('https://mcp.higgsfield.ai/.well-known/oauth-protected-resource/mcp'),
    fetchFn: async (url, init) => {
      if (!approved(url?.url || url)) throw Error('Unrecognized OAuth service')
      return fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(25000) })
    },
  }
  return {
    provider,
    async start() {
      state = randomBytes(32).toString('hex')
      expires = Date.now() + 300000
      await auth(provider, options)
      if (!go) throw Error('No authorization link returned')
      return go
    },
    async finish(query) {
      if (
        !state ||
        query.state !== state ||
        expires < Date.now() ||
        typeof query.code !== 'string' ||
        !query.code
      )
        throw Error('Invalid or expired sign-in')
      state = undefined
      try {
        const result = await auth(provider, { ...options, authorizationCode: query.code })
        if (result !== 'AUTHORIZED' || !tokens?.access_token) throw Error('Sign-in failed')
      } finally {
        verifier = go = undefined
      }
    },
  }
}
let pending, active
export const hasDirect = () => !!active
export const directSession = () => active?.client
export async function callDirect(name, args) {
  const { client, tools } = active
  if (name === 'models_list' && tools.includes('models_explore')) {
    name = 'models_explore'
    args = { ...args, action: 'list' }
  }
  const tool = tools.find((t) => t === name || t === 'higgsfield.' + name)
  if (!tool) throw Error('Higgsfield MCP does not advertise ' + name + ' on this connection.')
  return client.callTool({ name: tool, arguments: args }, undefined, { timeout: 120000 })
}
export function installSignIn(app, port) {
  app.post('/api/higgs/login', async (_, res) => {
    const attempt = (pending = createLogin(port))
    const url = await attempt.start()
    if (attempt !== pending) throw Error('Sign-in was replaced')
    res.set('Cache-Control', 'no-store').json({ url })
  })
  app.post('/api/higgs/disconnect', (_, res) => {
    const old = active
    active = pending = null
    old?.client.close().catch(() => {})
    res.json({ ok: true })
  })
  app.get('/oauth/higgsfield', async (req, res) => {
    res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer').type('text')
    const login = pending
    if (!login) return res.status(400).send('Start a new sign-in from Framepath.')
    let client
    try {
      await login.finish(req.query)
      client = new Client({ name: 'Framepath Studio', version: '1.0' })
      await client.connect(new StreamableHTTPClientTransport(endpoint, { authProvider: login.provider }))
      const tools = []
      let cursor
      do {
        const page = await client.listTools({ cursor })
        tools.push(...page.tools.map((t) => t.name))
        cursor = page.nextCursor
      } while (cursor && tools.length < 500)
      if (!tools.some((t) => t.endsWith('generate_video')) || login !== pending)
        throw Error('No compatible video tool')
      active?.client.close().catch(() => {})
      active = { client, tools }
      pending = null
      res.send('Higgsfield is connected. Close this tab and return to Framepath.')
    } catch {
      client?.close().catch(() => {})
      res
        .status(400)
        .send(
          'Sign-in did not complete. Start again in Framepath or connect Higgsfield through ChatGPT Apps.',
        )
    }
  })
}

import { hasDirect, callDirect } from './connect.mjs'
import { bridge } from './codex.mjs'
import { temp, mediaPath } from './storage.mjs'
import fs from 'node:fs'
let connection, timeout
export function disconnect() {
  clearTimeout(timeout)
  const old = connection
  connection = null
  old?.then(({ c }) => c.close()).catch(() => {})
}
async function connect() {
  const c = bridge(true)
  try {
    await c.ready
    const { thread } = await c.call('thread/start', {
      ephemeral: true,
      cwd: temp,
      approvalPolicy: 'never',
      sandbox: 'read-only',
    })
    const { data } = await c.call(
      'mcpServerStatus/list',
      {
        serverName: 'codex_apps',
        connectorId: 'asdk_app_6a3293e129088191abf0875820e839da',
        threadId: thread.id,
        detail: 'toolsAndAuthOnly',
      },
      150000,
    )
    if (!data[0]?.tools?.['higgsfield.generate_video'])
      throw Error('Connect Higgsfield in your ChatGPT apps first.')
    return { c, threadId: thread.id }
  } catch (err) {
    c.close()
    throw err
  }
}
export async function higgs(tool, args = {}) {
  if (
    ![
      'balance',
      'models_list',
      'media_upload',
      'media_confirm',
      'estimate_image_cost',
      'estimate_video_cost',
      'generate_image',
      'generate_video',
      'jobs_wait',
    ].includes(tool)
  )
    throw Error('Unknown tool')
  clearTimeout(timeout)
  try {
    let r
    if (hasDirect()) r = await callDirect(tool, args)
    else {
      const { c, threadId } = await (connection ??= connect())
      r = await c.call(
        'mcpServer/tool/call',
        { threadId, server: 'codex_apps', tool: 'higgsfield.' + tool, arguments: args },
        120000,
      )
    }
    let data = r.structuredContent
    if (!data)
      try {
        data = JSON.parse(r.content.find((x) => x.type === 'text').text)
      } catch {
        throw Error(r.content[0]?.text?.slice(0, 420) || 'Higgsfield did not return a result')
      }
    if (r.isError || data?.error)
      throw Error(data.error?.message || String(data.error || data.message || 'Higgsfield error'))
    return data
  } catch (e) {
    disconnect()
    throw e
  } finally {
    timeout = setTimeout(disconnect, 600000)
    timeout.unref()
  }
}
export async function putRef(a) {
  const info = await higgs('media_upload', { filename: a.name })
  const slot = info.uploads?.[0]
  if (!slot || !slot.upload_url.startsWith('https://')) throw Error('Upload unavailable')
  const response = await fetch(slot.upload_url, {
    method: 'PUT',
    headers: { 'content-type': slot.content_type },
    body: await fs.openAsBlob(mediaPath(a)),
    redirect: 'error',
  })
  if (!response.ok) throw Error('Reference upload failed')
  await higgs('media_confirm', { type: a.kind, media_id: slot.media_id })
  return { role: a.kind, value: slot.media_id }
}

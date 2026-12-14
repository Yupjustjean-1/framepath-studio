#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
const base = 'http://127.0.0.1:' + Number(process.env.PORT || 4317)
async function api(route, body) {
  let r
  try {
    r = await fetch(base + '/api/' + route, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', 'x-framepath': '1' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(600000),
    })
  } catch (e) {
    throw Error('Start Framepath Studio on ' + base + ' before using this tool. ' + e.message)
  }
  if (!r.ok) throw Error((await r.json()).error || r.statusText)
  return r.json()
}
const server = new McpServer(
  { name: 'framepath', version: '0.1.0' },
  {
    instructions:
      'Start with read_project and studio_guide. Always use returned id and rev. Reversible project edits use edit_project. Inspect media first. Use preview_frames to verify composition and pacing after edits. Generated footage is added as a draft for human approval; never misrepresent a draft as a completed generation.',
  },
)
function tool(name, description, inputSchema, fn, read = false) {
  server.registerTool(
    name,
    {
      description,
      inputSchema,
      annotations: { readOnlyHint: read, destructiveHint: false, openWorldHint: false },
    },
    async (args) => {
      try {
        const result = await fn(args)
        return result?.content ? result : { content: [{ type: 'text', text: JSON.stringify(result) }] }
      } catch (e) {
        return { isError: true, content: [{ type: 'text', text: e.message }] }
      }
    },
  )
}
const stamp = {
  id: z.string().describe('Project id'),
  rev: z.number().int().describe('Revision from read_project'),
}
const brief = (s) => ({ id: s.id, rev: s.rev, name: s.doc.name, added: s.added, clips: s.doc.clips.length })
tool(
  'studio_guide',
  'Read exact action shapes, coordinates, timeline behavior, examples, and constraints before editing.',
  {},
  () => api('guide'),
  true,
)
tool(
  'read_project',
  'Inspect active timeline, all camera and actor keys, library, board, versions and notes.',
  { includeHistory: z.boolean().optional() },
  async ({ includeHistory }) => {
    const s = await api('state')
    if (!includeHistory) delete s.history
    for (const a of s.assets) {
      delete a.wave
      delete a.transcript
    }
    return s
  },
  true,
)
tool(
  'inspect_media',
  'See sampled video frames in time order or a still image. Use transcribe for dialogue.',
  { media: z.string() },
  async (a) => {
    const result = await api('analyze', a)
    return {
      content: [
        { type: 'text', text: result.summary },
        { type: 'image', mimeType: 'image/jpeg', data: result.data },
      ],
    }
  },
  true,
)
tool(
  'preview_frames',
  'Inspect one to six rendered frames of the current stage, a saved shot, or the layered edit with titles at specific times in seconds. Omit shot for active stage. No project edits or saved files.',
  {
    ...stamp,
    source: z.enum(['stage', 'timeline']),
    shot: z.number().int().min(0).optional(),
    times: z.array(z.number().min(0)).min(1).max(6),
  },
  async (a) => {
    const { frames, width, height } = await api('preview', a)
    return {
      content: [
        {
          type: 'text',
          text: a.source + ' ' + width + ' × ' + height + ' at ' + a.times.join(', ') + ' seconds in order',
        },
        ...frames.map((f) => ({ type: 'image', mimeType: 'image/jpeg', data: f.data })),
      ],
    }
  },
  true,
)
tool(
  'transcribe',
  'Run local Whisper speech recognition. Returns segments with source times in seconds.',
  { media: z.string() },
  (a) => api('transcribe', a),
)
tool(
  'detect_scenes',
  'Detect shot boundaries locally and return source time ranges.',
  { media: z.string() },
  (a) => api('scenes', a),
  true,
)
tool(
  'detect_pauses',
  'List silent intervals [start, end] in a source, in seconds.',
  { media: z.string() },
  (a) => api('silence', a),
  true,
)
tool(
  'edit_project',
  'Apply one reversible batch. Read studio_guide for the full grammar. Includes cut, split, update, add, captions, sequence, actor, row, follow, camera, scene, view and generation drafts.',
  {
    ...stamp,
    label: z.string(),
    actions: z.array(z.object({ op: z.string() }).catchall(z.unknown())).max(600),
  },
  async (a) => {
    const { snapshot, ...rest } = await api('actions', a)
    return { ...rest, ...(snapshot ? brief(snapshot) : {}) }
  },
)
tool(
  'history',
  'Undo, redo or restore a previous revision without deleting the current version.',
  { ...stamp, mode: z.enum(['undo', 'redo', 'restore']), revTo: z.number().int().optional() },
  async (a) => brief(await api('history', a)),
)
tool(
  'select_project',
  'Switch to an existing project using target or create a project by name. Set copy to duplicate current.',
  { ...stamp, target: z.string().optional(), name: z.string().optional(), copy: z.boolean().optional() },
  async (a) => brief(await api('projects', a)),
)
tool(
  'drive_library',
  'List studio media and Drive Inbox filenames, without access to unrelated Drive content.',
  {},
  async () => {
    const { inbox, library } = await api('storage')
    return { inbox, library: library.map(({ id, name, kind, duration }) => ({ id, name, kind, duration })) }
  },
  true,
)
tool(
  'import_media',
  'Link an existing Inbox filename (file) or library id (media) to the project. Optionally append on timeline.',
  { ...stamp, file: z.string().optional(), media: z.string().optional(), append: z.boolean().optional() },
  async (a) => brief(await api('inbox', a)),
)
tool(
  'render_stage',
  'Render stage animation to H.264 or a PNG at a time in seconds. Saves to Drive library, optionally appends. Allow time for browser rendering.',
  {
    ...stamp,
    stillAt: z.number().min(0).optional(),
    res: z.literal([360, 720, 1080]).optional(),
    append: z.boolean().optional(),
  },
  (a) => api('render-stage', a),
)
tool(
  'export_film',
  'Start an MP4 export of the current timeline to the studio Exports folder. Poll export_status.',
  {
    ...stamp,
    res: z.literal([360, 720, 1080, 2160]).optional(),
    mode: z.enum(['auto', 'hardware', 'software']).optional(),
  },
  (a) => api('export', a),
)
tool(
  'export_status',
  'Check progress and final output path.',
  { job: z.string().regex(/^[a-z0-9-]+$/) },
  async (a) => {
    const data = await api('export/' + a.job)
    if (data.result) data.result.url = base + data.result.url
    return data
  },
  true,
)
tool('cancel_export', 'Stop an in-progress export.', { job: z.string().regex(/^[a-z0-9-]+$/) }, (a) =>
  api('export/' + a.job + '/cancel', {}),
)
tool(
  'prepare_generation',
  'Prepare an image or video prompt with references in Generate. A person approves any credit usage.',
  { ...stamp, prompt: z.string(), refs: z.array(z.string()), kind: z.enum(['image', 'video']) },
  (a) => api('actions', { id: a.id, rev: a.rev, actions: [{ ...a, op: 'generate' }] }),
)
server.registerResource(
  'framepath-guide',
  'framepath://studio/guide',
  { mimeType: 'text/plain' },
  async (uri) => ({ contents: [{ uri: uri.href, text: (await api('guide')).guide }] }),
)
await server.connect(new StdioServerTransport())

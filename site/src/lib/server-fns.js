import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(bytes)].map((n) => n.toString(16).padStart(2, '0')).join('')
}

// The only public write is this narrow registration action. Raw records are admin-only.
export const claimAccess = createServerFn({ method: 'POST' })
  .validator(
    z
      .object({
        name: z
          .string()
          .trim()
          .min(1)
          .max(90)
          .regex(/^[^=+@\-\x00-\x1f<>][^\x00-\x1f<>]*$/u),
        email: z.string().trim().max(254).email(),
        website: z.string().max(0),
      })
      .strict(),
  )
  .handler(async ({ data, context }) => {
    const table = context.getBase44().asServiceRole.entities.StudioAccess
    const token = crypto.randomUUID()
    const receipt_hash = await digest(token)
    await table.create({
      name: data.name,
      email: data.email.toLowerCase(),
      support_requested: false,
      receipt_hash,
    })
    const settings = await context.getBase44().asServiceRole.entities.SupportSettings.list()
    const url = (settings.items ?? settings)[0]?.donation_url?.trim() || ''
    const parsed = URL.canParse(url) ? new URL(url) : null
    const supportUrl =
      parsed && parsed.protocol === 'https:' && !parsed.password && !parsed.username ? parsed.href : ''
    return { token, supportUrl }
  })

export const askToSupport = createServerFn({ method: 'POST' })
  .validator(z.object({ token: z.string().max(36).uuid() }).strict())
  .handler(async ({ data, context }) => {
    const table = context.getBase44().asServiceRole.entities.StudioAccess
    const receipt_hash = await digest(data.token)
    const list = await table.filter({ receipt_hash }, { limit: 1 })
    const row = (list.items ?? list)[0]
    if (!row || row.receipt_hash !== receipt_hash) return { ok: false }
    if (!row.support_requested) await table.update(row.id, { support_requested: true })
    return { ok: true }
  })

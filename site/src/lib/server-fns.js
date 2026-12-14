import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { enabled, receiptHash, start, verify } from './checkout.server'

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
          .regex(/^[^=+@\-\p{Cc}<>][^\p{Cc}<>]*$/u),
        email: z.string().trim().max(254).email(),
        website: z.string().max(0),
      })
      .strict(),
  )
  .handler(async ({ data, context }) => {
    const table = context.getBase44().asServiceRole.entities.StudioAccess
    const token = crypto.randomUUID()
    const receipt_hash = await receiptHash(token)
    await table.create({
      name: data.name,
      email: data.email.toLowerCase(),
      support_requested: false,
      receipt_hash,
    })
    const checkout = await enabled(context.getBase44().asServiceRole).catch(() => false)
    return { token, checkout }
  })

export const openCheckout = createServerFn({ method: 'POST' })
  .validator(z.unknown())
  .handler(async ({ data, context }) => {
    try {
      return await start(context.getBase44().asServiceRole, data)
    } catch {
      return null
    }
  })

export const readReceipt = createServerFn({ method: 'POST' })
  .validator(z.unknown())
  .handler(async ({ data, context }) => {
    try {
      return await verify(context.getBase44().asServiceRole, data)
    } catch {
      return 'unknown'
    }
  })

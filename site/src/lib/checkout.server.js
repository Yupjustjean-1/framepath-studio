// Server only. Never accept a product name, redirect, currency or processor URL from a buyer.
import { z } from 'zod'
import { prices } from './prices.js'

export const startInput = z
  .object({
    token: z.string().uuid(),
    cents: z
      .number()
      .int()
      .refine((cents) => prices.includes(cents / 100)),
  })
  .strict()

export const verifyInput = startInput
  .pick({ token: true, cents: true })
  .extend({
    checkoutId: z.string().min(1).max(256),
  })
  .strict()

export async function receiptHash(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(bytes)].map((n) => n.toString(16).padStart(2, '0')).join('')
}
export async function enabled(store) {
  const list = await store.entities.SupportSettings.list()
  return (list.items ?? list)[0]?.checkout_enabled === true
}

export async function start(store, raw) {
  const { token, cents } = startInput.parse(raw)
  if (!(await enabled(store))) return null
  const receipt_hash = await receiptHash(token)
  const rows = await store.entities.StudioAccess.filter({ receipt_hash }, { limit: 1 })
  const row = (rows.items ?? rows)[0]
  if (!row || row.receipt_hash !== receipt_hash) return null
  const binding = await receiptHash('framepath:' + token)
  const checkout = await store.payments.createCheckout({
    items: [{ name: 'Framepath Studio • Mac source download', amount: cents, quantity: 1, shippable: false }],
    currency: 'usd',
    presentation: 'redirect',
    buyer: { email: row.email },
    success_path: '/thank-you',
    cancel_path: '/?checkout=canceled',
    // Wix redirects do not support SDK idempotency keys. The buyer confirms once on the hosted page.
    metadata: { product: 'framepath-studio', binding },
  })
  const url = new URL(checkout.redirect_url)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    !checkout.checkout_id ||
    checkout.currency?.toLowerCase() !== 'usd' ||
    checkout.amount_total !== cents
  )
    throw new Error('Unexpected checkout')
  return { url: url.href, checkoutId: checkout.checkout_id }
}

export async function verify(store, raw) {
  const { token, cents, checkoutId } = verifyInput.parse(raw)
  const { items } = await store.payments.listPurchases({ checkout_id: checkoutId })
  const p = items.find((item) => item.checkout_id === checkoutId)
  if (
    !p ||
    p.metadata?.product !== 'framepath-studio' ||
    p.metadata?.binding !== (await receiptHash('framepath:' + token)) ||
    p.amount_total !== cents ||
    p.currency?.toLowerCase() !== 'usd'
  )
    return 'unknown'
  return ['paid', 'failed', 'refunded', 'canceled', 'pending'].includes(p.status) ? p.status : 'unknown'
}

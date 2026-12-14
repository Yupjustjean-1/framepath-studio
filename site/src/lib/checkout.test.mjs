import test from 'node:test'
import assert from 'node:assert/strict'
import { start, verify, receiptHash } from './checkout.server.js'
const params = { token: crypto.randomUUID(), cents: 500 }
const registration = { receipt_hash: await receiptHash(params.token), email: 'test@example.invalid' }
let outgoing
const store = {
  entities: {
    SupportSettings: { list: async () => [{ checkout_enabled: true }] },
    StudioAccess: { filter: async () => ({ items: [registration] }) },
  },
  payments: {
    createCheckout: async (request) => {
      outgoing = request
      return {
        redirect_url: 'https://example.invalid/pay',
        checkout_id: 'order',
        currency: 'usd',
        amount_total: request.items[0].amount,
      }
    },
  },
}
test('Only registered visitors with a valid amount can initiate a checkout', async () => {
  for (const cents of [0, -1, 99, 300, 501.5, 99999, 100001, '500', Infinity])
    await assert.rejects(start(store, { ...params, cents }))
  await assert.rejects(start(store, { ...params, success_path: 'https://example.invalid' }))
  assert.equal(await start(store, { ...params, token: crypto.randomUUID() }), null)
  assert.equal(await start({ entities: { SupportSettings: { list: async () => [{}] } } }, params), null)
  assert.equal(outgoing, undefined)
})
test('One-time payment with no physical delivery and Wix-compatible checkout fields', async () => {
  for (const n of [1, 2, 4, 5, 10, 15, 20, 40, 50, 100, 400, 1000]) {
    assert.equal((await start(store, { ...params, cents: n * 100 })).checkoutId, 'order')
    assert.equal(outgoing.items[0].amount, n * 100)
  }
  const result = await start(store, params)
  assert.equal(result.checkoutId, 'order')
  assert.equal(outgoing.items[0].amount, 500)
  assert.equal(outgoing.items[0].shippable, false)
  assert.equal(outgoing.items[0].recurring, undefined)
  assert.equal(outgoing.buyer.email, registration.email)
  assert.ok(!JSON.stringify(outgoing).includes(params.token))
  assert.equal('idempotency_key' in outgoing, false)
  assert.equal(outgoing.presentation, 'redirect')
  assert.equal(outgoing.success_path, '/thank-you')
  assert.equal(outgoing.currency, 'usd')
})
test('A return URL alone cannot confirm payment', async () => {
  await start(store, params)
  const receipt = { token: params.token, cents: 500, checkoutId: 'order' }
  const paid = {
    status: 'paid',
    metadata: outgoing.metadata,
    checkout_id: 'order',
    amount_total: 500,
    currency: 'usd',
  }
  async function check(change = {}, input = receipt) {
    return verify({ payments: { listPurchases: async () => ({ items: [{ ...paid, ...change }] }) } }, input)
  }
  assert.equal(await check(), 'paid')
  for (const status of ['pending', 'canceled', 'refunded', 'failed', 'unknown'])
    assert.equal(await check({ status }), status)
  for (const change of [
    { currency: 'eur' },
    { amount_total: 1 },
    { checkout_id: 'other' },
    { metadata: null },
    { metadata: { ...paid.metadata, product: 'other' } },
  ])
    assert.equal(await check(change), 'unknown')
  assert.equal(await check({}, { ...receipt, token: crypto.randomUUID() }), 'unknown')
})

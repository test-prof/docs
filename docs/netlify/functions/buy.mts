// Agents buy TestPro here over MPP (the Machine Payments Protocol, https://mpp.dev):
//
//   GET  /api/pro/buy       the plans, prices and how to pay, as JSON
//   POST /api/pro/buy       {"plan": "starter", "email": "dev@example.com"}
//   GET  /api/openapi.json  the MPP discovery document, with a payment offer per plan
//
// A POST without payment gets HTTP 402 with a `WWW-Authenticate: Payment` challenge for
// the plan's price. The agent pays it with a Stripe Shared Payment Token (Link's
// `link-cli mpp pay` asks the person to approve it in the Link app) and retries. We charge
// the token as a one-off PaymentIntent tagged `product: test-pro`, and the TestPro
// platform issues the license and emails the access token from that payment.
//
// Env: STRIPE_SECRET_KEY, and STRIPE_PROFILE_ID (the account's Stripe profile, `profile_…`).
import crypto from 'node:crypto'
import type { Config } from '@netlify/functions'
import Stripe from 'stripe'
import { Mppx, stripe } from 'mppx/server'
import { PRICES, PROMO_ENDS_AT, isPlan, type Plan } from '../../.vitepress/theme/testproPlans.ts'

const SITE = 'https://test-prof.evilmartians.io'
const PLAN_NAMES: Record<Plan, string> = { starter: 'Starter', team: 'Team', business: 'Business' }
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const priceOf = (plan: Plan, now = Date.now()) =>
  now < PROMO_ENDS_AT ? PRICES[plan].promo : PRICES[plan].regular

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

let mppx: ReturnType<typeof createMppx> | undefined

function createMppx() {
  const secretKey = process.env.STRIPE_SECRET_KEY
  const networkId = process.env.STRIPE_PROFILE_ID
  if (!secretKey || !networkId) throw new Error('STRIPE_SECRET_KEY and STRIPE_PROFILE_ID are required')

  return Mppx.create({
    methods: [
      stripe.charge({
        client: new Stripe(secretKey),
        networkId,
        paymentMethodTypes: ['card'],
        currency: 'usd',
        decimals: 2,
      }),
    ],
    // Signs the challenges, so a retry can only pay the price we quoted.
    secretKey: crypto.createHmac('sha256', secretKey).update('mpp-challenge-signing').digest('base64'),
  })
}

const catalog = () => ({
  product: 'TestPro',
  about: `${SITE}/pro.md`,
  billing: 'One year of TestPro, paid once. It does not renew on its own: buy again to extend.',
  plans: (Object.keys(PRICES) as Plan[]).map((plan) => ({
    plan,
    name: PLAN_NAMES[plan],
    price_usd: priceOf(plan),
    regular_price_usd: PRICES[plan].regular,
  })),
  launch_price_ends_at: Date.now() < PROMO_ENDS_AT ? new Date(PROMO_ENDS_AT).toISOString() : null,
  how_to_buy: {
    request: 'POST /api/pro/buy with JSON {"plan": "starter" | "team" | "business", "email": "<where the access token goes>"}',
    payment: 'MPP (https://mpp.dev): the POST answers 402 with a Payment challenge, payable with a Stripe Shared Payment Token.',
    with_link_cli: `npx @stripe/link-cli mpp pay ${SITE}/api/pro/buy -X POST -d '{"plan":"starter","email":"you@example.com"}'`,
    approval: 'Ask the person first: name the plan and the price. Link asks them to approve the payment in the Link app.',
  },
})

const cents = (usd: number) => String(Math.round(usd * 100))

const openApi = () => ({
  openapi: '3.1.0',
  info: { title: 'TestPro', version: '1.0.0' },
  'x-service-info': {
    categories: ['developer-tools'],
    docs: { homepage: `${SITE}/pro`, llms: `${SITE}/llms.txt` },
  },
  paths: {
    '/api/pro/buy': {
      get: {
        summary: 'TestPro plans, prices and how to pay',
        responses: { '200': { description: 'The catalog, as JSON' } },
      },
      post: {
        summary: 'Buy one year of TestPro; the access token goes to the email',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['plan', 'email'],
                properties: {
                  plan: { type: 'string', enum: Object.keys(PRICES) },
                  email: { type: 'string', format: 'email' },
                },
              },
            },
          },
        },
        'x-payment-info': {
          offers: (Object.keys(PRICES) as Plan[]).map((plan) => ({
            amount: cents(priceOf(plan)),
            currency: 'usd',
            description: `TestPro ${PLAN_NAMES[plan]}, one year`,
            intent: 'charge',
            method: 'stripe',
          })),
        },
        responses: {
          '200': { description: 'Paid; the access token goes to the email' },
          '402': { description: 'Payment Required' },
        },
      },
    },
  },
})

export default async (request: Request) => {
  if (new URL(request.url).pathname === '/api/openapi.json') return json(openApi())
  if (request.method === 'GET') return json(catalog())
  if (request.method !== 'POST') return json({ error: 'Use GET or POST.' }, 405)

  let body: { plan?: unknown; email?: unknown }
  try {
    body = await request.clone().json()
  } catch {
    return json({ error: 'Send JSON: {"plan": "starter", "email": "you@example.com"}', ...catalog() }, 400)
  }
  const { plan, email } = body
  if (!isPlan(plan)) return json({ error: `Unknown plan: ${String(plan)}`, ...catalog() }, 400)
  if (typeof email !== 'string' || !EMAIL.test(email)) {
    return json({ error: 'An email is required: the access token goes there.' }, 400)
  }

  mppx ??= createMppx()
  const price = priceOf(plan)
  const result = await mppx.charge({
    amount: price.toFixed(2),
    description: `TestPro ${PLAN_NAMES[plan]}, one year`,
    // Bound into the signed challenge, so a paid retry can't swap the plan or the email.
    metadata: { product: 'test-pro', source: 'mpp', plan, email },
    paymentIntentOptions: { receipt_email: email },
  })(request)

  if (result.status === 402) return result.challenge

  return result.withReceipt(
    json({
      status: 'paid',
      plan,
      price_usd: price,
      email,
      next: `The TestPro access token and install steps go to ${email} in a few minutes. Then follow ${SITE}/pro/thanks.md.`,
    }),
  )
}

export const config: Config = { path: ['/api/pro/buy', '/api/openapi.json'] }

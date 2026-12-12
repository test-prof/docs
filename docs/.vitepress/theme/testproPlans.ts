// Plans and prices, shared by the TestPro pages and the agent purchase function
// (netlify/functions/buy.mts). Keep build-time constants out of this file: the function
// imports it at runtime, where they are undefined.

// Launch price (code LAUNCH50): 50% off the first year until the end of 15 Dec 2026, Pacific time.
export const PROMO_ENDS_AT = Date.parse('2026-12-16T08:00:00Z')

export type Plan = 'starter' | 'team' | 'business'

// Yearly prices in USD, as the pricing cards show them.
export const PRICES: Record<Plan, { regular: number; promo: number }> = {
  starter: { regular: 395, promo: 198 },
  team: { regular: 995, promo: 498 },
  business: { regular: 4900, promo: 2450 },
}

export const isPlan = (value: unknown): value is Plan =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(PRICES, value)

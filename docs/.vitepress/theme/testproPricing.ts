// Shared by the TestPro page and the purchase confirmation page.

// Launch price (code LAUNCH50): 50% off the first year until the end of 15 Dec 2026, Pacific time.
export const PROMO_ENDS_AT = Date.parse('2026-12-16T08:00:00Z')

// Pages start from the promo state at build time, so the browser hydrates the same HTML
// the server rendered, then switch to the visitor's clock on mount. Starting from the
// visitor's clock instead leaves the hydrated Buy links with an expired promo code.
declare const __BUILT_AT__: number
export const PROMO_ACTIVE_AT_BUILD = __BUILT_AT__ < PROMO_ENDS_AT

export type Plan = 'starter' | 'team' | 'business'

// Yearly prices in USD, as the pricing cards show them.
export const PRICES: Record<Plan, { regular: number; promo: number }> = {
  starter: { regular: 395, promo: 198 },
  team: { regular: 995, promo: 498 },
  business: { regular: 4900, promo: 2450 },
}

// The Buy click remembers the plan and whether the launch price applied, so the
// confirmation page books the price the visitor clicked, even past the deadline.
// Stripe's redirect can't carry it: each plan has one Payment Link for both prices.
const CHECKOUT_KEY = 'testpro-checkout'
const CHECKOUT_MAX_AGE_MS = 24 * 60 * 60 * 1000

export const rememberCheckout = (plan: Plan, promo: boolean) => {
  try {
    localStorage.setItem(CHECKOUT_KEY, JSON.stringify({ plan, promo, at: Date.now() }))
  } catch {}
}

// Whether the launch price applied to the last Buy click for `plan`, or null if
// there is no recent click for that plan in this browser.
export const recallPromo = (plan: Plan): boolean | null => {
  try {
    const saved = JSON.parse(localStorage.getItem(CHECKOUT_KEY) ?? 'null')
    if (saved?.plan !== plan || Date.now() - saved.at > CHECKOUT_MAX_AGE_MS) return null
    return Boolean(saved.promo)
  } catch {
    return null
  }
}

export const isPlan = (value: unknown): value is Plan =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(PRICES, value)

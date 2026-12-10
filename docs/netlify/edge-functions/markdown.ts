// Content negotiation: a request that prefers Accept: text/markdown gets the page's
// Markdown copy (written at build time by .vitepress/agentMarkdown.ts) at the same URL.
// A request that accepts neither HTML nor Markdown gets a 406. Everything else gets
// the HTML as before. Both carry Vary: Accept; _headers adds the Link headers.
import type { Config, Context } from '@netlify/edge-functions'
import { markdownHeaders, markdownNotFound } from '../agentMarkdown.ts'

type Range = { type: string; subtype: string; q: number }

const parseAccept = (header: string): Range[] =>
  header.split(',').flatMap((part) => {
    const [range, ...params] = part.trim().split(';')
    const [type, subtype] = range.trim().toLowerCase().split('/')
    if (!type || !subtype) return []
    const qParam = params.map((p) => p.trim().toLowerCase()).find((p) => p.startsWith('q='))
    const q = qParam ? Number(qParam.slice(2)) : 1
    return Number.isFinite(q) ? [{ type, subtype, q }] : []
  })

// The q of the most specific range that matches type/subtype, or 0.
const qualityOf = (ranges: Range[], type: string, subtype: string) => {
  const match =
    ranges.find((r) => r.type === type && r.subtype === subtype) ??
    ranges.find((r) => r.type === type && r.subtype === '*') ??
    ranges.find((r) => r.type === '*' && r.subtype === '*')
  return match?.q ?? 0
}

// Markdown only when the client names text/markdown and rates it at least as high as
// HTML, so a browser's */* still gets HTML.
export const prefersMarkdown = (accept: string | null) => {
  if (!accept) return false
  const ranges = parseAccept(accept)
  const named = ranges.find((r) => r.type === 'text' && r.subtype === 'markdown')
  if (!named || named.q <= 0) return false
  return named.q >= qualityOf(ranges, 'text', 'html')
}

// A client that sends Accept and rates both text/html and text/markdown at 0 (or names
// neither, as with Accept: image/png). No Accept header at all means anything goes.
export const acceptsNeither = (accept: string | null) => {
  if (!accept) return false
  const ranges = parseAccept(accept)
  return qualityOf(ranges, 'text', 'html') <= 0 && qualityOf(ranges, 'text', 'markdown') <= 0
}

// The HTML, with Vary: Accept, since the same URL can also answer with Markdown.
const html = async (context: Context) => {
  const response = await context.next()
  if (!/\bAccept\b(?!-)/i.test(response.headers.get('Vary') ?? '')) response.headers.append('Vary', 'Accept')
  return response
}

export default async (request: Request, context: Context) => {
  if (!['GET', 'HEAD'].includes(request.method)) return html(context)
  const accept = request.headers.get('accept')
  if (acceptsNeither(accept)) {
    return new Response('Available as text/html or text/markdown.\n', {
      status: 406,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', Vary: 'Accept' },
    })
  }
  if (!prefersMarkdown(accept)) return html(context)

  const url = new URL(request.url)
  const markdownPath = url.pathname.endsWith('/') ? `${url.pathname}index.md` : `${url.pathname}.md`
  const markdown = await fetch(new URL(markdownPath, url), { method: request.method })
  if (!markdown.ok) {
    // A page with no Markdown copy (the post-checkout page) still gets its HTML;
    // a page that doesn't exist gets the Markdown 404.
    const page = await html(context)
    return page.status === 404 ? markdownNotFound(request) : page
  }

  // Fresh headers: fetch has already decoded the body, so the original
  // Content-Encoding and Content-Length no longer apply.
  return new Response(request.method === 'HEAD' ? null : markdown.body, {
    status: 200,
    headers: { ...markdownHeaders(url.origin, url.pathname), 'Cache-Control': 'public, max-age=0, must-revalidate' },
  })
}

export const config: Config = {
  path: '/*',
  // Files with an extension (assets, .md, .txt, robots.txt) never need negotiating.
  excludedPath: ['/assets/*', '/*.*'],
}

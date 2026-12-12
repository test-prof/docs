// A Markdown copy of every page, for coding agents and chat assistants.
//
// vitepress-plugin-llms writes the .md copy of each guide page. The home pages and
// /pro have an empty Markdown body (their content lives in LandingLayout and
// TestProLayout), so for those we convert the <main> of the built HTML instead.
// Either way the Markdown comes from the same source as the HTML.
//
// Agents find the copy four ways:
// - the URL plus .md (/index.md for the root and for a URL ending in /),
// - <link rel="alternate" type="text/markdown"> in the <head> (transformHead),
// - a Link header, written to _headers here,
// - content negotiation: netlify/edge-functions/markdown.ts serves the copy at the
//   page's own URL to a request that prefers Accept: text/markdown,
// - /llms.txt, written here, which lists the English guide, TestPro and the translations.
//
// Links inside the copies are absolute and point at other copies, so an agent holding
// one file without its URL can still follow them.
import fs from 'node:fs/promises'
import path from 'node:path'
import type { HeadConfig, PageData, SiteConfig } from 'vitepress'
import matter from 'gray-matter'
import { unified } from 'unified'
import rehypeParse from 'rehype-parse'
import rehypeRemark from 'rehype-remark'
import remarkGfm from 'remark-gfm'
import remarkStringify from 'remark-stringify'

export const SITE_URL = 'https://test-prof.evilmartians.io'

// Pages with no Markdown copy: the 404 page and the post-checkout page.
const hasMarkdown = (relativePath: string, frontmatter: Record<string, any>) =>
  relativePath !== '404.md' && !frontmatter.head?.some?.(
    ([tag, attrs]: HeadConfig) => tag === 'meta' && attrs?.name === 'robots' && /noindex/.test(String(attrs.content)),
  )

// The HTML URL and the Markdown URL of a source page, with cleanUrls:
// index.md -> / and /index.md, ru/index.md -> /ru/ and /ru/index.md, guide/a.md -> /guide/a and /guide/a.md.
export const pageUrls = (relativePath: string) => {
  const base = relativePath.replace(/\.md$/, '')
  if (base === 'index' || base.endsWith('/index')) {
    const html = '/' + base.slice(0, -'index'.length)
    return { html, markdown: html + 'index.md' }
  }
  return { html: '/' + base, markdown: '/' + base + '.md' }
}

export const markdownHead = (pageData: PageData): HeadConfig[] => {
  if (!hasMarkdown(pageData.relativePath, pageData.frontmatter)) return []
  const { markdown } = pageUrls(pageData.relativePath)
  return [['link', { rel: 'alternate', type: 'text/markdown', href: markdown }]]
}

// An internal link as the absolute URL of its Markdown copy: ./a.md, /guide/a, /pro#pricing
// and /ru/ become https://…/guide/a.md, …/pro.md#pricing and …/ru/index.md. External links,
// mailto: and files with another extension (llms-full.txt, images) keep their target.
export const markdownLink = (href: string, fromMarkdownPath: string) => {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith(SITE_URL)) return href
  const url = new URL(href, SITE_URL + fromMarkdownPath)
  if (url.origin !== SITE_URL) return href
  let pathname = url.pathname.replace(/\.html$/, '')
  if (pathname.endsWith('/')) pathname += 'index.md'
  else if (!/\.[a-z0-9]+$/i.test(pathname)) pathname += '.md'
  let hash = url.hash
  try {
    hash = decodeURIComponent(hash)
  } catch {}
  return SITE_URL + pathname + hash
}

// The same for every inline link and link definition of a Markdown text, outside code.
const absoluteLinks = (markdown: string, fromMarkdownPath: string) => {
  let fence: string | null = null
  return markdown
    .split('\n')
    .map((line) => {
      const marker = line.match(/^\s*(```|~~~)/)?.[1]
      if (marker) fence = fence === marker ? null : (fence ?? marker)
      if (fence) return line
      return line
        .replace(/(\]\()(<[^>]+>|[^)\s]+)/g, (_, open, target) => {
          const bare = target.replace(/^<|>$/g, '')
          return open + markdownLink(bare, fromMarkdownPath)
        })
        .replace(/^(\s*\[[^\]]+\]:\s*)(\S+)/, (_, open, target) => open + markdownLink(target, fromMarkdownPath))
    })
    .join('\n')
}

// Elements that make no sense as text: icons, form controls, media.
const DROP = new Set(['svg', 'video', 'audio', 'canvas', 'script', 'style', 'template', 'button', 'input', 'select', 'textarea', 'label', 'output', 'noscript'])

const isElement = (node: any, tagName?: string) => node?.type === 'element' && (!tagName || node.tagName === tagName)
const isBlank = (node: any) => node.type === 'text' && !node.value.trim()

// Turns the layout HTML into something that reads well as Markdown:
// - drops decoration (aria-hidden, hidden) and the DROP elements,
// - an image becomes its alt text,
// - a row of links (a hero's buttons, a list of logos) becomes a list,
// - a <summary> (an FAQ question) becomes a heading,
// - elements that sit side by side with no text between them get a space,
//   so "2.7x" and "vs. TestProf only" don't run together (outside code),
// - links point at the absolute URLs of the Markdown copies (markdownLink).
const tidyHast = (markdownPath: string) => () => (tree: any) => {
  const walk = (node: any) => {
    // Code stays as it is: its highlighted spans sit side by side on purpose.
    if (!node.children || isElement(node, 'pre') || isElement(node, 'code')) return
    node.children = node.children.flatMap((child: any) => {
      if (child.type === 'comment') return []
      if (!isElement(child)) return [child]
      if (DROP.has(child.tagName)) return []
      if (child.properties?.ariaHidden === 'true' || child.properties?.hidden) return []
      if (child.tagName === 'img') {
        const alt = String(child.properties?.alt ?? '').trim()
        return alt ? [{ type: 'text', value: alt }] : []
      }
      if (child.tagName === 'summary') child.tagName = 'h3'
      if (child.tagName === 'a' && typeof child.properties?.href === 'string') {
        child.properties.href = markdownLink(child.properties.href, markdownPath)
      }
      return [child]
    })
    const elements = node.children.filter((child: any) => !isBlank(child))
    if (!isElement(node, 'a') && elements.length > 1 && elements.every((child: any) => isElement(child, 'a'))) {
      node.children = [{ type: 'element', tagName: 'ul', properties: {}, children: elements.map((a: any) => ({ type: 'element', tagName: 'li', properties: {}, children: [a] })) }]
    }
    node.children = node.children.flatMap((child: any, i: number) =>
      i > 0 && isElement(child) && isElement(node.children[i - 1]) ? [{ type: 'text', value: ' ' }, child] : [child],
    )
    node.children.forEach(walk)
  }
  walk(tree)
}

const htmlToMarkdown = async (html: string, markdownPath: string) => {
  const main = html.match(/<main\b[^>]*>([\s\S]*)<\/main>/i)
  if (!main) throw new Error('no <main> in the page')
  const file = await unified()
    .use(rehypeParse, { fragment: true })
    .use(tidyHast(markdownPath))
    .use(rehypeRemark)
    .use(remarkGfm)
    .use(remarkStringify, { bullet: '-', emphasis: '_', rule: '-' })
    .process(main[1])
  return String(file).replace(/\n{3,}/g, '\n\n').trim() + '\n'
}

// The plugin's copy, minus its front matter, or null when the body is empty.
const pluginMarkdown = async (file: string) => {
  try {
    const text = await fs.readFile(file, 'utf8')
    const body = text.replace(/^---\n[\s\S]*?\n---\n/, '').trim()
    return body ? text : null
  } catch {
    return null
  }
}

const htmlFileFor = (outDir: string, relativePath: string) => path.join(outDir, relativePath.replace(/\.md$/, '.html'))

export const writeMarkdownCopies = async (siteConfig: SiteConfig) => {
  const { outDir } = siteConfig
  const headers: string[] = []

  for (const relativePath of siteConfig.pages) {
    const source = await fs.readFile(path.join(siteConfig.srcDir, relativePath), 'utf8')
    const { data: frontmatter } = matter(source)
    if (!hasMarkdown(relativePath, frontmatter)) continue

    const { html, markdown } = pageUrls(relativePath)
    const target = path.join(outDir, markdown)
    // The plugin writes ru/index.md to /ru.md; look there too.
    const pluginFile = path.join(outDir, relativePath.replace(/\/index\.md$/, '.md'))
    let text = await pluginMarkdown(target) ?? await pluginMarkdown(pluginFile)
    if (!text) {
      const page = await fs.readFile(htmlFileFor(outDir, relativePath), 'utf8')
      text = `---\nurl: ${markdown}\n---\n\n` + await htmlToMarkdown(page, markdown)
    } else {
      text = absoluteLinks(text, markdown)
    }
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, text)
    // Keep /ru.md and /ru/index.md the same.
    if (pluginFile !== target) await fs.writeFile(pluginFile, text)

    // The edge function adds Vary: Accept to the HTML.
    headers.push(
      html,
      `  Link: <${markdown}>; rel="alternate"; type="text/markdown"`,
      markdown,
      '  Content-Type: text/markdown; charset=utf-8',
      `  Link: <${SITE_URL}${html}>; rel="canonical", <${html}>; rel="alternate"; type="text/html"`,
      '  Vary: Accept',
    )
    // A locale home answers at /ru/ and at /ru.
    if (html.length > 1 && html.endsWith('/')) headers.push(html.slice(0, -1), `  Link: <${markdown}>; rel="alternate"; type="text/markdown"`)
  }

  await fs.writeFile(path.join(outDir, '_headers'), headers.join('\n') + '\n')
}

// /llms.txt: what the site is, then links to the Markdown copies, in sidebar order.
// The plugin's own list mixes all four languages in alphabetical order and leaves
// out TestPro, so we write this one by hand from the English sidebar.
type SidebarGroup = { text: string; items: { text: string; link: string }[] }

const TRANSLATIONS = [
  { label: 'Русский', link: '/ru/' },
  { label: '日本語', link: '/ja/' },
  { label: '简体中文', link: '/zh-cn/' },
]

export const writeLlmsTxt = async (siteConfig: SiteConfig, sidebar: SidebarGroup[]) => {
  const link = (text: string, href: string, note?: string) =>
    `- [${text}](${markdownLink(href, '/llms.txt')})${note ? `: ${note}` : ''}`
  const lines = [
    '# TestProf',
    '',
    '> TestProf is an open-source toolbox for profiling and speeding up Ruby test suites, RSpec and Minitest alike: profilers that show where the time goes, and recipes that fix the common causes. TestPro is the paid gem for coding agents, built on the same practice.',
    '',
    'Every page has a Markdown copy at its URL plus `.md`; the links below point to those copies. TestProf is built by Evil Martians.',
    '',
    ...sidebar.flatMap((group) => [`## ${group.text}`, '', ...group.items.map((item) => link(item.text, item.link)), '']),
    '## TestPro',
    '',
    link('TestPro', '/pro', 'a private gem for Claude Code, Codex, Cursor and other coding agents that makes a Rails test suite faster: a catalog of 40+ known causes of slow Rails tests, playbooks, and every fix measured before it is kept. Pricing, benchmark results and the speedup sprint for large suites.'),
    `- [Buy TestPro from an agent](${SITE_URL}/api/pro/buy): GET lists the plans and prices as JSON; POST {"plan", "email"} answers HTTP 402 with an MPP payment challenge, payable with a Stripe Shared Payment Token (for example \`npx @stripe/link-cli mpp pay\`). Ask the person first.`,
    '',
    '## Agent skill',
    '',
    '- [test-prof-diagnose](https://github.com/test-prof/docs/blob/master/plugin/skills/test-prof-diagnose/SKILL.md): a free skill that runs the TestProf profilers on a suite and writes a diagnosis with the fix for each cause. In Claude Code: `/plugin marketplace add test-prof/docs`, then `/plugin install test-prof@test-prof`.',
    '',
    '## Translations',
    '',
    ...TRANSLATIONS.map((t) => link(t.label, t.link)),
    '',
    '## Optional',
    '',
    `- [The whole documentation in one file](${SITE_URL}/llms-full.txt): every guide page, in all four languages`,
  ]
  await fs.writeFile(path.join(siteConfig.outDir, 'llms.txt'), lines.join('\n') + '\n')
}

// llms-full.txt joins the plugin's copies, each under a `url:` front matter block, with
// their links still relative. Rewrite each page's links against its own URL.
export const absoluteLinksInLlmsFull = async (siteConfig: SiteConfig) => {
  const file = path.join(siteConfig.outDir, 'llms-full.txt')
  const text = await fs.readFile(file, 'utf8')
  const parts = text.split(/(^---\nurl: (?:>-\n\s+)?\S+\n---$)/m)
  const rewritten = parts.map((part, i) => {
    if (i % 2 === 1) return part
    const header = parts[i - 1]?.match(/(https?:\/\/\S+)/)?.[1]
    return header ? absoluteLinks(part, new URL(header).pathname) : part
  })
  await fs.writeFile(file, rewritten.join(''))
}

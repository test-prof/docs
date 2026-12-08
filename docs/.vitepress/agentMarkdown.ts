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
//   page's own URL to a request that prefers Accept: text/markdown.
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
// - links get absolute URLs, so the Markdown works out of context.
const tidyHast = (pageUrl: string) => () => (tree: any) => {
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
        const href: string = child.properties.href
        if (href.startsWith('/')) child.properties.href = SITE_URL + href
        else if (href.startsWith('#')) child.properties.href = pageUrl + href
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

const htmlToMarkdown = async (html: string, pageUrl: string) => {
  const main = html.match(/<main\b[^>]*>([\s\S]*)<\/main>/i)
  if (!main) throw new Error('no <main> in the page')
  const file = await unified()
    .use(rehypeParse, { fragment: true })
    .use(tidyHast(pageUrl))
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
      text = `---\nurl: ${markdown}\n---\n\n` + await htmlToMarkdown(page, SITE_URL + html)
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
      `  Link: <${SITE_URL}${html}>; rel="canonical"`,
      '  Vary: Accept',
    )
    // A locale home answers at /ru/ and at /ru.
    if (html.length > 1 && html.endsWith('/')) headers.push(html.slice(0, -1), `  Link: <${markdown}>; rel="alternate"; type="text/markdown"`)
  }

  await fs.writeFile(path.join(outDir, '_headers'), headers.join('\n') + '\n')
}

// Shared by the edge functions: the headers of a Markdown response and the Markdown 404.

// A Markdown copy names its page as canonical and links back to it as the HTML version.
export const markdownHeaders = (origin: string, htmlPath: string) => ({
  'Content-Type': 'text/markdown; charset=utf-8',
  Vary: 'Accept',
  Link: `<${origin}${htmlPath}>; rel="canonical", <${htmlPath}>; rel="alternate"; type="text/html"`,
})

// Agents guess URLs; the 404 gives them a way back to the index.
export const markdownNotFound = (request: Request) => {
  const origin = new URL(request.url).origin
  const body = `# Not found\n\nThere is no page at this address. See [the site index](${origin}/llms.txt).\n`
  return new Response(request.method === 'HEAD' ? null : body, {
    status: 404,
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', Vary: 'Accept', 'Cache-Control': 'public, max-age=0, must-revalidate' },
  })
}

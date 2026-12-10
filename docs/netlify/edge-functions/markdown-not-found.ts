// A .md URL with no file behind it gets a Markdown 404 that links to /llms.txt,
// in place of the HTML 404 page. Existing .md files pass through untouched.
import type { Config, Context } from '@netlify/edge-functions'
import { markdownNotFound } from '../agentMarkdown.ts'

export default async (request: Request, context: Context) => {
  const response = await context.next()
  return response.status === 404 ? markdownNotFound(request) : response
}

export const config: Config = { path: '/*.md' }

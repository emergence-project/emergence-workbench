/** 도구 app_look (확장 app-view): 앱 안의 대화와 중앙만. 앱 밖의 입구와 제안을 검수하는 대화에는 없다 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { AppPicture } from '@rw/core/contract/appView'
import type { McpDeps } from '../index.js'

export function registerAppLook(server: McpServer, deps: McpDeps): void {
  const conn = deps.conn
  if (!conn?.id || conn.outside || conn.screen) return
  server.registerTool('app_look', {
    title: 'Look at an app screen',
    description: 'See a screen of the running Emergence Workbench as a picture. Use it before you tell the user where a menu or button is, and to understand a problem they describe on a screen. It is the real app with the user\'s real data, opened in a separate hidden window that can only read: the user\'s own window does not move, and you do not see their open menus, unsent text or scroll position. Accounts, keys, phone links and terminals are not shown. It is the running app, which can be older than a work copy. Not the same as screen_show, which puts a card in the conversation. Each picture stays in your context, so open only the screens you need. Do not copy a picture or private text in it to a public place (pull request, issue, About).',
    inputSchema: {
      screen: z.string().max(600).describe('Address of the screen after the host, from a link in the app or About: "#/" home, "#/settings", "#/agent/<conversation id>", "#/r/<project id>", "#/r/<project id>/tasks"'),
      width: z.number().int().min(360).max(1920).optional().describe('Window width in px (default 1440; 390 shows the phone layout)'),
      height: z.number().int().min(480).max(2000).optional().describe('Window height in px (default 900)'),
    },
    annotations: deps.ro,
  }, async ({ screen, width, height }) => {
    const q = new URLSearchParams({ to: screen, ...(width && { width: String(width) }), ...(height && { height: String(height) }) })
    const r = await deps.read(`/api/app-view/picture?${q}`)
    if (!r.ok) return r.error
    const p = AppPicture.parse(r.body)
    const lines = [
      `${p.title} · ${p.at}`,
      ...(p.at !== screen ? [`The app opened ${p.at} instead of ${screen}.`] : []),
      ...(p.unfinished ? ['The screen was still loading when the picture was taken; parts can be missing.'] : []),
      ...(p.hidden.length ? [`Not shown, because this window is view-only: ${p.hidden.join(', ')}. An error or empty part on the picture can come from this, not from the app.`] : []),
    ]
    return { content: [{ type: 'image' as const, data: p.jpeg, mimeType: 'image/jpeg' }, { type: 'text' as const, text: lines.join('\n') }] }
  })
}

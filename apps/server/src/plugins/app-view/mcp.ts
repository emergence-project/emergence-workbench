/** 도구 app_look (확장 app-view): 앱 안의 대화와 중앙만. 앱 밖의 입구와 제안을 검수하는 대화에는 없다 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { appLookLine, AppLookSteps, AppPicture } from '@rw/core/contract/appView'
import type { McpDeps } from '../index.js'

export function registerAppLook(server: McpServer, deps: McpDeps): void {
  const conn = deps.conn
  if (!conn?.id || conn.outside || conn.screen) return
  server.registerTool('app_look', {
    title: 'Look at an app screen',
    description: 'See a screen of the running Emergence Workbench as a picture. Use it before you tell the user where a menu or button is, and to understand a problem they describe on a screen. It is the real app with the user\'s real data, opened in a separate hidden window that can only read: steps can press and scroll there, but saving, approving, deleting and sending are refused. The user\'s own window does not move, and you do not see their open menus, unsent text or scroll position. Accounts, keys, phone links and terminals are not shown. It is the running app, which can be older than a work copy. Not the same as screen_show, which puts a card in the conversation. Each picture stays in your context, so open only the screens you need. Do not copy a picture or private text in it to a public place (pull request, issue, About). To try a whole flow, such as save, approve or delete, set example: true: it opens a temporary app with made-up data instead of the real one.',
    inputSchema: {
      screen: z.string().max(600).describe('Address of the screen after the host, from a link in the app or About: "#/" home, "#/settings", "#/agent/<conversation id>", "#/r/<project id>", "#/r/<project id>/tasks"'),
      width: z.number().int().min(360).max(1920).optional().describe('Window width in px (default 1440; 390 shows the phone layout)'),
      height: z.number().int().min(480).max(2000).optional().describe('Window height in px (default 900)'),
      example: z.boolean().optional().describe('true = the example app: the same version as the running app, with made-up data only. Every button works there, also save, approve and delete, and { type } works. What you save stays until nobody has used it for 5 minutes, then the app and its data are gone; other conversations share it. Start at "#/" to find its projects. Nothing in it reaches the real app or the internet'),
      steps: AppLookSteps.optional().describe('What to press or scroll before the picture, in order. { click: "name" } presses the button, tab or row with that text or label (nth when several have it); { x, y } presses that point of the last picture at the same width, height and steps; { scroll: 600 } scrolls down by px (negative = up) at the window center or at x, y; { type: "text" } writes into the text box pressed just before (example app only). Every call opens the screen again, so give all steps from the start. Use this to open menus and tabs and to see what is further down'),
    },
    annotations: deps.ro,
  }, async ({ screen, width, height, example, steps }) => {
    const q = new URLSearchParams({ to: screen, ...(example && { example: '1' }),...(width && { width: String(width) }), ...(height && { height: String(height) }), ...(steps?.length && { steps: JSON.stringify(steps) }) })
    const r = await deps.read(`/api/app-view/picture?${q}`)
    if (!r.ok) return r.error
    const p = AppPicture.parse(r.body)
    const lines = [
      `${example ? 'Example app, made-up data · ' : ''}${p.title} · ${p.at}`,
      ...p.steps.map((s, i) => [
        `${i + 1}. ${appLookLine({ steps: [steps?.[i]] })}${s.name && s.name !== steps?.[i]?.click ? ` = ${s.name}` : ''}`,
        ...(s.answered ? [`a browser dialog was answered with OK and the step went on: ${s.answered}`] : []),
        ...(s.sent?.length ? [`sent to the example app: ${s.sent.join(', ')}`] : []),
        ...(s.refused.length ? [`refused, nothing was saved or sent (view-only): ${s.refused.join(', ')}. The screen can still look as if it worked`] : []),
        ...(s.kept.length ? [`not done in this window: ${s.kept.join(', ')}`] : []),
      ].join(' · ')),
      ...(p.stopped ? [`Step ${p.steps.length + 1} was not done, and the picture shows the screen before it. ${p.stopped}`] : []),
      ...(p.at !== screen ? [p.steps.length ? `Now at ${p.at}.` : `The app opened ${p.at} instead of ${screen}.`] : []),
      ...(p.unfinished ? [`The screen was still loading when the picture was taken; parts can be missing.${p.waiting.length ? ` No answer yet: ${p.waiting.join(', ')}` : ''}`] : []),
      ...(p.hidden.length ? [`Not shown, because this window is view-only: ${p.hidden.join(', ')}. An error or empty part on the picture can come from this, not from the app.`] : []),
    ]
    return { content: [{ type: 'image' as const, data: p.jpeg, mimeType: 'image/jpeg' }, { type: 'text' as const, text: lines.join('\n') }] }
  })
}

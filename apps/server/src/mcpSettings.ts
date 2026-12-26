// 중앙의 설정 도구 둘 (명세 139): 목록 읽기와 카드로 제안하기. 설정마다 도구를 만들지 않는다. 바꾸는 도구는 없다
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { SettingAsked, SettingRows } from '@rw/core/contract/agentSettingCard'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })

/** 한 설정에 두 줄까지: 이름과 지금 값, 고를 값 */
export function settingLines(b: SettingRows): string {
  return b.settings.map((s) => {
    if (!s.choices) return `${s.key} · ${s.name} · ${s.place} · the card only opens the settings screen (no value)`
    const choices = s.choices.map((x) => `${x.value} = ${x.label}${x.note ? ` (${x.note})` : ''}${x.warns.length ? ` [${x.warns.join(' ')}]` : ''}${x.screen ? ' [opens the settings screen instead]' : ''}`)
    return `${s.key} · ${s.name} · ${s.place} · now ${s.now}\n  values: ${choices.join('; ')}`
  }).join('\n')
}

export function registerSettingTools(server: McpServer, get: (url: string) => Promise<Reply>, post: (url: string, payload: unknown) => Promise<Reply>): void {
  server.registerTool('setting_list', {
    title: 'App settings',
    description: 'The app settings you can propose to change with setting_propose: key, name, place on the settings screen, the value now, and the values the user can choose, with limits used and warnings. Secrets and sign-ins are never included.',
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async () => {
    const r = await get('/api/agent-central/settings')
    return r.ok ? text(settingLines(SettingRows.parse(r.body))) : r.error
  })
  server.registerTool('setting_propose', {
    title: 'Propose a settings change',
    description: 'Propose one app settings change on a card in this conversation. It changes nothing: only the user\'s press on the card changes the setting, and you cannot answer the card or change the setting another way. Read setting_list first for the key and the values. For a sign-in, a key, or an account that may cost money, the card only opens the settings screen. Propose one setting per call; a new call for the same setting replaces its unanswered card. End your turn after the call: the answer comes with the user\'s next message.',
    inputSchema: {
      setting: z.string().max(100).describe('Key from setting_list'),
      value: z.string().max(500).optional().describe('The new value: a value from setting_list, not its label. Leave out for a setting without values'),
      why: z.string().max(300).describe('One sentence the user reads on the card: why change it now. In the language of the conversation'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (a) => {
    const r = await post('/api/agent-central/setting', a)
    if (!r.ok) return r.error
    const b = SettingAsked.parse(r.body)
    return text(`Card ${b.card} is open for the user${b.replaced ? ', replacing the earlier unanswered one for this setting' : ''}: ${b.name}${b.screen ? ' (it opens the settings screen)' : ''}. Nothing is changed yet. Tell the user in one short line that the card waits for their answer.`)
  })
}

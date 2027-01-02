// 중앙 대화의 settings_read (12/27): 지금 켜진 설정을 짧은 영어 몇 줄로. 읽지 못한 값은 「not read」와 까닭을 적는다
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { SettingsNow } from '@rw/core/contract/settingsNow'
import { SettingRows } from '@rw/core/contract/agentSettingCard'
import type { Text } from './mcp.js'
import { ago, maskSecrets } from './mcpCentralRead.js'
import { findSettings, settingIndex, settingLines } from './mcpSettings.js'

/** 중앙에만 붙인다: 다른 대화에는 기기 이름과 설정을 주지 않는다 */
export function registerSettingsRead(server: McpServer, get: (url: string) => Promise<{ ok: true; body: unknown } | { ok: false; error: Text }>, ro: { readonly readOnlyHint: true; readonly openWorldHint: false }): void {
  server.registerTool('settings_read', {
    title: 'Read current settings',
    description: 'The settings that are on now: the server computer and whether it is reached, each device (on or off, app version, feedback help running / slots), app feedback handling, merging, turn limit and proposal screening, conversations at once with the running and queued counts, auto-compact, when questions and instructions are answered, and isolation. Then the key and value now of every setting you can propose to change with setting_propose. With find, only the matching settings, with the values the user can choose and their warnings (for an account its name, plan and limits used). Read only; no emails, sign-ins, keys or addresses. For the running app version use app_version.',
    inputSchema: { find: z.string().min(1).max(100).optional().describe('A setting key, or a word in the name or place of a setting (for example "theme" or "account")') },
    annotations: ro,
  }, async ({ find }) => {
    if (find) return { content: [{ type: 'text', text: proposableText(await get('/api/agent-central/settings'), find) }] }
    const [r, p] = await Promise.all([get('/api/settings/now'), get('/api/agent-central/settings')])
    if (!r.ok) return r.error
    const s = SettingsNow.safeParse(r.body)
    return { content: [{ type: 'text', text: s.success ? `${settingsText(s.data)}\n${proposableText(p)}` : 'The app server answered in a shape this entrance does not know (the entrance and the running app are different versions).' }] }
  })
}

/** 카드로 제안할 수 있는 설정 (명세 139). 대화가 서버에서 돌면 서버의 값이다 */
function proposableText(p: { ok: true; body: unknown } | { ok: false; error: Text }, find?: string): string {
  const rows = p.ok ? SettingRows.safeParse(p.body) : undefined
  const found = rows?.success && find ? findSettings(rows.data.settings, find) : undefined
  if (found) return found.length ? maskSecrets(`Settings you can propose to change with setting_propose (key · name · place · value now; values):\n${settingLines(found)}`) : 'No setting matches. Call settings_read without find for the list of keys.'
  if (rows?.success) return maskSecrets(`Settings you can propose to change with setting_propose (key · name = value now; read the values to choose with find):\n${settingIndex(rows.data.settings)}`)
  return `Settings you can propose to change: not read (${p.ok ? 'the server app is another version' : maskSecrets(p.error.content.map((x) => x.text).join(' ')).slice(0, 200)})`
}

const PICK = { off: 'off', manual: 'only when the user presses', instant: 'automatic' } as const
const MERGE = { green: 'when CI is green', approved: 'after the user approves', never: 'only by the user' } as const
const ANSWER = { manual: 'on request', instant: 'right away', daily: 'once a day' } as const
const WHY = { memory: 'not enough free memory', cpu: 'the CPU is busy or set aside for conversations that just started', limit: 'the picked number is reached', cap: 'this computer\'s maximum is reached', restart: 'the app waits to restart' } as const

export function settingsText(s: SettingsNow, now = new Date()): string {
  const out: string[] = ['Settings now (read only; the user changes them in Settings):']
  const sv = s.server
  out.push(`Server computer: ${!sv ? 'none set' : sv.this ? `${sv.name} (this computer)` : `${sv.name}, not this computer; ${sv.error ? `NOT reached: ${sv.error}` : sv.reached ? `reached ${ago(sv.reached, now)}` : 'not contacted yet'}`}`)
  if (!s.devices) out.push(`Devices: not read (${s.unread.devices ?? 'no reason given'})`)
  else {
    out.push(`Devices${s.alone ? ' (no sync with a personal repository, so only this one shows)' : ''}:`)
    for (const d of s.devices) {
      const gap = d.this ? '' : [d.behind ? `${d.behind} behind this computer` : '', d.ahead ? `${d.ahead} ahead` : ''].filter(Boolean).join(', ')
      out.push(`- ${d.name}${d.this ? ' (this computer)' : ''}${d.server ? ' (server)' : ''}: ${d.online ? 'on' : `off, last seen ${ago(d.seen, now)}`} · app ${d.version ? `${d.version}${d.pr ? ` (#${d.pr})` : ''}${gap ? `, ${gap}` : ''}` : 'version not read (not reported)'}${d.helper ? ` · helps with feedback ${d.helper.busy}/${d.helper.slots}` : ''}`)
    }
  }
  const f = s.feedback
  const old = 'not read (the server app is older)'
  out.push(!f ? `App feedback: not read (${s.unread.feedback ?? 'no reason given'})`
    : `App feedback${f.place ? ` (values of the server ${f.place})` : ''}: hand off ${f.pick ? PICK[f.pick] : old} · merge ${f.merge ? MERGE[f.merge] : old} · limit per turn ${f.minutes ? `${f.minutes} min` : old} · proposal screening ${f.screening === undefined ? old : f.screening === null ? 'off (feature turned off)' : f.screening.every ? `every ${f.screening.every} h, at ${f.screening.times.join(', ')}` : 'off'}`)
  if (!s.appFixes) out.push('App fixes are not available on this computer, so it takes no feedback itself.')
  const c = s.chats
  out.push(`Conversations at once (this computer): ${!c ? `not read (${s.unread.chats ?? 'no reason given'})` : `${c.picked ? `picked ${c.picked}, computer maximum ${c.cap}` : `automatic, up to ${c.cap}`} · ${c.running} running · ${c.queued} queued${c.queued ? ` (${c.why ? WHY[c.why] : 'starting soon'})` : ''}`}`)
  const { questions, instructions, at } = s.answers
  const when = (m: keyof typeof ANSWER) => `${ANSWER[m]}${m === 'daily' ? ` at ${at}` : ''}`
  out.push(`This computer: auto-compact central ${s.compact.central}%, others ${s.compact.other}% · answers questions ${when(questions)}, instructions ${when(instructions)} (other devices do not report theirs)`)
  const kinds = Object.entries(s.isolation.kinds)
  const of = (v: string) => kinds.filter(([, x]) => x === v).map(([k]) => k).join(', ')
  out.push(`Isolation (this computer, Claude): ${!s.isolation.ready ? `NOT available${s.isolation.why ? ` (${s.isolation.why})` : ''}` : `${s.isolation.unproven ? 'on but not proven on this system' : 'on'} for ${of('on') || 'none'}${of('off') ? ` · off for ${of('off')}` : ''}${of('follow') ? ` · by its task for ${of('follow')}` : ''}`}`)
  return maskSecrets(out.join('\n'))
}

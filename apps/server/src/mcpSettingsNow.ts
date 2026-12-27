// 중앙 대화의 app_version settings: true (12/27): 지금 켜진 설정을 짧은 영어 몇 줄로. 읽지 못한 값은 「not read」와 까닭을 적는다
import { z } from 'zod'
import { SettingsNow } from '@rw/core/contract/settingsNow'
import type { Text } from './mcp.js'
import { ago, maskSecrets } from './mcpCentralRead.js'

/** app_version의 설명과 칸에 중앙만 더 받는 것 */
export const SETTINGS_HELP = ' With settings: true it answers the settings that are on now instead: the server computer and whether it is reached, each device (on or off, app version, feedback help running / slots), app feedback handling, merging, turn limit, cloud handling and proposal screening, conversations at once with the running and queued counts, auto-compact, when questions and instructions are answered, and isolation. Read only; no accounts, keys or addresses.'
export const SETTINGS_INPUT = { settings: z.boolean().optional().describe('true = the settings that are on now instead of the version') }

export async function readSettings(get: (url: string) => Promise<{ ok: true; body: unknown } | { ok: false; error: Text }>): Promise<Text> {
  const r = await get('/api/settings/now')
  if (!r.ok) return r.error
  const s = SettingsNow.safeParse(r.body)
  return { content: [{ type: 'text', text: s.success ? settingsText(s.data) : 'The app server answered in a shape this entrance does not know (the entrance and the running app are different versions).' }] }
}

const PICK = { off: 'off', manual: 'only when the user presses', instant: 'automatic' } as const
const MERGE = { green: 'when CI is green', approved: 'after the user approves', never: 'only by the user' } as const
const ANSWER = { manual: 'on request', instant: 'right away', daily: 'once a day' } as const
const WHY = { memory: 'not enough free memory', cpu: 'the CPU is busy', limit: 'the picked number is reached', cap: 'this computer\'s maximum is reached', restart: 'the app waits to restart' } as const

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
    : `App feedback${f.place ? ` (values of the server ${f.place})` : ''}: hand off ${f.pick ? PICK[f.pick] : old} · merge ${f.merge ? MERGE[f.merge] : old} · limit per turn ${f.minutes ? `${f.minutes} min` : old} · proposal screening ${f.screens === undefined ? old : f.screens === null ? 'off (feature turned off)' : f.screens ? `up to ${f.screens} a day` : 'off'}`)
  if (!s.appFixes) out.push('App fixes are not available on this computer, so it takes no feedback itself.')
  out.push(`Feedback in the cloud: ${s.cloud === undefined ? `not read (${s.unread.cloud ?? 'no reason given'})` : s.cloud ? 'on' : 'off'}`)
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

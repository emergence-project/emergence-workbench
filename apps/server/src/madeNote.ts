// 에이전트가 만드는 형식 (명세 163): 앱 설정과 프로젝트(research.yaml의 output-formats:)에서 고른 것을 도구 output_add의 설명에 넣는 한 줄로.
// 앱은 다른 형식의 파일이 와도 거절하거나 바꾸지 않는다. 열려 있던 대화는 도구를 다시 연결할 때 새 값을 받는다
import { MadeNoteView } from '@rw/core/contract/settings'
import { KEY_HEADER, serverTarget } from './appKey.js'
import { madeList, type MadeFormats, type ProjectFormats } from '@rw/core'

const ORDER = 'What the user asks for in this conversation comes first, then this repository\'s guidance, then these.'
const sentence = (list: string, own: string) => `Formats the user chose (spec 163): ${list}. ${ORDER}${/\b(pdf|png)\b/.test(list) ? ' For a pdf or png, also hand over the source it is made from as an output of its own.' : ''}${/figure: (?!tikz)/.test(list) ? ' The figure format here replaces the rule above to hand over tikz.' : ''}${own}`

/** projects = 이 대화의 프로젝트들 (첫째가 대화의 프로젝트). 모두 맡겼으면 undefined이고, 설명은 지금과 같다 */
export function madeNote(app: MadeFormats, projects: readonly { id: string; formats?: ProjectFormats | undefined }[]): string | undefined {
  const [main, ...also] = projects
  const list = madeList(app, main?.formats)
  const others = also.map((p) => ({ id: p.id, list: madeList(app, p.formats) })).filter((p) => p.list !== list)
  if (!list && !others.length) return undefined
  const own = others.map((p) => ` In project ${p.id} instead: ${p.list || 'no format chosen'}.`).join('')
  return sentence(list || 'none', own)
}

/** 앱 밖의 입구(pnpm mcp)는 다른 프로세스라, 켤 때 앱 서버에 문장을 묻는다 (GET /api/settings/made-note). 닿지 않으면 없는 것으로 본다 */
export async function askMadeNote(): Promise<string | undefined> {
  const target = serverTarget()
  try {
    const r = await fetch(`${target.url.replace(/\/$/, '')}/api/settings/made-note`, { headers: { ...(target.key && { [KEY_HEADER]: target.key }) } })
    const body = r.ok ? MadeNoteView.safeParse(await r.json()) : undefined
    return body?.success ? body.data.note ?? undefined : undefined
  } catch { return undefined }
}

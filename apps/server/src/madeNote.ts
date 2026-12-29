// 에이전트가 만드는 형식 (명세 163): 앱 설정과 프로젝트(research.yaml의 output-formats:)에서 고른 것을 도구 output_add의 설명에 넣는 한 줄로.
// 앱은 다른 형식의 파일이 와도 거절하거나 바꾸지 않는다. 열려 있던 대화는 도구를 다시 연결할 때 새 값을 받는다
import { MadeNoteView } from '@rw/core/contract/settings'
import { KEY_HEADER, serverTarget } from './appKey.js'
import { MADE_KEYS, MADE_NAMES, madeList, type MadeFormats, type MadeName, type ProjectFormats } from '@rw/core'

const ORDER = 'What the user asks for in this conversation comes first, then this repository\'s guidance, then these.'
/** 「자동」의 기준 넷 (12/29 사용자 결정): 앱에서 보임 · 앱에서 고침 · 용량 · 관리 */
const AUTO = 'auto = you choose: the app shows it, the user can edit it in the app, the file is small, and it is easy to manage (text over binary, one self-contained file).'
const PICKS: Record<MadeName, string> = {
  report: 'report md, or html when layout or interaction matters',
  table: 'table csv',
  figure: 'plot svg, or png when it has thousands of points; diagram or LaTeX figure tikz',
  slides: 'slides html',
}
const NAMES = MADE_KEYS.map((k) => MADE_NAMES[k])

/** projects = 이 대화의 프로젝트들 (첫째가 대화의 프로젝트). 설명은 앞부분만 읽히기도 해서 (Claude Code의 글자 한도) 짧게 쓰고 앞에 둔다 */
export function madeNote(app: MadeFormats, projects: readonly { id: string; formats?: ProjectFormats | undefined }[]): string {
  const [main, ...also] = projects
  const list = madeList(app, main?.formats)
  const others = also.map((p) => ({ id: p.id, list: madeList(app, p.formats) })).filter((p) => p.list !== list)
  const all = [list, ...others.map((p) => p.list)].join(', ')
  const auto = NAMES.filter((n) => all.includes(`${n}: auto`))
  return [
    `Formats (spec 163): ${list}.${others.map((p) => ` In project ${p.id}: ${p.list}.`).join('')} ${ORDER}`,
    ...(auto.length ? [`${AUTO} Usually ${auto.map((n) => PICKS[n]).join('; ')}.`] : []),
    ...(/\b(pdf|png)\b/.test(all) || auto.includes('figure') ? ['With a pdf or png, also hand over the source it is made from.'] : []),
    ...(all.includes('slides: tex') ? ['For tex slides, hand over the HTML slides the user edits and the tex made from them.'] : []),
    ...(/figure: (?!tikz)/.test(all) ? ['The tikz rules below are only for tikz figures.'] : []),
  ].join(' ')
}

/** 앱 밖의 입구(pnpm mcp)는 다른 프로세스라, 켤 때 앱 서버에 문장을 묻는다 (GET /api/settings/made-note). 닿지 않으면 없는 것으로 본다 */
export async function askMadeNote(): Promise<string | undefined> {
  const target = serverTarget()
  try {
    const r = await fetch(`${target.url.replace(/\/$/, '')}/api/settings/made-note`, { headers: { ...(target.key && { [KEY_HEADER]: target.key }) } })
    const body = r.ok ? MadeNoteView.safeParse(await r.json()) : undefined
    return body?.success ? body.data.note : undefined
  } catch { return undefined }
}

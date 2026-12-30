/** 프로젝트 정보 제안 카드(projectInfoCard.ts)의 값 견주기. 카드를 여는 서버와 저장하는 화면이 같은 기준을 쓴다. 화면 번들에 zod가 들어가지 않게 타입만 가져온다 */
import type { InfoPatch } from './projectInfoCard.js'
import type { ResearchInfo, ResearchListItem } from './research.js'

export type InfoField = keyof InfoPatch
/** 카드에 보이는 차례 */
export const INFO_FIELDS = ['title', 'summary', 'question', 'kind', 'fields', 'state', 'image', 'color', 'folders'] as const satisfies readonly InfoField[]
export type InfoValues = Required<InfoPatch>

/** 지금 값: 이름 · 설명 · 카드 그림 · 고유 폴더는 research.yaml, 나머지는 컴퓨터의 설정 */
export const infoValues = (r: Pick<ResearchInfo, 'title' | 'question' | 'summary' | 'image' | 'folders'>, p: Pick<ResearchListItem, 'kind' | 'fields' | 'state' | 'color'>): InfoValues =>
  ({ title: r.title, question: r.question, summary: r.summary ?? '', image: r.image ?? '', folders: r.folders ?? [], kind: p.kind, fields: p.fields, state: p.state, color: p.color ?? null })

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
export const infoFieldsOf = (p: InfoPatch): InfoField[] => INFO_FIELDS.filter((k) => p[k] !== undefined)
const pick = (from: InfoPatch, keys: readonly InfoField[]): InfoPatch => Object.fromEntries(keys.map((k) => [k, from[k]]))

/** 아직 바꿀 것: 제안 가운데 지금 값과 다른 칸만 */
export const infoLeft = (next: InfoPatch, cur: InfoValues): InfoPatch => pick(next, infoFieldsOf(next).filter((k) => !same(next[k], cur[k])))
/** 그 칸들의 지금 값 */
export const infoNow = (next: InfoPatch, cur: InfoValues): InfoPatch => pick(cur, infoFieldsOf(next))
/** 카드가 열린 뒤 다른 곳에서 바뀐 칸: 지금 값이 카드의 「지금」도 제안도 아니다 */
export const infoMoved = (card: { now: InfoPatch; next: InfoPatch }, cur: InfoValues): InfoField[] =>
  infoFieldsOf(card.next).filter((k) => !same(cur[k], card.now[k]) && !same(cur[k], card.next[k]))

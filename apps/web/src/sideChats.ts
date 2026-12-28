// 오른쪽 에이전트 칸의 목록에 무엇을 먼저 둘지 (12/28 사용자 결정): 중앙 아래에 보는 것과 관련된 대화, 나머지는 접힌 「다른 대화」
import { LIBRARY_RID } from '@rw/core'
import { rank } from './AgentChatParts'
import { APP_RID, CENTRAL_RID, type ChatRow, type OutputRow } from './api'
import { t } from './i18n'
import { handedBy } from './outputComments'
import type { Route } from './router'

/** 칸의 곳(프로젝트)과 별개로 지금 보는 것: 개념노트 · 논문이거나 작업물 (id가 없으면 목록에서 고른 것) */
export type Seen = { k: 'library' } | { k: 'output'; rid: string; id?: string }

export interface SideGroup { key: 'library' | 'output' | 'place' | 'recent'; name: string; chats: ChatRow[] }

/** 프로젝트 안에서 개념노트 · 논문을 볼 때 먼저 보일 지식 · 문헌 대화 수 */
const LIBRARY_FIRST = 3
/** 프로젝트 밖 화면에서 먼저 보일 대화 수 */
export const RECENT = 12

/** 내가 답할 것 → 도는 것 → 나머지, 그 안에서 최근부터 */
export const sideOrder = (a: ChatRow, b: ChatRow) => rank(a) - rank(b) || b.updated.localeCompare(a.updated)

/** 앱 문서 · 소개 · 피드백 화면은 앱 개발 대화가 먼저 */
export const firstPlace = (page: Route['page']): string | undefined => (page === 'feedback' || page === 'about' || page === 'docs' ? APP_RID : undefined)

/** 이 칸의 곳 이름. 여러 프로젝트를 함께 보는 화면이면 프로젝트 이름을 준다 */
const placeName = (rid: string, project?: string) => rid === APP_RID ? t('앱 개발', 'App development')
  : rid === LIBRARY_RID ? t('지식 · 문헌', 'Knowledge and papers') : project ?? t('이 프로젝트', 'This project')

/**
 * all: 모든 곳의 대화. rid: 먼저 둘 곳(없으면 모든 곳의 최근 대화). mine: 그 곳의 대화(함께 보는 대화까지, 없으면 all에서 고른다).
 * 한 대화는 한 묶음에만 있고, 어느 묶음에도 없는 진행 중 대화는 모두 others다
 */
export function sideChats({ all, rid, mine, limit, project, library, output, except }: {
  all: readonly ChatRow[]; rid?: string; mine?: readonly ChatRow[]; limit?: number; project?: string
  library?: boolean; output?: Pick<OutputRow, 'chat' | 'versions'>; except?: string
}): { groups: SideGroup[]; others: ChatRow[] } {
  const usable = (c: ChatRow) => !c.archived && c.rid !== CENTRAL_RID && c.id !== except
  const live = all.filter(usable).sort(sideOrder)
  const taken = new Set<string>()
  const groups: SideGroup[] = []
  const add = (key: SideGroup['key'], name: string, chats: ChatRow[]) => {
    const rest = chats.filter((c) => !taken.has(c.id))
    rest.forEach((c) => taken.add(c.id))
    if (rest.length) groups.push({ key, name, chats: rest })
  }
  if (library && rid !== LIBRARY_RID) {
    const known = live.filter((c) => c.rid === LIBRARY_RID).sort((a, b) => Number(!!b.main) - Number(!!a.main) || b.updated.localeCompare(a.updated))
    add('library', placeName(LIBRARY_RID), known.slice(0, LIBRARY_FIRST))
  }
  const handed = output && handedBy(output, live)
  if (handed) add('output', t('이 작업물의 대화', "This output's conversation"), [handed])
  if (rid) add('place', placeName(rid, project), (mine ? mine.filter(usable).sort(sideOrder) : live.filter((c) => c.rid === rid)).slice(0, limit))
  // 프로젝트 밖 화면에서 먼저 둘 대화가 하나도 없으면(앱 개발 대화가 없는 앱의 피드백 화면) 최근 대화
  if (!groups.length && !mine) add('recent', t('최근 대화', 'Recent conversations'), live.slice(0, RECENT))
  return { groups, others: live.filter((c) => !taken.has(c.id)) }
}

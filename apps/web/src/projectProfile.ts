// 프로젝트 유형 · 분야 · 진행 상태 · 순서 (10/5 시안 "홈", 유형 목록은 명세 171). 화면 이름은 이 파일에서만 정한다
import type { JournalEntry } from '@rw/core'
import type { ProjectKindRow } from '@rw/core/contract/research'
import type { ProjectKind, ProjectState, RepoSync, ResearchListItem } from './api'
import { t, plural } from './i18n'

export const PROJECT_KIND_LABEL: Record<ProjectKind, string> = { research: t('연구', 'Research'), work: t('업무', 'Work') }
/** 처음부터 있는 유형인가. 아니면 사용자가 더한 유형이고 id가 곧 이름이다 (명세 171) */
export const builtInKind = (id: string): id is ProjectKind => id === 'research' || id === 'work'
/** 유형 목록 한 줄의 이름 */
export const kindRowName = (k: Pick<ProjectKindRow, 'id' | 'name'>): string => k.name ?? (builtInKind(k.id) ? PROJECT_KIND_LABEL[k.id] : k.id)
/** 프로젝트에 보이는 유형 이름: 더했거나 이름을 고친 유형이면 그 이름 */
export const kindName = (r: Pick<ResearchListItem, 'kind' | 'kindName'>): string => r.kindName ?? PROJECT_KIND_LABEL[r.kind]
/** 그 프로젝트의 유형 id. 처음 둘의 이름만 고친 것이면 처음 둘이다 */
export const kindId = (r: Pick<ResearchListItem, 'kind' | 'kindName'>, kinds: ProjectKindRow[] | undefined): string => (r.kindName && !kinds?.some((k) => k.id === r.kind && k.name === r.kindName) ? r.kindName : r.kind)
/** 흐름의 긴 이름 (11/11 사용자): 짧은 이름은 어디서나 "흐름"이고, 화면 제목 · 툴팁처럼 풀어 쓰는 곳만 프로젝트 유형을 따른다 */
export const flowName = (kind: ProjectKind = 'research') => (kind === 'work' ? t('업무 흐름', 'Workflow') : t('연구 흐름', 'Research flow'))
export const PROJECT_STATE_LABEL: Record<ProjectState, string> = { active: t('진행', 'In progress'), paused: t('멈춤', 'Paused'), done: t('완료', 'Done') }
export const PROJECT_STATES: ProjectState[] = ['active', 'paused', 'done']
/** 진행 상태의 색 점: 노트 상태와 같은 색(진행 파랑 · 멈춤 주황 · 완료 청록) */
export const PROJECT_STATE_DOT: Record<ProjectState, 'in-progress' | 'blocked' | 'solved'> = { active: 'in-progress', paused: 'blocked', done: 'solved' }

/** 홈 거르기: 보이는 유형 이름, 또는 전체 */
export const ALL_KINDS = 'all'
type Kinded = Pick<ResearchListItem, 'kind' | 'kindName'>
const inKind = (r: Kinded, kind: string) => kind === ALL_KINDS || kindName(r) === kind
/** 홈에서 고를 수 있는 유형: 처음 둘과, 프로젝트가 쓰는 유형 (kinds = 유형 목록, 읽기 전에는 처음 둘) */
export const kindFilters = (kinds: ProjectKindRow[] | undefined): string[] => [ALL_KINDS, ...(kinds ? kinds.filter((k) => builtInKind(k.id) || k.used > 0).map(kindRowName) : Object.values(PROJECT_KIND_LABEL))]
export const kindFilterLabel = (k: string) => (k === ALL_KINDS ? t('전체', 'All') : k)

/** 유형으로 거른 뒤 진행 상태마다 몇 개인지 (오른쪽 거르기의 수) */
export function stateCounts(list: Pick<ResearchListItem, 'kind' | 'kindName' | 'state'>[], kind: string): Record<ProjectState, number> {
  const out: Record<ProjectState, number> = { active: 0, paused: 0, done: 0 }
  for (const r of list) if (inKind(r, kind)) out[r.state]++
  return out
}

/** 홈에 보일 프로젝트: 유형과 진행 상태로 거른다. 순서는 목록(설정) 순서 그대로 */
export function filterProjects<T extends Pick<ResearchListItem, 'kind' | 'kindName' | 'state'>>(list: T[], kind: string, state: ProjectState): T[] {
  return list.filter((r) => inKind(r, kind) && r.state === state)
}

/**
 * 끌어 놓기: from을 to 자리로 옮긴 id 목록. 거른 화면에서 끌어도 보이지 않는 프로젝트의 자리는 그대로 둔다
 * (from을 빼고 to의 앞에 넣는다. to보다 뒤에서 앞으로 끌면 to 앞, 앞에서 뒤로 끌면 to 뒤).
 */
export function moveId(ids: string[], from: string, to: string): string[] {
  if (from === to) return ids
  const i = ids.indexOf(from)
  const j = ids.indexOf(to)
  if (i < 0 || j < 0) return ids
  const rest = ids.filter((x) => x !== from)
  const at = rest.indexOf(to) + (i < j ? 1 : 0)
  return [...rest.slice(0, at), from, ...rest.slice(at)]
}

/** 프로젝트의 최근 시각(ms): 일지 기록과 (받았으면) 노트를 고친 때 중 가장 늦은 것 */
export function lastWorkMs(entries: Pick<JournalEntry, 'date' | 'time'>[], noteTimes: number[] = []): number | undefined {
  const times = [
    ...noteTimes,
    ...entries.map((e) => new Date(`${e.date}T${/^\d{1,2}:\d{2}$/.test(e.time) ? e.time.padStart(5, '0') : '00:00'}:00`).getTime()),
  ].filter((t) => Number.isFinite(t) && t > 0)
  return times.length ? Math.max(...times) : undefined
}

/**
 * 홈의 「받지 못함」 (12/28 사용자 결정): 새 커밋을 앱이 저절로 받을 수 없는 까닭. 받을 수 있거나(다음 간격에 받는다) 받을 것이 없으면 null.
 * 기본 브랜치가 아닌 폴더는 새 커밋이 없어도 알린다 (저절로 받기 · 기록 올리기가 멈춤, 10/22)
 */
export function pullStuck(sync: Pick<RepoSync, 'branch' | 'defaultBranch' | 'ahead' | 'behind' | 'conflicts' | 'conflictCount' | 'canUpdate'> | null): string | null {
  if (!sync) return null
  if (sync.defaultBranch) return t(`이 폴더가 ${sync.defaultBranch} 브랜치가 아니라 ${sync.branch} 브랜치에 있어 자동으로 받기와 기록 올리기를 멈췄습니다 (터미널에서 git switch ${sync.defaultBranch})`, `This folder is on the ${sync.branch} branch, not ${sync.defaultBranch}, so automatic pulls and record pushes are paused (run git switch ${sync.defaultBranch} in a terminal)`)
  if (sync.behind <= 0 || sync.canUpdate) return null
  const news = t(`GitHub에 새 커밋 ${sync.behind}개`, `${plural(sync.behind, 'new commit')} on GitHub`)
  if (sync.ahead) return news + t(' · 이 컴퓨터에도 올리지 않은 커밋이 있어 터미널에서 git pull', ' · this computer also has commits that are not pushed, so run git pull in a terminal')
  if (sync.conflictCount) {
    const rest = sync.conflictCount - sync.conflicts.length
    const files = sync.conflicts.join(', ')
    return news + t(` · 이 컴퓨터의 변경과 겹치는 파일: ${files}${rest > 0 ? ` 외 ${rest}개` : ''} (터미널에서 합치기)`, ` · Files overlapping with changes on this computer: ${files}${rest > 0 ? ` and ${rest} more` : ''} (merge in a terminal)`)
  }
  return news
}
/** "확인 필요"의 내역 (왼쪽 띠와 홈의 수의 툴팁): 판단할 맡긴 일(결과 · 완료 조건 제안, 10/7) + 검토할 노트(에이전트의 고침 · 제안이 있는 것, 12/28) + 에이전트가 물은 기록 + 결정을 기다리는 흐름 + 검토할 문서(12/12) */
export function issueTip(tasks: number, edits = 0, records = 0, problems = 0, reviews = 0): string {
  const parts = [tasks > 0 && t(`판단할 작업 ${tasks}개`, `${plural(tasks, 'task')} to decide`), edits > 0 && t(`검토할 노트 ${edits}개`, `${plural(edits, 'note')} to review`), records > 0 && t(`에이전트가 물은 기록 ${records}개`, `${plural(records, 'agent question')} to answer`), problems > 0 && t(`결정할 흐름 ${problems}개`, `${plural(problems, 'flow')} to decide`), reviews > 0 && t(`검토할 문서 ${reviews}개`, `${plural(reviews, 'document')} to review`)].filter(Boolean)
  return parts.join(' · ') || t('확인할 것 없음', 'Nothing to review')
}

/**
 * 왼쪽 띠에 보일 프로젝트 (10/10 12:59): 진행 중인 것, 띠에 보이기를 켠 것, 지금 연 것. 순서는 홈과 같다.
 * 멈춤 · 완료는 홈 카드에서 연다.
 */
export function railProjects<T extends Pick<ResearchListItem, 'id' | 'state' | 'rail'>>(list: T[], open?: string | null): T[] {
  return list.filter((r) => r.state === 'active' || r.rail || r.id === open)
}

/**
 * 띠의 프로젝트를 화면 높이에 맞게 자른다 (11/20 피드백 "레일에 나타나는 프로젝트 수를 화면 크기에 따라 제한").
 * slots = 프로젝트 칸에 들어가는 버튼 수(＋ 등록 포함). 다 들어가면 그대로, 넘치면 「더 보기」 버튼 자리를 하나 남기고
 * 앞에서부터 보인다. 지금 연 프로젝트는 되도록 숨기지 않는다(마지막 자리에). 자리가 아주 좁으면 ＋ 등록도 「더 보기」 메뉴로 간다(add: false).
 */
export function railFit(ids: string[], slots: number, open?: string | null): { shown: string[]; hidden: string[]; add: boolean } {
  if (ids.length + 1 <= slots) return { shown: ids, hidden: [], add: true }
  const room = Math.max(0, slots - 1)
  const add = room >= 2
  const n = add ? room - 1 : room
  let shown = ids.slice(0, n)
  if (n > 0 && open && ids.includes(open) && !shown.includes(open)) shown = [...shown.slice(0, n - 1), open]
  return { shown, hidden: ids.filter((id) => !shown.includes(id)), add }
}

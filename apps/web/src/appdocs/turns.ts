import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { branchAsks, specAsks, TODO_FILE, toReview, type SpecDoc } from '@rw/core'
import { t } from '../i18n'
import { agentChatsApi, APP_RID, appDocsApi, type AppDocs, type AppDocWrite, type ChatRow } from '../api'
import { qk } from '../queries'
import type { Route } from '../router'
import { checkOn, lockedMerged } from './writes'
import { atTime } from './docTime'

/**
 * 앱 문서에서 내가 할 것 (명세 133 C7): 레일 · 왼쪽 목록 · 문서 홈 · 알림 종 · 폰의 「차례」가 모두 이 목록 하나를 센다.
 * 앱 고치기 대화가 남긴 물음도 「정할 것」의 맨 위에 온다(chat). 그 대화는 알림 종과 폰의 「차례」에 이미 대화로 있어, 거기서는 이 줄을 빼고 센다 (noticeCounts.ts).
 * report = 맡긴 명세의 읽지 않은 보고, merge = 맡긴 명세가 멈춰 기다리는 PR의 합치기, approve = 승인할 글(합치기 전 브리핑과 에이전트가 고친 글도), stuck = 막힌 PR과 실패한 완료의 확인, ask = 답하지 않은 「정할 것」(명세 · 목표 · 할 일), check = 사용자 확인이 남은 조건, revisit = 다시 볼 때가 된 명세, mine = 할 일 파일의 「내가 할 일」. 다른 계정의 PR은 세지 않는다.
 */
export interface DocTurn {
  kind: 'report' | 'merge' | 'approve' | 'stuck' | 'ask' | 'check' | 'revisit' | 'mine'
  /** 줄마다 다르다 (물음은 한 글에 여럿일 수 있다) */
  key: string
  path: string
  /** main에 아직 없는 초안이면 그 자리 */
  from?: string
  title: string
  doc: SpecDoc['kind'] | 'todo' | 'chat'
  /** 대화가 남긴 물음이면 그 대화: 누르면 그 대화가 열린다 */
  chat?: string
  /** 물음이 적힌 글의 이름 */
  of?: string
  /** 명세 · 목표의 상태가 아니라 고친 글 때문에 온 차례면 그 까닭 */
  why?: string
  /** 이 줄이 뜻하는 수: 확인은 그 항목의 수, 나머지는 하나 */
  n: number
  updated: string | null
  to: Route
}

/** 사용자의 답을 기다리는 물음을 남긴 앱 고치기 대화 (개발 현황의 「정할 것」과 같은 것, 서버 devStatus.ts statusChats) */
export const askingChats = (chats: readonly ChatRow[] | undefined): ChatRow[] => (chats ?? []).filter((c) => c.rid === APP_RID && !c.archived && c.waiting?.kind === 'question')

export function docTurns(list: AppDocs | undefined, chats?: readonly ChatRow[]): DocTurn[] {
  if (!list?.admin) return []
  const docs = [
    ...list.docs.map((d) => ({ path: d.path, title: d.title.ko, spec: d.spec, branches: d.course?.branches ?? [], from: undefined, updated: d.updated })),
    ...list.drafts.filter((d) => d.trusted).map((d) => ({ path: d.path, title: d.title, spec: d.spec, branches: [], from: d.sources[0]?.id, updated: d.updated })),
  ].sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? '') || a.path.localeCompare(b.path))
  // 확인할 것의 줄은 남은 첫 조건으로 간다: 그 글에서 그 줄이 펴져 보인다
  const of = (kind: 'approve' | 'check', count: (s: SpecDoc) => number): DocTurn[] => docs.flatMap(({ path, title, spec, from, updated }) => {
    const n = spec && !spec.archived && !spec.design && spec.state !== '완료' ? count(spec) : 0, at = kind === 'check' ? spec?.checks[0]?.id : undefined
    return spec && n > 0 ? [{ kind, key: `${kind}:${from ?? ''}:${path}`, path, title, doc: spec.kind, n, updated, to: { page: 'docs', view: 'doc', id: path, ...(from && { from }), ...(at && { at }) }, ...(from && { from }) }] : []
  })
  const ask = (id: string, title: string, o: Pick<DocTurn, 'path' | 'doc' | 'of' | 'from' | 'updated'>): DocTurn => ({ kind: 'ask', key: `ask:${id}`, title, n: 1, to: askRoute(id), ...o })
  // 일이 멈춘 물음(진행 중인 명세의 것)이 먼저다
  const asked = docs.flatMap((d) => (d.spec ? [{ ...d, spec: d.spec }] : [])).sort((a, b) => Number(b.spec.state === '진행 중') - Number(a.spec.state === '진행 중'))
  // 앱이 연 PR 가운데 사용자가 정할 것. 맡긴 대화가 있으면 그 대화가 묻는다
  const name = (path: string) => list.docs.find((d) => d.path === path)?.title.ko ?? path
  const pr = (kind: 'approve' | 'stuck', id: string, path: string, why: string, updated: string): DocTurn => ({ kind, key: `${kind}:write:${id}`, path, title: name(path), doc: path === TODO_FILE ? 'todo' : 'spec', why, n: 1, updated, to: { page: 'docs', view: 'doc', id: path } })
  const writes = (state: string[], kind: 'approve' | 'stuck', why: (w: AppDocWrite) => string) => list.writes.filter((w) => state.includes(w.state) && !(w.state === 'blocked' && w.chat)).map((w) => pr(kind, w.id, w.lock?.paths[0] ?? w.path, why(w), w.at))
  return [
    ...(list.report ? [{ kind: 'report' as const, key: `report:${list.report}`, path: '', title: t(`${atTime(list.report)} 보고`, `Report of ${atTime(list.report)}`), doc: 'spec' as const, n: 1, updated: list.report, to: { page: 'docs' as const, view: 'status' } }] : []),
    ...(list.wait ? [{ kind: 'merge' as const, key: `merge:${list.wait.at}`, path: '', title: list.wait.why, doc: 'spec' as const, n: 1, updated: list.wait.at, to: { page: 'docs' as const, view: 'status' } }] : []),
    ...of('approve', (s) => (s.state === '승인 기다림' ? 1 : 0)),
    ...writes(['briefing'], 'approve', (w) => (w.lock ? t('GitHub에서 합칠 잠금 PR', 'Lock change to merge on GitHub') : t('합치기 전 브리핑', 'Briefing before merging'))),
    ...list.checks.filter((c) => c.kind === 'words' && c.state === 'done').map((c) => pr('approve', c.id, c.path, t('에이전트가 고친 글', 'Drafted by an agent'), c.at)),
    ...writes(['blocked', 'changed'], 'stuck', (w) => (w.lock ? t('잠금을 바꾸지 못함', 'Lock not changed') : w.state === 'changed' ? t('그새 글이 바뀜', 'The doc changed meanwhile') : t('합치지 못함', 'Not merged'))),
    // 완료의 확인이 실패하면 다시 열지 않고 한 번 알린다. 이제 확인할 것이 없는 명세면 지난 일이다
    ...list.checks.filter((c) => c.state === 'failed' && checkOn(list.checks, c.path, 'done') === c && toReview(list.docs.find((d) => d.path === c.path)?.spec).length > 0).map((c) => pr('stuck', c.id, c.path, t('완료 조건을 확인하지 못함', 'The conditions were not checked'), c.at)),
    // 일이 멈춘 물음이 먼저다: 대화가 남긴 것
    ...askingChats(chats).map((c): DocTurn => ({ kind: 'ask', key: `ask:chat:${c.id}`, path: '', title: c.waiting!.text, doc: 'chat', of: c.title, n: 1, updated: c.updated, chat: c.id, to: { page: 'agent', id: c.id } })),
    // 맡은 대화가 물었지만 아직 합치지 않은 물음도 한 번 센다 (같은 물음이 main이나 다른 브랜치에 있으면 빼고)
    ...asked.flatMap(({ spec, path, title, branches, updated }) => branchAsks(spec, branches).map(({ id, q }) => ask(id, q.text, { path, doc: spec.kind, of: spec.short ?? title, updated }))),
    ...asked.flatMap(({ spec, path, title, from, updated }) => specAsks(spec).map(({ id, q }) => ask(id, q.text, { path, doc: spec.kind, of: spec.short ?? title, updated, ...(from && { from }) }))),
    ...list.todo.asks.map((x) => ask(x.id, x.title, { path: TODO_FILE, doc: 'todo', of: x.todo, updated: null })),
    ...of('check', (s) => s.checks.length),
    ...list.docs.flatMap((d): DocTurn[] => (d.revisit?.due ? [{ kind: 'revisit', key: `revisit:${d.path}`, path: d.path, title: d.title.ko, doc: 'spec', why: d.revisit.when, n: 1, updated: d.updated, to: { page: 'docs', view: 'doc', id: d.path } }] : [])),
    ...list.todo.mine.map((x): DocTurn => ({ kind: 'mine', key: `mine:${x.id}`, path: TODO_FILE, title: x.title, doc: 'todo', n: 1, updated: null, to: todoRoute(x.id) })),
  ]
}
/** 물음 한 장과 할 일 하나의 주소 */
export const askRoute = (id: string): Route => ({ page: 'docs', view: 'ask', id })
export const todoRoute = (id?: string): Route => ({ page: 'docs', view: 'todo', ...(id && { id }) })
/** 갈래의 이름과 뜻 한 줄 (문서 홈 · 알림) */
export const TURN: { kind: DocTurn['kind']; ui: string; name: string; note?: string }[] = [
  { kind: 'report', ui: '맡긴 명세의 보고', name: t('맡긴 명세의 보고', 'Report on entrusted specs'), note: t('개발 현황에서 읽습니다', 'Read it in the development status') },
  { kind: 'merge', ui: '기다리는 PR', name: t('기다리는 PR', 'Pull requests waited for'), note: t('합치면 맡긴 명세가 이어집니다', 'Entrusted specs go on after the merge') },
  { kind: 'approve', ui: '승인할 글', name: t('승인할 글', 'To approve') },
  { kind: 'stuck', ui: '막힌 PR', name: t('막힌 PR', 'Blocked pull requests'), note: t('저장한 글이 합쳐지지 않았습니다', 'Saved text that was not merged') },
  { kind: 'ask', ui: '정할 것', name: t('정할 것', 'To decide'), note: t('답해야 일이 이어집니다', 'Work waits for your answer') },
  { kind: 'check', ui: '확인 항목', name: t('확인할 것', 'To check'), note: t('다 만든 것을 써 봅니다', 'Try what has been built') },
  { kind: 'revisit', ui: '다시 볼 명세', name: t('다시 볼 명세', 'Specs to look at again'), note: t('지금 할지 정합니다', 'Decide whether to do them now') },
  { kind: 'mine', ui: '내가 할 일', name: t('내가 할 일', 'My to-dos'), note: t('에이전트가 대신할 수 없습니다', 'Agents cannot do these for you') },
]
export const turnCount = (turns: readonly DocTurn[]) => turns.reduce((sum, x) => sum + x.n, 0)

/** 어느 화면에서나 (레일 · 알림 종 · 폰). 앱 문서 화면과 같은 요청이라 수가 갈리지 않는다 */
const useListQuery = () => useQuery({ queryKey: qk.appDocs, queryFn: appDocsApi.list, staleTime: 60_000, refetchInterval: 5 * 60_000, retry: false })
const useList = () => useListQuery().data
/** 앱 문서의 목록을 받지 못했다: 승인할 글 · 정할 것이 알림과 「내 차례」에서 빠져 있다 (받아 둔 것이 있으면 그것이 보이므로 아니다) */
export const useDocTurnsFailed = (): boolean => { const q = useListQuery(); return q.isError && !q.data }
/** 대화 목록 (에이전트 화면과 같은 요청, AgentChatParts.tsx useChatList). 관리자 앱이 아니면 묻지 않는다 */
export const useTurnChats = (on: boolean) => useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list(), enabled: on }).data?.chats
export function useDocTurns(): DocTurn[] {
  const data = useList(), chats = useTurnChats(!!data?.admin)
  return useMemo(() => docTurns(data, chats), [data, chats])
}
/** 이레 안에 합친 잠긴 글 (알림 종의 소식) */
export function useLockedMerged(): { id: string; path: string; title: string; at: string }[] {
  const data = useList()
  return useMemo(() => lockedMerged(data?.writes ?? []).map((w) => ({ id: w.id, path: w.path, at: w.at, title: data?.docs.find((d) => d.path === w.path)?.title.ko ?? w.path })), [data])
}

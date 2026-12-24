import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { SpecDoc } from '@rw/core'
import { appDocsApi, type AppDocs } from '../api'
import { qk } from '../queries'
import type { Route } from '../router'

/**
 * 앱 문서에서 내가 할 것 (명세 133 C7): 레일 · 왼쪽 목록 · 문서 홈 · 알림 종 · 폰의 「차례」가 모두 이 목록 하나를 센다.
 * approve = 승인할 글, check = 사용자 확인만 남은 조건, ask = 답하지 않은 「정할 것」. 다른 계정의 PR은 세지 않는다.
 */
export interface DocTurn {
  kind: 'approve' | 'check' | 'ask'
  path: string
  /** main에 아직 없는 초안이면 그 자리 */
  from?: string
  title: string
  doc: SpecDoc['kind']
  /** 이 줄이 뜻하는 수: 승인은 글 하나, 확인과 정할 것은 그 개수 */
  n: number
  updated: string | null
  to: Route
}

export function docTurns(list: AppDocs | undefined): DocTurn[] {
  if (!list?.admin) return []
  const docs = [
    ...list.docs.map((d) => ({ path: d.path, title: d.title.ko, spec: d.spec, from: undefined, updated: d.updated })),
    ...list.drafts.filter((d) => d.trusted).map((d) => ({ path: d.path, title: d.title, spec: d.spec, from: d.sources[0]?.id, updated: d.updated })),
  ].sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? '') || a.path.localeCompare(b.path))
  const of = (kind: DocTurn['kind'], count: (s: SpecDoc) => number): DocTurn[] => docs.flatMap(({ path, title, spec, from, updated }) => {
    const n = spec && !spec.archived && !spec.design && spec.state !== '완료' ? count(spec) : 0
    return spec && n > 0 ? [{ kind, path, title, doc: spec.kind, n, updated, to: { page: 'docs', view: 'doc', id: path, ...(from && { from }) }, ...(from && { from }) }] : []
  })
  return [
    ...of('approve', (s) => (s.state === '승인 기다림' ? 1 : 0)),
    ...of('check', (s) => (s.state === '확인 기다림' ? s.checks.length : 0)),
    // 번호 없는 「정할 것」은 글 한 덩어리라 답했는지 모른다: 승인하면 정한 것으로 본다
    ...of('ask', (s) => s.questions.filter((q) => !q.answer && (q.id !== null || !s.approved)).length),
  ]
}
export const turnCount = (turns: readonly DocTurn[]) => turns.reduce((sum, x) => sum + x.n, 0)

/** 어느 화면에서나 (레일 · 알림 종 · 폰). 앱 문서 화면과 같은 요청이라 수가 갈리지 않는다 */
export function useDocTurns(): DocTurn[] {
  const { data } = useQuery({ queryKey: qk.appDocs, queryFn: appDocsApi.list, staleTime: 60_000, refetchInterval: 5 * 60_000, retry: false })
  return useMemo(() => docTurns(data), [data])
}

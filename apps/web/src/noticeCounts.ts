// 알림 종에 넣는, 수로만 아는 알림 (11/23 "그림 라이브러리랑 네트워크는?"): 화면마다 이미 세는 수를 그대로 가져온다.
// 답할 것: 지식 · 그림 라이브러리의 점검, GitHub와 다른 저장소, 결정을 기다리는 규칙 · 실험. 소식: 새로 추천된 사람, 답이 온 논문 질문, 다른 컴퓨터에 새로 생긴 프로젝트(elsewhereNews.ts).
// 소개의 확인 전인 절은 연구의 차례가 아니라 여기서 세지 않는다 (12/22): 소개 버튼의 옅은 수(AboutPage.tsx AboutRailCount)에만 있다
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { APP_RID, conceptsApi, figuresApi, papersApi } from './api'
import { TURN, useDocTurns, useLockedMerged, type DocTurn } from './appdocs/turns'
import { askPart, ruleShown, useRuleAsks } from './ResearchTables'
import { useElsewhereNews } from './elsewhereNews'
import { plural, t } from './i18n'
import type { Notice } from './NoticeBell'
import { markSuggestionsSeen, useNewSuggestions } from './network/Suggestions'
import { useAgentEdits } from './projectQueries'
import { LIBRARY_REPO_KEY } from './librarySync'
import { useReposDiffCount } from './ReposPage'
import { go } from './router'
import { editReviewCount } from './turnCounts'

/** 프로젝트가 아닌 곳의 이름표 (프로젝트 id와 겹치지 않는다) */
export const PAPERS = '_papers'
export const FIGURES = '_figures'
export const NETWORK = '_network'
/** 이 앱 자체 (반영을 기다리는 새 버전, 11/30): 앱 개발(피드백 · 앱 고치기 대화)과 다른 곳 */
export const APP_SELF = '_app-self'

/** 첫 화면의 숫자와 같은 요청. 라이브러리 폴더가 없으면 실패하고 그 줄은 없다 */
const SLOW = { staleTime: 60_000, refetchInterval: 5 * 60_000, retry: false } as const

/** 지식 라이브러리의 점검: 점검 전 · 점검 뒤 바뀜 · 검토할 초안 개념노트와 에이전트의 고침 · 내 문단에 대한 제안 (레일 수와 종이 같은 값을 쓴다) */
export function useKnowledgeCheckCount() {
  const concepts = useQuery({ queryKey: ['notice-counts', 'concepts'], queryFn: () => conceptsApi.brief(1), ...SLOW }).data
  const edits = useAgentEdits('library').data
  return (concepts ? concepts.check.unchecked.count + concepts.check.changedAfterCheck.count + concepts.check.draftsToReview.count : 0) + editReviewCount(edits)
}

/** 그림으로 못 바꾼 tikz 수 */
export function useBrokenFigureCount() {
  return useQuery({ queryKey: ['notice-counts', 'figures'], queryFn: () => figuresApi.brief(1), ...SLOW }).data?.check.broken ?? 0
}

/** 앱 문서의 내 차례 한 줄 (명세 133 C7): 무엇을 할지 먼저, 그 뒤에 글의 이름 */
const docText = (x: DocTurn) => `${TURN.find((k) => k.kind === x.kind)!.name}${x.n > 1 ? ` ${x.n}` : ''}: ${x.title}`

export function useNoticeCounts(): Omit<Notice, 'key'>[] {
  const papers = useQuery({ queryKey: ['notice-counts', 'papers'], queryFn: () => papersApi.brief(1), ...SLOW }).data
  const suggestedNames = useNewSuggestions()
  const suggested = suggestedNames.length
  const repos = useReposDiffCount()
  const asks = useRuleAsks()
  const docs = useDocTurns(), merged = useLockedMerged()
  const knowledge = useKnowledgeCheckCount()
  const broken = useBrokenFigureCount()
  const libraryRepo = useQuery({ queryKey: LIBRARY_REPO_KEY, queryFn: () => conceptsApi.libraryRepoState(), ...SLOW }).data
  const libraryDiverged = libraryRepo?.diverged ? 1 : 0, libraryNotPushed = libraryRepo?.notPushed ? 1 : 0, libraryUnpushed = libraryRepo?.unpushed ? 1 : 0
  const answered = papers?.check.answered ?? 0
  const elsewhere = useElsewhereNews()
  return useMemo(() => [
    { kind: 'check', need: true, place: LIBRARY_RID, n: knowledge, text: t(`점검할 개념노트 ${knowledge}개`, `${plural(knowledge, 'concept note')} to check`), open: () => go({ page: 'library' }) },
    { kind: 'check', need: true, place: FIGURES, n: broken, text: t(`그림으로 못 바꾼 tikz ${broken}개`, `${plural(broken, 'tikz source')} failed to render`), open: () => go({ page: 'figures' }) },
    { kind: 'repo', need: true, n: repos, text: t(`GitHub와 다른 프로젝트 ${repos}개`, `${plural(repos, 'project')} out of sync with GitHub`), open: () => go({ page: 'settings', part: 'repos' }) },
    // 라이브러리가 GitHub와 갈라져 저절로 받기가 멈춤 (12/26): 「합치기」는 설정 › 라이브러리 관리의 Git 줄에 있다.
    // 시각이 없어 답할 것이 많으면 「n개 더 보기」 뒤로 숨으므로, 막힌 자동 업데이트처럼 맨 위에 고정한다
    { kind: 'repo', need: true, pin: true, place: LIBRARY_RID, n: libraryDiverged, text: t('라이브러리가 GitHub와 갈라져 자동 받기가 멈춤', 'The library and GitHub have diverged, so automatic pulls stopped'), open: () => go({ page: 'settings', part: 'library' }) },
    // 합쳤지만 올리지 못했을 때 (갈라짐과 함께 오지 않는다)
    { kind: 'repo', need: true, pin: true, place: LIBRARY_RID, n: libraryNotPushed, text: t('라이브러리의 합친 커밋을 GitHub에 올리지 못해 자동 받기가 멈춤', 'The merged library commits could not be pushed to GitHub, so automatic pulls stopped'), open: () => go({ page: 'settings', part: 'library' }) },
    // 올리지 않은 커밋만 있을 때 (12/28 사용자 결정): 셸로 만든 커밋은 앱이 올리지 않는다. 「올리기」는 그 Git 줄에 있다
    { kind: 'repo', need: true, pin: true, place: LIBRARY_RID, n: libraryUnpushed, text: t('라이브러리에 GitHub에 올리지 않은 커밋이 있음', 'The library has commits not pushed to GitHub'), open: () => go({ page: 'settings', part: 'library' }) },
    // 결정을 기다리는 규칙 · 실험 (소개 › 실험, 11/27): 답은 그 표에서 한다
    ...asks.map((r) => ({ kind: 'about' as const, need: true, place: APP_RID, text: t(`결정할 ${r.entry.kind === 'experiment' ? '실험' : '규칙'}: ${r.entry.rule}`, `${r.entry.kind === 'experiment' ? 'Experiment' : 'Rule'} to decide: ${ruleShown(r.entry).rule}`), open: () => go({ page: 'about', part: askPart(r) }) })),
    // 대화가 남긴 물음은 그 대화의 알림(NoticeBell.tsx의 chat)으로 이미 있다: 두 번 세지 않는다
    ...docs.filter((x) => !x.chat).map((x) => ({ kind: 'doc' as const, need: true, place: APP_RID, id: x.key, n: x.n, text: docText(x), part: { id: x.kind, name: TURN.find((k) => k.kind === x.kind)!.name, title: x.title }, open: () => go(x.to) })),
    // 합친 잠긴 글은 하나에 소식 하나다 (명세 133 C8). 되돌리기는 그 글 위에 있다
    ...merged.map((x) => ({ kind: 'doc' as const, need: false, place: APP_RID, id: `merged:${x.id}`, n: 1, at: x.at, text: t(`잠긴 글을 합쳤습니다: ${x.title}`, `Locked doc merged: ${x.title}`), open: () => go({ page: 'docs', view: 'doc', id: x.path }) })),
    { kind: 'person', need: false, place: NETWORK, n: suggested, text: t(`새로 추천된 사람 ${suggested}명`, `${suggested} newly suggested people`), open: () => go({ page: 'network' }), read: () => markSuggestionsSeen(suggestedNames) },
    { kind: 'answer', need: false, place: PAPERS, n: answered, text: t(`답이 온 논문 질문 ${answered}개`, `${plural(answered, 'paper question')} answered`), open: () => go({ page: 'shelf' }) },
    ...(elsewhere ? [elsewhere] : []),
  ], [knowledge, broken, repos, libraryDiverged, libraryNotPushed, libraryUnpushed, asks, docs, merged, suggested, suggestedNames, answered, elsewhere])
}

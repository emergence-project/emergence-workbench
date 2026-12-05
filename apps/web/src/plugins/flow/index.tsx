/**
 * 흐름(질문 › 주장 › 시도) 플러그인의 화면 쪽 (2026-11-27 사용자 결정 "실험 기능을 플러그인으로 설치 · 제거").
 * 본체의 꽂는 자리(plugins/index.tsx)에 흐름 페이지 · 사이드바 흐름 줄 · 내 차례(결정을 기다리는 흐름)를 낸다.
 * 흐름 화면 파일(Problem*.tsx 등)은 아직 제자리에 있고, 본체 가운데 이 파일만 그것들을 부른다.
 */
import { FLOW_MANIFEST } from '@rw/core/plugins/flow'
import type { WebPlugin } from '..'
import { ProblemsPage, problemTurns, useProblems } from '../../Problems'
import { flowName } from '../../projectProfile'
import { Icon } from '../../icons'
import { plural, t } from '../../i18n'
import { go } from '../../router'
import { NowPanel, NowRow, type NowGroupSpec } from '../../OverviewWidgets'

/** 프로젝트 첫 화면의 흐름 위젯 (1 × 2, 12/5 격자 위젯): 열린 물음, 결정을 기다리는 것부터 */
function FlowsWidget({ rid }: { rid: string }) {
  const rows = useProblems(rid).data?.problems
  const open = (id?: string) => go({ page: 'problems', rid, ...(id && { id }) })
  const live = (rows ?? []).filter((p) => p.state !== 'closed').sort((a, b) => Number(b.waiting) - Number(a.waiting))
  const group: NowGroupSpec = {
    key: 'flows', title: t('흐름', 'Flows'), count: live.length, ui: '열린 흐름', onMore: () => open(),
    empty: rows ? t('열린 흐름이 없습니다.', 'No open flows.') : t('읽는 중…', 'Loading…'),
    rows: live.map((p) => () => (
      <NowRow key={p.id} ui="흐름 줄" item={p.question} title={p.question} full={p.question} onOpen={() => open(p.id)}
        sub={p.waiting ? t('결정 기다림', 'Waiting for your decision') : p.next ? t(`다음: ${p.next.label}`, `Next: ${p.next.label}`) : undefined} />
    )),
  }
  return <NowPanel title={t('흐름', 'Flows')} ui="흐름 패널" allUi="흐름 모두 보기" groups={[group]} fitKey={`flows${live.length}`} onAll={() => open()} filters={false} count={live.length} />
}

export const flowWeb: WebPlugin = {
  manifest: FLOW_MANIFEST,
  projectQuery: 'problems', // qk.problems · qk.problem · qk.problemExceptions
  page: {
    name: 'problems',
    render: ({ rid, route, kind, onSaved }) => {
      const r = route.page === 'problems' ? route : undefined
      return <ProblemsPage key={rid} rid={rid} id={r?.id} view={r?.view} at={r?.at} attempt={r?.attempt} kind={kind} onSaved={onSaved} />
    },
  },
  // 결정할 흐름 (11/11): 방향 보고가 결정을 기다리는 흐름. 사이드바 수는 확인할 지난 일도 센다(problemTurns)
  useTurns: (rid, enabled) => {
    const rows = useProblems(rid, enabled).data?.problems
    return enabled ? { count: problemTurns(rows), waiting: (rows ?? []).filter((p) => p.waiting).map((p) => ({ id: p.id, title: p.question })) } : { count: 0, waiting: [] }
  },
  homeWidget: { id: 'flows', title: () => t('흐름', 'Flows'), desc: () => t('열린 물음과 주장', 'Open questions and claims'), size: { w: 1, h: 2 }, min: { w: 1, h: 2 }, render: (rid) => <FlowsWidget rid={rid} /> },
  SidebarRow: ({ rid, route, kind, count }) => (
    <button className={`nav side-row${route.page === 'problems' ? ' on' : ''}`} aria-current={route.page === 'problems' ? 'page' : undefined} data-ui="흐름 블록" title={`${flowName(kind)}: ${t('메시지를 쓰고 시작한 질문과 그 아래에서 해 본 방법들', 'questions you started with a message, and the methods tried under them')}`} onClick={() => go({ page: 'problems', rid })}>
      <span className="q-ico" aria-hidden>{Icon.branch}</span><span className="label">{t('흐름', 'Flow')}</span>{count ? <span className="rail-count" title={t(`결정을 기다리는 방향 보고 ${count}개`, `${plural(count, 'direction report')} waiting for your decision`)}>{count}</span> : null}</button>
  ),
}

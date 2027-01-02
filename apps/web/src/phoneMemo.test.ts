import { describe, expect, it } from 'vitest'
import type { ChatRow } from './api'
import { APP_RID, CENTRAL_RID } from './api'
import type { Notice } from './NoticeBell'
import { APP_SELF } from './noticeCounts'
import { memoProject, memoProjects } from './phone/MakeSheet'
import { chatGroups } from './phone/PhoneChats'
import { isRoot, routeProject, tabOf, TAB_ROOT, upOf, type TabKey } from './phone/screen'
import { emptyTurns, failedIn, feedbackTurns, isAppNotice, noticeTurns, researchTurns, turnSum, type TurnItem } from './phone/turns'
import { href, parseRoute } from './router'

const p = (id: string, state = 'active', available = true) => ({ id, state, available })

describe('폰 ＋로 남기는 기록의 프로젝트 (10/31 폰 시안 ①)', () => {
  const list = [p('a'), p('b', 'done'), p('c', 'active', false)]
  it('끝난 프로젝트와 없는 폴더는 고르는 목록에서 뺀다', () => {
    expect(memoProjects(list).map((r) => r.id)).toEqual(['a'])
  })
  it('끝난 프로젝트를 보다가 열면 그 프로젝트가 골라져 있다 (전에는 칸이 비고 저장이 꺼짐)', () => {
    const projects = memoProjects(list, 'b')
    expect(projects.map((r) => r.id)).toEqual(['a', 'b'])
    expect(memoProject(projects, 'b')).toBe('b')
  })
  it('고른 프로젝트가 목록에 없으면 첫 프로젝트', () => {
    expect(memoProject(memoProjects(list, 'c'), 'c')).toBe('a')
    expect(memoProject(memoProjects(list), undefined)).toBe('a')
    expect(memoProject([], 'a')).toBeUndefined()
  })
})

describe('폰의 화면 규칙 (12/26 승인: 머리줄 둘, 2027-01-02 승인: 탭 다섯)', () => {
  it('탭의 첫 화면은 제 탭을 켜고 큰 이름의 머리줄을 쓴다', () => {
    expect(Object.keys(TAB_ROOT)).toEqual(['home', 'agent', 'central', 'browse', 'manage'])
    for (const k of Object.keys(TAB_ROOT) as TabKey[]) { expect(tabOf(TAB_ROOT[k]), k).toBe(k); expect(isRoot(TAB_ROOT[k]), k).toBe(true) }
  })
  it('프로젝트 · 라이브러리 · 공부는 둘러보기 안이고, 그 첫 화면에서 뒤로는 둘러보기로 간다', () => {
    for (const r of [{ page: 'projects' }, { page: 'projects', project: 'a' }, { page: 'library' }, { page: 'shelf' }, { page: 'figures' }, { page: 'network' }, { page: 'study' }] as const) {
      expect(tabOf(r), r.page).toBe('browse'); expect(isRoot(r), r.page).toBe(false); expect(upOf(r), r.page).toEqual({ page: 'shelves' })
    }
    expect(tabOf({ page: 'records', rid: 'a' })).toBe('browse')
  })
  it('앱의 일은 모두 관리 탭 안이고, 답할 것과 메모는 홈 안이다', () => {
    for (const page of ['settings', 'docs', 'feedback', 'account'] as const) { expect(tabOf({ page }), page).toBe('manage'); expect(isRoot({ page }), page).toBe(false) }
    for (const page of ['turns', 'memos'] as const) { expect(tabOf({ page }), page).toBe('home'); expect(isRoot({ page }), page).toBe(false) }
  })
  it('링크로 바로 연 화면의 「뒤로」는 한 단계 위로 간다', () => {
    expect(upOf({ page: 'projects', project: 'a', tid: 'x' })).toEqual({ page: 'projects', project: 'a' })
    expect(upOf({ page: 'overview', rid: 'a' })).toEqual({ page: 'projects', project: 'a' })
    expect(upOf({ page: 'agent', id: 'c' })).toEqual({ page: 'agent' })
    expect(upOf({ page: 'study', book: 'b', chapter: 2 })).toEqual({ page: 'study', book: 'b' })
    expect(upOf({ page: 'study', book: 'b' })).toEqual({ page: 'study', list: true })
    expect(upOf({ page: 'study', list: true })).toEqual({ page: 'study' })
    expect(isRoot({ page: 'study', list: true })).toBe(false)
    expect(upOf({ page: 'shelf', open: 'k' })).toEqual({ page: 'shelves' })
    expect(upOf({ page: 'settings', part: 'screen' })).toEqual({ page: 'settings' })
    expect(upOf({ page: 'feedback' })).toEqual({ page: 'manage' })
    expect(upOf({ page: 'turns' })).toEqual({ page: 'home' })
  })
  it('새 주소는 그대로 읽힌다', () => {
    for (const page of ['manage', 'shelves'] as const) expect(parseRoute(href({ page }))).toEqual({ page })
  })
  it('＋로 만드는 것은 지금 보는 프로젝트에 붙는다', () => {
    expect(routeProject({ page: 'projects', project: 'a' })).toBe('a')
    expect(routeProject({ page: 'overview', rid: 'b' })).toBe('b')
    expect(routeProject({ page: 'home' })).toBeUndefined()
  })
})

describe('앱의 일은 폰의 앞자리에 오지 않는다 (12/26 「앱을 위한 앱이 되면 안 됨」)', () => {
  const n = (key: string, kind: Notice['kind'], place?: string, count?: number): Notice => ({ key, kind, need: true, text: key, ...(place && { place }), ...(count && { n: count }) })
  const list = [n('chat:1', 'chat', 'p1'), n('check:1', 'check', undefined, 3), n('chat:2', 'chat', APP_RID), n('doc:1', 'doc', APP_RID, 2), n('update:1', 'update', APP_SELF), n('feedback:1', 'feedback', APP_RID)]
  it('피드백 · 앱 문서 · 앱 고치기 대화 · 새 버전을 앱의 일로 가른다', () => {
    expect(list.filter(isAppNotice).map((x) => x.key)).toEqual(['chat:2', 'doc:1', 'update:1', 'feedback:1'])
  })
  it('홈의 수는 연구의 것만, 관리의 피드백은 앱 문서를 뺀 앱의 일만 센다', () => {
    const items: TurnItem[] = [...noticeTurns(list), { kind: 'feedback', key: 'f', at: '', item: {} as never, turn: 'answer' }]
    expect(turnSum(researchTurns(items))).toBe(4)
    expect(feedbackTurns(items).map((x) => x.key)).toEqual(['chat:2', 'update:1', 'f'])
  })
  it('빈 목록의 글과 읽지 못함 알림은 그 범위에 오는 것만 말한다 (12/28)', () => {
    expect(emptyTurns('research')).toContain('피드백의 답은 관리 › 피드백에 있습니다')
    expect(emptyTurns('research')).not.toMatch(/피드백의 답,/)
    expect(emptyTurns('feedback')).toContain('피드백의 답, 에이전트 제안')
    expect(emptyTurns('feedback')).not.toMatch(/작업의 결과|수정 검토/)
    expect(emptyTurns(undefined)).toMatch(/피드백의 답.*작업의 결과/)
    const failed = { research: ['기록'], feedback: ['피드백'], docs: [] }
    expect(failedIn(failed, 'research')).toEqual(['기록'])
    expect(failedIn(failed, 'feedback')).toEqual(['피드백'])
    expect(failedIn(failed, undefined)).toEqual(['피드백', '기록'])
    // 알림 종에서 오는 줄의 출처 (2027-01-02): 대화는 두 범위에 다 오므로 모두 모은 목록에서는 한 번만, 앱 문서는 모두 모은 목록에만
    const lost = { research: ['기록', '대화'], feedback: ['대화'], docs: ['앱 문서'] }
    expect(failedIn(lost, 'research')).toEqual(['기록', '대화'])
    expect(failedIn(lost, 'feedback')).toEqual(['대화'])
    expect(failedIn(lost, undefined)).toEqual(['대화', '기록', '앱 문서'])
  })
  it('에이전트 탭은 답을 기다림 · 일하는 중 · 최근으로 묶고 앱 고치기 · 중앙 · 보관한 대화를 뺀다', () => {
    const c = (id: string, state: string, more: object = {}) => ({ id, title: id, rid: 'p1', state, archived: false, updated: `2026-12-26T0${id.length}:00:00Z`, ...more }) as ChatRow
    const g = chatGroups([c('a', 'waiting'), c('bb', 'running'), c('ccc', 'done', { seen: true }), c('x', 'waiting', { rid: APP_RID }), c('y', 'done', { rid: CENTRAL_RID }), c('z', 'done', { archived: true })])
    expect(g.ask.map((x) => x.id)).toEqual(['a'])
    expect(g.live.map((x) => x.id)).toEqual(['bb'])
    expect(g.recent.map((x) => x.id)).toEqual(['ccc'])
  })
})

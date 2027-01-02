// 작업 문서 화면 (명세 107): 상태마다 무엇이 보이고 무엇이 없는지. 누르는 차례는 scripts/shots/task-doc-check.mjs가 진짜 서버에 대고 본다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { sourceRecordText } from '@rw/core'
import type { ChatRow } from '@rw/core/contract/agentChats'
import type { Claim, TaskMarks, TaskRuns, TaskV2 } from '@rw/core/contract/tasks'
import type { Task } from './api'
import { setRightMode } from './noteScreen'
import { qk } from './queries'
import { TaskDoc } from './TaskDoc'
import { TaskDocInfo } from './TaskDocInfo'
import { approvedNotice } from './TaskHead'
import { taskRefs } from './TaskLinks'
import { markPlanSeen, planMark } from './taskPlanSeen'
import { ConvertBanner } from './TaskConvert'
import { HandedCard } from './TaskHandOver'
import { holderGone, taskMain } from './taskHolder'
import { TaskOldDoc } from './TaskOldDoc'
import { TaskReport } from './TaskReport'
import { TaskAgentPanel } from './taskSide'

// 에이전트 칸의 목록과 입력란은 서버 그리기 값이 없는 구독을 쓴다: 지금 값을 그대로 준다
vi.mock('react', async (load) => ({ ...await load<typeof import('react')>(), useSyncExternalStore: (_: unknown, now: () => unknown) => now() }))
// 본 기록(localStorage 구독)은 서버 그리기를 받지 않는다: 대화 목록만 빈 것으로 둔다
vi.mock('./agentSeen', async (orig) => ({ ...(await orig<typeof import('./agentSeen')>()), useSeen: () => ({ since: '', ids: {} }) }))
vi.mock('./Comments', async (orig) => ({ ...(await orig<typeof import('./Comments')>()), NoteAsk: ({ children }: { children: ReactNode }) => children }))

const claim = (x: Partial<Claim> = {}): Claim => ({ id: 'C-01', statement: '지수는 0.23이다', question: '쓸 수 있는가', evidence: [{ kind: 'run', ref: 'R1' }], history: [], ...x })
const v2 = (x: Partial<TaskV2> = {}): TaskV2 => ({ planBy: 'user', planConfirmedAt: '2026-12-20 10:00', sections: { plan: '### 목표\n\n목표 글', summary: '결론 글', process: '과정 글', issues: '', opinion: '' }, claims: [claim()], status: { top: 'judge', reasons: [{ kind: 'judge', count: 1 }] }, reportHash: 'a.b.c.d', chat: 'c-1', ...x }) as TaskV2
const task = (x: Partial<TaskV2> = {}, more: Partial<Task> = {}) => { const v = v2(x); return { id: 't', file: 'workbench/tasks/t.md', title: '작업 이름', format: 2, hash: 'h', agent: 'claude-code', created: '2026-12-19', resultAt: '2026-12-20 09:00', state: 'done', body: '본문', next: [], check: {}, issues: [], references: [], outputs: [], questions: [], commits: [], judged: [], asks: [], answers: [], v2: v, ...more } as unknown as Task & { v2: TaskV2 } }
const marks = (t: Task & { v2: TaskV2 }, x: Partial<TaskMarks> = {}): TaskMarks => ({ hash: 'h', status: t.v2.status, claims: t.v2.claims.map((c) => ({ id: c.id, seen: 'seen', items: [] })), delivery: 'none', ...x }) as TaskMarks
const RUNS = { runs: [{ id: 'R1', kind: 'calc', at: '2026-12-20 08:00', agent: 'claude-code', cmd: 'python run.py', result: '0.23', env: { host: 'mac', locks: [] }, lean: undefined }], duplicates: [], skipped: 0 } as unknown as TaskRuns
const wrap = (node: ReactNode, fill?: (q: QueryClient) => void) => { const q = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } }); fill?.(q); return renderToStaticMarkup(<QueryClientProvider client={q}>{node}</QueryClientProvider>) }
const html = (t: ReturnType<typeof task>, o: { marks?: Partial<TaskMarks> | null; canWrite?: boolean } = {}) => wrap(
  <TaskDoc rid="r" task={t} v2={t.v2} canWrite={o.canWrite ?? true} topics={[]} onSaved={() => {}} tocOwner={null} />,
  (q) => { q.setQueryData(qk.taskRuns('r', 't'), RUNS); if (o.marks !== null) q.setQueryData(qk.taskMarks('r', 't', 'h'), marks(t, o.marks)) })
/** 머리줄만 */
const head = (h: string) => h.slice(h.indexOf('data-ui="작업 머리줄"'), h.indexOf('data-ui="작업 머리"'))
const count = (s: string, x: string) => s.split(x).length - 1

describe('상단 위젯과 연구 흐름 (명세 180)', () => {
  const try1 = { id: 'A1', title: '첫 시도', method: '격자', uses: [], fixes: [], start: { kind: 'start', format: 1, id: 'A1', at: '2026-12-20 08:00', title: '첫 시도', method: '격자', why: '기준을 잡는다', uses: [] } }
  const at = (t: ReturnType<typeof task>, attempts: unknown[] = []) => wrap(<TaskDoc rid="r" task={t} v2={t.v2} canWrite topics={[]} onSaved={() => {}} tocOwner={null} />,
    (q) => { q.setQueryData(qk.taskRuns('r', 't'), RUNS); q.setQueryData(qk.taskMarks('r', 't', 'h'), marks(t)); q.setQueryData(qk.taskAttempts('r', 't'), { attempts, duplicates: [], skipped: 0 }) })
  it('시도 기록이 없으면 연구 흐름 · 현재 시도 · 그림 자리가 없고, 답이 먼저, 보고서가 그 아래 그대로다', () => {
    const h = at(task())
    for (const x of ['연구 흐름', '현재 시도', '연구 그림', '노트와 작업물']) expect(h).not.toContain(`data-ui="${x}"`)
    expect(h.indexOf('data-ui="지금까지의 답"')).toBeLessThan(h.indexOf('data-ui="요청"'))
    expect(h).toContain('에이전트 보고 · 판정 전')
    expect(h).toContain('결론 글')
    expect(h).toContain('data-ui="주장 카드"')
  })
  it('시도가 있으면 흐름이 보고서 위에 있고 현재 시도를 말한다', () => {
    const h = at(task(), [try1])
    expect(h.indexOf('data-ui="연구 흐름"')).toBeGreaterThan(h.indexOf('data-ui="작업 상단"'))
    expect(h.indexOf('data-ui="연구 흐름"')).toBeLessThan(h.indexOf('data-ui="요청"'))
    expect(h).toContain('data-ui="현재 시도"')
  })
  it('답이 없으면 지어내지 않고 목표를 확인 중인 물음으로 보인다', () => {
    const h = at(task({ sections: { plan: '### 목표\n\n목표 글', summary: '', process: '', issues: '', opinion: '' } }))
    expect(h).toContain('아직 답이 없습니다')
    expect(h).not.toContain('에이전트 보고 · 판정 전')
  })
  it('판정 단추는 주장 카드에만 있다: 위젯은 그 자리로 가는 단추만 둔다', () => {
    const h = at(task()), top = h.slice(h.indexOf('data-ui="작업 상단"'), h.indexOf('data-ui="요청"'))
    for (const x of ['주장 승인', '계획 승인"', '의견 보내기']) expect(top).not.toContain(x)
  })
})

const FULL = { plan: '### 목표\n\n목표 글', summary: '결론 글', process: '과정 글', issues: '남은 글', opinion: '' }

describe('명세 156 PR 6 가벼운 시작', () => {
  const light = (x: Partial<TaskV2> = {}, more: Partial<Task> = {}) => html(task({ planBy: 'none', planConfirmedAt: undefined, claims: [], status: { top: 'agent', reasons: [] } as never, ...x }, more))
  it('완료 조건을 비운 작업은 보고한 뒤에 「진행 중」이고, 승인 단추 없이 「완료 조건 정하기」가 있다', () => {
    const h = light()
    expect(head(h)).toContain('진행 중')
    for (const x of ['계획 승인', '완료 조건 확인', '승인 전', '내 차례']) expect(h).not.toContain(x)
    expect(h).toContain('data-ui="완료 조건 정하기"')
    expect(light({}, { resultAt: undefined })).toContain('data-ui="완료 조건 정하기"')
  })
  it('사용자가 완료 조건을 적고 승인하지 않았으면 승인 단추가 돌아온다', () => {
    const h = light({ sections: { ...FULL, plan: '### 목표\n\n목표 글\n\n### 완료 조건\n\n- 표' } })
    expect(head(h)).toContain('data-ui="계획 승인"')
    expect(h).not.toContain('data-ui="완료 조건 정하기"')
  })
  it('빈 절은 숨긴다. 보고한 작업이면 직접 적기 시작할 수 있다 (C16)', () => {
    const at = (x: Partial<Task>, sections = {}) => light({ sections: { ...FULL, summary: '', process: '', issues: '', ...sections } }, x)
    const fresh = at({ resultAt: undefined })
    for (const x of ['과정', '남은 문제 · 다음 일', '절 추가']) expect(fresh).not.toContain(`data-ui="${x}"`)
    expect(fresh).toContain('첫 보고를 기다립니다')
    const reported = at({}, { process: '과정 글' })
    expect(reported).toContain('data-ui="과정"')
    expect(reported).toMatch(/data-ui="절 추가"><button[^>]*>＋ 미확인 · 남은 일<\/button><\/p>/)
  })
})

describe('C1 · C2 다섯 절과 주장 카드', () => {
  it('다섯 절과 부록이 차례대로 있고, 주장 카드는 「결론」에만 있다. 절 머리에 번호가 없다', () => {
    const h = html(task({ sections: FULL }))
    expect(h).not.toMatch(/<h2>\d/)
    const at = ['요청', '결론', '과정', '남은 문제 · 다음 일', '사용자 의견', '실행 기록'].map((x) => h.indexOf(`class="td-sec" data-ui="${x}"`))
    expect(at.every((x) => x > 0)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    expect(count(h, 'data-ui="주장 카드"')).toBe(1)
    const card = h.indexOf('data-ui="주장 카드"')
    expect(card > at[1]! && card < at[2]!).toBe(true)
    expect(h).toContain('>주장 C-01<')
  })
  it('plan-by: agent면 주의 태그와 머리줄의 「계획 승인」, user면 둘 다 없고 「수정」만', () => {
    const a = html(task({ planBy: 'agent', status: { top: 'confirm', reasons: [{ kind: 'plan-confirm', count: 1 }] } as never }, { resultAt: undefined }))
    expect(a).toMatch(/class="[^"]*tag[^"]*caution[^"]*"[^>]*>에이전트 제안 · 승인 전/)
    expect(head(a)).toMatch(/class="btn[^"]*primary[^"]*"[^>]*data-ui="계획 승인"|data-ui="계획 승인"[^>]*class="btn[^"]*primary/)
    expect(head(a)).toContain('계획 승인 대기')
    // 단추가 말하는 사유는 되풀이하지 않는다
    expect(head(a)).not.toContain('내 차례')
    expect(a).toContain('자동으로 시작하지는 않으니')
    // 이미 보고한 작업에는 시작하라는 말이 없다
    expect(html(task({ planBy: 'agent' }))).not.toContain('자동으로 시작하지는 않으니')
    expect(html(task({ planBy: 'agent' }), { canWrite: false })).not.toContain('data-ui="계획 승인"')
    const u = html(task())
    for (const x of ['에이전트 제안', 'data-ui="계획 승인"', 'data-ui="승인하면"']) expect(u).not.toContain(x)
    expect(u).toContain('>수정<')
  })
  it('승인 뒤 알림은 저절로 시작하지 않는다고 말하고 대화를 열 수 있다. 이미 보고한 작업에는 시작하라고 하지 않는다', () => {
    const open = vi.fn()
    const [text, action] = approvedNotice(task({}, { resultAt: undefined }), open)
    expect(text).toContain('시작은 오른쪽 에이전트 칸에서 말해 주세요')
    action?.run()
    expect(open).toHaveBeenCalledOnce()
    expect(approvedNotice(task(), open)).toEqual(['계획을 승인했습니다'])
    expect(approvedNotice(task({}, { resultAt: undefined }), open, true)[0]).toContain('시작하라고 보냈습니다')
    expect(approvedNotice(task({}, { resultAt: undefined }), open, false)[0]).toContain('보내지 못했습니다')
  })
  it('시작할 대화가 있고 보고가 없으면 「승인하고 시작」이 주 단추다. 이미 보고했으면 없다', () => {
    const row = { id: 'c-1', rid: 'r', title: '맡은 대화', state: 'idle' } as unknown as ChatRow
    const show = (more: Partial<Task>) => { const t = task({ planBy: 'agent' }, more); return wrap(<TaskDoc rid="r" task={t} v2={t.v2} canWrite topics={[]} onSaved={() => {}} tocOwner={null} />, (q) => { q.setQueryData(qk.taskRuns('r', 't'), RUNS); q.setQueryData(qk.taskMarks('r', 't', 'h'), marks(t)); q.setQueryData(qk.agentChatList('r', false), { chats: [row] }) }) }
    const h = show({ resultAt: undefined })
    expect(head(h)).toContain('data-ui="계획 승인"')
    expect(head(h)).toContain('data-ui="승인하고 시작"')
    expect(count(head(h), 'primary')).toBe(1)
    expect(h).toContain('대화가 바로 일을 시작합니다')
    expect(h).not.toContain('자동으로 시작하지는 않으니')
    expect(show({})).not.toContain('data-ui="승인하고 시작"')
  })
  it('지난번에 본 계획과 다르면 「계획이 바뀜 · 승인 전」 태그 하나다', () => {
    const saved = new Map([['rw-task-plan-seen', JSON.stringify({ 'r/t': planMark('옛 계획') })]])
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: () => undefined })
    try {
      const h = html(task({ planBy: 'agent' }))
      expect(h).toContain('계획이 바뀜 · 승인 전')
      expect(h).not.toContain('에이전트 제안 · 승인 전')
      markPlanSeen('r/t', planMark('### 목표\n\n목표 글'))
      expect(html(task({ planBy: 'agent' }))).toContain('에이전트 제안 · 승인 전')
    } finally { vi.unstubAllGlobals() }
  })
  it('제목 옆에 고치기 단추가 있고, 쓸 수 없거나 닫은 작업에는 없다', () => {
    expect(html(task())).toContain('data-ui="작업 제목 고치기"')
    expect(html(task(), { canWrite: false })).not.toContain('data-ui="작업 제목 고치기"')
    expect(html(task({ closed: { kind: 'pause', at: '2026-12-20 10:00' } }))).not.toContain('data-ui="작업 제목 고치기"')
  })
  it('주제 후보는 네 칸이고, 기대는 주장이 없으면 그렇다고 적는다. 「안 됨」을 보인다', () => {
    const h = html(task({ claims: [claim({ negative: true })] }, { next: [{ task: '후보', near: 'N', gap: 'G', first: 'F' }, { task: '보통 일' }] } as Partial<Task>))
    for (const x of ['가까운 연구', '빈자리', '기대는 주장', '첫 걸음', '없음 (원문에서 읽은 가정만)', '→ 보통 일', '안 됨 (부정 결과)']) expect(h).toContain(x)
    expect(count(h, 'data-ui="주제 후보"')).toBe(1)
  })
  it('절을 읽지 못하면 까닭과 본문을 보이고, 절을 고치는 단추가 없다', () => {
    const h = html(task({ sections: undefined, sectionsError: '2절이 없습니다' } as Partial<TaskV2>))
    expect(h).toContain('2절이 없습니다')
    expect(h).toContain('본문')
    expect(h).not.toContain('>수정<')
  })
})

describe('맡은 대화가 없는 작업 (12/26)', () => {
  it('맡은 대화가 없으면 본문에 카드나 단추를 두지 않고, 5절에 오른쪽 에이전트 칸을 알린다 (12/28)', () => {
    const h = html(task({ chat: undefined }))
    for (const x of ['data-ui="맡은 대화 없음"', '주 대화에 말하기', 'data-ui="대화 복원"', '새 대화에 맡기기']) expect(h).not.toContain(x)
    expect(h).toContain('오른쪽 에이전트 칸에 말하세요.')
  })
})

describe('독립 검산 (명세 110 C1 · C6)', () => {
  const run = (x: object) => ({ ...RUNS.runs[0], commit: 'a'.repeat(40), dirty: false, ...x })
  const at = (runs: object[], o: { closed?: boolean; canWrite?: boolean; lost?: string[] } = {}) => {
    // 3절을 비운다: 증명이 있으면 부록 머리에 「증명 검토」가 있어 메뉴가 보인다
    const base = task(o.closed ? { closed: { kind: 'done', at: '2026-12-20 10:00' } } : {}), t = { ...base, v2: { ...base.v2, sections: { plan: '', summary: '', process: '', issues: '', opinion: '' } } } as typeof base
    return wrap(<TaskDoc rid="r" task={t} v2={t.v2} canWrite={o.canWrite ?? true} topics={[]} onSaved={() => {}} tocOwner={null} />,
      (q) => { q.setQueryData(qk.taskRuns('r', 't'), { ...RUNS, runs, lost: o.lost ?? [] }); q.setQueryData(qk.taskMarks('r', 't', 'h'), marks(t)) })
  }
  const button = 'data-ui="독립 검산"'
  it('계산 근거 줄 · 부록 표 · 부록 머리에서 연다. 닫은 작업과 읽기만인 저장소에는 없다', () => {
    const h = at([run({})])
    expect(count(h, button)).toBe(2)
    expect(count(h, 'data-ui="독립 검산 메뉴"')).toBe(1)
    expect(h).not.toMatch(/data-ui="독립 검산"[^>]*disabled|disabled[^>]*data-ui="독립 검산"/)
    for (const x of [at([run({})], { closed: true }), at([run({})], { canWrite: false })]) expect(x).not.toContain('독립 검산')
  })
  it('커밋이 없거나, 커밋하지 않은 코드거나, 이 컴퓨터에 없는 커밋이면 끄고 까닭을 단다', () => {
    for (const [h, why] of [[at([run({ commit: undefined })]), '커밋이 적혀 있지 않아'], [at([run({ dirty: true })]), '커밋하지 않은 코드로 돌려'], [at([run({})], { lost: ['a'.repeat(40)] }), '그 커밋이 이 컴퓨터에 없습니다']] as const) {
      expect(h).toMatch(/data-ui="독립 검산"[^>]*disabled|disabled[^>]*data-ui="독립 검산"/)
      expect(h).toContain(why)
    }
  })
  it('형식 검증과 검산 줄에는 단추가 없다', () => {
    const h = at([run({ kind: 'formal' }), run({ id: 'R2', checks: { taskId: 't', runId: 'R1', result: 'match', criterion: 'x', diff: '0' } })])
    expect(h).not.toContain(button)
    expect(h).not.toContain('독립 검산 메뉴')
  })
})

describe('증명 검토 (명세 110 C8 · C9)', () => {
  const review = (x: object) => ({ format: 1, id: 'R9', kind: 'review', at: '2026-12-23 10:00', agent: 'codex', model: 'gpt-x', chat: 'c-9', requestId: 'q', claim: 'C-01', seen: {}, result: 'no-objection', note: '단계마다 봄', ...x })
  const at = (reviews: object[], o: { closed?: boolean; process?: string } = {}) => {
    const base = task(o.closed ? { closed: { kind: 'done', at: '2026-12-20 10:00' } } : {}), t = { ...base, v2: { ...base.v2, sections: { plan: '', summary: '', process: o.process ?? '증명', issues: '', opinion: '' } } } as typeof base
    return wrap(<TaskDoc rid="r" task={t} v2={t.v2} canWrite topics={[]} onSaved={() => {}} tocOwner={null} />,
      (q) => { q.setQueryData(qk.taskRuns('r', 't'), { runs: [], duplicates: [], skipped: 0, reviews }); q.setQueryData(qk.taskMarks('r', 't', 'h'), marks(t)) })
  }
  const line = (h: string) => { const i = h.indexOf('data-ui="증명 검토 줄"'); return i < 0 ? '' : h.slice(i, h.indexOf('판정할 것', i)) }
  const table = (h: string) => h.slice(h.indexOf('data-ui="실행 기록"'))
  it('실행이 없어도 증명이 있으면 부록 머리에서 연다. 증명이 비었거나 닫은 작업에는 없다', () => {
    expect(at([])).toContain('data-ui="독립 검산 메뉴"')
    for (const h of [at([], { process: ' ' }), at([], { closed: true })]) expect(h).not.toContain('독립 검산 메뉴')
  })
  it('「반론 못 찾음」은 확인 점도 「증명됨」도 달지 않는다', () => {
    const h = at([review({})])
    for (const x of [line(h), table(h)]) { expect(x).toContain('반론 못 찾음'); expect(x).toContain('단계마다 봄'); expect(x).not.toMatch(/solved|증명됨|caution/) }
  })
  it('반론은 주의 태그이고, 옛 글을 본 반론은 주의가 아니다. 정정한 검토는 카드에서 빠진다', () => {
    expect(line(at([review({ result: 'objection' })]))).toMatch(/caution[^>]*>반론 있음/)
    const old = line(at([review({ result: 'objection', old: true })]))
    expect(old).toContain('옛 글을 검토함')
    expect(old).not.toContain('caution')
    const fixed = at([review({ result: 'objection' }), review({ id: 'R10', supersedes: 'R9' })])
    expect(line(fixed)).not.toContain('반론 있음')
    expect(table(fixed)).toContain('정정됨')
  })
})

describe('C3 · C5 판정과 재확인', () => {
  it('지문을 받기 전에는 판정 단추가 꺼져 있고, 받은 뒤에 켜진다', () => {
    expect(html(task(), { marks: null })).toMatch(/data-ui="주장 승인"[^>]*disabled|disabled[^>]*data-ui="주장 승인"/)
    expect(html(task())).not.toMatch(/data-ui="주장 승인"[^>]*disabled|disabled[^>]*data-ui="주장 승인"/)
  })
  const approved = claim({ verdict: 'approve', judgedAt: '2026-12-20 10:00' })
  const changed = { id: 'C-01', seen: 's', result: 'changed', items: [{ kind: 'run', name: '실행 R1', hash: 'abcdef0123456789', now: 'changed', text: '실행 R1이 정정됨' }] }
  it('달라진 항목의 이름이 재확인 사유로 보이고, 주의 태그를 쓰지 않는다', () => {
    const h = html(task({ claims: [approved] }), { marks: { status: { top: 'recheck', reasons: [{ kind: 'recheck', count: 1 }] }, claims: [changed] } as never })
    const row = h.slice(h.indexOf('data-ui="재확인 사유"'), h.indexOf('data-ui="지문"'))
    expect(row).toContain('실행 R1이 정정됨')
    expect(row).not.toContain('caution')
    expect(h).toContain('재확인 필요')
    expect(h).toContain('abcdef012345<')
  })
  it('실행 뒤에 바뀐 파일은 그 실행의 줄에 주의 태그로 보이고, 판정 대기는 그대로 판정할 수 있다', () => {
    const h = html(task(), { marks: { claims: [{ id: 'C-01', seen: 's', items: [], drift: [{ run: 'R1', text: '실행 뒤 a.csv가 바뀜' }] }] } as never })
    const row = h.slice(h.indexOf('data-ui="근거 줄"'), h.indexOf('판정할 것'))
    expect(row).toMatch(/caution[^>]*>실행 뒤 a.csv가 바뀜/)
    expect(h).toContain('판정 대기')
    expect(h).not.toMatch(/data-ui="주장 승인"[^>]*disabled|disabled[^>]*data-ui="주장 승인"/)
  })
  it('비교 못 함과 닫은 작업의 근거 변경은 주의 태그이고 차례 점이 없다', () => {
    const unable = { id: 'C-01', seen: 's', result: 'unable', items: [{ kind: 'file', name: 'a.csv', now: 'unable', text: '이 기기에 파일 없음 · a.csv' }] }
    const u = html(task({ claims: [approved], status: { top: 'done', reasons: [] } as never }), { marks: { claims: [unable] } as never })
    expect(u).toMatch(/caution[^>]*>이 기기에 파일 없음 · a.csv/)
    expect(u).not.toContain('재확인 필요')
    const c = html(task({ claims: [approved], closed: { kind: 'pause', at: '2026-12-20 11:00' }, status: { top: 'closed', note: 'pause', reasons: [] } as never }), { marks: { claims: [changed] } as never })
    expect(c).toMatch(/caution[^>]*>실행 R1이 정정됨/)
    expect(c).not.toContain('data-ui="재확인 사유"')
  })
})

describe('명세 156 PR 5 작업의 글 고치기', () => {
  const held = (section: string) => ({ id: 's1', key: 'task:r:t', title: '작업 이름', target: { kind: 'task', rid: 'r', id: 't', file: 'workbench/tasks/t.md' }, before: '내 글', after: '보고의 글', section, at: '2026-12-20T01:00:00Z' })
  const withHeld = (section: string) => { const t = task(); return wrap(<TaskDoc rid="r" task={t} v2={t.v2} canWrite topics={[]} onSaved={() => {}} tocOwner={null} />, (q) => { q.setQueryData(qk.taskRuns('r', 't'), RUNS); q.setQueryData(qk.taskMarks('r', 't', 'h'), marks(t)); q.setQueryData(qk.agentEdits('r'), { reviews: [], suggestions: [held(section)], attempts: [] }) }) }
  const part = (h: string, ui: string) => { const at = h.indexOf(`class="td-sec" data-ui="${ui}"`); return h.slice(at, h.indexOf('</section>', at)) }
  it('1–4절의 머리에 「수정」이 있고, 5절은 늘 열려 있다. 닫은 작업과 읽기 전용에는 없다', () => {
    const h = html(task({ sections: FULL }))
    for (const x of ['요청', '결론', '과정', '남은 문제 · 다음 일']) expect(part(h, x)).toContain('data-ui="절 수정"')
    expect(part(h, '사용자 의견')).toContain('data-ui="작업 글 편집"')
    expect(html(task(), { canWrite: false })).not.toMatch(/절 수정|작업 글 편집/)
    // 누가 쓰는 절인지 나누던 옛 말이 없다
    expect(h).not.toMatch(/2–4절은 에이전트|사용자 구역|에이전트가 쓰고/)
  })
  it('내가 쓴 문단에 온 제안은 그 절 아래에만 보인다', () => {
    const h = withHeld('3. 과정')
    expect(part(h, '과정')).toContain('data-ui="절의 제안"')
    expect(count(h, 'data-ui="절의 제안"')).toBe(1)
    expect(h).not.toContain('노트에서 이 자리로')
  })
  it('문장을 고친 주장은 판정 대기이고, 이력은 문장을 고쳐 내려갔다고 말한다', () => {
    const h = html(task({ claims: [claim({ editedAt: '2026-12-20 10:00', history: [{ verdict: 'approve', at: '2026-12-20 09:10', endedAt: '2026-12-20 10:00', by: 'rejudge', edited: true }] })] }))
    expect(h).toContain('data-ui="문장 고침"')
    expect(h).toContain('문장을 수정')
    expect(h).not.toContain('판정을 바꿈')
  })
})

describe('C7 · C8 의견과 닫기', () => {
  const sent = claim({ verdict: 'send-back', reason: '다시 보세요' })
  it('받을 대화가 없으면 저장했다고 알리고, 앱이 못 보낸 것은 「다시 보내기」로 보낸다', () => {
    const no = html(task({ claims: [sent], chat: undefined }), { marks: { delivery: 'no-chat' } })
    expect(no).toContain('프로젝트의 주 대화를 한 번 열면 받을 수 있습니다')
    expect(no).not.toContain('다시 보내기')
    // 같은 말을 하는 카드 둘이 겹치지 않는다
    expect(no).not.toContain('data-ui="맡은 대화 없음"')
    const unsent = html(task({ claims: [sent] }), { marks: { delivery: 'unsent' } })
    expect(unsent).toContain('의견 전달 못 함')
    expect(unsent).toContain('아직 대화에 보내지 못했습니다')
    expect(unsent).toContain('data-ui="의견 다시 보내기"')
    expect(html(task({ claims: [sent] }), { marks: { delivery: 'unsent' }, canWrite: false })).not.toContain('의견 다시 보내기')
    for (const delivery of ['waiting', 'none'] as const) expect(html(task({ claims: [sent] }), { marks: { delivery } })).not.toContain('의견 다시 보내기')
  })
  it('사용자가 멈춘 대화면 멈춰 두어 보내지 않았다고 알리고, 이어 가기 전에는 다시 보내기가 없다', () => {
    const h = html(task({ claims: [sent] }), { marks: { delivery: 'stopped' } })
    expect(h).toContain('대화를 멈춰 두어 의견 1건을 보내지 않았습니다')
    expect(h).toContain('의견 전달 못 함')
    expect(h).not.toContain('의견 다시 보내기')
  })
  it('주장이 없는 작업은 머리줄에 「완료 조건 확인」이 있고, 확인한 뒤에는 「확인 취소」다. 보고 전에는 둘 다 없다', () => {
    const w = html(task({ claims: [], status: { top: 'confirm', reasons: [{ kind: 'end-confirm', count: 1 }] } as never }))
    expect(head(w)).toMatch(/<button[^>]*>완료 조건 확인/)
    const c = html(task({ claims: [], endConfirmedAt: '2026-12-20 09:30', status: { top: 'done', reasons: [] } as never }))
    expect(head(c)).toMatch(/<button[^>]*>확인 취소/)
    expect(head(c)).toContain('해결')
    expect(c).toContain('확인함')
    // 확인한 뒤에 새 보고가 왔으면 확인한 것이 아니다
    expect(html(task({ claims: [], endConfirmedAt: '2026-12-20 08:30' }))).not.toContain('확인함')
    const h = html(task({ claims: [], sections: { ...FULL, summary: '' }, status: { top: 'agent', note: 'first-report', reasons: [] } as never }, { resultAt: undefined }))
    expect(h).toContain('첫 보고를 기다립니다')
    expect(h).not.toMatch(/<button[^>]*>(완료 조건 확인|확인 취소)/)
  })
  it('닫은 작업에는 머리줄에 다시 열기만 있고 판정 · 수정 단추가 없다. 판정할 주장이 있으면 머리줄에 단추가 없다', () => {
    const c = html(task({ closed: { kind: 'drop', at: '2026-12-20 11:00', note: '까닭' }, status: { top: 'closed', note: 'drop', reasons: [] } as never }))
    expect(head(c)).toContain('다시 열기')
    expect(head(c)).toContain('폐기')
    expect(c).toContain('까닭')
    for (const x of ['data-ui="주장 승인"', '>수정<']) expect(c).not.toContain(x)
    expect(head(html(task()))).not.toContain('class="btn')
    expect(head(html(task(), { canWrite: false }))).not.toContain('<button')
  })
  it('바뀐 주장은 새 주장으로 가는 링크와 까닭을 보인다', () => {
    const h = html(task({ claims: [claim({ replacedBy: 'C-05' })] }))
    expect(h).toMatch(/data-ui="바뀐 주장"[^>]*>C-05로 바꿈/)
    expect(h).toContain('새 주장 ')
  })
})

describe('C10 · C16 부록과 정보 칸', () => {
  it('실행은 부록 표의 한 줄이고, 근거의 실행은 그 줄로 가는 칩이다', () => {
    const h = html(task())
    expect(h).toMatch(/data-ui="실행 칩"[^>]*>R1/)
    expect(h).toMatch(/data-ui="실행 줄"[^>]*data-ui-item="R1"|data-ui-item="R1"[^>]*data-ui="실행 줄"/)
  })
  it('정보 칸은 형식 · 1절 · 세 신호를 보인다. 노트 편입은 노트 링크에서 센 주장 수다', () => {
    setRightMode('info')
    const t = task()
    const h = wrap(<TaskDocInfo rid="r" t={t} v2={t.v2} changed="" />, (q) => q.setQueryData(qk.taskMarks('r', 't', 'h'), marks(t)))
    for (const x of ['format: 2', 'plan-by: user', '저장하지 않고 계산', '주장 1개의 세 신호', '계산 1 · 문헌 0', '판정 대기 1']) expect(h).toContain(x)
    expect(h).not.toContain('노트 편입')
    // 담당 대화는 링크 칸에 있다 (12/28)
    expect(h).not.toContain('담당')
    const n = wrap(<TaskDocInfo rid="r" t={t} v2={t.v2} changed="" />, (q) => q.setQueryData(qk.claimNotes('r', 't'), [inNote('C-01', 'a'), inNote('C-01', 'b')]))
    expect(n).toMatch(/노트 편입[\s\S]*1개 \(노트 링크에서 계산\)/)
  })
})

const inNote = (claim: string, file: string) => ({ claim, file, title: file, mark: 'm', hash: 'h', line: 1, reviewing: false })

describe('작업의 링크 칸 (12/28)', () => {
  const NOTES = ['workbench/notes/a/note.md', 'workbench/notes/b/note.md', 'workbench/notes/c/note.md'].map((file, i) => ({ file, title: `노트 ${'가나다'[i]}`, status: 'blocked' }))
  const panel = (t: ReturnType<typeof task>, chats: object[] = [{ id: 'c-1', rid: 'r', title: '맡은 대화 제목', state: 'idle' }]) => {
    setRightMode('links')
    const h = wrap(<TaskDocInfo rid="r" t={t} v2={t.v2} changed="" />, (q) => {
      q.setQueryData(qk.notes('r'), NOTES); q.setQueryData(qk.agentChatList('r'), { chats })
      q.setQueryData(qk.tasks('r'), { tasks: [t, { ...task({ status: { top: 'judge', reasons: [], cautions: [] } as unknown as TaskV2['status'] }), id: 'other', title: '앞선 작업' }], diagnostics: [] })
      q.setQueryData(qk.claimNotes('r', 't'), [inNote('C-02', NOTES[0]!.file), inNote('C-01', NOTES[0]!.file), inNote('C-01', 'y.md')])
    })
    setRightMode('info')
    return h
  }
  it('참조한 노트 · 사용처 · 관련 대화를 노트와 같은 차례로 보인다. 참조한 노트는 종류로 나누고, 사용처의 오른쪽 끝은 주장 번호와 노트의 상태다', () => {
    const h = panel(task({}, { references: ['workbench/notes/b/note.md', 'workbench/tasks/other.md'] }))
    const at = ['참조한 노트', '사용처', '관련 대화'].map((x) => h.indexOf(`data-ui="${x}"`))
    expect(at.every((x) => x > 0)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    expect(h).toMatch(/프로젝트 노트 1[\s\S]*노트 나[\s\S]*멈춤[\s\S]*작업 1[\s\S]*앞선 작업[\s\S]*data-ui="사용처"/)
    expect(h).not.toContain('노트 다')
    // 목록에 없는 노트는 번호만
    expect([...h.slice(h.indexOf('data-ui="사용처"')).matchAll(/class="iv-state"><span title="([^"]+)"/g)].map((m) => m[1])).toEqual(['C-01 · C-02 · 멈춤', 'C-01'])
    expect(h).toMatch(/맡은 대화 제목[\s\S]*담당/)
  })
  it('이 컴퓨터에 없는 대화는 그렇다고 알리고, 맡은 대화가 없으면 묶음이 숨는다', () => {
    expect(panel(task(), [])).toContain('이 컴퓨터에 없음')
    expect(panel(task({ chat: undefined }))).not.toContain('관련 대화')
  })
  it('글 속의 링크와 그대로 적은 경로가 가리키는 노트와 작업을 하나씩 센다', () => {
    const refs = (text: string) => taskRefs('r', { id: 't', file: 'workbench/tasks/t.md' }, text, NOTES.map((n) => n.file))
    const files = (text: string) => refs(text).notes.map((f) => f.split('/')[2])
    // 이 작업 자신과 다른 프로젝트의 것은 세지 않는다
    expect(refs('[앞](other.md) [나](t.md) [딴 곳](#/r/q/k/far) [주소](#/r/r/k/near) workbench/tasks/third.md').tasks).toEqual(['other', 'near', 'third'])
    expect(files('[다](../notes/c/note.md#절) 그리고 `workbench/notes/a/note.md`, 다시 workbench/notes/c/note.md')).toEqual(['c', 'a'])
    // 주제 폴더로 옮긴 뒤의 경로도 같은 노트다. 웹 주소와 없는 노트는 세지 않는다
    expect(files('workbench/topics/t1/b/note.md https://example.org/workbench/notes/a/note.md workbench/notes/z/note.md')).toEqual(['b'])
  })
})

describe('C11 맡은 대화', () => {
  const withChat = (state: string) => wrap(<TaskDoc rid="r" task={mine} v2={mine.v2} canWrite topics={[]} onSaved={() => {}} tocOwner={null} />,
    (q) => { q.setQueryData(qk.taskRuns('r', 't'), RUNS); q.setQueryData(qk.taskMarks('r', 't', 'h'), marks(mine)); q.setQueryData(qk.agentChatList('r'), { chats: [{ id: 'c1', title: '맡은 대화 제목', state }, { id: 'c2', state: 'error' }] }) })
  const mine = task({ chat: 'c1' })
  const turn = (h: string) => h.slice(h.indexOf('내 차례'), h.indexOf('</b>', h.indexOf('내 차례')))
  it('일하는 중과 오류를 작은 표시로 보이고, 내 차례는 그대로다. 다른 대화의 오류는 보이지 않는다', () => {
    const [idle, running, error] = [withChat('idle'), withChat('running'), withChat('error')]
    expect(running).toContain('data-ui="일하는 중"')
    expect(error).toContain('data-ui="대화 오류"')
    for (const name of ['일하는 중"', '대화 오류"']) expect(idle).not.toContain(name)
    expect(turn(idle)).toContain('판정 대기')
    expect([turn(running), turn(error)]).toEqual([turn(idle), turn(idle)])
  })
  it('1절에 맡은 대화로 가는 출처 링크가 있고, 대화를 모르면 없다 (C13)', () => {
    const h = withChat('idle')
    const at = h.indexOf('data-ui="1절 출처"')
    expect(at > h.indexOf('data-ui="요청"') && at < h.indexOf('class="td-sec" data-ui="결론"')).toBe(true)
    expect(h.slice(at, at + 300)).toContain('맡은 대화 제목 ›')
    expect(html(task({ chat: 'gone' }))).not.toContain('data-ui="1절 출처"')
  })
  it('기록에서 전환한 작업은 1절에 원래 기록으로 가는 링크가 있다 (C13)', () => {
    const line = sourceRecordText({ target: 'project', id: 'q-1', title: '프로젝트' })
    const plan = (p: string) => html(task({ sections: { plan: p, summary: '', process: '', issues: '', opinion: '' } }))
    expect(plan(`> 원문\n\n${line}`)).toMatch(/data-ui="1절 출처"[\s\S]{0,300}원래 기록 ›/)
    expect(plan(`> ${line}`)).not.toContain('원래 기록 ›')
  })
  const chats = (list: object[]) => (q: QueryClient) => { q.setQueryData(qk.agentChatList('r'), { chats: list }); q.setQueryData(qk.agentChatList('r', true), { chats: list }) }
  const row = (x: object) => ({ rid: 'r', title: '대화', agent: 'claude-code', scope: { kind: 'project' }, state: 'idle', updated: '2026-12-20T10:00:00', items: [], ...x })
  const panel = (t: ReturnType<typeof task>, list: object[] = []) => wrap(<TaskAgentPanel rid="r" task={t} onSaved={() => {}} />, chats(list))
  const MAIN = row({ id: 'c-main', main: true })
  it('맡은 대화도 연 주 대화도 없으면 프로젝트의 대화 목록과 새 대화 입력란이 보이고, 입력란에 작업 문서가 붙는다. 목록에는 뒤로가 없다 (12/26)', () => {
    for (const h of [panel(task({ chat: undefined })), panel(task({ chat: 'gone' })), panel(task({ chat: undefined }), [{ ...MAIN, unopened: true }])]) {
      expect(h).toContain('ac-new-dock')
      expect(h.slice(h.indexOf('ac-new-dock'))).toContain('작업 이름')
      expect(h).not.toContain('data-ui="대화 목록으로"')
    }
  })
  it('맡은 대화가 있으면 그 대화가 먼저 열리고, 머리줄 맨 왼쪽에 목록으로 가는 뒤로가 있다 (12/26)', () => {
    const h = panel(task(), [row({ id: 'c-1' }), MAIN])
    expect(h).toMatch(/data-ui="오른쪽 사이드바 머리줄"><button[^>]*data-ui="대화 목록으로"/)
    expect(h).not.toContain('ac-new-dock')
  })
  it('맡은 대화가 없거나 보관되었거나 이 컴퓨터에 없으면 주 대화가 먼저 열린다. 닫은 작업도 같다 (12/26)', () => {
    const closed = { kind: 'done', at: '2026-12-20 10:00' } as const
    for (const h of [panel(task({ chat: undefined }), [MAIN]), panel(task({ chat: 'gone' }), [MAIN]), panel(task(), [row({ id: 'c-1', archived: true }), MAIN]), panel(task({ chat: undefined, closed }), [MAIN])]) {
      expect(h).toContain('data-ui="대화 목록으로"')
      expect(h).not.toContain('ac-new-dock')
    }
  })
  it('맡은 대화를 보관했으면 의견을 모으는 동안에도 본문에 「대화 복원」이 한 번 있다', () => {
    const t = task({ claims: [claim({ verdict: 'send-back', reason: '표도' })] })
    for (const delivery of ['no-chat', 'waiting', 'unsent', 'none'] as const) {
      const h = wrap(<TaskDoc rid="r" task={t} v2={t.v2} canWrite topics={[]} onSaved={() => {}} tocOwner={null} />,
        (q) => { chats([row({ id: 'c-1', archived: true }), MAIN])(q); q.setQueryData(qk.taskRuns('r', 't'), RUNS); q.setQueryData(qk.taskMarks('r', 't', 'h'), marks(t, { delivery })) })
      expect([delivery, count(h, 'data-ui="대화 복원"')]).toEqual([delivery, 1])
    }
  })
  it('어느 대화를 열지는 맡은 대화의 상태와 주 대화로 정한다.다른 컴퓨터의 대화는 그곳에서 일하므로 맡은 대화 그대로다', () => {
    const at = (x: object) => row(x) as unknown as ChatRow
    expect([holderGone(undefined, undefined), holderGone('c-1', undefined), holderGone('c-1', at({ id: 'c-1', archived: true })), holderGone('c-1', at({ id: 'c-1' })), holderGone('c-1', at({ id: 'c-1', archived: true, machine: 'other' }))]).toEqual([true, true, true, false, false])
    expect(taskMain([at({ id: 'c-1' }), at(MAIN)], 'r')?.id).toBe('c-main')
    for (const x of [{ archived: true }, { unopened: true }, { machine: 'other' }, { rid: 'q' }]) expect(taskMain([at({ ...MAIN, ...x })], 'r')).toBeUndefined()
  })
  it('목록을 볼 때는 맡은 대화가 없다고 한 줄로 적고, 맡기기 단추와 카드는 없다', () => {
    const h = panel(task({ chat: undefined }))
    expect(h).toContain('이 작업을 맡은 대화가 없습니다')
    expect(panel(task({ chat: 'gone' }))).toContain('이 컴퓨터에 없습니다')
    for (const x of ['새 대화에 맡기기', '맡길 내용', 'ho-card']) expect(h).not.toContain(x)
  })
  it('지난 대화의 맡긴 작업은 접힌 카드로 남는다', () => {
    expect(wrap(<HandedCard rid="r" task={{ id: 't', title: '작업 이름', plan: '목표 글', references: ['어제 회의'] }} />)).toContain('맡긴 작업 · 작업 이름')
  })
})

describe('C17 스위치', () => {
  const old = { ...task(), format: undefined, v2: undefined, task: '맡긴 일 글', endCondition: '조건 글', state: 'review', judged: [{ at: '2026-12-01', verdict: 'approve' }] } as unknown as Task
  const report = (t: Task, format2: boolean) => wrap(<TaskReport rid="r" id="t" version={0} topics={[]} onSaved={() => {}} tocOwner={null} />, (q) => q.setQueryData(qk.tasks('r'), { tasks: [t], ...(format2 ? { format2 } : {}) }))
  it('켠 저장소의 옛 형식 작업은 읽기 화면이고 쓰기 단추가 없다', () => {
    const h = report(old, true)
    expect(h).toContain('data-ui="옛 형식 작업"')
    for (const x of ['맡긴 일 글', '조건 글', '승인', '이력으로만 보입니다']) expect(h).toContain(x)
    expect(h).not.toMatch(/<textarea|>승인<\/button>/)
    expect(wrap(<TaskOldDoc rid="r" task={old} />)).not.toContain('<textarea')
  })
  it('C4 옛 작업 문서는 본문을 보이고, 끝나지 않은 작업에만 옮기기 단추가 있다 (명세 113)', () => {
    const doc = (state: string, body = '<!-- 안내 주석 -->\n\n## 근거\n\n본문의 줄') => wrap(<TaskOldDoc rid="r" task={{ ...old, state, body } as Task} />)
    expect(doc('done')).toContain('본문의 줄')
    expect(doc('done')).not.toContain('안내 주석')
    expect(doc('done', '<!-- 안내 주석 -->')).not.toContain('data-ui="옛 작업 본문"')
    for (const s of ['result', 'proposed']) expect(doc(s)).toContain('>새 형식으로 옮기기<')
    for (const s of ['working', 'paused']) expect(doc(s)).toContain('>옮기고 이어서 하기<')
    for (const s of ['done', 'stopped']) expect(doc(s)).not.toContain('data-ui="새 형식으로 옮기기"')
  })
  it('T4 옛 작업 문서는 파일에 있는 칸만 읽기 줄로 더 보인다', () => {
    const doc = (more: Partial<Task>) => wrap(<TaskOldDoc rid="r" task={{ ...old, state: 'done', ...more } as Task} />)
    const rows = ['하지 말 것', '참고 자료', '확인 요청', '남은 문제', '다음 지시', '산출물', '검증'].map((x) => `data-ui="옛 작업 ${x}"`)
    const empty = doc({})
    for (const r of rows) expect(empty).not.toContain(r)
    const full = doc({
      avoid: '원문을 고치지 말 것', references: ['scripts/five_color.py', 'https://a.b/c.pdf'],
      asks: [{ q: '어느 쪽으로 할까요', options: ['가', '나'] }, { q: '둘째 물음', options: [] }], answers: [{ n: 1, answer: '가', note: '빠른 쪽', at: '2026-12-02' }, { n: 5, answer: '물음이 없는 답', at: '2026-12-02' }],
      issues: [{ text: '경계 사례가 남음', impact: '결론에 영향 없음', next: 1 }],
      next: [{ task: '경계 사례 확인', endCondition: '표를 채움' }, { task: '맡긴 다음 일', started: 'other' }, { task: '뺀 다음 일', dropped: true }],
      outputs: ['workbench/out/table.csv'], check: { machine: 'pytest 통과', human: '12/02 확인' },
    })
    for (const r of rows) expect(count(full, r)).toBe(1)
    for (const x of ['원문을 고치지 말 것', '1. 어느 쪽으로 할까요', '가 / 나', '답: 가 · 빠른 쪽', '2. 둘째 물음', '답하지 않음', '5. 답: 물음이 없는 답', '경계 사례가 남음', '결론에 영향 없음 · 남은 일 1', '1. 경계 사례 확인', '완료 조건 · 표를 채움', '맡김', '제거함', 'workbench/out/table.csv', 'pytest 통과', '12/02 확인']) expect(full).toContain(x)
    expect(count(full, 'data-ui="첨부 칩"')).toBe(2)
    expect(full).not.toContain('재현')
    // read-only: nothing to type in, no answer or delegate control
    expect(full).not.toMatch(/<textarea|<input|ac-chip-x|tk-next-act/)
  })
  it('C4 목록의 띠는 판정 대기인 옛 작업이 있을 때만 보인다 (명세 113)', () => {
    const band = (...tasks: Task[]) => wrap(<ConvertBanner rid="r" tasks={tasks} />)
    const at = (state: string) => ({ ...old, state } as Task)
    expect(band(at('result'), at('result'), at('paused'), at('done'))).toContain('옛 형식 작업이 2개')
    expect(band(at('paused'), at('working'), at('done'), task(), { ...at('result'), readOnly: { reason: 'invalid', errors: [] } })).toBe('')
  })
  it('켜지 않은 저장소의 옛 형식 작업은 옛 화면 그대로다', () => {
    const h = report(old, false)
    expect(h).not.toContain('data-ui="옛 형식 작업"')
    expect(h).toContain('data-ui="보고서"')
  })
  it('켜지 않은 저장소의 형식 2 작업은 읽기만 하고 까닭을 적는다', () => {
    const h = html(task({ planBy: 'agent' }), { canWrite: false })
    expect(h).toContain('작업 형식 2로 쓰기를 켜지 않아')
    for (const x of ['data-ui="주장 승인"', 'data-ui="계획 승인"', '>수정<', 'data-ui="상태 버튼"', '<textarea']) expect(h).not.toContain(x)
  })
})

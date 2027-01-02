import { t } from './i18n'
import { describe, expect, it } from 'vitest'
import type { Task } from './api/tasks'
import { v2Task } from './taskListFixture'
import { agentPrompt, cardAsks, cardConclusion, durationText, judgeFace, judgeOrder, shortStamp, splitJudge, splitReport, taskDocRoute, taskLine, taskTiming } from './taskView'

const task = (over: Partial<Task>): Task => ({
  id: '2026-10-05-x', file: 'workbench/tasks/2026-10-05-x.md', title: 'x', agent: 'claude-code', created: '2026-10-05 09:10', state: 'working', task: '일',
  references: [], asks: [], issues: [], next: [], outputs: [], check: {}, answers: [], judged: [], body: '', hash: 'h', mtime: 0, ...over,
})

describe('맡긴 일 화면 말', () => {
  it('작업 시간과 시각을 짧게 쓴다', () => {
    expect(durationText(35 * 60_000)).toBe(t('35분', '35 min'))
    expect(durationText((27 * 60 + 49) * 60_000)).toBe(t('27시간 49분', '27 h 49 min'))
    expect(durationText(3 * 86_400_000 + 4 * 3_600_000)).toBe(t('3일 4시간', '3 days 4 h'))
    expect(shortStamp('2026-10-05 09:10')).toBe('10/5 09:10')
    expect(taskTiming(task({ state: 'result', resultAt: '2026-10-06 12:59' }))).toEqual({ text: '10/5 09:10 시작 · 27시간 49분', tip: '시작 10/5 09:10 → 결과 10/6 12:59' })
  })

  it('판단 카드 여섯 영역: 기다린 날수 · 결론 | 검사 · 남은 문제 · 묻는 것 · 주제 · 할 일 (시안 judge-list-triage)', () => {
    const now = new Date(2026, 10, 23, 12, 0).getTime()
    const res = judgeFace(task({ state: 'result', resultAt: '2026-10-16 09:00', priority: 1, topic: '센서 설계', conclusion: '초안 두 방식', endCheck: 'unknown',
      issues: [{ text: 'a' }], asks: [{ q: '모듈 단위로 둘까요?', options: [] }, { q: '둘째', options: [] }] } as Partial<Task>), now)
    expect(res).toMatchObject({ wait: t('38일 기다림', 'waited 38 days'), first: true, middle: '초안 두 방식', check: { tone: 'bad' }, issues: 1,
      ask: { text: '모듈 단위로 둘까요?', more: 1, prop: false }, topic: '센서 설계', act: { kind: 'ask', label: t('답하기 2', 'Answer 2') } })
    const prop = judgeFace(task({ state: 'proposed', mtime: now, proposal: { endCondition: ['A', 'B'], reason: '까닭' } }), now)
    expect(prop).toMatchObject({ wait: t('오늘', 'today'), middle: '까닭', check: null, ask: { prop: true, more: 0 }, act: { kind: 'prop' } })
    expect(judgeFace(task({ state: 'result', resultAt: '2026-11-22 09:00', endCheck: 'pass' }), now)).toMatchObject({ ask: null, check: { tone: 'ok' }, act: { kind: 'res' } })
  })

  it('형식 2 작업의 결론은 2절의 첫 문단이고, 여는 주소는 판정할 첫 주장이다 (2027-01-02: 폰의 줄이 「결론 없음」이라 말했다)', () => {
    const sections = { plan: '### 목표\n\n세어 본다', summary: '**모두** 다섯 색으로 칠했다.\n\n둘째 문단', process: '', issues: '', opinion: '' }
    const tk = v2Task('t', { top: 'judge', reasons: [{ kind: 'plan-confirm', count: 1 }, { kind: 'judge', count: 2, claims: ['C-02', 'C-03'] }] }, 0, { state: 'result' })
    expect(judgeFace({ ...tk, v2: { ...tk.v2!, sections } }).middle).toBe('모두 다섯 색으로 칠했다.')
    expect(judgeFace(tk).middle).toBe('')
    expect(taskDocRoute('r', tk)).toEqual({ page: 'task', rid: 'r', task: 't', claim: 'C-02' })
    // 판정할 주장이 없거나 옛 형식이면 문서의 맨 위
    expect(taskDocRoute('r', v2Task('u', { top: 'agent' }, 0))).toEqual({ page: 'task', rid: 'r', task: 'u' })
    expect(taskDocRoute('r', task({}))).toEqual({ page: 'task', rid: 'r', task: '2026-10-05-x' })
  })

  it('완료 조건 제안은 결론과 확인 요청을 제안으로 채운다', () => {
    const tk = task({ state: 'proposed', proposal: { endCondition: ['a', 'b'] } })
    expect(cardConclusion(tk)).toBe(t('완료 조건 2개를 제안했습니다: a, b.', 'Proposed 2 done conditions: a, b.'))
    expect(cardAsks(tk).map((a) => a.q)).toEqual([t('이 완료 조건으로 시작할까요?', 'Start with this done condition?')])
    expect(cardAsks(task({ asks: [{ q: '반영할까요?', options: [] }] })).map((a) => a.q)).toEqual(['반영할까요?'])
  })

  it('목록 줄은 지금 무엇을 기다리는지 쓴다', () => {
    expect(taskLine(task({ endCondition: '1e-8 이내' }))).toBe('완료 조건: 1e-8 이내')
    expect(taskLine(task({ judged: [{ at: '', verdict: 'send-back', note: 'L=48도' }] }))).toBe('보낸 의견: L=48도')
    // 지금 상태 한 줄 (10/30): 완료 조건 대신 보이고, 그 뒤에 온 수정 요청이 먼저다
    expect(taskLine(task({ endCondition: '1e-8 이내', checkpoint: 'L=24 끝남' }))).toBe('지금: L=24 끝남')
    expect(taskLine(task({ checkpoint: 'L=24 끝남', checkpointAt: '2026-10-06 10:00', judged: [{ at: '2026-10-06 11:00', verdict: 'send-back', note: 'L=48도' }] }))).toBe('보낸 의견: L=48도')
    expect(taskLine(task({ checkpoint: 'L=48 시작', checkpointAt: '2026-10-06 12:00', judged: [{ at: '2026-10-06 11:00', verdict: 'send-back', note: 'L=48도' }] }))).toBe('지금: L=48 시작')
    expect(taskLine(task({ state: 'result', endCheck: 'pass' }))).toBe(t('완료 조건 통과', 'Done condition met'))
    expect(taskLine(task({ state: 'done', judged: [{ at: '', verdict: 'approve', seconds: 240 }] }))).toBe(t('해결 · 판단 4분', 'Solved · decided in 4 min'))
  })

  it('판단 목록은 오래 기다린 것부터, 판단할 것만', () => {
    const list = judgeOrder([task({ id: 'new', state: 'result', resultAt: '2026-10-07 10:00' }), task({ id: 'w' }), task({ id: 'old', state: 'proposed', mtime: new Date(2026, 9, 6).getTime() })])
    expect(list.map((t) => t.id)).toEqual(['old', 'new'])
  })

  it('보고서 본문을 두 절로 나누고 안내 주석을 뺀다', () => {
    expect(splitReport('<!-- 안내 -->\n## 요약과 결론\n\n쉬운 말\n\n## 근거\n\n- 방법\n\n## 덧붙임\n\n표')).toEqual({ summary: '쉬운 말', evidence: '- 방법\n\n### 덧붙임\n\n표' })
    expect(splitReport('제목 없는 글')).toEqual({ summary: '제목 없는 글', evidence: '' })
    expect(splitReport('## 요약과 결론\n\n## 근거\n')).toEqual({ summary: '', evidence: '' })
  })

  it('에이전트에게 줄 말은 작업 파일과 규칙 문서를 가리킨다', () => {
    expect(agentPrompt('workbench/tasks/2026-10-07-a.md', '~/code/workbench/docs/agent-delegated-work.md'))
      .toBe('workbench/tasks/2026-10-07-a.md에 적힌 작업을 해 줘. 먼저 이 파일과 규칙 문서 ~/code/workbench/docs/agent-delegated-work.md를 읽고, 결과는 같은 파일에 채워. MCP emergence-workbench가 있으면 task_read로 읽고 결과는 task_report로 써.')
  })
})

describe('내 차례 두 묶음 (11/23)', () => {
  it('splitJudge: 통과한 결과는 확인만, 나머지 판정 대기는 결정 필요, 진행 중은 빠진다', () => {
    const pass = task({ id: 'p', state: 'result', endCheck: 'pass', resultAt: '2026-10-06 12:00' })
    const fail = task({ id: 'f', state: 'result', endCheck: 'fail', resultAt: '2026-10-05 12:00' })
    const prop = task({ id: 'q', state: 'proposed' })
    const res = splitJudge([pass, fail, prop, task({ id: 'w' })])
    expect(res.confirm.map((x) => x.id)).toEqual(['p'])
    expect(res.decide.map((x) => x.id).sort()).toEqual(['f', 'q'])
  })
})

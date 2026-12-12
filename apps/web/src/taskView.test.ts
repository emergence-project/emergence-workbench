import { t } from './i18n'
import { describe, expect, it } from 'vitest'
import type { Task } from './api/tasks'
import { agentPrompt, briefCounts, cardAsks, cardConclusion, durationText, judgeFace, judgeOrder, shortStamp, splitJudge, splitReport, taskLine, taskTiming, weekItems } from './taskView'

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

  it('종결 조건 제안은 결론과 확인 요청을 제안으로 채운다', () => {
    const tk = task({ state: 'proposed', proposal: { endCondition: ['a', 'b'] } })
    expect(cardConclusion(tk)).toBe(t('종결 조건 2개를 제안했습니다: a, b.', 'Proposed 2 completion criteria: a, b.'))
    expect(cardAsks(tk).map((a) => a.q)).toEqual([t('이 종결 조건으로 시작할까요?', 'Start with these completion criteria?')])
    expect(cardAsks(task({ asks: [{ q: '반영할까요?', options: [] }] })).map((a) => a.q)).toEqual(['반영할까요?'])
  })

  it('목록 줄은 지금 무엇을 기다리는지 쓴다', () => {
    expect(taskLine(task({ endCondition: '1e-8 이내' }))).toBe('종결: 1e-8 이내')
    expect(taskLine(task({ judged: [{ at: '', verdict: 'send-back', note: 'L=48도' }] }))).toBe('보낸 의견: L=48도')
    // 지금 상태 한 줄 (10/30): 종결 조건 대신 보이고, 그 뒤에 온 수정 요청이 먼저다
    expect(taskLine(task({ endCondition: '1e-8 이내', checkpoint: 'L=24 끝남' }))).toBe('지금: L=24 끝남')
    expect(taskLine(task({ checkpoint: 'L=24 끝남', checkpointAt: '2026-10-06 10:00', judged: [{ at: '2026-10-06 11:00', verdict: 'send-back', note: 'L=48도' }] }))).toBe('보낸 의견: L=48도')
    expect(taskLine(task({ checkpoint: 'L=48 시작', checkpointAt: '2026-10-06 12:00', judged: [{ at: '2026-10-06 11:00', verdict: 'send-back', note: 'L=48도' }] }))).toBe('지금: L=48 시작')
    expect(taskLine(task({ state: 'result', endCheck: 'pass' }))).toBe(t('종결 조건 통과', 'Criteria met'))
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
      .toBe('workbench/tasks/2026-10-07-a.md에 맡긴 일을 해 줘. 먼저 이 파일과 규칙 문서 ~/code/workbench/docs/agent-delegated-work.md를 읽고, 결과는 같은 파일에 채워. MCP emergence-workbench가 있으면 read_task로 읽고 결과는 report_task로 써.')
  })

  it('한 주 달력: 맡김 · 결과 · 일지 · 마감(기록의 할 일)을 날짜별로, 브리핑 수', () => {
    const tasks = [task({ state: 'result', resultAt: '2026-10-06 12:59' }), task({ id: 'b', created: '2026-10-07 08:00' })]
    const byDay = weekItems(tasks, [
      { date: '2026-10-06', time: '09:00', kind: 'memo', target: '연구', text: '메모 하나', index: 0 },
      // 예전 일지의 할 일 줄은 달력에 올리지 않는다 (정본은 기록)
      { date: '2026-10-05', time: '09:00', kind: 'todo', target: '연구', text: '10/8까지 — 예전 줄', index: 1 },
    ], [{ target: 'project', id: 'c-20261005-0900', text: '10/9까지 — 검토', due: '2026-10-09' }])
    expect(byDay.get('2026-10-08')).toBeUndefined()
    expect(byDay.get('2026-10-05')!.map((x) => [x.mark, x.text])).toEqual([['given', '맡김 · x']])
    expect(byDay.get('2026-10-06')!.map((x) => x.mark)).toEqual(['memo', 'result'])
    expect(byDay.get('2026-10-09')!.map((x) => [x.mark, x.text])).toEqual([['due', '마감 · 검토']])
    expect(briefCounts(tasks, ['2026-10-07', '2026-10-08', '2026-10-09'], byDay)).toMatchObject({ judge: 1, working: 1, due: 1 })

    // 확인만(종결 조건 통과, 물음 없음)은 판단 수에 넣지 않는다 (명세 59)
    const confirmOnly = task({ id: 'c', state: 'result', resultAt: '2026-10-06 13:00', endCheck: 'pass' })
    expect(splitJudge([confirmOnly]).confirm).toHaveLength(1)
    expect(briefCounts([...tasks, confirmOnly], ['2026-10-07'], byDay).judge).toBe(1)
  })
})

describe('내 차례 두 묶음 (11/23)', () => {
  it('splitJudge: 통과한 결과는 확인만, 나머지 판단 대기는 결정 필요, 진행 중은 빠진다', () => {
    const pass = task({ id: 'p', state: 'result', endCheck: 'pass', resultAt: '2026-10-06 12:00' })
    const fail = task({ id: 'f', state: 'result', endCheck: 'fail', resultAt: '2026-10-05 12:00' })
    const prop = task({ id: 'q', state: 'proposed' })
    const res = splitJudge([pass, fail, prop, task({ id: 'w' })])
    expect(res.confirm.map((x) => x.id)).toEqual(['p'])
    expect(res.decide.map((x) => x.id).sort()).toEqual(['f', 'q'])
  })
})

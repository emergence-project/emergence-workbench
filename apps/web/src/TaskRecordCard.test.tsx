import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Task } from './api/tasks'
import { TaskDoneLine, TaskRecordCard, type TaskTurn } from './TaskRecordCard'
import { openAsks, startedNext, taskNow } from './taskView'

const task = (over: Partial<Task> = {}): Task => ({
  id: 'a', file: 'workbench/tasks/a.md', title: '목록 정리', agent: 'claude-code', created: '2026-10-15 09:45', state: 'result', task: '일',
  references: [], asks: [], issues: [], next: [], outputs: [], check: {}, answers: [], judged: [], body: '', hash: 'h', mtime: 0, ...over,
})
const render = (x: Task, turn: TaskTurn = null, titles: Record<string, string> = {}) => renderToStaticMarkup(
  <TaskRecordCard rid="r" task={x} turn={turn} titleOf={(id) => titles[id]} onSaved={() => undefined} reload={() => undefined} onEditProposal={() => undefined} />)

describe('지시 카드 (11/30 안 A: 맡긴 일을 기록 종류 지시로)', () => {
  it('기록 카드와 같은 틀: 종류 「지시」와 무채색 상태 태그', () => {
    const html = render(task({ state: 'working' }))
    expect(html).toContain('class="kcard is-link is-wide record-row task-card"')
    expect(html).toContain('data-kind="task"')
    expect(html).toContain('<span class="kcard-name">지시</span>')
    expect(html).toMatch(/class="tag task-card-state"[^>]*>진행</)
    expect(html).not.toContain('turn-dot')
  })

  it('판단을 기다리면 주황 점, 상단줄 오른쪽에 의견 보내기 · 승인 (12/1 카드 통일: 채운 단추 없음)', () => {
    const html = render(task({ endCondition: '모든 k에서 같다', endCheck: 'fail', conclusion: '하나가 다르다', resultAt: '2026-10-20 23:20' }), 'decide')
    expect(html).toContain('task-card turn')
    expect(html).toContain('class="turn-dot"')
    expect(html).toContain('data-ui="수정 요청"')
    expect(html).toContain('data-ui="승인"')
    expect(html.indexOf('data-ui="수정 요청"')).toBeLessThan(html.indexOf('data-ui="승인"'))
    expect(html).toContain('의견 보내기')
    expect(html).not.toContain('반려')
    expect(html).not.toContain('primary')
    // 행동은 상단줄에: 본문 · 하단줄보다 앞
    expect(html.indexOf('data-ui="승인"')).toBeLessThan(html.indexOf('kcard-body'))
  })

  it('확인만은 옅은 점', () => {
    const html = render(task({ endCheck: 'pass' }), 'confirm')
    expect(html).toContain('turn-dot pale')
    expect(html).not.toContain('task-card turn')
  })

  it('있는 것만: 종결 조건 · 검증 · 결과(보고서 ›, 산출물 수) · 다음', () => {
    const full = render(task({
      endCondition: '모든 k에서 같다', endCheck: 'pass', check: { machine: 'pytest 통과', human: '눈으로 봄' }, conclusion: '같다', resultAt: '2026-10-20 23:20',
      outputs: ['a.py', 'b.py'], next: [{ task: '다음 일', started: 'b' }],
    }), null, { b: '다음 일 제목' })
    for (const x of ['종결 조건', '검증', '종결 조건 통과', '기계 pytest 통과', '사람 눈으로 봄', '결과', '산출물 2', '보고서 ›', '다음', '다음 일 제목 ›']) expect(full).toContain(x)
    const bare = render(task({ state: 'working' }))
    for (const x of ['<dl', '검증', '결과']) expect(bare).not.toContain(x)
    // 결과가 없으면 보고서 링크는 아랫줄에
    expect(bare).toContain('보고서 ›')
  })

  it('종결 조건 제안은 제안한 조건과 고쳐서 승인', () => {
    const html = render(task({ state: 'proposed', proposal: { endCondition: ['하나', '둘'], reason: '까닭 글' } }), 'decide')
    expect(html).toContain('종결 조건 제안')
    expect(html).toContain('<li>하나</li>')
    // 고쳐서 승인은 ⋯ 안 (닫힌 메뉴는 그리지 않는다): 겉에는 의견 보내기 · 승인만
    expect(html).not.toContain('data-ui="고쳐서 승인"')
    expect(html).toContain('data-ui="더 보기 메뉴"')
  })

  it('하단줄: 맡은 에이전트는 로고 + 이름', () => {
    const html = render(task({ state: 'working' }))
    expect(html).toMatch(/class="kcard-bot">.*class="name-tag"[^>]*><svg class="ag-logo cc"/)
    expect(html).toContain('Claude Code')
  })

  it('진행 중 · 멈춘 지시에도 ⋯ 메뉴가 있다 (명세 59). 끝난 지시는 없다', () => {
    expect(render(task({ state: 'working' }))).toContain('data-ui="더 보기 메뉴"')
    expect(render(task({ state: 'paused' }))).toContain('data-ui="더 보기 메뉴"')
    // 판단 단추는 판단할 지시에만
    expect(render(task({ state: 'working' }))).not.toContain('data-ui="승인"')
    expect(render(task({ state: 'stopped' }))).not.toContain('data-ui="더 보기 메뉴"')
    expect(render(task({ state: 'done' }))).not.toContain('data-ui="더 보기 메뉴"')
  })

  it('주제는 id 대신 이름으로, 누르면 그 주제 (명세 59)', () => {
    const html = renderToStaticMarkup(<TaskRecordCard rid="r" task={task({ state: 'working', topic: 't1' })} turn={null} titleOf={() => undefined} topicOf={(id) => (id === 't1' ? '보존량' : undefined)}
      onSaved={() => undefined} reload={() => undefined} onEditProposal={() => undefined} />)
    expect(html).toMatch(/data-ui="지시 주제"[^>]*>보존량</)
    expect(html).not.toContain('>t1<')
    // 이름을 모르면 id
    expect(render(task({ state: 'working', topic: 't1' }))).toMatch(/data-ui="지시 주제"[^>]*>t1</)
  })

  it('읽기 전용 작업 (명세 105): 태그와 주의 글 · 오류 위치만 보이고 쓰기 단추가 없다', () => {
    const readOnly = { reason: 'format' as const, errors: [{ file: 'workbench/tasks/a.md', code: 'format' as const, line: 2, message: 'format: 2 — 이 앱이 모르는 작업 형식입니다.' }] }
    // state는 자리만 채운 값이다: 판단할 상태가 와도 읽기 전용이 먼저다
    for (const state of ['stopped', 'result', 'working'] as const) {
      const html = render(task({ state, readOnly }), 'decide')
      expect(html).toContain('읽기 전용')
      expect(html).toContain('data-ui="읽기 전용 작업"')
      expect(html).toContain('workbench/tasks/a.md:2')
      expect(html).toContain('format: 2 — 이 앱이 모르는 작업 형식입니다.')
      for (const ui of ['승인', '수정 요청', '고치기·지우기', '지시 폐기', '지시 멈춤']) expect(html).not.toContain(`data-ui="${ui}"`)
      expect(html).not.toContain('aria-haspopup')
    }
    const invalid = render(task({ readOnly: { reason: 'invalid', errors: [{ file: 'workbench/tasks/a.md', code: 'yaml', line: 5, column: 12, message: 'YAML 오류' }] } }))
    expect(invalid).toContain('workbench/tasks/a.md:5:12')
    expect(invalid).toContain('머리말에 오류')
  })

  it('끝난 지시는 한 줄 카드로 접혀 있다', () => {
    const html = renderToStaticMarkup(<TaskDoneLine task={task({ state: 'done' })}><span>카드</span></TaskDoneLine>)
    expect(html).toContain('class="kcard is-link is-line record-line"')
    expect(html).not.toContain('카드</span>')
  })
})

describe('지시 카드의 값', () => {
  it('지금: 진행 · 멈춤에서만, 그 뒤로 새 소식이 없는 반려가 먼저', () => {
    expect(taskNow(task({ state: 'working', checkpoint: '둘째 절' }))).toBe('둘째 절')
    expect(taskNow(task({ state: 'working', judged: [{ at: '2026-10-21 10:00', verdict: 'send-back', note: '다시' }] }))).toBe('보낸 의견: 다시')
    expect(taskNow(task({ state: 'working', checkpoint: '고침', checkpointAt: '2026-10-21 11:00', judged: [{ at: '2026-10-21 10:00', verdict: 'send-back', note: '다시' }] }))).toBe('고침')
    expect(taskNow(task({ state: 'result', checkpoint: '남은 글' }))).toBeNull()
  })
  it('다음: 시작한 일만, 답한 물음은 빼고', () => {
    expect(startedNext(task({ next: [{ task: 'x' }, { task: 'y', started: 'b' }] }))).toEqual(['b'])
    expect(openAsks(task({ asks: [{ q: '하나', options: [] }, { q: '둘', options: [] }], answers: [{ n: 1, answer: '예', at: '' }] })).map((a) => a.q)).toEqual(['둘'])
  })
})

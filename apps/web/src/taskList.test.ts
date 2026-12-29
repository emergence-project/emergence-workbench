import { describe, expect, it } from 'vitest'
import { matchTask, sortTaskList, taskListRow, taskTurnCount } from './taskList'
import { brokenTask, oldTask, v2Task } from './taskListFixture'

const tasks = [
  brokenTask('broken', 900),
  v2Task('closed', { top: 'closed', note: 'pause' }, 800),
  v2Task('done', { top: 'done' }, 10),
  v2Task('held', { top: 'held', note: 'paused-claims' }, 700),
  v2Task('agent', { top: 'agent', note: 'first-report' }, 600, {}, 'chat-1'),
  v2Task('confirm', { top: 'confirm', reasons: [{ kind: 'plan-confirm', count: 1 }] }, 500),
  v2Task('undelivered', { top: 'undelivered', reasons: [{ kind: 'undelivered', count: 1 }] }, 400),
  v2Task('judge-old', { top: 'judge', reasons: [{ kind: 'judge', count: 12 }] }, 100),
  v2Task('judge-new', { top: 'judge', reasons: [{ kind: 'judge', count: 2 }], cautions: [{ kind: 'mark-unable', claims: ['C-01', 'C-02'] }, { kind: 'mark-unable', claims: ['C-02'] }] }, 300, { topic: 't1' }),
  v2Task('recheck', { top: 'recheck', reasons: [{ kind: 'recheck', count: 1 }, { kind: 'judge', count: 2 }] }, 50),
]
const rows = tasks.map(taskListRow)
const ids = (list: typeof rows) => list.map((r) => r.task.id)
const row = (id: string) => rows.find((r) => r.task.id === id)!

describe('작업 목록의 정렬 (명세 108 C3, 명세 102 절 7)', () => {
  it('내 차례 넷 → 에이전트 차례 → 멈춘 주장, 같은 상태 안은 최근 고친 순. 끝남 · 닫음과 손상은 따로', () => {
    const p = sortTaskList(rows)
    expect(ids(p.open)).toEqual(['recheck', 'judge-new', 'judge-old', 'undelivered', 'confirm', 'agent', 'held'])
    expect(ids(p.closed)).toEqual(['done', 'closed'])
    expect(ids(p.broken)).toEqual(['broken'])
  })
  it('정렬을 바꿔도 끝남 · 닫음과 손상은 제자리다', () => {
    const p = sortTaskList(rows, 'mtime', -1)
    expect(ids(p.open)).toEqual(['held', 'agent', 'confirm', 'undelivered', 'judge-new', 'judge-old', 'recheck'])
    expect(ids(p.closed)).toEqual(['closed', 'done'])
    expect(ids(p.broken)).toEqual(['broken'])
  })
})

describe('작업 목록의 상태 글 · 내 차례', () => {
  it('내 차례는 작업 단위로 세고, 작업마다 주장 수를 붙인다 (주장 12개여도 작업 하나)', () => {
    expect(taskTurnCount(rows)).toBe(5)
    expect(row('recheck').text).toBe('재확인 필요 1 · 판정 대기 2')
    expect(row('judge-old').text).toBe('판정 대기 12')
  })
  it('차례가 아닌 작업은 덧말을 붙인다', () => {
    expect(row('agent').text).toBe('에이전트 차례 · 첫 보고 대기')
    expect(row('held').text).toBe('멈춘 주장 있음')
    expect(row('closed').text).toBe('닫음 · 멈춤')
    expect(row('broken').turn).toBeNull()
  })
  it('맡은 대화도 첫 보고도 없으면 「시작 전」이다 (12/26). 자리와 차례는 그대로다', () => {
    const r = taskListRow(v2Task('new', { top: 'agent', note: 'first-report' }, 1))
    expect(r).toMatchObject({ text: '시작 전', state: 'agent', dot: 'stopped', turn: null })
    expect(taskListRow(v2Task('again', { top: 'agent', note: 'rereport' }, 1)).text).toBe('에이전트 차례 · 재보고 대기')
  })
  it('주의는 주장마다 한 번만 세고 차례로 세지 않는다', () => {
    expect(row('judge-new').cautions).toBe(2)
    expect(taskListRow(v2Task('x', { top: 'agent', cautions: [{ kind: 'mark-unable', claims: ['C-01'] }] }, 1)).turn).toBeNull()
  })
  it('옛 형식은 지금 taskTurn 그대로: 제안 · 결과는 내 차례, 완료 조건을 통과해 승인만 남으면 확인만', () => {
    const old = [oldTask('p', 'proposed', 1), oldTask('r', 'result', 2), oldTask('c', 'result', 3, { endCheck: 'pass' }), oldTask('w', 'working', 4), oldTask('z', 'paused', 5), oldTask('d', 'done', 6), oldTask('s', 'stopped', 7)].map(taskListRow)
    expect(old.map((r) => r.turn)).toEqual(['mine', 'mine', 'confirm', null, null, null, null])
    expect(taskTurnCount(old)).toBe(2)
    const p = sortTaskList(old)
    expect(ids(p.open)).toEqual(['r', 'c', 'p', 'w', 'z'])
    expect(ids(p.closed)).toEqual(['d', 's'])
  })
})

describe('작업 목록의 거르기', () => {
  it('내 차례 · 상태 · 주제', () => {
    expect(ids(rows.filter((r) => matchTask(r, 'turn')))).toEqual(['confirm', 'undelivered', 'judge-old', 'judge-new', 'recheck'])
    expect(ids(rows.filter((r) => matchTask(r, 'closed')))).toEqual(['closed'])
    expect(ids(rows.filter((r) => matchTask(r, 'topic:t1')))).toEqual(['judge-new'])
  })
})

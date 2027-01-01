// 연구 흐름 (명세 180 C8): 같은 기록이면 같은 화면, 적힌 근거만 관계, 120건에서도 모든 시도가 점으로 보인다
import type { Attempt, TaskAttempts } from '@rw/core/contract/taskAttempts'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TaskFlow } from './TaskFlow'
import { dotAt, drawn, flowRuns, stepsAway, type FlowStep } from './attemptLinks'

const step = (n: number, method: string, ...uses: number[]): FlowStep => ({ id: `A${n}`, title: `${n}번째로 해 본 것`, method, uses: uses.map((u) => `A${u}`) })
const SOME = [step(1, '가'), step(2, '가', 1), step(3, '나', 2), step(4, '나', 1, 3), step(5, '가', 2, 4), step(6, '가')]

describe('관계의 규칙', () => {
  it('이어진 같은 방법을 묶고, 떠났던 방법으로 돌아온 곳을 안다', () => {
    expect(flowRuns(SOME)).toEqual([{ method: '가', from: 0, to: 1, back: false }, { method: '나', from: 2, to: 3, back: false }, { method: '가', from: 4, to: 5, back: true }])
  })
  it('고른 시도에서 두 단계까지만 센다. 두 길로 이어지면 가까운 쪽이고, 적지 않은 시도는 관계가 없다', () => {
    expect(Object.fromEntries(stepsAway(SOME, 'A5'))).toEqual({ A5: 0, A2: -1, A4: -1, A1: -2, A3: -2 })
    expect(Object.fromEntries(stepsAway(SOME, 'A1'))).toEqual({ A1: 0, A2: 1, A4: 1, A3: 2, A5: 2 })
    expect(Object.fromEntries(stepsAway(SOME, 'A6'))).toEqual({ A6: 0 })
  })
  it('없는 번호와 서로 가리키는 기록에서도 멈추고, 없는 시도를 만들지 않는다', () => {
    expect([...stepsAway([step(1, '가', 99, 2), step(2, '가', 1)], 'A1').keys()]).toEqual(['A1', 'A2'])
  })
  it('선은 바로 옆 칸 사이뿐이다', () => {
    const away = stepsAway(SOME, 'A5')
    expect(drawn(away, 'A4', 'A5')).toBe(true)
    expect(drawn(away, 'A3', 'A4')).toBe(true)
    expect(drawn(away, 'A2', 'A4')).toBe(false)
    expect(drawn(away, 'A6', 'A5')).toBe(false)
  })
  it('점은 시작한 차례로 놓이고 칸 안에 든다', () => {
    const at = Array.from({ length: 120 }, (_, i) => dotAt(i, 120))
    expect(at).toEqual([...at].sort((a, b) => a - b))
    expect([at[0], at.at(-1), dotAt(0, 1)]).toEqual([2, 98, 50])
  })
})

const attempt = (n: number, more: Partial<Attempt> = {}): Attempt => ({ id: `A${n}`, title: `시도 ${n}`, method: '격자', uses: [], fixes: [], start: { kind: 'start', format: 1, id: `A${n}`, at: '2027-01-01 09:00', title: `시도 ${n}`, method: '격자', why: `까닭 ${n}`, uses: [] }, ...more })
const ended = (n: number, more: Partial<Attempt> = {}) => attempt(n, { end: { kind: 'end', format: 1, of: `A${n}`, at: '2027-01-01 10:00', outcome: 'support', result: `결과 ${n}`, runs: ['R1'], outputs: ['o1'] }, ...more })
const draw = (attempts: Attempt[], sel: string, o: { width?: number; closed?: boolean; skipped?: number } = {}) => renderToStaticMarkup(
  <TaskFlow data={{ attempts, duplicates: [], skipped: o.skipped ?? 0 }} sel={sel} closed={!!o.closed} width={o.width ?? 1100} onPick={() => {}} onRun={() => {}} onOutput={() => {}} outputName={() => '그림.svg'} />)
const order = (h: string, words: string[]) => { const at = words.map((x) => h.indexOf(x)); expect(at.every((x) => x >= 0), at.join()).toBe(true); expect(at).toEqual([...at].sort((a, b) => a - b)) }

describe('화면', () => {
  const FIVE = [ended(1), ended(2, { uses: ['A1'] }), ended(3, { uses: ['A2'] }), ended(4, { uses: ['A3'] }), attempt(5, { uses: ['A4', 'A3'] })]
  it('다섯 칸: 두 단계 앞부터 두 단계 뒤까지 차례로, 가운데에 기록을 모두 적는다', () => {
    const chain = [...FIVE.slice(0, 4), attempt(5, { uses: ['A4'] })], h = draw(chain, 'A3')
    order(h.slice(h.indexOf('data-ui="흐름 칸"')), ['근거의 근거 1', 'data-ui-item="A1"', '쓴 근거 1', 'data-ui-item="A2"', '고른 시도</h3>', '까닭 3', '결과 3', '>R1<', '그림.svg', '다음으로 1', 'data-ui-item="A4"', '그다음 1', 'data-ui-item="A5"'])
    for (const x of ['<dt>예상</dt>', '<dt>배운 것</dt>']) expect(h).not.toContain(x)
  })
  it('선으로 잇지 못하는 근거는 카드에 글로 적는다', () => {
    expect(draw(FIVE, 'A3')).toContain('#4도 근거로 씀')
  })
  it('비어 있는 바깥 칸은 없고, 비어 있는 옆 칸은 까닭을 말한다', () => {
    const h = draw([ended(1), attempt(2)], 'A2')
    for (const x of ['근거의 근거', '그다음']) expect(h).not.toContain(x)
    expect(h).toContain('적어 둔 근거가 없습니다')
    expect(h).toContain('아직 이어진 시도가 없습니다')
  })
  it('좁으면 바깥 칸을 접고, 지금 시도가 아니면 돌아가는 단추가 있다', () => {
    const h = draw(FIVE, 'A3', { width: 390 })
    expect(h).toContain('근거의 근거 1건 보기')
    expect(h).toContain('진행 중 보기')
    expect(draw(FIVE, 'A5')).not.toContain('진행 중 보기')
  })
  it('120건도 모두 점으로 있고, 고른 것과 이어진 것만 또렷하다. 카드는 칸마다 넷까지 먼저 보인다', () => {
    const many = Array.from({ length: 120 }, (_, i) => ended(i + 1, { uses: i >= 60 && i < 70 ? ['A50'] : [], method: ['격자', '표본'][i % 2]! })), h = draw(many, 'A50')
    expect(h.match(/data-ui="시도 점"/g)).toHaveLength(120)
    expect(h.match(/class="tf-dot d1/g)).toHaveLength(10)
    expect(h.match(/data-ui="시도 칸"/g)).toHaveLength(4)
    expect(h).toContain('6건 더 보기')
  })
  it('닫은 작업에 끝이 없는 시도는 「진행 중」이 아니고, 읽지 못한 줄은 수로 알린다', () => {
    expect(draw([attempt(1)], 'A1')).toContain('진행 중')
    const h = draw([attempt(1)], 'A1', { closed: true, skipped: 2 })
    expect(h).not.toContain('진행')
    expect(h).toContain('결과 없음')
    expect(h).toContain('읽지 못한 기록 2줄')
  })
})

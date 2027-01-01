// 연구 흐름 (명세 180 C8): 같은 기록이면 같은 그림, 적힌 근거만 선, 선이 다른 시도를 지나지 않음, 120건에서도 폭 안
import type { Attempt, TaskAttempts } from '@rw/core/contract/taskAttempts'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TaskFlow } from './TaskFlow'
import { drawFlow, flowRuns, shownSteps, type FlowStep } from './attemptPicture'

const step = (n: number, method: string, ...uses: number[]): FlowStep => ({ id: `A${n}`, title: `${n}번째로 해 본 것`, method, uses: uses.map((u) => `A${u}`) })
const SOME = [step(1, '가'), step(2, '가', 1), step(3, '나', 2), step(4, '나', 1, 3), step(5, '가', 2, 4), step(6, '가')]
const MANY = Array.from({ length: 120 }, (_, i) => step(i + 1, ['격자', '표본', '증명'][Math.floor(i / 17) % 3]!, ...[i, i > 9 ? i - 8 : 0, i > 40 && i % 5 === 0 ? i - 33 : 0].filter((u) => u > 0)))

/** 선의 꺾이는 점들 */
const points = (d: string) => [...d.replace(/V(-?[\d.]+)/g, (_, y: string) => `L${/M(-?[\d.]+)/.exec(d)![1]} ${y}`).matchAll(/[ML ]?(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const)

describe('그림의 규칙', () => {
  it('이어진 같은 방법을 묶고, 떠났던 방법으로 돌아온 곳을 안다', () => {
    expect(flowRuns(SOME)).toEqual([{ method: '가', from: 0, to: 1, back: false }, { method: '나', from: 2, to: 3, back: false }, { method: '가', from: 4, to: 5, back: true }])
  })
  it('적힌 근거만 선이 된다. 적지 않은 시도에는 선이 없고, 없는 번호는 건너뛴다', () => {
    const pic = drawFlow([...SOME, { ...step(7, '가'), uses: ['A99'] }], 'A5', 1100)
    expect(pic.lines.map((l) => `${l.from}-${l.to}`).sort()).toEqual(['A1-A2', 'A1-A4', 'A2-A3', 'A2-A5', 'A3-A4', 'A4-A5'])
  })
  it.each([390, 800, 1100])('같은 기록이면 같은 그림이고, 120건도 %ipx에서 읽힌다', (w) => {
    const pic = drawFlow(MANY, 'A80', w)
    expect(drawFlow(MANY, 'A80', w)).toEqual(pic)
    // 방법을 여러 번 오가면 좁은 창에서는 그림 안에서 조금 옆으로 민다
    expect(pic.w).toBeLessThanOrEqual(w === 800 ? 900 : w)
    expect(pic.boxes.some((b) => b.to === undefined && MANY[b.i]!.id === 'A80')).toBe(true)
    // 묶은 것까지 세면 빠진 시도가 없다
    expect(pic.boxes.reduce((n, b) => n + (b.to === undefined ? 1 : b.to - b.i + 1), 0)).toBe(120)
  })
  it.each([800, 1100])('%ipx: 선은 오른쪽에서 나가 왼쪽으로 들어오고 다른 칸을 지나지 않는다', (w) => {
    for (const [list, sel] of [[SOME, 'A5'], [MANY, 'A80'], [MANY, 'A120']] as const) {
      const pic = drawFlow(list, sel, w), box = (id: string) => pic.boxes.find((b) => b.to === undefined && list[b.i]!.id === id)!
      expect(pic.lines.length).toBeGreaterThan(0)
      for (const l of pic.lines) {
        const p = points(l.d), a = box(l.from), b = box(l.to)
        expect(p[0]![0]).toBeCloseTo(a.x + a.w)
        expect(p.at(-1)![0]).toBeCloseTo(b.x - 1)
        for (let i = 1; i < p.length; i++) for (const q of pic.boxes) {
          const [x1, y1] = p[i - 1]!, [x2, y2] = p[i]!
          const through = Math.max(x1, x2) > q.x + 1 && Math.min(x1, x2) < q.x + q.w - 1 && Math.max(y1, y2) > q.y + 1 && Math.min(y1, y2) < q.y + q.h - 1
          expect(through, `${l.from}-${l.to}`).toBe(false)
        }
      }
    }
  })
  it('고른 시도와 그 근거를 먼저 이름으로 보인다', () => {
    const shown = shownSteps(MANY, 'A51', 800)
    for (const id of ['A51', ...MANY[50]!.uses]) expect(shown.has(MANY.findIndex((s) => s.id === id))).toBe(true)
  })
})

const attempt = (n: number, more: Partial<Attempt> = {}): Attempt => ({ id: `A${n}`, title: `시도 ${n}`, method: '격자', uses: [], fixes: [], start: { kind: 'start', format: 1, id: `A${n}`, at: '2027-01-01 09:00', title: `시도 ${n}`, method: '격자', why: `까닭 ${n}`, uses: [] }, ...more })
const ended = (n: number, more: Partial<Attempt> = {}) => attempt(n, { end: { kind: 'end', format: 1, of: `A${n}`, at: '2027-01-01 10:00', outcome: 'support', result: `결과 ${n}`, runs: ['R1'], outputs: ['o1'] }, ...more })
const draw = (attempts: Attempt[], sel: string, o: { first?: 'all' | 'one'; closed?: boolean; skipped?: number } = {}) => renderToStaticMarkup(
  <TaskFlow data={{ attempts, duplicates: [], skipped: o.skipped ?? 0 } as TaskAttempts} sel={sel} closed={!!o.closed} first={o.first} onPick={() => {}} onRun={() => {}} onOutput={() => {}} outputName={() => '그림.svg'} />)

describe('화면', () => {
  it('전체: 고른 시도의 기록을 아래에 적고, 없는 칸은 줄도 없다. 적지 않은 근거는 없다고 말한다', () => {
    const h = draw([ended(1), attempt(2)], 'A1', { first: 'all' })
    for (const x of ['까닭 1', '결과 1', '>R1<', '그림.svg', '적어 둔 근거가 없습니다']) expect(h).toContain(x)
    for (const x of ['<dt>예상</dt>', '<dt>배운 것</dt>', '<dt>다음으로</dt>']) expect(h).not.toContain(x)
  })
  it('집중: 쓴 근거 · 이 시도 · 다음으로의 세 칸', () => {
    const h = draw([ended(1), ended(2, { uses: ['A1'] }), attempt(3, { uses: ['A2'] })], 'A2', { first: 'one' })
    const at = ['쓴 근거', 'data-ui-item="A1"', '이 시도', 'data-ui="고른 시도"', '다음으로', 'data-ui-item="A3"'].map((x) => h.indexOf(x))
    expect(at).toEqual([...at].sort((a, b) => a - b))
    expect(at[0]).toBeGreaterThan(0)
  })
  it('닫은 작업에 끝이 없는 시도는 「진행 중」이 아니고, 읽지 못한 줄은 수로 알린다', () => {
    expect(draw([attempt(1)], 'A1')).toContain('진행 중')
    const h = draw([attempt(1)], 'A1', { closed: true, skipped: 2 })
    expect(h).not.toContain('진행')
    expect(h).toContain('결과 없음')
    expect(h).toContain('읽지 못한 기록 2줄')
  })
})

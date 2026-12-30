// 서버 다시 시작의 기다림: 20분 상한과 줄 세우기 판단 (11/29 결정 12)
import { describe, expect, it } from 'vitest'
import { RESTART_HOLD_MS, RestartHold } from './restartHold.js'

const T0 = Date.parse('2026-11-29T10:00:00Z')
const MIN = 60_000

describe('다시 시작 기다림', () => {
  it('상한은 20분이다', () => expect(RESTART_HOLD_MS).toBe(20 * MIN))

  it('기다리기 전에는 줄을 세우지 않고, 기다리는 동안에는 새 차례를 줄 세운다', () => {
    const h = new RestartHold()
    expect(h.active).toBe(false)
    expect(h.view()).toBeUndefined()
    h.begin(T0)
    expect(h.active).toBe(true)
    h.end()
    expect(h.active).toBe(false)
  })

  it('상한 전에는 도는 차례와 뒤에서 도는 명령을 모두 기다리고, 20분이 지나면 차례는 더 기다리지 않는다', () => {
    const h = new RestartHold()
    h.begin(T0)
    expect(h.holds({ running: 2, background: 1 }, T0 + 19 * MIN)).toBe(3)
    expect(h.due(T0 + 19 * MIN)).toBe(false)
    expect(h.due(T0 + 20 * MIN)).toBe(true)
    // 뒤에서 도는 명령은 기본으로 더 기다린다 (다시 켜면 결과를 잃는다)
    expect(h.holds({ running: 2, background: 1 }, T0 + 20 * MIN)).toBe(1)
    expect(h.holds({ running: 2, background: 0 }, T0 + 20 * MIN)).toBe(0)
  })

  it('상한이 되었을 때 차례 안에서 명령(시험 등)이 도는 중이면 그 명령이 끝날 때까지 10분까지만 더 기다리고, 그동안 새 차례는 줄을 선다', () => {
    const h = new RestartHold()
    h.begin(T0)
    // 상한 전에는 두 번 세지 않는다
    expect(h.holds({ running: 2, background: 0, command: 1 }, T0 + 19 * MIN)).toBe(2)
    expect(h.holds({ running: 2, background: 0, command: 1 }, T0 + 20 * MIN)).toBe(1)
    expect(h.queues(T0 + 20 * MIN)).toBe(true)
    expect(h.deadline()).toBe(new Date(T0 + 30 * MIN).toISOString())
    // 명령이 끝나면 차례가 남아 있어도 다시 시작한다
    expect(h.holds({ running: 2, background: 0, command: 0 }, T0 + 21 * MIN)).toBe(0)
    // 끝나지 않는 명령은 30분에 끊는다
    expect(h.holds({ running: 1, background: 0, command: 1 }, T0 + 30 * MIN)).toBe(0)
    // 뒤에서 도는 계산도 기다리면 언제 끝날지 모르니 줄 세우지 않는다
    expect(h.holds({ running: 1, background: 1, command: 1 }, T0 + 22 * MIN)).toBe(2)
    expect(h.queues(T0 + 22 * MIN)).toBe(false)
  })

  it('뒤에서 도는 명령도 끊기로 하면 상한 뒤에는 아무것도 기다리지 않는다', () => {
    const h = new RestartHold(RESTART_HOLD_MS, 'cut')
    h.begin(T0)
    expect(h.holds({ running: 1, background: 2 }, T0 + MIN)).toBe(3)
    expect(h.holds({ running: 1, background: 2 }, T0 + 21 * MIN)).toBe(0)
  })

  it('다시 기다리기 시작해도 상한은 처음부터 센다 (대화가 번갈아 돌아도 미뤄지지 않게)', () => {
    const h = new RestartHold()
    h.begin(T0)
    h.begin(T0 + 15 * MIN)
    expect(h.due(T0 + 20 * MIN)).toBe(true)
    expect(h.view()?.since).toBe(new Date(T0).toISOString())
  })

  it('준비가 잠깐 풀렸다가(새 커밋) 상한 안에 다시 준비되면 기다린 시간을 이어 센다. 멈춘 동안에는 줄을 세우지도 세지도 않는다', () => {
    const h = new RestartHold()
    h.begin(T0)
    h.pause(T0 + 12 * MIN)
    expect(h.active).toBe(false)
    expect(h.queues(T0 + 12 * MIN)).toBe(false)
    expect(h.view()).toBeUndefined()
    h.begin(T0 + 15 * MIN)
    // 12분 기다렸으니 8분 남음: 멈춘 3분은 세지 않는다
    expect(h.view()?.since).toBe(new Date(T0 + 3 * MIN).toISOString())
    expect(h.due(T0 + 22 * MIN)).toBe(false)
    expect(h.due(T0 + 23 * MIN)).toBe(true)
  })

  it('멈춘 사이 시작한 차례는 다시 준비돼도 바로 끊기지 않는다 (#818 검토: 10분 기다림 → 멈춤 → 29분에 다시 준비)', () => {
    const h = new RestartHold()
    h.begin(T0)
    h.pause(T0 + 10 * MIN)
    h.begin(T0 + 29 * MIN)
    expect(h.due(T0 + 29 * MIN)).toBe(false)
    expect(h.queues(T0 + 29 * MIN)).toBe(true)
    expect(h.due(T0 + 39 * MIN)).toBe(true)
  })

  it('멈춘 뒤 상한보다 오래 지나 다시 준비되면 새로 센다. end는 기억한 시각도 지운다', () => {
    const h = new RestartHold()
    h.begin(T0)
    h.pause(T0 + 5 * MIN)
    h.begin(T0 + 26 * MIN)
    expect(h.view()?.since).toBe(new Date(T0 + 26 * MIN).toISOString())
    h.pause(T0 + 27 * MIN)
    h.end()
    h.begin(T0 + 28 * MIN)
    expect(h.view()?.since).toBe(new Date(T0 + 28 * MIN).toISOString())
  })

  it('기기 관리의 줄과 창의 「늦어도」: 마지막으로 센 대화 수, 기다리기 시작한 때, 상한이 되는 때. 기다림이 끝나면 없다', () => {
    const h = new RestartHold()
    // 기다리기 전에 세는 것은 적지 않는다
    expect(h.holds({ running: 3, background: 0 }, T0)).toBe(3)
    expect(h.view()).toBeUndefined()
    expect(h.deadline()).toBeUndefined()
    h.begin(T0)
    h.holds({ running: 3, background: 0 }, T0)
    h.holds({ running: 2, background: 0, asking: 4 }, T0 + 5 * MIN)
    expect(h.view()).toEqual({ chats: 2, since: new Date(T0).toISOString() })
    expect(h.deadline()).toBe(new Date(T0 + 20 * MIN).toISOString())
    h.end()
    expect(h.view()).toBeUndefined()
    // 다음 기다림은 새로 센다
    h.begin(T0 + 30 * MIN)
    expect(h.view()).toEqual({ chats: 0, since: new Date(T0 + 30 * MIN).toISOString() })
  })

  it('줄 세우기는 길어야 상한만큼이다: 상한이 지나 계산만 기다리는 동안에는 줄 세우지 않고, 다시 시작을 건 뒤에는 끝날 때까지 줄을 쥔다', () => {
    const h = new RestartHold()
    expect(h.queues(T0)).toBe(false)
    h.begin(T0)
    expect(h.queues(T0 + 19 * MIN)).toBe(true)
    expect(h.queues(T0 + 20 * MIN)).toBe(false)
    expect(h.active).toBe(true)
    h.closing()
    expect(h.queues(T0 + 21 * MIN)).toBe(true)
    h.end()
    expect(h.queues(T0 + 21 * MIN)).toBe(false)
    expect(h.active).toBe(false)
    // 기다림 없이 바로 다시 시작해도(「지금 다시 시작」) 프로세스가 끝날 때까지 줄을 쥔다
    h.closing()
    expect(h.queues(T0)).toBe(true)
    expect(h.view()).toBeUndefined()
  })

  it('도는 앱 도구는 상한 뒤에도 명령처럼 10분까지 더 기다린다 (명세 162 C16)', () => {
    const h = new RestartHold(), tool = { running: 0, background: 0, command: 0, tools: 1 }
    h.begin(T0)
    expect(h.holds(tool, T0 + MIN)).toBe(1)
    expect(h.holds(tool, T0 + 25 * MIN)).toBe(1)
    expect(h.holds(tool, T0 + 30 * MIN)).toBe(0)
  })

  it('백그라운드 실행기를 켰으면 기다리는 동안 새 차례를 줄 세우지 않고, 다시 시작을 건 뒤에만 세운다 (명세 162 C5)', () => {
    const h = new RestartHold()
    expect(h.holding(true)).toBe(false)
    h.begin()
    expect(h.holding()).toBe(true)
    expect(h.holding(true)).toBe(false)
    h.closing()
    expect(h.holding(true)).toBe('closing')
  })
})

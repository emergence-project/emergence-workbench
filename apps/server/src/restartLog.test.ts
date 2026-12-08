import { describe, expect, it } from 'vitest'
import { restartLog, stamp } from './restartLog.js'

describe('restartLog', () => {
  const at = new Date(2026, 11, 4, 13, 5, 9)

  it('미룸은 까닭이 바뀔 때만 시각과 함께 한 줄 적는다', () => {
    const lines: string[] = []
    const r = restartLog((l) => lines.push(l), () => at)
    r.deferred('auto', '열린 창이 있음')
    r.deferred('auto', '열린 창이 있음')
    r.deferred('screen', '일하는 대화 1개')
    r.deferred('auto', '최근 쓰기 요청이 있음')
    expect(lines).toEqual([
      '2026-12-04 13:05:09 app restart: 미룸 (자동 업데이트) — 열린 창이 있음',
      '2026-12-04 13:05:09 app restart: 미룸 (화면) — 일하는 대화 1개',
      '2026-12-04 13:05:09 app restart: 미룸 (자동 업데이트) — 최근 쓰기 요청이 있음',
    ])
  })

  it('clear 뒤에는 같은 까닭도 다시 적고, event는 그때마다 적는다', () => {
    const lines: string[] = []
    const r = restartLog((l) => lines.push(l), () => at)
    r.deferred('auto', 'x')
    r.clear()
    r.deferred('auto', 'x')
    r.event('다시 시작')
    r.event('다시 시작')
    expect(lines).toHaveLength(4)
  })

  it('stamp는 맥의 시간대로 적는다', () => {
    expect(stamp(at)).toBe('2026-12-04 13:05:09')
  })
})

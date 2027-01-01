import { expect, it, vi } from 'vitest'
import { joinWords, record } from './record'

it('joins overlap only at the boundary and keeps measurements', () => {
  expect(joinWords('주파수 6.5 MHz', '6.5 MHz 다음 값')).toBe('주파수 6.5 MHz 다음 값')
  expect(joinWords('첫 구간 Laser.', 'laser detuning')).toBe('첫 구간 Laser. detuning')
  expect(joinWords('첫 번째', '두 번째')).toBe('첫 번째 두 번째')
  expect(joinWords('마지막', '')).toBe('마지막')
})
it('cancels before requesting permission and ignores late stop', async () => {
  vi.stubGlobal('window', { clearInterval })
  const show = vi.fn()
  try {
    const session = record(show, vi.fn())
    session.cancel()
    await session.stop()
    expect(show).not.toHaveBeenCalled()
  } finally { vi.unstubAllGlobals() }
})

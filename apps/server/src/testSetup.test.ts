// 서버 시험의 공통 준비 (testSetup.ts)
import { expect, it, vi } from 'vitest'

it('vi.waitFor는 한도를 주지 않으면 vitest의 기본 1초보다 오래 기다린다', async () => {
  const from = Date.now()
  await vi.waitFor(() => expect(Date.now() - from).toBeGreaterThan(1300))
})

it('vi.waitFor에 준 한도는 그대로 쓴다', async () => {
  for (const o of [60, { timeout: 60, interval: 10 }]) {
    const from = Date.now()
    await expect(vi.waitFor(() => { throw new Error('아직') }, o)).rejects.toThrow('아직')
    expect(Date.now() - from).toBeLessThan(5000)
  }
})

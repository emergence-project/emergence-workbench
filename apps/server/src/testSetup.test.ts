// 서버 시험의 공통 준비 (testSetup.ts)
import { expect, it, vi } from 'vitest'

it('vi.waitFor는 한도를 주지 않으면 vitest의 기본 1초보다 오래 기다린다', async () => {
  const from = Date.now()
  await vi.waitFor(() => expect(Date.now() - from).toBeGreaterThan(1300))
})

it('vi.waitFor가 한도를 넘으면 확인한 횟수와 가장 긴 사이를 오류에 덧붙인다: 멈춘 실행기와 끝나지 않은 일을 가른다', async () => {
  const fail = (block: number) => {
    if (block) setTimeout(() => { const t = Date.now(); while (Date.now() - t < block); }, 10)
    return vi.waitFor(() => { expect('running').toBe('idle') }, { timeout: 300, interval: 20 }).then(() => '', (e: Error) => e.message)
  }
  const read = (s: string) => { const m = /(\d+)번 확인, 확인 사이 최대 (\d+)ms/.exec(s); return { n: Number(m?.[1]), gap: Number(m?.[2]) } }
  const stuck = await fail(0), stalled = await fail(600)
  expect(stuck).toContain("expected 'running' to be 'idle'")
  expect(read(stuck).n).toBeGreaterThan(read(stalled).n)
  expect(read(stalled).gap).toBeGreaterThanOrEqual(500)
})

it('vi.waitFor에 준 한도는 그대로 쓴다', async () => {
  for (const o of [60, { timeout: 60, interval: 10 }]) {
    const from = Date.now()
    await expect(vi.waitFor(() => { throw new Error('아직') }, o)).rejects.toThrow('아직')
    expect(Date.now() - from).toBeLessThan(5000)
  }
})

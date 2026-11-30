import { describe, expect, it } from 'vitest'
import type { ChatJob } from './api'
import { jobActive, jobDot, jobElapsed, jobOrder } from './backgroundJobs'

const NOW = Date.parse('2026-11-30T12:00:00Z')
const ago = (s: number) => new Date(NOW - s * 1000).toISOString()
const job = (id: string, o: Partial<ChatJob>): ChatJob => ({ id, kind: 'agent', title: id, state: 'running', started: ago(60), ...o })

describe('작업 현황 「백그라운드」', () => {
  it('허락 기다림 → 도는 중(먼저 시작한 것이 위) → 끝난 것(최근에 끝난 것이 위)', () => {
    const list = [
      job('done-old', { state: 'done', started: ago(900), ended: ago(600) }),
      job('run-new', { state: 'running', started: ago(30) }),
      job('failed-new', { state: 'failed', started: ago(300), ended: ago(10) }),
      job('wait', { state: 'waiting', started: ago(100), ask: { id: 'a1', tool: 'Bash', text: 'python3 run.py' } }),
      job('run-old', { state: 'running', kind: 'shell', started: ago(500) }),
      job('stopped', { state: 'stopped', started: ago(400), ended: ago(200) }),
    ]
    expect(jobOrder(list).map((j) => j.id)).toEqual(['wait', 'run-old', 'run-new', 'failed-new', 'stopped', 'done-old'])
    expect(list.filter(jobActive).map((j) => j.id)).toEqual(['run-new', 'wait', 'run-old'])
  })

  it('점: 허락 기다림은 사용자 차례 주황 점, 도는 중 파랑, 끝남 청록, 멈춤 회색 고리, 실패만 빨강', () => {
    expect(jobDot({ state: 'waiting' })).toBe('turn')
    expect(jobDot({ state: 'running' })).toBe('in-progress')
    expect(jobDot({ state: 'done' })).toBe('solved')
    expect(jobDot({ state: 'stopped' })).toBe('stopped')
    expect(jobDot({ state: 'failed' })).toBe('error')
  })

  it('걸린 시간: 도는 일은 지금까지, 끝난 일은 끝날 때까지, 1분 안은 초', () => {
    expect(jobElapsed({ started: ago(42) }, NOW)).toMatch(/^42/)
    expect(jobElapsed({ started: ago(600), ended: ago(300) }, NOW)).toMatch(/^5/)
    expect(jobElapsed({ started: ago(7200) }, NOW)).toMatch(/^2/)
    expect(jobElapsed({ started: ago(0), ended: ago(0) }, NOW)).toBe('')
  })
})

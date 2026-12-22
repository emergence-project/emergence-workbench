// 블록의 상태 (명세 123): 작업의 주장에서 읽을 때마다 계산한다
import { describe, expect, it } from 'vitest'
import type { Claim } from '../../contract/tasks.js'
import { blockState, claimsByBlock } from './index.js'

const claim = (o: Partial<Claim> = {}): Claim => ({ id: 'C-01', statement: 's', evidence: [], history: [], block: 'aa111', ...o })
const run = [{ kind: 'run' as const, ref: 'R1' }]

describe('블록의 상태', () => {
  it('맡기지 않았으면 검증 전, 근거가 없으면 검증 중, 근거가 오면 판정 대기다', () => {
    expect([blockState(undefined), blockState(claim()), blockState(claim({ evidence: run }))]).toEqual(['none', 'checking', 'judge'])
  })
  it('부정 결과는 판정 전에는 반례 있음, 승인하면 성립하지 않음이다', () => {
    expect([blockState(claim({ negative: true, evidence: run })), blockState(claim({ negative: true, verdict: 'approve' }))]).toEqual(['counterexample', 'false'])
  })
  it('승인한 뒤 근거가 바뀌면 다시 확인이다. 다른 판정은 바뀌지 않는다', () => {
    expect(blockState(claim({ verdict: 'approve' }))).toBe('approved')
    expect(blockState(claim({ verdict: 'approve' }), { changed: true })).toBe('recheck')
    expect(blockState(claim({ verdict: 'pause' }), { changed: true })).toBe('paused')
    expect(blockState(claim({ verdict: 'send-back' }))).toBe('revise')
  })
  it('닫은 작업의 판정하지 않은 주장은 할 일이 아니다', () => {
    expect([blockState(claim({ evidence: run }), { closed: 'pause' }), blockState(claim({ evidence: run }), { closed: 'drop' }), blockState(claim({ verdict: 'approve' }), { closed: 'done' })]).toEqual(['paused', 'none', 'approved'])
  })
})

it('블록마다 나중 작업의 나중 주장을 본다. 바뀐 주장과 폐기한 주장은 빼고, 이름표가 없는 주장은 세지 않는다', () => {
  const at = claimsByBlock([
    { id: 'b', created: '2026-12-22', v2: { claims: [claim({ id: 'C-01', replacedBy: 'C-02' }), claim({ id: 'C-02' }), claim({ id: 'C-03', verdict: 'discard' })] } },
    { id: 'a', created: '2026-12-20', v2: { claims: [claim(), claim({ id: 'C-02', block: 'bb222' }), { ...claim({ id: 'C-03' }), block: undefined }] } },
    { id: 'old', created: '2026-12-23' },
  ])
  expect([...at].map(([k, v]) => [k, v.task, v.claim.id])).toEqual([['aa111', 'b', 'C-02'], ['bb222', 'a', 'C-02']])
})

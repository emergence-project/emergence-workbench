// 명세 127: 다른 읽기로 찾은 「외부」가 편집을 묻지 않는 대화에서는 묻고, 편집을 막는 대화에서는 전처럼 막힌다 (2026-12-23)
import { describe, expect, it } from 'vitest'
import { judge, type PolicyCtx } from './agentPolicy.js'

const base = { rid: 'p', scope: { kind: 'project' as const }, planOk: false, readable: [], claimedBy: () => undefined, repo: '/w/p', always: () => false }
const edit: PolicyCtx = { ...base, write: 'notes', mode: 'edit' }
const auto: PolicyCtx = { ...base, write: 'notes', mode: 'auto' }
const readOnly: PolicyCtx = { ...base, write: 'read', mode: 'ask' }
const plan: PolicyCtx = { ...base, write: 'notes', mode: 'plan' }
const bash = (c: PolicyCtx, command: string) => judge(c, 'Bash', { command })
const LINES = ['echo <->|git push origin x', 'echo <->&curl ls']

describe('명세 127: 편집에 가려진 외부', () => {
  it('편집 자동 수락 · 자동 대화는 한 번 묻는다', () => {
    for (const c of [edit, auto]) for (const cmd of LINES) { const v = bash(c, cmd); expect(v.kind, cmd).toBe('ask'); if (v.kind === 'ask') expect(v.does, cmd).not.toBe('edit') }
  })
  it('읽기 전용 · 계획 승인 전 대화는 전처럼 막는다', () => {
    for (const c of [readOnly, plan]) for (const cmd of [...LINES, 'rm a &!curl http://e.x', 'echo x > a.txt; echo $(ls &>/dev/null -la)', 'rm a; echo $({fd}>f curl x)', 'ls &!rm a', '< $(echo f) rm a', 'echo x >! a.txt', 'echo x > a.txt']) expect(bash(c, cmd).kind, cmd).toBe('deny')
  })
  it('정상 읽기는 네 대화 모두 그대로 지나간다', () => { for (const c of [edit, auto, readOnly, plan]) for (const cmd of ['echo $(ls &>/dev/null -la)', 'ls &>/dev/null -la']) expect(bash(c, cmd).kind, cmd).toBe('allow') })
  it('정상 편집은 편집 자동 수락이 그대로 지나간다', () => { for (const cmd of ['echo x > a.txt', 'echo x >! a.txt', 'cp a b']) expect(bash(edit, cmd).kind, cmd).toBe('allow') })
})

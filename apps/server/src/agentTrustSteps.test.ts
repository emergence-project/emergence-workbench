// 설정 › 에이전트 › 권한과 자동화 범위의 「권한 단계」 표(@rw/core trustSteps)가 실제 판정(agentPolicy judge)과 같은지 (12/1).
// 표는 presetAuto · 모드에서 그리고, 이 시험은 그 표를 판정에 견준다: 판정이 바뀌면 여기서 걸려 표 · 설명을 함께 고친다
import { AGENT_ALWAYS_ASK, AGENT_TRUSTS, permOf, trustSteps, type StepCell } from '@rw/core'
import { describe, expect, it } from 'vitest'
import { judge, MCP, type PolicyCtx } from './agentPolicy.js'
import { SANDBOX_NET_TOOL } from './agentSandbox.js'

const ctxOf = (trust: (typeof AGENT_TRUSTS)[number]): PolicyCtx => {
  const p = permOf(trust)
  return { rid: 'p', write: p.write, mode: p.mode, planOk: false, scope: { kind: 'project' }, repo: '/w/p', readable: [], claimedBy: () => undefined }
}
/** 판정의 갈래를 표의 칸으로: 허락 = 묻지 않음, 물음 = 물음, 막음 = 막음 (계획 승인 전의 막음은 표의 「계획 승인 뒤」) */
const cellOf = (kind: 'allow' | 'ask' | 'deny', trust: string): StepCell => (kind === 'allow' ? 'auto' : kind === 'ask' ? 'ask' : trust === 'plan' ? 'plan' : 'blocked')

describe('권한 단계 표는 판정과 같다', () => {
  for (const trust of AGENT_TRUSTS) {
    it(trust, () => {
      const ctx = ctxOf(trust)
      const s = trustSteps(trust)
      expect(cellOf(judge(ctx, 'Read', { file_path: 'a.md' }).kind, trust), 'files').toBe(s.files)
      expect(judge(ctx, 'Read', { file_path: '/elsewhere/a.md' }).kind === 'allow', 'anywhere').toBe(s.anywhere)
      expect(cellOf(judge(ctx, 'Bash', { command: 'ls' }).kind, trust), 'readCmd').toBe(s.readCmd)
      expect(cellOf(judge(ctx, 'Bash', { command: 'pnpm test' }).kind, trust), 'run').toBe(s.run)
      expect(cellOf(judge(ctx, 'WebSearch', { query: 'x' }).kind, trust), 'web').toBe(s.web)
      expect(cellOf(judge(ctx, `${MCP}edit_note`, { file: 'notes/a.md' }).kind, trust), 'edit').toBe(s.edit)
    })
  }
  it('표의 값 (바뀌면 화면 설명 · 소개도 고친다)', () => {
    expect(trustSteps('read')).toEqual({ files: 'auto', anywhere: false, readCmd: 'auto', edit: 'blocked', run: 'ask', web: 'ask' })
    expect(trustSteps('ask')).toEqual({ files: 'auto', anywhere: false, readCmd: 'ask', edit: 'ask', run: 'ask', web: 'ask' })
    expect(trustSteps('plan')).toEqual({ files: 'auto', anywhere: false, readCmd: 'auto', edit: 'plan', run: 'ask', web: 'ask' })
    expect(trustSteps('edit')).toEqual({ files: 'auto', anywhere: false, readCmd: 'auto', edit: 'auto', run: 'ask', web: 'ask' })
    expect(trustSteps('auto')).toEqual({ files: 'auto', anywhere: true, readCmd: 'auto', edit: 'auto', run: 'auto', web: 'auto' })
  })
  it('읽기 전용에서도 지우기는 막고 자동에서도 지우기는 묻는다', () => {
    expect(judge(ctxOf('read'), 'Bash', { command: 'rm a.md' }).kind).toBe('deny')
    expect(judge(ctxOf('auto'), 'Bash', { command: 'rm a.md' }).kind).toBe('ask')
  })
  it('「늘 묻는 것」의 격리 줄 (12/2): 내부 네트워크는 자동 · 웹 보기여도 매번 묻고, 이 컴퓨터는 묻지 않고 막는다', () => {
    const ids = AGENT_ALWAYS_ASK.map((r) => `${r.kind}:${r.id}`)
    expect(ids).toEqual(expect.arrayContaining(['ask:local-network', 'never:own-computer']))
    const net = judge({ ...ctxOf('auto'), auto: () => ({ read: true, run: true, web: true }) }, SANDBOX_NET_TOOL, { host: '192.168.0.20' })
    expect(net).toMatchObject({ kind: 'ask', once: true })
    expect(judge(ctxOf('auto'), SANDBOX_NET_TOOL, { host: '127.0.0.1' }).kind).toBe('deny')
  })
})

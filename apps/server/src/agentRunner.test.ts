// /usage 물음 (11/30): SDK의 실험판 물음이 없거나 던져도 계정 목록 채우기가 조용히 실패하게 (검토). SDK는 가짜로 바꿔 실제 계정을 읽지 않는다
import { afterEach, describe, expect, it, vi } from 'vitest'

const sdk = vi.hoisted(() => ({ q: {} as Record<string, unknown>, closed: 0, env: undefined as NodeJS.ProcessEnv | undefined }))
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query: (o: { options?: { env?: NodeJS.ProcessEnv } }) => { sdk.env = o.options?.env; return { ...sdk.q, close: () => { sdk.closed++ } } } }))

const { envFor, usageOf } = await import('./agentRunner.js')

afterEach(() => { sdk.q = {}; sdk.closed = 0; sdk.env = undefined })

describe('usageOf', () => {
  it('실험판 물음이 없으면 던지지 않고 undefined, 띄운 것은 닫는다', async () => {
    await expect(usageOf({ CLAUDE_CONFIG_DIR: '/nowhere' })).resolves.toBeUndefined()
    expect(sdk.closed).toBe(1)
  })
  it('물음이 던지거나 이상한 답을 주어도 undefined', async () => {
    sdk.q = { usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: () => { throw new Error('renamed') } }
    await expect(usageOf({})).resolves.toBeUndefined()
    sdk.q = { usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: async () => Promise.reject(new Error('gone')) }
    await expect(usageOf({})).resolves.toBeUndefined()
    sdk.q = { usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: async () => 'nonsense' }
    await expect(usageOf({})).resolves.toBeUndefined()
    expect(sdk.closed).toBe(3)
  })
  // 12/1 맥: 「이 컴퓨터」 계정의 한도만 비어 있었다. CLAUDE_CONFIG_DIR을 ~/.claude로 적어 주면 Claude Code가 로그인 안 한 다른 프로필로 본다
  it('「이 컴퓨터」(빈 폴더)는 CLAUDE_CONFIG_DIR 없이 띄우고, 더한 계정은 그 폴더로 띄운다', async () => {
    expect(envFor({ PATH: '/bin', CLAUDE_CONFIG_DIR: '/base' }, { CLAUDE_CONFIG_DIR: '' })).toEqual({ PATH: '/bin' })
    expect(envFor({ PATH: '/bin', CLAUDE_CONFIG_DIR: '/base' }, { CLAUDE_CONFIG_DIR: '/acct' })).toEqual({ PATH: '/bin', CLAUDE_CONFIG_DIR: '/acct' })
    expect(envFor({ PATH: '/bin', CLAUDE_CONFIG_DIR: '/base' }, {})).toEqual({ PATH: '/bin', CLAUDE_CONFIG_DIR: '/base' })
    await usageOf({ CLAUDE_CONFIG_DIR: '' })
    expect(sdk.env).toBeDefined()
    expect(sdk.env).not.toHaveProperty('CLAUDE_CONFIG_DIR')
    await usageOf({ CLAUDE_CONFIG_DIR: '/acct' })
    expect(sdk.env?.CLAUDE_CONFIG_DIR).toBe('/acct')
  })
})

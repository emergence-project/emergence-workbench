// 저절로 돈이 들 수 있는 계정을 가려내기 (명세 137 PR 1, C12). 꺼져 있음이 확인될 때만 넣는다. 진짜 계정 파일은 읽지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { claudePaid, codexFolderPaid, codexPaid } from './agentAccounts.js'
import { claudeExtra, claudeLimits, codexCredits, EXTRA_FRESH_MS, saveClaudeLimits, setLimitsFile, usageLimits } from './agentLimits.js'
import { ClaudeAccounts } from './claudeAccounts.js'

let dir: string
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-paid-')); setLimitsFile(path.join(dir, 'limits.json')) })
afterEach(() => { setLimitsFile(undefined); fs.rmSync(dir, { recursive: true, force: true }) })
const put = (file: string, v: unknown) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), typeof v === 'string' ? v : JSON.stringify(v)) }
const jwt = (claims: object) => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`

describe('claudePaid', () => {
  const SUB = { organizationType: 'claude_max', billingType: 'stripe_subscription' }
  const paid = (acct: object, o: { extra?: 'on' | 'off' | 'none'; own?: boolean; env?: NodeJS.ProcessEnv } = {}) => { put('.claude.json', { oauthAccount: acct }); return claudePaid({ dir, env: {}, ...o }) }

  it('물어본 답이 「꺼짐」이면 넣을 수 있다. 그 칸이 없는 답이면 계정 파일도 꺼짐이어야 한다', () => {
    expect(paid(SUB, { extra: 'off' })).toBeUndefined()
    expect(paid({ ...SUB, hasExtraUsageEnabled: false }, { extra: 'off' })).toBeUndefined()
    expect(paid({ ...SUB, hasExtraUsageEnabled: false }, { extra: 'none' })).toBeUndefined()
    expect(paid(SUB, { extra: 'none' })).toContain('확인하지 못')
  })
  it('묻지 못했으면 계정 파일이 꺼짐이어도 넣지 않는다: 로그인할 때의 옛 값일 수 있다', () => {
    expect(paid({ ...SUB, hasExtraUsageEnabled: false })).toContain('확인하지 못')
    expect(paid(SUB)).toContain('확인하지 못')
  })
  it('어느 한쪽이라도 켜져 있으면 넣지 않는다', () => {
    expect(paid(SUB, { extra: 'on' })).toContain('추가 사용량이 켜져')
    expect(paid({ ...SUB, hasExtraUsageEnabled: false }, { extra: 'on' })).toContain('추가 사용량이 켜져')
    expect(paid({ ...SUB, hasExtraUsageEnabled: true }, { extra: 'off' })).toContain('추가 사용량이 켜져')
  })
  it('콘솔 · 종류 모름 · API 키', () => {
    expect(paid({ billingType: 'prepaid' }, { extra: 'off' })).toContain('콘솔')
    expect(paid({}, { extra: 'off' })).toContain('구독 계정인지')
    expect(paid(SUB, { extra: 'off', env: { ANTHROPIC_API_KEY: 'x' } })).toContain('API')
    put('settings.json', { apiKeyHelper: 'x' })
    expect(paid(SUB, { extra: 'off' })).toContain('API')
    put('settings.json', { env: { ANTHROPIC_AUTH_TOKEN: 'x' } })
    expect(paid(SUB, { extra: 'off' })).toContain('API')
  })
  it('지금 쓰는 계정으로 이어 갈 때: 종류를 모르거나 켜져 있으면 막고, 추가 사용량을 모르는 것만 봐준다 (한도에서 멈춘 계정이다)', () => {
    expect(paid(SUB, { own: true })).toBeUndefined()
    expect(paid({}, { own: true })).toContain('구독 계정인지')
    expect(paid(SUB, { own: true, extra: 'on' })).toContain('추가 사용량이 켜져')
  })
})

describe('추가 사용량을 물어본 답', () => {
  const answer = (extra: object) => ({ rate_limits: { five_hour: { utilization: 10, resets_at: null }, ...extra } })
  it('get_usage의 extra_usage를 적어 두고, 한도 줄에는 싣지 않는다', () => {
    for (const [got, want] of [[{ extra_usage: { is_enabled: true } }, 'on'], [{ extra_usage: { is_enabled: false } }, 'off'], [{ extra_usage: null }, 'none'], [{}, 'none']] as const) {
      saveClaudeLimits('/acct/x', usageLimits(answer(got))!)
      expect(claudeExtra('/acct/x')).toBe(want)
      setLimitsFile(path.join(dir, 'limits.json')) // 파일에서 다시 읽어도
      expect(claudeExtra('/acct/x')).toBe(want)
      expect(claudeLimits('/acct/x')).toEqual({ five: { used: 10 }, at: expect.any(String) })
    }
  })
  it('오래된 답과 묻지 않은 계정은 모름이다', () => {
    const at = new Date(Date.now() - EXTRA_FRESH_MS - 1000)
    saveClaudeLimits('/acct/x', usageLimits(answer({ extra_usage: { is_enabled: false } }), at)!)
    expect(claudeExtra('/acct/x')).toBeUndefined()
    expect(claudeExtra('/acct/y')).toBeUndefined()
  })
  it('사용량이 새로워도 추가 사용량의 답이 오래됐으면 다시 묻는다', async () => {
    put('home/.claude.json', { oauthAccount: { emailAddress: 'a@example.com', organizationType: 'claude_max', billingType: 'stripe_subscription' } })
    const home = path.join(dir, 'home'), a = new ClaudeAccounts(path.join(dir, 'config'), { cli: () => '/usr/bin/true', home })
    saveClaudeLimits(path.join(home, '.claude'), { five: { used: 1 }, at: new Date().toISOString() })
    expect(a.paid('default')).toContain('확인하지 못')
    await new Promise<void>((done) => { expect(a.refreshLimits(async () => usageLimits(answer({ extra_usage: { is_enabled: false } })), done)).toBe(true) })
    expect(a.paid('default')).toBeUndefined()
    expect(a.refreshLimits(async () => undefined)).toBe(false)
  })
})

describe('codexCredits', () => {
  const roll = (credits: unknown, name = 'rollout-1.jsonl') => put(`sessions/2026/12/25/${name}`, `${JSON.stringify({ timestamp: '2026-12-25T00:00:00Z', type: 'event_msg', payload: { type: 'token_count', rate_limits: { primary: { used_percent: 5 }, ...(credits === undefined ? {} : { credits }) } } })}\n`)
  it('둘 다 꺼짐이 적혀 있을 때만 없음이다', () => {
    expect(codexCredits(dir)).toBeUndefined()
    for (const [credits, want] of [[undefined, undefined], [null, undefined], [{}, undefined], [{ has_credits: false }, undefined], [{ unlimited: false }, undefined], [{ has_credits: false, unlimited: false }, false], [{ has_credits: true, unlimited: false }, true], [{ has_credits: false, unlimited: true }, true]] as const) {
      roll(credits)
      expect(codexCredits(dir), JSON.stringify(credits)).toBe(want)
    }
  })
})

describe('codexPaid', () => {
  const auth = (plan: string | undefined, more: object = {}) => put('auth.json', { auth_mode: 'chatgpt', tokens: { id_token: jwt({ 'https://api.openai.com/auth': { chatgpt_plan_type: plan } }) }, ...more })
  const paid = (credits: boolean | undefined = false, o: { env?: NodeJS.ProcessEnv; own?: boolean } = {}) => codexPaid(dir, { env: {}, credits, ...o })
  it('크레딧이 없음을 확인한 구독 요금제만', () => {
    for (const p of ['free', 'go', 'plus', 'pro', 'team']) { auth(p); expect(paid(), p).toBeUndefined() }
    expect(codexPaid(dir, { env: {} })).toContain('크레딧이 없는지 확인하지 못')
    expect(codexPaid(dir, { env: {}, own: true })).toBeUndefined()
    expect(paid(true)).toContain('크레딧이 남아')
    expect(paid(true, { own: true })).toContain('크레딧이 남아')
  })
  it('API 키 · 다른 제공자 · 모르는 요금제', () => {
    auth('plus')
    expect(paid(false, { env: { OPENAI_API_KEY: 'x' } })).toContain('API')
    expect(paid(false, { env: { CODEX_API_KEY: 'x' } })).toContain('API')
    auth('plus', { auth_mode: 'apikey' }); expect(paid()).toContain('API')
    auth('plus', { auth_mode: undefined, OPENAI_API_KEY: 'x' }); expect(paid()).toContain('API')
    for (const p of ['enterprise', 'business', undefined]) { auth(p); expect(paid(), String(p)).toContain('요금제') }
    auth('plus')
    put('config.toml', 'model_provider = "azure"\n'); expect(paid()).toContain('다른 제공자')
    put('config.toml', 'model_provider = "openai"\n'); expect(paid()).toBeUndefined()
  })
  it('작업 폴더의 Codex 설정이 다른 제공자를 가리키면 그 폴더에서는 돌리지 않는다', () => {
    expect(codexFolderPaid(dir)).toBeUndefined()
    put('.codex/config.toml', 'openai_base_url = "https://example.com"\n')
    expect(codexFolderPaid(dir)).toContain('다른 제공자')
  })
})

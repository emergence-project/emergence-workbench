// 콘솔 계정 (11/30 API 키 1단계, 사용자 선택 (라)): `claude auth login --console`로 더한 계정, 이번 달 추정 지출 · 월 한도, 한도 오류 안내
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Fastify from 'fastify'
import { afterEach, describe, expect, it } from 'vitest'
import { claudeBilling } from './agentAccounts.js'
import { apiLimitKind, apiLimitNotice } from './agentApiLimit.js'
import { eventsOf } from './agentRunner.js'
import { claudeSpend, monthOf, noteClaudeSpend, setSpendFile } from './agentSpend.js'
import { ClaudeAccounts } from './claudeAccounts.js'
import { registerClaudeAccounts, SCREEN_HEADER } from './routes/claudeAccounts.js'

let tmp = ''
const mk = () => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-console-')); return tmp }
afterEach(() => { setSpendFile(undefined); if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); tmp = '' })

/** 11/30 맥에서 로그인한 계정 폴더의 oauthAccount 모양 (값은 지어냄) */
const SUBSCRIPTION = { emailAddress: 's@example.com', billingType: 'stripe_subscription', organizationType: 'claude_max' }
const CONSOLE = { emailAddress: 'c@example.com', billingType: 'prepaid', organizationRole: 'admin' }

describe('청구 판정', () => {
  it('구독(claude_… 조직 · stripe_subscription)과 콘솔(조직 종류 없음 · API 청구)을 가른다', () => {
    expect(claudeBilling(SUBSCRIPTION)).toBe('subscription')
    expect(claudeBilling({ organizationType: 'claude_team' })).toBe('subscription')
    expect(claudeBilling(CONSOLE)).toBe('console')
    expect(claudeBilling({ emailAddress: 'x@example.com' })).toBeUndefined()
  })
})

describe('이번 달 추정 지출', () => {
  it('세션마다 늘어난 만큼만 더한다: 누적값 · 이어 연 세션 · /clear 뒤', () => {
    mk()
    setSpendFile(path.join(tmp, 'agent-spend.json'))
    const dir = path.join(tmp, 'acct')
    const now = new Date(2026, 10, 30, 12)
    noteClaudeSpend(dir, 's1', 0.5, now)
    noteClaudeSpend(dir, 's1', 1.25, now) // 같은 query()의 둘째 차례: 누적 1.25 → 0.75 더함
    noteClaudeSpend(dir, 's1', 0.1, now) // /clear 뒤: 0부터 다시 → 0.1 더함
    noteClaudeSpend(dir, 's2', 2, now)
    expect(claudeSpend(dir, now)).toEqual({ month: '2026-11', usd: 3.35 })
    // 파일에서 다시 읽어도 같고, 앱을 다시 켠 뒤 이어 연 세션은 앞 누적값에서 늘어난 만큼만
    setSpendFile(path.join(tmp, 'agent-spend.json'))
    noteClaudeSpend(dir, 's2', 2.5, now)
    expect(claudeSpend(dir, now).usd).toBe(3.85)
    // 결과에 세션 · 비용이 없으면 적지 않는다
    noteClaudeSpend(dir, undefined, 3, now)
    noteClaudeSpend(dir, 's3', 'x', now)
    expect(claudeSpend(dir, now).usd).toBe(3.85)
  })

  // 검토 11/30: 되돌리기는 새 세션 id로 가르는데 누적값은 앞 세션에서 이어 온다. 앞 값을 모르는 이어 연 세션은 기준만 적는다
  it('이어 연 · 되돌려 가른 세션은 앞 세션의 값에서 늘어난 만큼, 앞 값을 모르면 더하지 않고, 더한 몫을 돌려준다', () => {
    mk()
    setSpendFile(path.join(tmp, 'agent-spend.json'))
    const dir = path.join(tmp, 'acct')
    const now = new Date(2026, 10, 30, 12)
    expect(noteClaudeSpend(dir, 's1', 30, now)).toBe(30)
    expect(noteClaudeSpend(dir, 'fork1', 30.5, now, 's1')).toBe(0.5) // 되돌려 가름: 새 id, 누적은 s1에서
    expect(noteClaudeSpend(dir, 'old', 12, now, 'old')).toBe(0) // 이 기록 전부터 있던 대화를 이어 엶: 기준만
    expect(noteClaudeSpend(dir, 'old', 12.25, now, 'old')).toBe(0.25)
    expect(claudeSpend(dir, now).usd).toBe(30.75)
    // 다 쓴 뒤 바꿔 넣어 옆 파일이 남지 않는다
    expect(fs.readdirSync(tmp).filter((f) => f.endsWith('.tmp'))).toEqual([])
    expect(JSON.parse(fs.readFileSync(path.join(tmp, 'agent-spend.json'), 'utf8')).sessions.fork1).toBe(30.5)
  })

  // 12/16 피드백 「차례 끝」: 맥이 갑자기 꺼지면 Claude Code는 대화 기록에 마지막으로 적어 둔 옛 누적값에서 이어 간다.
  // 줄어든 누적값을 /clear로 보고 옛 값 전체를 다시 더했다 (0초 · 토큰 0 차례가 $8.50)
  it('앱이 다시 켜져 옛 누적값에서 이어 가면, 앞에서 센 몫을 다시 더하지 않고 그 뒤 늘어난 만큼만', () => {
    mk()
    const f = path.join(tmp, 'agent-spend.json')
    setSpendFile(f)
    const dir = path.join(tmp, 'acct')
    const now = new Date(2026, 10, 30, 12)
    noteClaudeSpend(dir, 's1', 8.5, now)
    expect(noteClaudeSpend(dir, 's1', 13.5, now)).toBe(5)
    setSpendFile(f)
    expect(noteClaudeSpend(dir, 's1', 8.5, now, 's1')).toBe(0) // 다시 연 뒤 첫 결과: 쓴 것 없음
    expect(noteClaudeSpend(dir, 's1', 12, now)).toBe(3.5)
    expect(claudeSpend(dir, now).usd).toBe(17)
    // 첫 결과에 그 차례의 몫이 섞여 와도: 이어 간 값(12)을 찾아 그 뒤만 더한다
    noteClaudeSpend(dir, 's1', 15, now)
    setSpendFile(f)
    expect(noteClaudeSpend(dir, 's1', 12.75, now, 's1')).toBe(0.75)
    // 되돌려 가른 세션도 앞 세션이 적어 둔 옛 값에서
    expect(noteClaudeSpend(dir, 'fork1', 8.75, now, 's1')).toBe(0.25)
    // 누적값의 이력이 없는 옛 기록은 어디서 이어 갔는지 모른다: 기준만 적고 더하지 않는다
    fs.writeFileSync(f, JSON.stringify({ dirs: {}, sessions: { old: 13.5 } }))
    setSpendFile(f)
    expect(noteClaudeSpend(dir, 'old', 8.5, now, 'old')).toBe(0)
    expect(noteClaudeSpend(dir, 'old', 9, now)).toBe(0.5)
  })

  it('달이 바뀌면 0부터, 달을 넘긴 세션은 지난달 몫을 다시 더하지 않는다', () => {
    mk()
    const dir = path.join(tmp, 'acct')
    noteClaudeSpend(dir, 's1', 4, new Date(2026, 10, 30, 23))
    const dec = new Date(2026, 11, 1, 1)
    expect(claudeSpend(dir, dec)).toEqual({ month: '2026-12', usd: 0 })
    noteClaudeSpend(dir, 's1', 4.5, dec)
    expect(claudeSpend(dir, dec).usd).toBe(0.5)
    expect(monthOf(dec)).toBe('2026-12')
  })

  it('대화를 다른 계정으로 옮겨 이어 가면 새 계정에는 옮긴 뒤 늘어난 만큼만', () => {
    mk()
    const sub = path.join(tmp, 'sub'), con = path.join(tmp, 'con')
    const now = new Date(2026, 10, 30, 12)
    noteClaudeSpend(sub, 's1', 3, now)
    noteClaudeSpend(con, 's1', 3.4, now)
    expect(claudeSpend(sub, now).usd).toBe(3)
    expect(claudeSpend(con, now).usd).toBe(0.4)
  })
})

describe('콘솔 계정 더하기', () => {
  /** 받은 인자를 파일에 적고 끝나는 claude 대신 */
  const fake = () => {
    const bin = path.join(tmp, 'claude')
    fs.writeFileSync(bin, `#!/bin/sh\necho "$@" >> "${path.join(tmp, 'args')}"\n`, { mode: 0o755 })
    return bin
  }
  const until = async (f: () => boolean) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 20)) }

  it('콘솔을 고르면 --console로 로그인하고, 한도 대신 이번 달 지출 · 월 한도를 보인다', async () => {
    mk()
    const bin = fake()
    setSpendFile(path.join(tmp, 'agent-spend.json'))
    const a = new ClaudeAccounts(path.join(tmp, 'config'), { cli: () => bin, home: path.join(tmp, 'home') })
    const pro = a.add('Pro').accounts[1]!.id
    const con = a.add('콘솔', 'console', 500).accounts[2]!.id
    await until(() => (fs.existsSync(path.join(tmp, 'args')) ? fs.readFileSync(path.join(tmp, 'args'), 'utf8').trim().split('\n').length >= 2 : false))
    expect(fs.readFileSync(path.join(tmp, 'args'), 'utf8').trim().split('\n').sort()).toEqual(['auth login --claudeai', 'auth login --console'])
    fs.writeFileSync(path.join(a.dirOf(pro)!, '.claude.json'), JSON.stringify({ oauthAccount: SUBSCRIPTION }))
    fs.writeFileSync(path.join(a.dirOf(con)!, '.claude.json'), JSON.stringify({ oauthAccount: CONSOLE }))
    noteClaudeSpend(a.dirOf(con), 's1', 12.4)
    const rows = a.state().accounts
    expect(rows[1]).toMatchObject({ name: 'Pro', billing: 'subscription', login: true })
    expect(rows[1]!.spend).toBeUndefined()
    expect(rows[2]).toMatchObject({ name: '콘솔', type: 'console', billing: 'console', login: true, spend: { month: monthOf(new Date()), usd: 12.4, limit: 500 } })
    expect(rows[2]!.limits).toBeUndefined()
    // 월 한도 고치기 · 지우기 (콘솔 계정만)
    expect(a.setLimit(con, 50).accounts[2]!.spend?.limit).toBe(50)
    expect(a.setLimit(con, null).accounts[2]!.spend?.limit).toBeUndefined()
    expect(() => a.setLimit(pro, 10)).toThrow(/콘솔/)
    // 콘솔 계정은 /usage로 5시간 · 주간 한도를 묻지 않는다 (없는 값이라 헛물음만 쌓인다)
    const asked: string[] = []
    a.refreshLimits(async (env) => { asked.push(env.CLAUDE_CONFIG_DIR!); return undefined })
    await until(() => asked.length > 0)
    await new Promise((r) => setTimeout(r, 50))
    expect(asked).toEqual([a.dirOf(pro)])
    a.stopAll()
  })

  it('콘솔로 더했는데 구독으로 로그인되면 billing이 subscription이라 화면이 다시 로그인을 권한다', () => {
    mk()
    const a = new ClaudeAccounts(path.join(tmp, 'config'), { cli: () => '/usr/bin/true', home: path.join(tmp, 'home') })
    const con = a.add('콘솔', 'console').accounts[1]!.id
    fs.writeFileSync(path.join(a.dirOf(con)!, '.claude.json'), JSON.stringify({ oauthAccount: SUBSCRIPTION }))
    expect(a.state().accounts[1]).toMatchObject({ type: 'console', billing: 'subscription' })
    // 구독으로 로그인된 동안은 콘솔로 셈하지 않는다 (대화에 「API로 청구됨」이 붙지 않게, 검토 11/30)
    expect(a.state().accounts[1]!.spend).toBeUndefined()
    a.stopAll()
  })

  it('API: 종류 · 한도를 받아 더하고, 월 한도를 고치며, 맞지 않는 값은 거절한다', async () => {
    mk()
    const a = new ClaudeAccounts(path.join(tmp, 'config'), { cli: () => '/usr/bin/true', home: path.join(tmp, 'home') })
    const app = Fastify()
    registerClaudeAccounts(app, a, false)
    const added = await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'POST', url: '/api/claude-accounts', payload: { name: '콘솔', type: 'console', limit: 500 } })
    expect(added.statusCode).toBe(200)
    const id = added.json().accounts[1].id
    expect((await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'POST', url: `/api/claude-accounts/${id}/limit`, payload: { limit: 80 } })).json().accounts[1].spend.limit).toBe(80)
    expect((await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'POST', url: `/api/claude-accounts/${id}/limit`, payload: { limit: -1 } })).statusCode).toBe(400)
    expect((await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'POST', url: '/api/claude-accounts', payload: { name: 'x', type: 'api' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'GET', url: '/api/claude-accounts', headers: { [SCREEN_HEADER]: '1' } })).statusCode).toBe(200)
    await app.close()
  })

  it('예제 모드: 콘솔 계정은 이번 달 추정 12.40달러와 적은 한도로 보인다 (그림)', async () => {
    mk()
    const a = new ClaudeAccounts(path.join(tmp, 'config'), { cli: () => '/usr/bin/true', home: path.join(tmp, 'home') })
    a.add('콘솔', 'console', 500)
    const app = Fastify()
    registerClaudeAccounts(app, a, true)
    const row = (await app.inject({ method: 'GET', url: '/api/claude-accounts' })).json().accounts[1]
    expect(row).toMatchObject({ type: 'console', billing: 'console', login: true, spend: { usd: 12.4, limit: 500 } })
    expect(row.plan).toBeUndefined()
    await app.close()
    a.stopAll()
  })
})

describe('콘솔 한도 오류', () => {
  const ORG = 'API Error: 400 {"type":"error","error":{"type":"invalid_request_error","message":"You have reached your specified API usage limits. You will regain access on 2026-12-01 at 00:00 UTC."}}'
  const WORKSPACE = 'API Error: 400 {"type":"error","error":{"type":"invalid_request_error","message":"You have reached your specified workspace API usage limits. You will regain access on 2026-12-01 at 00:00 UTC."}}'
  const TIER = 'API Error: 429 {"type":"error","error":{"type":"rate_limit_error","message":"Monthly spend cap reached.","details":{"error_code":"enforced_spend_limit_reached"}}}'
  const CREDIT = 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.'

  it('조직 · 워크스페이스 한도, 등급 상한, 크레딧 소진을 가르고, 구독 한도 · 다른 오류는 잡지 않는다', () => {
    expect([ORG, WORKSPACE, TIER, CREDIT].map(apiLimitKind)).toEqual(['org', 'workspace', 'tier', 'credit'])
    expect(apiLimitNotice(ORG)).toMatch(/조직 월 지출 한도/)
    expect(apiLimitNotice(WORKSPACE)).toMatch(/워크스페이스 한도/)
    expect(apiLimitNotice(TIER)).toMatch(/등급의 월 지출 상한/)
    expect(apiLimitNotice(CREDIT)).toMatch(/크레딧이 다 되어/)
    for (const e of ['Claude AI usage limit reached|1764500000', "You've hit your limit · resets 3pm", 'Network error']) expect(apiLimitNotice(e), e).toBeUndefined()
  })

  // 11/30 사용자 「설정 언어 따라 뜨게」: 한국어면 영어 원문을 붙이지 않고, 영어면 원문 첫 줄을 괄호로
  it('설정 언어를 따른다: 한국어는 안내만, 영어는 안내와 원문 첫 줄', () => {
    expect(apiLimitNotice(WORKSPACE)).not.toMatch(/specified workspace/)
    const before = process.env.RW_LANG
    process.env.RW_LANG = 'en'
    try {
      expect(apiLimitNotice(WORKSPACE)).toMatch(/^Stopped: the Console workspace monthly spend limit was reached[\s\S]*\n\(API Error: 400/)
    } finally { process.env.RW_LANG = before }
  })

  it('차례 결과의 오류에 안내를 담는다', () => {
    const [e] = eventsOf({ type: 'result', subtype: 'success', is_error: true, result: CREDIT })
    expect(e).toMatchObject({ type: 'result', ok: false })
    expect(e && 'error' in e && e.error).toMatch(/크레딧이 다 되어/)
  })
})

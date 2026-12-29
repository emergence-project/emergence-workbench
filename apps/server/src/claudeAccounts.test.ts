// Claude 계정 여럿 (11/16 "pro 계정을 주로 답변용으로" · "로그인 정보를 담아두고 쉽게 전환"): 계정 폴더 · 대화 종류마다 계정 · 대화마다 바꾸기
import type { ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Fastify from 'fastify'
import { removeHere } from './accountRemove.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { saveClaudeLimits, setLimitsFile } from './agentLimits.js'
import { moveCodexSession, moveSession } from './accountSessions.js'
import { setClaudeBaseDir } from './ask.js'
import { accountEnv, accountOf, ClaudeAccounts, startAccount, switchAccount, syncAccount } from './claudeAccounts.js'
import { codexLoggedIn } from './codexCli.js'
import { DeviceHub } from './deviceServer.js'
import { deviceAccounts } from './devices.js'
import { loginUrl } from './loginOutput.js'
import { registerClaudeAccounts, SCREEN_HEADER } from './routes/claudeAccounts.js'

/** 계정 규칙이 보는 대화의 칸 */
interface Chat { rid: string; agent: string; state: string; feedback?: string; account?: string; accountBy?: 'pick' | 'kind'; sessionId?: string }
let tmp = ''
const make = () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-acct-'))
  // claude 대신 아무것도 하지 않고 끝나는 명령 (로그인 · 로그아웃을 띄우기만)
  return new ClaudeAccounts(path.join(tmp, 'config'), { cli: () => '/usr/bin/true', home: path.join(tmp, 'home') })
}
/** 사용자가 화면에서 그 계정을 중앙에 쓰게 고른 것처럼 */
const use = (a: ClaudeAccounts, id: string) => a.setRole('central', id)
/** 12/1 ~ 12/25의 앱이 적은 파일처럼: 종류마다 고른 계정 */
const bookFile = () => path.join(tmp, 'config', 'claude-accounts.json')
const saved = (): Record<string, unknown> => JSON.parse(fs.readFileSync(bookFile(), 'utf8'))
const oldRoles = (roles: Record<string, string>, base?: string) => fs.writeFileSync(bookFile(), JSON.stringify({ ...saved(), roles, ...(base && { base }) }))
afterEach(() => { vi.unstubAllEnvs(); if (tmp) fs.rmSync(tmp, { recursive: true, force: true }) })

describe('Claude 계정', () => {
  it('더한 계정의 쓸 곳은 저절로 정하지 않고, 계정 폴더를 CLAUDE_CONFIG_DIR로 준다', () => {
    const a = make()
    expect(a.state().accounts.map((x) => x.id)).toEqual(['default'])
    const s = a.add('Pro')
    const id = s.accounts[1]!.id
    expect(id).toMatch(/^a[0-9a-f]{6}$/)
    expect(s.roles).toEqual({ central: 'default', feedback: 'default', app: 'default', project: 'default', sub: 'default', record: 'default' })
    expect(s.base).toBe('default')
    expect(a.env(id)).toEqual({ CLAUDE_CONFIG_DIR: path.join(tmp, 'config', 'claude-accounts', id) })
    expect(a.env('default')).toEqual({})
    expect(a.env('a000000')).toEqual({})
    // 로그인한 계정 폴더의 이메일 · 요금제를 읽는다
    const dir = a.dirOf(id)!
    fs.writeFileSync(path.join(dir, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'p@example.com' } }))
    expect(a.state().accounts[1]).toMatchObject({ name: 'Pro', email: 'p@example.com', login: true })
  })

  // /usage (11/30): 로그인한 계정만 그 계정 폴더로 사용량을 묻고, 읽은 한도를 남겨 설정 › 에이전트 › 에이전트 계정과 기기관리의 막대도 채운다
  it('사용량: 로그인한 계정 폴더마다 묻고, 맡은 대화 종류 · 이 대화 계정을 붙인다', async () => {
    const a = make()
    setLimitsFile(path.join(tmp, 'agent-limits.json'))
    const id = a.add('Pro').accounts[1]!.id
    use(a, id)
    fs.writeFileSync(path.join(a.dirOf(id)!, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'p@example.com' } }))
    const asked: string[] = []
    const rows = await a.usage(async (env) => { asked.push(env.CLAUDE_CONFIG_DIR!); return { five: { used: 30 }, week: { used: 60 }, at: new Date().toISOString() } }, id)
    setLimitsFile(undefined)
    expect(asked).toEqual([a.dirOf(id)])
    expect(rows).toEqual([
      { name: expect.any(String), roles: ['feedback', 'app', 'project', 'sub', 'record'] },
      { name: 'Pro', roles: ['central'], here: true, limits: expect.objectContaining({ five: { used: 30 }, week: { used: 60 } }) },
    ])
  })

  // 11/30 피드백 「계정」: 한도 가까이 가지 않은 계정은 rate_limit_event에 비율이 없어 목록의 한도가 늘 비었다
  it('목록을 읽을 때 비었거나 오래된 계정만 뒤에서 채우고, 채우면 알리며, 못 받은 계정은 점점 오래 쉰다', async () => {
    const a = make()
    setLimitsFile(path.join(tmp, 'agent-limits.json'))
    const login = (id: string) => fs.writeFileSync(path.join(a.dirOf(id)!, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: `${id}@example.com` } }))
    const ok = a.add('Pro').accounts[1]!.id
    const bad = a.add('Max').accounts[2]!.id
    login(ok); login(bad)
    let clock = Date.now()
    const now = () => clock
    const asked: string[] = []
    const read = async (env: Record<string, string>) => {
      const dir = env.CLAUDE_CONFIG_DIR!
      asked.push(dir)
      return dir === a.dirOf(ok) ? { five: { used: 12 }, at: new Date(clock).toISOString() } : undefined
    }
    let filled = 0
    const settle = () => new Promise((r) => setTimeout(r, 10))
    expect(a.refreshLimits(undefined)).toBe(false)
    expect(a.refreshLimits(read, () => filled++, 30 * 60_000, now)).toBe(true)
    expect(a.refreshLimits(read, () => filled++, 30 * 60_000, now)).toBe(false) // 묻는 중에는 다시 묻지 않는다
    await settle()
    expect(asked.sort()).toEqual([a.dirOf(ok), a.dirOf(bad)].sort())
    expect(filled).toBe(1)
    expect(a.state().accounts.find((x) => x.id === ok)!.limits).toMatchObject({ five: { used: 12 } })
    // 곧바로 다시 읽으면: 채운 계정은 새것, 못 받은 계정은 쉬는 중 → 묻지 않는다
    asked.length = 0
    expect(a.refreshLimits(read, () => filled++, 30 * 60_000, now)).toBe(false)
    // 31분 뒤: 둘 다 다시 묻는다 (못 받은 계정은 30분 쉼). 못 받은 계정만 이번엔 60분 쉰다
    clock += 31 * 60_000
    expect(a.refreshLimits(read, () => filled++, 30 * 60_000, now)).toBe(true)
    await settle()
    expect(asked.sort()).toEqual([a.dirOf(ok), a.dirOf(bad)].sort())
    asked.length = 0
    clock += 31 * 60_000
    expect(a.refreshLimits(read, () => filled++, 30 * 60_000, now)).toBe(true)
    await settle()
    expect(asked).toEqual([a.dirOf(ok)])
    setLimitsFile(undefined)
  })

  // 12/1 맥: 더한 계정은 채워지는데 「이 컴퓨터」 줄만 비어 있었다. 기본 폴더(~/.claude)를 CLAUDE_CONFIG_DIR로 못 박으면
  // Claude Code는 ~/.claude.json 대신 ~/.claude/.claude.json을 읽어 「로그인 안 함」이 된다 (`claude auth status`로 확인)
  it('「이 컴퓨터」 계정의 사용량은 폴더를 못 박지 않고 묻고, 받은 한도는 그 줄에 남는다', async () => {
    vi.stubEnv('CLAUDE_CONFIG_DIR', '')
    const a = make()
    setLimitsFile(path.join(tmp, 'agent-limits.json'))
    fs.mkdirSync(path.join(tmp, 'home'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'home', '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'me@example.com' } }))
    const id = a.add('Pro').accounts[1]!.id
    use(a, id)
    fs.writeFileSync(path.join(a.dirOf(id)!, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'p@example.com' } }))
    const asked: Record<string, string>[] = []
    // 진짜 Claude Code처럼: 기본 폴더를 적어 주면 로그인 안 한 프로필이라 한도가 없다
    const read = async (env: Record<string, string>) => {
      asked.push(env)
      return env.CLAUDE_CONFIG_DIR === path.join(tmp, 'home', '.claude') ? undefined : { five: { used: env.CLAUDE_CONFIG_DIR ? 7 : 40 }, week: { used: 52 }, at: new Date().toISOString() }
    }
    let filled = 0
    expect(a.refreshLimits(read, () => filled++)).toBe(true)
    await new Promise((r) => setTimeout(r, 10))
    expect(asked).toEqual([{ CLAUDE_CONFIG_DIR: '' }, { CLAUDE_CONFIG_DIR: a.dirOf(id) }])
    expect(filled).toBe(1)
    expect(a.state().accounts[0]!.limits).toMatchObject({ five: { used: 40 }, week: { used: 52 } })
    expect(a.state().accounts[1]!.limits).toMatchObject({ five: { used: 7 } })
    // 대화의 /usage도 같은 환경으로 묻는다
    asked.length = 0
    const rows = await a.usage(read, 'default')
    expect(asked).toContainEqual({ CLAUDE_CONFIG_DIR: '' })
    expect(rows[0]).toMatchObject({ here: true, limits: { five: { used: 40 } } })
    // 서버가 CLAUDE_CONFIG_DIR을 받고 떴으면 그 폴더가 이 컴퓨터 계정이다
    vi.stubEnv('CLAUDE_CONFIG_DIR', path.join(tmp, 'elsewhere'))
    fs.mkdirSync(path.join(tmp, 'elsewhere'))
    fs.writeFileSync(path.join(tmp, 'elsewhere', '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'me@example.com' } }))
    asked.length = 0
    await a.usage(read, 'default')
    expect(asked).toContainEqual({ CLAUDE_CONFIG_DIR: path.join(tmp, 'elsewhere') })
    setLimitsFile(undefined)
  })

  // 검토 「한 번에 하나」: 묻기마다 Claude Code를 띄우므로 한 차례 안에서도 계정을 차례로 묻고, 앱을 닫으면 다음 계정으로 가지 않는다
  it('뒤에서 채우기는 계정을 하나씩: 앞 물음이 끝난 뒤에 다음을 묻고, 닫는 중이면 멈춘다', async () => {
    const a = make()
    setLimitsFile(path.join(tmp, 'agent-limits.json'))
    const ids = [a.add('A').accounts[1]!.id, a.add('B').accounts[2]!.id, a.add('C').accounts[3]!.id]
    for (const id of ids) fs.writeFileSync(path.join(a.dirOf(id)!, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: `${id}@example.com` } }))
    const started: string[] = []
    const ends: (() => void)[] = []
    let open = 0
    let most = 0
    const read = (env: Record<string, string>) => {
      started.push(env.CLAUDE_CONFIG_DIR!)
      open++; most = Math.max(most, open)
      return new Promise<undefined>((r) => ends.push(() => { open--; r(undefined) }))
    }
    const settle = () => new Promise((r) => setTimeout(r, 10))
    expect(a.refreshLimits(read)).toBe(true)
    await settle()
    expect(started).toHaveLength(1)
    ends.shift()!()
    await settle()
    expect(started).toHaveLength(2)
    expect(most).toBe(1)
    // 둘째를 묻는 중에 앱을 닫는다: 셋째는 묻지 않고, 새 차례도 시작하지 않는다
    a.stopAll()
    ends.shift()!()
    await settle()
    expect(started).toHaveLength(2)
    expect(a.refreshLimits(read)).toBe(false)
    setLimitsFile(undefined)
  })

  it('SDK 물음이 없어지거나 던져도 조용히: 한도는 그대로, 그 계정은 쉬었다 다시 묻는다', async () => {
    const a = make()
    setLimitsFile(path.join(tmp, 'agent-limits.json'))
    const id = a.add('Pro').accounts[1]!.id
    use(a, id)
    fs.writeFileSync(path.join(a.dirOf(id)!, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'p@example.com' } }))
    let clock = Date.now()
    const now = () => clock
    let calls = 0
    const throwsNow = ((): Promise<undefined> => { calls++; throw new TypeError('usage_EXPERIMENTAL… is not a function') })
    const settle = () => new Promise((r) => setTimeout(r, 10))
    expect(() => a.refreshLimits(throwsNow, undefined, 30 * 60_000, now)).not.toThrow()
    await settle()
    expect(calls).toBe(1)
    expect(a.state().accounts.find((x) => x.id === id)!.limits).toBeUndefined()
    expect(a.refreshLimits(throwsNow, undefined, 30 * 60_000, now)).toBe(false) // 쉬는 중
    clock += 31 * 60_000
    expect(a.refreshLimits(async () => { calls++; throw new Error('gone') }, undefined, 30 * 60_000, now)).toBe(true)
    await settle()
    expect(calls).toBe(2)
    setLimitsFile(undefined)
  })

  it('목록 GET: 화면이 붙인 머리가 있을 때만 채운다 (대화의 루프백 curl · MCP 입구는 채우지 않는다)', async () => {
    const a = make()
    setLimitsFile(path.join(tmp, 'agent-limits.json'))
    const id = a.add('Pro').accounts[1]!.id
    fs.writeFileSync(path.join(a.dirOf(id)!, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'p@example.com' } }))
    let calls = 0
    const app = Fastify()
    registerClaudeAccounts(app, a, false, async () => { calls++; return undefined })
    const get = (headers: Record<string, string>) => app.inject({ method: 'GET', url: '/api/claude-accounts', headers })
    expect((await get({})).statusCode).toBe(200)
    expect((await get({ accept: 'application/json', 'cache-control': 'no-cache' })).statusCode).toBe(200)
    expect((await get({ [SCREEN_HEADER]: '1', 'x-rw-agent': 'claude-code' })).statusCode).toBe(200)
    await new Promise((r) => setTimeout(r, 10))
    expect(calls).toBe(0)
    expect((await get({ [SCREEN_HEADER]: '1' })).statusCode).toBe(200)
    await new Promise((r) => setTimeout(r, 10))
    expect(calls).toBe(1)
    await app.close()
    setLimitsFile(undefined)
  })

  it('중앙은 고른 계정, 나머지 대화는 기본 계정, Claude가 아니면 없음', () => {
    const a = make()
    const id = a.add('Pro').accounts[1]!.id
    use(a, id)
    const book = { claude: a }
    const made = (o: { rid?: string; agent?: string; feedback?: string }, picked?: string) => { const c: Chat = { rid: 'r', agent: 'claude-code', state: 'idle', ...o }; startAccount(c, picked, book); return c }
    expect(made({ rid: '_central' })).toMatchObject({ account: id, accountBy: 'kind' })
    for (const o of [{ rid: '_app', feedback: 'k' }, { rid: '_app' }]) expect(made(o)).toEqual({ agent: 'claude-code', state: 'idle', accountBy: 'kind', ...o })
    expect(made({})).toEqual({ rid: 'r', agent: 'claude-code', state: 'idle', accountBy: 'kind' })
    expect(made({ agent: 'codex', rid: '_central' })).toEqual({ rid: '_central', agent: 'codex', state: 'idle' })
    // 만들 때 고른 계정(이 컴퓨터도)은 직접 고른 것, 없는 계정은 종류를 따른다
    expect(made({}, id)).toMatchObject({ account: id, accountBy: 'pick' })
    expect(made({ rid: '_central' }, 'default')).toEqual({ rid: '_central', agent: 'claude-code', state: 'idle', accountBy: 'pick' })
    expect(made({ rid: '_central' }, 'a000000')).toMatchObject({ account: id, accountBy: 'kind' })
    a.setRole('central', 'default')
    expect(made({ rid: '_central' })).toEqual({ rid: '_central', agent: 'claude-code', state: 'idle', accountBy: 'kind' })
    expect(() => a.setRole('central', 'a123456')).toThrow()
  })

  // 12/1 피드백 「대화 종류별 계정이 이미 열린 대화에 적용되지 않음」: 만들 때 복사해 굳히지 않고 한 규칙으로 정한다
  it('한 규칙: 직접 고른 계정 → 기본 계정(중앙은 고른 계정) → 이 컴퓨터', () => {
    const a = make()
    const pro = a.add('Pro').accounts[1]!.id, team = a.add('Team').accounts[2]!.id
    use(a, pro)
    const book = { claude: a }
    // 중앙은 Pro. 나머지는 기본 계정을 정하지 않아 이 컴퓨터
    expect(accountOf(book, { rid: '_central', agent: 'claude-code' })).toEqual({ id: pro, by: 'kind' })
    expect(accountOf(book, { rid: 'r', agent: 'claude-code' })).toEqual({ by: 'kind' })
    a.setRole('base', team)
    expect(accountOf(book, { rid: 'r', agent: 'claude-code' })).toEqual({ id: team, by: 'kind' })
    // 직접 고른 계정이 종류보다 앞선다 (이 컴퓨터를 고른 것도)
    expect(accountOf(book, { rid: '_central', agent: 'claude-code', account: team, accountBy: 'pick' })).toEqual({ id: team, by: 'pick' })
    expect(accountOf(book, { rid: '_central', agent: 'claude-code', accountBy: 'pick' })).toEqual({ by: 'pick' })
    // 종류를 따르는 대화는 적어 둔 계정이 아니라 지금 설정을 본다
    a.setRole('central', team)
    expect(accountOf(book, { rid: '_central', agent: 'claude-code', account: pro, accountBy: 'kind' })).toEqual({ id: team, by: 'kind' })
    expect(accountOf(book, { rid: 'r', agent: 'gemini' })).toBeUndefined()
  })

  describe('종류마다 고른 옛 계정을 기본 하나로 합치기 (12/26 사용자 결정)', () => {
    const SUB = { oauthAccount: { emailAddress: 'a@example.com', organizationType: 'claude_max', billingType: 'stripe_subscription' } }
    const KEYS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CONFIG_DIR']
    const appKid = { rid: '_app', parent: 'c1', agent: 'claude-code' }, project = { rid: 'r', agent: 'claude-code' }, central = { rid: '_central', agent: 'claude-code' }
    const record = { rid: 'r', record: { target: 'records', id: 'x' }, agent: 'claude-code' }
    /** 이 컴퓨터 · 구독 · 콘솔. extra = 이 컴퓨터(기본 계정)의 추가 사용량 답 (없으면 확인하지 못함) */
    const setup = (extra?: 'on' | 'off') => {
      const a = make()
      for (const k of KEYS) vi.stubEnv(k, undefined)
      setLimitsFile(path.join(tmp, 'limits.json'))
      fs.mkdirSync(path.join(tmp, 'home'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'home', '.claude.json'), JSON.stringify(SUB))
      const home = path.join(tmp, 'home', '.claude')
      if (extra) saveClaudeLimits(home, { at: new Date().toISOString(), extra })
      const pro = a.add('Pro').accounts.at(-1)!.id, bill = a.add('콘솔', 'console').accounts.at(-1)!.id
      return { a, book: { claude: a }, pro, bill }
    }
    afterEach(() => setLimitsFile(undefined))

    it('기본 계정이 돈이 들지 않는 것이 확인되면 모두 기본 계정으로 옮기고 한 번 알린다. 중앙은 그대로, 옛 값은 파일에 남는다', () => {
      const { a, book, pro, bill } = setup('off')
      oldRoles({ central: pro, project: pro, app: bill })
      // 합치기 전에는 옛 규칙 그대로
      expect(accountOf(book, record)).toEqual({ id: pro, by: 'kind' })
      a.settleKinds()
      for (const c of [appKid, project, record, { ...appKid, feedback: 'f' }]) expect(accountOf(book, c)).toEqual({ by: 'kind' })
      expect(accountOf(book, central)).toEqual({ id: pro, by: 'kind' })
      expect(a.state()).toMatchObject({ old: { held: false, roles: { project: pro, app: bill } }, unset: ['feedback', 'app', 'project', 'sub', 'record'] })
      expect(saved().roles).toEqual({ central: pro, project: pro, app: bill })
      // 사용자가 기본 계정을 고르면(확인도 같은 길) 안내가 사라진다
      expect(a.setRole('base', 'default').old).toBeUndefined()
      a.settleKinds()
      expect(a.state().old).toBeUndefined()
    })

    it.each([['추가 사용량이 켜짐', 'on' as const], ['확인하지 못함', undefined]])('기본 계정이 돈이 들 수 있으면(%s) 종류마다 쓰던 계정을 그대로 쓰고, 사용자가 고를 때까지 바꾸지 않는다', (_why, extra) => {
      const { a, book, pro } = setup(extra)
      oldRoles({ project: pro, app: pro })
      a.settleKinds()
      expect(accountOf(book, appKid)).toEqual({ id: pro, by: 'kind' })
      expect(accountOf(book, project)).toEqual({ id: pro, by: 'kind' })
      expect(accountOf(book, record)).toEqual({ id: pro, by: 'kind' })
      expect(accountOf(book, { ...appKid, feedback: 'f' })).toEqual({ by: 'kind' })
      expect(a.state().old).toEqual({ held: true, roles: { project: pro, app: pro } })
      // 나중에 확인되어도 앱이 스스로 옮기지 않는다
      saveClaudeLimits(path.join(tmp, 'home', '.claude'), { at: new Date().toISOString(), extra: 'off' })
      a.settleKinds()
      expect(accountOf(book, project)).toEqual({ id: pro, by: 'kind' })
      // 중앙 계정을 고르는 것은 이 선택이 아니다
      a.setRole('central', pro)
      expect(a.state().old?.held).toBe(true)
      a.setRole('base', pro)
      expect(a.state().old).toBeUndefined()
      expect(accountOf(book, { ...appKid, feedback: 'f' })).toEqual({ id: pro, by: 'kind' })
    })

    it('기본이 콘솔 계정이면 옛 계정을 그대로 쓰고, 사용자가 직접 고른 콘솔 기본은 그 선택대로다', () => {
      const { a, book, pro, bill } = setup('off')
      oldRoles({ project: pro }, bill)
      a.settleKinds()
      expect(accountOf(book, project)).toEqual({ id: pro, by: 'kind' })
      expect(a.state().old?.held).toBe(true)
      a.setRole('base', bill)
      expect(accountOf(book, project)).toEqual({ id: bill, by: 'kind' })
    })

    it('합친 뒤 기본 계정에 돈이 들게 되면 전에 고른 계정으로 돌아가고, 답이 오래된 것만으로는 바꾸지 않는다', () => {
      const { a, book, pro } = setup('off')
      const home = path.join(tmp, 'home', '.claude')
      oldRoles({ project: pro })
      a.settleKinds()
      expect(accountOf(book, project)).toEqual({ by: 'kind' })
      saveClaudeLimits(home, { at: '2026-01-01T00:00:00.000Z', extra: 'off' })
      expect(accountOf(book, project)).toEqual({ by: 'kind' })
      saveClaudeLimits(home, { at: new Date().toISOString(), extra: 'on' })
      expect(accountOf(book, project)).toEqual({ id: pro, by: 'kind' })
      expect(a.state().old).toEqual({ held: true, roles: { project: pro } })
    })

    it('계정을 빼서 대화가 돈이 들 수 있는 계정으로 넘어가게 되면 빼지 않는다. 사용자가 쓸 계정을 고르면 뺀다', () => {
      const { a, pro } = setup(undefined)
      const two = a.add('Two').accounts.at(-1)!.id
      // 저절로 합친 것도, 사용자가 기본을 고른 것도 같다
      fs.writeFileSync(bookFile(), JSON.stringify({ ...saved(), base: two, roles: { project: pro }, kinds: 'moved' }))
      expect(() => removeHere(a, two)).toThrow(/돈이 들 수 있/)
      a.setRole('base', two)
      expect(() => removeHere(a, two)).toThrow(/돈이 들 수 있/)
      expect(a.state().base).toBe(two); expect(fs.existsSync(a.dirOf(two)!)).toBe(true)
      a.setRole('base', 'default')
      expect(removeHere(a, two).base).toBe('default')
    })

    it('다른 기기에서 뺀 기본 계정: 돈이 들 수 있는 이 컴퓨터로 가지 않고 전에 고른 계정으로 돌아간다', () => {
      const { a, book, pro } = setup(undefined)
      const two = a.add('Two').accounts.at(-1)!.id
      fs.writeFileSync(path.join(a.dirOf(two)!, '.claude.json'), JSON.stringify(SUB))
      saveClaudeLimits(a.dirOf(two)!, { at: new Date().toISOString(), extra: 'off' })
      oldRoles({ project: pro }, two)
      a.settleKinds()
      expect(accountOf(book, project)).toEqual({ id: two, by: 'kind' })
      a.remove(two)
      expect(accountOf(book, project)).toEqual({ id: pro, by: 'kind' })
    })

    it('고른 옛 계정이 없거나 기본과 같으면 아무것도 적지 않고 알리지 않는다', () => {
      const { a, pro } = setup()
      const before = fs.readFileSync(bookFile(), 'utf8')
      a.settleKinds()
      expect(fs.readFileSync(bookFile(), 'utf8')).toBe(before)
      oldRoles({ central: pro, project: 'default' })
      a.settleKinds()
      expect(saved().kinds).toBeUndefined()
      expect(a.state().old).toBeUndefined()
      expect(() => a.setRole('base', 'kind')).toThrow()
    })
  })

  it('12/1 전에 만든 대화: 계정이 비었거나 종류의 계정과 같으면 종류를 따르고, 다른 계정이면 직접 고른 것으로 둔다', () => {
    const a = make()
    const pro = a.add('Pro').accounts[1]!.id, team = a.add('Team').accounts[2]!.id
    use(a, pro)
    const book = { claude: a }
    // 피드백의 그 대화: 오래전에 연 중앙, 계정이 비어 「이 컴퓨터」로 돌았다 → 중앙의 계정으로
    const old: Chat = { rid: '_central', agent: 'claude-code', state: 'idle' }
    expect(syncAccount(old, book)).toBe(true)
    expect(old).toMatchObject({ account: pro, accountBy: 'kind' })
    expect(syncAccount(old, book)).toBe(false)
    const same: Chat = { rid: '_central', agent: 'claude-code', state: 'idle', account: pro }
    syncAccount(same, book)
    expect(same).toMatchObject({ account: pro, accountBy: 'kind' })
    const other: Chat = { rid: '_central', agent: 'claude-code', state: 'idle', account: team }
    syncAccount(other, book)
    expect(other).toMatchObject({ account: team, accountBy: 'pick' })
  })

  it('중앙이 쓸 계정을 바꾸면 고르지 않은 중앙 대화가 따라가며 세션을 옮기고, 직접 고른 대화는 그대로다', () => {
    const a = make()
    const pro = a.add('Pro').accounts[1]!.id, team = a.add('Team').accounts[2]!.id
    use(a, pro)
    const book = { claude: a }
    const from = path.join(a.dirOf(pro)!, 'projects', '-w')
    fs.mkdirSync(from, { recursive: true })
    fs.writeFileSync(path.join(from, 's1.jsonl'), '{}\n')
    const follows: Chat = { rid: '_central', agent: 'claude-code', state: 'idle' }
    startAccount(follows, undefined, book)
    const pinned: Chat = { rid: '_central', agent: 'claude-code', state: 'idle' }
    startAccount(pinned, pro, book)
    follows.sessionId = pinned.sessionId = 's1'
    a.setRole('central', team)
    expect(syncAccount(follows, book)).toBe(true)
    expect(follows).toMatchObject({ account: team, accountBy: 'kind', sessionId: 's1' })
    expect(fs.existsSync(path.join(a.dirOf(team)!, 'projects', '-w', 's1.jsonl'))).toBe(true)
    expect(syncAccount(pinned, book)).toBe(false)
    expect(pinned).toMatchObject({ account: pro, accountBy: 'pick' })
    // 직접 고른 것을 풀면(kind) 종류를 따른다. 같은 계정을 고르면 계정은 그대로이고 직접 고른 것으로만 적는다(일하는 중에도)
    switchAccount(pinned, 'kind', book)
    expect(pinned).toMatchObject({ account: team, accountBy: 'kind' })
    switchAccount(Object.assign(pinned, { state: 'running' }), team, book)
    expect(pinned).toMatchObject({ account: team, accountBy: 'pick' })
    expect(() => switchAccount(pinned, 'kind', book)).not.toThrow()
    expect(() => switchAccount(pinned, pro, book)).toThrow(/일하는 중/)
  })

  it('지워진 계정이 남은 대화는 규칙의 다음 단계로 내려가고, 그 계정에 있던 세션은 잇지 않는다', () => {
    const a = make()
    const pro = a.add('Pro').accounts[1]!.id, team = a.add('Team').accounts[2]!.id
    use(a, pro)
    const book = { claude: a }
    const pinned: Chat = { rid: 'r', agent: 'claude-code', state: 'idle', account: team, accountBy: 'pick', sessionId: 's1' }
    const central: Chat = { rid: '_central', agent: 'claude-code', state: 'idle', account: team, accountBy: 'pick', sessionId: 's2' }
    a.remove(team)
    // 프로젝트 대화: 종류도 기본 계정도 없어 이 컴퓨터. 중앙: 중앙의 계정
    expect(syncAccount(pinned, book)).toBe(true)
    expect(pinned).toEqual({ rid: 'r', agent: 'claude-code', state: 'idle', accountBy: 'kind' })
    syncAccount(central, book)
    expect(central).toEqual({ rid: '_central', agent: 'claude-code', state: 'idle', account: pro, accountBy: 'kind' })
    expect(accountEnv(book, pinned)).toEqual({})
  })

  it('기본 계정: 중앙 밖의 모든 대화가 따르고, 이 컴퓨터를 고른 중앙 · 대화에는 폴더를 못 박지 않고 빈 값으로 알린다', () => {
    vi.stubEnv('CLAUDE_CONFIG_DIR', undefined)
    const a = make()
    const id = a.add('Pro').accounts[1]!.id
    a.setRole('central', 'default')
    const s = a.setRole('base', id)
    expect(s.base).toBe(id)
    expect(s.roles).toEqual({ central: 'default', feedback: id, app: id, project: id, sub: id, record: id })
    // 기본 폴더(~/.claude)로 적으면 Claude Code가 다른 키체인 항목에서 로그인을 찾는다 (12/27 피드백 「이 컴퓨터」)
    expect(a.env(undefined)).toEqual({ CLAUDE_CONFIG_DIR: '' })
    // 서버가 폴더를 받고 떴으면 그 폴더가 이 컴퓨터 계정이다
    vi.stubEnv('CLAUDE_CONFIG_DIR', '/elsewhere')
    expect(a.env(undefined)).toEqual({ CLAUDE_CONFIG_DIR: '/elsewhere' })
    vi.unstubAllEnvs()
    expect(a.remove(id).base).toBe('default')
    expect(a.env(undefined)).toEqual({})
  })

  it('계정을 빼면 폴더를 지우고 그 계정을 쓰던 종류는 기본으로', () => {
    const a = make()
    const id = a.add('Pro').accounts[1]!.id
    use(a, id)
    const dir = a.dirOf(id)!
    const s = a.remove(id)
    expect(s.accounts.map((x) => x.id)).toEqual(['default'])
    expect(s.roles).toEqual({ central: 'default', feedback: 'default', app: 'default', project: 'default', sub: 'default', record: 'default' })
    expect(fs.existsSync(dir)).toBe(false)
    expect(() => a.remove('default')).toThrow()
  })

  const signIn = (file: string, email: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ oauthAccount: { emailAddress: email } })) }

  it('이름 수정 (12/26 피드백): 더한 계정은 이름만 바뀌고, 기기 기본 로그인에 붙인 이름은 그 이메일로 로그인한 동안만 보인다', () => {
    const a = make()
    const id = a.add('Pro').accounts[1]!.id
    expect(a.rename(id, ' 연구용 ').accounts[1]).toMatchObject({ id, name: '연구용' })
    expect(() => a.rename(id, ' ')).toThrow()
    expect(() => a.rename('a000000', 'x')).toThrow()
    // 로그인 전에는 붙일 계정이 없다
    expect(() => a.rename('default', '내 계정')).toThrow()
    const home = path.join(tmp, 'home', '.claude.json')
    signIn(home, 'one@example.com')
    const before = a.state().accounts[0]!
    expect(before.named).toBeUndefined()
    expect(a.rename('default', '내 계정').accounts[0]).toMatchObject({ name: '내 계정', named: true, email: 'one@example.com' })
    // 다른 계정으로 로그인하면 옛 이름이 붙지 않는다
    signIn(home, 'two@example.com')
    expect(a.state().accounts[0]).toMatchObject({ name: before.name, email: 'two@example.com' })
    expect(a.state().accounts[0]!.named).toBeUndefined()
    signIn(home, 'one@example.com')
    expect(a.rename('default', '').accounts[0]).toEqual(before)
  })

  it('기본 로그인에 붙인 이름은 기기 알림에 싣지 않는다: 실으면 걸어 둔 기기 로그아웃이 끝나지 않는다 (12/26 독립 검토)', async () => {
    const a = make()
    signIn(path.join(tmp, 'home', '.claude.json'), 'one@example.com')
    a.rename('default', '내 계정')
    const app = Fastify()
    registerClaudeAccounts(app, a, false)
    const beat = () => ({ name: 'mac-b', os: 'x', seen: '', accounts: deviceAccounts().filter((x) => x.kind === 'claude') })
    expect(beat().accounts).toHaveLength(1)
    expect(beat().accounts[0]).not.toHaveProperty('name')
    const hub = new DeviceHub()
    hub.beat(beat())
    hub.requestLogout('mac-b')
    expect(hub.beat(beat()).logout).toBe(true)
    expect(hub.beat(beat()).logout).toBe(false)
    await app.close()
  })

  it('로그아웃 (12/26 피드백): 더한 계정은 줄과 폴더가 남고, 기기 기본 로그인에는 폴더를 못 박지 않는다', async () => {
    vi.stubEnv('CLAUDE_CONFIG_DIR', undefined)
    make()
    const log = path.join(tmp, 'log'), cli = path.join(tmp, 'claude'), home = path.join(tmp, 'home')
    // 로그인이 든 파일을 지우고 받은 폴더를 적는 가짜 claude
    fs.writeFileSync(cli, `#!/bin/sh\n[ "$2" = logout ] || exit 0\necho "\${CLAUDE_CONFIG_DIR-none}" >> "${log}"\nrm -f "\${CLAUDE_CONFIG_DIR-${home}}/.claude.json"\n`, { mode: 0o755 })
    const a = new ClaudeAccounts(path.join(tmp, 'config'), { cli: () => cli, home, global: true })
    try {
      const id = a.add('Pro').accounts[1]!.id, dir = a.dirOf(id)!
      signIn(path.join(dir, '.claude.json'), 'p@example.com')
      signIn(path.join(home, '.claude.json'), 'one@example.com')
      // 더한 계정이 기본 계정이어도 기기 기본 로그인을 로그아웃하면 그것만 빠진다
      a.setRole('base', id)
      expect((await a.logout('default')).accounts.map((x) => x.login)).toEqual([false, true])
      const s = await a.logout(id)
      expect(s.accounts.map((x) => [x.name, x.login])).toEqual([[expect.any(String), false], ['Pro', false]])
      expect(s.base).toBe(id)
      expect(fs.existsSync(dir)).toBe(true)
      expect(fs.readFileSync(log, 'utf8').trim().split('\n')).toEqual(['none', dir])
      await expect(a.logout('a000000')).rejects.toThrow()
    } finally { setClaudeBaseDir(() => undefined) }
  })

  it('로그아웃 명령이 끝나도 로그인이 남아 있으면 못 했다고 알리고, 예제 모드에서는 하지 않는다', async () => {
    const a = make()
    signIn(path.join(tmp, 'home', '.claude.json'), 'one@example.com')
    await expect(a.logout('default')).rejects.toThrow(/로그아웃하지 못했습니다/)
    const app = Fastify()
    const logout = vi.spyOn(a, 'logout')
    registerClaudeAccounts(app, a, true)
    expect((await app.inject({ method: 'POST', url: '/api/claude-accounts/default/logout', headers: { [SCREEN_HEADER]: '1' } })).statusCode).toBeGreaterThanOrEqual(400)
    expect(logout).not.toHaveBeenCalled()
    await app.close()
  })

  it('대화의 계정을 바꾸면 세션 파일을 옮겨 잇고, 일하는 중에는 막는다', () => {
    const a = make()
    const id = a.add('Pro').accounts[1]!.id
    use(a, id)
    const from = path.join(tmp, 'home', '.claude', 'projects', '-w-app')
    fs.mkdirSync(from, { recursive: true })
    fs.writeFileSync(path.join(from, 's1.jsonl'), '{}\n')
    const c: Chat = { rid: 'r', sessionId: 's1', agent: 'claude-code', state: 'idle' }
    switchAccount(c, id, { claude: a })
    expect(c).toMatchObject({ account: id, accountBy: 'pick', sessionId: 's1' })
    expect(fs.existsSync(path.join(a.dirOf(id)!, 'projects', '-w-app', 's1.jsonl'))).toBe(true)
    expect(() => switchAccount({ ...c, state: 'running' }, 'default', { claude: a })).toThrow(/일하는 중/)
    // 세션 파일이 없으면 새 세션으로
    const d: Chat = { rid: 'r', sessionId: 'nope', agent: 'claude-code', state: 'idle', account: id }
    switchAccount(d, 'default', { claude: a })
    expect(d).toEqual({ rid: 'r', agent: 'claude-code', state: 'idle', accountBy: 'pick' })
    expect(() => switchAccount({ rid: 'r', agent: 'codex', state: 'idle' }, id, { claude: a })).toThrow()
  })

  it('로그인 출력에서 주소를 찾는다', () => {
    expect(loginUrl('Opening browser…\nhttps://claude.ai/oauth/authorize?code=true&x=1\nPaste code here if prompted >')).toBe('https://claude.ai/oauth/authorize?code=true&x=1')
    expect(loginUrl('nothing')).toBeUndefined()
    expect(moveSession('/nope', '/nope2', 'x')).toBe(false)
  })

  describe('로그인이 닫힌 까닭', () => {
    /** 가짜 CLI로 로그인을 띄운다. 닫힘 처리까지 끝났는지는 자식의 close로 안다 */
    const signIn = (body: string | null) => {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-acct-'))
      const cli = path.join(tmp, 'cli')
      if (body !== null) fs.writeFileSync(cli, `#!/bin/sh\n${body}\n`, { mode: 0o755 })
      const a = new ClaudeAccounts(path.join(tmp, 'config'), { cli: () => cli, home: path.join(tmp, 'home') })
      const id = a.add('Pro').accounts[1]!.id
      a.login(id)
      const { proc } = (a as unknown as { signing: Map<string, { proc: ChildProcess }> }).signing.get(id)!
      return { signing: () => a.state().accounts[1]!.signing, closed: new Promise<void>((r) => { proc.once('close', () => r()) }) }
    }
    afterEach(() => { vi.useRealTimers() })

    it('10분을 넘겨 닫으면 CLI가 끝난 뒤에도 그 까닭이 남는다', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      const s = signIn('echo "If the browser did not open, visit: https://claude.ai/oauth/authorize?code=true"\nexec sleep 60')
      await vi.waitFor(() => expect(s.signing()?.url).toContain('https://claude.ai/'), { timeout: 10_000 })
      vi.advanceTimersByTime(10 * 60_000)
      await s.closed
      expect(s.signing()?.error).toBe('10분 안에 로그인하지 않아 닫았습니다')
    })

    it('CLI가 스스로 실패하면 마지막 출력 줄이 까닭이다', async () => {
      const s = signIn('echo first\necho "Login failed: bad code"\nexit 1')
      await s.closed
      expect(s.signing()?.error).toBe('Login failed: bad code')
    })

    it('CLI를 실행하지 못하면 그 오류가 남는다', async () => {
      const s = signIn(null)
      await s.closed
      expect(s.signing()?.error).toContain('ENOENT')
    })
  })
})

describe('Codex 계정 (11/20 시안 4절)', () => {
  const makeCodex = () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-acct-'))
    return new ClaudeAccounts(path.join(tmp, 'config'), { cli: () => '/usr/bin/true', home: path.join(tmp, 'home'), kind: 'codex' })
  }
  const jwt = (claims: object) => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.y`

  it('계정 폴더를 CODEX_HOME으로 주고, 이 컴퓨터 설정(config.toml)을 복사하며, auth.json에서 이메일 · 한도를 읽는다', () => {
    const a = makeCodex()
    fs.mkdirSync(path.join(tmp, 'home', '.codex'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'home', '.codex', 'config.toml'), 'model = "gpt-x"\n')
    const s = a.add('Plus')
    expect(s.kind).toBe('codex')
    const id = s.accounts[1]!.id
    const dir = a.dirOf(id)!
    expect(dir).toBe(path.join(tmp, 'config', 'codex-accounts', id))
    expect(a.env(id)).toEqual({ CODEX_HOME: dir })
    expect(fs.readFileSync(path.join(dir, 'config.toml'), 'utf8')).toContain('gpt-x')
    expect(fs.existsSync(path.join(dir, 'auth.json'))).toBe(false)
    fs.writeFileSync(path.join(dir, 'auth.json'), JSON.stringify({ tokens: { id_token: jwt({ email: 'c@example.com', 'https://api.openai.com/auth': { chatgpt_plan_type: 'plus' } }) } }))
    const day = path.join(dir, 'sessions', '2026', '11', '20')
    fs.mkdirSync(day, { recursive: true })
    const later = Math.floor(Date.now() / 1000) + 3600
    fs.writeFileSync(path.join(day, 'rollout-2026-11-20T01-00-00-s9.jsonl'), `${JSON.stringify({ timestamp: new Date().toISOString(), type: 'event_msg', payload: { type: 'token_count', rate_limits: { primary: { used_percent: 12.5, window_minutes: 300, resets_at: later }, secondary: { used_percent: 81, window_minutes: 10080, resets_at: later } } } })}\n`)
    expect(a.state().accounts[1]).toMatchObject({ email: 'c@example.com', plan: 'Plus', login: true, limits: { five: { used: 12.5 }, week: { used: 81 } } })
    // Codex 대화는 Codex 계정으로, 환경은 CODEX_HOME
    const book = { codex: a }
    a.setRole('base', id)
    expect(accountOf(book, { rid: 'r', agent: 'codex' })).toEqual({ id, by: 'kind' })
    expect(accountOf(book, { rid: 'r', agent: 'claude-code' })).toBeUndefined()
    expect(accountEnv(book, { agent: 'codex', account: id })).toEqual({ CODEX_HOME: dir })
    // 대화를 옮기면 rollout 파일을 같은 자리로
    const c: Chat = { rid: 'r', agent: 'codex', state: 'idle', account: id, sessionId: 's9' }
    switchAccount(c, 'default', book)
    expect(c).toEqual({ rid: 'r', agent: 'codex', state: 'idle', sessionId: 's9', accountBy: 'pick' })
    expect(fs.existsSync(path.join(tmp, 'home', '.codex', 'sessions', '2026', '11', '20', 'rollout-2026-11-20T01-00-00-s9.jsonl'))).toBe(true)
    expect(moveCodexSession(dir, path.join(tmp, 'x'), 'nope')).toBe(false)
  })

  /**
   * 가짜 codex: 받은 CODEX_HOME을 적고, 그 폴더의 로그인(auth.json · 키체인 대신 keyring)만 지운다. `login status`는 keyring이 있으면 로그인됨.
   * CODEX_HOME을 임시 폴더로 못 박아 이 컴퓨터의 진짜 ~/.codex를 보지 않는다
   */
  const signedIn = () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-acct-'))
    const log = path.join(tmp, 'log'), cli = path.join(tmp, 'codex'), main = path.join(tmp, 'home', '.codex')
    vi.stubEnv('CODEX_HOME', main)
    fs.writeFileSync(cli, `#!/bin/sh\n[ "$1 $2" = "login status" ] && { [ -f "$CODEX_HOME/keyring" ]; exit $?; }\n[ "$1" = logout ] || exit 0\necho "\${CODEX_HOME-none}" >> "${log}"\nrm -f "$CODEX_HOME/auth.json" "$CODEX_HOME/keyring"\n`, { mode: 0o755 })
    const a = new ClaudeAccounts(path.join(tmp, 'config'), { cli: () => cli, home: path.join(tmp, 'home'), kind: 'codex' })
    const signIn = (dir: string, email: string) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'auth.json'), JSON.stringify({ tokens: { id_token: jwt({ email }) } })) }
    const app = Fastify()
    registerClaudeAccounts(app, a, false)
    const logout = (id: string) => app.inject({ method: 'POST', url: `/api/codex-accounts/${id}/logout`, headers: { [SCREEN_HEADER]: '1' } })
    return { a, app, cli, main, signIn, logout, homes: () => fs.readFileSync(log, 'utf8').trim().split('\n') }
  }

  it('로그아웃: 고른 계정의 폴더를 CODEX_HOME으로 넘기고, 이 컴퓨터의 기본 로그인은 남는다', async () => {
    const { a, app, main, signIn, logout, homes } = signedIn()
    const id = a.add('Plus').accounts[1]!.id, dir = a.dirOf(id)!
    signIn(main, 'one@example.com')
    signIn(dir, 'c@example.com')
    const r = await logout(id)
    expect(r.statusCode).toBe(200)
    expect(r.json<{ accounts: { login: boolean }[] }>().accounts.map((x) => x.login)).toEqual([true, false])
    expect(homes()).toEqual([dir])
    expect(fs.existsSync(path.join(main, 'auth.json'))).toBe(true)
    // 기본 로그인을 로그아웃하면 더한 계정은 남는다
    signIn(dir, 'c@example.com')
    expect((await logout('default')).json<{ accounts: { login: boolean }[] }>().accounts.map((x) => x.login)).toEqual([false, true])
    expect(homes()).toEqual([dir, main])
    await app.close()
  })

  it('로그아웃: 5초 동안 기억한 「로그인됨」을 버려 바로 로그아웃으로 보인다', async () => {
    const { app, cli, main, logout } = signedIn()
    // auth.json이 없고 키체인에 둔 로그인만 `codex login status`로 묻고 기억한다
    fs.mkdirSync(main, { recursive: true })
    const key = path.join(main, 'keyring')
    fs.writeFileSync(key, '')
    expect(codexLoggedIn(cli)).toBe(true)
    // 기억이 정말 쓰이는지 먼저 본다: 로그인이 사라져도 5초 동안은 그대로 답한다
    fs.rmSync(key)
    expect(codexLoggedIn(cli)).toBe(true)
    fs.writeFileSync(key, '')
    expect((await logout('default')).statusCode).toBe(200)
    expect(codexLoggedIn(cli)).toBe(false)
    await app.close()
  })
})

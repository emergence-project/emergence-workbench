// 앱 이력의 오류 (12/27): 묶기 · 가리기 · 줄이기 · 고친 PR과 재발 · 저절로 도는 일 · API
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ErrorsReply } from '@rw/core/contract/appHistory'
import { CentralChats } from './agentCentral.js'
import { noteFailedTurn } from './agentFailedTurn.js'
import { buildApp } from './app.js'
import { AppHistory, compact, crashErrorId, errorId, errorTitle, noteCrash, noteUnboxed, setAppHistory } from './appHistory.js'
import { gitFixes, LIST_LINES, readErrors, sameError, type Fixes } from './appHistoryRead.js'
import { errorLog, loop } from './scheduler.js'

let tmp = ''
beforeAll(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-hist-')) })
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
let n = 0
const fresh = (app?: string, now?: () => Date) => new AppHistory(path.join(tmp, `c${n++}`), app, now)
const none: Fixes = { of: () => undefined, has: async () => false }

describe('같은 오류는 하나로', () => {
  // 앞은 실제로 난 오류 글의 꼴(git · Node · 에이전트 · Fastify), 시각 · id · 경로만 다르다
  it.each([
    ["ENOENT: no such file or directory, open '/Users/a/.config/x/agent-chats/2026-12-27-ab12cd34.json'", "ENOENT: no such file or directory, open '/Users/b/lab/notes/2026-11-02-99ffee00.json'"],
    ['Command failed: git -C /Users/a/GitHub/one fetch origin', 'Command failed: git -C /home/b/two/three fetch origin'],
    ['connect ECONNREFUSED 127.0.0.1:52114', 'connect ECONNREFUSED 127.0.0.1:61873'],
    ['fatal: bad object 9f1c2d3e4f5061728394a5b6c7d8e9f001122334', 'fatal: bad object 0a1b2c3d4e5f60718293a4b5c6d7e8f901234567'],
    ['timeout after 30012ms at 2026-12-27T14:02:11.120Z', 'timeout after 45100ms at 2026-12-20T01:22:00Z'],
    ['session 3f2b8c1e-1111-4222-8333-444455556666 not found', 'session 9a2b8c1e-aaaa-4bbb-8ccc-ddddeeeeffff not found'],
  ])('%s', (a, b) => {
    expect(errorTitle(a)).toBe(errorTitle(b))
    expect(errorId('job', errorTitle(a))).toMatch(/^e-[0-9a-f]{6}$/)
  })
  it('까닭이 다르면 묶지 않는다: 종료 코드, HTTP 상태, 에이전트의 stderr, 난 곳', () => {
    expect(errorTitle('exited with code 1')).not.toBe(errorTitle('exited with code 143'))
    expect(errorTitle('500 GET /api/x: a')).not.toBe(errorTitle('503 GET /api/x: a'))
    expect(crashErrorId('Claude Code process exited with code 1\nError: spawn EBADF')).not.toBe(crashErrorId('Claude Code process exited with code 1\nError: read ECONNRESET'))
    expect(errorId('job', 'x')).not.toBe(errorId('server', 'x'))
  })
  it('횟수 · 처음 · 마지막을 읽을 때 센다', () => {
    let at = new Date('2026-12-20T00:00:00Z')
    const h = fresh('aaaaaaa', () => at)
    h.error({ kind: 'job', title: '백업: x 1234567' })
    at = new Date('2026-12-21T00:00:00Z')
    h.error({ kind: 'job', title: '백업: x 7654321' })
    expect(h.errors()).toMatchObject([{ count: 2, first: '2026-12-20T00:00:00.000Z', last: '2026-12-21T00:00:00.000Z' }])
    expect(fs.readFileSync(h.file, 'utf8').trimEnd().split('\n')).toHaveLength(2)
  })
})

describe('적지 않는 것', () => {
  it('이메일 · 열쇠 · 홈 폴더 이름은 가린다', () => {
    const h = fresh(), fake = `sk-ant-${'a1'.repeat(12)}`
    h.error({ kind: 'server', title: 'bad me@example.org', text: `token=abc123def456ghi\n${fake}\n${os.homedir()}/x\n/Users/somebody/y` })
    const raw = fs.readFileSync(h.file, 'utf8')
    for (const s of ['me@example.org', 'abc123def456ghi', fake, os.homedir(), 'somebody']) expect(raw, s).not.toContain(s)
  })
  it('콘솔 지출 한도로 멈춘 것은 앱의 오류가 아니다', () => {
    const h = fresh()
    setAppHistory(h)
    noteCrash('콘솔 크레딧이 다 되어 이 대화를 멈췄습니다. 콘솔(platform.claude.com)의 …', 'c-1')
    noteCrash('Claude Code process exited with code 1', 'c-1')
    expect(h.errors().map((g) => g.title)).toEqual(['Claude Code process exited with code 1'])
  })
  it('오류로 끝난 차례는 적고, 로그인 · 한도로 끝난 것은 적지 않는다', () => {
    const h = fresh()
    setAppHistory(h)
    for (const e of ["You've hit your 5-hour limit · resets 1:20pm (Asia/Seoul)", 'Not logged in · Please run /login', 'Your credit balance is too low to access the Anthropic API']) noteFailedTurn(e, 'c-1')
    expect(h.errors()).toEqual([])
    for (const id of ['req_011CSHoEeqs5C35K2UUqR7Fy', 'req_011CSHoEeqs5C35K2UUqR8Gz']) noteFailedTurn(`API Error: 500 internal server error (${id})`, 'c-1')
    expect(h.errors()).toMatchObject([{ kind: 'chat', count: 2 }])
  })
  it('대화의 차례가 오류로 끝나면 비정상 종료가 아니어도 한 번 적힌다', async () => {
    const h = fresh(), dir = path.join(tmp, 'turn')
    setAppHistory(h)
    const chats = new CentralChats({ dir, runner: async function* () { yield { type: 'session', id: 's' }; yield { type: 'result', ok: false, error: 'API Error: 500 internal server error' } }, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {} })
    const c = chats.create({ rid: 'x', text: 'a' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('error'))
    expect(h.errors()).toMatchObject([{ kind: 'chat', title: 'API Error: 500 internal server error', count: 1, hits: [{ chat: c.id }] }])
    chats.stopAll()
  })
  it('Codex 격리의 실패는 단계와 오류를 적고, 오류 안에 든 JSON 글의 열쇠도 가린다', () => {
    const h = fresh()
    setAppHistory(h)
    noteUnboxed('open', JSON.stringify(['Internal error', { data: { details: '{"token":"abc123def456ghi"}\nbad profile' } }]), 'c-1')
    const [g] = h.errors()
    expect(g).toMatchObject({ kind: 'chat', title: expect.stringMatching(/^Codex isolation, open: \["Internal error"/), hits: [{ chat: 'c-1', text: expect.stringContaining('bad profile') }] })
    expect(fs.readFileSync(h.file, 'utf8')).not.toContain('abc123def456ghi')
    expect(() => noteUnboxed('probe', Object.create(null))).not.toThrow() // 적지 못해도 대화를 여는 일을 막지 않는다
  })
  it('쓰지 못해도 던지지 않고, 끊긴 줄은 그 줄만 버린다', () => {
    const file = path.join(tmp, 'not-a-folder')
    fs.writeFileSync(file, '')
    expect(new AppHistory(file).error({ kind: 'job', title: 'x' })).toBeUndefined()
    const h = fresh()
    h.error({ kind: 'job', title: 'a' })
    fs.appendFileSync(h.file, '{"at":"2026\n')
    h.error({ kind: 'job', title: 'b' })
    expect(h.errors()).toHaveLength(2)
  })
})

describe('줄이기', () => {
  const day = (d: number) => new Date(Date.UTC(2026, 11, d)).toISOString()
  const hit = (id: string, at: string, app = 'v1') => ({ at, id, kind: 'job' as const, title: id, app, text: `text ${at}` })
  it('종류마다 요약과 처음 1개 · 마지막 5개만 두고, 횟수와 버전마다의 수는 그대로다', () => {
    const lines = Array.from({ length: 20 }, (_, i) => hit('e-000001', day(i + 1), i < 10 ? 'v1' : 'v2'))
    const out = compact(lines, Date.parse(day(27)))
    expect(out).toHaveLength(7)
    const h = fresh()
    fs.mkdirSync(path.dirname(h.file), { recursive: true })
    const put = (ls: unknown[]) => fs.writeFileSync(h.file, ls.map((l) => `${JSON.stringify(l)}\n`).join(''))
    put(out)
    const [g] = h.errors()
    expect(g).toMatchObject({ count: 20, first: day(1), last: day(20) })
    expect([...g!.apps]).toEqual(expect.arrayContaining([['v1', 10], ['v2', 10]]))
    expect(g!.hits.map((x) => x.at)).toEqual([day(1), day(16), day(17), day(18), day(19), day(20)])
    // 두 번 줄여도 같다
    put(compact(out, Date.parse(day(27))))
    expect(h.errors()[0]).toMatchObject({ count: 20, first: day(1), last: day(20) })
  })
  it('90일이 지난 것은 요약만 남고, 크기를 넘으면 오래된 것부터 줄인다', () => {
    const old = compact([hit('e-000001', day(1))], Date.parse(day(1)) + 91 * 86_400_000)
    expect(old).toEqual([expect.objectContaining({ sum: true, n: 1, last: day(1) })])
    const long = (id: string, at: string) => ({ ...hit(id, at), text: 'x'.repeat(1000) })
    const two = compact([long('e-000001', day(1)), long('e-000002', day(2))], Date.parse(day(3)), 1500)
    expect(two.map((l) => [l.id, 'sum' in l])).toEqual([['e-000002', false], ['e-000001', true]])
  })
  it('쓰는 김에 줄어 파일이 끝없이 커지지 않는다', () => {
    const h = fresh('v1')
    for (let i = 0; i < 700; i++) h.error({ kind: 'job', title: 'same', text: 'word '.repeat(800) })
    expect(fs.statSync(h.file).size).toBeLessThan(1.1 * 1024 * 1024)
    expect(h.errors()[0]!.count).toBe(700)
  })
  it('띄어쓰기 없이 아주 긴 글도 곧바로 적고, 자른 끝에 열쇠의 앞부분을 남기지 않는다', () => {
    const h = fresh(), start = performance.now()
    for (const c of ['x', 'a1', 'a_', 'a.', '1']) h.error({ kind: 'job', title: `${c.repeat(500_000)}`, text: `앞 ${c.repeat(500_000)}` })
    // 고치기 전에는 몇 분이 걸렸다. 느린 컴퓨터를 생각해 넉넉히 둔다
    expect(performance.now() - start).toBeLessThan(2000)
    // 앞의 8천 자가 열쇠의 가운데에서 끊긴다
    h.error({ kind: 'server', title: 'cut', text: `${'word '.repeat(1598)}sk-ant-${'a1'.repeat(20)}` })
    expect(fs.readFileSync(h.file, 'utf8')).not.toContain('sk-ant')
  })
})

describe('읽기', () => {
  it('목록은 10줄까지이고, 찾는 말로 좁히고, 번호로 자세히 읽는다', async () => {
    const h = fresh('abcdef0123')
    for (let i = 0; i < 14; i++) h.error({ kind: 'job', title: `일 ${'가나다라마바사아자차카타파하'[i]}: x`, text: `자세한 글 ${i}` })
    const all = await readErrors(h, none, 'mac', {})
    expect(all.rows).toHaveLength(14)
    expect(all.text.split('\n').filter((l) => l.startsWith('e-'))).toHaveLength(LIST_LINES)
    expect(all.text).toContain('외 4가지')
    const one = await readErrors(h, none, 'mac', { q: '타' })
    expect(one.rows.map((r) => r.title)).toEqual(['일 타: x'])
    const id = one.rows[0]!.id
    const text = (await readErrors(h, none, 'mac', { id })).text
    expect(text).toContain('자세한 글 11')
    expect(text).toContain(`고친 오류: ${id}`)
    expect((await readErrors(h, none, 'mac', { id: 'e-ffffff' })).rows).toEqual([])
  })
  it('세 번 나면 피드백 후보, 보고하면 보고함. 인터넷이 끊긴 것은 후보가 아니다', async () => {
    const h = fresh()
    const id = [1, 2, 3].map(() => h.error({ kind: 'job', title: '백업: rejected' }))[0]!
    for (let i = 0; i < 5; i++) h.error({ kind: 'job', title: '받기: Could not resolve host: github.com' })
    const states = async () => Object.fromEntries((await readErrors(h, none, 'mac', {})).rows.map((r) => [r.title, r.state]))
    expect(await states()).toEqual({ '백업: rejected': 'candidate', '받기: Could not resolve host: github.com': 'open' })
    h.report(`같은 오류 ${id} 와 e-ffffff`, 'r-1')
    expect((await states())['백업: rejected']).toBe('reported')
    expect(sameError(h, id)).toContain('seen 3 times')
  })

  it('고친 PR이 든 버전에서 다시 나면 재발이고, 옛 버전에서 난 것은 재발이 아니다', async () => {
    const root = path.join(tmp, 'repo')
    fs.mkdirSync(root)
    const g = (...a: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.org', ...a]).toString().trim()
    const commit = (...m: string[]) => { g('commit', '-q', '--allow-empty', ...m.flatMap((x) => ['-m', x])); return g('rev-parse', 'HEAD') }
    g('init', '-q', '-b', 'main')
    const before = commit('first (#1)')
    const id = errorId('job', '백업: rejected')
    commit('fix (#7)', `**변경.** 고침\n\n고친 오류: ${id}`)
    commit('mention only (#8)', `${errorId('job', 'other')}를 말하기만 함`)
    const after = commit('later (#9)')
    g('update-ref', 'refs/remotes/origin/main', 'HEAD')

    const dir = path.join(tmp, 'again')
    const at = (app: string) => new AppHistory(dir, app).error({ kind: 'job', title: '백업: rejected' })
    at(before); at(before)
    const row = async () => (await readErrors(new AppHistory(dir), await gitFixes(root), 'mac', {}))
    expect((await row()).rows[0]).toMatchObject({ state: 'fixed', pr: 7 })
    at(after)
    expect((await row()).rows[0]).toMatchObject({ state: 'again', pr: 7, count: 3 })
    expect((await row()).text).toContain('#7로 고친 뒤 1번')
    expect((await gitFixes(root)).of(errorId('job', 'other'))).toBeUndefined()
    expect((await gitFixes(undefined)).of(id)).toBeUndefined()
  })
})

describe('저절로 도는 일', () => {
  const stops: (() => void)[] = []
  afterEach(() => { for (const s of stops.splice(0)) s() })
  it('이어지는 같은 실패는 한 번이고, 풀렸다가 다시 나면 또 센다', async () => {
    const h = fresh()
    setAppHistory(h)
    const plan = ['x', 'x', '', 'x']
    await new Promise<void>((done) => {
      stops.push(loop({ name: '일', first: 0, every: 1, run: async () => { const m = plan.shift(); if (m === undefined) return done(); if (m) throw new Error(m) } }))
    })
    expect(h.errors()).toMatchObject([{ title: '일: x', count: 2 }])
    const log = errorLog('받기', () => undefined)
    log.fail(new Error('y')); log.fail(new Error('y')); log.ok(); log.fail(new Error('y'))
    expect(h.errors().find((e) => e.title === '받기: y')?.count).toBe(2)
  })
})

describe('앱', () => {
  it('서버 오류는 라우트 꼴로 적고, 사용자에게 알리는 4xx는 적지 않는다', async () => {
    const app = buildApp({ configDir: path.join(tmp, 'app') })
    app.get<{ Params: { id: string } }>('/api/boom/:id', async () => { throw new Error('터짐') })
    try {
      expect((await app.inject('/api/boom/secret-project')).statusCode).toBe(500)
      expect((await app.inject('/api/researches/nope/notes')).statusCode).toBe(404)
      const r = ErrorsReply.parse((await app.inject('/api/app-history/errors')).json())
      expect(r.rows).toMatchObject([{ kind: 'server', title: '500 GET /api/boom/:id: 터짐', count: 1, state: 'open' }])
      expect(JSON.stringify(r)).not.toContain('secret-project')
    } finally { await app.close() }
  })
  it('화면이 그리다 낸 오류는 화면만 적는다', async () => {
    const app = buildApp({ configDir: path.join(tmp, 'screen') })
    const send = (headers: Record<string, string>, payload: object) => app.inject({ method: 'POST', url: '/api/app-history/screen', headers, payload })
    try {
      const body = { message: 'Cannot read properties of null', stack: 'TypeError: x\n    at Foo' }
      expect((await send({}, body)).statusCode).toBe(403)
      expect((await send({ 'x-rw-screen': '1', 'x-rw-agent': '1' }, body)).statusCode).toBe(403)
      expect((await send({ 'x-rw-screen': '1' }, body)).statusCode).toBe(200)
      expect((await send({ 'x-rw-screen': '1' }, { ...body, at: 'flow/info' })).statusCode).toBe(200)
      const r = ErrorsReply.parse((await app.inject('/api/app-history/errors')).json())
      expect(r.rows.map((x) => `${x.kind} ${x.title}`).sort()).toEqual(['screen Cannot read properties of null', 'screen flow/info: Cannot read properties of null'])
    } finally { await app.close() }
  })
})

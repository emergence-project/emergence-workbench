// 클라우드와 이어지는 곳 (명세 154): 연결 · 보내기의 답마다 다시 보내도 되는지 · 이어 말하기 · 돌아온 PR · 보내면 안 되는 글
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CloudError, CloudLink, cloudPrs, privateIn, type CloudDeps } from './cloudLink.js'
import { memorySecretStore } from './secretStore.js'

const URL_OK = 'https://api.anthropic.com/v1/claude_code/routines/trig_abc123/fire'
const TOKEN = 'sample-token-value'
const FIRED = { claude_code_session_id: 'session_1', claude_code_session_url: 'https://claude.ai/code/session_1' }

describe('클라우드 연결', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
  const make = (more: Partial<CloudDeps> = {}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-cloud-'))
    dirs.push(dir)
    const accounts = { state: () => ({ accounts: [{ id: 'a1', name: 'Max', limits: { week: { used: 38.4 } } }] }), env: (id: string) => ({ CLAUDE_CONFIG_DIR: `/accounts/${id}` }) }
    return { dir, link: new CloudLink({ configDir: dir, secrets: memorySecretStore(), accounts, ...more }) }
  }
  const connected = async (more: Partial<CloudDeps> = {}) => {
    const x = make(more)
    await x.link.connect('claude', { url: URL_OK, token: TOKEN, account: 'a1' })
    return x
  }
  const failed = async (p: Promise<unknown>): Promise<CloudError> => {
    const e: unknown = await p.then(() => undefined, (x: unknown) => x)
    if (!(e instanceof CloudError)) throw new Error('CloudError가 아님')
    return e
  }

  it('처음에는 Claude를 연결해야 하고, 연결하면 계정과 남은 한도를 준다. 토큰은 파일에 적지 않는다', async () => {
    const { link, dir } = make()
    expect(link.choices().map((c) => c.state)).toEqual(['connect', 'off', 'off'])
    await link.connect('claude', { url: URL_OK, token: TOKEN, account: 'a1' })
    expect(link.choices()[0]).toEqual({ kind: 'claude', state: 'ready', account: 'Max', left: 62 })
    for (const f of fs.readdirSync(dir)) expect(fs.readFileSync(path.join(dir, f), 'utf8')).not.toContain(TOKEN)
    await link.disconnect('claude')
    expect(link.ready('claude')).toBe(false)
  })

  it('다른 곳의 주소 · 없는 계정 · 아직 없는 클라우드는 받지 않는다', async () => {
    const { link } = make()
    for (const url of ['https://example.com/v1/claude_code/routines/trig_a/fire', `${URL_OK}?to=x`, 'http://api.anthropic.com/v1/claude_code/routines/trig_a/fire', 'https://api.anthropic.com/v1/claude_code/routines/../fire'])
      await expect(link.connect('claude', { url, token: TOKEN, account: 'a1' })).rejects.toThrow()
    await expect(link.connect('claude', { url: URL_OK, token: TOKEN, account: 'none' })).rejects.toThrow()
    await expect(link.connect('codex', { url: URL_OK, token: TOKEN, account: 'a1' })).rejects.toThrow()
    expect(link.ready('claude')).toBe(false)
  })

  it('글을 한 번 보내고 클라우드의 대화를 돌려준다', async () => {
    const calls: { url: unknown; init: RequestInit | undefined }[] = []
    const { link } = await connected({ fetch: async (url, init) => { calls.push({ url, init }); return Response.json(FIRED) } })
    expect(await link.start('claude', '고쳐 줘')).toEqual({ id: 'session_1', url: 'https://claude.ai/code/session_1' })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe(URL_OK)
    expect(calls[0]!.init).toMatchObject({ method: 'POST', redirect: 'error', body: JSON.stringify({ text: '고쳐 줘' }), headers: { authorization: `Bearer ${TOKEN}` } })
  })

  it('받지 않은 답은 보내지 않은 것, 오류 · 끊긴 답은 보냈는지 모르는 것으로 가른다', async () => {
    for (const status of [400, 401, 404, 429]) {
      const { link } = await connected({ fetch: async () => new Response('{}', { status }) })
      const e = await failed(link.start('claude', 'x'))
      expect(e.sent).toBe(false)
      expect(e.message).not.toContain(TOKEN)
    }
    const { link: broken } = await connected({ fetch: async () => new Response('', { status: 502 }) })
    expect((await failed(broken.start('claude', 'x'))).sent).toBe(true)
    const { link: slow } = await connected({ fetch: async () => { throw new Error('timeout') } })
    expect((await failed(slow.start('claude', 'x'))).sent).toBe(true)
    const { link: offline } = await connected({ fetch: async () => { throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } }) } })
    expect((await failed(offline.start('claude', 'x'))).sent).toBe(false)
  })

  it('받았다는 답의 모양이 다르면 보낸 것으로 두고, 다른 곳의 링크는 쓰지 않는다', async () => {
    const { link } = await connected({ fetch: async () => new Response('ok') })
    expect(await link.start('claude', 'x')).toEqual({})
    const { link: odd } = await connected({ fetch: async () => Response.json({ ...FIRED, claude_code_session_url: 'https://example.com/x' }) })
    expect(await odd.start('claude', 'x')).toEqual({ id: 'session_1' })
  })

  it('이어 말하기는 연결한 계정으로 빈 폴더에서 부르고, 같은 대화의 답일 때만 됐다고 본다', async () => {
    const say = vi.fn(async (_f: string, _a: string[], _o: { cwd: string; env: NodeJS.ProcessEnv }) => JSON.stringify({ ok: true, session_id: 'session_1', url: 'x' }))
    const { link, dir } = await connected({ say, cli: () => '/bin/claude' })
    await link.say('claude', 'session_1', '--help 를 고쳐')
    const [file, args, o] = say.mock.calls[0]!
    expect(file).toBe('/bin/claude')
    expect(args).toEqual(['-p', ' --help 를 고쳐', '--cloud', 'session_1', '--output-format', 'json'])
    expect(o.env.CLAUDE_CONFIG_DIR).toBe('/accounts/a1')
    expect(o.cwd).toBe(path.join(dir, 'cloud-say'))
    await expect(link.say('claude', 'session_2', 'x')).rejects.toThrow()
    await expect(link.say('claude', '--bad id', 'x')).rejects.toThrow()
  })
})

describe('돌아온 PR', () => {
  const pr = (o: object) => ({ number: 5, url: 'https://github.com/o/r/pull/5', body: '설명', state: 'OPEN', isCrossRepository: false, headRefOid: 'h1', mergeCommit: null, statusCheckRollup: [], ...o })
  it('열린 것을 먼저 고르고, fork의 같은 이름 브랜치는 뺀다', async () => {
    const gh = async () => JSON.stringify([pr({ number: 9, isCrossRepository: true }), pr({ number: 7, state: 'CLOSED' }), pr({ statusCheckRollup: [{ name: 'test', status: 'COMPLETED', conclusion: 'FAILURE' }, { name: 'lint', status: 'COMPLETED', conclusion: 'SUCCESS' }] })])
    expect(await cloudPrs(gh, '/r')('claude/cloud-1')).toMatchObject({ number: 5, head: 'h1', state: 'OPEN', ci: 'failed', failed: ['test'] })
    expect(await cloudPrs(async () => JSON.stringify([pr({ isCrossRepository: true })]), '/r')('b')).toBeUndefined()
  })
})

describe('보내면 안 되는 글', () => {
  it('이메일 · 열쇠 · 폴더 경로 · 컴퓨터 주소 · 연구 프로젝트 이름을 찾는다', () => {
    const names = ['sample-project', 'ab']
    for (const x of ['name@example.com 으로', `키는 ghp_${'a'.repeat(30)}`, '/Users/name/x 를 봐', 'studio.example.ts.net 에서', 'Sample-Project의 노트']) expect(privateIn(x, names)).toBeTruthy()
    expect(privateIn('노트 화면의 머리줄이 잘립니다. @모두', names)).toBeUndefined()
  })
  it('두 글자 이름도 찾는다. 라틴 두 글자는 낱말일 때만, 한 글자는 보지 않는다', () => {
    const names = ['AB', '스핀', '격', 'x', ' ']
    for (const x of ['ab의 노트', '(AB) 화면', 'ab-1 폴더', '새스핀 노트', '스핀'.normalize('NFD')]) expect(privateIn(x, names), x).toBeTruthy()
    for (const x of ['table의 머리줄', 'lab 화면', 'ab1 단추', '격자와 x축']) expect(privateIn(x, names), x).toBeUndefined()
  })
  it('홈과 외장 디스크의 경로를 찾는다', () => {
    for (const x of ['~/work/a.md 를 봐', '(~/work)', '경로는 `~/.config/x`', '/Volumes/Disk/data']) expect(privateIn(x, []), x).toBeTruthy()
    for (const x of ['3~/4쪽', '10~20분', '~ 표시', 'docs/about/agents/x.md', '/Volumes 라는 말']) expect(privateIn(x, []), x).toBeUndefined()
  })
})

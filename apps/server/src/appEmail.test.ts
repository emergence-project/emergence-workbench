// 앱 저장소의 커밋에 사용자의 이메일이 남지 않는다 (12/28 피드백 「PR 합치기」)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { acpAgentRunner } from './agentAcp.js'
import { ACP_AGENTS } from './agentKinds.js'
import type { AgentRunner } from './agentRun.js'
import { claudeAgentRunner } from './agentRunner.js'
import { makeClone } from './appClone.js'
import { emailFile, keepEmailPrivate, NO_EMAIL } from './appEmail.js'
import { commitInBox } from './codexCommit.js'
import { wallForRun } from './envFolders.js'
import { git, gitIdentityEnv, setAppIdentity, setPublicEmail } from './git.js'
import type { RepoIO } from './githubRepos.js'

vi.mock('./agentIsolation.js', async (load) => ({ ...await load<typeof import('./agentIsolation.js')>(), sandboxReady: () => ({ ready: true }) }))

const MINE = 'me@example.com', ACCOUNT = 'account@example.com', NOREPLY = '7+sample@users.noreply.github.com'
let tmp: string, root: string, config: string, clone: string, research: string, file: string
const io = (user: unknown): RepoIO => ({ run: async (cmd) => { if (cmd === 'gh' && user) return JSON.stringify(user); throw new Error('no login') }, getJson: async () => { throw new Error('offline') }, exists: () => false })
const known = () => io({ login: 'sample', id: 7 })
const keep = (o: RepoIO) => keepEmailPrivate(root, config, o, file)
const emails = (dir: string) => git(dir, ['log', '-1', '--format=%ae %ce'])
const commit = async (dir: string) => { await git(dir, ['commit', '--quiet', '--allow-empty', '-m', 'x']); return emails(dir) }
const both = (email: string) => `${email} ${email}`

beforeEach(async () => {
  // 시험을 돌리는 쪽이 정한 이름 · 이메일은 물려받지 않는다
  for (const k of ['GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL']) vi.stubEnv(k, undefined)
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-email-'))
  // 폴더 이름의 빈칸 · 따옴표 · 무늬 글자도 글자 그대로 견준다
  root = path.join(tmp, "app [1]'s"); config = path.join(tmp, 'config'); research = path.join(tmp, 'research'); file = path.join(tmp, 'share', 'email.gitconfig')
  const origin = path.join(tmp, 'origin.git')
  execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', origin])
  for (const dir of [root, research]) {
    execFileSync('git', ['init', '--quiet', '-b', 'main', dir])
    await git(dir, ['config', 'user.name', 'Sample']); await git(dir, ['config', 'user.email', MINE])
    await commit(dir)
  }
  await git(root, ['remote', 'add', 'origin', origin]); await git(root, ['push', '--quiet', 'origin', 'main'])
  clone = path.join(config, 'agent-worktrees', '2026-12-28-aaaaaaaa')
  await makeClone(root, clone, 'claude/app-1')
})
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); setPublicEmail(null); setAppIdentity(null); fs.rmSync(tmp, { recursive: true, force: true }) })

describe('이 서버가 부르는 git', () => {
  it('앱 저장소와 작업 폴더의 커밋은 noreply 주소로 하고, 연구 저장소의 커밋은 그대로다', async () => {
    expect(await commit(clone)).toBe(both(MINE)) // 고치기 전의 모습: clone이 앱 저장소의 이메일을 옮겨 받는다
    await keep(known())()
    expect(await commit(clone)).toBe(both(NOREPLY))
    expect(await commit(root)).toBe(both(NOREPLY))
    expect(await commit(research)).toBe(both(MINE))
    expect(await git(clone, ['log', '-1', '--format=%an'])).toBe('Sample')
  })

  it('계정에 적은 커밋 이메일이 있어도 앱 저장소에는 쓰지 않는다', async () => {
    setAppIdentity({ name: 'Kim', email: ACCOUNT })
    await keep(known())()
    expect(await commit(clone)).toBe(both(NOREPLY))
    expect(await commit(research)).toBe(both(ACCOUNT))
    expect(gitIdentityEnv(`${root}-other`)).toMatchObject({ GIT_AUTHOR_EMAIL: ACCOUNT })
  })

  it('계정을 찾기 전과 찾지 못한 때에도 실제 이메일로 돌아가지 않는다. 한 번 찾은 것은 끊겨도 지킨다', async () => {
    let user: unknown
    const again = keep({ ...io(null), run: async (cmd) => { if (cmd === 'gh' && user) return JSON.stringify(user); throw new Error('no login') } })
    expect(await commit(clone)).toBe(both(NO_EMAIL))
    await again()
    expect(await commit(clone)).toBe(both(NO_EMAIL))
    user = { login: 'sample', id: 7 }
    await again()
    user = undefined
    await again()
    expect(await commit(clone)).toBe(both(NOREPLY))
  })

  it('앱에 로그인한 계정이 있으면 그 계정의 주소를 쓴다', async () => {
    fs.writeFileSync(path.join(config, 'account.json'), JSON.stringify({ login: 'inapp', id: 9, name: '', avatar: '' }))
    await keep(known())()
    expect(await commit(clone)).toBe(both('9+inapp@users.noreply.github.com'))
  })
})

/** 에이전트 대신 띄우는 프로그램: 받은 환경 그대로 저장소마다 커밋하고, go 파일이 생기면 한 번 더 커밋하고 끝난다 */
const AGENT = `#!/usr/bin/env node
const fs = require('fs'), { execFileSync } = require('child_process')
if (process.argv.includes('--version')) { console.log('99.0.0 (Claude Code)'); process.exit(0) }
const o = JSON.parse(process.env.FAKE_AGENT)
const all = () => { for (const d of o.dirs) execFileSync('git', ['-C', d, 'commit', '--quiet', '--allow-empty', '-m', 'agent'], { stdio: 'ignore' }) }
all(); fs.writeFileSync(o.done, '')
const wait = () => { if (!fs.existsSync(o.go)) return setTimeout(wait, 20); all(); process.exit(1) }
wait()
`
/** 그 실행기로 cwd에서 대화를 연다. between = 첫 커밋 뒤, 같은 프로세스가 다시 커밋하기 전에 할 일 */
async function talk(runner: () => AgentRunner, cwd: string, between: () => Promise<void> = async () => undefined): Promise<void> {
  const bin = path.join(tmp, 'agent.cjs'), done = path.join(tmp, 'done'), go = path.join(tmp, 'go')
  fs.writeFileSync(bin, AGENT, { mode: 0o755 }); fs.rmSync(done, { force: true }); fs.rmSync(go, { force: true })
  for (const [k, v] of Object.entries({ RW_CLAUDE_BIN: bin, RW_CODEX_ACP_BIN: bin, RW_CONFIG_DIR: config, FAKE_AGENT: JSON.stringify({ dirs: [root, clone, research], done, go }) })) vi.stubEnv(k, v)
  const abort = new AbortController()
  const end = (async () => {
    for await (const _ of runner()({ prompt: 'x', brief: '', cwd, extraDirs: [], write: 'notes', mode: 'edit', model: 'default', effort: 'medium', signal: abort.signal, canUseTool: async () => ({ allow: true }) })) { /* 사건은 보지 않는다 */ }
  })().catch(() => undefined) // 가짜는 규약을 말하지 않고 끝난다
  await vi.waitFor(() => { if (!fs.existsSync(done)) throw new Error('첫 커밋을 하지 않음') }, { timeout: 15_000, interval: 20 })
  await between()
  fs.writeFileSync(go, '')
  await end
}

describe.skipIf(process.platform === 'win32').each([
  ['Claude', () => claudeAgentRunner(() => new McpServer({ name: 'fake', version: '0' }))],
  ['Codex', () => acpAgentRunner(ACP_AGENTS.codex, () => undefined)],
] as const)('실제로 띄운 %s 프로세스의 커밋', (_name, runner) => {
  it('어디에서 열었든 커밋하는 저장소를 따른다: 앱 저장소 · 작업 폴더는 noreply, 연구 저장소는 제 이메일', async () => {
    await keep(known())()
    for (const cwd of [clone, root, research]) {
      await talk(runner, cwd)
      expect([await emails(root), await emails(clone), await emails(research)], cwd).toEqual([both(NOREPLY), both(NOREPLY), both(MINE)])
    }
  })

  it('계정에 적은 이름 · 이메일은 연구 저장소에서 전처럼 저장소의 설정보다 앞선다', async () => {
    setAppIdentity({ name: 'Kim', email: ACCOUNT })
    vi.stubEnv('GIT_AUTHOR_EMAIL', MINE) // 앱 서버가 물려받은 것도 넘기지 않는다
    await keep(known())()
    await talk(runner, research)
    expect([await emails(root), await emails(clone), await emails(research)]).toEqual([both(NOREPLY), both(NOREPLY), both(ACCOUNT)])
    expect(await git(research, ['log', '-1', '--format=%an %cn'])).toBe('Kim Kim')
  })

  it('이메일 파일을 쓰지 못해도 앱 저장소 · 작업 폴더에 실제 이메일로 커밋하지 않는다', async () => {
    setAppIdentity({ name: 'Kim', email: ACCOUNT })
    fs.writeFileSync(path.dirname(file), '') // 폴더 자리에 파일이 있어 쓰지 못한다
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await keep(known())()
    expect(said).toHaveBeenCalled()
    for (const cwd of [clone, research]) {
      await talk(runner, cwd)
      expect([await emails(root), await emails(clone)], cwd).toEqual([both(NOREPLY), both(NOREPLY)])
    }
    expect(await git(clone, ['log', '-1', '--format=%an %cn'])).toBe('Kim Kim')
  })

  it('띄운 뒤에 계정을 찾으면 같은 프로세스의 다음 커밋부터 그 주소를 쓴다', async () => {
    const find = keep(known()), first: string[] = []
    await talk(runner, research, async () => { first.push(await emails(root), await emails(clone)); await find() })
    expect(first).toEqual([both(NO_EMAIL), both(NO_EMAIL)])
    expect([await emails(root), await emails(clone), await emails(research)]).toEqual([both(NOREPLY), both(NOREPLY), both(MINE)])
  })
})

it.skipIf(process.platform === 'win32')('Codex의 커밋 도구도 커밋하는 저장소를 따른다', async () => {
  await keep(known())()
  for (const [dir, email] of [[clone, NOREPLY], [research, MINE]] as const) {
    fs.writeFileSync(path.join(dir, 'a.md'), 'a\n')
    await commitInBox(dir, config, ['a.md'], 'm', { closed: [], opened: [] })
    expect(await git(dir, ['log', '-1', '--format=%s %ce'])).toBe(`m ${email}`)
  }
})

it('파일은 앱 설정 폴더 밖에 있고 이메일만 든다', async () => {
  expect(path.relative(config, emailFile(config, tmp))).toMatch(/^\.\./)
  await keep(known())()
  expect(fs.readFileSync(file, 'utf8').replaceAll(NOREPLY, '').match(/\S+/g)).toEqual(['[user]', 'email', '=', '[author]', 'email', '=', '[committer]', 'email', '='])
})

it.runIf(process.platform === 'darwin')('격리된 대화의 벽은 그 파일 하나만 더 열고, 앱 설정 폴더와 그 파일이 든 폴더는 열지 않는다', async () => {
  vi.stubEnv('RW_CLAUDE_BIN', '')
  // 임시 폴더는 디스크에 만들지 않는다: 격리 안에서 돌리는 시험은 그 자리에 쓰지 못한다
  const at = Object.assign(fs.lstatSync(tmp), { uid: process.getuid?.(), mode: 0o40700 }), stat = fs.lstatSync, make = fs.mkdirSync
  vi.spyOn(fs, 'mkdirSync').mockImplementation((d, o) => (String(d).startsWith('/private/tmp/rw-') && !String(d).startsWith(tmp) ? undefined : make(d, o)))
  vi.spyOn(fs, 'lstatSync').mockImplementation(((d: string, o: fs.StatSyncOptions) => (/^\/private\/tmp\/rw-\d+(\/[0-9a-f]{10})?$/.test(d) ? at : stat(d, o))) as typeof fs.lstatSync)
  const open = async () => (await wallForRun({ cwd: research, folders: { read: [], write: [], files: [] }, write: 'notes' }, config, 's'))!.opened
  const before = await open()
  await keep(known())()
  expect((await open()).filter((p) => !before.includes(p))).toEqual([file])
  expect(before).not.toContain(config)
})

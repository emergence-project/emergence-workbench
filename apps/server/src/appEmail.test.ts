// 앱 저장소의 커밋에 사용자의 이메일이 남지 않는다 (12/28 피드백 「PR 합치기」)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { makeClone } from './appClone.js'
import { keepEmailPrivate, NO_EMAIL } from './appEmail.js'
import { git, gitIdentityEnv, setAppIdentity, setPublicEmail } from './git.js'
import type { RepoIO } from './githubRepos.js'

const MINE = 'me@example.com', NOREPLY = '7+sample@users.noreply.github.com'
let tmp: string, root: string, config: string, clone: string, research: string
const io = (user: unknown): RepoIO => ({ run: async (cmd) => { if (cmd === 'gh' && user) return JSON.stringify(user); throw new Error('no login') }, getJson: async () => { throw new Error('offline') }, exists: () => false })
const emails = (dir: string) => git(dir, ['log', '-1', '--format=%ae %ce'])
const commit = async (dir: string) => { await git(dir, ['commit', '--quiet', '--allow-empty', '-m', 'x']); return emails(dir) }

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-email-'))
  root = path.join(tmp, 'app'); config = path.join(tmp, 'config'); research = path.join(tmp, 'research')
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
afterEach(() => { setPublicEmail(null); setAppIdentity(null); fs.rmSync(tmp, { recursive: true, force: true }) })

it('앱 저장소와 작업 폴더의 커밋은 noreply 주소로 하고, 연구 저장소의 커밋은 그대로다', async () => {
  expect(await commit(clone)).toBe(`${MINE} ${MINE}`) // 고치기 전의 모습: clone이 앱 저장소의 이메일을 옮겨 받는다
  await keepEmailPrivate(root, config, io({ login: 'sample', id: 7 }))()
  expect(await commit(clone)).toBe(`${NOREPLY} ${NOREPLY}`)
  expect(await commit(root)).toBe(`${NOREPLY} ${NOREPLY}`)
  expect(await commit(research)).toBe(`${MINE} ${MINE}`)
  expect(await git(clone, ['log', '-1', '--format=%an'])).toBe('Sample')
})

it('계정에 적은 커밋 이메일이 있어도 앱 저장소에는 쓰지 않는다. 에이전트가 받는 환경도 같다', async () => {
  setAppIdentity({ name: 'Kim', email: MINE })
  await keepEmailPrivate(root, config, io({ login: 'sample', id: 7 }))()
  expect(await commit(clone)).toBe(`${NOREPLY} ${NOREPLY}`)
  expect(gitIdentityEnv(clone)).toEqual({ GIT_AUTHOR_NAME: 'Kim', GIT_AUTHOR_EMAIL: NOREPLY, GIT_COMMITTER_NAME: 'Kim', GIT_COMMITTER_EMAIL: NOREPLY })
  expect(gitIdentityEnv(research)).toMatchObject({ GIT_AUTHOR_EMAIL: MINE })
  expect(gitIdentityEnv(`${root}-other`)).toMatchObject({ GIT_AUTHOR_EMAIL: MINE })
})

it('계정을 찾기 전과 찾지 못한 때에도 실제 이메일로 돌아가지 않는다. 한 번 찾은 것은 끊겨도 지킨다', async () => {
  let user: unknown
  const again = keepEmailPrivate(root, config, { ...io(null), run: async (cmd) => { if (cmd === 'gh' && user) return JSON.stringify(user); throw new Error('no login') } })
  expect(await commit(clone)).toBe(`${NO_EMAIL} ${NO_EMAIL}`)
  await again()
  expect(await commit(clone)).toBe(`${NO_EMAIL} ${NO_EMAIL}`)
  user = { login: 'sample', id: 7 }
  await again()
  user = undefined
  await again()
  expect(await commit(clone)).toBe(`${NOREPLY} ${NOREPLY}`)
})

it('앱에 로그인한 계정이 있으면 그 계정의 주소를 쓴다', async () => {
  fs.writeFileSync(path.join(config, 'account.json'), JSON.stringify({ login: 'inapp', id: 9, name: '', avatar: '' }))
  await keepEmailPrivate(root, config, io({ login: 'sample', id: 7 }))()
  expect(await commit(clone)).toBe('9+inapp@users.noreply.github.com 9+inapp@users.noreply.github.com')
})

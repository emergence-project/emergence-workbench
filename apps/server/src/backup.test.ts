// 맥에만 있는 workbench/ 백업: 연구 저장소는 읽기만 하고, 올라가 있지 않은 workbench/만 백업 저장소에 올린다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as C from '@rw/core/contract/backup'
import { buildApp } from './app.js'
import { backupWorkbenches, machineName, otherMachineProjects } from './backup.js'
import { useGithubFetch, useGithubToken } from './personalRepo.js'
import type { ChatUpload } from './chatBackup.js'
import { readServerConfig, writeServerConfig } from './deviceServer.js'

let tmp: string
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args]).toString().trim()

beforeAll(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-backup-')) })
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

function research(name: string, trackWorkbench: boolean): string {
  const dir = path.join(tmp, name)
  fs.mkdirSync(path.join(dir, 'workbench/log'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'workbench/.build/manuscript'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'main.tex'), 'x')
  fs.writeFileSync(path.join(dir, 'workbench/research.yaml'), 'title: T\n')
  fs.writeFileSync(path.join(dir, 'workbench/log/2026-10-04.md'), '- 일지\n')
  fs.writeFileSync(path.join(dir, 'workbench/.build/manuscript/PRB.pdf'), 'pdf')
  git(tmp, 'init', '-q', name)
  git(dir, 'add', 'main.tex', ...(trackWorkbench ? ['workbench/research.yaml'] : []))
  git(dir, 'commit', '-qm', 'init')
  return dir
}

describe('workbench 백업', () => {
  it('백업을 쓰지 않는 모드에서는 꺼짐으로 알리고, 돌리면 404', async () => {
    const app = buildApp({ configDir: path.join(tmp, 'config-off') })
    expect((await app.inject({ url: '/api/backup' })).json()).toEqual({ enabled: false, remote: null, running: false, last: null, minutes: null })
    expect((await app.inject({ method: 'POST', url: '/api/backup' })).statusCode).toBe(404)
    await app.close()
  })
  it('올라가 있지 않은 workbench/만 .build를 빼고 올리고, 연구 저장소는 그대로 둔다', async () => {
    const remote = path.join(tmp, 'backup.git')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    const beta = research('beta', false)
    const alpha = research('alpha', true)
    const dir = path.join(tmp, 'config/backup')
    const targets = [{ id: 'beta', path: beta }, { id: 'alpha', path: alpha }, { id: 'gone', path: path.join(tmp, 'nope') }]

    const r1 = C.BackupResult.parse(await backupWorkbenches({ dir, remote, targets }))
    expect(r1).toMatchObject({ projects: ['beta'], pushed: true })
    const files = git(remote, 'ls-tree', '-r', '--name-only', 'main').split('\n')
    expect(files).toEqual(['beta/workbench/log/2026-10-04.md', 'beta/workbench/research.yaml'])
    expect(git(beta, 'status', '--porcelain')).toBe('?? workbench/') // 연구 저장소는 읽기만

    expect(await backupWorkbenches({ dir, remote, targets })).toMatchObject({ commit: null, pushed: false })

    fs.writeFileSync(path.join(beta, 'workbench/research.yaml'), 'title: T\nconcepts: [euler-characteristic]\n')
    fs.rmSync(dir, { recursive: true, force: true }) // 사본이 없어져도 다시 받아 온다
    const r3 = await backupWorkbenches({ dir, remote, targets })
    expect(r3.pushed).toBe(true)
    expect(git(remote, 'show', 'main:beta/workbench/research.yaml')).toContain('euler-characteristic')
  })

  it('백업 저장소를 받지 못하면 이유를 돌려준다', async () => {
    const beta = research('beta2', false)
    const r = await backupWorkbenches({ dir: path.join(tmp, 'b2'), remote: path.join(tmp, 'missing.git'), targets: [{ id: 'beta2', path: beta }] })
    expect(r.pushed).toBe(false)
    expect(r.error).toBeTruthy()
  })

  it('GitHub에서 바뀐 것은 맥으로 받고, 양쪽에서 고친 것은 맥 것을 두고 GitHub 것을 옆에 받는다 (GitHub가 정본)', async () => {
    const remote = path.join(tmp, 'sync.git')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    const beta = research('beta3', false)
    const settings = path.join(tmp, 'cfg3/config.yaml')
    fs.mkdirSync(path.dirname(settings), { recursive: true })
    fs.writeFileSync(settings, 'engine: xelatex\n')
    fs.writeFileSync(path.join(path.dirname(settings), 'google-token.json'), '{"secret":1}')
    // 다른 앱 목록(명령이 든 파일, 12/8)은 이 컴퓨터에만 둔다: 올리지 않는다 (아래 ls-tree가 못박는다)
    fs.writeFileSync(path.join(path.dirname(settings), 'other-apps.yaml'), 'otherApps: []\n')
    const dir = path.join(tmp, 'cfg3/backup')
    const targets = [{ id: 'beta3', path: beta }]
    const run = () => backupWorkbenches({ dir, remote, targets, settings, machine: 'mac1', now: new Date('2026-10-04T08:00:00Z') })
    expect(await run()).toMatchObject({ pushed: true, projects: ['beta3'] })
    expect(git(remote, 'ls-tree', '-r', '--name-only', 'main').split('\n')).toEqual(['_settings/mac1/config.yaml', 'beta3/workbench/log/2026-10-04.md', 'beta3/workbench/research.yaml'])

    // 다른 곳에서 GitHub를 고친다
    const other = path.join(tmp, 'other3')
    execFileSync('git', ['clone', '-q', remote, other])
    fs.writeFileSync(path.join(other, 'beta3/workbench/log/2026-10-05.md'), '- 새 일지\n')
    fs.writeFileSync(path.join(other, 'beta3/workbench/research.yaml'), 'title: GitHub\n')
    fs.writeFileSync(path.join(other, '_settings/mac1/config.yaml'), 'engine: lualatex\n')
    git(other, 'add', '-A'); git(other, 'commit', '-qm', 'other'); git(other, 'push', '-q', 'origin', 'main')
    // 맥에서는 같은 파일을 다르게 고치고, 일지 하나를 지운다
    fs.writeFileSync(path.join(beta, 'workbench/research.yaml'), 'title: Mac\n')

    const r = await run()
    expect(r.pushed).toBe(true)
    expect(r.settingsPulled).toBe(true)
    expect(fs.readFileSync(settings, 'utf8')).toBe('engine: lualatex\n')
    expect(fs.readFileSync(path.join(beta, 'workbench/log/2026-10-05.md'), 'utf8')).toBe('- 새 일지\n')
    expect(r.conflicts).toEqual(['beta3/workbench/research.yaml'])
    expect(fs.readFileSync(path.join(beta, 'workbench/research.yaml'), 'utf8')).toBe('title: Mac\n')
    expect(fs.readFileSync(path.join(beta, 'workbench/research.github-20261004.yaml'), 'utf8')).toBe('title: GitHub\n')
    expect(git(remote, 'show', 'main:beta3/workbench/research.yaml')).toBe('title: Mac')
    expect(git(remote, 'ls-tree', '-r', '--name-only', 'main')).not.toContain('google')

    // GitHub에서 지운 파일은 맥에서도 지운다
    git(other, 'pull', '-q', 'origin', 'main')
    git(other, 'rm', '-q', 'beta3/workbench/log/2026-10-04.md'); git(other, 'commit', '-qm', 'rm'); git(other, 'push', '-q', 'origin', 'main')
    const r2 = await run()
    expect(r2.pulled).toEqual(['beta3/workbench/log/2026-10-04.md'])
    expect(fs.existsSync(path.join(beta, 'workbench/log/2026-10-04.md'))).toBe(false)

    // 맥에서 workbench/가 없어지면 GitHub에서 되살린다
    fs.rmSync(path.join(beta, 'workbench'), { recursive: true })
    fs.rmSync(dir, { recursive: true, force: true }) // 지난번 기록도 없는 새 컴퓨터처럼
    await run()
    expect(fs.readFileSync(path.join(beta, 'workbench/research.yaml'), 'utf8')).toBe('title: Mac\n')
    expect(fs.existsSync(path.join(beta, 'workbench/log/2026-10-05.md'))).toBe(true)
  })

  it('앱 설정은 컴퓨터마다 따로 둔다: 새 컴퓨터의 첫 맞추기가 다른 컴퓨터의 설정을 덮지 않고, 그 컴퓨터도 받지 않는다 (10/21)', async () => {
    const remote = path.join(tmp, 'machines.git')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    const setup = (name: string, text: string) => {
      const settings = path.join(tmp, `${name}/config.yaml`)
      fs.mkdirSync(path.dirname(settings), { recursive: true })
      fs.writeFileSync(settings, text)
      return { settings, run: () => backupWorkbenches({ dir: path.join(tmp, `${name}/backup`), remote, targets: [], settings, machine: name }) }
    }
    const book = setup('book', 'researches:\n  - id: a\n    path: /Users/me/GitHub/a\n')
    expect(await book.run()).toMatchObject({ pushed: true })
    // 10/21 전에 같은 저장소에 올린 공용 사본은 건드리지 않는다
    const other = path.join(tmp, 'machines-other')
    execFileSync('git', ['clone', '-q', remote, other])
    fs.mkdirSync(path.join(other, '_settings'), { recursive: true })
    fs.writeFileSync(path.join(other, '_settings/config.yaml'), 'legacy: true\n')
    git(other, 'add', '-A'); git(other, 'commit', '-qm', 'legacy'); git(other, 'push', '-q', 'origin', 'main')

    const mini = setup('mini', 'researches: []\n')
    expect(await mini.run()).toMatchObject({ pushed: true, settingsPulled: false })
    expect(fs.readFileSync(mini.settings, 'utf8')).toBe('researches: []\n')
    expect(await book.run()).toMatchObject({ settingsPulled: false })
    expect(fs.readFileSync(book.settings, 'utf8')).toContain('/Users/me/GitHub/a')
    expect(git(remote, 'ls-tree', '-r', '--name-only', 'main').split('\n')).toEqual(['_settings/book/config.yaml', '_settings/config.yaml', '_settings/mini/config.yaml'])
    expect(git(remote, 'show', 'main:_settings/config.yaml')).toBe('legacy: true')
  })

  it('에이전트 대화는 컴퓨터마다 _chats/<컴퓨터>/로 올린다: 목록에 없다는 것만으로 지우지 않고, 사용자가 지운 것만 _deleted/로 옮긴다 (명세 186)', async () => {
    const remote = path.join(tmp, 'chats.git')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    const run = (machine: string, chats: ChatUpload) => backupWorkbenches({ dir: path.join(tmp, `chats-${machine}`), remote, targets: [], machine, chats })
    const files = () => git(remote, 'ls-tree', '-r', '--name-only', 'main').split('\n')
    const first = await run('book', { files: { 'c-1': '{"a":1}', 'c-2': '{"b":2}', '../x': 'no', _archive: '[]' }, older: { 'c-1': '{"n":0}\n' } })
    expect(first).toMatchObject({ pushed: true, chats: { count: 2, bytes: 7 + 7 + 8, skipped: [] } })
    expect(C.BackupResult.parse(first).chats!.repoBytes).toBeGreaterThan(0)
    expect(await run('mini', { files: { 'm-1': '{}' } })).toMatchObject({ pushed: true })
    // 새 컴퓨터가 옛 컴퓨터와 이름이 같고 대화가 하나도 없다: 아무것도 빠지지 않는다 (끝난 쪽지만 빠진다)
    await backupWorkbenches({ dir: path.join(tmp, 'chats-new-book'), remote, targets: [], machine: 'book', chats: { files: {} } })
    expect(files()).toEqual(['_chats/book/c-1.json', '_chats/book/c-1.older.jsonl', '_chats/book/c-2.json', '_chats/mini/m-1.json'])
    // 지운 대화는 옮기고, 지웠다고 적혔어도 지금 있는 대화는 둔다
    expect(await run('book', { files: { 'c-2': '{"b":3}' }, gone: ['c-1', 'c-2', 'nope'] })).toMatchObject({ pushed: true, chats: { count: 1 } })
    expect(files()).toEqual(['_chats/book/_deleted/c-1.json', '_chats/book/_deleted/c-1.older.jsonl', '_chats/book/c-2.json', '_chats/mini/m-1.json'])
    expect(git(remote, 'show', 'main:_chats/book/c-2.json')).toBe('{"b":3}')
    // 다른 컴퓨터의 목록에는 지운 대화가 나오지 않는다
    expect(fs.readdirSync(path.join(tmp, 'chats-book', '_chats/book')).sort()).toEqual(['_deleted', 'c-2.json'])
    // 바뀐 것이 없어도 수와 크기는 답에 있다
    expect(await run('book', { files: { 'c-2': '{"b":3}' } })).toMatchObject({ commit: null, chats: { count: 1, bytes: 7 } })
  })

  it('공개된 저장소이거나 비공개인지 확인하지 못하면 대화를 올리지 않고, 올린 수를 적지 않는다 (명세 186)', async () => {
    // 주소는 GitHub 그대로 두고 ssh만 이 시험의 저장소로 돌린다 (url.insteadOf를 쓰면 앱이 보는 주소도 이 컴퓨터의 폴더가 되어 묻지 않는다)
    const remote = path.join(tmp, 'open-chats.git'), url = 'git@github.com:someone/open-chats.git', ssh = path.join(tmp, 'ssh.sh'), was = process.env.GIT_SSH_COMMAND
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    fs.writeFileSync(ssh, `for last; do :; done\nexec "\${last%% *}" '${remote}'\n`)
    process.env.GIT_SSH_COMMAND = `sh '${ssh}'`
    const run = (name: string) => backupWorkbenches({ dir: path.join(tmp, `open-${name}`), remote: url, targets: [], machine: 'book', chats: { files: { 'c-1': '{"a":1}' } } })
    const refs = () => git(remote, 'for-each-ref')
    try {
      for (const [name, answer] of [['public', async () => Response.json({ private: false })], ['offline', async () => { throw new Error('offline') }]] as const) {
        useGithubToken(async () => null); useGithubFetch(answer) // 열쇠를 정하면 기억한 답도 지운다
        const r = await run(name)
        expect(r, name).toMatchObject({ pushed: false, error: expect.any(String) })
        expect(r.chats).toBeUndefined()
        expect(refs()).toBe('')
      }
      useGithubFetch(async () => Response.json({ private: true }))
      expect(await run('private')).toMatchObject({ pushed: true, chats: { count: 1 } })
      expect(refs()).not.toBe('')
    } finally {
      if (was === undefined) delete process.env.GIT_SSH_COMMAND; else process.env.GIT_SSH_COMMAND = was
      useGithubToken(null); useGithubFetch(async () => new Response('', { status: 404 }))
    }
  })

  it('서버로 정한 컴퓨터가 쓴 _settings/server.yaml도 함께 올려 다른 컴퓨터가 받는다 (11/20)', async () => {
    const remote = path.join(tmp, 'server.git')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    const dir = (m: string) => path.join(tmp, `server-${m}`)
    const run = (machine: string) => backupWorkbenches({ dir: dir(machine), remote, targets: [], machine, chats: { files: { [`${machine}-1`]: '{}' } } })
    expect(await run('studio')).toMatchObject({ pushed: true })
    writeServerConfig(dir('studio'), { machine: 'studio', url: 'https://studio.tail0000.ts.net' })
    expect(await run('studio')).toMatchObject({ pushed: true })
    expect(git(remote, 'ls-tree', '-r', '--name-only', 'main').split('\n')).toContain('_settings/server.yaml')
    await run('book')
    expect(readServerConfig([dir('book')])).toMatchObject({ machine: 'studio', url: 'https://studio.tail0000.ts.net' })
  })

  it('컴퓨터마다 프로젝트 목록(GitHub 주소 · 폴더 이름)을 올리고, 다른 컴퓨터의 목록을 저장소 하나에 한 번씩 읽는다', async () => {
    const remote = path.join(tmp, 'lists.git')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    const a = { id: 'a', title: 'A', remote: 'https://github.com/me/a.git', folder: 'a', tags: [], state: 'active' }
    const run = (machine: string, projects: typeof a[]) => backupWorkbenches({ dir: path.join(tmp, `lists-${machine}`), remote, targets: [], machine, projects })
    expect(await run('book', [a, { ...a, id: 'b', title: 'B', remote: 'https://github.com/me/b.git', folder: 'b', state: 'done' }])).toMatchObject({ pushed: true })
    expect(await run('imac', [{ ...a, title: 'A (iMac)' }])).toMatchObject({ pushed: true })
    expect(await run('mini', [])).toMatchObject({ pushed: true })
    const seen = otherMachineProjects(path.join(tmp, 'lists-mini'), 'mini')
    expect(seen.map((p) => [p.machine, p.title, p.state])).toEqual([['book', 'A', 'active'], ['book', 'B', 'done']])
    expect(otherMachineProjects(path.join(tmp, 'lists-book'), 'book')).toEqual([])
    expect(otherMachineProjects(path.join(tmp, 'nowhere'))).toEqual([])
  })

  it('컴퓨터 이름은 호스트 이름에서 .local을 떼고 파일 이름에 쓸 글자만 남긴다', () => {
    expect(machineName('Davidui-MacBookPro.local')).toBe('Davidui-MacBookPro')
    expect(machineName('홍길동의 Mac mini')).toBe('Mac-mini')
    expect(machineName('...')).toBe('computer')
  })

  it('비교한 뒤 맥에서 다시 고친 파일은 GitHub 것으로 덮거나 지우지 않는다', async () => {
    const remote = path.join(tmp, 'sync4.git')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    const beta = research('beta4', false)
    fs.writeFileSync(path.join(beta, 'workbench/log/2026-10-05.md'), '- 둘째 날\n')
    const dir = path.join(tmp, 'cfg4/backup')
    const targets = [{ id: 'beta4', path: beta }]
    const now = new Date('2026-10-07T08:00:00Z')
    expect(await backupWorkbenches({ dir, remote, targets, now })).toMatchObject({ pushed: true })

    // GitHub에서만 한 파일을 고치고 다른 파일을 지운다
    const other = path.join(tmp, 'other4')
    execFileSync('git', ['clone', '-q', remote, other])
    fs.writeFileSync(path.join(other, 'beta4/workbench/log/2026-10-04.md'), '- GitHub\n')
    git(other, 'rm', '-q', 'beta4/workbench/log/2026-10-05.md')
    git(other, 'add', '-A'); git(other, 'commit', '-qm', 'other'); git(other, 'push', '-q', 'origin', 'main')

    // 맞추는 도중(비교한 뒤, 쓰기 전에) 에이전트가 맥에서 두 파일을 고친다
    const beforeWrite = (abs: string) => fs.appendFileSync(abs, '- 에이전트\n')
    const r = await backupWorkbenches({ dir, remote, targets, now, beforeWrite })
    expect(r.pulled).toEqual([])
    expect(fs.readFileSync(path.join(beta, 'workbench/log/2026-10-04.md'), 'utf8')).toBe('- 일지\n- 에이전트\n')
    expect(fs.readFileSync(path.join(beta, 'workbench/log/2026-10-04.github-20261007.md'), 'utf8')).toBe('- GitHub\n')
    expect(fs.readFileSync(path.join(beta, 'workbench/log/2026-10-05.md'), 'utf8')).toBe('- 둘째 날\n- 에이전트\n')
  })
})

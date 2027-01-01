import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PathSyncError, pendingPaths, publishPaths } from './pathsync.js'
import { commitAgentWrite } from './agentCommit.js'
import { buildApp } from './app.js'
import { writeAtomic } from './fsutil.js'
import { autoPull, mergeDiverged, syncNow } from './gitsync.js'
import { withRepoLock } from './repoLock.js'
import { collectWrites } from './writeLog.js'

let tmp: string
beforeAll(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-pathsync-')) })
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
const write = (dir: string, file: string, text: string) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text) }

function setup(name: string) {
  const remote = path.join(tmp, `${name}.git`)
  const mac = path.join(tmp, `${name}-mac`)
  const cloud = path.join(tmp, `${name}-cloud`)
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
  for (const d of [mac, cloud]) {
    execFileSync('git', ['clone', '-q', remote, d], { stdio: 'ignore' })
    g(d, 'config', 'user.name', 't'); g(d, 'config', 'user.email', 't@t')
  }
  write(mac, 'manuscript.tex', 'v1\n'); write(mac, 'workbench/comments/a.md', '# a\n')
  g(mac, 'add', '.'); g(mac, 'commit', '-qm', 'init'); g(mac, 'push', '-q', '-u', 'origin', 'main')
  g(cloud, 'pull', '-q')
  return { remote, mac, cloud }
}
const PATHS = ['workbench/comments']
const opts = { message: 'Add comments' }

describe('정한 경로만 GitHub에 올리기', () => {
  it('앞선 원격 위에 경로 안 파일만 얹어 올리고, 이 컴퓨터의 작업 트리·다른 커밋은 건드리지 않는다', async () => {
    const { remote, mac, cloud } = setup('ontop')
    // 클라우드가 코드를 고쳐 올렸다
    write(cloud, 'manuscript.tex', 'cloud\n'); g(cloud, 'commit', '-qam', 'cloud edit'); g(cloud, 'push', '-q')
    // 맥: 원고를 커밋해 두었고(올리면 안 됨), 원고를 고치는 중이며, 코멘트를 남겼다
    write(mac, 'notes.md', 'local only\n'); g(mac, 'add', 'notes.md'); g(mac, 'commit', '-qm', 'local note')
    write(mac, 'manuscript.tex', 'editing\n')
    write(mac, 'workbench/comments/a.md', '# a\n- 코멘트\n'); write(mac, 'workbench/comments/b.md', '# b\n')
    expect(await pendingPaths(mac, PATHS)).toEqual(['workbench/comments/a.md', 'workbench/comments/b.md'])

    const headBefore = g(mac, 'rev-parse', 'HEAD')
    const r = await publishPaths(mac, PATHS, opts)
    expect(r).toMatchObject({ pushed: true, files: ['workbench/comments/a.md', 'workbench/comments/b.md'] })
    expect(g(remote, 'log', '--format=%s', 'main').split('\n')).toEqual(['Add comments', 'cloud edit', 'init'])
    expect(g(remote, 'show', 'main:manuscript.tex')).toBe('cloud')
    expect(() => g(remote, 'show', 'main:notes.md')).toThrow()
    expect(g(remote, 'show', 'main:workbench/comments/a.md')).toContain('코멘트')
    // 이 컴퓨터: 코멘트 커밋만 더해졌고 작업 중인 원고는 그대로
    expect(g(mac, 'rev-parse', 'HEAD~1')).toBe(headBefore)
    expect(fs.readFileSync(path.join(mac, 'manuscript.tex'), 'utf8')).toBe('editing\n')
    expect(await pendingPaths(mac, PATHS)).toEqual([])

    // 이어서 또 남겨도 (원격에 자기가 올린 판이 있으니) 충돌로 보지 않는다
    fs.appendFileSync(path.join(mac, 'workbench/comments/a.md'), '- 둘째\n')
    expect(await publishPaths(mac, PATHS, opts)).toMatchObject({ pushed: true, files: ['workbench/comments/a.md'] })
    expect(g(remote, 'show', 'main:workbench/comments/a.md')).toContain('둘째')
    expect(await publishPaths(mac, PATHS, opts)).toMatchObject({ pushed: false, commit: null })

    // 나중에 git pull로 합쳐도 코멘트 쪽은 충돌이 없다 (작업 중이던 원고는 이 시험과 무관해 치워 둔다)
    g(mac, 'stash', '-q'); g(mac, 'pull', '-q', '--no-rebase', '--no-edit')
    expect(g(mac, 'status', '--porcelain')).toBe('')
    expect(g(mac, 'diff', 'HEAD', 'origin/main', '--', 'workbench')).toBe('')
  })

  it('한글 · 공백이 든 파일 이름도 올리고, 남은 것으로 보지 않는다 (안정성 검토 #2: 감싼 이름이라 빠졌다)', async () => {
    const { remote, mac } = setup('hangul')
    // 이 컴퓨터의 git 설정과 상관없이 기본값(감싸기)일 때 깨지던 경로
    g(mac, 'config', 'core.quotepath', 'true')
    write(mac, 'workbench/comments/한글 노트.md', '# 가\n')
    expect(await pendingPaths(mac, PATHS)).toEqual(['workbench/comments/한글 노트.md'])
    expect(await publishPaths(mac, PATHS, opts)).toMatchObject({ pushed: true, files: ['workbench/comments/한글 노트.md'] })
    expect(g(remote, 'show', 'main:workbench/comments/한글 노트.md')).toBe('# 가')
    expect(await pendingPaths(mac, PATHS)).toEqual([])
  })

  it('기록 올리기와 저절로 받기 · 동기화가 같은 저장소에서 겹쳐도 index.lock에 부딪히지 않고 다 올라간다 (안정성 검토 #1)', async () => {
    const { remote, mac, cloud } = setup('race')
    write(cloud, 'manuscript.tex', 'cloud\n'); g(cloud, 'commit', '-qam', 'cloud edit'); g(cloud, 'push', '-q')
    const jobs: Promise<unknown>[] = []
    for (let i = 0; i < 6; i++) {
      write(mac, `workbench/comments/c${i}.md`, `# ${i}\n`)
      jobs.push(publishPaths(mac, PATHS, { message: `c${i}` }), autoPull(mac), syncNow(mac))
    }
    const results = await Promise.allSettled(jobs)
    // 「합쳐야 합니다」 같은 동기화의 정상 거절은 괜찮다. git이 서로 부딪힌 오류(index.lock · 깨진 rebase)만 없어야 한다
    const errors = results.filter((r) => r.status === 'rejected').map((r) => String((r as PromiseRejectedResult).reason))
    expect(errors.filter((e) => /index\.lock|fatal|unable|another git process/i.test(e))).toEqual([])
    expect(results.filter((r, i) => i % 3 === 0 && r.status === 'rejected')).toEqual([])
    for (let i = 0; i < 6; i++) expect(g(remote, 'show', `main:workbench/comments/c${i}.md`)).toBe(`# ${i}`)
    expect(fs.existsSync(path.join(mac, '.git/index.lock'))).toBe(false)
  })

  it('저절로 받기 · 동기화는 저장소 잠금이 풀릴 때까지 기다린다', async () => {
    const { mac } = setup('wait')
    let release = () => {}
    const held = withRepoLock(mac, () => new Promise<void>((r) => { release = r }))
    let done = false
    const pulling = Promise.all([autoPull(mac), syncNow(mac)]).then(() => { done = true })
    await new Promise((r) => setTimeout(r, 300))
    expect(done).toBe(false)
    release()
    await held; await pulling
    expect(done).toBe(true)
  })

  it('경로 밖에 커밋했다가 지운 초고는 이력으로도 올리지 않는다', async () => {
    const { remote, mac } = setup('draft')
    write(mac, 'draft.txt', '올리지 않을 초고\n'); g(mac, 'add', '.'); g(mac, 'commit', '-qm', 'draft')
    g(mac, 'rm', '-q', 'draft.txt'); g(mac, 'commit', '-qm', 'remove draft')
    const head = g(mac, 'rev-parse', 'HEAD')
    write(mac, 'workbench/comments/a.md', '# a\n- 코멘트\n')
    expect(await publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true })).toMatchObject({ pushed: true, files: ['workbench/comments/a.md'], adopted: false })
    expect(g(remote, 'log', '--format=%s', 'main').split('\n')).toEqual(['Add comments', 'init'])
    expect(g(remote, 'log', '--format=%h', 'main', '--', 'draft.txt')).toBe('')
    // 이 컴퓨터의 초고 이력은 그대로이고, 다음 기록도 이어서 올라간다
    expect(g(mac, 'rev-parse', 'HEAD~1')).toBe(head)
    write(mac, 'workbench/comments/a.md', '# a\n- 코멘트\n- 둘째\n')
    expect(await publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true })).toMatchObject({ pushed: true })
    expect(g(remote, 'show', 'main:workbench/comments/a.md')).toContain('둘째')
    expect(g(remote, 'log', '--format=%h', 'main', '--', 'draft.txt')).toBe('')
  })

  it.each([['견준 뒤', false], ['견주는 도중', true]])('합친 글을 쓰기 전, %s에 저장한 답을 덮지 않는다', async (_n, inHash) => {
    const { mac, cloud, remote } = setup(`race-${inHash}`)
    const body = (first: string) => `${first}\n2\n3\n4\n5\n6\n`
    write(mac, 'workbench/comments/a.md', body('1')); g(mac, 'commit', '-qam', 'long'); g(mac, 'push', '-q'); g(cloud, 'pull', '-q')
    write(cloud, 'workbench/comments/a.md', body('CLOUD')); write(cloud, 'workbench/comments/b.md', 'cloud\n'); g(cloud, 'add', '.'); g(cloud, 'commit', '-qm', 'cloud'); g(cloud, 'push', '-q')
    const a = path.join(mac, 'workbench/comments/a.md')
    fs.appendFileSync(a, 'mine\n'); write(mac, 'workbench/comments/b.md', 'mac\n')
    // 견주는 도중: git이 a.md를 다 읽은 바로 뒤(clean 필터)에 앱이 저장한다. 견준 뒤: 다음 파일(b.md)을 합치는 사이에 저장한다
    const armed = path.join(tmp, `race-${inHash}-armed`)
    const sh = path.join(tmp, `race-${inHash}.sh`)
    fs.writeFileSync(sh, `cat\nif [ -e '${armed}' ]; then rm '${armed}'; printf '틈에 쓴 답\\n' >> '${a}'; fi\n`)
    g(mac, 'config', 'filter.late.clean', `sh '${sh}'`)
    fs.writeFileSync(path.join(mac, '.git/info/attributes'), 'a.md filter=late\n')
    let hit = false
    const mergeText = (file: string) => (_b: string, ours: string, theirs: string) => {
      if (file.endsWith('b.md')) { if (!inHash) { hit = true; fs.appendFileSync(a, '틈에 쓴 답\n') } return 'both\n' }
      if (inHash) { hit = true; fs.writeFileSync(armed, '') }
      return ours.replace('1\n', theirs.split('\n')[0]! + '\n')
    }
    await expect(publishPaths(mac, PATHS, { ...opts, merge: true, mergeText })).rejects.toThrow('같은 파일')
    expect(hit).toBe(true)
    expect(fs.existsSync(armed)).toBe(false)
    expect(fs.readFileSync(a, 'utf8')).toContain('틈에 쓴 답')
    // 다시 올리면 셋이 모두 있다
    await publishPaths(mac, PATHS, { ...opts, merge: true, mergeText: (f) => (f.endsWith('b.md') ? () => 'both\n' : undefined) })
    const up = g(remote, 'show', 'main:workbench/comments/a.md')
    for (const part of ['CLOUD', 'mine', '틈에 쓴 답']) expect(up).toContain(part)
  })

  it.each([['다른 파일', 'manuscript.tex'], ['같은 파일', 'workbench/comments/a.md']])('사람의 올리지 않은 커밋이 있으면 에이전트 커밋 하나로 묶어 올리지 않는다 (GitHub가 %s을 고쳐 앞섬)', async (_n, file) => {
    const { remote, mac, cloud } = setup(`author-${path.basename(file)}`)
    const agent = { name: 'Agent', email: 'agent@example.com' }
    const note = 'workbench/comments/a.md'
    write(mac, note, '# a\n2\n3\n4\n5\n'); g(mac, 'commit', '-qam', 'long'); g(mac, 'push', '-q'); g(cloud, 'pull', '-q')
    write(cloud, file, `cloud\n${file === note ? '2\n3\n4\n5\n' : ''}`); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    const up = g(remote, 'rev-parse', 'main')
    fs.appendFileSync(path.join(mac, note), '사람의 줄\n'); g(mac, 'commit', '-qam', 'person')
    const person = g(mac, 'rev-parse', 'HEAD')
    fs.appendFileSync(path.join(mac, note), '에이전트의 줄\n')
    const err: unknown = await publishPaths(mac, [note], { message: 'Agent: edit', adopt: true, merge: true, author: agent }).then(() => null, (e: unknown) => e)
    expect(err).toBeInstanceOf(PathSyncError)
    expect(err).toMatchObject({ commit: g(mac, 'rev-parse', '--short', 'HEAD') })
    expect(g(remote, 'rev-parse', 'main')).toBe(up)
    expect(g(mac, 'rev-parse', 'HEAD~1')).toBe(person)
    expect(g(mac, 'log', '-2', '--format=%an')).toBe('Agent\nt')
    const blame = g(mac, 'blame', '--line-porcelain', '--', note).split('\n').filter((l) => l.startsWith('author ')).slice(-2)
    expect(blame).toEqual(['author t', 'author Agent'])
  })

  it('사람의 글이 이미 GitHub에 있으면 그 커밋이 이 컴퓨터에 남아 있어도 에이전트의 글을 올린다', async () => {
    const { remote, mac, cloud } = setup('author-known')
    const agent = { name: 'Agent', email: 'agent@example.com' }
    const note = 'workbench/comments/a.md'
    const add = (text: string) => fs.appendFileSync(path.join(mac, note), text)
    const asAgent = () => publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true, author: agent, mergeText: () => (_b, ours) => `cloud\n${ours}` })
    write(mac, 'manuscript.tex', 'draft\n'); g(mac, 'commit', '-qam', 'outside') // 올리지 않은 경로 밖 커밋: 브랜치를 옮기지 못한다
    add('사람 1\n2\n3\n4\n')
    expect(await publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true })).toMatchObject({ pushed: true, adopted: false })
    add('에이전트 1\n')
    expect(await asAgent()).toMatchObject({ pushed: true })
    // 그 뒤 GitHub에서 같은 파일을 고쳐도, 사람의 글은 GitHub 이력에 있으니 막지 않는다
    g(cloud, 'pull', '-q'); write(cloud, note, `cloud\n${fs.readFileSync(path.join(cloud, note), 'utf8')}`); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    add('에이전트 2\n')
    expect(await asAgent()).toMatchObject({ pushed: true, merged: [note] })
    expect(g(remote, 'show', `main:${note}`)).toMatch(/^cloud\n[^]*사람 1\n[^]*에이전트 2$/)
    // 올리지 않은 사람의 커밋이 새로 생기면 다시 막는다
    add('사람 2\n'); g(mac, 'commit', '-qam', 'person 2')
    add('에이전트 3\n')
    const up = g(remote, 'rev-parse', 'main')
    await expect(asAgent()).rejects.toThrow('다른 사람의 커밋')
    expect(g(remote, 'rev-parse', 'main')).toBe(up)
  })

  it.runIf(process.platform !== 'win32')('따옴표 · 탭 · 줄바꿈 · 역슬래시가 든 이름도 올리고 남은 것으로 센다', async () => {
    const { remote, mac, cloud } = setup('quoted')
    write(cloud, 'manuscript.tex', 'cloud\n'); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    const names = ['"따옴표".md', 'a\tb.md', 'a\nb.md', 'a\\b.md'].map((n) => `workbench/comments/${n}`).sort()
    for (const n of names) write(mac, n, `${n}\n`)
    expect((await pendingPaths(mac, PATHS)).sort()).toEqual(names)
    const r = await publishPaths(mac, PATHS, { ...opts, adopt: true })
    expect(r).toMatchObject({ pushed: true, adopted: true })
    expect([...r.files].sort()).toEqual(names)
    const up = execFileSync('git', ['-C', remote, 'ls-tree', '-r', '-z', '--name-only', 'main']).toString().split('\0')
    for (const n of names) expect(up).toContain(n)
    expect(await pendingPaths(mac, PATHS)).toEqual([])
  })

  it('이 컴퓨터의 올리지 않은 커밋이 모두 그 에이전트 것이면 전처럼 묶어 올린다', async () => {
    const { remote, mac, cloud } = setup('author-own')
    write(cloud, 'manuscript.tex', 'cloud\n'); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    write(mac, 'workbench/comments/a.md', '# a\n에이전트\n')
    expect(await publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true, author: { name: 'Agent', email: 'agent@example.com' } })).toMatchObject({ pushed: true, adopted: true })
    expect(g(remote, 'log', '-1', '--format=%an', 'main')).toBe('Agent')
  })

  it('올린 글을 곧바로 빼거나 새 파일을 지우면, 브랜치를 옮기지 못한 채여도 뺀 것이 올라간다', async () => {
    const { remote, mac, cloud } = setup('undone')
    const author = { name: 'Agent', email: 'agent@example.com' }
    const a = 'workbench/comments/a.md', n = 'workbench/comments/new.md'
    const send = () => publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true, author })
    write(mac, 'manuscript.tex', 'draft\n'); g(mac, 'commit', '-qam', 'outside') // 올리지 않는 경로 밖 커밋
    write(mac, a, '# a\n넣은 글\n'); write(mac, n, 'n\n')
    expect(await send()).toMatchObject({ pushed: true, adopted: false })
    write(mac, a, '# a\n'); fs.rmSync(path.join(mac, n))
    expect((await pendingPaths(mac, PATHS)).sort()).toEqual([a, n])
    const r = await send()
    expect(r.pushed).toBe(true)
    expect([...r.files].sort()).toEqual([a, n])
    expect(g(remote, 'show', `main:${a}`)).toBe('# a')
    expect(() => g(remote, 'show', `main:${n}`)).toThrow()
    expect(g(remote, 'show', 'main:manuscript.tex')).toBe('v1')
    expect(await pendingPaths(mac, PATHS)).toEqual([])
    expect(await send()).toMatchObject({ pushed: false })

    // 다른 곳에서 그 파일을 고쳤으면 되돌리지 않고, 어느 파일이 왜 올라가지 않았는지 알린다
    write(mac, a, '# a\n또 넣음\n'); await send()
    g(cloud, 'pull', '-q'); fs.appendFileSync(path.join(cloud, a), '클라우드\n'); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    write(mac, a, '# a\n')
    for (let i = 0; i < 2; i++) { // 되돌림을 커밋한 뒤에도 남은 것으로 센다
      await expect(send()).rejects.toThrow(/뺀 글이 GitHub에 남아 있지만.*a\.md/)
      expect(await pendingPaths(mac, PATHS)).toEqual([a])
    }
    expect(g(remote, 'show', `main:${a}`)).toContain('클라우드')
    expect(fs.readFileSync(path.join(mac, a), 'utf8')).toBe('# a\n')
  })

  it('뺀 자리와 다른 줄을 다른 곳에서 고쳤으면, 뺀 글은 빼고 그 고침은 두고 합쳐 올린다', async () => {
    const { remote, mac, cloud } = setup('undone-merge')
    const a = 'workbench/comments/a.md', body = '1\n2\n3\n4\n5\n6\n'
    const send = () => publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true })
    write(mac, a, body); g(mac, 'commit', '-qam', 'long'); g(mac, 'push', '-q')
    write(mac, 'manuscript.tex', 'draft\n'); g(mac, 'commit', '-qam', 'outside')
    write(mac, a, `넣은 글\n${body}`); await send()
    g(cloud, 'pull', '-q'); fs.appendFileSync(path.join(cloud, a), '클라우드\n'); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    write(mac, a, body)
    expect(await send()).toMatchObject({ pushed: true, merged: [a] })
    expect(g(remote, 'show', `main:${a}`)).toBe(`${body}클라우드`)
    expect(fs.readFileSync(path.join(mac, a), 'utf8')).toBe(`${body}클라우드\n`)
    expect(await pendingPaths(mac, PATHS)).toEqual([])
    // 빼면서 다른 줄도 함께 고쳐도 뺀 글이 되살아나지 않는다
    write(mac, a, `둘째\n${body}클라우드\n`); await send()
    g(cloud, 'pull', '-q'); fs.appendFileSync(path.join(cloud, a), '클라우드 2\n'); g(cloud, 'commit', '-qam', 'cloud 2'); g(cloud, 'push', '-q')
    write(mac, a, `${body.replace('2', '2 고침')}클라우드\n`)
    expect(await send()).toMatchObject({ pushed: true, merged: [a] })
    expect(g(remote, 'show', `main:${a}`)).toBe(`${body.replace('2', '2 고침')}클라우드\n클라우드 2`)
    // GitHub에 간 적 없는 글을 넣었다 뺀 것은 올릴 것이 아니다: 다른 곳의 고침을 그대로 둔다
    const now = fs.readFileSync(path.join(mac, a), 'utf8')
    const b = 'workbench/comments/b.md'
    write(mac, b, 'b\n'); g(mac, 'add', b); g(mac, 'commit', '-qm', 'b'); fs.rmSync(path.join(mac, b)); g(mac, 'commit', '-qam', 'no b')
    g(cloud, 'pull', '-q'); write(cloud, b, 'theirs\n'); g(cloud, 'add', b); g(cloud, 'commit', '-qm', 'b'); g(cloud, 'push', '-q')
    expect(await send()).toMatchObject({ pushed: false })
    expect(g(remote, 'show', `main:${b}`)).toBe('theirs')
    expect(fs.readFileSync(path.join(mac, a), 'utf8')).toBe(now)
  })

  it('UTF-8이 아닌 파일은 바이트 그대로 합쳐 올리고, 글로만 합칠 수 있으면 고치지 않고 멈춘다', async () => {
    const { remote, mac, cloud } = setup('euc-kr')
    const a = 'workbench/comments/old.txt', log = 'workbench/log/2026-01-02.md', paths = [...PATHS, 'workbench/log']
    const ga = Buffer.from([0xb0, 0xa1, 0x0a]) // EUC-KR 「가」와 줄 끝
    const file = (...parts: (string | Buffer)[]) => Buffer.concat(parts.map((p) => Buffer.from(p)))
    const put = (dir: string, f: string, b: Buffer) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), b) }
    const there = (f: string, b: Buffer) => { g(cloud, 'pull', '-q'); put(cloud, f, b); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q') }
    const onGitHub = (f: string) => execFileSync('git', ['-C', remote, 'cat-file', 'blob', `main:${f}`])
    const send = (mergeText?: () => () => string) => publishPaths(mac, paths, { ...opts, adopt: true, merge: true, mergeText })
    put(mac, a, file('1\n', ga, '2\n', ga, '3\n')); put(mac, log, file('# log\n', ga))
    g(mac, 'add', '.'); g(mac, 'commit', '-qm', 'old'); g(mac, 'push', '-q')

    there(a, file('1\n', ga, '2\n', ga, '3 cloud\n'))
    put(mac, a, file('1 mac\n', ga, '2\n', ga, '3\n'))
    expect(await send()).toMatchObject({ pushed: true, merged: [a] })
    const both = file('1 mac\n', ga, '2\n', ga, '3 cloud\n')
    expect(onGitHub(a).equals(both)).toBe(true)
    expect(fs.readFileSync(path.join(mac, a)).equals(both)).toBe(true)

    // 따로 준 합치기와 일지의 항목 단위 합치기는 글로만 합친다
    const theirs = file('1 mac\n', ga, '2\n', ga, '3 cloud 2\n'), mine = file('1 mac 2\n', ga, '2\n', ga, '3 cloud\n')
    there(a, theirs); put(mac, a, mine)
    await expect(send(() => () => 'x')).rejects.toThrow('GitHub에서도 같은 파일이 바뀌어')
    expect(onGitHub(a).equals(theirs)).toBe(true)
    expect(fs.readFileSync(path.join(mac, a)).equals(mine)).toBe(true)
    await send()
    const logTheirs = file('# log\n', ga, '\n## 10:00 cloud\n\nc\n'), logMine = file('# log\n', ga, '\n## 11:00 mac\n\nm\n')
    there(log, logTheirs); put(mac, log, logMine)
    await expect(send()).rejects.toThrow('GitHub에서도 같은 파일이 바뀌어')
    expect(onGitHub(log).equals(logTheirs)).toBe(true)
    expect(fs.readFileSync(path.join(mac, log)).equals(logMine)).toBe(true)
  })

  it('git이 꺼낼 때 인코딩이나 줄 끝을 바꾸는 파일도, 합친 뒤 이 컴퓨터의 파일은 바뀐 꼴 그대로다', async () => {
    const { remote, mac, cloud } = setup('converted')
    const enc = 'workbench/comments/enc.txt', crlf = 'workbench/comments/crlf.md'
    const euc = (text: string) => Buffer.concat([...text].map((c) => (c === '가' ? Buffer.from([0xb0, 0xa1]) : Buffer.from(c))))
    const put = (dir: string, one: string, last: string) => {
      fs.writeFileSync(path.join(dir, enc), euc(`${one}\n가\n2\n가\n${last}\n`))
      fs.writeFileSync(path.join(dir, crlf), `${one}\r\n가\r\n2\r\n가\r\n${last}\r\n`)
    }
    write(mac, '.gitattributes', 'enc.txt working-tree-encoding=EUC-KR\ncrlf.md text eol=crlf\n')
    put(mac, '1', '3'); g(mac, 'add', '.'); g(mac, 'commit', '-qm', 'files'); g(mac, 'push', '-q'); g(cloud, 'pull', '-q')
    put(cloud, '1', '3 cloud'); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    put(mac, '1 mac', '3')
    const r = await publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true })
    expect([...r.merged ?? []].sort()).toEqual([crlf, enc])
    const both = '1 mac\n가\n2\n가\n3 cloud'
    for (const f of [enc, crlf]) expect(g(remote, 'show', `main:${f}`)).toBe(both)
    expect(fs.readFileSync(path.join(mac, enc)).equals(euc(`${both}\n`))).toBe(true)
    expect(fs.readFileSync(path.join(mac, crlf), 'utf8')).toBe(`${both}\n`.replaceAll('\n', '\r\n'))
    expect(g(mac, 'status', '--porcelain')).toBe('')
  })

  describe('이 컴퓨터의 파일이 git 안의 바이트와 같을 때의 변환', () => {
    const f = 'workbench/comments/x.txt', euc = (text: string) => Buffer.concat([...text].map((c) => (c === '가' ? Buffer.from([0xb0, 0xa1]) : Buffer.from(c))))
    /** 두 곳에서 고친 파일 하나. config는 이 컴퓨터의 git 설정, 속성은 두 곳에 같다 */
    const both = (name: string, attr: string, base: string, theirs: Buffer, ours: string, config: string[] = []) => {
      const s = setup(name)
      if (attr) write(s.mac, '.gitattributes', `x.txt ${attr}\n`)
      write(s.mac, f, base); g(s.mac, 'add', '.'); g(s.mac, 'commit', '-qm', 'file'); g(s.mac, 'push', '-q'); g(s.cloud, 'pull', '-q')
      fs.writeFileSync(path.join(s.cloud, f), theirs); g(s.cloud, 'commit', '-qam', 'cloud'); g(s.cloud, 'push', '-q')
      if (config.length) g(s.mac, 'config', ...config)
      write(s.mac, f, ours)
      return { ...s, disk: () => fs.readFileSync(path.join(s.mac, f)), onGitHub: () => execFileSync('git', ['-C', s.remote, 'cat-file', 'blob', `main:${f}`]).toString() }
    }
    const send = (mac: string, mergeText?: () => () => string) => publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true, mergeText })

    it('지금은 ASCII뿐인 EUC-KR 파일에 GitHub에서 한글이 더해져도 EUC-KR로 쓴다', async () => {
      const s = both('ascii-now', 'working-tree-encoding=EUC-KR', '1\n2\n3\n', euc('1\n2\n3 가\n'), '1 mac\n2\n3\n')
      expect(await send(s.mac)).toMatchObject({ pushed: true, merged: [f] })
      expect(s.disk().equals(euc('1 mac\n2\n3 가\n'))).toBe(true)
      expect(s.onGitHub()).toBe('1 mac\n2\n3 가\n')
    })

    it('지금은 줄바꿈이 없는 eol=crlf 파일에 줄이 더해지면 CRLF로 쓴다', async () => {
      const s = both('no-newline', 'text eol=crlf', 'a', Buffer.from('a\r\nb\r\n'), 'a mac')
      expect(await send(s.mac, () => () => 'a mac\nb\n')).toMatchObject({ pushed: true, merged: [f] })
      expect(s.disk().toString()).toBe('a mac\r\nb\r\n')
      expect(s.onGitHub()).toBe('a mac\nb\n')
    })

    it('autocrlf를 켰어도 LF로 둔 파일은 LF 그대로 둔다', async () => {
      const s = both('lf-kept', '', '1\n2\n3\n', Buffer.from('1\n2\n3 cloud\n'), '1 mac\n2\n3\n', ['core.autocrlf', 'true'])
      expect(await send(s.mac)).toMatchObject({ pushed: true, merged: [f] })
      expect(s.disk().toString()).toBe('1 mac\n2\n3 cloud\n')
      expect(s.onGitHub()).toBe('1 mac\n2\n3 cloud\n')
    })

    it('이 컴퓨터의 인코딩으로 쓸 수 없는 글자가 더해지면 아무것도 바꾸지 않고 멈춘다', async () => {
      const s = both('no-char', 'working-tree-encoding=EUC-KR', '1\n2\n3\n', Buffer.from('1\n2\n3 cloud\n'), '1 mac\n2\n3\n')
      await expect(send(s.mac, () => () => '1 mac\n2\n3 😀\n')).rejects.toThrow('GitHub에서도 같은 파일이 바뀌어')
      expect(s.disk().toString()).toBe('1 mac\n2\n3\n')
      expect(s.onGitHub()).toBe('1\n2\n3 cloud\n')
    })
  })

  it('다른 곳에서 옮긴 파일의 새 이름이 이 컴퓨터의 무시하는 파일과 같으면, 브랜치를 옮기지 않고 그 파일을 덮지 않는다', async () => {
    const { remote, mac, cloud } = setup('moved-ignored')
    g(cloud, 'mv', 'manuscript.tex', 'local.tex'); g(cloud, 'commit', '-qm', 'move'); g(cloud, 'push', '-q')
    fs.appendFileSync(path.join(mac, '.git/info/exclude'), 'local.tex\n'); write(mac, 'local.tex', '내 글\n')
    const head = g(mac, 'rev-parse', 'HEAD')
    write(mac, 'workbench/comments/a.md', '# a\n새 줄\n')
    expect(await publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true })).toMatchObject({ pushed: true, adopted: false })
    expect(fs.readFileSync(path.join(mac, 'local.tex'), 'utf8')).toBe('내 글\n')
    expect(g(mac, 'rev-parse', 'HEAD~1')).toBe(head)
    expect(g(remote, 'show', 'main:local.tex')).toBe('v1')
  })

  it('옮긴 것을 이미 커밋했어도 옛 이름과 새 이름을 모두 올릴 것으로 센다', async () => {
    const { mac } = setup('moved-committed')
    const from = 'workbench/comments/a.md', to = 'workbench/comments/archive/a.md'
    fs.mkdirSync(path.join(mac, 'workbench/comments/archive')); g(mac, 'mv', from, to); g(mac, 'commit', '-qm', 'move')
    expect(await pendingPaths(mac, PATHS)).toEqual([from, to])
  })

  it('파일을 옮기면 옛 자리에서 지운 것도 올라가고, 이 컴퓨터의 브랜치를 옮겨도 되살아나지 않는다', async () => {
    const { remote, mac, cloud } = setup('moved')
    write(cloud, 'manuscript.tex', 'cloud\n'); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    const from = 'workbench/comments/a.md', to = 'workbench/comments/archive/a.md'
    fs.mkdirSync(path.join(mac, 'workbench/comments/archive')); fs.renameSync(path.join(mac, from), path.join(mac, to))
    expect(await pendingPaths(mac, PATHS)).toEqual([from, to])
    const r = await publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true })
    expect(r).toMatchObject({ pushed: true, adopted: true })
    expect(g(remote, 'ls-tree', '-r', '--name-only', 'main', 'workbench')).toBe(to)
    expect(fs.existsSync(path.join(mac, from))).toBe(false)
  })

  it('원격에서도 같은 파일이 이 컴퓨터가 모르는 내용으로 바뀌었으면 올리지 않고 멈춘다', async () => {
    const { remote, mac, cloud } = setup('conflict')
    write(cloud, 'workbench/comments/a.md', '# a\n- 클라우드\n'); g(cloud, 'commit', '-qam', 'cloud comment'); g(cloud, 'push', '-q')
    write(mac, 'workbench/comments/a.md', '# a\n- 맥\n')
    await expect(publishPaths(mac, PATHS, opts)).rejects.toThrow(/같은 파일이 바뀌어.*a\.md/)
    expect(g(remote, 'log', '--format=%s', '-n', '1', 'main')).toBe('cloud comment')
    // 맥의 코멘트는 커밋으로 남아 있다
    expect(g(mac, 'log', '--format=%s', '-n', '1')).toBe('Add comments')
  })

  it('원격이 앞서 있지 않고 커밋이 경로 안뿐이면 그대로 올린다. 경로 밖이나 저장소 밖 경로는 받지 않는다', async () => {
    const { remote, mac } = setup('plain')
    write(mac, 'workbench/comments/a.md', '# a\n- 하나\n')
    const r = await publishPaths(mac, PATHS, opts)
    expect(r.pushed).toBe(true)
    expect(g(remote, 'rev-parse', 'main')).toBe(g(mac, 'rev-parse', 'HEAD'))
    await expect(publishPaths(mac, ['../x'], opts)).rejects.toThrow(/상대 경로/)
    await expect(publishPaths(mac, ['.'], opts)).rejects.toThrow(/상대 경로/)
  })

  it.each(['다른 작업 폴더가 올린 판', '되돌린 HEAD가 모르는 판'])('이 브랜치의 이력에 없는 판은 이 컴퓨터가 올렸어도 덮지 않는다: %s', async (kind) => {
    const other = kind.startsWith('다른'), { remote, mac } = setup(`unseen-${other}`)
    const a = 'workbench/comments/a.md', from = other ? path.join(tmp, 'unseen-worktree') : mac
    if (other) g(mac, 'worktree', 'add', '-q', '--track', '-b', 'side', from, 'origin/main')
    write(from, 'manuscript.tex', 'draft\n'); g(from, 'commit', '-qam', 'outside')
    const start = g(from, 'rev-parse', 'HEAD')
    write(from, a, '# a\n본 적 없는 글\n')
    expect(await publishPaths(from, PATHS, { ...opts, merge: true })).toMatchObject({ pushed: true })
    if (!other) g(mac, 'reset', '-q', '--keep', start)
    // 여기서는 넣었다 뺀 것뿐이다
    write(mac, a, '# a\n넣음\n'); g(mac, 'commit', '-qam', 'in'); write(mac, a, '# a\n'); g(mac, 'commit', '-qam', 'out')
    await publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true }).catch((e: unknown) => expect(e).toBeInstanceOf(PathSyncError))
    expect(g(remote, 'show', `main:${a}`)).toBe('# a\n본 적 없는 글')
  })

  it('올린 기록이 없는 옛 올림 뒤에도 양쪽이 덧붙이기만 한 파일은 합쳐 올리고, 여기서 뺀 글이 있으면 멈춘다', async () => {
    const { remote, mac, cloud } = setup('no-log')
    const a = 'workbench/comments/a.md', body = '1\n2\n3\n4\n5\n6\n'
    const send = () => publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true })
    const forget = () => fs.rmSync(path.join(mac, '.git/rw-pushed')) // 이 기록이 생기기 전에 올린 것처럼
    const there = (text: string) => { g(cloud, 'pull', '-q'); fs.appendFileSync(path.join(cloud, a), text); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q') }
    write(mac, a, body); g(mac, 'commit', '-qam', 'long'); g(mac, 'push', '-q')
    write(mac, 'manuscript.tex', 'draft\n'); g(mac, 'commit', '-qam', 'outside')
    write(mac, a, `맨 위\n${body}`); await send(); forget()
    there('클라우드\n')
    write(mac, a, `맨 위\n${body.replace('3\n', '3\n가운데\n')}`)
    expect(await send()).toMatchObject({ pushed: true, merged: [a] })
    const both = `맨 위\n${body.replace('3\n', '3\n가운데\n')}클라우드`
    expect(g(remote, 'show', `main:${a}`)).toBe(both)
    expect(fs.readFileSync(path.join(mac, a), 'utf8')).toBe(`${both}\n`)
    // 여기서 뺀 글이 있으면, 다른 줄도 고쳤더라도 멈춘다: base를 조상으로 합치면 뺀 글이 되살아난다
    forget(); there('클라우드 2\n')
    write(mac, a, `${both.replace('맨 위\n', '').replace('5\n', '5\n더함\n')}\n`)
    await expect(send()).rejects.toThrow('GitHub에서도 같은 파일이 바뀌어')
    expect(g(remote, 'show', `main:${a}`)).toBe(`${both}\n클라우드 2`)
  })

  it('다른 곳의 고침과 합쳐 올린 뒤 처음 글이 다시 저장되면, 일부러 뺀 것인지 모르므로 GitHub의 글을 두고 알린다', async () => {
    const { remote, mac, cloud } = setup('stale')
    const a = 'workbench/comments/a.md', body = '1\n2\n3\n4\n5\n6\n'
    const send = () => publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true })
    write(mac, a, body); g(mac, 'commit', '-qam', 'long'); g(mac, 'push', '-q'); g(cloud, 'pull', '-q')
    write(mac, 'manuscript.tex', 'draft\n'); g(mac, 'commit', '-qam', 'outside')
    fs.appendFileSync(path.join(cloud, a), '클라우드\n'); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    write(mac, a, `넣은 글\n${body}`)
    expect(await send()).toMatchObject({ pushed: true, merged: [a] })
    write(mac, a, body)
    await expect(send()).rejects.toThrow(/뺀 글이 GitHub에 남아 있지만.*a\.md/)
    expect(g(remote, 'show', `main:${a}`)).toBe(`넣은 글\n${body}클라우드`)
    expect(fs.readFileSync(path.join(mac, a), 'utf8')).toBe(body)
  })

  it('다른 곳의 고침과 합쳐 올린 뒤 합치기 전 글이 다시 저장되면, GitHub의 고침을 지우지 않고 알리며 나머지는 올린다', async () => {
    const { remote, mac, cloud } = setup('stale-mine')
    const a = 'workbench/comments/a.md', c = 'workbench/comments/c.md', body = '1\n2\n3\n4\n5\n6\n'
    const send = () => publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true })
    const up = () => g(remote, 'show', `main:${a}`)
    write(mac, a, body); g(mac, 'commit', '-qam', 'long'); g(mac, 'push', '-q'); g(cloud, 'pull', '-q')
    write(mac, 'manuscript.tex', 'draft\n'); g(mac, 'commit', '-qam', 'outside')
    fs.appendFileSync(path.join(cloud, a), '클라우드\n'); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    const old = `맨 위\n${body}`
    write(mac, a, old)
    expect(await send()).toMatchObject({ pushed: true, merged: [a] })
    // 합치기 전 글 그대로, 그리고 거기에 새 줄을 더하거나 고친 글 (다른 곳의 고침과 맞닿은 끝자리도)
    for (const text of [old, `${old}끝\n`, old.replace('6\n', '6 다르게\n'), old.replace('3\n', '3\n새 줄\n')]) {
      write(mac, a, text); write(mac, c, text)
      await expect(send()).rejects.toThrow(/다른 곳의 고침을 지울 수 있어.*a\.md.*나머지 1개 파일은 올렸습니다/)
      expect(up()).toBe(`${old}클라우드`)
      expect(g(remote, 'show', `main:${c}`)).toBe(text.trim())
      expect(fs.readFileSync(path.join(mac, a), 'utf8')).toBe(text)
      expect(await pendingPaths(mac, PATHS)).toEqual([a])
    }
    // 그 뒤 GitHub가 또 바뀌어도, 앞서 합친 고침을 빼고 합치지 않는다
    g(cloud, 'pull', '-q'); write(cloud, a, fs.readFileSync(path.join(cloud, a), 'utf8').replace('6\n', '6 고침\n')); g(cloud, 'commit', '-qam', 'cloud 2'); g(cloud, 'push', '-q')
    await expect(send()).rejects.toThrow('다른 곳의 고침을 지울 수 있어')
    expect(up()).toContain('클라우드')
    // 앱의 「합치기」도 rebase를 권하지 않는다: 옛 글의 저장이 다시 얹혀 고침이 빠진다
    await expect(mergeDiverged(mac)).rejects.toThrow('git pull --no-rebase')
    // 안내대로 git pull --no-rebase로 합치면 고침과 새 줄이 모두 남고, 그 뒤 일부러 뺀 것은 올라간다
    g(mac, 'pull', '-q', '--no-rebase', '--no-edit')
    expect(await send()).toMatchObject({ pushed: true })
    expect(up()).toBe(`${old.replace('3\n', '3\n새 줄\n').replace('6\n', '6 고침\n')}클라우드`)
    write(mac, a, old)
    expect(await send()).toMatchObject({ pushed: true })
    expect(up()).toBe(old.trim())
  })

  // 합치기 표시는 제목 끝에 붙는다. 2027-01-01 전의 커밋은 글의 맨 끝에 붙어, 본문이 있으면 마지막 줄에 있다 (old-)
  const NOTE = ' (merged with GitHub)'
  const byAgent = (mac: string, file: string, text: string) => commitAgentWrite(mac, collectWrites(() => writeAtomic(path.join(mac, file), text)).writes, 'claude', 'fix', ['typo'])
  /** 클라우드가 고친 a.md를 이 컴퓨터의 글과 합쳐 올린 상태. 브랜치는 옮기지 못한다(경로 밖의 커밋) */
  const a = 'workbench/comments/a.md', body = '1\n2\n3\n4\n5\n6\n', old = `맨 위\n${body}`
  const mergedOnce = async (name: string, send: (mac: string, file: string, text: string) => Promise<unknown>) => {
    const { remote, mac, cloud } = setup(name)
    write(mac, a, body); g(mac, 'commit', '-qam', 'long'); g(mac, 'push', '-q'); g(cloud, 'pull', '-q')
    write(mac, 'manuscript.tex', 'draft\n'); g(mac, 'commit', '-qam', 'outside')
    fs.appendFileSync(path.join(cloud, a), '클라우드\n'); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    expect(await send(mac, a, old)).toMatchObject({ pushed: true, merged: [a], adopted: false })
    return { remote, mac, up: () => g(remote, 'show', `main:${a}`) }
  }
  /** 마지막 커밋(합치기)의 글을 바꾸고, 올린 기록이 새 커밋을 가리키게 한다 */
  const reword = (mac: string, message: string) => {
    const log = path.join(mac, '.git/rw-pushed'), was = g(mac, 'rev-parse', 'HEAD')
    g(mac, 'commit', '-q', '--amend', '-m', message)
    fs.writeFileSync(log, fs.readFileSync(log, 'utf8').replaceAll(was, g(mac, 'rev-parse', 'HEAD')))
  }
  const byMessage = (message: string) => (mac: string, file: string, text: string) => { write(mac, file, text); return publishPaths(mac, PATHS, { message, adopt: true, merge: true }) }
  it.each([
    ['plain', byMessage('Add comments'), `Add comments${NOTE}`, ''],
    ['body', byMessage('Add comments\n\nWhy\nRestores: abc'), `Add comments${NOTE}\n\nWhy\nRestores: abc`, ''],
    ['agent', byAgent, `Claude: fix${NOTE}\n\nSmall-Fix: typo`, ''],
    ['old-body', byMessage('Add comments\n\nWhy\nRestores: abc'), `Add comments${NOTE}\n\nWhy\nRestores: abc`, `Add comments\n\nWhy\nRestores: abc${NOTE}`],
    ['old-agent', byAgent, `Claude: fix${NOTE}\n\nSmall-Fix: typo`, `Claude: fix\n\nSmall-Fix: typo${NOTE}`],
  ])('합치기 표시를 제목 끝에 붙여 본문의 끝줄을 바꾸지 않고, 옛 꼴의 커밋도 알아보아 합치기 전 글을 올리지 않는다 (%s)', async (name, send, saved, legacy) => {
    const { mac, up } = await mergedOnce(`note-${name}`, send)
    g(mac, 'config', 'grep.patternType', 'perl') // 사용자의 git 설정이 표시의 괄호를 다르게 읽지 않게
    expect(g(mac, 'log', '-1', '--format=%B')).toBe(saved)
    if (legacy) reword(mac, legacy)
    expect(await send(mac, a, `${old}클라우드\n끝\n`)).toMatchObject({ pushed: true })
    await expect(send(mac, a, old)).rejects.toThrow(/다른 곳의 고침을 지울 수 있어.*a\.md/)
    expect(up()).toBe(`${old}클라우드\n끝`)
    expect(fs.readFileSync(path.join(mac, a), 'utf8')).toBe(old)
  })

  it.each([['new', ''], ['old', `Add comments\n\nRestores: abc${NOTE}`]])('올린 기록이 없어도 본문이 있는 합치기 커밋이 이 컴퓨터가 올린 것임을 제목으로 안다 (%s)', async (name, legacy) => {
    const send = byMessage('Add comments\n\nRestores: abc')
    const { mac, up } = await mergedOnce(`own-${name}`, send)
    if (legacy) reword(mac, legacy)
    fs.rmSync(path.join(mac, '.git/rw-pushed'))
    // 이 컴퓨터가 쓴 줄을 뺀다: 올린 판을 모르면 합칠 조상을 가릴 수 없어 멈춘다
    expect(await send(mac, a, `${body}클라우드\n`)).toMatchObject({ pushed: true })
    expect(up()).toBe(`${body}클라우드`)
  })

  it('본문 가운데 줄이 합치기 표시로 끝나는 보통 커밋은 합치기 커밋으로 보지 않는다', async () => {
    const { mac, up } = await mergedOnce('note-middle', byMessage('Add comments'))
    const send = byMessage(`Edit\n\nAfter the last one${NOTE}\nmore`)
    expect(await send(mac, a, `${old.replace('3\n', '3\n새 줄\n')}클라우드\n`)).toMatchObject({ pushed: true })
    // 그 커밋이 더한 줄을 빼는 것은 이 컴퓨터가 제 글을 고친 것이다
    expect(await send(mac, a, `${old}클라우드\n`)).toMatchObject({ pushed: true })
    expect(up()).toBe(`${old}클라우드`)
  })

  it('합쳐 올린 글을 이어서 고치거나, 합쳐진 다른 곳의 줄을 고친 것은 멈추지 않고 올린다', async () => {
    const { remote, mac, cloud } = setup('after-merge')
    const a = 'workbench/comments/a.md', body = '1\n2\n3\n4\n5\n6\n'
    const send = (text: string) => { write(mac, a, text); return publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true }) }
    write(mac, a, body); g(mac, 'commit', '-qam', 'long'); g(mac, 'push', '-q'); g(cloud, 'pull', '-q')
    write(mac, 'manuscript.tex', 'draft\n'); g(mac, 'commit', '-qam', 'outside')
    fs.appendFileSync(path.join(cloud, a), '클라우드\n둘째 줄\n'); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    await send(`맨 위\n${body}`)
    // 고침, 다른 곳의 줄 고침, 되돌림(합친 판으로), 이 컴퓨터가 쓴 줄 빼기, 다른 곳의 줄을 앞줄과 함께 통째로 빼기
    for (const text of [`맨 위\n${body}클라우드\n둘째 줄\n끝\n`, `맨 위\n${body}클라우드 고침\n둘째 줄\n끝\n`, `맨 위\n${body}클라우드\n둘째 줄\n`, `${body}클라우드\n둘째 줄\n`, '1\n2\n3\n4\n5\n']) {
      expect(await send(text)).toMatchObject({ pushed: true, adopted: false })
      expect(g(remote, 'show', `main:${a}`)).toBe(text.trim())
    }
  })

  it('다른 곳이 고친 한 줄을 합친 뒤 다시 고친 것은 올리고, 흔한 줄만 바뀐 고침도 옛 글로 덮지 않는다', async () => {
    const { remote, mac, cloud } = setup('one-line')
    const a = 'workbench/comments/a.md'
    const body = (first: string, state: string) => `## 1\n${first}\n- 상태: ${state}\n\n## 2\n둘\n- 상태: 끝냄\n\n## 3\n셋\n- 상태: 대기\n`
    const send = (text: string) => { write(mac, a, text); return publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true }) }
    const there = (text: string) => { g(cloud, 'pull', '-q'); write(cloud, a, text); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q') }
    write(mac, a, body('질문', '대기')); g(mac, 'commit', '-qam', 'long'); g(mac, 'push', '-q')
    write(mac, 'manuscript.tex', 'draft\n'); g(mac, 'commit', '-qam', 'outside')
    there(body('질문 고침', '끝냄'))
    const mine = (text: string) => `${text}\n## 4\n넷\n`
    expect(await send(mine(body('질문', '대기')))).toMatchObject({ pushed: true, merged: [a] })
    for (const text of [body('질문을 다시 씀', '끝냄'), body('질문을 다시 씀', '진행')].map(mine)) {
      expect(await send(text)).toMatchObject({ pushed: true })
      expect(g(remote, 'show', `main:${a}`)).toBe(text.trim())
    }
    // 다른 곳이 바꾼 상태가 파일에 이미 있는 줄이다
    there(mine(body('질문을 다시 씀', '진행')).replace('셋\n- 상태: 대기', '셋\n- 상태: 끝냄'))
    const old = mine(body('질문을 다시 씀', '진행'))
    expect(await send(`${old}\n## 5\n다섯\n`)).toMatchObject({ pushed: true, merged: [a] })
    await expect(send(`${old}\n## 5\n다섯\n\n## 6\n여섯\n`)).rejects.toThrow('다른 곳의 고침을 지울 수 있어')
    expect(g(remote, 'show', `main:${a}`)).toContain('셋\n- 상태: 끝냄')
    // 양쪽이 끝에 짧은 기록을 하나씩 더했다: 뼈대가 같아 줄 수로는 가릴 수 없다
    const c = 'workbench/comments/c.md', rec = (n: number, first = '본문') => `## c-${n}\n\n- 상태: 대기\n\n${first} ${n}\n\n`
    const sendC = (text: string) => { write(mac, c, text); return publishPaths(mac, [c], { ...opts, merge: true }) }
    await sendC(rec(1) + rec(2) + rec(3))
    g(cloud, 'pull', '-q'); fs.appendFileSync(path.join(cloud, c), rec(5)); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    expect(await sendC(rec(1, '고침') + rec(2) + rec(3))).toMatchObject({ pushed: true, merged: [c] })
    await expect(sendC(rec(1, '고침') + rec(2) + rec(3) + rec(6))).rejects.toThrow('다른 곳의 고침을 지울 수 있어')
    expect(g(remote, 'show', `main:${c}`)).toContain('본문 5')
    // 다른 곳이 뺀 줄이 이 컴퓨터가 더한 기록에 또 있다
    const b = 'workbench/comments/b.md', two = '## 1\n하나\n- 상태: 대기\n\n## 2\n둘\n- 상태: 끝냄\n', more = '\n## 3\n셋\n- 상태: 대기\n'
    const sendB = (text: string) => { write(mac, b, text); return publishPaths(mac, [b], { ...opts, merge: true }) }
    await sendB(two)
    g(cloud, 'pull', '-q'); write(cloud, b, two.replace('대기', '끝냄')); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    expect(await sendB(two + more)).toMatchObject({ pushed: true, merged: [b] })
    await expect(sendB(`${two + more}\n## 4\n넷\n- 상태: 대기\n`)).rejects.toThrow('다른 곳의 고침을 지울 수 있어')
    expect(g(remote, 'show', `main:${b}`)).toContain('하나\n- 상태: 끝냄')
  })

  it('옛 글을 다시 저장하며 다른 곳의 고침에 든 흔한 줄을 다른 자리에 써도, 남은 고침으로 보지 않는다', async () => {
    const { remote, mac, cloud } = setup('common-line')
    const a = 'workbench/comments/a.md'
    const old = (first: string) => `## 1\n${first}\n- 상태: 대기\n\n## 2\n둘\n- 상태: 대기\n`
    const send = (text: string) => { write(mac, a, text); return publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true }) }
    write(mac, a, old('하나')); g(mac, 'commit', '-qam', 'long'); g(mac, 'push', '-q'); g(cloud, 'pull', '-q')
    write(mac, 'manuscript.tex', 'draft\n'); g(mac, 'commit', '-qam', 'outside')
    const theirs = old('하나').replace('둘\n- 상태: 대기\n', '둘\n- 상태: 끝냄\n### 답\n그래서\n')
    write(cloud, a, theirs); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    expect(await send(old('하나 고침'))).toMatchObject({ pushed: true, merged: [a] })
    // 첫 기록의 상태를 바꾸거나, 같은 상태의 새 기록을 끝에 더한다
    for (const text of [old('하나 고침').replace('대기', '끝냄'), `${old('하나 고침')}\n## 3\n셋\n- 상태: 끝냄\n`]) {
      await expect(send(text)).rejects.toThrow('다른 곳의 고침을 지울 수 있어')
      expect(g(remote, 'show', `main:${a}`)).toBe(theirs.replace('하나', '하나 고침').trim())
    }
  })

  it('같은 사람의 다른 컴퓨터가 앞의 판으로 되돌린 것을 이 컴퓨터가 올린 것으로 보지 않는다', async () => {
    const { remote, mac, cloud } = setup('same-person')
    const a = 'workbench/comments/a.md', one = '1\n2\n3\n4\n5\n6\n7\n'
    const send = (text: string) => { write(mac, a, text); return publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true }) }
    write(mac, 'manuscript.tex', 'draft\n'); g(mac, 'commit', '-qam', 'outside')
    await send(one); await send(`${one}뺄 글\n`)
    g(cloud, 'pull', '-q'); write(cloud, a, one); g(cloud, 'commit', '-qam', opts.message); g(cloud, 'push', '-q') // 글 · 작성자 · 제목이 첫 판과 같다
    expect(await send(`${one.replace('2', '2 고침')}뺄 글\n`)).toMatchObject({ pushed: true, merged: [a] })
    expect(g(remote, 'show', `main:${a}`)).toBe(one.replace('2', '2 고침').trim())
  })

  it('다른 곳이 제 고침을 스스로 빼거나 이 컴퓨터가 올린 파일을 지웠으면, 이 컴퓨터가 이어 고쳐도 되살리지 않는다', async () => {
    const { remote, mac, cloud } = setup('withdrawn')
    const a = 'workbench/comments/a.md', n = 'workbench/comments/n.md', body = '1\n2\n3\n4\n5\n6\n'
    const send = (file: string, text: string) => { write(mac, file, text); return publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true }) }
    const there = (edit: () => void) => { g(cloud, 'pull', '-q'); edit(); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q') }
    write(mac, a, body); g(mac, 'commit', '-qam', 'long'); g(mac, 'push', '-q')
    write(mac, 'manuscript.tex', 'draft\n'); g(mac, 'commit', '-qam', 'outside')
    there(() => fs.appendFileSync(path.join(cloud, a), '클라우드\n'))
    await send(a, `맨 위\n${body}`)
    there(() => write(cloud, a, `맨 위\n${body}`)) // GitHub의 글이 이 컴퓨터의 합치기 전 판과 같아진다
    expect(await send(a, `맨 위\n${body.replace('2\n', '2\n새 줄\n')}클라우드\n`)).toMatchObject({ pushed: true, merged: [a] })
    expect(g(remote, 'show', `main:${a}`)).toBe(`맨 위\n${body.replace('2\n', '2\n새 줄\n')}`.trim())
    // 제 글을 되돌리는 것은 막지 않는다: 다른 곳의 고침은 이미 GitHub에 없다
    expect(await send(a, `맨 위\n${body}`)).toMatchObject({ pushed: true })
    await send(n, 'n\n')
    there(() => fs.rmSync(path.join(cloud, n)))
    await expect(send(n, 'n\n더함\n')).rejects.toThrow('다른 곳의 고침을 지울 수 있어')
    expect(() => g(remote, 'show', `main:${n}`)).toThrow()
  })

  it('다른 곳이 따로 쓴 같은 글이나 다른 곳이 지운 파일은, 이 컴퓨터의 옛 판과 같아도 아는 글로 보지 않는다', async () => {
    const { remote, mac, cloud } = setup('same-text')
    const a = 'workbench/comments/a.md', d = 'workbench/comments/d.md'
    const send = () => publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true })
    write(mac, a, '1\n2\n3\n'); write(mac, d, 'd\n'); g(mac, 'add', '.'); g(mac, 'commit', '-qm', 'long'); g(mac, 'push', '-q'); g(cloud, 'pull', '-q')
    // 다른 곳: a.md를 고치고 d.md를 지웠다. 이 컴퓨터: 같은 것을 했다가 a.md를 더 고치고 d.md를 다시 만들었다
    write(cloud, a, '1\n2 고침\n3\n'); fs.rmSync(path.join(cloud, d)); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    write(mac, a, '1\n2 고침\n3\n'); fs.rmSync(path.join(mac, d)); g(mac, 'commit', '-qam', 'same')
    write(mac, a, '1\n2 또 고침\n3\n'); write(mac, d, 'd 새로\n')
    await expect(send()).rejects.toThrow('다른 곳의 고침을 지울 수 있어')
    expect(g(remote, 'show', `main:${a}`)).toBe('1\n2 고침\n3')
    expect(() => g(remote, 'show', `main:${d}`)).toThrow()
  })

  it.runIf(process.platform !== 'win32')('합친 뒤 올리지 못했으면, 다시 올릴 때 더 합칠 것이 없어도 올린다', async () => {
    const { remote, mac, cloud } = setup('retry')
    const a = 'workbench/comments/a.md', body = '1\n2\n3\n4\n5\n6\n'
    const send = () => publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true })
    write(mac, a, body); g(mac, 'commit', '-qam', 'long'); g(mac, 'push', '-q'); g(cloud, 'pull', '-q')
    fs.appendFileSync(path.join(cloud, a), '클라우드\n'); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    const hook = path.join(remote, 'hooks/pre-receive')
    fs.mkdirSync(path.dirname(hook), { recursive: true }); fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 })
    write(mac, a, `맨 위\n${body}`)
    await expect(send()).rejects.toThrow('GitHub에 올리지 못했습니다')
    fs.rmSync(hook)
    expect(await send()).toMatchObject({ pushed: true })
    expect(g(remote, 'show', `main:${a}`)).toBe(`맨 위\n${body}클라우드`)
  })

  it.runIf(process.platform !== 'win32')('다시 올릴 때 더 합칠 것이 없는 파일은, git이 꺼낼 때 바꾸는 파일이어도 이 컴퓨터의 바이트를 그대로 둔다', async () => {
    const { remote, mac, cloud } = setup('retry-converted')
    const a = 'workbench/comments/x.txt', euc = (text: string) => Buffer.concat([...text].map((c) => (c === '가' ? Buffer.from([0xb0, 0xa1]) : Buffer.from(c))))
    const put = (dir: string, text: string) => fs.writeFileSync(path.join(dir, a), euc(text))
    const send = () => publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true })
    write(mac, '.gitattributes', 'x.txt working-tree-encoding=EUC-KR\n')
    put(mac, '1\n가\n3\n'); g(mac, 'add', '.'); g(mac, 'commit', '-qm', 'file'); g(mac, 'push', '-q'); g(cloud, 'pull', '-q')
    put(cloud, '1\n가\n3 cloud\n'); g(cloud, 'commit', '-qam', 'cloud'); g(cloud, 'push', '-q')
    const hook = path.join(remote, 'hooks/pre-receive')
    fs.mkdirSync(path.dirname(hook), { recursive: true }); fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 })
    put(mac, '1 mac\n가\n3\n')
    await expect(send()).rejects.toThrow('GitHub에 올리지 못했습니다')
    fs.rmSync(hook)
    const before = fs.readFileSync(path.join(mac, a)), r = await send()
    expect(r).toMatchObject({ pushed: true }); expect(r.merged).toBeUndefined()
    expect(before.equals(euc('1 mac\n가\n3 cloud\n'))).toBe(true)
    expect(fs.readFileSync(path.join(mac, a)).equals(before)).toBe(true)
    expect(g(remote, 'show', `main:${a}`)).toBe('1 mac\n가\n3 cloud')
  })

  it('올린 기록이 없거나 올린 뒤 커밋을 다시 썼어도, 이 컴퓨터가 올린 것이 분명하면 이어서 고친 것을 올린다', async () => {
    const { remote, mac } = setup('no-log-added')
    const a = 'workbench/comments/a.md'
    const send = (text: string) => { write(mac, a, text); return publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true }) }
    write(mac, 'manuscript.tex', 'draft\n'); g(mac, 'commit', '-qam', 'outside')
    await send('# a\n하나\n'); fs.rmSync(path.join(mac, '.git/rw-pushed'))
    expect(await send('# a\n하나 고침\n둘\n')).toMatchObject({ pushed: true })
    expect(g(remote, 'show', `main:${a}`)).toBe('# a\n하나 고침\n둘')
    g(mac, 'rebase', '-q', '--force-rebase', g(mac, 'merge-base', 'HEAD', 'origin/main'))
    expect(await send('# a\n하나 또 고침\n')).toMatchObject({ pushed: true })
    expect(g(remote, 'show', `main:${a}`)).toBe('# a\n하나 또 고침')
  })

  it('되돌린 파일을 합치지 못하면 그 파일만 빼고 나머지를 올리며, 뺀 파일을 알린다. 고친 파일이 겹치면 아무것도 올리지 않는다', async () => {
    const { remote, mac, cloud } = setup('left')
    const a = 'workbench/comments/a.md', c = 'workbench/comments/c.md', d = 'workbench/comments/d.md'
    const send = () => publishPaths(mac, PATHS, { ...opts, adopt: true, merge: true })
    const there = (f: string, text: string) => { g(cloud, 'pull', '-q'); write(cloud, f, text); g(cloud, 'add', '.'); g(cloud, 'commit', '-qm', 'cloud'); g(cloud, 'push', '-q') }
    there('other.md', 'o\n')
    write(mac, a, '# a\n넣은 글\n')
    expect(await publishPaths(mac, PATHS, { ...opts, merge: true })).toMatchObject({ pushed: true }) // 브랜치를 옮기지 않고 올림
    there(a, '# a\n넣은 글을 고침\n')
    write(mac, a, '# a\n'); write(mac, c, 'c\n')
    await expect(send()).rejects.toThrow(/뺀 글이 GitHub에 남아 있지만.*: workbench\/comments\/a\.md\. .*나머지 1개 파일은 올렸습니다/)
    expect(g(remote, 'show', `main:${c}`)).toBe('c')
    expect(g(remote, 'show', `main:${a}`)).toBe('# a\n넣은 글을 고침')
    expect(fs.readFileSync(path.join(mac, a), 'utf8')).toBe('# a\n') // 브랜치를 옮기면 뺀 글이 되살아난다
    expect(await pendingPaths(mac, PATHS)).toEqual([a])
    await expect(send()).rejects.toThrow(/다시 빼 주세요$/) // 남은 것이 그것뿐일 때
    // 이번에 고친 파일이 겹치면 다른 것도 올리지 않는다
    there(c, 'theirs\n'); write(mac, c, 'mine\n'); write(mac, d, 'd\n')
    await expect(send()).rejects.toThrow('GitHub에서도 같은 파일이 바뀌어')
    expect(() => g(remote, 'show', `main:${d}`)).toThrow()
  })

  it('연구 저장소의 코멘트 기록을 앱 API로 확인하고 올린다 (records/unpublished · publish)', async () => {
    const { remote, mac } = setup('route')
    const app = buildApp({ configDir: path.join(tmp, 'route-config') })
    try {
      const id = (await app.inject({ method: 'POST', url: '/api/researches', payload: { path: mac, createWorkbench: true } })).json().id
      write(mac, 'workbench/comments/b.md', '# b\n')
      expect((await app.inject({ method: 'GET', url: `/api/researches/${id}/records/unpublished` })).json()).toEqual({ files: ['workbench/comments/b.md'] })
      expect((await app.inject({ method: 'POST', url: `/api/researches/${id}/records/publish` })).json()).toMatchObject({ pushed: true, files: ['workbench/comments/b.md'] })
      expect(g(remote, 'show', 'main:workbench/comments/b.md')).toBe('# b')
    } finally { await app.close() }
  })
})

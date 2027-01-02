import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { RepoSync } from '@rw/core/contract/research'
import { buildApp } from './app.js'
import { git } from './git.js'
import { autoPull, BEFORE_MERGE_REF, fastForward, mergeDiverged, pullOver, repoInfo, repoSync, switchToDefault, syncNow } from './gitsync.js'
import { publishPaths } from './pathsync.js'
import { localSyncState, syncChanges } from './gitSyncState.js'
import { withLang } from './i18n.js'
import { gitTest as g, syncRepo } from './gitSyncTestkit.js'
import { tmp, useSampleApp } from './testkit.js'

useSampleApp()

// Record HEAD, index, status and every working file byte, including untracked/ignored files.
const snapshot = (repo: string) => {
  const files: Record<string, Buffer> = {}
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git') continue
      const file = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(file)
      else files[path.relative(repo, file)] = fs.readFileSync(file)
    }
  }
  walk(repo)
  return { head: g(repo, 'rev-parse', 'HEAD'), index: g(repo, 'ls-files', '--stage', '-z'), status: g(repo, 'status', '--porcelain', '-z'), files }
}

const gitStatus = (repo: string) => execFileSync('git', ['-C', repo, 'status', '--porcelain', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)

describe('safe research fast-forward with local edits', () => {
  it.each([false, true])('preserves unrelated local bytes and index (staged=%s) and validates route replies', async (staged) => {
    const { mine, incoming } = syncRepo(tmp, `dirty-${staged}`, { 'local 글.md': 'old\n', 'remote.md': 'old\n' })
    g(mine, 'config', 'merge.autoStash', 'true') // the app must never stash, even if user config enables it
    const bytes = Buffer.from('커밋 안 한 글\r\n\t끝 \n\0', 'utf8')
    fs.writeFileSync(path.join(mine, 'local 글.md'), bytes)
    if (staged) g(mine, 'add', 'local 글.md')
    const index = g(mine, 'ls-files', '--stage', '--', 'local 글.md')
    const head = incoming({ 'remote.md': 'new\n' })
    const sa = buildApp({ configDir: path.join(tmp, `dirty-config-${staged}`) })
    try {
      const id = (await sa.inject({ method: 'POST', url: '/api/researches', payload: { path: mine } })).json().id
      const checked = await sa.inject({ method: 'GET', url: `/api/researches/${id}/sync?fetch=1` })
      expect(checked.statusCode).toBe(200)
      expect(checked.json().sync).toMatchObject({ behind: 1, ahead: 0, dirty: 1, conflicts: [], conflictCount: 0, canUpdate: true })
      const result = await sa.inject({ method: 'POST', url: `/api/researches/${id}/sync/update` })
      expect(result.statusCode).toBe(200)
      expect(result.json().sync).toMatchObject({ behind: 0, dirty: 1, conflicts: [], conflictCount: 0, canUpdate: false })
      expect(g(mine, 'rev-parse', 'HEAD')).toBe(head)
      expect(fs.readFileSync(path.join(mine, 'local 글.md'))).toEqual(bytes)
      expect(g(mine, 'ls-files', '--stage', '--', 'local 글.md')).toBe(index)
      expect(g(mine, 'stash', 'list')).toBe('')
      expect(fs.readFileSync(path.join(mine, 'remote.md'), 'utf8')).toBe('new\n')
    } finally { await sa.close() }
  })

  it.each(['unstaged', 'staged', 'untracked', 'deleted', 'renamed-local', 'renamed-remote'])('rejects %s overlap, keeping HEAD, index and all bytes', async (kind) => {
    const file = ' 글 한글 \t".md'
    const renamed = '새 이름.md'
    const { mine, incoming } = syncRepo(tmp, `overlap-${kind}`, kind === 'untracked' ? {} : { [file]: 'original\n' })
    if (kind === 'deleted') fs.unlinkSync(path.join(mine, file))
    else if (kind === 'renamed-local') g(mine, 'mv', '--', file, renamed)
    else fs.writeFileSync(path.join(mine, file), '나의 글\r\n')
    if (kind === 'staged') g(mine, 'add', '--', file)
    incoming(kind === 'renamed-remote' ? { [file]: null, [renamed]: 'original\n' } : { [file]: 'GitHub 글\n' })
    const before = snapshot(mine)
    expect(RepoSync.parse(await repoSync(mine, { fetch: true, force: true }))).toMatchObject({ behind: 1, dirty: kind === 'untracked' ? 0 : 1, conflicts: [file], conflictCount: 1, canUpdate: false })
    await expect(fastForward(mine)).rejects.toThrow(file)
    expect(snapshot(mine)).toEqual(before)
  })

  it('sorts/caps conflict paths at 20 and reports the full count after the first five names', async () => {
    const files = Object.fromEntries(Array.from({ length: 23 }, (_, i) => [`note-${String(i).padStart(2, '0')}.md`, 'old\n']))
    const { mine, incoming } = syncRepo(tmp, 'many-conflicts', files)
    for (const file of Object.keys(files)) fs.writeFileSync(path.join(mine, file), 'local\n')
    incoming(Object.fromEntries(Object.keys(files).map((file) => [file, 'remote\n'])))
    const before = snapshot(mine)
    const s = await repoSync(mine, { fetch: true, force: true })
    expect(s).toMatchObject({ dirty: 23, conflictCount: 23, canUpdate: false })
    expect(s!.conflicts).toEqual(Object.keys(files).sort().slice(0, 20))
    await expect(fastForward(mine)).rejects.toThrow('note-00.md, note-01.md, note-02.md, note-03.md, note-04.md 외 18개')
    expect(snapshot(mine)).toEqual(before)
  })

  it('rejects local-only commits and leaves divergent histories unchanged', async () => {
    const { mine, incoming } = syncRepo(tmp, 'ahead-dirty', { 'local.md': 'old\n' })
    fs.writeFileSync(path.join(mine, 'local.md'), 'local commit\n')
    g(mine, 'commit', '-qam', 'Local change')
    const aheadOnly = snapshot(mine)
    expect(RepoSync.parse(await repoSync(mine))).toMatchObject({ ahead: 1, behind: 0, canUpdate: false })
    await expect(fastForward(mine)).rejects.toThrow('이 컴퓨터에만 있는 커밋 1개')
    expect(snapshot(mine)).toEqual(aheadOnly)
    incoming({ 'remote.md': 'remote\n' })
    const before = snapshot(mine)
    expect(await repoSync(mine, { fetch: true, force: true })).toMatchObject({ ahead: 1, behind: 1, conflicts: [], canUpdate: false })
    await expect(fastForward(mine)).rejects.toThrow('이 컴퓨터에만 있는 커밋 1개')
    expect(snapshot(mine)).toEqual(before)
  })

  it('reports overlapping filenames in English too', async () => {
    const { mine, incoming } = syncRepo(tmp, 'english-overlap', { 'note.md': 'old\n' })
    fs.writeFileSync(path.join(mine, 'note.md'), 'local\n')
    incoming({ 'note.md': 'remote\n' })
    const saved = process.env.RW_LANG
    delete process.env.RW_LANG
    try {
      await expect(withLang('en', () => fastForward(mine))).rejects.toThrow('same files: note.md. Commit or merge first')
    } finally {
      if (saved === undefined) delete process.env.RW_LANG
      else process.env.RW_LANG = saved
    }
  })

  it('lets Git reject directory collisions and ignored-file overwrites without losing bytes', async () => {
    for (const kind of ['directory', 'ignored']) {
      const { mine, incoming } = syncRepo(tmp, `git-refusal-${kind}`)
      const file = kind === 'ignored' ? 'ignored.txt' : 'folder/local.md'
      fs.mkdirSync(path.dirname(path.join(mine, file)), { recursive: true })
      fs.writeFileSync(path.join(mine, file), 'keep me\n')
      incoming({ [kind === 'ignored' ? file : 'folder']: 'incoming\n' })
      const before = snapshot(mine)
      expect(await repoSync(mine, { fetch: true, force: true })).toMatchObject({ conflicts: [], canUpdate: true })
      await expect(fastForward(mine)).rejects.toThrow(/받아오지 못했습니다: error:/)
      expect(snapshot(mine)).toEqual(before)
    }
  })
})

// 커밋 안 한 글이 받을 커밋에 이미 있으면 잃을 글이 없어 받는다 (1/2): 맥의 글을 다른 브랜치로 백업해 합친 뒤 받기가 막혔다
describe('커밋 안 한 글이 받을 커밋에 이미 있을 때', () => {
  const read = (root: string, file: string) => fs.readFileSync(path.join(root, file), 'utf8')
  const write = (root: string, file: string, text: string) => fs.writeFileSync(path.join(root, file), text)

  it('최신 글과 같은 파일, 중간 커밋의 글과 같은 파일, 새 파일을 함께 최신 글로 받고 다른 변경은 그대로 둔다', async () => {
    const note = ' 글 한글 \t".md'
    const { mine, incoming } = syncRepo(tmp, 'received', { [note]: 'old\n', 'meta.yaml': 'old\n', 'staged.md': 'old\n', 'local.md': 'old\n', 'local-staged.md': 'old\n' })
    for (const [f, text] of [[note, 'backup\n'], ['meta.yaml', 'backup\n'], ['staged.md', 'backup\n'], ['new.md', 'backup\n'], ['local.md', 'mine\n'], ['local-staged.md', 'mine\n']] as const) write(mine, f, text)
    g(mine, 'add', 'staged.md', 'local-staged.md')
    incoming({ [note]: 'backup\n', 'meta.yaml': 'backup\n', 'staged.md': 'backup\n', 'new.md': 'backup\n' })
    const head = incoming({ [note]: 'later\n', 'staged.md': 'later\n', 'new.md': 'later\n', 'remote.md': 'new\n' })
    expect(RepoSync.parse(await repoSync(mine, { fetch: true, force: true }))).toMatchObject({ behind: 2, conflicts: [], conflictCount: 0, canUpdate: true })
    expect(await localSyncState(mine)).toMatchObject({ behind: 2, conflicts: [] })
    expect(await syncNow(mine)).toMatchObject({ behind: 0, ahead: 0, dirty: 2 })
    expect(g(mine, 'rev-parse', 'HEAD')).toBe(head)
    for (const f of [note, 'staged.md', 'new.md']) expect(read(mine, f)).toBe('later\n')
    expect(read(mine, 'meta.yaml')).toBe('backup\n')
    expect(read(mine, 'remote.md')).toBe('new\n')
    expect(read(mine, 'local.md')).toBe('mine\n')
    expect(gitStatus(mine)).toEqual(['M  local-staged.md', ' M local.md'])
  })

  it('자동 받기도 받는다', async () => {
    const { mine, incoming } = syncRepo(tmp, 'received-auto', { 'a.md': 'old\n' })
    write(mine, 'a.md', 'backup\n')
    incoming({ 'a.md': 'backup\n' })
    incoming({ 'a.md': 'later\n' })
    expect(await autoPull(mine)).toBe(true)
    expect(read(mine, 'a.md')).toBe('later\n')
    expect(gitStatus(mine)).toEqual([])
  })

  it('합치기 커밋이 버린 쪽에만 있는 글도 이력에 있는 글이다', async () => {
    const { mine, remote, incoming } = syncRepo(tmp, 'received-merge', { 'a.md': 'old\n' })
    const base = g(mine, 'rev-parse', 'HEAD')
    const side = incoming({ 'a.md': 'backup\n' })
    const commit = g(remote, '-c', 'user.name=T', '-c', 'user.email=t@example.com', 'commit-tree', `${base}^{tree}`, '-p', base, '-p', side, '-m', 'Merge, keep ours')
    g(remote, 'update-ref', 'refs/heads/main', commit)
    incoming({ 'a.md': 'later\n' })
    write(mine, 'a.md', 'backup\n')
    await fastForward(mine)
    expect(read(mine, 'a.md')).toBe('later\n')
  })

  it('하나라도 GitHub에 없는 글이면 아무것도 바꾸지 않고 그 파일만 알린다', async () => {
    const { mine, incoming } = syncRepo(tmp, 'received-partly', { 'a.md': 'old\n', 'b.md': 'old\n' })
    write(mine, 'a.md', 'backup\n')
    write(mine, 'b.md', 'only here\n')
    incoming({ 'a.md': 'backup\n', 'b.md': 'remote\n' })
    const before = snapshot(mine)
    expect(await repoSync(mine, { fetch: true, force: true })).toMatchObject({ conflicts: ['b.md'], conflictCount: 1, canUpdate: false })
    await expect(fastForward(mine)).rejects.toThrow(/고쳐 받지 않습니다: b\.md\. /)
    expect(await autoPull(mine)).toBe(false)
    expect(snapshot(mine)).toEqual(before)
  })

  it.each(['deleted', 'renamed', 'partly-staged', 'deleted-on-github', 'line-endings', 'executable'])('%s 파일은 전처럼 멈춘다', async (kind) => {
    const { mine, incoming } = syncRepo(tmp, `received-not-${kind}`, { 'a.md': 'old\n' })
    if (kind === 'line-endings') g(mine, 'config', 'core.autocrlf', 'input')
    incoming({ 'a.md': 'backup\n' })
    if (kind === 'deleted-on-github') incoming({ 'a.md': null })
    if (kind === 'deleted') fs.unlinkSync(path.join(mine, 'a.md'))
    else if (kind === 'renamed') g(mine, 'mv', 'a.md', 'b.md')
    else if (kind === 'partly-staged') { write(mine, 'a.md', 'only in index\n'); g(mine, 'add', 'a.md'); write(mine, 'a.md', 'backup\n') }
    else write(mine, 'a.md', kind === 'line-endings' ? 'backup\r\n' : 'backup\n')
    if (kind === 'executable') fs.chmodSync(path.join(mine, 'a.md'), 0o755)
    const before = snapshot(mine)
    await expect(fastForward(mine)).rejects.toThrow('고쳐 받지 않습니다: a.md')
    expect(snapshot(mine)).toEqual(before)
  })

  it('확인한 뒤 파일이 다시 저장되면 덮지 않고, 인덱스도 전과 같다', async () => {
    const { mine, incoming } = syncRepo(tmp, 'received-race', { 'a.md': 'old\n', 'b.md': 'old\n' })
    for (const f of ['a.md', 'b.md', 'new.md']) write(mine, f, 'backup\n')
    g(mine, 'add', 'b.md')
    incoming({ 'a.md': 'backup\n', 'b.md': 'backup\n', 'new.md': 'backup\n' })
    incoming({ 'a.md': 'later\n', 'b.md': 'later\n', 'new.md': 'later\n' })
    g(mine, 'fetch', '-q')
    const { received, up } = await syncChanges(mine, (args) => git(mine, args), { ahead: 0, behind: 2 })
    expect(received.map((f) => f.path)).toEqual(['a.md', 'b.md', 'new.md'])
    write(mine, 'a.md', 'typing\n') // 같은 길이의 다른 글
    const before = snapshot(mine)
    await expect(pullOver(mine, received, up)).rejects.toThrow()
    expect(snapshot(mine)).toEqual(before)
  })

  it('견준 뒤 GitHub의 이력이 바뀌어 들어와도 견준 커밋까지만 받는다', async () => {
    const { mine, remote, incoming } = syncRepo(tmp, 'received-moved', { 'a.md': 'old\n' })
    const base = g(mine, 'rev-parse', 'HEAD')
    write(mine, 'a.md', 'backup\n')
    const checked = incoming({ 'a.md': 'backup\n' })
    g(mine, 'fetch', '-q')
    const { received, up } = await syncChanges(mine, (args) => git(mine, args), { ahead: 0, behind: 2 })
    g(remote, 'update-ref', 'refs/heads/main', base)
    incoming({ 'a.md': 'rewritten\n' })
    g(mine, 'fetch', '-q', '--force')
    await pullOver(mine, received, up)
    expect(g(mine, 'rev-parse', 'HEAD')).toBe(checked)
    expect(read(mine, 'a.md')).toBe('backup\n')
  })

  it('이 컴퓨터에도 새 커밋이 있으면 겹침으로 보이고, 「합치기」도 그 파일을 알리며 멈춘다', async () => {
    const { mine, incoming } = syncRepo(tmp, 'received-ahead', { 'a.md': 'old\n' })
    write(mine, 'a.md', 'backup\n')
    incoming({ 'a.md': 'backup\n' })
    const s = { behind: 1, ahead: 0, conflicts: [], conflictCount: 0 }
    expect(await repoSync(mine, { fetch: true, force: true })).toMatchObject({ ...s, canUpdate: true })
    expect(await localSyncState(mine)).toMatchObject(s)
    write(mine, 'mine.md', 'mine\n')
    g(mine, 'add', 'mine.md')
    g(mine, 'commit', '-qm', 'Local change', '--', 'mine.md')
    const both = { behind: 1, ahead: 1, conflicts: ['a.md'], conflictCount: 1 }
    expect(await repoSync(mine)).toMatchObject({ ...both, canUpdate: false })
    expect(await localSyncState(mine)).toMatchObject(both)
    const before = snapshot(mine)
    await expect(mergeDiverged(mine)).rejects.toThrow('합치지 않았습니다: a.md')
    expect(snapshot(mine)).toEqual(before)
  })

  it('필터를 거치면 달라지는 글은 받을 수 있다고 하지 않는다', async () => {
    const { mine, incoming } = syncRepo(tmp, 'received-filter', { 'a.md': 'old\n', '.gitattributes': '*.md text\n' })
    write(mine, 'a.md', 'backup\r\n')
    incoming({ 'a.md': 'backup\r\n' })
    expect(await repoSync(mine, { fetch: true, force: true })).toMatchObject({ conflicts: ['a.md'], canUpdate: false })
  })

  it('받을 새 파일의 자리에 git이 무시하는 파일이 있으면 덮지 않는다', async () => {
    const { mine, incoming } = syncRepo(tmp, 'received-ignored', { 'a.md': 'old\n' })
    write(mine, 'a.md', 'backup\n')
    write(mine, 'ignored.txt', 'keep me\n')
    incoming({ 'a.md': 'backup\n', 'ignored.txt': 'incoming\n' })
    const before = snapshot(mine)
    await expect(fastForward(mine)).rejects.toThrow('ignored.txt')
    expect(snapshot(mine)).toEqual(before)
  })
})

// 맥의 기본 파일 시스템은 대소문자를 가리지 않는다. 앱에 등록한 경로(my-research)와 git이 돌려주는
// 실제 이름(My-Research)이 달라도 같은 저장소로 본다 (10/10: 홈 카드에 받기 표시가 없어 124커밋 뒤처짐)
const caseInsensitive = (() => {
  const d = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'Rw-Case-'))
  try { return fs.existsSync(d.toLowerCase()) } finally { fs.rmSync(d, { recursive: true, force: true }) }
})()

describe('대소문자만 다른 경로로 등록한 저장소', () => {
  it.skipIf(!caseInsensitive)('받기 상태와 STATUS용 상태가 null이 되지 않는다', async () => {
    const { mine, incoming } = syncRepo(tmp, 'Case-Repo')
    incoming({ 'remote.md': 'new\n' })
    const lower = path.join(path.dirname(mine), path.basename(mine).toLowerCase())
    expect(await repoSync(lower, { fetch: true, force: true })).toMatchObject({ behind: 1, canUpdate: true })
    expect(await localSyncState(lower)).toMatchObject({ behind: 1 })
  })
})

// 저절로 받기 (10/14): 받기 버튼과 같은 조건일 때만 받는다
describe('저절로 받기', () => {
  it('겹치는 파일이 없으면 받고, 겹치면 그대로 둔다', async () => {
    const { mine, incoming } = syncRepo(tmp, 'auto-pull', { 'a.md': 'old\n', 'b.md': 'old\n' })
    const head = incoming({ 'a.md': 'new\n' })
    expect(await autoPull(mine)).toBe(true)
    expect(g(mine, 'rev-parse', 'HEAD')).toBe(head)
    fs.writeFileSync(path.join(mine, 'b.md'), 'local\n')
    incoming({ 'b.md': 'remote\n' })
    const before = snapshot(mine)
    expect(await autoPull(mine)).toBe(false)
    expect(snapshot(mine)).toEqual(before)
  })

  it('빈 저장소를 받아 둔 사본은 첫 커밋이 올라오면 받는다', async () => {
    const remote = path.join(tmp, 'empty-start.git')
    const mine = path.join(tmp, 'empty-start')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    execFileSync('git', ['clone', '-q', remote, mine], { stdio: 'ignore' })
    expect(await repoSync(mine, { fetch: true, force: true })).toMatchObject({ behind: 0, canUpdate: false })
    expect(await autoPull(mine)).toBe(false)
    // 다른 사본이 첫 커밋을 올린다
    const other = path.join(tmp, 'empty-start-other')
    execFileSync('git', ['clone', '-q', remote, other], { stdio: 'ignore' })
    fs.mkdirSync(path.join(other, 'workbench'))
    fs.writeFileSync(path.join(other, 'workbench', 'research.yaml'), 'title: x\n')
    g(other, 'add', '.')
    g(other, '-c', 'user.name=T', '-c', 'user.email=t@example.com', 'commit', '-qm', 'first')
    g(other, 'push', '-q', 'origin', 'main')
    // 같은 이름의 파일이 사본에 있으면 겹침
    fs.mkdirSync(path.join(mine, 'workbench'))
    fs.writeFileSync(path.join(mine, 'workbench', 'research.yaml'), 'mine\n')
    expect(RepoSync.parse(await repoSync(mine, { fetch: true, force: true }))).toMatchObject({ behind: 1, conflicts: ['workbench/research.yaml'], canUpdate: false })
    expect(await autoPull(mine)).toBe(false)
    expect(fs.readFileSync(path.join(mine, 'workbench', 'research.yaml'), 'utf8')).toBe('mine\n')
    fs.rmSync(path.join(mine, 'workbench'), { recursive: true })
    expect(await autoPull(mine)).toBe(true)
    expect(fs.readFileSync(path.join(mine, 'workbench', 'research.yaml'), 'utf8')).toBe('title: x\n')
    expect(await repoSync(mine)).toMatchObject({ branch: 'main', behind: 0, ahead: 0 })
  })
})

// STATUS용 상태는 git 파일 시각이 같으면 지난 결과를 쓴다 (10/15 종합 검토 묶음 C). 바뀌는 길마다 낡지 않는지 본다
describe('STATUS용 상태 캐시', () => {
  it('커밋 · 올리기 · 받기 · ref 묶기 · 브랜치 바꾸기 뒤에 새로 잰다', async () => {
    const { mine, incoming } = syncRepo(tmp, 'sync-state-cache')
    const commit = (file: string) => { fs.writeFileSync(path.join(mine, file), `${file}\n`); g(mine, 'add', file); g(mine, 'commit', '-qm', file) }
    expect(await localSyncState(mine)).toMatchObject({ ahead: 0, behind: 0 })
    commit('one.md')
    expect(await localSyncState(mine)).toMatchObject({ ahead: 1, behind: 0 })
    g(mine, 'push', '-q')
    expect(await localSyncState(mine)).toMatchObject({ ahead: 0, behind: 0 })
    incoming({ 'remote.md': 'new\n' })
    g(mine, 'fetch', '-q')
    expect(await localSyncState(mine)).toMatchObject({ ahead: 0, behind: 1 })
    // 뒤처진 동안은 겹치는 파일이 작업 폴더에 따라 달라지므로 매번 잰다
    fs.writeFileSync(path.join(mine, 'remote.md'), 'local\n')
    g(mine, 'add', '-N', 'remote.md')
    expect(await localSyncState(mine)).toMatchObject({ behind: 1, conflicts: ['remote.md'] })
    g(mine, 'rm', '-q', '--cached', 'remote.md')
    fs.rmSync(path.join(mine, 'remote.md'))
    g(mine, 'merge', '-q', '--ff-only', '@{upstream}')
    expect(await localSyncState(mine)).toMatchObject({ ahead: 0, behind: 0 })
    g(mine, 'pack-refs', '--all')
    expect(await localSyncState(mine)).toMatchObject({ ahead: 0, behind: 0 })
    commit('two.md')
    expect(await localSyncState(mine)).toMatchObject({ ahead: 1, behind: 0 })
    g(mine, 'checkout', '-q', '-b', 'side')
    expect(await localSyncState(mine)).toBeNull()
    g(mine, 'checkout', '-q', 'main')
    expect(await localSyncState(mine)).toMatchObject({ ahead: 1, behind: 0 })
  })
})

// 프로젝트 정보 › 저장소의 「동기화하기」와 「main으로 돌리기」 (10/28 07:37)
describe('sync button', () => {
  it('pulls with uncommitted changes in other files, pushes local-only commits, and stops when both sides moved', async () => {
    const { mine, remote, incoming } = syncRepo(tmp, 'sync-now', { 'a.md': 'a\n', 'b.md': 'b\n' })
    incoming({ 'a.md': 'remote a\n' })
    fs.writeFileSync(path.join(mine, 'b.md'), 'my edit\n')
    expect(await syncNow(mine)).toMatchObject({ ahead: 0, behind: 0, dirty: 1 })
    expect(fs.readFileSync(path.join(mine, 'a.md'), 'utf8')).toBe('remote a\n')
    expect(fs.readFileSync(path.join(mine, 'b.md'), 'utf8')).toBe('my edit\n')

    g(mine, 'commit', '-qam', 'Local b')
    expect(await syncNow(mine)).toMatchObject({ ahead: 0, behind: 0 })
    expect(execFileSync('git', ['-C', remote, 'rev-parse', 'main'], { encoding: 'utf8' }).trim()).toBe(g(mine, 'rev-parse', 'HEAD'))

    fs.writeFileSync(path.join(mine, 'b.md'), 'again\n')
    g(mine, 'commit', '-qam', 'Local again')
    incoming({ 'c.md': 'c\n' })
    const before = snapshot(mine)
    await expect(syncNow(mine)).rejects.toThrow('합쳐야 합니다')
    expect(snapshot(mine)).toEqual(before)
  })

  it('merges diverged commits only when the two sides changed different files', async () => {
    const { mine, remote, incoming } = syncRepo(tmp, 'sync-merge', { 'a.md': 'a\n', 'b.md': 'b\n', 'c.md': 'c\n' })
    fs.writeFileSync(path.join(mine, 'b.md'), 'mine\n')
    g(mine, 'commit', '-qam', 'Local b')
    incoming({ 'a.md': 'remote a\n' })
    // same file on both sides: nothing changes
    fs.writeFileSync(path.join(mine, 'a.md'), 'local a\n')
    g(mine, 'commit', '-qam', 'Local a')
    let before = snapshot(mine)
    await expect(mergeDiverged(mine)).rejects.toThrow('같은 파일을 고쳐')
    expect(snapshot(mine)).toEqual(before)
    g(mine, 'reset', '-q', '--hard', 'HEAD~1')
    // uncommitted change in a file GitHub changed: nothing changes
    fs.writeFileSync(path.join(mine, 'a.md'), 'dirty a\n')
    before = snapshot(mine)
    await expect(mergeDiverged(mine)).rejects.toThrow('커밋 안 한 변경')
    expect(snapshot(mine)).toEqual(before)
    g(mine, 'checkout', '--', 'a.md')
    // different files, with an unrelated uncommitted change kept
    fs.writeFileSync(path.join(mine, 'c.md'), 'dirty c\n')
    const old = g(mine, 'rev-parse', 'HEAD')
    expect(await mergeDiverged(mine)).toMatchObject({ ahead: 0, behind: 0, dirty: 1 })
    expect(fs.readFileSync(path.join(mine, 'a.md'), 'utf8')).toBe('remote a\n')
    expect(fs.readFileSync(path.join(mine, 'b.md'), 'utf8')).toBe('mine\n')
    expect(fs.readFileSync(path.join(mine, 'c.md'), 'utf8')).toBe('dirty c\n')
    expect(execFileSync('git', ['-C', remote, 'rev-parse', 'main'], { encoding: 'utf8' }).trim()).toBe(g(mine, 'rev-parse', 'HEAD'))
    expect(g(mine, 'rev-parse', BEFORE_MERGE_REF)).toBe(old)
  })

  it('merges when both sides hold the same content for the shared files (records pushed on top of GitHub)', async () => {
    const { mine, remote, incoming } = syncRepo(tmp, 'sync-twins', { 'rec.md': '1\n', 'only.md': 'a\n', 'theirs.md': 'a\n', 'old/x.md': 'x\n' })
    // this computer: an unpushed commit, a moved folder, then the record in two steps
    fs.writeFileSync(path.join(mine, 'only.md'), 'mine\n')
    fs.renameSync(path.join(mine, 'old'), path.join(mine, 'new'))
    g(mine, 'add', '-A'); g(mine, 'commit', '-qm', 'Unpushed')
    for (const text of ['1\n2\n', '1\n2 changed\n3\n']) { fs.writeFileSync(path.join(mine, 'rec.md'), text); g(mine, 'commit', '-qam', 'Record') }
    // GitHub: the same record as one commit, a file of its own, and a new file in the folder moved here
    incoming({ 'rec.md': '1\n2 changed\n3\n', 'theirs.md': 'theirs\n', 'old/y.md': 'y\n' })
    const read = (f: string) => fs.readFileSync(path.join(mine, f), 'utf8')
    // the shared file is written again but not committed: merging does not need to change it, so it stays
    fs.writeFileSync(path.join(mine, 'rec.md'), 'typing\n')
    const old = g(mine, 'rev-parse', 'HEAD')
    expect(await mergeDiverged(mine)).toMatchObject({ ahead: 0, behind: 0, dirty: 1 })
    expect([read('rec.md'), read('only.md'), read('theirs.md'), read('new/x.md'), read('old/y.md')]).toEqual(['typing\n', 'mine\n', 'theirs\n', 'x\n', 'y\n'])
    expect(fs.existsSync(path.join(mine, 'old/x.md'))).toBe(false)
    expect(g(mine, 'show', 'HEAD:rec.md')).toBe('1\n2 changed\n3')
    expect(execFileSync('git', ['-C', remote, 'rev-parse', 'main'], { encoding: 'utf8' }).trim()).toBe(g(mine, 'rev-parse', 'HEAD'))
    expect(g(mine, 'rev-parse', BEFORE_MERGE_REF)).toBe(old)

    // one shared file is the same, another differs: nothing changes
    for (const f of ['rec.md', 'only.md']) fs.writeFileSync(path.join(mine, f), 'again\n')
    g(mine, 'commit', '-qam', 'Again')
    incoming({ 'rec.md': 'again\n', 'only.md': 'other\n' })
    const before = snapshot(mine)
    await expect(mergeDiverged(mine)).rejects.toThrow('같은 파일을 고쳐 합치지 않았습니다: only.md')
    expect(snapshot(mine)).toEqual(before)
  })

  it('merges again after a merge commit could not be pushed and GitHub moved on in another file', async () => {
    const { mine, remote, incoming } = syncRepo(tmp, 'sync-retry', { 'rec.md': '1\n', 'only.md': 'a\n', 'theirs.md': 'a\n', 'later.md': 'a\n' })
    // the same record in two steps here and in one on GitHub: moving the steps one by one would conflict
    for (const text of ['1\n2\n', '1\n2 changed\n3\n']) { fs.writeFileSync(path.join(mine, 'rec.md'), text); g(mine, 'commit', '-qam', 'Record') }
    fs.writeFileSync(path.join(mine, 'only.md'), 'mine\n'); g(mine, 'commit', '-qam', 'Only here')
    incoming({ 'rec.md': '1\n2 changed\n3\n', 'theirs.md': 'theirs\n' })
    const first = g(mine, 'rev-parse', 'HEAD')
    const hook = path.join(remote, 'hooks/pre-receive')
    fs.mkdirSync(path.dirname(hook), { recursive: true })
    fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 })
    await expect(mergeDiverged(mine)).rejects.toThrow('GitHub에 올리지 못했습니다')
    const joined = g(mine, 'rev-parse', 'HEAD')
    expect(g(mine, 'rev-list', '--merges', '--count', '@{upstream}..HEAD')).toBe('1')
    expect(g(mine, 'rev-parse', BEFORE_MERGE_REF)).toBe(first)

    fs.rmSync(hook)
    incoming({ 'later.md': 'later\n' })
    expect(await mergeDiverged(mine)).toMatchObject({ ahead: 0, behind: 0, dirty: 0 })
    const read = (f: string) => fs.readFileSync(path.join(mine, f), 'utf8')
    expect(['rec.md', 'only.md', 'theirs.md', 'later.md'].map(read)).toEqual(['1\n2 changed\n3\n', 'mine\n', 'theirs\n', 'later\n'])
    expect(g(remote, 'rev-parse', 'main')).toBe(g(mine, 'rev-parse', 'HEAD'))
    // the ref holds the state before this merge, and the state before the first one is still in the history
    expect(g(mine, 'rev-parse', BEFORE_MERGE_REF)).toBe(joined)
    expect(g(mine, 'merge-base', first, 'HEAD')).toBe(first)
  })

  it('after a merge that could not be pushed, takes a later GitHub edit of a file both sides had agreed on, and still refuses real clashes', async () => {
    // rec.md: the same on both sides · undone.md: changed and put back here · only.md: changed here. Then a merge commit that stays on this computer
    const setup = async (name: string) => {
      const { mine, remote, incoming } = syncRepo(tmp, `sync-agreed-${name}`, { 'rec.md': '1\n', 'undone.md': 'x\n', 'only.md': 'a\n', 'theirs.md': 'a\n' })
      const commit = (files: Record<string, string>) => {
        for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(mine, f), text)
        g(mine, 'commit', '-qam', 'Here')
      }
      commit({ 'rec.md': '1\n2\n', 'undone.md': 'y\n' })
      commit({ 'rec.md': '1\n2\n3\n', 'undone.md': 'x\n', 'only.md': 'mine\n' })
      incoming({ 'rec.md': '1\n2\n3\n', 'theirs.md': 'theirs\n' })
      const hook = path.join(remote, 'hooks/pre-receive')
      fs.mkdirSync(path.dirname(hook), { recursive: true })
      fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 })
      await expect(mergeDiverged(mine)).rejects.toThrow('GitHub에 올리지 못했습니다')
      fs.rmSync(hook)
      const refused = async (file: string) => {
        const before = snapshot(mine)
        await expect(mergeDiverged(mine)).rejects.toThrow(`같은 파일을 고쳐 합치지 않았습니다: ${file}. `)
        expect(snapshot(mine)).toEqual(before)
      }
      return { mine, remote, incoming, commit, refused, joined: g(mine, 'rev-parse', 'HEAD') }
    }

    const ok = await setup('ok')
    ok.incoming({ 'rec.md': '1\n2\n3\n4\n' })
    expect(await mergeDiverged(ok.mine)).toMatchObject({ ahead: 0, behind: 0, dirty: 0 })
    const read = (f: string) => fs.readFileSync(path.join(ok.mine, f), 'utf8')
    expect(['rec.md', 'undone.md', 'only.md', 'theirs.md'].map(read)).toEqual(['1\n2\n3\n4\n', 'x\n', 'mine\n', 'theirs\n'])
    expect(g(ok.remote, 'rev-parse', 'main')).toBe(g(ok.mine, 'rev-parse', 'HEAD'))
    expect(g(ok.mine, 'rev-parse', BEFORE_MERGE_REF)).toBe(ok.joined)

    // agreed on, then both sides change it; putting it back here is a change of its own too
    const both = await setup('both')
    both.incoming({ 'rec.md': '1\n2\n3\n4\n' })
    both.commit({ 'rec.md': '1\n2\n3\nhere\n' })
    await both.refused('rec.md')
    both.commit({ 'rec.md': '1\n2\n3\n' })
    await both.refused('rec.md')
    // changed only here before the merge
    const only = await setup('only')
    only.incoming({ 'only.md': 'theirs\n' })
    await only.refused('only.md')
    // put back here before the merge, and GitHub had not touched it by then: the sides never agreed on it
    const undone = await setup('undone')
    undone.incoming({ 'undone.md': 'y\n' })
    await undone.refused('undone.md')
  })

  it('does not bring back what one side deleted or undid after both sides held the same content', async () => {
    const { mine, remote, incoming } = syncRepo(tmp, 'sync-undone', { 'a.md': 'x\n', 'b.md': 'x\n', 'c.md': 'x\n' })
    const commit = (files: Record<string, string>) => {
      for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(mine, f), text)
      g(mine, 'add', '-A'); g(mine, 'commit', '-qm', 'Here')
    }
    const refused = async (file: string) => {
      const before = snapshot(mine), there = g(remote, 'rev-parse', 'main')
      await expect(mergeDiverged(mine)).rejects.toThrow(`같은 파일을 고쳐 합치지 않았습니다: ${file}`)
      expect(snapshot(mine)).toEqual(before)
      expect(g(remote, 'rev-parse', 'main')).toBe(there)
    }
    // the same edit on both sides (c.md stays the same, so the sides do share a file), then GitHub puts a.md back
    commit({ 'a.md': 'y\n', 'c.md': 'y\n' })
    incoming({ 'a.md': 'y\n', 'c.md': 'y\n' })
    incoming({ 'a.md': 'x\n' })
    await refused('a.md')
    // GitHub only holds what the app pushed from here: what was taken out here (b.md, new.md) or edited on (d.md) goes up and stays (12/28)
    commit({ 'a.md': 'x\n', 'b.md': 'y\n', 'd.md': '1\n', 'new.md': 'n\n' })
    incoming({ 'theirs.md': 't\n' })
    expect(await publishPaths(mine, ['b.md', 'd.md', 'new.md'], { message: 'Records' })).toMatchObject({ pushed: true })
    fs.rmSync(path.join(mine, 'new.md'))
    commit({ 'b.md': 'x\n', 'd.md': '1\n2\n' })
    // another file really clashes: nothing goes up
    incoming({ 'e.md': 'theirs\n' }); commit({ 'e.md': 'mine\n' })
    await refused('e.md')
    commit({ 'e.md': 'theirs\n' })
    // an uncommitted edit of such a file stops it too
    fs.writeFileSync(path.join(mine, 'b.md'), 'typing\n')
    const before = snapshot(mine), there = g(remote, 'rev-parse', 'main')
    await expect(mergeDiverged(mine)).rejects.toThrow('커밋 안 한 변경')
    expect(snapshot(mine)).toEqual(before)
    expect(g(remote, 'rev-parse', 'main')).toBe(there)
    fs.writeFileSync(path.join(mine, 'b.md'), 'x\n')
    const old = g(mine, 'rev-parse', 'HEAD')
    expect(await mergeDiverged(mine)).toMatchObject({ ahead: 0, behind: 0, dirty: 0 })
    const read = (f: string) => fs.readFileSync(path.join(mine, f), 'utf8')
    expect(['a.md', 'b.md', 'd.md', 'e.md', 'theirs.md'].map(read)).toEqual(['x\n', 'x\n', '1\n2\n', 'theirs\n', 't\n'])
    expect(fs.existsSync(path.join(mine, 'new.md'))).toBe(false)
    expect(g(remote, 'rev-parse', 'main')).toBe(g(mine, 'rev-parse', 'HEAD'))
    expect(g(mine, 'rev-parse', BEFORE_MERGE_REF)).toBe(old)
    // another computer pushed the same text itself (here through a merge commit): the text alone does not make it ours, so nothing is overwritten
    commit({ 'b.md': 'z\n' })
    const other = path.join(tmp, 'sync-undone-other')
    execFileSync('git', ['clone', '-q', remote, other])
    g(other, 'config', 'user.name', 't'); g(other, 'config', 'user.email', 't@t')
    g(other, 'switch', '-qc', 'side'); fs.writeFileSync(path.join(other, 'b.md'), 'z\n'); g(other, 'commit', '-qam', 'b')
    g(other, 'switch', '-q', 'main'); fs.writeFileSync(path.join(other, 'theirs.md'), 't2\n'); g(other, 'commit', '-qam', 't')
    g(other, 'merge', '-q', '--no-ff', '-m', 'join', 'side'); g(other, 'push', '-q', 'origin', 'main')
    commit({ 'b.md': 'x\n' })
    await refused('b.md')
  })
  it('never takes another computer\'s change for its own because the text is the same', async () => {
    const { mine, remote, incoming } = syncRepo(tmp, 'sync-same-text', { 'gone.md': 'x\n', 'same.md': 'x\n', 'mixed.md': 'x\n' })
    const commit = (files: Record<string, string | null>) => {
      for (const [f, text] of Object.entries(files)) text === null ? fs.rmSync(path.join(mine, f)) : fs.writeFileSync(path.join(mine, f), text)
      g(mine, 'add', '-A'); g(mine, 'commit', '-qm', 'Here')
    }
    // deleted and restored here, deleted there · the same edit on both sides, taken back here
    commit({ 'gone.md': null, 'same.md': 'y\n' }); commit({ 'gone.md': 'x\n', 'same.md': 'x\n' })
    incoming({ 'gone.md': null, 'same.md': 'y\n' })
    // pushed from here, then another computer wrote the file again with a text this computer once had
    commit({ 'mixed.md': '1\n' }); commit({ 'mixed.md': '2\n' })
    expect(await publishPaths(mine, ['mixed.md'], { message: 'Records' })).toMatchObject({ pushed: true })
    incoming({ 'mixed.md': '1\n' })
    commit({ 'mixed.md': '3\n' })
    const before = snapshot(mine), there = g(remote, 'rev-parse', 'main')
    await expect(mergeDiverged(mine)).rejects.toThrow('같은 파일을 고쳐 합치지 않았습니다: gone.md, mixed.md, same.md')
    for (const f of ['gone.md', 'same.md']) await expect(publishPaths(mine, [f], { message: 'Records', merge: true })).rejects.toThrow(`GitHub에 남아 있지만, 다른 곳에서도 그 파일을 고쳤거나 어디서 올렸는지 가릴 수 없어 올리지 않았습니다: ${f}`)
    expect(snapshot(mine)).toEqual(before)
    expect(g(remote, 'rev-parse', 'main')).toBe(there)
  })

  it('switches back to main only when nothing would be lost', async () => {
    const { mine } = syncRepo(tmp, 'to-main', { 'a.md': 'a\n' })
    g(mine, 'switch', '-qc', 'claude/work')
    fs.writeFileSync(path.join(mine, 'a.md'), 'work\n')
    g(mine, 'commit', '-qam', 'Work')
    g(mine, 'push', '-qu', 'origin', 'claude/work')
    expect(await repoInfo(mine)).toMatchObject({ branch: 'claude/work', defaultBranch: 'main' })
    fs.writeFileSync(path.join(mine, 'a.md'), 'dirty\n')
    await expect(switchToDefault(mine)).rejects.toThrow('커밋 안 한 변경')
    g(mine, 'checkout', '--', 'a.md')
    fs.writeFileSync(path.join(mine, 'a.md'), 'unpushed\n')
    g(mine, 'commit', '-qam', 'Unpushed')
    await expect(switchToDefault(mine)).rejects.toThrow('올리지 않은 커밋')
    g(mine, 'push', '-q')
    await switchToDefault(mine)
    expect(g(mine, 'branch', '--show-current')).toBe('main')
    expect((await repoInfo(mine)).defaultBranch).toBeUndefined()
  })

  it.each([true, false])('never overwrites an ignored file when switching back to main (local main=%s)', async (local) => {
    const { mine } = syncRepo(tmp, `to-main-ignored-${local}`, { 'a.md': 'a\n', '결과 값.txt': 'main\n' })
    g(mine, 'switch', '-qc', 'claude/work')
    g(mine, 'rm', '-q', '--cached', '결과 값.txt')
    fs.writeFileSync(path.join(mine, '.gitignore'), '*.txt\n')
    g(mine, 'add', '.gitignore'); g(mine, 'commit', '-qm', 'Ignore results')
    g(mine, 'push', '-qu', 'origin', 'claude/work')
    if (!local) g(mine, 'branch', '-qD', 'main')
    fs.writeFileSync(path.join(mine, '결과 값.txt'), 'only here\n')
    const before = snapshot(mine)
    await expect(switchToDefault(mine)).rejects.toThrow('덮지 않으려고 돌리지 않았습니다: 결과 값.txt')
    expect(snapshot(mine)).toEqual(before)
    fs.renameSync(path.join(mine, '결과 값.txt'), path.join(tmp, `moved-${local}.txt`))
    await switchToDefault(mine)
    expect(g(mine, 'branch', '--show-current')).toBe('main')
  })
})

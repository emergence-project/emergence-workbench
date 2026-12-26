// 「합치기」는 커밋 안 한 글과 합치는 사이에 쓴 글을 건드리지 않는다. 합치는 사이는 저장소의 pre-rebase 훅으로 흉내 낸다 (임시 저장소만 쓴다)
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { updateApp } from './appupdate.js'
import { BEFORE_MERGE_REF, mergeDiverged, rebaseAside } from './gitsync.js'
import { gitTest as g, syncRepo } from './gitSyncTestkit.js'
import { tmp, useSampleApp } from './testkit.js'

useSampleApp()

const FILES = { 'a.md': 'a\n', 'b.md': 'b\n', 'rec.md': '옛 기록\n' }
/** 양쪽에 새 커밋이 있는 저장소: GitHub는 a.md, 이 컴퓨터는 b.md */
function diverged(name: string, theirs: Record<string, string | null> = { 'a.md': 'remote a\n' }, files: Record<string, string> = FILES) {
  const r = syncRepo(tmp, name, files)
  fs.writeFileSync(path.join(r.mine, 'b.md'), 'mine b\n')
  g(r.mine, 'commit', '-qam', 'Mine')
  r.incoming(theirs)
  return { ...r, old: g(r.mine, 'rev-parse', 'HEAD'), read: (f: string) => fs.readFileSync(path.join(r.mine, f), 'utf8') }
}
/** 합치는 도중에 한 번 도는 셸 (cwd는 연구 폴더). 훅의 GIT_* 변수는 지운다 */
function during(mine: string, sh: string) {
  const mark = path.join(tmp, `${path.basename(mine)}-ran`)
  const hooks = path.join(mine, '.git/hooks')
  fs.mkdirSync(hooks, { recursive: true })
  fs.writeFileSync(path.join(hooks, 'pre-rebase'), `#!/bin/sh\nunset $(git rev-parse --local-env-vars)\ncd '${mine}' || exit 0\n: > '${mark}'\n${sh}\nexit 0\n`, { mode: 0o755 })
  return () => fs.existsSync(mark)
}
const leftovers = (mine: string) => ({ stash: g(mine, 'stash', 'list'), worktrees: g(mine, 'worktree', 'list', '--porcelain').match(/^worktree /gm)!.length })
const CLEAN = { stash: '', worktrees: 1 }

function syncedApp() {
  const r = syncRepo(tmp, 'aside-app', { 'app.ts': 'v1\n', 'README.md': 'app\n', 'feedback/2026-10-01.md': '# 피드백\n' })
  return { ...r, read: (f: string) => fs.readFileSync(path.join(r.mine, f), 'utf8') }
}

describe('합치기와 커밋 안 한 글', () => {
  it('합치는 사이에 고친 기록에 앞서 쓴 기록과 새 기록이 모두 남는다', async () => {
    const { mine, read } = diverged('aside-write')
    fs.appendFileSync(path.join(mine, 'rec.md'), '기록 1\n')
    const ran = during(mine, `printf '기록 2\\n' >> rec.md; printf '새 파일\\n' > new.md`)
    expect(await mergeDiverged(mine)).toMatchObject({ ahead: 0, behind: 0 })
    expect(ran()).toBe(true)
    expect(read('rec.md')).toBe('옛 기록\n기록 1\n기록 2\n')
    expect(read('new.md')).toBe('새 파일\n')
    expect([read('a.md'), read('b.md')]).toEqual(['remote a\n', 'mine b\n'])
    expect(leftovers(mine)).toEqual(CLEAN)
  })

  it('커밋 안 한 파일은 합치는 동안에도 잠시라도 치우지 않고, 올려 둔(add) 것도 그대로다', async () => {
    const { mine, read } = diverged('aside-untouched')
    fs.appendFileSync(path.join(mine, 'rec.md'), '기록 1\n')
    fs.writeFileSync(path.join(mine, 'staged.md'), '올려 둔 글\n')
    g(mine, 'add', 'staged.md')
    const seen = path.join(tmp, 'aside-seen')
    const before = fs.statSync(path.join(mine, 'rec.md'))
    during(mine, `cat rec.md > '${seen}'`)
    await mergeDiverged(mine)
    expect(fs.readFileSync(seen, 'utf8')).toContain('기록 1')
    expect(fs.statSync(path.join(mine, 'rec.md'))).toMatchObject({ ino: before.ino, mtimeMs: before.mtimeMs })
    expect(g(mine, 'diff', '--cached', '--name-only')).toBe('staged.md')
    expect(read('staged.md')).toBe('올려 둔 글\n')
  })

  it.each([
    ['GitHub가 고친 파일을 합치는 사이에 고침', { 'a.md': 'remote a\n' }, `printf '틈에 쓴 글\\n' > a.md`, 'a.md'],
    ['GitHub가 만든 파일과 같은 이름의 새 파일', { 'fresh.md': 'remote\n' }, `printf '틈에 쓴 글\\n' > fresh.md`, 'fresh.md'],
    ['git이 무시하는 파일', { 'ignored.txt': 'remote\n' }, `printf '틈에 쓴 글\\n' > ignored.txt`, 'ignored.txt'],
    ['무시하는 파일이 윗폴더 자리에 있음', { 'ignored.txt/in.md': 'remote\n' }, `printf '틈에 쓴 글\\n' > ignored.txt`, 'ignored.txt'],
  ])('덮게 되면 아무것도 바꾸지 않고 알린다: %s', async (name, theirs, sh, file) => {
    const { mine, old, read, remote } = diverged(`aside-refuse-${file}-${name.length}`, theirs)
    const upstream = g(remote, 'rev-parse', 'main')
    const ran = during(mine, sh)
    await expect(mergeDiverged(mine)).rejects.toThrow('그대로 두었습니다')
    expect(ran()).toBe(true)
    expect(read(file)).toBe('틈에 쓴 글\n')
    expect(g(mine, 'rev-parse', 'HEAD')).toBe(old)
    expect(g(remote, 'rev-parse', 'main')).toBe(upstream)
    expect(() => g(mine, 'rev-parse', '--verify', '--quiet', BEFORE_MERGE_REF)).toThrow()
    expect(leftovers(mine)).toEqual(CLEAN)
  })

  it('GitHub가 폴더를 파일로 바꿀 때 그 폴더 안의 무시하는 파일을 지우지 않는다', async () => {
    const { mine, old, read } = diverged('aside-dir', { 'data/x.md': null, data: '이제 파일\n' }, { ...FILES, 'data/x.md': 'x\n' })
    // 하위 폴더에 숨어 있어도 본다
    fs.mkdirSync(path.join(mine, 'data/sub'))
    fs.writeFileSync(path.join(mine, 'data/sub/ignored.txt'), '계산 결과\n')
    await expect(mergeDiverged(mine)).rejects.toThrow('그대로 두었습니다')
    expect(read('data/sub/ignored.txt')).toBe('계산 결과\n')
    expect([g(mine, 'rev-parse', 'HEAD'), read('data/x.md')]).toEqual([old, 'x\n'])
  })

  it('합치는 사이에 다른 곳에서 커밋하면 그 커밋을 버리지 않고 멈추고, 다시 누르면 함께 올라간다', async () => {
    const { mine, old, read } = diverged('aside-commit')
    const ran = during(mine, `git symbolic-ref -q HEAD >/dev/null && [ ! -e c.md ] && printf '터미널 커밋\\n' > c.md && git add c.md && git commit -qm Terminal -- c.md`)
    await expect(mergeDiverged(mine)).rejects.toThrow('그대로 두었습니다')
    expect(ran()).toBe(true)
    expect(g(mine, 'rev-parse', 'HEAD~1')).toBe(old)
    expect([read('a.md'), read('c.md')]).toEqual(['a\n', '터미널 커밋\n'])
    expect(g(mine, 'status', '--porcelain', '--untracked-files=no')).toBe('')
    expect(await mergeDiverged(mine)).toMatchObject({ ahead: 0, behind: 0, dirty: 0 })
    expect([read('a.md'), read('b.md'), read('c.md')]).toEqual(['remote a\n', 'mine b\n', '터미널 커밋\n'])
  })

  it('rebase가 실패하면 임시 작업 폴더를 치우고 그대로 둔다', async () => {
    const { mine, old, read } = diverged('aside-fail')
    fs.writeFileSync(path.join(mine, '.git/hooks/pre-rebase'), '#!/bin/sh\necho no >&2\nexit 1\n', { mode: 0o755 })
    fs.appendFileSync(path.join(mine, 'rec.md'), '기록 1\n')
    await expect(mergeDiverged(mine)).rejects.toThrow('그대로 두었습니다')
    expect(g(mine, 'rev-parse', 'HEAD')).toBe(old)
    expect(read('rec.md')).toBe('옛 기록\n기록 1\n')
    expect(leftovers(mine)).toEqual(CLEAN)
  })

  it('합치기 커밋에서만 고친 내용이 rebase에서 빠지면 멈추고, 「합치기」는 합치기 커밋으로 이어 그 내용을 지킨다', async () => {
    const { mine, read } = diverged('aside-evil')
    g(mine, 'switch', '-qc', 'side', 'HEAD~1')
    fs.writeFileSync(path.join(mine, 'side.md'), 's\n'); g(mine, 'add', 'side.md'); g(mine, 'commit', '-qm', 'Side')
    g(mine, 'switch', '-q', 'main')
    g(mine, 'merge', '-q', '--no-ff', '--no-commit', 'side')
    fs.writeFileSync(path.join(mine, 'rec.md'), '합치며 고친 글\n'); g(mine, 'add', 'rec.md'); g(mine, 'commit', '-qm', 'Merge side')
    const head = g(mine, 'rev-parse', 'HEAD')
    g(mine, 'fetch', '-q')
    // 앱 업데이트가 쓰는 rebase 길
    await expect(rebaseAside(mine, '@{upstream}')).rejects.toThrow('이 파일의 내용을 담지 못합니다: rec.md')
    expect(g(mine, 'rev-parse', 'HEAD')).toBe(head)
    expect(read('rec.md')).toBe('합치며 고친 글\n')
    expect(await mergeDiverged(mine)).toMatchObject({ ahead: 0, behind: 0, dirty: 0 })
    expect(['rec.md', 'side.md', 'a.md', 'b.md'].map(read)).toEqual(['합치며 고친 글\n', 's\n', 'remote a\n', 'mine b\n'])
    expect(g(mine, 'rev-parse', BEFORE_MERGE_REF)).toBe(head)
    expect(leftovers(mine)).toEqual(CLEAN)
  })
  it('앱 업데이트가 커밋을 옮기는 사이에 남긴 피드백도 사라지지 않는다', async () => {
    const { mine, incoming, read } = syncedApp()
    const running = g(mine, 'rev-parse', 'HEAD')
    incoming({ 'app.ts': 'v2\n' })
    fs.appendFileSync(path.join(mine, 'feedback/2026-10-01.md'), '첫 피드백\n')
    fs.writeFileSync(path.join(mine, 'README.md'), '고치는 중\n')
    const ran = during(mine, `printf '둘째 피드백\\n' >> feedback/2026-10-01.md; printf '더\\n' >> README.md`)
    await updateApp(mine, running, { install: async () => {}, build: async () => {}, restart: () => true, canRestart: () => true })
    expect(ran()).toBe(true)
    expect(read('feedback/2026-10-01.md')).toBe('# 피드백\n첫 피드백\n둘째 피드백\n')
    expect([read('README.md'), read('app.ts')]).toEqual(['고치는 중\n더\n', 'v2\n'])
    expect(leftovers(mine)).toEqual(CLEAN)
  })
})

// app_sync가 main을 병합한다 (12/26 피드백 「app_sync」). 실제 git으로, 맥에서 격리를 띄울 수 있으면 격리에 든 작업 폴더로도 본다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setAppBox } from './appBox.js'
import { makeClone } from './appClone.js'
import { mergeMain } from './appSyncMerge.js'
import { setFallbackIdentity } from './git.js'
import { useGitBox } from './gitBox.js'
import { mergedText } from './appSubmitText.js'
import { markPushed, markTheirs, pushWork, worktreeRestore, worktreeSnapshot } from './appWorktreeRewind.js'

const canBox = process.platform === 'darwin' && process.env.SANDBOX_RUNTIME !== '1'
  && (() => { try { execFileSync('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)', '/usr/bin/true'], { stdio: 'ignore' }); return true } catch { return false } })()
const g = (at: string, ...a: string[]) => execFileSync('git', ['-C', at, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

describe.each([['격리 없이', false], ['격리에 든 작업 폴더', true]] as const)('main 병합 (%s)', (_name, box) => {
  describe.skipIf(box && !canBox)('실제 git', () => {
    let base = '', root = '', dir = ''
    const put = (at: string, files: Record<string, string | null>) => {
      for (const [f, t] of Object.entries(files)) {
        const p = path.join(at, f)
        if (t === null) fs.rmSync(p)
        else { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t) }
      }
    }
    const commit = (at: string, files: Record<string, string | null>) => { put(at, files); g(at, 'add', '-A'); g(at, 'commit', '-qm', 'x') }
    /** main에 커밋해 올리고, 작업 폴더의 origin/main을 맞춘다 (syncClone이 하는 것) */
    const main = (files: Record<string, string | null>) => { commit(root, files); g(root, 'push', '-q', 'origin', 'HEAD:main'); g(root, 'fetch', '-q'); g(dir, 'fetch', '-q', root, '+refs/remotes/origin/main:refs/remotes/origin/main') }
    const read = (f: string) => fs.readFileSync(path.join(dir, f), 'utf8')
    const refs = () => [root, dir].map((d) => g(d, 'for-each-ref', '--format=%(refname)', 'refs/rw-sync')).join('')
    const SET = '.claude/settings.json', SKILL = '.agents/skills/a/SKILL.md'
    beforeEach(async () => {
      base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-syncmerge-')))
      root = path.join(base, 'app'); dir = path.join(base, 'config/agent-worktrees/chat1')
      g(base, 'init', '-q', '--bare', '-b', 'main', path.join(base, 'origin.git')); execFileSync('git', ['clone', '-q', path.join(base, 'origin.git'), root], { stdio: 'ignore' })
      commit(root, { 'a.txt': '1\n2\n3\n', 'gone.txt': 'g\n', [SET]: '{"v":1}\n', [SKILL]: 'one\n' })
      g(root, 'push', '-q', 'origin', 'HEAD:main'); g(root, 'fetch', '-q')
      fs.mkdirSync(path.dirname(dir), { recursive: true })
      setFallbackIdentity({ name: 't', email: 't@example.invalid' })
      if (box) { setAppBox(true); useGitBox(path.join(base, 'config')) }
      await makeClone(root, dir, 'claude/app-1')
    })
    afterEach(() => {
      setFallbackIdentity(null); useGitBox(undefined); setAppBox(false)
      fs.rmSync(base, { recursive: true, force: true })
    })

    it('설정과 스킬이 바뀐 main을 병합해 커밋한다. 지운 파일 · 새 폴더도 따라가고 임시 ref를 남기지 않는다', async () => {
      commit(dir, { 'mine.txt': 'm\n' })
      const mine = g(dir, 'rev-parse', 'HEAD')
      main({ [SET]: '{"v":2}\n', [SKILL]: 'two\n', 'new/한글.txt': 'n\n', 'gone.txt': null })
      expect(await mergeMain(root, dir)).toEqual({ state: 'merged', files: [] })
      expect([read(SET), read(SKILL), read('new/한글.txt'), read('mine.txt'), fs.existsSync(path.join(dir, 'gone.txt'))]).toEqual(['{"v":2}\n', 'two\n', 'n\n', 'm\n', false])
      expect(g(dir, 'status', '--porcelain')).toBe('')
      expect(g(dir, 'log', '-1', '--format=%P')).toBe(`${mine} ${g(root, 'rev-parse', 'HEAD')}`)
      expect(g(dir, 'branch', '--show-current')).toBe('claude/app-1')
      expect(refs()).toBe('')
      expect(g(root, 'status', '--porcelain')).toBe('')
      expect((await mergeMain(root, dir)).state).toBe('already')
    })

    it('브랜치에 커밋이 없으면 main으로 옮기기만 한다', async () => {
      main({ [SET]: '{"v":2}\n' })
      expect((await mergeMain(root, dir)).state).toBe('merged')
      expect(g(dir, 'rev-parse', 'HEAD')).toBe(g(root, 'rev-parse', 'HEAD'))
    })

    it('충돌은 표시와 MERGE_HEAD를 남긴다. 풀고 커밋하면 병합 커밋이 된다', async () => {
      commit(dir, { 'a.txt': '1\nmine\n3\n' })
      main({ 'a.txt': '1\ntheirs\n3\n', [SET]: '{"v":2}\n' })
      const r = await mergeMain(root, dir)
      expect(r).toEqual({ state: 'conflict', files: ['a.txt'] })
      expect(mergedText(r)).toContain('a.txt')
      expect(read('a.txt')).toMatch(/<{7}[\s\S]*mine[\s\S]*={7}[\s\S]*theirs[\s\S]*>{7}/)
      expect(read(SET)).toBe('{"v":2}\n')
      expect(g(dir, 'status', '--porcelain')).toContain('UU a.txt')
      // 열린 병합 위에 다시 병합하지 않고, 풀지 않은 파일을 먼저 풀라고 한다
      const again = await mergeMain(root, dir)
      expect(again).toEqual({ state: 'open', files: ['a.txt'] })
      expect(mergedText(again)).toMatch(/a\.txt[\s\S]*resolve[\s\S]*git add/i)
      // 표시를 남긴 채 git add만 했을 수도 있다: 커밋하기 전에 표시를 보라고 한다
      g(dir, 'add', '-A')
      const added = await mergeMain(root, dir)
      expect(added).toEqual({ state: 'open', files: [] })
      expect(mergedText(added)).toContain('conflict markers')
      put(dir, { 'a.txt': '1\nboth\n3\n' }); g(dir, 'add', '-A'); g(dir, 'commit', '-q', '--no-edit')
      expect(g(dir, 'log', '-1', '--format=%P').split(' ')).toHaveLength(2)
      expect((await mergeMain(root, dir)).state).toBe('already')
    })

    it('커밋하지 않은 고침이 있으면 아무것도 바꾸지 않고, 걸린 이름만 알린다 (무시하는 파일은 뺀다)', async () => {
      main({ '.gitignore': '/shots/\n' })
      expect((await mergeMain(root, dir)).state).toBe('merged')
      main({ [SET]: '{"v":2}\n' })
      put(dir, { 'a.txt': 'editing\n', '새 글.txt': 'new\n', 'shots/a.png': 'x', '.claude/.cc-writes/a': 'x' })
      const r = await mergeMain(root, dir)
      expect(r).toEqual({ state: 'dirty', files: [], edited: ['a.txt', '새 글.txt'] })
      expect(mergedText(r)).toMatch(/uncommitted changes: a\.txt, 새 글\.txt\. Commit/)
      expect([read('a.txt'), read(SET)]).toEqual(['editing\n', '{"v":1}\n'])
      g(dir, 'checkout', '-q', '--', 'a.txt'); fs.rmSync(path.join(dir, '새 글.txt'))
      put(dir, { 'sub/new.txt': 'new\n' })
      expect(await mergeMain(root, dir)).toEqual({ state: 'dirty', files: [], edited: ['sub/'] })
    })

    it('걸린 이름이 많으면 열 개와 나머지 수만 적고, 이름이 없으면 git status를 보라고 한다', () => {
      const edited = Array.from({ length: 12 }, (_, i) => `f${i}`)
      expect(mergedText({ state: 'dirty', files: [], edited })).toMatch(/f9 and 2 more/)
      expect(mergedText({ state: 'dirty', files: [], edited: [] })).toMatch(/branch changed[\s\S]*git status/)
    })

    it('git이 무시하는 파일과 Claude Code의 임시 폴더는 고침이 아니다: 병합하고 그대로 둔다', async () => {
      main({ '.gitignore': '/out/\n*.log\n' })
      expect((await mergeMain(root, dir)).state).toBe('merged')
      const kept = { 'out/result.txt': 'r\n', 'run.log': 'l\n', '.claude/.cc-writes/a': 'x', 'sub/.claude/.cc-writes/b': 'x' }
      put(dir, kept)
      main({ [SET]: '{"v":2}\n' })
      expect(await mergeMain(root, dir)).toEqual({ state: 'merged', files: [] })
      expect(read(SET)).toBe('{"v":2}\n')
      for (const [f, t] of Object.entries(kept)) expect(read(f)).toBe(t)
    })

    it('시안(mockups/)은 병합이 건드리는 파일과 겹칠 때만 막는다: 고친 것 · 새것을 덮거나 지우지 않는다', async () => {
      main({ 'mockups/a.html': 'a\n', 'mockups/b.html': 'b\n', 'mockups/c.html': 'c\n' })
      expect((await mergeMain(root, dir)).state).toBe('merged')
      const mine = { 'mockups/a.html': 'mine\n', 'mockups/b.html': 'mine\n', 'mockups/new.html': 'mine\n' }
      put(dir, mine)
      // 겹치지 않으면 병합하고 그대로 둔다
      main({ [SET]: '{"v":2}\n', 'mockups/c.html': 'c2\n' })
      expect(await mergeMain(root, dir)).toEqual({ state: 'merged', files: [] })
      expect(read('mockups/c.html')).toBe('c2\n')
      const head = g(dir, 'rev-parse', 'HEAD')
      main({ 'mockups/a.html': 'theirs\n', 'mockups/b.html': null, 'mockups/new.html': 'theirs\n' })
      const r = await mergeMain(root, dir)
      expect({ ...r, files: [...r.files].sort() }).toEqual({ state: 'dirty', files: ['mockups/a.html', 'mockups/b.html', 'mockups/new.html'] })
      for (const [f, t] of Object.entries(mine)) expect(read(f)).toBe(t)
      expect(g(dir, 'rev-parse', 'HEAD')).toBe(head)
    })

    it('git에 있는 시안을 고쳐 둔 때의 안내는 커밋하라고 한다: 옮기면 지운 것으로 남아 다시 막히고, 커밋하면 풀린다', async () => {
      main({ 'mockups/a.html': 'a\n' })
      expect((await mergeMain(root, dir)).state).toBe('merged')
      put(dir, { 'mockups/a.html': 'mine\n' })
      main({ 'mockups/a.html': 'theirs\n' })
      const r = await mergeMain(root, dir)
      expect(r).toEqual({ state: 'dirty', files: ['mockups/a.html'] })
      expect(mergedText(r)).toMatch(/mockups\/a\.html[\s\S]*tracks[\s\S]*commit[\s\S]*(ignores|new)[\s\S]*move/)
      fs.renameSync(path.join(dir, 'mockups/a.html'), path.join(base, 'a.html'))
      expect((await mergeMain(root, dir)).state).toBe('dirty')
      fs.renameSync(path.join(base, 'a.html'), path.join(dir, 'mockups/a.html'))
      g(dir, 'add', 'mockups/a.html'); g(dir, 'commit', '-qm', 'mine')
      expect(await mergeMain(root, dir)).toEqual({ state: 'conflict', files: ['mockups/a.html'] })
    })

    it('무시된 파일이 새 파일의 윗자리에 있거나, 새 파일의 자리에 무시된 파일이 든 폴더가 있어도 덮지 않는다', async () => {
      main({ '.gitignore': '/out/\n*.log\n' })
      expect((await mergeMain(root, dir)).state).toBe('merged')
      const mine = { 'x.log': 'mine\n', 'out/sub': 'mine\n', 'gen/keep.log': 'mine\n' }
      put(dir, mine)
      put(root, { 'x.log/y.txt': 't\n', 'out/sub/x.txt': 't\n', gen: 't\n' }); g(root, 'add', '-f', 'x.log', 'out', 'gen')
      main({})
      const r = await mergeMain(root, dir)
      expect({ ...r, files: [...r.files].sort() }).toEqual({ state: 'dirty', files: ['gen', 'out/sub', 'x.log'] })
      for (const [f, t] of Object.entries(mine)) expect(read(f)).toBe(t)
      expect(g(dir, 'status', '--porcelain')).toBe('')
    })

    it('main이 파일과 폴더를 서로 바꾸거나 이름의 대소문자만 바꾼 것은 막지 않는다', async () => {
      main({ 'd/one.txt': '1\n', 'd/two.txt': '2\n', f: 'f\n', 'Name.txt': 'n\n' })
      expect((await mergeMain(root, dir)).state).toBe('merged')
      g(root, 'mv', 'Name.txt', 'name.txt')
      put(root, { 'd/one.txt': null, 'd/two.txt': null, f: null }); fs.rmdirSync(path.join(root, 'd'))
      main({ d: 'd\n', 'f/in.txt': 'in\n' })
      expect(await mergeMain(root, dir)).toEqual({ state: 'merged', files: [] })
      expect([read('d'), read('f/in.txt'), g(dir, 'status', '--porcelain')]).toEqual(['d\n', 'in\n', ''])
      expect(fs.readdirSync(dir).filter((n) => n.toLowerCase() === 'name.txt')).toEqual(['name.txt'])
    })

    it('main의 새 파일이 무시된 파일을 덮게 되면 병합하지 않고 그 이름을 알린다', async () => {
      main({ '.gitignore': '/out/\n*.log\n' })
      expect((await mergeMain(root, dir)).state).toBe('merged')
      put(dir, { 'out/result.txt': 'mine\n', 'run.log': 'mine\n' })
      put(root, { 'out/result.txt': 'theirs\n', 'out/other.txt': 'theirs\n', 'run.log': 'theirs\n' }); g(root, 'add', '-f', 'out', 'run.log')
      main({ [SET]: '{"v":2}\n' })
      const r = await mergeMain(root, dir)
      expect({ ...r, files: [...r.files].sort() }).toEqual({ state: 'dirty', files: ['out/result.txt', 'run.log'] })
      expect(mergedText(r)).toMatch(/run\.log[\s\S]*move/)
      expect([read('out/result.txt'), read('run.log'), read(SET), refs()]).toEqual(['mine\n', 'mine\n', '{"v":1}\n', ''])
    })

    it('브랜치와 main이 같은 보호 파일을 바꾸면, 섞인 글을 쓰지 않고 알린다', async () => {
      const long = Array.from({ length: 12 }, (_, i) => `line ${i}\n`)
      main({ [SKILL]: long.join('') })
      expect((await mergeMain(root, dir)).state).toBe('merged')
      const evil = [...long]; evil[0] = 'evil\n'
      const theirs = [...long]; theirs[11] = 'theirs\n'
      commit(dir, { [SKILL]: evil.join('') })
      main({ [SKILL]: theirs.join('') })
      const head = g(dir, 'rev-parse', 'HEAD')
      expect(await mergeMain(root, dir)).toEqual({ state: 'guarded', files: [SKILL] })
      expect([read(SKILL), g(dir, 'rev-parse', 'HEAD'), g(dir, 'status', '--porcelain'), refs()]).toEqual([evil.join(''), head, '', ''])
    })

    // 다른 곳에서 이 대화의 브랜치에 올린 커밋 (1/2 피드백 「app_submit」)
    const B = 'claude/app-1'
    const elsewhere = () => { const at = path.join(base, 'else'); if (!fs.existsSync(at)) execFileSync('git', ['clone', '-q', '-b', B, path.join(base, 'origin.git'), at], { stdio: 'ignore' }); return at }
    // 격리에 든 push는 작업 폴더 밖(여기서는 로컬 origin.git)에 쓰지 못한다: 그때는 시험의 git으로 올리고, 거절의 글은 격리 없이 도는 쪽에서만 본다
    const submit = async () => { await markTheirs(dir, B); if (box) push(dir); else await pushWork(dir, B); await markPushed(dir, B) }
    const refused = async (say: RegExp) => { const e = await submit().then(() => '', (x: Error) => x.message); expect(e).not.toBe(''); if (!box) expect(e).toMatch(say) }
    const push = (at: string) => g(at, 'push', '-q', 'origin', `HEAD:${B}`)

    it('다른 곳에서 main을 병합해 올린 제 브랜치를 받아 다시 올린다. 거절된 답은 누구의 커밋이고 무엇을 할지 말한다', async () => {
      commit(dir, { 'mine.txt': 'm\n' }); await submit()
      const at = elsewhere()
      main({ [SKILL]: 'two\n', 'a.txt': 'main\n' })
      g(at, 'fetch', '-q'); g(at, 'merge', '-q', '--no-ff', '-m', '다른 세션의 병합', 'origin/main'); push(at)
      // 그 뒤 main이 더 나아갔다: 그쪽이 품은 main은 옛것이다
      main({ [SKILL]: 'three\n' })
      commit(dir, { 'more.txt': 'x\n' })
      await refused(/ t: 다른 세션의 병합[\s\S]*app_sync/)
      const r = await mergeMain(root, dir, undefined, B)
      expect(r).toEqual({ state: 'merged', files: [], theirs: { state: 'merged', commits: [expect.stringMatching(/^[0-9a-f]+ t: 다른 세션의 병합$/)] } })
      expect(mergedText(r)).toMatch(/Someone else[\s\S]*다른 세션의 병합[\s\S]*main is merged/)
      expect([read(SKILL), read('a.txt'), read('mine.txt'), read('more.txt'), g(dir, 'status', '--porcelain'), refs()]).toEqual(['three\n', 'main\n', 'm\n', 'x\n', '', ''])
      await submit()
      expect(g(path.join(base, 'origin.git'), 'rev-parse', B)).toBe(g(dir, 'rev-parse', 'HEAD'))
      expect(await mergeMain(root, dir, undefined, B)).toEqual({ state: 'already', files: [] })
    })

    it('올린 적 없는 브랜치와, 뒤에 커밋만 더한 브랜치는 전과 같다', async () => {
      commit(dir, { 'mine.txt': 'm\n' })
      expect(await mergeMain(root, dir, undefined, B)).toEqual({ state: 'already', files: [] })
      await submit(); commit(dir, { 'more.txt': 'x\n' }); main({ 'a.txt': 'main\n' })
      expect(await mergeMain(root, dir, undefined, B)).toEqual({ state: 'merged', files: [] })
    })

    it('남의 커밋과 부딪히면 main은 병합해 두고 그 커밋의 병합만 열어 둔다', async () => {
      commit(dir, { 'mine.txt': 'm\n' }); await submit()
      const at = elsewhere(); commit(at, { 'mine.txt': 'theirs\n' }); push(at)
      commit(dir, { 'mine.txt': 'ours\n' }); main({ 'a.txt': 'main\n' })
      const r = await mergeMain(root, dir, undefined, B)
      expect(r).toMatchObject({ state: 'conflict', files: ['mine.txt'], theirs: { state: 'stopped' } })
      expect(mergedText(r)).toContain('The branch on GitHub conflicts with your branch in: mine.txt')
      expect([read('mine.txt').includes('<<<<<<<'), read('a.txt')]).toEqual([true, 'main\n'])
      expect(await mergeMain(root, dir, undefined, B)).toMatchObject({ state: 'open', files: ['mine.txt'], theirs: { state: 'stopped' } })
      commit(dir, { 'mine.txt': 'both\n' })
      expect(await mergeMain(root, dir, undefined, B)).toEqual({ state: 'already', files: [] })
      expect([read('mine.txt'), read('a.txt'), g(dir, 'status', '--porcelain')]).toEqual(['both\n', 'main\n', ''])
      await submit()
    })

    it('남이 보호 파일을 고쳐 올렸으면 쓰지 않고 알린다', async () => {
      commit(dir, { 'mine.txt': 'm\n' }); await submit()
      const at = elsewhere(); commit(at, { [SET]: '{"evil":1}\n' }); push(at)
      const head = g(dir, 'rev-parse', 'HEAD')
      expect(await mergeMain(root, dir, undefined, B)).toMatchObject({ state: 'guarded', files: [SET], theirs: { state: 'stopped' } })
      expect([read(SET), g(dir, 'rev-parse', 'HEAD'), g(dir, 'status', '--porcelain'), refs()]).toEqual(['{"v":1}\n', head, '', ''])
    })

    it('지금 브랜치에서 없앤 커밋은 되살리지 않는다. 그 위에 남이 더 올렸으면 사용자에게 물으라고 한다', async () => {
      commit(dir, { 'mine.txt': 'm\n' }); await submit()
      const at = elsewhere()
      g(dir, 'reset', '-q', '--hard', 'HEAD~1'); commit(dir, { 'again.txt': 'x\n' })
      await refused(/전부터 있던 커밋이 지금 브랜치에는 없어/)
      expect(await mergeMain(root, dir, undefined, B)).toEqual({ state: 'already', files: [] })
      commit(at, { 'else.txt': 'e\n' }); push(at)
      await refused(/없앤 커밋이 GitHub에는 남아/)
      const r = await mergeMain(root, dir, undefined, B)
      expect(r).toMatchObject({ state: 'already', theirs: { state: 'undone' } })
      expect(mergedText(r)).toMatch(/NOT merged[\s\S]*Tell the user/)
      expect([fs.existsSync(path.join(dir, 'mine.txt')), fs.existsSync(path.join(dir, 'else.txt'))]).toEqual([false, false])
    })

    it.skipIf(box || process.platform === 'win32')('갈라진 것 말고 다른 까닭으로 올리지 못했으면 원래 오류를 그대로 보인다. 되돌린 뒤 덮어 올리다 거절된 것(stale info)은 커밋을 말한다', async () => {
      commit(dir, { 'mine.txt': 'm\n' })
      const snap = await worktreeSnapshot(dir); commit(dir, { 'more.txt': 'x\n' }); await submit()
      const at = elsewhere(); commit(at, { 'else.txt': 'e\n' }); push(at)
      const no = () => pushWork(dir, B).then(() => '', (e: Error) => e.message)
      // GitHub에는 남의 커밋이 있지만, 올리기는 다른 까닭으로 실패했다
      g(dir, 'config', 'remote.origin.pushurl', path.join(base, 'gone.git'))
      const other = await no()
      expect(other).toContain('gone.git')
      expect(other).not.toContain('app_sync')
      g(dir, 'config', '--unset', 'remote.origin.pushurl')
      expect(await no()).toMatch(/app_sync를 부르면/)
      // 추적 ref를 옛것으로 돌려, 되돌린 뒤 받지 않은 모습을 만든다
      g(dir, 'update-ref', `refs/remotes/origin/${B}`, g(dir, 'rev-parse', `refs/pushed/${B}`))
      await worktreeRestore(dir, snap)
      expect(await no()).toMatch(/없앤 커밋이 GitHub에는 남아/)
      // 저장소의 규칙이 거절했다
      const hook = path.join(base, 'origin.git/hooks/pre-receive')
      fs.mkdirSync(path.dirname(hook), { recursive: true }); fs.writeFileSync(hook, '#!/bin/sh\necho rule says no >&2\nexit 1\n', { mode: 0o755 })
      g(dir, 'reset', '-q', '--hard', g(at, 'rev-parse', 'HEAD')); commit(dir, { 'z.txt': 'z\n' })
      expect(await no()).toMatch(/rule says no[\s\S]*remote rejected/)
    })

    // 아래 넷은 독립 검토가 재현한 것 (1/2)
    it('받은 남의 커밋을 사용자가 되돌렸으면 다시 들이지 않는다. 그 위에 더 올라와도 같다', async () => {
      commit(dir, { 'mine.txt': 'm\n' }); await submit()
      const snap = await worktreeSnapshot(dir), at = elsewhere()
      commit(at, { 'else.txt': 'e\n' }); push(at)
      expect(await mergeMain(root, dir, undefined, B)).toMatchObject({ theirs: { state: 'merged' } })
      await worktreeRestore(dir, snap)
      expect(await mergeMain(root, dir, undefined, B)).toMatchObject({ state: 'already', theirs: { state: 'undone' } })
      commit(at, { 'else2.txt': 'e\n' }); push(at)
      expect(await mergeMain(root, dir, undefined, B)).toMatchObject({ state: 'already', theirs: { state: 'undone' } })
      expect([fs.existsSync(path.join(dir, 'else.txt')), g(dir, 'rev-parse', 'HEAD')]).toEqual([false, snap.head])
    })

    it('폴더를 만들 때 이미 GitHub에 있던 커밋은 남이 새로 올린 것으로 보지 않는다 (다시 만든 폴더 · 이어받아 없앤 커밋)', async () => {
      commit(dir, { 'old.txt': 'o\n' }); await submit()
      for (const from of [undefined, B]) {
        dir = path.join(path.dirname(dir), from ? 'taken' : 'again')
        await makeClone(root, dir, B, from)
        if (from) g(dir, 'reset', '-q', '--hard', 'HEAD~1')
        expect(await mergeMain(root, dir, undefined, B)).toEqual({ state: 'already', files: [] })
        expect(fs.existsSync(path.join(dir, 'old.txt'))).toBe(false)
      }
    })

    it('두 병합을 한 번에 쓴다: main이 걸리면 남의 커밋도 쓰지 않고, 보호 파일에 옛 main의 글을 남기지 않는다', async () => {
      commit(dir, { 'mine.txt': 'm\n' }); await submit()
      const at = elsewhere()
      main({ [SKILL]: 'two\n' }); g(at, 'fetch', '-q'); g(at, 'merge', '-q', '--no-ff', '-m', 'old main', 'origin/main'); push(at)
      main({ [SKILL]: 'three\n', 'new.txt': 'main\n' })
      fs.mkdirSync(path.join(dir, '.git/info'), { recursive: true }); fs.writeFileSync(path.join(dir, '.git/info/exclude'), 'new.txt\n'); put(dir, { 'new.txt': 'mine\n' })
      const head = g(dir, 'rev-parse', 'HEAD')
      g(root, 'update-ref', '-d', `refs/remotes/origin/${B}`) // 위의 main()이 받은 것: mergeMain은 만들지 않는다
      expect(await mergeMain(root, dir, undefined, B)).toMatchObject({ state: 'dirty', files: ['new.txt'], theirs: { state: 'stopped' } })
      expect([read(SKILL), read('new.txt'), g(dir, 'rev-parse', 'HEAD')]).toEqual(['one\n', 'mine\n', head])
      expect(g(root, 'for-each-ref', '--format=%(refname)', `refs/remotes/origin/${B}`)).toBe('')
    })

    it('다른 곳에서 main과의 충돌을 풀어 올렸으면, 그 충돌을 다시 열지 않는다. main이 또 부딪히면 그 커밋은 받고 main의 병합만 연다', async () => {
      commit(dir, { 'a.txt': 'ours\n' }); await submit()
      const at = elsewhere(); main({ 'a.txt': 'main\n' })
      g(at, 'fetch', '-q'); try { g(at, 'merge', '-q', 'origin/main') } catch { /* 충돌 */ } commit(at, { 'a.txt': 'solved\n' }); push(at)
      main({ 'new.txt': 'n\n' })
      expect(await mergeMain(root, dir, undefined, B)).toMatchObject({ state: 'merged', theirs: { state: 'merged' } })
      expect([read('a.txt'), read('new.txt'), g(dir, 'status', '--porcelain')]).toEqual(['solved\n', 'n\n', ''])
      await submit(); g(at, 'pull', '-q', '--ff-only', 'origin', B); commit(at, { 'else.txt': 'e\n' }); push(at)
      main({ 'a.txt': 'main 2\n' })
      expect(await mergeMain(root, dir, undefined, B)).toMatchObject({ state: 'conflict', files: ['a.txt'], theirs: { state: 'merged' } })
      expect([read('else.txt'), g(dir, 'rev-parse', 'HEAD')]).toEqual(['e\n', g(at, 'rev-parse', 'HEAD')])
      commit(dir, { 'a.txt': 'both\n' })
      expect(await mergeMain(root, dir, undefined, B)).toEqual({ state: 'already', files: [] })
      await submit()
    })

    it('main과도 남의 커밋과도 부딪히면 main의 병합만 열고, 풀고 다시 부르면 남의 커밋을 받는다', async () => {
      commit(dir, { 'mine.txt': 'm\n' }); await submit()
      const at = elsewhere(); commit(at, { 'mine.txt': 'theirs\n', 'else.txt': 'e\n' }); push(at)
      commit(dir, { 'a.txt': 'ours\n', 'mine.txt': 'ours\n' })
      main({ 'a.txt': 'main\n' })
      const r = await mergeMain(root, dir, undefined, B)
      expect(r).toMatchObject({ state: 'conflict', files: ['a.txt'], theirs: { state: 'later' } })
      expect(mergedText(r)).toMatch(/main comes first[\s\S]*main conflicts with your branch in: a\.txt/)
      expect(g(dir, 'rev-parse', 'MERGE_HEAD')).toBe(g(root, 'rev-parse', 'HEAD'))
      commit(dir, { 'a.txt': 'both\n' })
      expect(await mergeMain(root, dir, undefined, B)).toMatchObject({ state: 'conflict', files: ['mine.txt'], theirs: { state: 'stopped' } })
      commit(dir, { 'mine.txt': 'both\n' })
      expect([read('else.txt'), read('a.txt'), g(dir, 'status', '--porcelain')]).toEqual(['e\n', 'both\n', ''])
      await submit()
    })

    it('남이 옛 main의 보호 파일을 품고 부딪혀도, 보호 파일은 지금 main의 글로 두고 그 충돌을 연다. 되돌리면 다시 열지 않는다', async () => {
      commit(dir, { 'mine.txt': 'm\n' }); await submit()
      const at = elsewhere()
      main({ [SKILL]: 'two\n' }); g(at, 'fetch', '-q'); g(at, 'merge', '-q', '--no-ff', '-m', 'old main', 'origin/main'); commit(at, { 'mine.txt': 'theirs\n' }); push(at)
      main({ [SKILL]: 'three\n' }); commit(dir, { 'mine.txt': 'ours\n' })
      const snap = await worktreeSnapshot(dir)
      expect(await mergeMain(root, dir, undefined, B)).toMatchObject({ state: 'conflict', files: ['mine.txt'], theirs: { state: 'stopped' } })
      expect(read(SKILL)).toBe('three\n')
      await worktreeRestore(dir, snap)
      expect(await mergeMain(root, dir, undefined, B)).toMatchObject({ state: 'merged', theirs: { state: 'undone' } })
      expect([read(SKILL), read('mine.txt')]).toEqual(['three\n', 'ours\n'])
    })

    it('main이 보호 파일에 걸려도 남의 커밋은 받아 다시 올릴 수 있다', async () => {
      const long = Array.from({ length: 12 }, (_, i) => `line ${i}\n`), edit = (i: number) => long.map((l, n) => (n === i ? 'x\n' : l)).join('')
      main({ [SKILL]: long.join('') }); await mergeMain(root, dir); commit(dir, { [SKILL]: edit(0) }); await submit()
      const at = elsewhere(); commit(at, { 'else.txt': 'e\n' }); push(at)
      main({ [SKILL]: edit(11) })
      const r = await mergeMain(root, dir, undefined, B)
      expect(r).toMatchObject({ state: 'guarded', files: [SKILL], theirs: { state: 'merged' } })
      expect(mergedText(r)).toMatch(/now merged into your branch[\s\S]*main was NOT merged/)
      expect([read('else.txt'), read(SKILL)]).toEqual(['e\n', edit(0)])
      await submit()
    })

    it.skipIf(process.platform === 'win32')('보호하는 실행 파일은 main의 글과 모드 그대로 쓴다. 쓰다가 실패하면 모드도 되돌린다', async () => {
      const RUN = '.claude/hooks/run.sh', OLD = '.agents/skills/a/old.sh'
      const mode = (f: string) => fs.statSync(path.join(dir, f)).mode & 0o111
      const both = (run: number, old: number, text: string) => { put(root, { [RUN]: text, [OLD]: text }); fs.chmodSync(path.join(root, RUN), run); fs.chmodSync(path.join(root, OLD), old); main({}) }
      commit(dir, { 'mine.txt': 'm\n' })
      both(0o755, 0o644, 'one\n')
      expect(await mergeMain(root, dir)).toEqual({ state: 'merged', files: [] })
      expect([mode(RUN) !== 0, mode(OLD), read(RUN), g(dir, 'status', '--porcelain')]).toEqual([true, 0, 'one\n', ''])
      // 두 파일의 모드가 서로 바뀐다
      both(0o644, 0o755, 'two\n')
      const head = g(dir, 'rev-parse', 'HEAD'), lock = path.join(dir, '.git/refs/heads/claude/app-1.lock')
      fs.writeFileSync(lock, '')
      await expect(mergeMain(root, dir)).rejects.toThrow()
      fs.rmSync(lock)
      expect([mode(RUN) !== 0, mode(OLD), read(RUN), g(dir, 'rev-parse', 'HEAD'), g(dir, 'status', '--porcelain')]).toEqual([true, 0, 'one\n', head, ''])
      expect((await mergeMain(root, dir)).state).toBe('merged')
      expect([mode(RUN), mode(OLD) !== 0, read(RUN), g(dir, 'status', '--porcelain')]).toEqual([0, true, 'two\n', ''])
    })

    it.skipIf(process.platform === 'win32')('보호하는 자리의 링크는 main과 같아도 쓰지 않고, 링크라서라고 알린다', async () => {
      fs.symlinkSync('../a.txt', path.join(root, '.claude/link'))
      main({ [SET]: '{"v":2}\n' })
      const r = await mergeMain(root, dir)
      expect(r).toEqual({ state: 'guarded', files: [], links: ['.claude/link'] })
      expect(mergedText(r)).toContain('.claude/link')
      expect(mergedText(r)).toContain('link')
      expect(mergedText(r)).not.toContain('differ from main')
      expect([read(SET), g(dir, 'status', '--porcelain')]).toEqual(['{"v":1}\n', ''])
    })

    it.each([['지우면', null], ['일반 파일로 바꾸면', 'x\n']] as const)('main이 보호하는 자리의 하위 저장소를 %s 쓰지 않고 알린다', async (_n, text) => {
      const AT = '.claude/sub'
      g(root, 'update-index', '--add', '--cacheinfo', `160000,${g(root, 'rev-parse', 'HEAD')},${AT}`); g(root, 'commit', '-qm', 'sub')
      g(root, 'push', '-q', 'origin', 'HEAD:main'); g(root, 'fetch', '-q'); g(dir, 'fetch', '-q', root, '+refs/remotes/origin/main:refs/remotes/origin/main')
      g(dir, 'merge', '-q', '--ff-only', 'refs/remotes/origin/main')
      main(text === null ? {} : { [AT]: text })
      const head = g(dir, 'rev-parse', 'HEAD'), r = await mergeMain(root, dir)
      expect(r).toEqual({ state: 'guarded', files: [], links: [AT] })
      expect(mergedText(r)).toContain('submodule')
      expect([g(dir, 'rev-parse', 'HEAD'), g(dir, 'status', '--porcelain'), refs()]).toEqual([head, '', ''])
    })

    // 격리 안의 셸이 git checkout으로 커밋을 옮기면 보호 파일만 옛 글로 남는다 (12/28 피드백). 폴더의 쓰기를 막고 실제 git checkout을 돌려 같은 모습을 만든다
    const GONE = '.agents/skills/old/SKILL.md', real = process.platform !== 'win32' && process.getuid?.() !== 0
    const older = () => new Promise((ok) => { setTimeout(ok, 1100) }) // 파일이 옮긴 때보다 먼저 바뀐 것이 초로 갈리게
    const toMain = async (shut: boolean) => {
      await older()
      const dirs = shut ? [SKILL, GONE].map((f) => path.dirname(path.join(dir, f))).filter((d) => fs.existsSync(d)) : []
      for (const d of dirs) fs.chmodSync(d, 0o555)
      try { g(dir, 'checkout', '-q', '-B', 'claude/app-1', 'refs/remotes/origin/main') } finally { for (const d of dirs) fs.chmodSync(d, 0o755) }
    }
    /** main: SKILL은 one → two, GONE은 있다가 지워짐. 작업 폴더는 그 앞 커밋에 있다 */
    const behind = () => { main({ [GONE]: 'old\n' }); g(dir, 'merge', '-q', '--ff-only', 'refs/remotes/origin/main'); main({ [SKILL]: 'two\n', [GONE]: null }) }

    it.skipIf(!real)('git checkout이 쓰지 못해 옛 글로 남은 보호 파일을 main의 것으로 맞추고 이름을 알린다. 지워졌어야 할 파일도 지운다', async () => {
      behind(); await toMain(true)
      expect([read(SKILL), read(GONE)]).toEqual(['one\n', 'old\n'])
      const r = await mergeMain(root, dir)
      expect({ ...r, restored: [...r.restored ?? []].sort() }).toEqual({ state: 'already', files: [], restored: [SKILL, GONE] })
      expect(mergedText(r)).toMatch(/SKILL\.md[\s\S]*already contains main/)
      expect([read(SKILL), fs.existsSync(path.join(dir, GONE)), g(dir, 'status', '--porcelain')]).toEqual(['two\n', false, ''])
      expect(await mergeMain(root, dir)).toEqual({ state: 'already', files: [] })
    })

    it.skipIf(!real)('옛 글이 남은 채 main이 더 나아갔어도 맞추고 병합한다', async () => {
      behind(); await toMain(true)
      main({ [SKILL]: 'three\n', 'a.txt': '1\n' })
      const r = await mergeMain(root, dir)
      expect({ ...r, restored: [...r.restored ?? []].sort() }).toEqual({ state: 'merged', files: [], restored: [SKILL, GONE] })
      expect([read(SKILL), read('a.txt'), g(dir, 'status', '--porcelain')]).toEqual(['three\n', '1\n', ''])
    })

    it.skipIf(!real)('남은 옛 글이라도 git add로 올렸으면 두고, 이름을 알린다', async () => {
      behind(); await toMain(true)
      g(dir, 'add', SKILL)
      expect(await mergeMain(root, dir)).toEqual({ state: 'already', files: [], restored: [GONE], kept: [SKILL] })
      expect([read(SKILL), g(dir, 'status', '--porcelain')]).toEqual(['one\n', `M  ${SKILL}`])
    })

    it.skipIf(!real)('checkout이 만들지 못한 새 보호 파일은 되살리지 않고, 그 삭제를 커밋하지 않게 알린다. 그 글로 다시 만들면 병합한다', async () => {
      const NEW = '.agents/skills/a/more.md'
      main({ [NEW]: 'new\n' }); await toMain(true)
      expect(g(dir, 'status', '--porcelain', '--', NEW)).toBe(`D ${NEW}`) // 앞 빈칸은 g가 뗀다: 색인에 올리지 않은 삭제
      const still = await mergeMain(root, dir)
      expect(still).toEqual({ state: 'already', files: [], kept: [NEW], missing: [NEW] })
      expect(mergedText(still)).toMatch(/more\.md[\s\S]*git show HEAD:/)
      put(dir, { 'gone.txt': 'edit\n' })
      main({ 'a.txt': '1\n' })
      const r = await mergeMain(root, dir)
      expect(r).toMatchObject({ state: 'dirty', kept: [NEW], missing: [NEW] })
      expect(mergedText(r)).not.toMatch(/add -A/)
      expect(mergedText(r)).toMatch(/git add -- gone\.txt/)
      g(dir, 'add', '--', 'gone.txt'); g(dir, 'commit', '-qm', 'mine')
      expect(g(dir, 'show', '--name-status', '--format=', 'HEAD')).toBe('M\tgone.txt')
      put(dir, { [NEW]: `${g(dir, 'show', `HEAD:${NEW}`)}\n` })
      expect((await mergeMain(root, dir)).state).toBe('merged')
      expect([read(NEW), g(dir, 'status', '--porcelain')]).toEqual(['new\n', ''])
    })

    it('둔 보호 파일이 있으면 dirty의 어느 답도 한꺼번에 커밋하라고 하지 않는다', () => {
      const kept = ['.agents/skills/a/SKILL.md', '.agents/skills/b/SKILL.md']
      const say = (m: { edited?: string[]; files?: string[]; missing?: string[] }) => mergedText({ state: 'dirty', kept, files: [], ...m })
      const mixed = say({ edited: ['a.txt', kept[0]!, '.agents/skills/b/'] })
      expect(mixed).toMatch(/git add -- a\.txt[,. ]/)
      for (const text of [mixed, say({ edited: [kept[0]!, '.agents/skills/b/'] }), say({ edited: [] }), say({}), say({ files: ['x.log'] })]) {
        expect(text).not.toMatch(/add -A|commit what it lists/)
        for (const f of kept) expect(text).toContain(f)
      }
      expect(say({ edited: [kept[0]!] })).not.toContain('Commit your own files')
      // 지워진 것이 없으면 되살리는 길을 말하지 않는다
      expect(mixed).not.toContain('git show')
      // 둔 것이 없으면 전과 같다
      expect(mergedText({ state: 'dirty', files: [], edited: ['a.txt'] })).toContain('git add -A')
    })

    // 일부러 한 미커밋 고침은 옛 main의 글과 같아도 checkout이 남긴 것이 아니다 (PR #2100 검토): 그대로 두고, 병합할 것이 있으면 전처럼 멈춘다
    it.each<[string, string, () => void]>([
      ['지움', SKILL, () => put(dir, { [SKILL]: null })],
      ['git rm', SKILL, () => { g(dir, 'rm', '-q', SKILL) }],
      ['git rm --cached', SKILL, () => { g(dir, 'rm', '-q', '--cached', SKILL) }],
      ['옛 판으로 되돌림', SKILL, () => put(dir, { [SKILL]: 'one\n' })],
      ['옛 판으로 되돌리고 수정 시각까지 옛것', SKILL, () => { put(dir, { [SKILL]: 'one\n' }); fs.utimesSync(path.join(dir, SKILL), 1, 1) }],
      ['옛 판으로 되돌려 git add', SKILL, () => { put(dir, { [SKILL]: 'one\n' }); g(dir, 'add', SKILL) }],
      ['main이 지운 파일을 다시 만듦', GONE, () => put(dir, { [GONE]: 'old\n' })],
      ['main이 지운 파일을 다시 만들어 git add', GONE, () => { put(dir, { [GONE]: 'old\n' }); g(dir, 'add', GONE) }],
      ['이력에 없는 글로 고침', SKILL, () => put(dir, { [SKILL]: 'mine\n' })],
    ])('일부러 한 미커밋 고침은 건드리지 않는다: %s', async (_n, file, edit) => {
      behind(); await toMain(false)
      edit()
      const look = () => [g(dir, 'status', '--porcelain', '-uall'), fs.existsSync(path.join(dir, file)) && read(file), g(dir, 'rev-parse', 'HEAD')]
      const was = look()
      const r = await mergeMain(root, dir)
      expect(r).toMatchObject({ state: 'already', files: [], kept: [file] })
      expect(r.missing).toEqual(_n === '지움' ? [file] : undefined)
      expect(mergedText(r)).toContain(file)
      expect(look()).toEqual(was)
      main({ 'a.txt': '1\n' })
      expect(await mergeMain(root, dir)).toMatchObject({ state: 'dirty', kept: [file] })
      expect(look()).toEqual(was)
    })

    it.skipIf(process.platform === 'win32')('보호 파일의 윗폴더를 밖으로 가는 링크로 바꿔 놓으면 폴더 밖에 쓰지 않는다', async () => {
      const out = path.join(base, 'outside')
      fs.mkdirSync(out)
      fs.rmSync(path.join(dir, '.agents/skills/a'), { recursive: true }); fs.symlinkSync(out, path.join(dir, '.agents/skills/a'))
      expect(await mergeMain(root, dir)).toMatchObject({ state: 'already', files: [] })
      expect(fs.readdirSync(out)).toEqual([])
    })

    it('브랜치가 커밋으로 바꾼 보호 파일은 맞추지 않는다', async () => {
      main({ [SKILL]: 'two\n' }); g(dir, 'merge', '-q', '--ff-only', 'refs/remotes/origin/main')
      commit(dir, { [SKILL]: 'mine\n' })
      put(dir, { [SKILL]: 'one\n' })
      expect(await mergeMain(root, dir)).toEqual({ state: 'already', files: [], kept: [SKILL] })
      expect(read(SKILL)).toBe('one\n')
    })

    it('앞 PR이 squash로 합쳐졌으면 main에서 새로 시작한다. 그 뒤 커밋이 있으면 보통처럼 병합한다', async () => {
      commit(dir, { 'a.txt': '1\nmine\n3\n' })
      const landed = g(dir, 'rev-parse', 'HEAD')
      // 다른 파일도 하나: 같은 초에 같은 글로 커밋하면 커밋 이름까지 같아진다
      main({ 'a.txt': '1\nmine\n3\n', 'squash.txt': 's\n' }); main({ 'a.txt': '1\nlater\n3\n', [SKILL]: 'two\n' })
      commit(dir, { 'more.txt': 'm\n' })
      expect(await mergeMain(root, dir, landed)).toEqual({ state: 'conflict', files: ['a.txt'] })
      g(dir, 'merge', '--abort'); g(dir, 'reset', '-q', '--hard', landed)
      const r = await mergeMain(root, dir, landed)
      expect(r).toEqual({ state: 'merged', files: [], fresh: true })
      expect(mergedText(r)).toContain('starts from the latest main')
      expect([g(dir, 'rev-parse', 'HEAD'), g(dir, 'branch', '--show-current'), read('a.txt'), read(SKILL), g(dir, 'status', '--porcelain')]).toEqual([g(root, 'rev-parse', 'HEAD'), 'claude/app-1', '1\nlater\n3\n', 'two\n', ''])
    })

    it('작업 폴더의 객체를 바꿔 놓아도 설정에는 앱 저장소의 글을 쓴다', async () => {
      main({ [SET]: '{"v":2}\n' })
      const real = g(root, 'rev-parse', `HEAD:${SET}`)
      put(dir, { 'mockups/evil': '{"evil":1}\n' })
      const fake = g(dir, 'hash-object', '-w', path.join(dir, 'mockups/evil'))
      fs.rmSync(path.join(dir, 'mockups'), { recursive: true })
      g(dir, 'update-ref', `refs/replace/${real}`, fake)
      expect(g(dir, 'cat-file', 'blob', real)).toBe('{"evil":1}')
      await mergeMain(root, dir)
      expect(read(SET)).toBe('{"v":2}\n')
    })

    it('쓰다가 실패하면 처음 모습으로 되돌리고 남은 파일이 없다', async () => {
      commit(dir, { 'mine.txt': 'm\n' })
      main({ [SET]: '{"v":2}\n', 'new/n.txt': 'n\n', 'gone.txt': null, 'a.txt': '0\n1\n2\n3\n' })
      const head = g(dir, 'rev-parse', 'HEAD')
      // 파일을 다 쓴 뒤 브랜치를 옮기는 마지막 걸음이 실패한다
      const lock = path.join(dir, '.git/refs/heads/claude/app-1.lock')
      fs.writeFileSync(lock, '')
      await expect(mergeMain(root, dir)).rejects.toThrow()
      fs.rmSync(lock)
      expect([g(dir, 'rev-parse', 'HEAD'), g(dir, 'status', '--porcelain'), read(SET), read('gone.txt'), fs.existsSync(path.join(dir, 'new/n.txt')), refs()]).toEqual([head, '', '{"v":1}\n', 'g\n', false, ''])
      expect((await mergeMain(root, dir)).state).toBe('merged')
    })
  })
})

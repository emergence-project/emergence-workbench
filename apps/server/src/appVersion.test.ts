// 도는 앱의 버전을 에이전트에게 알리기 (11/29 0½단계): 사실 읽기, 차례 머리 한 줄, app_merge의 답
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { VERSION_MARK, mergedNote, versionFacts, versionLine, withVersionLine, withoutVersionLine } from './appVersion.js'

let tmp = ''
afterEach(() => { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }) })
const gitIn = (dir: string) => (...a: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8' }).trim()

describe('도는 앱의 버전', () => {
  it('도는 커밋 · 받아 둔 main · 그 사이 커밋 수와, 작업 사본의 커밋 · 브랜치 · main과의 거리를 읽는다', async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-version-'))
    const origin = path.join(tmp, 'origin.git'), root = path.join(tmp, 'app'), work = path.join(tmp, 'work')
    execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', origin])
    execFileSync('git', ['clone', '--quiet', origin, root], { stdio: 'ignore' })
    const g = gitIn(root)
    const commit = (msg: string) => { g('commit', '--quiet', '--allow-empty', '-m', msg); return g('rev-parse', 'HEAD') }
    g('checkout', '--quiet', '-b', 'main')
    const a = commit('첫 업데이트 (#1)')
    g('push', '--quiet', '-u', 'origin', 'main')
    commit('둘째 (#2)')
    const c = commit('셋째 (#3)')
    g('push', '--quiet', 'origin', 'main')
    // 앱 고치기 대화의 작업 사본: 둘째에서 갈라 커밋 하나를 더했다
    g('worktree', 'add', '--quiet', '-b', 'claude/app-test', work, 'HEAD~1')
    const w = gitIn(work)
    w('commit', '--quiet', '--allow-empty', '-m', '고치는 중')
    const head = w('rev-parse', 'HEAD')

    const f = await versionFacts(root, a, work)
    expect(f.running).toEqual({ commit: a.slice(0, 7), pr: 1 })
    expect(f.main).toEqual({ commit: c.slice(0, 7), pr: 3 })
    expect(f.behind).toBe(2)
    expect(f.upstream).toBe('origin/main')
    expect(f.work).toEqual({ commit: head.slice(0, 7), branch: 'claude/app-test', behind: 1, ahead: 1 })
    const line = versionLine(f)
    expect(line.startsWith(`${VERSION_MARK} Running app = ${a.slice(0, 7)} (#1), 2 commits behind main (${c.slice(0, 7)}, #3); your work copy = ${head.slice(0, 7)} on claude/app-test (1 behind main, 1 ahead).`)).toBe(true)
    expect(line).toContain('are the running app, not your work copy')

    // 새 버전으로 다시 시작한 뒤: 뒤처지지 않았고, 작업 폴더를 묻지 않으면 그 칸이 없다
    const now = await versionFacts(root, c)
    expect(now).toEqual({ running: { commit: c.slice(0, 7), pr: 3 }, main: { commit: c.slice(0, 7), pr: 3 }, upstream: 'origin/main', behind: 0 })
    expect(versionLine(now)).toBe(`${VERSION_MARK} Running app = ${c.slice(0, 7)} (#3), same as main.`)
    // 없는 작업 폴더는 그 칸만 뺀다
    expect((await versionFacts(root, c, path.join(tmp, 'none'))).work).toBeUndefined()
  })

  it('받는 곳이 없는 저장소는 도는 커밋만 답한다', async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-version-'))
    const g = gitIn(tmp)
    g('init', '--quiet', '-b', 'main')
    g('commit', '--quiet', '--allow-empty', '-m', '혼자')
    const a = g('rev-parse', 'HEAD')
    expect(await versionFacts(tmp, a)).toEqual({ running: { commit: a.slice(0, 7) } })
  })

  it('한 줄: 새 버전을 받아 두고 기다리는 중이면 그것도 알린다', () => {
    const base = { running: { commit: '1a2b3c4', pr: 7 }, main: { commit: '5d6e7f8' }, behind: 1 }
    expect(versionLine(base)).toBe(`${VERSION_MARK} Running app = 1a2b3c4 (#7), 1 commit behind main (5d6e7f8). The screens and the server API you can reach are the running app, not your work copy.`)
    expect(versionLine({ ...base, prepared: true })).toContain('A newer build is ready and the app restarts into it shortly.')
    expect(versionLine({ ...base, prepared: true, waiting: { chats: 2, since: '2026-11-29T01:00:00.000Z' } })).toContain('the restart has waited for 2 working conversation(s) since 2026-11-29T01:00:00.000Z')
    // 기다리던 대화가 막 끝나 0개면 「0개를 기다림」이 아니라 곧 다시 시작한다고 적는다
    expect(versionLine({ ...base, prepared: true, waiting: { chats: 0, since: '2026-11-29T01:00:00.000Z' } })).toContain('restarts into it shortly')
    expect(versionLine({ ...base, waiting: { chats: 0, since: '2026-11-29T01:00:00.000Z' } })).not.toContain('waited for 0')
    // 미루는 까닭이 있으면 「곧」이 아니라 까닭과 때를 적는다. 준비된 것이 없거나 대화를 기다리는 중이면 적지 않는다 (2027-01-02 피드백)
    const gap = { kind: 'gap' as const, until: new Date(2027, 0, 2, 14, 35).getTime() }
    const held = versionLine({ ...base, prepared: true }, [gap, { kind: 'terminal' }])
    expect(held).toContain('A newer build is ready, but the restart is put off: while the app is in use or agents work, it restarts only after 2027-01-02 14:35')
    expect(held).toContain('a command is running in the app terminal')
    expect(held).not.toContain('shortly')
    expect(versionLine({ ...base, prepared: true }, [{ kind: 'idle' }])).toContain('no set time')
    expect(versionLine(base, [gap])).toBe(versionLine(base))
    expect(versionLine({ ...base, prepared: true, waiting: { chats: 2, since: '2026-11-29T01:00:00.000Z' } }, [gap])).not.toContain('put off')
    // 앱 폴더가 main이 아닌 브랜치에 있으면 그 브랜치의 받는 곳 이름으로 적는다
    expect(versionLine({ ...base, upstream: 'origin/release/next', work: { commit: '9a8b7c6', behind: 2, ahead: 0 } })).toBe(`${VERSION_MARK} Running app = 1a2b3c4 (#7), 1 commit behind release/next (5d6e7f8); your work copy = 9a8b7c6 (2 behind release/next). The screens and the server API you can reach are the running app, not your work copy.`)
    // 작업 사본이 도는 앱과 같은 커밋이면 헷갈릴 것이 없다
    expect(versionLine({ running: { commit: '1a2b3c4' }, main: { commit: '1a2b3c4' }, behind: 0, work: { commit: '1a2b3c4', branch: 'main', behind: 0, ahead: 0 } })).toBe(`${VERSION_MARK} Running app = 1a2b3c4, same as main; your work copy = 1a2b3c4 on main (same as main).`)
  })

  it('지시 앞에 한 줄을 붙이고, 되돌아온 지시에 남은 옛 줄은 지운다', () => {
    const one = withVersionLine('고쳐 줘', `${VERSION_MARK} Running app = aaa.`)
    expect(one).toBe(`${VERSION_MARK} Running app = aaa.\n\n고쳐 줘`)
    expect(withVersionLine(`${one}\n\n하나 더`, `${VERSION_MARK} Running app = bbb.`)).toBe(`${VERSION_MARK} Running app = bbb.\n\n고쳐 줘\n\n하나 더`)
    // 앱이 붙인 맨 앞 한 줄만 지운다: 사용자가 쓴 글 안의 같은 말로 시작하는 줄은 그대로다
    const quoted = `이 줄이 뭐야?\n${VERSION_MARK} Running app = aaa.`
    expect(withoutVersionLine(quoted)).toBe(quoted)
    expect(withoutVersionLine(withVersionLine(quoted, `${VERSION_MARK} Running app = bbb.`))).toBe(quoted)
  })

  it('app_merge의 답: 도는 앱에 아직 없으면 분명히 말하고, 들어 있으면 그렇게 말한다', () => {
    const notYet = mergedNote({ number: 12, sha: 'abcdef0123456', inApp: false, running: `${VERSION_MARK} Running app = 1a2b3c4 (#11).` })
    expect(notYet).toContain('Merged PR #12 by squash (abcdef0). Merged, but NOT in the running app yet')
    expect(notYet).toContain('Running app = 1a2b3c4 (#11)')
    expect(notYet).toContain('app_version')
    expect(notYet).toContain('can put off that start for hours')
    expect(mergedNote({ number: 12, sha: 'abcdef0123456', inApp: true })).toBe('Merged PR #12 by squash (abcdef0). The running app already includes it.')
  })
})

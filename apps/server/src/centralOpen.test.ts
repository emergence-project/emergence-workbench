// 중앙이 앱 고치기를 열 때 (11/30): 열기 전 겹침(열린 대화 · 3일 안에 합친 PR, 로컬 git 기록)과 첫 지시의 소개 절 · 의도 장부
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput, Stored } from './agentChats.js'
import { sampleAppWork } from './appWorktree.js'
import { APP_LIVE_MIN, type Mem } from './appMemory.js'
import { mentions, openContext, openFiles, openOverlaps, recentMerged } from './centralOpen.js'

const DAY = 86_400_000
const ABOUT_FILE = fileURLToPath(new URL('../../web/src/about/agents/background-work.md', import.meta.url))

describe('열기 전 겹침과 첫 지시', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
  const tmp = (p: string) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), p)); dirs.push(d); return d }

  /** 앱 저장소 흉내: 오늘 합친 A.tsx (#12)와 닷새 전 합친 B.tsx (#5), 소개 절 하나 */
  const repo = () => {
    const root = tmp('rw-open-repo-')
    const run = (args: string[], env: Record<string, string> = {}) => execFileSync('git', args, { cwd: root, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com', ...env }, stdio: 'pipe' })
    run(['init', '-q', '-b', 'main'])
    const put = (f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text) }
    const old = new Date(Date.now() - 5 * DAY).toISOString()
    put('apps/web/src/B.tsx', 'b')
    run(['add', '-A'])
    run(['commit', '-q', '-m', 'B 옛 고침 (#5)'], { GIT_AUTHOR_DATE: old, GIT_COMMITTER_DATE: old })
    put('apps/web/src/A.tsx', 'a')
    put('apps/web/src/B.tsx', 'b2')
    run(['add', 'apps/web/src/A.tsx'])
    run(['commit', '-q', '-m', 'A 고침 (#12)'])
    fs.mkdirSync(path.join(root, 'apps/web/src/about/agents'), { recursive: true })
    fs.copyFileSync(ABOUT_FILE, path.join(root, 'apps/web/src/about/agents/background-work.md'))
    return root
  }

  it('고칠 파일: files와 task 글의 저장소 경로 (밖을 가리키는 것은 버림)', () => {
    expect(openFiles({ task: '`apps/web/src/A.tsx`의 버튼과 packages/core/src/x.ts를 고쳐. ../../etc/passwd 말고', files: ['./apps/web/src/A.tsx', '../y.ts', '/abs.ts'] }))
      .toEqual(['apps/web/src/A.tsx', 'packages/core/src/x.ts'])
    expect(openFiles({ task: '그림이 안 보여' })).toEqual([])
  })

  it('3일 안에 합친 PR이 같은 파일을 바꿨으면 그 PR 번호와 파일, 더 오래된 것은 빼고', async () => {
    const root = repo()
    const m = await recentMerged(root, ['apps/web/src/A.tsx', 'apps/web/src/B.tsx'])
    expect(m).toEqual([expect.objectContaining({ pr: 12, subject: 'A 고침 (#12)', files: ['apps/web/src/A.tsx'] })])
    expect(await recentMerged(root, ['apps/web/src/C.tsx'])).toEqual([])
    expect(await recentMerged(tmp('rw-open-nogit-'), ['apps/web/src/A.tsx'])).toEqual([])
  })

  it('열린 앱 고치기 대화가 같은 파일을 바꾸면 그 대화 (합친 것 · 보관한 것 · 다른 앱 · 끝나고 PR 없는 것은 빼고)', () => {
    const chat = (id: string, o: Partial<Stored>): Stored => ({ id, rid: '_app', title: id, state: 'idle', scope: { kind: 'app' }, changed: [], ...o }) as unknown as Stored
    const hit = openOverlaps([
      chat('a', { state: 'running', changed: ['x.ts', 'y.ts'] }),
      chat('b', { pr: { number: 7, url: 'u' }, changed: ['y.ts'] }),
      chat('c', { state: 'running', merged: 'abc', changed: ['x.ts'] }),
      chat('d', { state: 'running', archived: true, changed: ['x.ts'] }),
      chat('e', { state: 'running', scope: { kind: 'app', app: 'other' }, changed: ['x.ts'] }),
      chat('f', { changed: ['x.ts'] }),
    ], ['x.ts'])
    expect(hit.map((h) => [h.chat.id, h.files])).toEqual([['a', ['x.ts']]])
  })

  it('첫 지시에 붙이는 글: 그 파일의 소개 절 요약 · 지킬 것과 그 절을 말하는 장부 항목만', () => {
    const root = repo()
    const ledger = [{ n: 1, words: '백그라운드 일은 작업 현황 한 곳에서만', date: '2026-11-30', source: 's' }, { n: 2, words: '보관은 해도 돼', date: '2026-11-20', source: 's' }]
    const ctx = openContext(root, ['apps/web/src/AgentJobs.tsx'], ledger)
    expect(ctx).toContain('## 백그라운드 일 (agents/background-work)')
    expect(ctx).toContain('허락은 입력란 위 답할 카드 하나로만 답합니다')
    expect(ctx).toContain('1. (2026-11-30) "백그라운드 일은 작업 현황 한 곳에서만"')
    expect(ctx).not.toContain('보관은 해도 돼')
    expect(openContext(root, ['apps/web/src/Nothing.tsx'], ledger)).toBe('')
  })

  /** 앱 저장소 흉내 위의 중앙. mem = 남은 메모리 (바꾸면 바로 듣는다), seen = 에이전트에게 간 지시 */
  const central = async (root: string) => {
    const seen: RunInput[] = []
    const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
      seen.push(input)
      yield { type: 'session', id: `s${seen.length}` }
      if (input.prompt.includes('[hold]')) await hold.promise
      yield { type: 'text', text: '## 보고\n- 바꾼 것: 없음\n- 위치: 없음\n- 판단: 없음\n- 남은 일: 없음' }
      yield { type: 'result', ok: true }
    }
    const hold: { promise: Promise<void>; release: () => void } = { promise: Promise.resolve(), release: () => {} }
    hold.promise = new Promise<void>((r) => { hold.release = r })
    const dir = tmp('rw-open-chats-')
    const chats = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(os.tmpdir(), 'rw-open-wt')) })
    const mem = { free: 0.9 }
    chats.wakeMs = 60_000
    chats.memory = async (): Promise<Mem> => ({ free: mem.free, total: 32 * 1024 ** 3 })
    chats.appRepo = root
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    return { chats, seen, mem, hold }
  }

  it('파일 이름은 낱말 · 경로의 경계에서만 장부 항목과 맞추고, 두 글자 한국어 절 제목은 맞춘다', () => {
    const about = [{ key: 'agents/x', md: { title: { ko: '홈', en: 'Home' } } }, { key: 'project/y', md: { title: { ko: '레일', en: 'Rail' } } }] as never
    const files = ['apps/web/src/App.tsx', 'apps/web/src/api.ts']
    expect(mentions({ words: 'Apple 로고는 그대로, rapid 모드' }, [], files)).toBe(false)
    expect(mentions({ words: 'App 머리는 손대지 마' }, [], files)).toBe(true)
    expect(mentions({ words: 'src/api.ts는 그대로' }, [], files)).toBe(true)
    expect(mentions({ words: '레일 배지는 주황 하나' }, about, [])).toBe(true)
    expect(mentions({ words: '보관은 해도 돼' }, about, [])).toBe(false)
  })

  it('급한 앱 고치기(urgent)는 합친 PR을 묻지 않고 열고, 열린 대화와의 겹침은 그대로 묻는다', async () => {
    const { chats } = await central(repo())
    const u = await chats.openOrHold({ role: 'app', title: 'A 멈춤', task: 'A 때문에 앱이 멈췄어', files: ['apps/web/src/A.tsx'], urgent: true })
    expect(u.kid?.title).toBe('A 멈춤')
    await vi.waitFor(() => expect(chats.get(u.kid!.id).state).toBe('idle'))
    // 그 대화가 A.tsx를 바꾸고 PR을 올린 것처럼
    const stored = (chats as unknown as { chats: Map<string, Stored> }).chats.get(u.kid!.id)!
    stored.changed = ['apps/web/src/A.tsx']
    stored.pr = { number: 99, url: 'u' }
    await expect(chats.openOrHold({ role: 'app', title: 'A 또', task: '다시', files: ['apps/web/src/A.tsx'], urgent: true })).rejects.toThrow(/open conversation 「A 멈춤」[\s\S]*chat_send/)
    chats.stopAll()
  })

  it('자리를 기다리다 열린 앱 고치기: 겹침은 기다리게 둘 때 보고, 열릴 때 첫 지시에 소개 절이 붙는다', async () => {
    const { chats, seen, mem, hold } = await central(repo())
    // 일하는 앱 고치기가 최소 수만큼 있고 메모리가 모자라면 새 일은 자리를 기다린다
    for (let i = 0; i < APP_LIVE_MIN; i++) await chats.openOrHold({ role: 'app', title: `일 ${i}`, task: '[hold] 일' })
    mem.free = 0.01
    await expect(chats.openOrHold({ role: 'app', title: 'A 다시', task: 'A 버튼', files: ['apps/web/src/A.tsx'] })).rejects.toThrow(/PR #12/)
    expect(chats.centralState().held).toBeUndefined()
    const held = await chats.openOrHold({ role: 'app', title: '백그라운드 줄', task: '줄 간격 줄여', files: ['apps/web/src/AgentJobs.tsx'] })
    expect(held).toEqual({ held: 1 })
    mem.free = 0.9
    await chats.tickCentral()
    hold.release()
    const kid = chats.centralState().kids.find((k) => k.title === '백그라운드 줄')!
    await vi.waitFor(() => expect(seen.find((s) => s.appChat === kid.id)).toBeDefined())
    expect(seen.find((s) => s.appChat === kid.id)!.prompt).toContain('## 백그라운드 일 (agents/background-work)')
    chats.stopAll()
  })

  it('중앙의 chat_open: 겹치면 열지 않고 먼저 묻게 하고(409), overlapOk면 연다. 열린 대화의 첫 지시에 소개 절이 붙는다', async () => {
    const root = repo()
    const seen: RunInput[] = []
    const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
      seen.push(input)
      yield { type: 'session', id: `s${seen.length}` }
      yield { type: 'text', text: '## 보고\n- 바꾼 것: 없음\n- 위치: 없음\n- 판단: 없음\n- 남은 일: 없음' }
      yield { type: 'result', ok: true }
    }
    const dir = tmp('rw-open-chats-')
    const chats = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(os.tmpdir(), 'rw-open-wt')) })
    chats.wakeMs = 60_000
    chats.memory = async (): Promise<Mem> => ({ free: 0.9, total: 32 * 1024 ** 3 })
    chats.appRepo = root
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    await expect(chats.openOrHold({ role: 'app', title: 'A 다시', task: 'A 버튼 고쳐', files: ['apps/web/src/A.tsx'] })).rejects.toThrow(/merged PR #12 .*apps\/web\/src\/A\.tsx[\s\S]*overlapOk: true/)
    expect(chats.centralState().kids).toEqual([])
    const ok = await chats.openOrHold({ role: 'app', title: 'A 다시', task: 'A 버튼 고쳐', files: ['apps/web/src/A.tsx'], overlapOk: true })
    expect(ok.kid?.title).toBe('A 다시')
    const jobs = await chats.openOrHold({ role: 'app', title: '백그라운드 줄', task: 'apps/web/src/AgentJobs.tsx의 줄 간격을 줄여' })
    await vi.waitFor(() => expect(seen.find((s) => s.appChat === jobs.kid?.id)).toBeDefined())
    const first = seen.find((s) => s.appChat === jobs.kid?.id)!.prompt
    expect(first.startsWith('apps/web/src/AgentJobs.tsx의 줄 간격을 줄여')).toBe(true)
    expect(first).toContain('## 백그라운드 일 (agents/background-work)')
    // 화면의 첫 말은 맡긴 일 그대로 (붙인 글은 에이전트에게만)
    expect(chats.get(jobs.kid!.id).items.find((i) => i.kind === 'user')).toMatchObject({ text: 'apps/web/src/AgentJobs.tsx의 줄 간격을 줄여' })
    chats.stopAll()
  })
})

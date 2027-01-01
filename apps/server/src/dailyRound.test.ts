// 질문 · 지시를 「하루 한 번」 답하는 컴퓨터가 둘이어도 기록 하나에 한 컴퓨터만 답한다 (12/27 피드백).
// 두 컴퓨터는 개인 저장소의 사본이 따로이고, GitHub(빈 저장소)는 같다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import type { AskRunner } from './ask.js'
import { writeClaim } from './feedbackClaims.js'
import { publishFeedback } from './feedbackPublish.js'
import { type ClaudeQueue, DAILY_RETRY_MS, dailyKey, type DailyRecord, DailyRound } from './instructions.js'
import { oneComputer, type Taken } from './oneComputer.js'
import { ensurePersonalClone, pullPersonal } from './personalRepo.js'
import { makeRepo, tmp, useSampleApp } from './testkit.js'

vi.setConfig({ testTimeout: 60_000 })
useSampleApp()
afterEach(() => { vi.useRealTimers() })

const g = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' })
/** 개인 저장소의 사본 하나. 같은 name의 GitHub를 함께 쓴다 */
async function personal(name: string, machine: string) {
  const remote = path.join(tmp, `${name}.git`), dir = path.join(tmp, `${name}-${machine}`)
  if (!fs.existsSync(remote)) {
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    const seed = path.join(tmp, `${name}-seed`)
    g(tmp, 'clone', '-q', remote, seed); g(seed, 'config', 'user.name', 'seed'); g(seed, 'config', 'user.email', 'seed@t')
    fs.mkdirSync(path.join(seed, 'feedback')); fs.writeFileSync(path.join(seed, 'feedback/2026-12-25.md'), '# 피드백 2026-12-25\n')
    g(seed, 'add', '-A'); g(seed, 'commit', '-qm', 'seed'); g(seed, 'push', '-q', 'origin', 'HEAD:main')
  }
  await ensurePersonalClone(dir, remote)
  g(dir, 'config', 'user.name', machine); g(dir, 'config', 'user.email', `${machine}@t`)
  const fb = path.join(dir, 'feedback')
  return { fb, pull: () => pullPersonal(dir), deps: { dir: fb, machine, pull: () => pullPersonal(dir), publish: () => publishFeedback(fb) } }
}
const rec = (id: string, rid = 'p'): DailyRecord => ({ rid, target: 'project', id })

describe('DailyRound', () => {
  it('두 컴퓨터가 같은 때에 모아도 기록마다 하나만 답하고, 한쪽에만 있는 기록도 빠지지 않는다', async () => {
    const A = await personal('two', 'alpha'), B = await personal('two', 'beta')
    let now = Date.now()
    const ran: string[] = []
    const round = (p: typeof A) => new DailyRound({ claims: oneComputer(p.deps, () => now), pending: () => true, run: (r) => { ran.push(r.id) }, now: () => now })
    const a = round(A), b = round(B)
    // 같은 프로젝트의 id가 두 컴퓨터에서 달라도 같은 기록으로 본다
    a.start([rec('c-1'), rec('c-2')]); b.start([rec('c-1', 'p-2'), rec('c-2', 'p-2'), rec('c-3', 'p-2')])
    for (let i = 0; i < 4; i++) { await Promise.all([a.step(), b.step()]); now += 60_000 }
    expect(ran.sort()).toEqual(['c-1', 'c-2', 'c-3'])
  })

  const fake = (answers: Taken[]) => {
    let now = 0
    const take = vi.fn(async () => answers.shift() ?? 'offline' as Taken), ran: string[] = [], done = new Set<string>()
    const d = new DailyRound({ claims: { take }, pending: (r) => !done.has(r.id), run: (r) => { ran.push(r.id) }, now: () => now })
    return { d, take, ran, done, later: (ms: number) => { now += ms } }
  }
  it('다른 컴퓨터가 맡은 기록은 그날 다시 묻지 않는다', async () => {
    const { d, take, ran } = fake(['other'])
    d.start([rec('c-1')]); await d.step(); await d.step()
    expect(ran).toEqual([]); expect(take).toHaveBeenCalledTimes(1)
  })
  it('기다리는 사이 답했으면 뺀다', async () => {
    const { d, ran, done } = fake(['wait', 'mine'])
    d.start([rec('c-1')]); await d.step(); done.add('c-1'); await d.step()
    expect(ran).toEqual([])
  })
  it('개인 저장소에 닿지 않으면 답하지 않고, 닿으면 이어서 하고, 한 시간이 지나면 다음 날로 둔다', async () => {
    const { d, take, ran, later } = fake(['offline', 'mine', 'mine'])
    d.start([rec('c-1'), rec('c-2')]); await d.step()
    expect(take).toHaveBeenCalledTimes(1); expect(ran).toEqual([])
    await d.step(); expect(ran).toEqual(['c-1', 'c-2'])
    d.start([rec('c-3')]); await d.step(); later(DAILY_RETRY_MS); await d.step()
    expect(take).toHaveBeenCalledTimes(4); expect(ran).toEqual(['c-1', 'c-2'])
  })
})

describe('앱의 하루 한 번', () => {
  /** 고른 시각이 된 앱. taken = 다른 컴퓨터가 먼저 맡았다, shared = 개인 저장소를 쓴다 */
  async function due(name: string, o: { shared: boolean; taken?: boolean }) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: new Date(2026, 11, 27, 9, 0, 0) })
    const ask = vi.fn<AskRunner>().mockResolvedValue('답입니다.')
    const p = o.shared ? await personal(name, 'here') : null
    const a = buildApp({ configDir: path.join(tmp, `config-${name}`), ask, ...(p && { feedbackDir: p.fb, feedbackPublish: true, feedbackSync: p.pull }) })
    const rid = (await a.inject({ method: 'POST', url: '/api/researches', payload: { path: makeRepo(`daily-${name}`) } })).json().id as string
    await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { questions: 'daily', at: '09:00' } })
    const R = `/api/researches/${rid}/comments/project`
    const id = (await a.inject({ method: 'POST', url: R, payload: { kind: '질문', title: '프로젝트', text: '이 정의가 맞나?' } })).json().entry.id as string
    if (o.taken) {
      const other = await personal(name, 'other')
      writeClaim(other.fb, dailyKey({ target: 'project', id }), 'other-computer', new Date()); await other.deps.publish()
    }
    return { a, ask, p, queue: (a as unknown as { instructionQueue: ClaudeQueue }).instructionQueue }
  }
  const minute = () => vi.advanceTimersByTimeAsync(60_000)

  it('개인 저장소가 없으면 전처럼 고른 시각에 바로 답한다', async () => {
    const { a, ask, queue } = await due('alone', { shared: false })
    await minute(); await queue.idle()
    expect(ask).toHaveBeenCalledTimes(1)
    await a.close()
  })
  it('개인 저장소가 있으면 맡음을 적고, 다음 차례에 답한다', async () => {
    const { a, ask, p } = await due('shared', { shared: true })
    await minute()
    await vi.waitFor(() => expect(fs.readFileSync(path.join(p!.fb, 'handoff.yaml'), 'utf8')).toContain('질문 · 지시 project/c-'), { timeout: 20_000 })
    expect(ask).not.toHaveBeenCalled()
    await vi.waitFor(async () => { await vi.advanceTimersByTimeAsync(20_000); expect(ask).toHaveBeenCalledTimes(1) }, { timeout: 20_000 })
    await a.close()
  })
  it('다른 컴퓨터가 맡았으면 답하지 않는다', async () => {
    const { a, ask, p } = await due('taken', { shared: true, taken: true })
    await minute()
    await vi.waitFor(() => expect(fs.readFileSync(path.join(p!.fb, 'handoff.yaml'), 'utf8')).toContain('other-computer'), { timeout: 20_000 })
    for (let i = 0; i < 5; i++) { await minute(); await new Promise((r) => setImmediate(r)) }
    expect(ask).not.toHaveBeenCalled()
    await a.close()
  })
})

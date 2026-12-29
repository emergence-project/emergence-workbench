// 저절로 여는 검수는 한 컴퓨터만 (12/27 피드백 「피드백 › 검수」). 두 컴퓨터는 개인 저장소의 사본이 따로이고 GitHub(빈 저장소)는 같다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import { expect, it, vi } from 'vitest'
import type { AgentRunner } from '../../agentChats.js'
import { buildApp } from '../../app.js'
import { machineName } from '../../backup.js'
import { CLAIM_TTL_MS, readClaims } from '../../feedbackClaims.js'
import { publishFeedback } from '../../feedbackPublish.js'
import { gitTest } from '../../gitSyncTestkit.js'
import { oneComputer } from '../../oneComputer.js'
import { ensurePersonalClone, pullPersonal } from '../../personalRepo.js'
import { repo, tmp, useSampleApp } from '../../testkit.js'
import { SCREEN_CLAIM, screenRound, withOthers } from './round.js'
import { screenDue, type ScreenRun } from './screen.js'
import { addReport, listReports, listScreenings, screenReports } from './store.js'

vi.setConfig({ testTimeout: 60_000 })
useSampleApp()

const at = (h: number, m = 0) => new Date(2026, 11, 23, h, m)
let n = 0
/** 보고 count건이 든 개인 저장소와 시계 하나를 함께 쓰는 컴퓨터들 */
async function world(count: number) {
  const base = path.join(tmp, `round-${++n}`), remote = path.join(base, 'personal.git'), seed = path.join(base, 'seed')
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
  execFileSync('git', ['clone', '-q', remote, seed], { stdio: 'ignore' })
  const user = (dir: string) => { gitTest(dir, 'config', 'user.name', 'Test'); gitTest(dir, 'config', 'user.email', 'test@example.com') }
  user(seed)
  for (let i = 0; i < count; i++) addReport(path.join(seed, 'feedback'), { kind: '버그', type: '수정', what: `알림이 두 번 뜬다 ${i}`, evidence: [{ kind: '재현', text: '저장한다' }], importance: '중간', urgency: '이번 주', chat: `c-${i}` }, at(9, i))
  gitTest(seed, 'add', '-A'); gitTest(seed, 'commit', '-qm', 'seed'); gitTest(seed, 'push', '-q', 'origin', 'HEAD:main')
  const clock = { now: at(12) }
  const computer = async (name: string, claiming = true) => {
    const dir = path.join(base, name, 'personal'), fb = path.join(dir, 'feedback')
    await ensurePersonalClone(dir, remote); user(dir)
    const pull = () => pullPersonal(dir), publish = () => publishFeedback(fb)
    const claims = claiming ? oneComputer({ dir: fb, machine: name, pull, publish }, () => clock.now.getTime()) : undefined
    const chats: ScreenRun[] = []
    const due = () => screenDue({ reports: listReports(fb), runs: withOthers(chats, listScreenings(fb)), now: clock.now, plan: DEFAULT_AGENT_SETTINGS }).open
    const open = (byUser = false) => { chats.push({ id: `${name}-${chats.length + 1}`, state: 'running', created: clock.now.toISOString(), live: true, byUser }) }
    return {
      fb, chats, claims, pull, publish, open,
      tick: () => screenRound({ runs: () => chats, due, open: () => { if (due()) open() }, claims }),
      /** 도는 검수가 모두 보류하고 끝난다 (보류한 보고는 다시 검수할 것으로 남는다) */
      finish: async () => {
        const c = chats.find((x) => x.live)!
        screenReports(fb, c.id, listReports(fb).filter((r) => r.state === '대기').map((r) => ({ id: r.id, verdict: '보류' as const, reasons: ['확인하지 못함'] })), clock.now, { byUser: !!c.byUser })
        Object.assign(c, { live: false, state: 'idle' }); await publish()
      },
    }
  }
  return { clock, computer, later: (min: number) => { clock.now = new Date(clock.now.getTime() + min * 60_000) } }
}

it('두 컴퓨터가 함께 돌아도 한 시각의 검수는 하나만 열린다', async () => {
  const w = await world(8), a = await w.computer('alpha'), b = await w.computer('beta')
  for (let i = 0; i < 4; i++) { await Promise.all([a.tick(), b.tick()]); w.later(10) }
  expect(a.chats.length + b.chats.length).toBe(1)
})

it('맡은 컴퓨터의 검수가 끝나고 맡음이 풀린 뒤에도, 다른 컴퓨터가 그 시각의 검수를 또 열지 않는다', async () => {
  const w = await world(1), a = await w.computer('alpha'), b = await w.computer('beta')
  w.clock.now = at(17); await a.tick(); w.later(10); await a.tick(); expect(a.chats).toHaveLength(1)
  w.later(5); await a.finish(); await a.claims!.release(SCREEN_CLAIM)
  for (let i = 0; i < 3; i++) { w.later(10); await b.tick() }
  expect(listReports(b.fb)[0]).toMatchObject({ state: '대기', holds: 1 })
  expect(b.chats).toHaveLength(0)
})

it('도는 동안에는 맡음이 늘어나고, 오류로 끝나면 풀려 다른 컴퓨터가 이어받는다', async () => {
  const w = await world(8), a = await w.computer('alpha'), b = await w.computer('beta')
  await a.tick(); w.later(10); await a.tick(); expect(a.chats).toHaveLength(1)
  for (let i = 0; i < 4; i++) { w.later(CLAIM_TTL_MS / 60_000 / 2); await a.tick(); await b.tick() }
  expect(b.chats).toHaveLength(0)
  Object.assign(a.chats[0]!, { live: false, state: 'error', created: w.clock.now.toISOString() })
  await a.tick(); expect(readClaims(a.fb)).toEqual({})
  await b.tick(); w.later(10); await b.tick(); await a.tick()
  expect([a.chats.length, b.chats.length]).toEqual([1, 1])
})

it('다른 컴퓨터가 그 시각에 한 검수도 세어, 다음 시각에야 연다', async () => {
  const w = await world(1), a = await w.computer('alpha'), b = await w.computer('beta')
  a.open(); await a.finish(); w.later(1)
  a.open(true); await a.finish(); await b.pull()
  const seen = withOthers(b.chats, listScreenings(b.fb))
  expect(seen).toMatchObject([{ id: 'alpha-1', live: false, byUser: false }, { id: 'alpha-2', live: false, byUser: true }])
  const [report] = listReports(b.fb)
  const due = (now: Date) => screenDue({ reports: [{ ...report!, holds: 0 }], runs: seen, now, plan: DEFAULT_AGENT_SETTINGS }).why
  expect([due(at(16)), due(at(17))]).toEqual(['not-due', 'slot'])
  // 이 컴퓨터의 검수는 판정 파일에도 있지만 한 번만 센다
  expect(withOthers(a.chats, listScreenings(a.fb))).toHaveLength(2)
})

it('개인 저장소가 없으면 맡지 않고 바로 연다', async () => {
  const w = await world(8), a = await w.computer('alpha', false)
  await a.tick()
  expect(a.chats).toHaveLength(1); expect(readClaims(a.fb)).toEqual({})
})

it('「지금 검수」는 바로 열고, 다른 컴퓨터가 저절로 열지 않게 맡음을 올린다', async () => {
  const w = await world(8), a = await w.computer('alpha'), b = await w.computer('beta')
  w.clock.now = new Date()
  const fake: AgentRunner = async function* () { yield { type: 'session', id: 's-1' }; yield { type: 'text', text: '끝' } }
  const steps = { install: async () => {}, build: async () => {}, restart: () => false, canRestart: () => false }
  const app = buildApp({ configDir: path.join(tmp, `config-round-${n}`), feedbackDir: a.fb, feedbackPublish: true, feedbackSync: a.pull, agentRunner: fake, appRepo: { root: repo, running: 'x', steps } })
  const r = (await app.inject({ method: 'POST', url: '/api/proposals/screen-now', payload: {} })).json() as { chat?: string }
  expect(r.chat).toBeTruthy()
  await vi.waitFor(async () => { await b.pull(); expect(readClaims(b.fb)[SCREEN_CLAIM]?.machine).toBe(machineName()) }, { timeout: 20_000, interval: 200 })
  await b.tick(); w.later(1); await b.tick()
  expect(b.chats).toHaveLength(0)
  expect(fs.existsSync(path.join(b.fb, 'handoff.yaml'))).toBe(true)
  await app.close()
})

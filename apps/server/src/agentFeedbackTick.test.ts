// GitHub을 확인하는 간격 (12/26): 검사가 도는 PR이 있을 때만 1분, 없으면 10분. 새로 올리면 바로 1분으로 돌아온다
import { DEFAULT_AGENT_SETTINGS, type AgentSettings } from '@rw/core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent } from './agentChats.js'
import { sampleAppWork, type AppChecks, type AppWork } from './appWorktree.js'
import type { MergeRisk } from './highRisk.js'

const FIX = path.resolve(import.meta.dirname, '../../../fixtures/sandbox-feedback')
const NEW = '2026-10-04 13:05 노트 화면 › 본문'
const MIN = 60_000

describe('피드백 대화 돌보기가 GitHub을 확인하는 간격', () => {
  let tmp: string, chats: CentralChats, id: string, settings: AgentSettings
  let clock: number
  let ci: AppChecks
  let risk: MergeRisk | undefined
  let down: boolean, handMerged: boolean
  /** GitHub을 부른 수: 합쳤나 · 검사 · 합치기 */
  let asked: { merged: number; checks: number; merge: number }
  const running = (): AppChecks => ({ pr: 234, checks: [{ name: 'check', state: 'IN_PROGRESS' }], done: false, ok: false })
  const green = (): AppChecks => ({ pr: 234, checks: [{ name: 'check', state: 'SUCCESS' }], done: true, ok: true })
  /** 맡음을 늘려 달라고 넘긴 키 (1분마다) · 정하면 대화가 이것을 기다리며 일한다 */
  let kept: string[][], work: Promise<void> | undefined
  const runner: AgentRunner = async function* (): AsyncIterable<RunEvent> { await work; yield { type: 'result', ok: true } as RunEvent }
  const idle = () => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  /** 서버처럼 1분에 한 번씩 n분을 보낸다: CI 줄(tickCi)과 피드백 돌보기. 그동안 이 돌보기가 합침을 확인한 수 */
  const minutes = async (n: number): Promise<number> => {
    const from = asked.merged
    for (let i = 0; i < n; i++) { clock += MIN; await chats.tickCi(); await chats.tickFeedback() }
    return asked.merged - from
  }
  const submit = () => chats.appSubmit(id, { title: '고침', body: '' })

  beforeEach(async () => {
    clock = Date.now(); vi.spyOn(Date, 'now').mockImplementation(() => clock)
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-fbgap-'))
    fs.cpSync(FIX, path.join(tmp, 'feedback'), { recursive: true })
    settings = { ...DEFAULT_AGENT_SETTINGS, feedback: 'manual', merge: 'never' }
    ci = running(); risk = undefined; down = false; handMerged = false; asked = { merged: 0, checks: 0, merge: 0 }
    const app: AppWork = {
      ...sampleAppWork(path.join(tmp, 'wt')),
      async prMerged() { asked.merged++; if (down) throw new Error('gh down'); return handMerged ? { number: 234, sha: 'byhand' } : undefined },
      async checks() { asked.checks++; return ci },
      async risk() { return risk },
      async merge() { asked.merge++; return { number: 234, sha: 'abc1234def' } },
    }
    chats = new CentralChats({ dir: path.join(tmp, 'chats'), runner, limit: 2, project: () => ({ repo: tmp, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {}, app, feedback: { dir: path.join(tmp, 'feedback'), claims: { taken: () => false, claim: async () => true, keep: async (keys) => { kept.push(keys); return keys.length } } }, settings: () => settings })
    kept = []; work = undefined
    id =chats.handOff(NEW).id
    await idle()
  })
  afterEach(() => { chats.stopAll(); vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('일하는 대화의 피드백만 맡음을 늘린다 (12/27)', async () => {
    await minutes(1)
    expect(kept).toEqual([[]])
    let done = () => {}
    work = new Promise((r) => { done = () => r() })
    chats.send(id, { text: '이어서' })
    await minutes(1)
    expect(kept[1]).toEqual([NEW])
    done(); await idle()
    await minutes(1)
    expect(kept[2]).toEqual([])
  })

  it('검사가 도는 동안은 1분마다, 끝나면 그 차례에 한 번 본 뒤 10분마다 확인한다', async () => {
    await submit()
    expect(await minutes(5)).toBe(5)
    ci = green()
    expect(await minutes(1)).toBe(1)
    expect(await minutes(9)).toBe(0)
    expect(await minutes(1)).toBe(1)
    expect(await minutes(20)).toBe(2)
  })

  it('새로 올리면 10분을 기다리지 않고 바로 1분마다로 돌아온다', async () => {
    await submit()
    ci = green()
    await minutes(3)
    expect(await minutes(3)).toBe(0)
    ci = running()
    await submit()
    expect(await minutes(4)).toBe(4)
  })

  it('CI가 초록이 되면 다음 1분에 바로 합친다', async () => {
    settings = { ...settings, merge: 'green' }
    await submit()
    await minutes(2)
    ci = green()
    await minutes(1)
    expect(asked.merge).toBe(1)
  })

  it('쉬는 동안 합치기 설정을 바꾸면 다음 1분에 합친다', async () => {
    await submit()
    ci = green()
    await minutes(4)
    expect(asked.merge).toBe(0)
    settings = { ...settings, merge: 'green' }
    await minutes(1)
    expect(asked.merge).toBe(1)
  })

  it('고위험 PR은 확인하는 간격이 바뀌어도 저절로 합치지 않고, 알림은 한 번이다', async () => {
    settings = { ...settings, merge: 'green' }
    risk = { number: 234, head: '1'.repeat(40), files: ['apps/server/src/gitBox.ts'] }
    await submit()
    ci = green()
    await minutes(25)
    expect(asked.merge).toBe(0)
    expect(chats.get(id).items.filter((i) => i.kind === 'text' && i.text.includes('저절로 합치지 않았습니다'))).toHaveLength(1)
  })

  it('바뀐 파일을 읽지 못했거나 GitHub에 닿지 못했으면 1분 뒤에 다시 본다', async () => {
    settings = { ...settings, merge: 'green' }
    risk = { number: 234, head: '1'.repeat(40), files: [], unread: true }
    await submit()
    ci = green()
    await minutes(1)
    expect(await minutes(3)).toBe(3)
    down = true
    expect(await minutes(3)).toBe(3)
    down = false; risk = undefined
    await minutes(1)
    expect(asked.merge).toBe(1)
  })

  it('사용자가 GitHub에서 직접 합친 PR은 10분 안에 합친 것으로 적는다', async () => {
    await submit()
    ci = green()
    await minutes(2)
    handMerged = true
    await minutes(10)
    expect(chats.get(id).merged).toBe('byhand')
  })
})

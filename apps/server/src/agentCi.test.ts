// 「이 대화」 기본정보의 CI 줄 (12/23 피드백): 중앙의 하위 대화가 아니어도 올린 PR의 CI 값이 바뀐다
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import { APP_RID } from '@rw/core/contract/agentChats'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner } from './agentChats.js'
import type { Stored } from './agentChatsBase.js'
import { checksOf, NO_PR_MS } from './agentCi.js'
import { sampleAppWork, type AppChecks } from './appWorktree.js'

const RUNNING: AppChecks = { pr: 234, checks: [{ name: 'test', state: 'IN_PROGRESS' }], done: false, ok: false }
const PASSED: AppChecks = { pr: 234, checks: [{ name: 'test', state: 'SUCCESS' }], done: true, ok: true }
const FAILED: AppChecks = { pr: 234, checks: [{ name: 'test', state: 'FAILURE', link: 'https://example.test/run/1' }, { name: 'shots', state: 'SKIPPED' }, { name: 'types', state: 'SUCCESS' }], done: true, ok: false }

describe('대화의 CI 값', () => {
  const dirs: string[] = [], made: CentralChats[] = []
  const runner: AgentRunner = async function* () { yield { type: 'text', text: '끝' }; yield { type: 'result', ok: true } }
  afterEach(() => { for (const c of made.splice(0)) c.stopAll(); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

  const open = async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-ci-'))
    dirs.push(dir)
    const answers = { now: RUNNING, asked: 0, during: undefined as (() => Promise<unknown>) | undefined }
    const notified: string[] = []
    const app = { ...sampleAppWork(path.join(dir, 'wt')), async checks() { answers.asked++; const r = answers.now; await answers.during?.(); return r } }
    const chats = new CentralChats({ dir, runner, app, limit: 8, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: (c) => { notified.push(c.id) }, settings: () => DEFAULT_AGENT_SETTINGS })
    made.push(chats)
    const { id } = chats.create({ rid: APP_RID, text: '고쳐', scope: { kind: 'app' } })
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    const stored = (chats as unknown as { chats: Map<string, Stored> }).chats.get(id)!
    return { chats, id, stored, answers, notified, submit: () => chats.appSubmit(id, { title: '고침', body: 'b' }) }
  }

  it('PR이 없으면 없고, 올리면 도는 중, 끝나면 통과로 바뀐다. 끝난 CI는 다시 묻지 않는다', async () => {
    const { chats, stored, answers, notified, submit } = await open()
    expect(checksOf(stored)).toBeUndefined()
    await chats.tickCi()
    expect(answers.asked).toBe(0)
    await submit()
    expect(checksOf(stored)).toEqual({ state: 'pending', since: expect.any(String) })
    await chats.tickCi()
    expect(checksOf(stored)?.state).toBe('pending')
    answers.now = PASSED
    const updated = stored.updated, told = notified.length
    await chats.tickCi()
    expect(checksOf(stored)?.state).toBe('passed')
    // 화면은 알리되 목록의 차례(바뀐 때)는 그대로
    expect(notified.length).toBe(told + 1)
    expect(stored.updated).toBe(updated)
    const asked = answers.asked
    await chats.tickCi()
    expect(answers.asked).toBe(asked)
  })

  it('실패하면 떨어진 검사만 이름과 기록 주소로 남고, 다시 올리면 지운다', async () => {
    const { chats, stored, answers, submit } = await open()
    await submit()
    answers.now = FAILED
    await chats.tickCi()
    expect(checksOf(stored)).toMatchObject({ state: 'failed', failed: [{ name: 'test', link: 'https://example.test/run/1' }] })
    expect(checksOf(stored)!.failed).toHaveLength(1)
    await submit()
    expect(checksOf(stored)).toEqual({ state: 'pending', since: expect.any(String) })
  })

  it('에이전트의 app_checks가 받은 결과도 적는다', async () => {
    const { chats, id, stored, answers, submit } = await open()
    await submit()
    answers.now = PASSED
    await chats.appChecks(id)
    expect(checksOf(stored)?.state).toBe('passed')
  })

  it('묻는 사이에 새로 올리면 앞 커밋의 결과를 적지 않는다', async () => {
    const { chats, stored, answers, submit } = await open()
    await submit()
    stored.ciSince = '2026-12-23T00:00:00.000Z'
    answers.now = PASSED
    answers.during = async () => { answers.during = undefined; await submit() }
    await chats.tickCi()
    expect(checksOf(stored)?.state).toBe('pending')
  })

  it('합친 대화에는 없고, 합치지 않고 닫은 PR은 줄을 거둔다. 막 올린 PR이 목록에 아직 없으면 기다린다', async () => {
    const { chats, stored, answers, submit } = await open()
    await submit()
    answers.now = { checks: [], done: false, ok: false }
    await chats.tickCi()
    expect(checksOf(stored)?.state).toBe('pending')
    stored.ciSince = new Date(Date.now() - NO_PR_MS - 1000).toISOString()
    await chats.tickCi()
    expect(checksOf(stored)).toBeUndefined()
    expect(checksOf({ ...stored, ci: 'passed', merged: 'abc' })).toBeUndefined()
    expect(checksOf({ ...stored, ci: 'pending', archived: true })).toBeUndefined()
  })
})

// 하던 앱 고치기 대화를 클라우드로 올리기 (명세 167): 멈춤 · 정리 · 올리기 · 돌아오기 · 그만두기. 실제 클라우드와 GitHub은 부르지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_RID, type ChatItem } from '@rw/core/contract/agentChats'
import { LiftChats } from './agentLift.js'
import type { AgentRunner } from './agentRun.js'
import type { LiftAsk } from './appLift.js'
import { sampleAppWork, type AppWork } from './appWorktree.js'
import { CloudLink, type CloudPr } from './cloudLink.js'

const NOTE = '## 진행\n- 한 일: 표를 고쳤다\n- 다음: 시험을 더한다\n- 물어볼 것: 없음\n\n## 이어서 할 일\n- 시험'
const START = { answer: 'start', kind: 'claude' } as const

describe('하던 대화를 클라우드로 올리기', () => {
  let dir: string, prompts: string[], free: (() => void)[], lifts: LiftAsk[], backs: string[], fail: string | undefined, backFail: string | undefined, note: string, pr: CloudPr | undefined, gate: Promise<void> | undefined
  const runner: AgentRunner = async function* (input) {
    prompts.push(input.prompt)
    yield { type: 'session', id: 's1' }
    if (input.prompt.includes('[hold]')) await new Promise<void>((r) => { free.push(r); input.signal.addEventListener('abort', () => r()) })
    if (input.signal.aborted) return
    yield { type: 'text', text: input.prompt.includes('moving this conversation to a cloud agent') ? note : 'ok' }
    yield { type: 'result', ok: true }
  }
  const make = (limit = 3) => {
    const base = sampleAppWork(path.join(dir, 'wt'))
    const app: AppWork = {
      ...base,
      async lift(_d, _b, o) { lifts.push(o); await gate; if (fail) throw new Error(fail); return { number: 7, url: 'https://github.com/o/r/pull/7', head: 'h0' } },
      async takeBack(d) { if (backFail) throw new Error(backFail); backs.push(d) },
    }
    const chats = new LiftChats({ dir: path.join(dir, 'chats'), runner, limit, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app })
    chats.clouds = new CloudLink({
      configDir: dir, root: path.join(dir, 'app'), platform: 'darwin', cli: () => '/bin/claude',
      accounts: { state: () => ({ accounts: [{ id: 'default', login: true }] }), env: () => ({}) }, say: async () => JSON.stringify({ ok: true, session_id: 'session_1' }),
    })
    chats.cloudPr = async () => pr
    chats.privateNames = () => ['sample-project']
    return chats
  }
  const PR = (o: Partial<CloudPr> = {}): CloudPr => ({ number: 7, url: 'https://github.com/o/r/pull/7', body: NOTE, head: 'h0', state: 'OPEN', ci: 'passed', failed: [], draft: true, ...o })
  const errors = (items: ChatItem[]) => items.flatMap((i) => (i.kind === 'error' ? [i.text] : []))
  const open = async (chats: LiftChats, text = '표를 고쳐 줘') => {
    const { id } = chats.create({ rid: APP_RID, text }, { typed: true })
    await vi.waitFor(() => expect(text.includes('[hold]') ? free.length : chats.get(id).state === 'idle' ? 1 : 0).toBeGreaterThan(0))
    return id
  }
  const enter = (chats: LiftChats, id: string) => vi.waitFor(() => expect(chats.get(id).cloud?.state).toBe('enter'))
  const raised = async (chats = make()) => { const id = await open(chats); await chats.cloudCard(id, START); await enter(chats, id); return { chats, id } }

  beforeEach(() => { dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-lift-')); prompts = []; free = []; lifts = []; backs = []; fail = backFail = pr = gate = undefined; note = NOTE })
  afterEach(() => { for (const f of free) f(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('도는 차례를 멈추고, 정리한 글을 초안 PR로 올린 뒤에만 Enter를 기다린다. 동시 실행 수에 들지 않는다 (C1 · C3 · C9)', async () => {
    const chats = make(), id = await open(chats, '[hold] 표를 고쳐 줘')
    chats.send(id, { text: '색도 바꿔 줘', typed: true })
    await chats.cloudCard(id, START)
    expect(chats.get(id).cloud?.state).toBe('tidy')
    await enter(chats, id)
    expect(prompts).toHaveLength(2)
    expect(lifts).toHaveLength(1)
    expect(lifts[0]!.body).toBe(NOTE)
    const c = chats.get(id), stored = chats['chats'].get(id)!
    expect(c).toMatchObject({ state: 'idle', pr: { number: 7 }, cloud: { news: { done: '표를 고쳤다', next: '시험을 더한다' } } })
    expect(stored.worktree).toBeUndefined()
    expect(chats.loadNow().live).toBe(0)
    const { text } = chats.cloudSend(id), branch = stored.cloudRun!.branch
    expect(text).toContain(`git checkout -B ${branch} FETCH_HEAD`)
    expect(text).toContain('#7')
    expect(text).not.toContain('made from origin/main')
    expect(text).not.toContain('push an empty commit')
    expect(text).toContain('표를 고쳐 줘')
    expect(text).toContain('색도 바꿔 줘')
    expect(text).not.toContain('한 일과 남은 일을 정리합니다')
  })

  it('공개 명세에 물음의 원문이 있으면 app_submit도 클라우드로 올리기도 하지 않는다 (specAskGuard.ts)', async () => {
    const chats = make(), id = await open(chats), submit = vi.spyOn(chats['deps'].app!, 'submit')
    chats.specTalks = { ask: () => ({ line: '', shared: true }), entry: () => undefined }
    const file = path.join(chats['chats'].get(id)!.worktree!, '.agents/specs/200-x.md')
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, '# 200 보기\n\n**정할 것.**\n- Q1. 무엇으로 할까요?\n')
    await expect(chats.appSubmit(id, { title: '보기', body: '' })).rejects.toThrow('spec_ask')
    await chats.cloudCard(id, START)
    await vi.waitFor(() => expect(errors(chats.get(id).items).join()).toContain('spec_ask'))
    expect([submit.mock.calls.length, lifts.length]).toEqual([0, 0])
    fs.rmSync(file); await chats.appSubmit(id, { title: '보기', body: '' })
    expect(submit).toHaveBeenCalledTimes(1)
  })

  it('자리가 다 찼어도 정리하는 차례는 줄 서지 않는다. 돈 적이 있고 지금 줄 선 대화도 올린다', async () => {
    const chats = make(1), a = await open(chats, '[hold] 첫째'), b = chats.create({ rid: APP_RID, text: '[hold] 둘째' }, { typed: true }).id
    await chats.cloudCard(a, START)
    await enter(chats, a)
    await vi.waitFor(() => expect(free).toHaveLength(2))
    free[1]!()
    await vi.waitFor(() => expect(chats.get(b).state).toBe('idle'))
    const d = chats.create({ rid: APP_RID, text: '[hold] 셋째' }, { typed: true }).id
    await vi.waitFor(() => expect(free).toHaveLength(3))
    chats.send(b, { text: '더 고쳐 줘', typed: true })
    await chats.cloudCard(b, START)
    await enter(chats, b)
    expect(chats.get(d).state).toBe('running')
    expect(chats.cloudSend(b).text).toContain('더 고쳐 줘')
  })

  it('쉬는 대화도 올린다. Enter 전에는 우리가 올린 초안을 클라우드의 결과로 보지 않는다', async () => {
    const { chats, id } = await raised()
    pr = PR()
    await chats.tickCloud()
    expect(chats.get(id).cloud?.state).toBe('enter')
    chats.cloudOpened(id, 'session_1')
    await chats.tickCloud()
    expect(chats.get(id).cloud).toMatchObject({ state: 'working', news: { done: '표를 고쳤다' } })
  })

  it('정리하지 못했거나 올리지 못하면 대화와 작업 폴더가 그대로 남고 까닭을 적는다 (C2 · C9)', async () => {
    const chats = make(), a = await open(chats)
    note = '정리하지 않았습니다'
    await chats.cloudCard(a, START)
    await vi.waitFor(() => expect(errors(chats.get(a).items)[0]).toContain('정리하지 못했습니다'))
    expect(lifts).toEqual([])
    note = NOTE; fail = 'GitHub 오류'
    await chats.cloudCard(a, START)
    await vi.waitFor(() => expect(errors(chats.get(a).items)[1]).toContain('GitHub 오류'))
    expect(chats.get(a).cloud).toBeUndefined()
    expect(chats['chats'].get(a)!.worktree).toBeTruthy()
    chats.send(a, { text: '계속', typed: true })
    await vi.waitFor(() => expect(prompts.at(-1)).toContain('계속'))
  })

  it('개인정보가 든 글이면 멈추지도 않고 거절한다. 코드와 정리한 글을 보는 함수도 같은 것이다 (C4)', async () => {
    const chats = make(), id = await open(chats, 'name@corp.kr 을 고쳐')
    await expect(chats.cloudCard(id, START)).rejects.toMatchObject({ status: 400 })
    expect(chats.get(id).cloud).toBeUndefined()
    const ok = await raised(chats)
    expect(lifts[0]!.found('Sample-Project')).toBeTruthy()
    expect(lifts[0]!.found('표')).toBeUndefined()
    expect(ok.id).toBeTruthy()
  })

  it('Enter 전에 「이 컴퓨터에서 하기」를 누르면 같은 폴더와 세션에서 이어 하고, 보낼 글은 지운다 (C5)', async () => {
    const { chats, id } = await raised(), home = chats['chats'].get(id)!.cloudRun!.lift!.home!
    await chats.cloudCard(id, { answer: 'here' })
    await vi.waitFor(() => expect(prompts.at(-1)).toContain('changed their mind'))
    expect(chats['chats'].get(id)).toMatchObject({ ...home, sessionId: 's1' })
    expect(chats.get(id).cloud).toBeUndefined()
    expect(chats.get(id).items.filter((i) => i.kind === 'user')[0]).toMatchObject({ text: '표를 고쳐 줘' })
    expect(() => chats.cloudSend(id)).toThrow()
  })

  it('정리하거나 올리는 중에 그만두면 클라우드로 넘어가지 않고, 그 사이 말은 받지 않는다', async () => {
    let go = () => {}
    gate = new Promise<void>((r) => { go = r })
    const chats = make(), id = await open(chats)
    await chats.cloudCard(id, START)
    expect(() => chats.send(id, { text: '더', typed: true })).toThrow('정리하는 중')
    await vi.waitFor(() => expect(lifts).toHaveLength(1))
    expect(() => chats.remove(id)).toThrow()
    await chats.cloudCard(id, { answer: 'here' })
    // 커밋하고 올리는 사이에는 폴더를 고칠 차례를 열지 않는다
    expect(() => chats.send(id, { text: '더', typed: true })).toThrow('정리하는 중')
    go()
    await vi.waitFor(() => expect(chats.get(id).pr?.number).toBe(7))
    expect(chats.get(id).cloud).toBeUndefined()
    expect(chats['chats'].get(id)!.worktree).toBeTruthy()
  })

  it('돌아온 커밋은 있던 폴더로 받아 확인하는 차례를 연다. 받지 못하면 그대로 두고 알린다 (C6)', async () => {
    const { chats, id } = await raised(), home = chats['chats'].get(id)!.cloudRun!.lift!.home!
    chats.cloudOpened(id, 'session_1')
    pr = PR({ head: 'h1', draft: false, body: '끝' })
    await chats.tickCloud()
    expect(chats.get(id).cloud?.state).toBe('ready')
    backFail = '빨리 감기로 받을 수 없습니다'
    await expect(chats.cloudCard(id, { answer: 'check' })).rejects.toThrow('빨리 감기')
    expect(chats.get(id).cloud?.state).toBe('ready')
    backFail = undefined
    await chats.cloudCard(id, { answer: 'check' })
    expect(backs).toEqual([home.worktree])
    expect(chats['chats'].get(id)).toMatchObject({ ...home, cloud: { state: 'local' } })
    await vi.waitFor(() => expect(prompts.at(-1)).toContain('Check and merge'))
  })

  it('결과를 받지 않으면 폴더와 PR이 대화로 돌아오고, 다음 말에 한 번 알린다. 닫힌 PR도 폴더는 돌아온다', async () => {
    const { chats, id } = await raised()
    chats.cloudOpened(id, 'session_1')
    await chats.cloudCard(id, { answer: 'drop' })
    expect(chats['chats'].get(id)).toMatchObject({ pr: { number: 7 }, worktree: expect.any(String) })
    chats.send(id, { text: '여기서 하자', typed: true })
    await vi.waitFor(() => expect(prompts.at(-1)).toContain('chose not to use its result'))
    const b = await raised(chats)
    pr = PR({ state: 'CLOSED', head: 'h1' })
    await chats.tickCloud()
    expect(chats['chats'].get(b.id)).toMatchObject({ cloud: { state: 'dropped' }, worktree: expect.any(String) })
    expect(chats.get(b.id).pr).toBeUndefined()
  })

  it('정리하는 사이에 앱이 꺼졌으면 올리지 않은 것으로 읽고, Enter를 기다리던 것은 그대로다', async () => {
    const { chats, id } = await raised(), c = chats['chats'].get(id)!
    expect(make().get(id).cloud?.state).toBe('enter')
    Object.assign(c.cloud!, { state: 'tidy' }); Object.assign(c, c.cloudRun!.lift!.home); c.cloudRun = { branch: c.branch!, lift: { step: 'write' } }
    chats['write'](c)
    expect(make().get(id).cloud).toBeUndefined()
  })

  it('피드백 · 다른 대화가 연 대화 · 이어받은 대화 · 연구 대화는 올리지 않는다 (C7)', async () => {
    const chats = make(), id = await open(chats), c = chats['chats'].get(id)!
    for (const o of [{ feedback: 'f1' }, { parent: 'p1' }, { taken: true }, { asked: { from: 'x' } }, { screen: true }, { rid: 'r1' }, { scope: { kind: 'app', app: 'other' } }]) {
      const was = { ...c }
      Object.assign(c, o)
      await expect(chats.cloudCard(id, START), JSON.stringify(o)).rejects.toMatchObject({ status: 409 })
      for (const k of Object.keys(o)) Reflect.deleteProperty(c, k)
      Object.assign(c, was)
    }
    expect(prompts).toHaveLength(1)
  })
})

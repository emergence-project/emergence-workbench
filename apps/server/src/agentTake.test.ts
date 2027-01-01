// 명세를 맡은 대화 열기와 누가 맡았는지 (명세 133 PR 4, C30 · C38 · C47의 서버 몫). 작업 폴더와 초안 PR은 appTake.test.ts
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import Fastify from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { SHARE_ROOT } from './agentShare.js'
import { claimTitle, type TakeChats } from './agentTake.js'
import type { OpenAsk, OpenPr } from './appTake.js'
import { registerAppSpecs } from './routes/appSpecs.js'
import { appBranch, sampleAppWork, type AppWork } from './appWorktree.js'

const SPEC = '.agents/specs/133-dev-docs-screen.md', TEXT = '# 133 앱 문서 화면\n'
const DAY = 86_400_000
const pr = (o: Partial<OpenPr> & { number: number; branch: string }): OpenPr => ({ title: `PR ${o.number}`, url: `https://x/pull/${o.number}`, draft: true, created: new Date().toISOString(), updated: new Date().toISOString(), files: [], ...o })

describe('명세 맡기', () => {
  let work: AppWork, dir: string, chats: CentralChats, prs: OpenPr[], opened: { id: string; o: OpenAsk; title: string }[], seen: RunInput[], submitted: string[], ghDown: boolean, openFails: boolean
  const made: CentralChats[] = []
  const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> { seen.push(input); yield { type: 'session', id: 's' }; yield { type: 'text', text: '끝' }; yield { type: 'result', ok: true } }
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-taking-')); prs = []; opened = []; seen = []; submitted = []; ghDown = false; openFails = false
    const base = sampleAppWork(path.join(dir, 'work'))
    const app: AppWork = {
      ...base,
      async prepare(id) { const r = await base.prepare(id); return { ...r, branch: opened.find((x) => x.id === id)?.o.branch ?? r.branch } },
      async open(id, o, use) {
        if (openFails) throw new Error('GitHub did not open the draft pull request')
        const branch = o.branch ?? appBranch(id), had = prs.find((p) => p.branch === branch), at = await base.prepare(id)
        fs.mkdirSync(path.join(at.dir, '.agents/specs'), { recursive: true }); fs.writeFileSync(path.join(at.dir, SPEC), TEXT)
        const title = had ? had.title : o.claim!.title(TEXT)
        opened.push({ id, o, title })
        const it = had ?? pr({ number: 40 + prs.length, branch, title, link: o.claim!.link })
        const r = await use({ dir: at.dir, branch, pr: { number: it.number, url: it.url } })
        if (!had) prs.push(it)
        return r
      },
      async openPrs() { if (ghDown) throw Object.assign(new Error('x'), { stderr: 'HTTP 502: bad gateway\nmore' }); return prs },
      async submit(_d, _b, o) { submitted.push(o.body); return { number: prs[0]?.number ?? 40, url: 'https://x/pull/40', created: false } },
    }
    work = app
    chats = new CentralChats({ dir: path.join(dir, 'chats'), runner, limit: 8, app, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS })
    made.push(chats)
  })
  afterEach(() => { for (const c of made.splice(0)) c.stopAll(); fs.rmSync(dir, { recursive: true, force: true }) })
  const idle = (id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  /** 다음에 GitHub을 새로 읽게 */
  const claims = async () => { Reflect.set(chats, 'prsTried', -Infinity); return chats.specClaims() }

  it('맡으면 초안 PR의 대화가 열린다: 첫 말에 출처가 붙고, 첫 작업이 명세와 PR에 이어져 있다', async () => {
    const r = await chats.takeSpec({ spec: SPEC, unit: 'PR 4' })
    expect(r.opened).toBe(true)
    await idle(r.chat.id)
    expect(opened).toEqual([expect.objectContaining({ id: r.chat.id, title: '앱 문서 화면 (명세 133 PR 4)' })])
    const c = chats.get(r.chat.id)
    expect(c).toMatchObject({ rid: '_app', branch: appBranch(c.id), pr: { number: 40 }, spec: SPEC, title: '앱 문서 화면 (명세 133 PR 4)' })
    expect(c.items[0]).toMatchObject({ kind: 'user', text: `이 명세를 맡아 주세요: ${SPEC} · PR 4` })
    expect(JSON.stringify(seen[0])).toContain('You took this spec: ' + SPEC + ' · PR 4')
    // 첫 말은 이미 정리돼 있다. 남은 하나는 에이전트가 확인하지 않고 끝낸 차례다
    expect(chats.board(c.id).work).toMatchObject({ stale: 1, turns: 1, loose: [], rows: [{ id: 'w1', stage: 'doing', spec: SPEC, pr: { number: 40 }, sourced: true, said: [{ text: `이 명세를 맡아 주세요: ${SPEC} · PR 4` }] }] })
    expect((await claims()).claims).toEqual([expect.objectContaining({ spec: SPEC, unit: 'PR 4', by: 'line', pr: 40, draft: true, empty: true, stalled: false, holder: expect.objectContaining({ kind: 'chat', id: c.id, live: false }) })])
  })

  it('같은 단위는 새로 맡기지 않고 그 대화를 준다 (동시에 눌러도). 단위가 다르면 함께 맡는다', async () => {
    const [a, b] = await Promise.all([chats.takeSpec({ spec: SPEC, unit: 'PR 4' }), chats.takeSpec({ spec: SPEC, unit: 'PR 4' })])
    expect([a.opened, b.opened]).toEqual([true, false])
    expect(b.chat.id).toBe(a.chat.id)
    // archive로 옮겨도 같은 명세다. 방금 연 PR이 GitHub 목록에 아직 없어도 다시 열지 않는다
    prs = []
    expect((await chats.takeSpec({ spec: SPEC.replace('specs/', 'specs/archive/'), unit: 'PR 4' })).chat.id).toBe(a.chat.id)
    expect((await chats.takeSpec({ spec: SPEC, unit: 'PR 5' })).opened).toBe(true)
    expect(opened).toHaveLength(2)
  })

  it('앱 밖이 맡은 것은 「앱 밖」으로 보이고 사흘 멈추면 stalled다. 새로 맡기지 않고, 이어받으면 새 PR 없이 그 브랜치에서 연다', async () => {
    prs = [pr({ number: 7, branch: 'codex/docs', title: '앱 문서', link: { spec: SPEC, unit: 'PR 4' }, files: ['a.ts'] })]
    expect((await claims()).claims).toEqual([expect.objectContaining({ holder: { kind: 'outside' }, stalled: false, empty: false })])
    await expect(chats.takeSpec({ spec: SPEC, branch: 'codex/docs' })).rejects.toThrow(/앱 밖의 에이전트가 일하고 있어/)
    expect(opened).toEqual([])
    prs[0]!.updated = new Date(Date.now() - 3 * DAY - 1000).toISOString()
    expect((await claims()).claims[0]).toMatchObject({ stalled: true })
    await expect(chats.takeSpec({ spec: SPEC, unit: 'PR 4' })).rejects.toThrow(/이미 PR #7이 맡고 있습니다/)
    // 명세의 조각 id(「4」)만 보내도 PR의 `명세:` 줄(「PR 4」)과 같은 조각으로 본다
    await expect(chats.takeSpec({ spec: SPEC, unit: '4' })).rejects.toThrow(/이미 PR #7이 맡고 있습니다/)
    await expect(chats.takeSpec({ spec: '.agents/specs/9-x.md', branch: 'codex/docs' })).rejects.toThrow(/다른 단위를 맡았습니다/)
    const r = await chats.takeSpec({ spec: SPEC, branch: 'codex/docs' })
    await idle(r.chat.id)
    expect(prs).toHaveLength(1)
    expect(chats.get(r.chat.id)).toMatchObject({ branch: 'codex/docs', pr: { number: 7 }, title: '앱 문서', spec: SPEC })
    expect(JSON.stringify(seen[0])).toContain("You continue another agent's work on branch codex/docs and its pull request #7")
    expect((await claims()).claims[0]).toMatchObject({ holder: { kind: 'chat', id: r.chat.id } })
    // 다시 이어받으면 그 대화
    expect(await chats.takeSpec({ spec: SPEC, branch: 'codex/docs' })).toMatchObject({ opened: false, chat: { id: r.chat.id } })
  })

  it('다른 컴퓨터의 대화가 맡은 브랜치는 멈춘 뒤에만 이어받는다', async () => {
    const r = await chats.takeSpec({ spec: SPEC, unit: 'PR 4' })
    await idle(r.chat.id)
    const share = path.join(dir, 'share'), file = (await chats.sharedFiles())[r.chat.id]!
    chats.remove(r.chat.id)
    fs.mkdirSync(path.join(share, SHARE_ROOT, 'other-mac'), { recursive: true }); fs.writeFileSync(path.join(share, SHARE_ROOT, 'other-mac', `${r.chat.id}.json`), file)
    chats.shareDir = share
    const branch = appBranch(r.chat.id)
    expect((await claims()).claims[0]).toMatchObject({ holder: { kind: 'chat', id: r.chat.id, machine: 'other-mac', live: false } })
    await expect(chats.takeSpec({ spec: SPEC, branch })).rejects.toThrow(/다른 컴퓨터\(other-mac\)/)
    prs[0]!.updated = new Date(Date.now() - 4 * DAY).toISOString()
    expect((await chats.takeSpec({ spec: SPEC, branch })).opened).toBe(true)
  })

  it('명세 줄이 없는 PR은 고친 명세 파일로 잇는다. 여러 명세를 손본 PR은 잇지 않는다', async () => {
    const many = [1, 2, 3, 4].map((n) => `.agents/specs/${n}-x.md`)
    prs = [pr({ number: 7, branch: 'codex/a', files: [SPEC, 'a.ts', '.agents/specs/README.md'] }), pr({ number: 8, branch: 'codex/b', files: many })]
    expect((await claims()).claims).toEqual([expect.objectContaining({ pr: 7, spec: SPEC, by: 'files' })])
    // 단위를 모르는 옛 PR은 새로 맡는 것을 막지 않는다
    expect((await chats.takeSpec({ spec: SPEC, unit: 'PR 4' })).opened).toBe(true)
  })

  it('GitHub을 읽지 못하면 앞서 읽은 것과 까닭을 주고, 맡기지 않는다. PR이 열리지 않으면 대화도 없다', async () => {
    prs = [pr({ number: 7, branch: 'codex/docs', link: { spec: SPEC } })]
    const { at } = await claims()
    ghDown = true
    expect(await claims()).toMatchObject({ claims: [{ pr: 7 }], at, error: 'HTTP 502: bad gateway' })
    await expect(chats.takeSpec({ spec: SPEC, unit: 'PR 4' })).rejects.toMatchObject({ status: 503 })
    ghDown = false; openFails = true
    await expect(chats.takeSpec({ spec: SPEC, unit: 'PR 4' })).rejects.toThrow(/did not open/)
    expect(chats.list()).toEqual([])
  })

  it('올릴 때 설명에 명세 줄이 없으면 맡은 명세로 채운다. 에이전트가 적은 줄은 그대로 둔다', async () => {
    const c = chats.create({ rid: '_app', text: '고쳐 줘', source: { spec: SPEC } })
    await idle(c.id)
    await chats.appSubmit(c.id, { title: 'x', body: '바꾼 것' })
    await chats.appSubmit(c.id, { title: 'x', body: `명세: ${SPEC} · PR 9` })
    const plain = chats.create({ rid: '_app', text: '다른 일' })
    await idle(plain.id)
    await chats.appSubmit(plain.id, { title: 'x', body: '바꾼 것' })
    expect(submitted).toEqual([`명세: ${SPEC}\n\n바꾼 것`, `명세: ${SPEC} · PR 9`, '바꾼 것'])
  })

  it('할 일 · 피드백에서 시작한 대화도 첫 작업에 출처가 있다', async () => {
    const c = chats.create({ rid: '_app', text: '이 할 일을 해 줘', source: { todo: '표의 열을 맞춘다' } })
    await idle(c.id)
    expect(chats.board(c.id).work).toMatchObject({ loose: [], rows: [{ title: '표의 열을 맞춘다', todo: '표의 열을 맞춘다', sourced: true }] })
    expect(JSON.stringify(seen[0])).toContain('This work started from: to-do \\"표의 열을 맞춘다\\"')
    expect(chats.get(c.id).spec).toBeUndefined()
  })

  it('맡은 PR도 마지막 커밋의 CI가 끝나 초록일 때만 합치기까지 간다', async () => {
    const r = await chats.takeSpec({ spec: SPEC, unit: 'PR 4' })
    await idle(r.chat.id)
    const merge = vi.fn(async () => ({ number: 40, sha: 'f'.repeat(40) }))
    work.merge = merge
    work.checks = async () => ({ pr: 40, checks: [], done: false, ok: false })
    await expect(chats.appMerge(r.chat.id)).rejects.toThrow(/CI가 아직 끝나지 않았습니다/)
    work.checks = async () => ({ pr: 40, checks: [], done: true, ok: false })
    await expect(chats.appMerge(r.chat.id)).rejects.toThrow(/CI가 실패해 합치지 않습니다/)
    expect(merge).not.toHaveBeenCalled()
  })

  it('제목: 번호를 떼고, 제목이 없으면 파일 이름으로', () => {
    expect(claimTitle({ spec: SPEC }, TEXT)).toBe('앱 문서 화면 (명세 133)')
    expect(claimTitle({ spec: '.agents/specs/x.md', unit: 'PR 1' }, '')).toBe('x (명세 PR 1)')
  })
})

describe('길', () => {
  it('다른 컴퓨터로 넘기는 문(chatPlace)이 없어도 이 길이 스스로 에이전트를 거절한다', async () => {
    const takeSpec = vi.fn(), app = Fastify()
    registerAppSpecs(app, { takeSpec, specClaims: vi.fn() } as unknown as TakeChats)
    try {
      const r = await app.inject({ method: 'POST', url: '/api/agent-work/specs/take', payload: { spec: SPEC }, headers: { 'x-rw-agent': 'claude-code' } })
      expect(r.json()).toMatchObject({ message: expect.stringContaining('명세를 맡기는 것은 사용자만') })
      expect(takeSpec).not.toHaveBeenCalled()
    } finally { await app.close() }
  })

  it('맡기는 것은 화면의 사용자만 한다. 모르는 경로는 받지 않는다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-take-route-'))
    const runner: AgentRunner = async function* (): AsyncIterable<RunEvent> { yield { type: 'result', ok: true } }
    const app = buildApp({ configDir: dir, agentRunner: runner, agentApp: sampleAppWork(path.join(dir, 'agent-worktrees')) })
    try {
      const take = (payload: object, headers?: Record<string, string>) => app.inject({ method: 'POST', url: '/api/agent-work/specs/take', payload, ...(headers && { headers }) })
      expect((await app.inject({ url: '/api/agent-work/specs' })).json()).toMatchObject({ claims: [], error: null })
      expect((await take({ spec: SPEC }, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
      for (const spec of ['.agents/rules/working.md', '../x.md', '.agents/specs/README.md']) expect((await take({ spec })).statusCode, spec).toBe(400)
      const r = await take({ spec: SPEC, unit: 'PR 4' })
      expect(r.statusCode).toBe(200)
      expect(r.json()).toMatchObject({ opened: true, chat: { rid: '_app', pr: { number: 234 }, spec: SPEC } })
    } finally { await app.close(); fs.rmSync(dir, { recursive: true, force: true }) }
  })
})

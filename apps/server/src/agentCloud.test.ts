// 앱 고치기 대화를 클라우드에서 (명세 154): 보내기 · 줄에서 옮기기 · 결과 받기 · 확인하고 합치기 · 누가 누를 수 있나. 실제 클라우드와 GitHub은 부르지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_RID, type ChatItem } from '@rw/core/contract/agentChats'
import { CloudChats } from './agentCloud.js'
import type { AgentRunner } from './agentRun.js'
import { buildApp } from './app.js'
import { sampleAppWork, type AppWork } from './appWorktree.js'
import { CloudLink, type CloudPr } from './cloudLink.js'
import { newsOf, withoutNews } from './cloudNews.js'

const MIN = 60_000

describe('클라우드에 맡긴 대화', () => {
  let dir: string, login: boolean, said: string[][], prompts: { prompt: string; cwd: string }[], pr: CloudPr | undefined, asked: string[], free: (() => void)[]
  /** 터미널의 명령이 읽을 글들 */
  const waiting = () => { const at = path.join(dir, 'cloud-send'); return fs.existsSync(at) ? fs.readdirSync(at).map((f) => fs.readFileSync(path.join(at, f), 'utf8')) : [] }
  const runner: AgentRunner = async function* (input) {
    prompts.push({ prompt: input.prompt, cwd: input.cwd })
    yield { type: 'session', id: `s${prompts.length}` }
    if (input.prompt.includes('[hold]')) await new Promise<void>((r) => { free.push(r); input.signal.addEventListener('abort', () => r()) })
    yield { type: 'text', text: 'ok' }
    yield { type: 'result', ok: true }
  }
  const make = (o: { limit?: number } = {}) => {
    const link = new CloudLink({
      configDir: dir, root: path.join(dir, 'app'), platform: 'darwin', cli: () => '/bin/claude',
      accounts: { state: () => ({ accounts: [{ id: 'default', login }] }), env: () => ({}) },
      say: async (_f, args) => { said.push(args); return JSON.stringify({ ok: true, session_id: 'session_1' }) },
    })
    // 이어받은 브랜치를 기억한다 (appWorktree.ts prepare의 takenRecord처럼)
    const base = sampleAppWork(path.join(dir, 'wt')), taken = new Map<string, string>()
    const app: AppWork = {
      ...base,
      async prepare(id) { const at = await base.prepare(id); return { ...at, branch: taken.get(id) ?? at.branch } },
      async open(id, ask, use) { if (ask.branch) taken.set(id, ask.branch); return use(await app.prepare(id)) },
    }
    const chats = new CloudChats({ dir: path.join(dir, 'chats'), runner, limit: o.limit ?? 3, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app })
    chats.clouds = link
    chats.cloudPr = async (b) => { asked.push(b); return pr }
    chats.privateNames = () => ['sample-project']
    return { chats }
  }
  const put = (text = '머리줄을 고쳐 줘') => {
    const { chats } = make()
    return { chats, id: chats.create({ rid: APP_RID, text, cloud: 'claude' }, { typed: true }).id }
  }
  /** 사용자가 Enter를 눌러 클라우드 대화가 열린 뒤 */
  const start = () => {
    const x = put()
    x.chats.cloudOpened(x.id, 'session_1')
    return x
  }
  const texts = (items: ChatItem[]) => items.flatMap((i) => (i.kind === 'text' || i.kind === 'error' ? [i.text] : []))
  const PR = (o: Partial<CloudPr> = {}): CloudPr => ({ number: 7, url: 'https://github.com/o/r/pull/7', body: '무엇을 고쳤나', head: 'h1', state: 'OPEN', ci: 'passed', failed: [], ...o })

  beforeEach(() => { dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-cloud-chat-')); login = true; said = []; prompts = []; asked = []; free = []; pr = undefined })
  afterEach(() => { for (const f of free) f(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('글과 정해 둔 지시만 보내고, 이 컴퓨터의 에이전트 · 자리 · 작업 폴더는 쓰지 않는다', async () => {
    const { chats, id } = put()
    expect(chats.get(id)).toMatchObject({ state: 'idle', cloud: { kind: 'claude', state: 'enter' } })
    const { command, text } = chats.cloudSend(id)
    expect(command).toContain(`cloud-send/${id}.txt`)
    expect(text).toContain('머리줄을 고쳐 줘')
    expect(text).toContain(`claude/cloud-${id}`)
    expect(text).not.toContain(os.homedir())
    expect(waiting()).toEqual([text])
    chats.cloudOpened(id, 'session_1')
    const c = chats.get(id)
    expect(c).toMatchObject({ state: 'idle', cloud: { kind: 'claude', state: 'working', url: 'https://claude.ai/code/session_1' } })
    // 지난 명령을 다시 돌려도 보낼 글이 없다
    expect(waiting()).toEqual([])
    expect(() => chats.cloudSend(id)).toThrow()
    expect(prompts).toEqual([])
    expect(chats.loadNow().live).toBe(0)
    expect(fs.existsSync(path.join(dir, 'wt'))).toBe(false)
    expect(c.items.filter((i) => i.kind === 'user')).toHaveLength(1)
  })

  it('로그인이 없거나, 보내면 안 되는 글 · 첨부 · 다른 프로젝트면 보내지 않고 대화도 만들지 않는다', () => {
    const { chats } = make()
    const add = (o: object) => () => chats.create({ rid: APP_RID, text: '고쳐 줘', cloud: 'claude', ...o }, { typed: true })
    login = false
    expect(add({})).toThrow()
    login = true
    for (const o of [{ text: 'name@example.com 을 고쳐' }, { text: 'Sample-Project 노트' }, { cloud: 'codex' as const }, { rid: 'r1' }, { scope: { kind: 'app', app: 'other' } }, { source: { todo: '할 일' } }, { attach: [{ kind: 'file', ref: 'a.ts', label: 'a.ts' }] }]) expect(add(o)).toThrow()
    expect(chats.list()).toEqual([])
    expect(waiting()).toEqual([])
  })

  it('Enter를 누르기 전에 이 컴퓨터에서 하기를 고르면, 쓴 글 그대로 첫 차례로 시작하고 보낼 글은 지운다', async () => {
    const { chats, id } = put()
    await chats.cloudCard(id, { answer: 'here' })
    await vi.waitFor(() => expect(prompts).toHaveLength(1))
    expect(prompts[0]!.prompt).toContain('머리줄을 고쳐 줘')
    expect(prompts[0]!.prompt).not.toContain('cloud')
    expect(chats.get(id).cloud).toBeUndefined()
    expect(chats.get(id).items.filter((i) => i.kind === 'user')).toHaveLength(1)
    expect(waiting()).toEqual([])
    // 늦게 읽힌 주소는 붙이지 않는다
    chats.cloudOpened(id, 'session_1')
    expect(chats.get(id).cloud).toBeUndefined()
    const opened = start()
    await expect(opened.chats.cloudCard(opened.id, { answer: 'here' })).rejects.toMatchObject({ status: 409 })
  })

  it('Enter를 기다리는 동안 앱을 다시 켜도 명령이 남고, 이어 말하기는 받지 않는다. 지우면 보낼 글도 지운다', () => {
    const { id } = put(), { chats } = make()
    expect(chats.get(id).cloud?.state).toBe('enter')
    expect(chats.cloudSend(id).text).toContain('머리줄을 고쳐 줘')
    expect(() => chats.send(id, Object.assign({ text: '더' }, { typed: true as const }))).toThrow('Enter')
    expect(said).toEqual([])
    chats.remove(id)
    expect(waiting()).toEqual([])
  })

  it('앱이 대화 주소를 읽지 못했어도 PR이 오면 결과로 받고, 보낼 글을 지운다', async () => {
    const { chats, id } = put()
    pr = PR()
    await chats.tickCloud()
    expect(chats.get(id)).toMatchObject({ cloud: { state: 'ready' }, pr: { number: 7 } })
    expect(waiting()).toEqual([])
  })

  it('앞 판의 상태로 저장된 대화는 결과를 받지 않는 것으로 읽는다', () => {
    const { chats, id } = put(), c = chats['chats'].get(id)!
    Object.assign(c.cloud!, { state: 'sending' })
    chats['write'](c)
    expect(make().chats.get(id).cloud?.state).toBe('dropped')
  })

  it('줄 선 대화를 옮기면 줄에서 빠지고, 자리가 나도 이 컴퓨터에서 돌지 않는다', async () => {
    const { chats } = make({ limit: 1 })
    const a = chats.create({ rid: APP_RID, text: '[hold] 첫째' }, { typed: true }).id
    const b = chats.create({ rid: APP_RID, text: '둘째 일' }, { typed: true }).id
    expect(chats.get(b).state).toBe('queued')
    await expect(chats.cloudCard(a, { answer: 'start', kind: 'claude' })).rejects.toThrow()
    await chats.cloudCard(b, { answer: 'start', kind: 'claude' })
    expect(chats.get(b).cloud?.state).toBe('enter')
    expect(waiting()).toEqual([expect.stringContaining('둘째 일')])
    await vi.waitFor(() => expect(free).toHaveLength(1))
    free[0]!()
    await vi.waitFor(() => expect(chats.get(a).state).toBe('idle'))
    chats.drain()
    expect(prompts).toHaveLength(1)
    expect(chats.get(b).items.some((i) => i.kind === 'user' && i.queued)).toBe(false)
  })

  it('브랜치나 PR이 있는 줄 선 대화는 옮기지 않는다', async () => {
    const { chats } = make({ limit: 1 })
    chats.create({ rid: APP_RID, text: '[hold] 첫째' }, { typed: true })
    for (const had of [{ branch: 'claude/app-1' }, { pr: { number: 3, url: 'https://github.com/o/r/pull/3' } }]) {
      const { id } = chats.create({ rid: APP_RID, text: '둘째 일' }, { typed: true })
      Object.assign(chats['chats'].get(id)!, had)
      await expect(chats.cloudCard(id, { answer: 'start', kind: 'claude' })).rejects.toMatchObject({ status: 409 })
      expect(chats.get(id)).toMatchObject({ state: 'queued', ...had })
      expect(chats.get(id).cloud).toBeUndefined()
    }
    expect(waiting()).toEqual([])
  })

  it.each([
    ['feedback', 'k1'], ['parent', 'central'], ['record', 'r1'], ['asked', { kind: 'meaning' }], ['screen', true], ['taken', true], ['entrust', { spec: '.agents/specs/1-x.md', unit: 'PR 1', run: '2026-12-27T00:00:00Z' }],
  ])('앱이나 중앙이 연 줄 선 대화는 옮기지 않는다: %s', async (field, value) => {
    const { chats } = make({ limit: 1 })
    chats.create({ rid: APP_RID, text: '[hold] 첫째' }, { typed: true })
    const { id } = chats.create({ rid: APP_RID, text: '둘째 일' }, { typed: true }), c = chats['chats'].get(id)!
    Object.assign(c, { [field]: value })
    await expect(chats.cloudCard(id, { answer: 'start', kind: 'claude' })).rejects.toThrow('이 대화는 클라우드로 옮길 수 없습니다')
    expect(c.state).toBe('queued')
    expect(waiting()).toEqual([])
    // 그 칸만 없으면 옮긴다: 막은 것이 그 칸이다
    Reflect.deleteProperty(c, field)
    await chats.cloudCard(id, { answer: 'start', kind: 'claude' })
    expect(waiting()).toHaveLength(1)
  })

  it.each([['passed', [], 'CI가 모두 통과했습니다.'], ['failed', ['test'], 'CI가 실패했습니다: test']] as const)('오래 걸려 CI가 끝나기 전에 알린 커밋은 끝난 결과를 한 번만 더 알린다: %s', async (ci, failed, said) => {
    const { chats, id } = start(), t0 = Date.now(), lines = () => texts(chats.get(id).items)
    pr = PR({ ci: 'pending' })
    await chats.tickCloud(t0)
    for (const m of [31, 32]) await chats.tickCloud(t0 + m * MIN)
    expect(chats.get(id).cloud?.state).toBe('ready')
    expect(lines().filter((x) => x.includes('CI는 아직 끝나지 않았습니다'))).toHaveLength(1)
    // 앱을 다시 켜도 이어 본다
    const { chats: again } = make(), after = () => texts(again.get(id).items)
    pr = PR({ ci, failed: [...failed] })
    for (const m of [40, 41]) await again.tickCloud(t0 + m * MIN)
    expect(after()).toHaveLength(2)
    expect(after()[1]).toBe(`PR [#7](https://github.com/o/r/pull/7): ${said}`)
    expect(again['chats'].get(id)).toMatchObject({ ci, cloud: { state: 'ready' } })
    // 그 뒤의 새 커밋은 전처럼 알린다
    pr = PR({ head: 'h2' })
    for (const m of [50, 51]) await again.tickCloud(t0 + m * MIN)
    expect(after()).toHaveLength(3)
    expect(after()[2]).toContain('새 커밋을 올렸습니다')
  })

  it('open 칸이 없는 저장된 기록은 그대로 읽고, 이미 알린 커밋을 다시 알리지 않는다', async () => {
    const { chats, id } = start(), t0 = Date.now()
    pr = PR()
    await chats.tickCloud(t0)
    const file = path.join(dir, 'chats', `${id}.json`)
    await vi.waitFor(() => expect(JSON.parse(fs.readFileSync(file, 'utf8')).cloudRun).toEqual({ branch: `claude/cloud-${id}`, session: 'session_1', head: 'h1', seen: new Date(t0).toISOString(), told: 'h1' }))
    const { chats: again } = make()
    await again.tickCloud(t0 + MIN)
    expect(texts(again.get(id).items)).toHaveLength(1)
  })

  it('CI가 끝난 PR을 한 번만 알리고, 새 커밋이 오면 다시 알린다', async () => {
    const { chats, id } = start(), t0 = Date.now()
    await chats.tickCloud(t0)
    expect(asked).toEqual([`claude/cloud-${id}`])
    pr = PR({ ci: 'pending' })
    await chats.tickCloud(t0 + MIN)
    expect(chats.get(id)).toMatchObject({ pr: { number: 7 }, cloud: { state: 'working' } })
    pr = PR()
    await chats.tickCloud(t0 + 2 * MIN)
    await chats.tickCloud(t0 + 3 * MIN)
    expect(chats.get(id).cloud?.state).toBe('ready')
    expect(texts(chats.get(id).items).filter((x) => x.includes('무엇을 고쳤나'))).toHaveLength(1)
    pr = PR({ head: 'h2', ci: 'pending' })
    await chats.tickCloud(t0 + 4 * MIN)
    expect(chats.get(id).cloud?.state).toBe('working')
    pr = PR({ head: 'h2', ci: 'failed', failed: ['test'] })
    await chats.tickCloud(t0 + 5 * MIN)
    expect(chats.get(id).cloud?.state).toBe('ready')
    expect(texts(chats.get(id).items).at(-1)).toContain('test')
  })

  describe('초안 PR로 오는 소식', () => {
    const news = (ask: string, more = '') => `## 진행\n\n- 한 일: 줄을 고쳤습니다.\n- 다음: 시험을 더합니다.\n- 물어볼 것: ${ask}\n${more}`
    const row = (chats: CloudChats, id: string) => chats.list().find((c) => c.id === id)!

    it('초안은 결과로 알리지 않고 소식만 보인다. 초안을 풀면 그때부터 CI를 기다려 결과로 알린다', async () => {
      const { chats, id } = start(), t0 = Date.now()
      pr = PR({ draft: true, body: news('없음') })
      for (const m of [0, 1, 40]) await chats.tickCloud(t0 + m * MIN)
      expect(chats.get(id)).toMatchObject({ pr: { number: 7 }, cloud: { state: 'working', news: { done: '줄을 고쳤습니다.', next: '시험을 더합니다.' } } })
      expect(chats.get(id).cloud?.news).not.toHaveProperty('ask')
      expect(texts(chats.get(id).items)).toEqual([])
      expect(row(chats, id).asks).toBeUndefined()
      pr = PR({ draft: false, ci: 'pending' })
      await chats.tickCloud(t0 + 41 * MIN)
      expect(chats.get(id).cloud).not.toHaveProperty('news')
      expect(texts(chats.get(id).items)).toEqual([])
      pr = PR({ draft: false })
      await chats.tickCloud(t0 + 42 * MIN)
      expect(chats.get(id).cloud?.state).toBe('ready')
      expect(texts(chats.get(id).items)).toHaveLength(1)
    })

    it('초안을 풀 수 없으면 「상태: 끝」을 결과로 받고, 진행 칸은 설명에서 뺀다', async () => {
      const { chats, id } = start()
      pr = PR({ draft: true, body: '## 진행\n- 상태: 끝\n\n이유: 줄이 잘렸다' })
      await chats.tickCloud()
      expect(chats.get(id).cloud?.state).toBe('ready')
      expect(texts(chats.get(id).items)[0]).toContain('이유: 줄이 잘렸다')
      expect(texts(chats.get(id).items)[0]).not.toContain('상태: 끝')
    })

    it('새 물음만 한 번 알리고, 답하면 PR의 글이 바뀔 때까지 다시 보이지 않는다', async () => {
      const { chats, id } = start(), asks = () => texts(chats.get(id).items).filter((x) => x.includes('묻습니다'))
      pr = PR({ draft: true, body: news('둘 중 무엇? ![x](https://example.com/a.png)') })
      for (const _ of [1, 2]) await chats.tickCloud()
      expect(asks()).toEqual(['Claude 클라우드가 묻습니다: 둘 중 무엇? !\\[x](https://example.com/a.png)'])
      expect(row(chats, id)).toMatchObject({ asks: true, waiting: { kind: 'question', text: expect.stringContaining('둘 중 무엇?') } })
      chats.send(id, Object.assign({ text: '첫째로 해' }, { typed: true as const }))
      await vi.waitFor(() => expect(said).toHaveLength(1))
      await chats.tickCloud()
      expect(chats.get(id).cloud?.news).toEqual({ done: '줄을 고쳤습니다.', next: '시험을 더합니다.' })
      expect(row(chats, id).asks).toBeUndefined()
      pr = PR({ draft: true, body: news('없음') })
      await chats.tickCloud()
      expect(asks()).toHaveLength(1)
      pr = PR({ draft: true, body: news('이름은?') })
      await chats.tickCloud()
      expect(asks()).toHaveLength(2)
      expect(row(chats, id).asks).toBe(true)
      // 받지 않기로 하면 소식도 물음도 없다
      await chats.cloudCard(id, { answer: 'drop' })
      expect(chats.get(id).cloud).not.toHaveProperty('news')
      expect(row(chats, id).asks).toBeUndefined()
    })

    it('답을 전하지 못했으면 물음을 다시 보인다', async () => {
      const { chats, id } = start()
      pr = PR({ draft: true, body: news('무엇?') })
      await chats.tickCloud()
      chats.clouds!.say = async () => { throw new Error('전하지 못했습니다') }
      chats.send(id, Object.assign({ text: '첫째' }, { typed: true as const }))
      await vi.waitFor(() => expect(texts(chats.get(id).items)).toContain('전하지 못했습니다'))
      await chats.tickCloud()
      expect(chats.get(id).cloud?.news?.ask).toBe('무엇?')
      expect(texts(chats.get(id).items).filter((x) => x.includes('묻습니다'))).toHaveLength(1)
    })

    it('정해 둔 줄만 한 줄씩 잘라 읽고, 다른 칸의 글은 읽지 않는다', () => {
      expect(newsOf(`설명\r\n\r\n## 진행\r\n* **한 일**: ${'가'.repeat(400)}\r\n- 다음: 없음.\r\n\r\n## 다른 칸\r\n- 물어볼 것: 아니다`)).toEqual({ news: { done: `${'가'.repeat(300)}…` }, over: false })
      expect(newsOf('- 물어볼 것: 칸 밖')).toEqual({ news: {}, over: false })
      expect(withoutNews('앞\n\n## 진행\n- 한 일: a\n\n이유: b\n- 다음: 설명의 줄').split(/\n+/)).toEqual(['앞', '이유: b', '- 다음: 설명의 줄'])
    })
  })

  it('세 시간이 지나면 10분마다만 본다', async () => {
    const { chats } = start(), late = Date.now() + 4 * 60 * MIN
    await chats.tickCloud(late)
    await chats.tickCloud(late + 5 * MIN)
    expect(asked).toHaveLength(1)
    await chats.tickCloud(late + 11 * MIN)
    expect(asked).toHaveLength(2)
  })

  it('이어 쓴 말은 클라우드의 그 대화로 간다. 앱 · 중앙의 말은 받지 않는다', async () => {
    const { chats, id } = start()
    chats.send(id, Object.assign({ text: '글자도 키워 줘' }, { typed: true as const }))
    await vi.waitFor(() => expect(said).toHaveLength(1))
    expect(said[0]).toEqual(expect.arrayContaining(['글자도 키워 줘', 'session_1']))
    expect(() => chats.send(id, { text: '앱의 말' })).toThrow()
    expect(() => chats.send(id, Object.assign({ text: 'name@example.com' }, { typed: true as const }))).toThrow()
    expect(prompts).toEqual([])
  })

  it('결과 받지 않기를 누르면 늦게 온 PR을 붙이지 않고, 다음 말은 이 컴퓨터에서 처음부터 한다', async () => {
    const { chats, id } = start()
    await chats.cloudCard(id, { answer: 'drop' })
    pr = PR()
    await chats.tickCloud()
    expect(chats.get(id)).toMatchObject({ state: 'stopped', cloud: { state: 'dropped' } })
    expect(chats.get(id).pr).toBeUndefined()
    await expect(chats.cloudCard(id, { answer: 'check' })).rejects.toThrow()
    chats.send(id, { text: '여기서 해' })
    await vi.waitFor(() => expect(prompts).toHaveLength(1))
    expect(prompts[0]!.prompt).toContain('머리줄을 고쳐 줘')
  })

  it('확인하고 합치기는 그 브랜치의 작업 폴더를 열고 평소의 차례로 시작한다', async () => {
    const { chats, id } = start()
    await expect(chats.cloudCard(id, { answer: 'check' })).rejects.toThrow()
    pr = PR()
    await chats.tickCloud()
    const both = await Promise.allSettled([chats.cloudCard(id, { answer: 'check' }), chats.cloudCard(id, { answer: 'check' })])
    expect(both.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected'])
    await vi.waitFor(() => expect(prompts).toHaveLength(1))
    expect(prompts[0]!.cwd).toBe(path.join(dir, 'wt', id))
    expect(prompts[0]!.prompt).toContain('pull request #7')
    expect(prompts[0]!.prompt).toContain('app_merge')
    expect(chats.get(id)).toMatchObject({ branch: `claude/cloud-${id}`, cloud: { state: 'local' }, pr: { number: 7 } })
    pr = PR({ state: 'CLOSED' })
    await chats.tickCloud()
    expect(chats.get(id).cloud?.state).toBe('local')
  })

  it('앱 밖에서 합쳐졌거나 닫힌 PR을 그대로 알린다', async () => {
    const { chats, id } = start()
    pr = PR({ state: 'MERGED', sha: 'abc1234' })
    await chats.tickCloud()
    expect(chats.get(id)).toMatchObject({ merged: 'abc1234', cloud: { state: 'merged' } })
    // 이어 말하면 합쳐진 일을 다시 시키지 않고 새 말만 시킨다
    chats.send(id, { text: '글자도 키워 줘' })
    await vi.waitFor(() => expect(prompts).toHaveLength(1))
    expect(prompts[0]!.prompt).toContain('merged into main')
    expect(prompts[0]!.prompt).toContain('글자도 키워 줘')
    expect(prompts[0]!.prompt).not.toContain('from the start')
    const other = chats.create({ rid: APP_RID, text: '둘째', cloud: 'claude' }, { typed: true }).id
    pr = PR({ state: 'CLOSED' })
    await chats.tickCloud()
    expect(chats.get(other)).toMatchObject({ state: 'stopped', cloud: { state: 'dropped' } })
  })
})

describe('누가 클라우드에 맡길 수 있나', () => {
  it('맡기기 · 카드는 사용자의 화면에서만', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-cloud-route-'))
    const runner: AgentRunner = async function* () { yield { type: 'result', ok: true } }
    const app = buildApp({ configDir: dir, agentRunner: runner })
    try {
      const post = async (url: string, headers: Record<string, string>, payload: object) => app.inject({ method: 'POST', url, headers, payload })
      const USER = { 'x-rw-screen': '1' }
      // 앱 저장소가 없는 앱: 고를 수 없고 까닭을 준다
      const { clouds } = (await app.inject({ url: '/api/agent-chats/cloud' })).json()
      expect(clouds.map((c: { state: string }) => c.state)).toEqual(['off', 'off', 'off'])
      for (const c of clouds) expect(c.why).toBeTruthy()
      const others: Record<string, string>[] = [{}, { 'x-rw-agent': 'claude-code' }, { ...USER, 'x-rw-agent': 'claude-code' }]
      for (const headers of others) {
        expect((await post('/api/agent-chats', headers, { rid: APP_RID, text: 'x', cloud: 'claude' })).statusCode).toBe(403)
        for (const answer of ['check', 'here']) expect((await post('/api/agent-chats/x/cloud-card', headers, { answer })).statusCode).toBe(403)
      }
    } finally { await app.close(); fs.rmSync(dir, { recursive: true, force: true }) }
  })
})

// 확정 카드 (명세 95): confirm_ask는 카드만 열고, 사용자의 답만 일을 시작하고, 결과는 대화에 한 번 전한다. 일 자체는 repoConfirm.test.ts
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_AGENT_SETTINGS, heavySentence } from '@rw/core'
import { APP_RID, CENTRAL_RID } from '@rw/core/contract/agentChats'
import { confirmTarget, type ConfirmAnswerBody, type ConfirmCard } from '@rw/core/contract/agentConfirm'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { buildApp } from './app.js'
import { machineName } from './backup.js'
import type { ConfirmIO } from './repoConfirm.js'

const dirs: string[] = [], made: CentralChats[] = [], seen: RunInput[] = []
const mk = () => { const d = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-confirm-card-')); dirs.push(d); return d }
afterEach(() => { for (const c of made.splice(0)) c.stopAll(); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); seen.length = 0 })
const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
  seen.push(input)
  yield { type: 'session', id: `s${seen.length}` }
  yield { type: 'text', text: '끝' }
  yield { type: 'result', ok: true }
}
const git = (dir: string, ...a: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=W', '-c', 'user.email=w@example.com', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

async function setup(o: { priv?: boolean } = {}) {
  const root = mk(), repo = path.join(root, 'repo'), far = path.join(root, 'far.git'), dir = path.join(root, 'chats')
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', far]); execFileSync('git', ['init', '-q', '-b', 'main', repo]); fs.mkdirSync(dir)
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'first'); git(repo, 'remote', 'add', 'origin', far); git(repo, 'push', '-q', 'origin', 'main')
  git(repo, 'switch', '-qc', 'work'); fs.writeFileSync(path.join(repo, 'a'), '1'); git(repo, 'add', '.'); git(repo, 'commit', '-qm', 'a')
  const sha = git(repo, 'rev-parse', 'HEAD'), wrote: string[] = []
  let open = false
  /** hold = 올리기 앞에서 붙잡아 둔다 (올리는 중인 카드) */
  const hub = { state: 'OPEN', checks: [] as object[], hold: undefined as Promise<void> | undefined }
  const io: ConfirmIO = {
    pollMs: 5, settleMs: 0, blockedMs: 5, waitMs: 60_000, remote: async () => { await hub.hold; return { slug: 'sample/tools', url: far } },
    gh: async (a) => {
      if (a[1]?.includes('/commits/')) return JSON.stringify({ parents: [{ sha }] })
      if (a[0] === 'api') return JSON.stringify({ full_name: 'sample/tools', private: o.priv ?? true, default_branch: 'main', allow_merge_commit: true, permissions: { push: true } })
      if (a[1] === 'list') return JSON.stringify(open ? [{ number: 3, url: 'https://github.com/sample/tools/pull/3', isCrossRepository: false }] : [])
      if (a[1] === 'view') return JSON.stringify({ state: hub.state, headRefOid: sha, baseRefName: 'main', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', statusCheckRollup: hub.checks, mergeCommit: hub.state === 'MERGED' ? { oid: 'c'.repeat(40) } : null })
      wrote.push(a[1]!)
      if (a[1] === 'create') open = true
      if (a[1] === 'merge') hub.state = 'MERGED'
      return ''
    },
  }
  const start = () => {
    const chats: CentralChats = new CentralChats({ dir, runner: fake, limit: 8, project: (rid) => ({ repo, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS })
    chats.confirmIO = io; chats.wakeMs = 5; chats.talkMs = 5
    made.push(chats)
    return chats
  }
  const chats = start(), id = chats.create({ rid: 'alpha', text: '일', title: '일' }).id
  await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  const ask = (on = chats, chat = id, only?: 'push') => on.confirmAsk(chat, { branch: 'work', title: '고침', items: [{ text: '하나', commits: [sha] }], ...(only && { only }) })
  const cards = (on = chats) => on.get(id).items.filter((x): x is ConfirmCard => x.kind === 'confirm')
  const answer = (card: string, a: ConfirmAnswerBody['answer'], more: Partial<ConfirmAnswerBody> = {}) => chats.confirmAnswer(id, { card, answer: a, ...more })
  const pushed = () => { try { return git(far, 'rev-parse', '--verify', '--quiet', 'refs/heads/work') } catch { return '' } }
  const wakes = () => seen.filter((s) => s.prompt.startsWith('[Automatic message from the app') && s.prompt.includes('onfirm card'))
  /** 메모리의 대화 줄 그대로 (get은 압축을 푼다) */
  const stored = (on = chats) => (Reflect.get(on, 'chats') as Map<string, { items: { kind: string; state?: string }[]; packed?: number; archived?: boolean; packedConfirm?: boolean }>).get(id)!
  return { root, dir, chats, start, id, ask, cards, answer, pushed, wrote, wakes, hub, sha, stored }
}

describe('확정 카드', () => {
  it('C1 카드를 열고 다시 물어도 아무것도 올라가지 않고, 옛 카드는 거둔다. 대화는 사용자 차례다', async () => {
    const s = await setup()
    const first = await s.ask(), second = await s.ask()
    expect(second.replaced).toBe(true)
    expect(s.cards().map((c) => c.answer)).toEqual(['withdrawn', undefined])
    expect(s.cards()[1]).toMatchObject({ id: second.card, head: s.sha, branch: 'work', base: 'main', machine: expect.any(String) })
    expect(() => s.answer(first.card, 'confirm')).toThrow('이미 답했거나')
    expect(s.pushed()).toBe(''); expect(s.wrote).toEqual([])
    expect(s.chats.list('alpha').find((c) => c.id === s.id)).toMatchObject({ asks: true, waiting: { text: '확정할까요? · tools · work' } })
    expect(s.chats.list('alpha').find((c) => c.id === s.id)?.byText).toBeUndefined() // 글이 아니라 카드에서 답한다
  })
  it('C2 확정은 합치고 결과를 대화에 한 번 전한다', async () => {
    const s = await setup(), { card } = await s.ask()
    expect(s.answer(card, 'confirm').items.at(-1)).toMatchObject({ answer: 'confirm', state: 'pushing' })
    await vi.waitFor(() => expect(s.wakes()).toHaveLength(1))
    expect(s.cards()[0]).toMatchObject({ state: 'merged', told: true, pr: { number: 3 } })
    expect(s.wakes()[0]!.prompt).toContain('merged it with a merge commit')
    await vi.waitFor(() => expect(s.chats.get(s.id).state).toBe('idle'))
    const last = s.chats.get(s.id).items.filter((x) => x.kind === 'user').at(-1)
    expect(last).toMatchObject({ auto: true })
    s.chats.tellConfirms()
    expect(s.wakes()).toHaveLength(1)
    expect(() => s.answer(card, 'pr')).toThrow('이미 답했거나')
  })
  it('C2 하지 않기는 아무것도 하지 않고 깨우지 않으며, 다음 말 앞에 전한다', async () => {
    const s = await setup(), { card } = await s.ask(), before = seen.length
    s.answer(card, 'drop')
    s.chats.tellConfirms()
    expect(seen).toHaveLength(before); expect(s.pushed()).toBe('')
    s.chats.send(s.id, { text: '다음 일' })
    await vi.waitFor(() => expect(seen).toHaveLength(before + 1))
    expect(seen.at(-1)!.prompt).toContain('chose not to do it')
    expect(seen.at(-1)!.prompt).toContain('[The user writes:]\n다음 일')
  })
  it('중앙이 전한 말 앞에 결과가 붙어도 사용자의 말이라고 적지 않는다', async () => {
    const s = await setup(), { card } = await s.ask(), before = seen.length
    s.answer(card, 'drop')
    s.chats.relay(s.id, '이어서 해')
    await vi.waitFor(() => expect(seen).toHaveLength(before + 1))
    expect(seen.at(-1)!.prompt).toContain('chose not to do it')
    expect(seen.at(-1)!.prompt).toMatch(/next message starts here:\]\n\[중앙이 전함\]/)
    expect(seen.at(-1)!.prompt).not.toContain('[The user writes:]')
  })
  it('긴 대화를 잘라도 결과를 아직 전하지 않은 카드는 남는다', async () => {
    const s = await setup(), { card } = await s.ask()
    const c = (s.chats as unknown as { chats: Map<string, { items: unknown[] }> }).chats.get(s.id)!
    const kept = c.items.at(-1)!
    Object.assign(kept, { answer: 'confirm', state: 'merged' })
    expect(s.cards()[0]).toMatchObject({ id: card, state: 'merged' })
    for (let i = 0; i < 3000; i++) c.items.push({ kind: 'text', at: '2026-12-23T00:00:00', text: `${i}` })
    s.chats.settings(s.id, { write: 'edit' } as never)
    expect(s.cards().map((x) => x.id)).toEqual([card])
    Object.assign(kept, { told: true })
    c.items.push({ kind: 'text', at: '2026-12-23T00:00:00', text: '끝' })
    s.chats.settings(s.id, { write: 'edit' } as never)
    expect(s.cards()).toEqual([])
  })
  // 12/31 피드백: 브랜치만 올리기
  it('브랜치만 올리는 카드: 확정 · PR까지만을 거절하고, 올리기는 브랜치만 올려 결과를 한 번 전한다', async () => {
    const s = await setup(), { card } = await s.ask(s.chats, s.id, 'push')
    expect(s.chats.list('alpha').find((c) => c.id === s.id)).toMatchObject({ waiting: { text: '브랜치만 올릴까요? · tools · work' } })
    for (const a of ['confirm', 'pr'] as const) expect(() => s.answer(card, a)).toThrow('없는 답')
    expect(s.cards()[0]!.answer).toBeUndefined(); expect(s.pushed()).toBe('')
    s.answer(card, 'push')
    await vi.waitFor(() => expect(s.wakes()).toHaveLength(1))
    expect(s.cards()[0]).toMatchObject({ only: 'push', answer: 'push', state: 'pushed', told: true })
    expect(s.wakes()[0]!.prompt).toContain('opened no pull request and merged nothing')
    expect(s.pushed()).toBe(s.sha); expect(s.wrote).toEqual([])
  })
  it('확정 카드는 브랜치만 올리기를 받지 않고, 브랜치만 올리는 카드의 하지 않기는 아무것도 올리지 않는다', async () => {
    const s = await setup(), first = await s.ask()
    expect(() => s.answer(first.card, 'push')).toThrow('없는 답')
    const { card } = await s.ask(s.chats, s.id, 'push')
    s.answer(card, 'drop')
    expect(s.cards().map((c) => c.answer)).toEqual(['withdrawn', 'drop'])
    expect(s.pushed()).toBe(''); expect(s.wrote).toEqual([])
  })
  it('공개 저장소에서는 브랜치만 올리기도 문장이 맞을 때만 시작한다', async () => {
    const s = await setup({ priv: false }), { card } = await s.ask(s.chats, s.id, 'push')
    expect(() => s.answer(card, 'push', { typed: '네' })).toThrow('문장')
    expect(s.pushed()).toBe('')
    s.answer(card, 'push', { typed: heavySentence(confirmTarget('sample/tools'), 'ko') })
    await vi.waitFor(() => expect(s.cards()[0]!.state).toBe('pushed'))
    expect(s.wrote).toEqual([])
  })
  it('올리는 중에 앱이 다시 켜져도 브랜치만 올리고 끝난다', async () => {
    const s = await setup(), { card } = await s.ask(s.chats, s.id, 'push')
    let go = () => {}
    s.hub.hold = new Promise<void>((r) => { go = r })
    s.answer(card, 'push')
    s.chats.stopAll(); go(); s.hub.hold = undefined
    const next = s.start()
    next.resumeRestarted()
    await vi.waitFor(() => expect(s.cards(next)[0]!.state).toBe('pushed'))
    expect(s.pushed()).toBe(s.sha); expect(s.wrote).toEqual([])
  })
  it('할 말은 사용자의 말로 대화에 간다', async () => {
    const s = await setup(), { card } = await s.ask()
    expect(() => s.answer(card, 'say')).toThrow('할 말')
    s.answer(card, 'say', { note: '제목을 바꿔 줘' })
    await vi.waitFor(() => expect(seen.at(-1)!.prompt).toContain('제목을 바꿔 줘'))
    expect(s.pushed()).toBe('')
  })
  it('C4 멈추면 까닭이 카드와 대화에 보인다', async () => {
    const s = await setup(), { card } = await s.ask()
    s.hub.checks = [{ status: 'COMPLETED', conclusion: 'FAILURE' }]
    s.answer(card, 'confirm')
    await vi.waitFor(() => expect(s.wakes()).toHaveLength(1))
    expect(s.cards()[0]!.why).toContain('검사가 실패')
    expect(s.wakes()[0]!.prompt).toContain('검사가 실패')
    expect(s.wrote).toEqual(['create'])
  })
  it('C7 공개 저장소는 문장이 맞을 때만 시작한다', async () => {
    const s = await setup({ priv: false }), { card } = await s.ask()
    for (const typed of [undefined, '네', heavySentence(confirmTarget('other/tools'), 'ko')]) expect(() => s.answer(card, 'pr', { typed }), String(typed)).toThrow('문장')
    expect(s.cards()[0]!.answer).toBeUndefined(); expect(s.pushed()).toBe('')
    const typed = heavySentence(confirmTarget('sample/tools'), 'ko')
    expect(typed).toBe('사용자는 sample/tools에 공개로 올리기를 허용합니다')
    s.answer(card, 'pr', { typed })
    await vi.waitFor(() => expect(s.cards()[0]).toMatchObject({ state: 'pr', typed }))
    expect(s.wrote).toEqual(['create'])
  })
  it('앱이 다시 켜지면 검사를 기다리던 카드를 이어 간다', async () => {
    const s = await setup(), { card } = await s.ask()
    s.hub.checks = [{ status: 'IN_PROGRESS' }]
    s.answer(card, 'confirm')
    await vi.waitFor(() => expect(s.cards()[0]!.state).toBe('checks'))
    s.chats.stopAll()
    s.hub.checks = []
    const next = s.start()
    next.resumeRestarted()
    await vi.waitFor(() => expect(s.cards(next)[0]!.state).toBe('merged'))
    expect(s.wrote).toEqual(['create', 'merge'])
  })
  // 명세 131 (12/23 검토 cards-1): 보관 · 압축과 확정
  it('131 C1 검사를 기다리는 중에 보관해도 압축하지 않고 합치며, 끝난 뒤에는 매시간 정리가 압축한다', async () => {
    const s = await setup(), { card } = await s.ask()
    s.hub.checks = [{ status: 'IN_PROGRESS' }]
    s.answer(card, 'confirm')
    await vi.waitFor(() => expect(s.cards()[0]!.state).toBe('checks'))
    s.chats.archive(s.id, true) // 보관 직후의 압축
    expect(await s.chats.tidy()).toBe(0) // 매시간 정리
    expect(s.stored()).toMatchObject({ archived: true, items: expect.arrayContaining([expect.objectContaining({ kind: 'confirm', state: 'checks' })]) })
    expect(s.stored().packed).toBeUndefined()
    s.hub.checks = []
    await vi.waitFor(() => expect(s.stored().items.find((x) => x.kind === 'confirm')).toMatchObject({ state: 'merged' }))
    expect(s.wrote).toEqual(['create', 'merge'])
    expect(await s.chats.tidy()).toBe(1)
    expect(s.stored()).toMatchObject({ packed: expect.any(Number), packedConfirm: false, items: [] })
    // 꺼내면 결과가 카드에 보인다. 보관한 대화는 결과 알림을 받지 않는다
    expect(s.chats.archive(s.id, false).items.find((x) => x.kind === 'confirm')).toMatchObject({ state: 'merged', pr: { number: 3 } })
    expect(s.wakes()).toHaveLength(0)
  })
  it('131 C1 올리는 중에 보관해도 압축하지 않고 끝까지 한다', async () => {
    const s = await setup(), { card } = await s.ask()
    let go = () => {}
    s.hub.hold = new Promise<void>((r) => { go = r })
    s.answer(card, 'confirm')
    s.chats.archive(s.id, true)
    expect(await s.chats.tidy()).toBe(0)
    expect(s.stored().packed).toBeUndefined()
    expect(s.stored().items.find((x) => x.kind === 'confirm')).toMatchObject({ state: 'pushing' })
    go()
    await vi.waitFor(() => expect(s.stored().items.find((x) => x.kind === 'confirm')).toMatchObject({ state: 'merged' }))
    expect(s.pushed()).toBe(s.sha)
  })
  it('131 도는 카드는 id로 찾는다: 대화 줄이 새 객체로 바뀌어도 결과가 지금 줄에 적힌다', async () => {
    const s = await setup(), { card } = await s.ask()
    s.hub.checks = [{ status: 'IN_PROGRESS' }]
    s.answer(card, 'confirm')
    await vi.waitFor(() => expect(s.cards()[0]!.state).toBe('checks'))
    const c = s.stored()
    c.items = JSON.parse(JSON.stringify(c.items)) as typeof c.items // 압축했다 푼 것과 같다
    s.hub.checks = []
    await vi.waitFor(() => expect(s.cards()[0]).toMatchObject({ id: card, state: 'merged' }))
    await vi.waitFor(() => expect(s.wakes()).toHaveLength(1))
    expect(s.cards()[0]!.told).toBe(true)
  })
  /** 이 수정 전의 앱이 남긴 꼴: 도는 카드가 든 채 보관 · 압축된 대화 파일 (표시 칸 없음) */
  const packOnDisk = (s: Awaited<ReturnType<typeof setup>>, answeredAt?: string) => {
    const file = path.join(s.dir, `${s.id}.json`), gz = path.join(s.dir, `${s.id}.items.json.gz`)
    const c = JSON.parse(fs.readFileSync(file, 'utf8')) as { items: { kind: string; answeredAt?: string }[]; packed?: number; archived?: boolean }
    if (answeredAt) for (const x of c.items) if (x.kind === 'confirm') x.answeredAt = answeredAt
    fs.writeFileSync(gz, zlib.gzipSync(JSON.stringify(c.items)))
    fs.writeFileSync(file, JSON.stringify({ ...c, archived: true, packed: c.items.length, items: [] }))
    return { file, gz, read: () => JSON.parse(fs.readFileSync(file, 'utf8')) as { items: unknown[]; packed?: number; packedConfirm?: boolean } }
  }
  it('131 C2 압축된 대화에 도는 카드가 남은 채 앱을 다시 켜면 풀어서 이어 끝낸다', async () => {
    const s = await setup(), { card } = await s.ask()
    s.hub.checks = [{ status: 'IN_PROGRESS' }]
    s.answer(card, 'confirm')
    await vi.waitFor(() => expect(s.cards()[0]!.state).toBe('checks'))
    s.chats.stopAll()
    const disk = packOnDisk(s)
    s.hub.checks = []
    const next = s.start()
    expect(s.stored(next)).toMatchObject({ packed: expect.any(Number), items: [] })
    next.resumeRestarted()
    await vi.waitFor(() => expect(s.stored(next).items.find((x) => x.kind === 'confirm')).toMatchObject({ state: 'merged' }))
    expect(s.wrote).toEqual(['create', 'merge'])
    expect(disk.read().packed).toBeUndefined() // 푼 채로 적혀 있다: 다음에 켜도 보통 길로 잇는다
    expect(await next.tidy()).toBe(1) // 끝났으니 다시 압축한다
    // 꺼내 같은 브랜치로 다시 물어도 「지금 확정하는 중」으로 거절되지 않는다
    next.archive(s.id, false)
    expect(await s.ask(next).then(() => 'opened', (e: unknown) => String(e))).not.toContain('확정하는 중')
  })
  it('131 C2 도는 카드가 없는 압축된 대화는 풀지 않고, 표시 칸을 적어 다음에 켤 때는 압축 파일을 읽지 않는다', async () => {
    const s = await setup()
    await s.ask()
    s.chats.stopAll()
    const disk = packOnDisk(s)
    const next = s.start()
    next.resumeRestarted()
    await vi.waitFor(() => expect(disk.read().packedConfirm).toBe(false))
    expect(s.stored(next)).toMatchObject({ packed: expect.any(Number), items: [] })
    next.stopAll()
    const read = vi.spyOn(fs, 'readFileSync')
    try {
      const third = s.start()
      third.resumeRestarted()
      await new Promise((r) => setTimeout(r, 50))
      expect(s.stored(third)).toMatchObject({ packed: expect.any(Number), packedConfirm: false })
      expect(read.mock.calls.some(([p]) => p === disk.gz)).toBe(false)
    } finally { read.mockRestore() }
    // 표시 칸이 없는 옛 줄은 읽는다 (위 단언이 읽기를 보는지 확인)
    fs.writeFileSync(disk.file, JSON.stringify({ ...disk.read(), packedConfirm: undefined }))
    const again = vi.spyOn(fs, 'readFileSync')
    try {
      const fourth = s.start()
      fourth.resumeRestarted()
      await vi.waitFor(() => expect(again.mock.calls.some(([p]) => p === disk.gz)).toBe(true))
    } finally { again.mockRestore() }
  })
  it('132 C1 압축되어 멈춘 옛 카드는 답한 지 60분이 넘었어도 다시 켜면 끝까지 한다: 「PR까지만」은 PR을 열고 「확정」은 합친다', async () => {
    const late = new Date(Date.now() - 61 * 60_000).toISOString()
    for (const [answer, state, wrote] of [['pr', 'pr', ['create']], ['confirm', 'merged', ['create', 'merge']]] as const) {
      const s = await setup(), { card } = await s.ask()
      let go = () => {}
      s.hub.hold = new Promise<void>((r) => { go = r })
      s.answer(card, answer)
      expect(s.cards()[0]!.state).toBe('pushing')
      s.chats.stopAll(); go()
      const disk = packOnDisk(s, late)
      s.hub.hold = undefined
      const next = s.start()
      next.resumeRestarted()
      await vi.waitFor(() => expect(s.stored(next).items.find((x) => x.kind === 'confirm')).toMatchObject({ state }))
      await new Promise((r) => setTimeout(r, 30))
      expect(s.pushed()).toBe(s.sha)
      expect(s.wrote).toEqual(wrote)
      expect(disk.read().packed).toBeUndefined()
      expect(s.wakes()).toHaveLength(0) // 보관한 대화는 알림을 받지 않는다
    }
  })
  it('읽기 전용 · 앱 고치기 대화는 카드를 열지 못한다', async () => {
    const s = await setup(), read = s.chats.create({ rid: 'alpha', text: '읽기', title: '읽기', write: 'read' }).id
    await expect(s.ask(s.chats, read)).rejects.toThrow('읽기만')
    s.chats.get(s.id)
    const app = s.chats.create({ rid: 'alpha', text: '앱', title: '앱' }).id
    const all = Reflect.get(s.chats, 'chats') as Map<string, { rid: string }>
    all.get(app)!.rid = APP_RID
    await expect(s.ask(s.chats, app)).rejects.toThrow('프로젝트 대화만')
    all.get(app)!.rid = CENTRAL_RID
    await expect(s.ask(s.chats, app)).rejects.toThrow('프로젝트 대화만')
    all.get(app)!.rid = 'alpha'
  })
  it('C6 중앙의 대신 답하기는 확정 카드에 닿지 않는다', async () => {
    const s = await setup(), { card } = await s.ask()
    expect(() => s.chats.answer(s.id, card, 'allow')).toThrow()
    expect(s.cards()[0]!.answer).toBeUndefined(); expect(s.pushed()).toBe('')
  })
  it('C9 카드에 브랜치가 있는 컴퓨터의 이름이 있고, 다른 컴퓨터의 대화 사본에서는 시작하지 않는다', async () => {
    const s = await setup(), { card } = await s.ask()
    expect(s.cards()[0]!.machine).toBe(machineName())
    const c = (Reflect.get(s.chats, 'chats') as Map<string, { machine?: string }>).get(s.id)!
    c.machine = 'other-mac'
    expect(() => s.answer(card, 'confirm')).toThrow('이미 답했거나')
    delete c.machine
    expect(s.pushed()).toBe('')
  })
  it('C6 에이전트 도구의 요청은 카드에 답하지 못한다', async () => {
    const app = buildApp({ configDir: path.join(mk(), 'config'), agentRunner: fake })
    try {
      const r = await app.inject({ method: 'POST', url: '/api/agent-chats/any/confirm-card', headers: { 'x-rw-agent': 'claude-code' }, payload: { card: 'x', answer: 'confirm' } })
      expect(r.statusCode).toBe(403)
    } finally { await app.close() }
  })
})

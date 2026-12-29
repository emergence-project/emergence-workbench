// 중앙에 청하기(central_help)와 중앙 보관 빼기 (12/1 사용자 결정):
// (가) 중앙이 없으면 거절하지 않고 새 중앙을 열어 요청을 넘김 · (나) 보낼 때 중앙의 상태를 돌려줌 · 중앙은 보관하지 않고 「새로 시작」 하나 · 옛 중앙에 남은 하위 대화 옮기기
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CENTRAL_BRIEF, CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput, Stored } from './agentChats.js'
import type { SendBody } from './agentChatsBase.js'
import { HELP_FAILED, helpReply } from './centralHelp.js'

describe('중앙에 청하기와 중앙 보관 빼기', () => {
  const dirs: string[] = []
  const made: CentralChats[] = []
  const seen: RunInput[] = []
  const holding = { on: false }
  let release: (() => void) | undefined
  // [hold] = release까지 일하는 중
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    if (input.prompt.includes('[hold]')) await new Promise<void>((r) => { release = r })
    yield { type: 'text', text: `받음: ${input.prompt.split('\n').at(-1)}` }
    yield { type: 'result', ok: true }
  }
  const make = (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-help-'))) => {
    if (!dirs.includes(dir)) dirs.push(dir)
    const chats: CentralChats = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS, holding: () => holding.on })
    chats.wakeMs = 5
    made.push(chats)
    return { chats, dir }
  }
  const centralPrompts = () => seen.filter((s) => s.central).map((s) => s.prompt)
  const idle = (chats: CentralChats, id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  /** 12/1 전에는 중앙을 보관할 수 있었다: 그때 보관한 옛 중앙을 파일에 그대로 만든다 (물러나지 않음) */
  const archiveOld = (dir: string, id: string) => {
    const f = path.join(dir, `${id}.json`)
    fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), archived: true }))
  }
  afterEach(() => { release?.(); for (const c of made.splice(0)) c.stopAll(); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); seen.length = 0; release = undefined; holding.on = false })

  it('(가) 중앙을 한 번도 열지 않았으면 거절하지 않고 새 중앙을 열어 그 요청을 첫 말로 넘긴다', async () => {
    const { chats } = make()
    const other = chats.create({ rid: 'chiral', text: '혼자 하는 일' })
    await idle(chats, other.id)
    const r = chats.help(other.id, '다른 프로젝트의 3절도 고쳐야 함')
    expect(r).toMatchObject({ opened: true, mine: false, ahead: 0, together: 0 })
    const c = chats.get(r.central)
    expect(c.rid).toBe('_central')
    expect(c.items[0]).toMatchObject({ kind: 'user', auto: true })
    const p = centralPrompts()[0]!
    expect(p).toContain(CENTRAL_BRIEF.split('\n')[0])
    expect(p).toContain('asks you to mediate')
    expect(p).toContain('다른 프로젝트의 3절도 고쳐야 함')
    await idle(chats, c.id)
    expect(centralPrompts()).toHaveLength(1) // 같은 요청으로 두 번 깨우지 않는다
    // 두 번째 요청은 그 중앙이 받는다
    const next = chats.create({ rid: 'chiral', text: '다른 일' })
    await idle(chats, next.id)
    expect(chats.help(next.id, '하나 더')).toMatchObject({ central: c.id, state: 'idle' })
    expect(chats.help(next.id, '하나 더').opened).toBeUndefined()
    chats.stopAll()
  })

  it('(가) 옛 중앙을 보관해 중앙이 없으면, 새 중앙을 열고 요청한 하위 대화를 새 중앙에 딸린다', async () => {
    const first = make()
    const old = first.chats.talk('시작')
    await idle(first.chats, old.id)
    const kid = await first.chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '다듬어' })
    await idle(first.chats, kid.id)
    first.chats.stopAll()
    archiveOld(first.dir, old.id)
    seen.length = 0

    const { chats } = make(first.dir)
    expect(chats.centralState().id).toBeUndefined() // 중앙이 없다
    const r = chats.help(kid.id, '앱 버그: 그림이 안 보임')
    expect(r).toMatchObject({ opened: true, mine: true })
    expect(chats.get(kid.id).parent).toBe(r.central)
    expect(chats.centralState().kids.map((k) => k.id)).toEqual([kid.id])
    const p = centralPrompts()[0]!
    expect(p).toContain('앱 버그: 그림이 안 보임')
    expect(p.slice(p.indexOf('[Automatic wake-up'))).not.toContain('not your sub-conversation') // 옮긴 뒤에는 새 중앙의 하위 대화라 chat_send가 닿는다
    expect(p).toContain(`${kid.id} · chiral · "2절"`) // 첫 요약에 옮긴 하위 대화
    // 옛 중앙은 지우지 않고 물러난 것으로 남는다 (읽기만, 꺼내지 않음)
    expect(chats.get(old.id).archived).toBe(true)
    expect(() => chats.archive(old.id, false)).toThrow(/꺼내지|restore/)
    expect(() => chats.send(old.id, { text: '옛 중앙에' })).toThrow(/읽기만|read-only/)
    // 차례가 끝나면 새 중앙이 깬다 (예전에는 딸린 중앙이 없어 깨지 않았다)
    await idle(chats, r.central)
    chats.sendKid(kid.id, '마저 해')
    await vi.waitFor(() => expect(centralPrompts().some((x) => x.includes('ended its turn'))).toBe(true))
    chats.stopAll()
  })

  it('(나) 중앙의 상태를 돌려준다: 쉼 · 일하는 중 · 앞에 있는 말 · 같은 깨우기 · 다시 시작 기다림', async () => {
    const { chats } = make()
    const c = chats.talk('시작')
    await idle(chats, c.id)
    const a = await chats.openKid({ role: 'project', project: 'chiral', title: '가', task: '하나' })
    const b = await chats.openKid({ role: 'project', project: 'chiral', title: '나', task: '둘' })
    const d = await chats.openKid({ role: 'project', project: 'chiral', title: '다', task: '셋' })
    await idle(chats, a.id); await idle(chats, b.id); await idle(chats, d.id)
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    await new Promise((r) => setTimeout(r, 30))
    await idle(chats, c.id)

    expect(chats.help(a.id, '쉬는 중앙에')).toMatchObject({ central: c.id, state: 'idle', ahead: 0, together: 0, mine: true })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    await new Promise((r) => setTimeout(r, 30))
    await idle(chats, c.id)

    // 중앙이 일하는 중: 그 차례가 끝난 뒤에 읽는다. 다른 대화의 요청이 같은 깨우기에 실린다
    chats.talk('[hold] 기다려')
    await vi.waitFor(() => expect(release).toBeDefined())
    chats.help(b.id, '먼저 온 것')
    const r = chats.help(d.id, '일하는 중앙에')
    expect(r).toMatchObject({ state: 'working', together: 1, mine: true })
    expect(r.restart).toBeUndefined()
    holding.on = true
    expect(chats.help(d.id, '일하는 중앙에')).toMatchObject({ restart: true })
    holding.on = false
    release!()
    await vi.waitFor(() => expect(centralPrompts().some((x) => x.includes('일하는 중앙에') && x.includes('먼저 온 것'))).toBe(true))
    chats.stopAll()
  })

  it('업데이트를 기다리느라 줄 선 하위 대화는 작업 현황에도 그 까닭을 보인다 (12/28)', async () => {
    const { chats } = make()
    const c = chats.talk('시작')
    await idle(chats, c.id)
    holding.on = true
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '다듬어' })
    expect(chats.get(kid.id).state).toBe('queued')
    expect(chats.board(c.id).kids.find((k) => k.id === kid.id)?.now).toBe('업데이트 기다림이 끝나면 시작합니다')
  })

  it('대화마다 미처리 요청은 하나이고 같은 요청은 합친다. 중앙은 열지 않은 대화에도 답하고, 사용자가 말하면 다시 청할 수 있다 (명세 111 C6)', async () => {
    const { chats } = make()
    const c = chats.talk('시작')
    await idle(chats, c.id)
    const other = chats.create({ rid: 'chiral', text: '혼자 하는 일' })
    await idle(chats, other.id)
    chats.help(other.id, '3절도 고쳐야 함')
    chats.help(other.id, '3절도 고쳐야 함')
    await vi.waitFor(() => expect(centralPrompts().some((x) => x.includes('chat_send reaches it'))).toBe(true))
    await idle(chats, c.id)
    expect(centralPrompts().filter((x) => x.includes('3절도 고쳐야 함'))).toHaveLength(1)
    expect(() => chats.help(other.id, '4절도')).toThrow(/처리되지 않았습니다|still open/)
    chats.sendKid(other.id, '3절은 그대로 둔다')
    await vi.waitFor(() => expect(seen.at(-1)!.prompt).toContain('3절은 그대로 둔다'))
    await idle(chats, other.id)
    expect(() => chats.help(other.id, '4절도')).not.toThrow()
    chats.send(other.id, { text: '계속', typed: true } as SendBody)
    await idle(chats, other.id)
    expect(() => chats.help(other.id, '5절도')).not.toThrow()
    chats.archive(other.id, true)
    expect(() => chats.sendKid(other.id, '되살리지 않음')).toThrow()
    chats.stopAll()
  })

  it('요청을 맡거나 · 끝내거나 · 맡지 않으면 요청한 대화에 맡은 대화가 든 한 줄을 남기고, 깨우지 않고 다음 차례에 읽힌다 (12/18 피드백)', async () => {
    const { chats, dir } = make()
    const c = chats.talk('시작')
    await idle(chats, c.id)
    const asker = chats.create({ rid: 'chiral', text: '혼자 하는 일' })
    await idle(chats, asker.id)
    const lines = (from = chats) => from.get(asker.id).items.flatMap((i) => (i.kind === 'talk' ? [{ what: i.what, to: i.to.id, text: i.text }] : []))
    const turns = () => seen.filter((s) => !s.central && s.prompt.includes('your request to the central')).length
    await expect(chats.openOrHold({ role: 'project', project: 'other', title: '3절', task: '고쳐', request: asker.id })).rejects.toThrow(/요청이 없습니다|has not asked/)
    expect(chats.centralState().kids).toHaveLength(0) // 틀린 id면 열지 않는다

    chats.help(asker.id, '3절도 고쳐야 함')
    await vi.waitFor(() => expect(centralPrompts().some((x) => x.includes(`request: "${asker.id}"`))).toBe(true))
    await idle(chats, c.id)
    const { kid } = await chats.openOrHold({ role: 'project', project: 'other', title: '3절', task: '고쳐', request: asker.id })
    await idle(chats, kid!.id)
    chats.sendKid(kid!.id, '이어서', asker.id) // 같은 요청을 같은 대화에: 줄은 하나
    await idle(chats, kid!.id)
    expect(lines()).toEqual([{ what: 'read', to: c.id, text: '' }, { what: 'taken', to: kid!.id, text: '' }]) // 깨어난 차례가 맡기지 않고 끝남 → 나중에 맡음
    expect(() => chats.help(asker.id, '4절도')).not.toThrow() // 맡았으면 다음 요청을 받는다
    expect(turns()).toBe(0)

    // 앱을 다시 켜도 이어진다
    await idle(chats, c.id)
    chats.stopAll()
    const again = make(dir).chats
    again.closeKid(kid!.id, '3절을 고쳤다')
    expect(lines(again).at(-1)).toEqual({ what: 'done', to: kid!.id, text: '3절을 고쳤다' })
    expect(again.closeRequest({ id: asker.id, result: 'declined', text: '4절은 이미 맞다' })).toMatchObject({ left: true })
    expect(lines(again).at(-1)).toEqual({ what: 'declined', to: c.id, text: '4절은 이미 맞다' })
    await new Promise((r) => setTimeout(r, 50))
    expect(again.get(asker.id).state).toBe('idle')
    expect(turns()).toBe(0)

    again.send(asker.id, { text: '계속', typed: true } as SendBody)
    await idle(again, asker.id)
    const p = seen.filter((s) => !s.central).at(-1)!.prompt
    expect(p).toContain(`handed to conversation ${kid!.id}`)
    expect(p).toContain('Result: 3절을 고쳤다')
    expect(p).toContain('Reason: 4절은 이미 맞다')
    expect(p.indexOf('4절은 이미')).toBeLessThan(p.indexOf('[The user writes:]'))
    again.send(asker.id, { text: '또', typed: true } as SendBody)
    await idle(again, asker.id)
    expect(seen.at(-1)!.prompt).not.toContain('4절은 이미') // 한 번만

    // 보관한 대화에는 남기지 않고 되살리지 않는다
    again.archive(asker.id, true)
    expect(again.closeRequest({ id: asker.id, result: 'done', text: '끝' })).toMatchObject({ left: false })
    expect(again.get(asker.id).archived).toBe(true)
    again.stopAll()
  })

  it('맡은 대화가 합쳐진 뒤 앱이 저절로 보관하면 요청한 대화에 「결과 없이 보관」이 아니라 끝남과 결과를 알린다', async () => {
    const { chats } = make()
    const c = chats.talk('시작')
    await idle(chats, c.id)
    const inner = chats as unknown as { chats: Map<string, Stored>; closeDone(c: Stored): void }
    const lines = (id: string) => chats.get(id).items.flatMap((i) => (i.kind === 'talk' ? [[i.what, i.text]] : []))
    const ask = async (text: string) => {
      const asker = chats.create({ rid: 'chiral', text: '혼자 하는 일' })
      await idle(chats, asker.id)
      chats.help(asker.id, text)
      const { kid } = await chats.openOrHold({ role: 'project', project: 'other', title: text, task: '고쳐', request: asker.id })
      await idle(chats, kid!.id)
      return { asker, kid: inner.chats.get(kid!.id)! }
    }

    // 합쳐지고 앱에 들어간 대화를 주기 점검이 보관한다 (agentFeedbackTick.ts closeDone): 중앙의 chat_close보다 먼저 올 수 있다
    const a = await ask('3절')
    a.kid.items.push({ kind: 'text', at: '2026-12-23T03:00:00.000Z', text: '## 보고\n\n- 바꾼 것: 3절의 식을 고쳤다\n- 위치: PR #9' })
    a.kid.merged = 'abc'
    inner.closeDone(a.kid)
    expect(chats.get(a.kid.id).archived).toBe(true)
    expect(lines(a.asker.id)).toEqual([['taken', ''], ['done', expect.stringContaining('3절의 식을 고쳤다')]])
    chats.send(a.asker.id, { text: '계속', typed: true } as SendBody)
    await idle(chats, a.asker.id)
    const p = seen.filter((s) => !s.central).at(-1)!.prompt
    expect(p).toContain('It is finished')
    expect(p).not.toContain('archived without a result')

    // 합쳐진 대화는 사용자가 보관해도 끝난 것이다
    const b = await ask('4절')
    b.kid.merged = 'def'
    chats.archive(b.kid.id, true)
    expect(lines(b.asker.id).map((l) => l[0])).toEqual(['taken', 'done'])

    // 합쳐지지 않은 대화를 사용자가 보관하면 그대로 「보관함」이다
    const d = await ask('5절')
    chats.archive(d.kid.id, true)
    expect(lines(d.asker.id).map((l) => l[0])).toEqual(['taken', 'archived'])
  })

  it('중앙이 읽고 맡기지 않은 요청은 「읽음」 한 줄을 한 번만, 맡은 대화를 사용자가 보관하면 「보관함」 한 줄을 남긴다. 깨우지 않는다 (12/23 진행)', async () => {
    const { chats } = make()
    const c = chats.talk('시작')
    await idle(chats, c.id)
    const asker = chats.create({ rid: 'chiral', text: '혼자 하는 일' })
    await idle(chats, asker.id)
    const lines = () => chats.get(asker.id).items.flatMap((i) => (i.kind === 'talk' ? [i.what] : []))

    // 중앙이 다른 차례를 도는 동안 온 요청: 그 차례가 끝나도 아직 읽지 않았다. 사용자가 그 대화에 말해도 줄은 온다
    chats.talk('[hold] 기다려')
    await vi.waitFor(() => expect(release).toBeDefined())
    chats.help(asker.id, '3절도 고쳐야 함')
    chats.send(asker.id, { text: '계속', typed: true } as SendBody)
    await idle(chats, asker.id)
    chats.wakeMs = 100
    release!()
    await idle(chats, c.id)
    expect(lines()).toEqual([])
    await vi.waitFor(() => expect(lines()).toEqual(['read']))
    chats.talk('다른 말')
    await idle(chats, c.id)
    expect(lines()).toEqual(['read'])
    expect(chats.get(asker.id).state).toBe('idle')

    const { kid } = await chats.openOrHold({ role: 'project', project: 'other', title: '3절', task: '고쳐', request: asker.id })
    await idle(chats, kid!.id)
    chats.help(asker.id, '4절도') // 새 요청은 앞 일의 보관과 따로 센다
    chats.archive(kid!.id, true)
    expect(lines()).toEqual(['read', 'taken', 'archived'])
    await vi.waitFor(() => expect(lines()).toEqual(['read', 'taken', 'archived', 'read']))
    expect(chats.get(asker.id).state).toBe('idle')

    // 중앙이 그 대화에 바로 답하면 읽음 줄은 없다
    await idle(chats, c.id)
    chats.wakeMs = 5
    chats.closeRequest({ id: asker.id, result: 'done', text: '끝' })
    chats.talk('또 다른 말')
    await idle(chats, c.id)
    expect(lines().at(-1)).toBe('done')
    chats.stopAll()
  })

  it('도구 글: 상태· 앞에 있는 것 · 다시 보내지 말 것을 한 번에 알린다', () => {
    const idle = helpReply({ central: 'c1', state: 'idle', ahead: 0, together: 0, mine: true })
    expect(idle).toContain('Received by the central conversation (c1)')
    expect(idle).toContain('woken with your request in a few seconds')
    expect(idle).toContain('Nothing is ahead of it')
    expect(idle).toContain('comes to this conversation as a message')
    expect(idle).toContain('Do not send this request again')
    const busy = helpReply({ central: 'c1', state: 'queued', ahead: 2, together: 1, restart: true, mine: false })
    expect(busy).toContain('It is queued')
    expect(busy).toContain('waiting to restart for a new version')
    expect(busy).toContain('2 messages from the user are ahead of it')
    expect(busy).toContain('1 other conversation comes')
    expect(busy).toContain('answers with a message to this conversation')
    expect(helpReply({ central: 'c2', opened: true, state: 'idle', ahead: 0, together: 0, mine: false })).toContain('opened a new one (c2)')
    expect(HELP_FAILED).toContain('Do not call central_help again')
  })

  it('중앙은 보관하지 않는다 (「새로 시작」을 쓰라고 알림). 하위 대화는 그대로 보관한다', async () => {
    const { chats } = make()
    const c = chats.talk('시작')
    await idle(chats, c.id)
    expect(() => chats.archive(c.id, true)).toThrow(/새로 시작|Start fresh/)
    expect(chats.get(c.id).archived).toBe(false)
    const kid = await chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '다듬어' })
    await idle(chats, kid.id)
    expect(chats.archive(kid.id, true).archived).toBe(true)
    chats.stopAll()
  })

  it('앱을 켤 때 12/1 전에 보관한 옛 중앙에 남은 하위 대화와 기다리는 앱 고치기를 지금 중앙으로 옮긴다', async () => {
    const first = make()
    const old = first.chats.talk('옛 중앙')
    await idle(first.chats, old.id)
    const kid = await first.chats.openKid({ role: 'project', project: 'chiral', title: '2절', task: '다듬어' })
    await idle(first.chats, kid.id)
    first.chats.stopAll()
    archiveOld(first.dir, old.id)
    const f = path.join(first.dir, `${old.id}.json`)
    fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), held: [{ role: 'app', title: '앱 멈춤', task: '고쳐' }] }))
    const second = make(first.dir)
    const now = second.chats.talk('새 중앙') // 사용자가 다시 말해 새 중앙이 열렸다
    await idle(second.chats, now.id)
    expect(second.chats.get(kid.id).parent).toBe(now.id)
    expect(second.chats.centralState().held?.map((h) => h.title)).toEqual(['앱 멈춤'])
    second.chats.stopAll()
    // 다시 켜도 그대로 (옛 중앙은 물러난 것으로 적혀 다시 옮기지 않는다)
    const third = make(first.dir)
    expect(third.chats.centralState().id).toBe(now.id)
    expect(third.chats.centralState().kids.map((k) => k.id)).toEqual([kid.id])
    third.chats.stopAll()
  })
})

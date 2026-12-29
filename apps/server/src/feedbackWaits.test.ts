// 다른 PR을 기다리는 피드백 (명세 145): 받기 · 깨우기 · 합치기 요청
import { DEFAULT_AGENT_SETTINGS, agentTurns, feedbackBucket, stamp, type AgentSettings } from '@rw/core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackAnswerBody } from '@rw/core/contract/agentChats'
import { CentralChats } from './agentCentral.js'
import { rowOf, type AgentRunner, type RunEvent, type Stored } from './agentChats.js'
import { sampleAppWork } from './appWorktree.js'
import type { PrOnGithub } from './commitsInApp.js'
import { addFeedbackComment, endFeedbackWait, listAllFeedback, setFeedbackReview } from './feedback.js'
import { feedbackMergeFor } from './feedbackMerge.js'
import { ghWaitPrs, type WaitPr } from './feedbackWaits.js'

const FIX = path.resolve(import.meta.dirname, '../../../fixtures/sandbox-feedback')
const NEW = '2026-10-04 13:05 노트 화면 › 본문'
const MIN = 60_000

describe('다른 PR을 기다리는 피드백', () => {
  let tmp: string, fb: string, chats: CentralChats, clock: number
  let settings: AgentSettings
  let pr: WaitPr, down: boolean, reads: number, merges: number, elsewhere: boolean
  let hold: Promise<void> | undefined, github: Promise<void> | undefined
  /** GitHub에서 읽은 PR (feedbackFixedBy.ts) */
  let ownPr: (n: number) => Promise<PrOnGithub>
  /** 실행기에 간 글: 대화의 작업 폴더별 */
  let told: string[]
  const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> { told.push(input.prompt); if (hold) await hold; yield { type: 'result', ok: true } as RunEvent }
  const idle = (id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  const boot = () => Object.assign(new CentralChats({
    dir: path.join(tmp, 'chats'), runner, limit: 3, project: () => ({ repo: tmp, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {},
    app: { ...sampleAppWork(path.join(tmp, 'wt')), async prMerged() { return undefined }, async merge() { merges++; return { number: 234, sha: 'abc1234def' } } },
    feedback: { dir: fb, elsewhere: () => elsewhere }, settings: () => settings,
    prInApp: async (n) => { if (github) await github; return n === 1704 }, prOnMain: async (n) => n === 1704, prOnGithub: (n) => ownPr(n),
  }), { waitPrs: { async read(number: number) { reads++; if (down) throw new Error('gh down'); return { ...pr, number } }, async risky() { return true } } })
  /** 기다리던 항목으로 간 글만 (저절로 맡기기는 예제의 다른 항목도 집는다) */
  const woke = () => told.filter((x) => x.includes(NEW))
  const item = () => listAllFeedback(fb).find((e) => e.key === NEW)!
  const minutes = async (n: number) => { for (let i = 0; i < n; i++) { clock += MIN; await chats.tickFeedback() } }
  const wait = { state: '확인 필요' as const, note: '확인 필요\n#234가 합쳐진 뒤에 만든다.', waits_pr: 234 }
  /** PR #234를 만든 대화 */
  const maker = async () => {
    const id = chats.create({ rid: '_app', text: '기록 파일을 한 번만 읽게' }).id
    await idle(id)
    await chats.appSubmit(id, { title: '캐시', body: '' })
    return id
  }
  /** 피드백을 맡아 #234를 기다린다고 적은 대화 */
  const waiter = async () => {
    const id = chats.handOff(NEW).id
    await idle(id)
    await chats.feedbackAnswer(id, wait)
    told = []
    return id
  }

  beforeEach(() => {
    clock = Date.now(); vi.spyOn(Date, 'now').mockImplementation(() => clock)
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-fbwait-'))
    fb = path.join(tmp, 'feedback')
    fs.cpSync(FIX, fb, { recursive: true })
    settings = { ...DEFAULT_AGENT_SETTINGS, feedback: 'manual', merge: 'never' }
    pr = { number: 234, title: '캐시', url: 'https://example.com/pull/234', state: 'open', ci: 'passed', head: 'aaa' }
    down = false; reads = 0; merges = 0; told = []; hold = undefined; github = undefined; elsewhere = false
    ownPr = async () => 'none'
    chats = boot()
  })
  afterEach(() => { chats.stopAll(); vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('열려 있지 않거나 읽지 못한 PR, 자기 PR, 물음과 함께 온 waits_pr은 거절하고 처리 기록을 바꾸지 않는다 (C1)', async () => {
    const id = chats.handOff(NEW).id
    await idle(id)
    const file = path.join(fb, 'status.yaml'), before = fs.readFileSync(file, 'utf8')
    for (const state of ['merged', 'closed'] as const) {
      pr = { ...pr, state }
      await expect(chats.feedbackAnswer(id, wait)).rejects.toThrow(/#234/)
      await expect(chats.agentFeedbackAnswer({ key: NEW, me: 'outside', ...wait })).rejects.toThrow(/#234/)
    }
    pr = { ...pr, state: 'open' }; down = true
    await expect(chats.feedbackAnswer(id, wait)).rejects.toThrow(/읽지 못해/)
    down = false
    await chats.appSubmit(id, { title: '이 대화의 PR', body: '' })
    await expect(chats.feedbackAnswer(id, wait)).rejects.toThrow(/이 대화의 PR/)
    expect(fs.readFileSync(file, 'utf8')).toBe(before)
  })

  // 12/28 피드백: 구현을 다른 대화에 맡긴 피드백은 승인해도 대화가 남았다 (반영인데 이 대화의 PR이 없어 어느 보관 조건에도 들지 않았다)
  it('다른 대화의 PR로 반영한 피드백 대화는 승인하고 그 PR이 앱에 들어온 뒤에 보관하고, 꺼내면 다시 넣지 않는다', async () => {
    let shipped: boolean | undefined = true
    const deps = (chats as unknown as { deps: { prInApp?: (n: number) => Promise<boolean | undefined> } }).deps
    deps.prInApp = async (n) => (n === 1704 ? shipped : false)
    const id = chats.handOff(NEW).id
    await idle(id)
    await chats.feedbackAnswer(id, { state: '반영', note: '수정 완료 (#1704)', pr: 1704 })
    await minutes(1)
    expect(chats.get(id).archived).toBeFalsy() // 승인 전
    setFeedbackReview(fb, NEW, '승인', undefined, new Date(clock + 2 * MIN))
    for (const v of [false, undefined]) {
      shipped = v
      await minutes(1)
      expect(chats.get(id).archived).toBeFalsy() // 앱에 없거나 확인하지 못함
    }
    shipped = true
    await minutes(1)
    expect(chats.get(id)).toMatchObject({ archived: true })
    expect(chats.get(id).pr).toBeUndefined()
    chats.archive(id, false)
    await minutes(1)
    expect(chats.get(id).archived).toBe(false)
  })

  // 12/28: 승인한 뒤 다시 이어진 대화가 묻고 끝나면 답하기 전에 보관됐다 (독립 검토). 앞의 시험은 물음이 없는 대화다
  it('승인한 뒤에 묻고 끝낸 대화는 답을 받고 끝나야 보관하고, 물은 뒤의 승인은 그 답이다', async () => {
    const stored = (id: string) => (chats as unknown as { chats: Map<string, Stored> }).chats.get(id)!
    const say = (id: string, text: string) => stored(id).items.push({ kind: 'text', at: new Date(clock).toISOString(), text })
    const approve = () => setFeedbackReview(fb, NEW, '승인', undefined, new Date(clock))
    const id = chats.handOff(NEW).id
    await idle(id)
    await chats.feedbackAnswer(id, { state: '반영', note: '수정 완료 (#1704)', pr: 1704 })
    clock += 2 * MIN
    approve()
    clock += 2 * MIN
    say(id, '두 안 가운데 어느 것으로 할까요?')
    expect(rowOf(stored(id)).asks).toBe(true)
    await minutes(2)
    expect(chats.get(id).archived).toBeFalsy()
    // 글은 물음이 아닌데 답을 기다린다고 적은 차례(work_note asks)도 같다
    say(id, '두 안을 적었습니다.')
    stored(id).work = { items: [], asks: new Date(clock).toISOString() } as unknown as Stored['work']
    expect(rowOf(stored(id)).asks).toBe(true)
    await minutes(2)
    expect(chats.get(id).archived).toBeFalsy()
    // 답을 받고 끝남
    chats.send(id, { text: '첫째로' })
    await idle(id)
    const answer = stored(id).items.findIndex((i) => i.kind === 'user' && i.text === '첫째로')
    expect(answer).toBeGreaterThan(0)
    stored(id).items[answer] = { ...stored(id).items[answer]!, at: new Date(clock).toISOString() } // 글의 시각은 시험의 시계를 따르지 않는다
    await minutes(1)
    expect(chats.get(id).archived).toBe(true)

    // 묻고 끝낸 뒤 피드백 화면에서 승인했다: 그 승인이 답이다
    chats.archive(id, false)
    delete stored(id).closed
    say(id, '맞으면 피드백 화면에서 승인을 눌러 주세요.')
    expect(rowOf(stored(id)).asks).toBe(true)
    await minutes(2)
    expect(chats.get(id).archived).toBe(false)
    approve()
    await minutes(1)
    expect(chats.get(id).archived).toBe(true)
  })

  it('PR이 합쳐져 앱에 들어온 대화도 답하지 않은 시안 카드가 있으면, 멈췄든 승인했든 답할 때까지 보관하지 않는다', async () => {
    const id = await maker()
    const c = (chats as unknown as { chats: Map<string, Stored> }).chats.get(id)!
    Object.assign(c, { merged: 'abc1234def', shipped: true, state: 'stopped' })
    const card = { kind: 'ask' as const, at: new Date(clock).toISOString(), id: 'm', tool: 'mockup_ask', summary: '시안', mockup: { files: ['a.png', 'b.png'], options: ['A', 'B'] } }
    c.items.push(card)
    expect(rowOf(c).wait).toBe('mockup')
    await minutes(2)
    expect(chats.get(id).archived).toBeFalsy()
    ;(chats as unknown as { closeDone(c: Stored, at?: string): void }).closeDone(c, '2099-01-01T00:00') // 승인은 카드의 답이 아니다
    expect(chats.get(id).archived).toBeFalsy()
    c.items[c.items.length - 1] = { ...card, answer: 'allow' }
    await minutes(1)
    expect(chats.get(id).archived).toBe(true)
  })

  it('다른 PR을 기다린다고 적은 차례는 글의 끝말로 「사용자 대기」가 되지 않고, 다시 켜도 그대로다. 기다림 없는 처리를 적으면 끝말로 본다 (12/27)', async () => {
    const id = chats.handOff(NEW).id
    await idle(id)
    const stored = () => (chats as unknown as { chats: Map<string, Stored> }).chats.get(id)!
    stored().items.push({ kind: 'text', at: new Date().toISOString(), text: '#234가 합쳐지면 화면에서 확인해 주세요.' })
    expect(rowOf(stored()).asks).toBe(true)
    await chats.feedbackAnswer(id, wait)
    expect(rowOf(stored()).asks).toBeUndefined()
    chats.stopAll()
    chats = boot()
    chats.get(id)
    expect(rowOf(stored()).asks).toBeUndefined()
    await chats.feedbackAnswer(id, { state: '확인 필요', note: '확인 필요\n어느 안으로 할지 정한다.', ask: '어느 안으로 할까요?' })
    expect(rowOf(stored()).asks).toBe(true)
  })

  it('여러 항목을 맡은 대화는 한 항목이 다른 PR을 기다려도 기다림 표시를 적지 않아, 글의 끝말로 「사용자 대기」가 된다 (12/27)', async () => {
    const id = chats.handOff(NEW).id
    await idle(id)
    const c = (chats as unknown as { chats: Map<string, Stored> }).chats.get(id)!
    c.bundle = [NEW, '2026-10-04 10:15 사이드바 › 목차']
    c.items.push({ kind: 'text', at: new Date().toISOString(), text: '화면에서 확인해 주세요.' })
    await chats.feedbackAnswer(id, { key: NEW, ...wait })
    expect(item().status!.waits_pr).toBe(234)
    expect(c.prWait).toBeUndefined()
    expect(rowOf(c).asks).toBe(true)
  })

  it('일부는 다른 대화의 PR이 고쳤고 나머지는 또 다른 PR을 기다리면 둘 다 적고, 하나라도 맞지 않으면 아무것도 적지 않는다', async () => {
    const id = chats.handOff(NEW).id
    await idle(id)
    const file = path.join(fb, 'status.yaml'), before = fs.readFileSync(file, 'utf8')
    const both = { state: '반영' as const, note: '수정 완료 (#1704)\n#234가 합쳐진 뒤에 나머지를 한다.', pr: 1704, waits_pr: 234 }
    await expect(chats.feedbackAnswer(id, { ...both, pr: 9999 })).rejects.toThrow(/#9999/)
    pr = { ...pr, state: 'closed' }
    await expect(chats.feedbackAnswer(id, both)).rejects.toThrow(/#234/)
    expect(fs.readFileSync(file, 'utf8')).toBe(before)
    pr = { ...pr, state: 'open' }
    await chats.feedbackAnswer(id, both)
    expect(item().status).toMatchObject({ state: '반영', commit: '#1704', waits_pr: 234 })
    expect(FeedbackAnswerBody.safeParse({ ...both, waits_pr: 1704 }).success).toBe(false)
  })

  it('다른 PR을 결과로 적은 답의 승인은 그 뒤에 연 이 대화의 PR을 합치지 않는다 (12/27 독립 검토)', async () => {
    settings = { ...settings, merge: 'approved' }
    const id = chats.handOff(NEW).id
    await idle(id)
    await chats.feedbackAnswer(id, { state: '반영', note: '수정 완료 (#1704)', pr: 1704 })
    await chats.appSubmit(id, { title: '이 대화의 PR', body: '' })
    const own = chats.get(id).pr!.number
    const approve = async () => { clock += 2 * MIN; setFeedbackReview(fb, NEW, '승인', undefined, new Date(clock)); await minutes(12) }
    await approve()
    expect(item().review?.verdict).toBe('승인')
    expect(merges).toBe(0)
    // 까닭은 한 번만 알린다
    expect(chats.get(id).items.filter((x) => x.kind === 'text' && x.text.includes(`PR #${own}은 합치지 않았습니다`))).toHaveLength(1)
    // 제 PR을 결과로 다시 적은 답을 승인하면 합친다
    setFeedbackReview(fb, NEW, null)
    clock += 2 * MIN
    await chats.feedbackAnswer(id, { state: '반영', note: `수정 완료 (#${own})` })
    expect(item().status?.commit).toBe(`#${own}`)
    await approve()
    expect(merges).toBe(1)
  })

  it('여러 항목을 맡은 대화는 한 항목의 결과가 다른 PR이어도, 이 PR을 결과로 적은 항목이 있으면 모두 승인한 뒤 합친다 (12/27 검토)', async () => {
    settings = { ...settings, merge: 'approved' }
    const REWORK = '2026-10-04 10:15 사이드바 › 목차'
    const id = chats.handOff(NEW).id
    await idle(id)
    ;(chats as unknown as { chats: Map<string, { bundle?: string[] }> }).chats.get(id)!.bundle = [NEW, REWORK]
    await chats.feedbackAnswer(id, { key: NEW, state: '반영', note: '수정 완료 (#1704)', pr: 1704 })
    await chats.appSubmit(id, { title: '이 대화의 PR', body: '' })
    const own = chats.get(id).pr!.number
    await chats.feedbackAnswer(id, { key: REWORK, state: '반영', note: `수정 완료 (#${own})` })
    clock += 2 * MIN
    // 하나만 승인하면 합치지 않는다
    setFeedbackReview(fb, NEW, '승인', undefined, new Date(clock))
    await minutes(12)
    expect(merges).toBe(0)
    setFeedbackReview(fb, REWORK, '승인', undefined, new Date(clock))
    await minutes(12)
    expect(merges).toBe(1)
    // 맞게 적은 번호는 그대로다
    expect(item().status?.commit).toBe('#1704')
  })

  it('다른 PR을 GitHub에서 읽는 사이에 이 대화의 PR이 열리면 적지 않는다 (12/27 독립 검토)', async () => {
    const id = chats.handOff(NEW).id
    await idle(id)
    const file = path.join(fb, 'status.yaml'), before = fs.readFileSync(file, 'utf8')
    let open = () => {}
    github = new Promise<void>((ok) => { open = ok })
    const said = chats.feedbackAnswer(id, { state: '반영', note: '수정 완료 (#1704)', pr: 1704 })
    const refused = expect(said).rejects.toThrow(/닫힌 것을 확인하지 못해/)
    await chats.appSubmit(id, { title: '이 대화의 PR', body: '' })
    open()
    await refused
    expect(fs.readFileSync(file, 'utf8')).toBe(before)
  })

  it('이 대화의 PR이 열려 있거나 읽지 못하면 다른 PR을 결과로 적지 않고, 합치지 않고 닫았으면 적고 그 PR을 뗀다 (12/29 에이전트 제안)', async () => {
    const id = chats.handOff(NEW).id
    await idle(id)
    await chats.appSubmit(id, { title: '이 대화의 PR', body: '' })
    const own = chats.get(id).pr!.number
    const file = path.join(fb, 'status.yaml'), before = fs.readFileSync(file, 'utf8')
    const other = { state: '반영' as const, note: '수정 완료 (#1704)', pr: 1704 }
    ownPr = async () => ({ state: 'OPEN', base: 'main' })
    await expect(chats.feedbackAnswer(id, other)).rejects.toThrow(/닫힌 것을 확인하지 못해/)
    ownPr = async () => { throw new Error('gh down') }
    await expect(chats.feedbackAnswer(id, other)).rejects.toThrow(/닫힌 것을 확인하지 못해/)
    ownPr = async (n) => (n === own ? { state: 'CLOSED', base: 'main' } : 'none')
    // 결과로 적을 수 없는 번호면 닫은 PR도 그대로 둔다
    await expect(chats.feedbackAnswer(id, { ...other, pr: 9999 })).rejects.toThrow(/#9999/)
    expect(fs.readFileSync(file, 'utf8')).toBe(before)
    expect(chats.get(id).pr?.number).toBe(own)
    await chats.feedbackAnswer(id, other)
    expect(item().status).toMatchObject({ state: '반영', commit: '#1704' })
    expect(chats.get(id).pr).toBeUndefined()
    // 같은 결과를 pr 없이 다시 적어도 번호가 남는다 (12/29 독립 검토)
    await chats.feedbackAnswer(id, { state: '반영', note: '수정 완료 (#1704)\n설명을 고침' })
    expect(item().status?.commit).toBe('#1704')
    // 승인하면 PR을 열지 않은 대화처럼 끝난다
    clock += 2 * MIN
    setFeedbackReview(fb, NEW, '승인', undefined, new Date(clock))
    await minutes(12)
    expect(chats.get(id).archived).toBe(true)
    expect(merges).toBe(0)
  })

  it('다른 PR을 읽는 사이에 닫은 PR이 다시 열리거나 합쳐지면 떼지 않는다 (12/29 깊은 검토)', async () => {
    const id = chats.handOff(NEW).id
    await idle(id)
    await chats.appSubmit(id, { title: '이 대화의 PR', body: '' })
    const own = chats.get(id).pr!.number
    const stored = (chats as unknown as { chats: Map<string, Stored> }).chats.get(id)!
    const file = path.join(fb, 'status.yaml'), before = fs.readFileSync(file, 'utf8')
    /** 닫힌 채로 부르고, 결과로 적을 PR을 읽는 사이에 바꾼다 */
    const during = async (change: () => void) => {
      ownPr = async () => ({ state: 'CLOSED', base: 'main' })
      let open = () => {}
      github = new Promise<void>((ok) => { open = ok })
      const said = chats.feedbackAnswer(id, { state: '반영', note: '수정 완료 (#1704)', pr: 1704 }).then(() => 'ok', (e: Error) => e.message)
      await new Promise((ok) => setImmediate(ok))
      change(); open()
      return said
    }
    for (const state of ['OPEN', 'MERGED'] as const) {
      expect(await during(() => { ownPr = async () => ({ state, base: 'main' }) })).toMatch(/닫힌 것을 확인하지 못해/)
      expect(fs.readFileSync(file, 'utf8')).toBe(before)
      expect(stored.pr?.number).toBe(own)
    }
    // 제 PR을 읽는 바로 그 사이에 앱이 합침을 적었다: 기존 규칙대로 결과를 적되 PR은 남긴다
    ownPr = async () => { stored.merged = 'abc'; return { state: 'CLOSED', base: 'main' } }
    github = undefined
    await chats.feedbackAnswer(id, { state: '반영', note: '수정 완료 (#1704)', pr: 1704 })
    expect(item().status?.commit).toBe('#1704')
    expect(stored).toMatchObject({ pr: { number: own }, merged: 'abc' })
  })

  it('기다리는 동안 누구의 차례도 아니고 대화를 깨우지 않는다. 코멘트를 보내면 에이전트 차례 (C2, C8)', async () => {
    await waiter()
    expect(item().status).toMatchObject({ state: '확인 필요', waits_pr: 234 })
    expect(feedbackBucket(item())).toBe('기다림')
    settings = { ...settings, feedback: 'instant' }
    await minutes(25)
    expect(woke()).toEqual([])
    // 열려 있는 동안은 10분마다만 읽는다
    expect(reads).toBeLessThanOrEqual(1 + 3)
    addFeedbackComment(fb, NEW, '기다리지 말고 해 줘')
    expect(feedbackBucket(item())).toBe('대기')
    expect(agentTurns(item())).toEqual(['comment'])
  })

  it('맡은 대화가 있으면 그 대화를, 없으면 PR만 돌려준다 (C4)', async () => {
    await waiter()
    expect(await chats.feedbackWait(NEW)).toEqual({ number: 234, title: '캐시', url: pr.url, state: 'open', ci: 'passed', risk: true, sent: false })
    await expect(chats.requestMerge(NEW)).rejects.toThrow(/이 컴퓨터에 없습니다/)
    const id = await maker()
    expect((await chats.feedbackWait(NEW)).chat).toEqual({ id, title: chats.get(id).title })
    await expect(chats.feedbackWait('2026-10-04 10:15 사이드바 › 목차')).rejects.toThrow(/기다리는 피드백이 아닙니다/)
  })

  it('합치기 요청은 같은 커밋에 한 번만 가고, 앱을 다시 켜도 같다. 합치지는 않는다 (C5, C6)', async () => {
    await waiter()
    const id = await maker()
    told = []
    const [a, b] = await Promise.all([chats.requestMerge(NEW), chats.requestMerge(NEW)])
    expect([a.sent, b.sent]).toEqual([true, true])
    await idle(id)
    expect(told).toHaveLength(1)
    expect(told[0]).toContain('허락이 아닙니다')
    chats.stopAll(); chats = boot()
    expect((await chats.requestMerge(NEW)).sent).toBe(true)
    await idle(id)
    expect(told).toHaveLength(1)
    // 새 커밋을 올리면 다시 맡길 수 있다
    pr = { ...pr, head: 'bbb' }
    expect((await chats.feedbackWait(NEW)).sent).toBe(false)
    await chats.requestMerge(NEW)
    await idle(id)
    expect(told).toHaveLength(2)
    expect(merges).toBe(0)
    expect(chats.get(id).merged).toBeUndefined()
  })

  it.each(['merged', 'closed'] as const)('PR이 끝나면(%s) 기다리던 대화를 한 번만 깨운다 (C7)', async (state) => {
    const id = await waiter()
    settings = { ...settings, feedback: 'instant' }
    pr = { ...pr, state }; down = true
    await minutes(12)
    expect(woke()).toEqual([])
    expect(item().status!.waits_pr).toBe(234)
    down = false
    await minutes(1)
    await idle(id)
    expect(woke()).toHaveLength(1)
    expect(woke()[0]).toContain('#234')
    expect(woke()[0]).toContain(state === 'merged' ? '합쳐짐' : '합쳐지지 않고 닫힘')
    expect(item().status).toMatchObject({ state: '확인 필요', waited_pr: { number: 234, state } })
    expect(item().status!.waits_pr).toBeUndefined()
    await minutes(30)
    chats.stopAll(); chats = boot()
    await minutes(12)
    expect(woke()).toHaveLength(1)
    // 새 처리를 적으면 끝난 기다림도 지워진다
    await chats.feedbackAnswer(id, { state: '확인 필요', note: '확인 필요\n이렇게 만들까요?', ask: '이렇게 만들까요?' })
    expect(item().status!.waited_pr).toBeUndefined()
    expect(feedbackBucket(item())).toBe('확인 필요')
  })

  it('기다리던 대화가 일하는 중이면 끝난 뒤에 깨운다', async () => {
    const id = await waiter()
    let go = () => {}
    hold = new Promise((r) => { go = r })
    chats.send(id, { text: '지금 어디까지 했어?' })
    pr = { ...pr, state: 'merged' }
    await minutes(3)
    expect(item().status!.waits_pr).toBe(234)
    go(); hold = undefined
    await idle(id)
    await minutes(1)
    await idle(id)
    expect(item().status!.waited_pr).toMatchObject({ number: 234, state: 'merged' })
    expect(told).toHaveLength(2)
  })

  it('다른 컴퓨터가 서버면 이 컴퓨터는 읽지도 깨우지도 않고, 사용자가 중단한 항목은 깨우지 않는다', async () => {
    await waiter()
    pr = { ...pr, state: 'merged' }
    elsewhere = true
    reads = 0
    await minutes(12)
    expect(reads).toBe(0)
    elsewhere = false
    setFeedbackReview(fb, NEW, '중단')
    await minutes(12)
    expect(told).toEqual([])
    expect(feedbackBucket(item())).toBe('완료')
  })

  it('두 컴퓨터가 다른 때에 알아채도 PR이 끝난 때를 똑같이 적어, 처리 기록이 부딪히지 않는다', async () => {
    await waiter()
    const file = path.join(fb, 'status.yaml'), base = fs.readFileSync(file, 'utf8')
    pr = { ...pr, state: 'merged', ended: new Date(clock + 5 * MIN).toISOString() }
    clock += 20 * MIN
    await minutes(1)
    const mine = fs.readFileSync(file, 'utf8')
    expect(item().status!.waited_pr!.at).toBe(stamp('t', new Date(pr.ended!)))
    fs.writeFileSync(file, base)
    expect(endFeedbackWait(fb, NEW, 234, 'merged', new Date(pr.ended!))).toBe(true)
    expect(feedbackMergeFor('status.yaml')!(base, mine, fs.readFileSync(file, 'utf8'))).not.toBeNull()
    // 처리를 적는 사이 끝난 PR: 처리보다 앞선 때를 적지 않아 에이전트 차례로 온다
    fs.writeFileSync(file, base)
    endFeedbackWait(fb, NEW, 234, 'merged', new Date(clock - 60 * MIN))
    expect(item().status!.waited_pr!.at).toBe(item().status!.handled_at)
    expect(feedbackBucket(item())).toBe('대기')
  })
})

describe('ghWaitPrs', () => {
  const view = (over: object) => JSON.stringify({ number: 7, title: '제목', url: 'https://example.com/7', state: 'OPEN', headRefOid: 'abc', statusCheckRollup: [{ name: 'check', status: 'COMPLETED', conclusion: 'SUCCESS' }], ...over })
  it('gh의 답을 읽고, 모르는 꼴이면 던진다', async () => {
    expect(await ghWaitPrs('/x', async () => view({})).read(7)).toEqual({ number: 7, title: '제목', url: 'https://example.com/7', state: 'open', ci: 'passed', head: 'abc' })
    expect((await ghWaitPrs('/x', async () => view({ state: 'MERGED', statusCheckRollup: null, mergedAt: '2026-12-26T02:00:00Z', closedAt: '2026-12-26T02:00:00Z' })).read(7))).toMatchObject({ state: 'merged', ci: 'none', ended: '2026-12-26T02:00:00Z' })
    expect((await ghWaitPrs('/x', async () => view({ state: 'CLOSED', mergedAt: null, closedAt: '2026-12-26T03:00:00Z' })).read(7)).ended).toBe('2026-12-26T03:00:00Z')
    await expect(ghWaitPrs('/x', async () => '{"message":"Not Found"}').read(7)).rejects.toThrow()
  })
})

// 피드백과 대화의 연결 (명세 155): 맡음과 만듦을 이미 적힌 것에서 찾는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent } from './agentChats.js'
import { SHARE_ROOT } from './agentShare.js'
import { buildApp } from './app.js'
import { sampleAppWork } from './appWorktree.js'
import { machineName } from './backup.js'
import { setFeedbackReview } from './feedback.js'
import { feedbackLinks, type LinkedChat } from './feedbackLinks.js'

const chat = (id: string, over: Partial<LinkedChat> = {}): LinkedChat => ({ id, title: id, scope: { kind: 'project' }, updated: '2026-12-01', ...over })
const pr = (number: number) => ({ number, url: `https://example.org/pull/${number}` })
const past = (number: number) => ({ pr: pr(number), sha: 'abc' })
const item = (key: string, status?: object) => ({ key, status: status as never })
/** 작업 목록의 한 줄로 그 피드백의 일을 chats에 맡겼다 */
const handed = (feedback: string, ...chats: string[]) => ({
  since: '2026-12-01', skipped: [], items: [{ id: 'w1', title: '일', stage: 'doing', from: [], links: { feedback }, chats: chats.map((id) => ({ id, title: id })), checked: '2026-12-01' }],
})
const said = (links: ReturnType<typeof feedbackLinks>) => links.map((l) => `${l.key} ${l.role} ${l.chat}`)

describe('피드백과 대화의 연결', () => {
  it('다른 대화의 PR로 반영했거나 그 PR을 기다리면 맡은 대화와 만든 대화가 역할과 함께 나온다 (C1)', () => {
    const chats = [chat('maker', { pr: pr(12), updated: '2026-12-05' }), chat('owner', { feedback: 'a' }), chat('other', { pr: pr(13) })]
    expect(feedbackLinks(chats, [item('a', { state: '반영', commit: '#12' })])).toEqual([
      { key: 'a', chat: 'owner', title: 'owner', role: 'owner' }, { key: 'a', chat: 'maker', title: 'maker', role: 'maker' }])
    expect(said(feedbackLinks(chats, [item('a', { state: '확인 필요', waits_pr: 12 })]))).toEqual(['a owner owner', 'a maker maker'])
  })

  it('기다리던 PR이 합쳐져도 새 처리를 적기 전까지는 이어져 있다. 합쳐지지 않고 닫혔으면 아니다', () => {
    const ended = (state: string) => feedbackLinks([chat('maker', { pr: pr(12) })], [item('a', { state: '확인 필요', waited_pr: { number: 12, state, at: 'x' } })])
    expect(said(ended('merged'))).toEqual(['a maker maker'])
    expect(ended('closed')).toEqual([])
    const again = { state: '확인 필요', waited_pr: { number: 12, state: 'merged', at: '2026-12-01T10:00' }, handled_at: '2026-12-01T10:05' }
    expect(feedbackLinks([chat('maker', { pr: pr(12) })], [item('a', again)])).toEqual([])
  })

  it('다시 맡거나 새 PR을 열어 물러난 앞 PR도 본다. 지난 판의 PR과 다른 앱의 PR은 보지 않는다', () => {
    const items = [item('a', { commit: '#12', revised: [{ at: 'x', commit: '#9' }] })]
    expect(said(feedbackLinks([chat('last', { pr: pr(20), lastMerged: past(12) })], items))).toEqual(['a maker last'])
    expect(said(feedbackLinks([chat('older', { lastMerged: past(20), olderMerged: [past(12)] })], items))).toEqual(['a maker older'])
    expect(feedbackLinks([chat('old', { pr: pr(9) }), chat('elsewhere', { pr: pr(12), scope: { kind: 'app', app: 'other' } })], items)).toEqual([])
    expect(feedbackLinks([chat('c', { pr: pr(12) })], [item('b'), item('c', { commit: 'abc1234' })])).toEqual([])
  })

  it('한 대화가 피드백 둘을 맡거나 만들었으면 둘 다 나온다 (C2)', () => {
    const chats = [chat('bundle', { feedback: 'a', bundle: ['a', 'b'] }), chat('maker', { pr: pr(12), lastMerged: past(11) })]
    const links = feedbackLinks(chats, [item('a', { commit: '#11' }), item('b', { commit: '#12' }), item('c')])
    expect(said(links)).toEqual(['a owner bundle', 'a maker maker', 'b owner bundle', 'b maker maker'])
  })

  it('PR을 열기 전에도 맡은 대화가 작업 목록으로 맡긴 대화는 만듦이다. 맡지 않은 대화의 작업 목록은 보지 않는다 (C3)', () => {
    const chats = [chat('owner', { feedback: 'a', work: handed('a', 'one', 'two', 'gone') }), chat('one'), chat('two', { updated: '2026-12-03' }), chat('three')]
    expect(said(feedbackLinks(chats, [item('a')]))).toEqual(['a owner owner', 'a maker two', 'a maker one'])
    expect(said(feedbackLinks([chat('bystander', { work: handed('a', 'one') }), chat('one')], [item('a')]))).toEqual([])
    expect(said(feedbackLinks([chat('owner', { feedback: 'a', work: handed('b', 'one') }), chat('one')], [item('a'), item('b')]))).toEqual(['a owner owner'])
  })

  it('한 대화가 맡고 만들었으면 맡음 한 줄이다', () => {
    expect(said(feedbackLinks([chat('owner', { feedback: 'a', pr: pr(12), work: handed('a', 'owner') })], [item('a', { commit: '#12' })]))).toEqual(['a owner owner'])
  })
})

describe('연결을 묻는 길', () => {
  const FIX = path.resolve(import.meta.dirname, '../../../fixtures/sandbox-feedback')
  const KEY = '2026-10-04 13:05 노트 화면 › 본문'
  let tmp: string, chats: CentralChats
  const runner: AgentRunner = async function* (): AsyncIterable<RunEvent> { yield { type: 'result', ok: true } as RunEvent }
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-fblinks-'))
    fs.cpSync(FIX, path.join(tmp, 'feedback'), { recursive: true })
    chats = Object.assign(new CentralChats({
      dir: path.join(tmp, 'chats'), runner, limit: 3, project: () => ({ repo: tmp, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {},
      app: sampleAppWork(path.join(tmp, 'wt')), feedback: { dir: path.join(tmp, 'feedback') }, settings: () => ({ ...DEFAULT_AGENT_SETTINGS, feedback: 'manual', merge: 'never' }),
    }), { waitPrs: { async read(number: number) { return { number, title: 'x', url: 'https://example.org', state: 'open', ci: 'passed', head: 'a' } }, async risky() { return false } } })
  })
  afterEach(() => { chats.stopAll(); fs.rmSync(tmp, { recursive: true, force: true }) })
  const idle = (id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))

  it('피드백에서 본 대화와 대화에서 본 피드백이 같은 연결이다. 보관한 대화도 나오고 지운 대화는 나오지 않는다', async () => {
    const maker = chats.create({ rid: '_app', text: '기록 파일을 한 번만 읽게' }).id
    await idle(maker)
    await chats.appSubmit(maker, { title: '캐시', body: '' })
    const number = chats.get(maker).pr!.number
    const owner = chats.handOff(KEY).id
    await idle(owner)
    await chats.feedbackAnswer(owner, { state: '확인 필요', note: `확인 필요\n#${number}가 합쳐진 뒤에 만든다.`, waits_pr: number })
    const roles = () => chats.linksOf({ key: KEY }).links.map((l) => [l.chat, l.role])
    expect(roles()).toEqual([[owner, 'owner'], [maker, 'maker']])
    expect(chats.linksOf({ chat: maker }).links.map((l) => [l.key, l.role])).toEqual([[KEY, 'maker']])
    expect(chats.linksOf({ chat: owner }).links.map((l) => [l.key, l.role])).toEqual([[KEY, 'owner']])
    // 대화의 PR (chatPrs.ts): 낸 PR과, 사용자와 에이전트의 말
    const source = await chats.prSource(maker)
    expect(source).toMatchObject({ made: [{ number }], elsewhere: false })
    expect(source.texts[0]).toBe('기록 파일을 한 번만 읽게')
    chats.archive(maker, true)
    expect(roles()).toEqual([[owner, 'owner'], [maker, 'maker']])
    chats.remove(maker)
    expect(roles()).toEqual([[owner, 'owner']])
  })

  it('다른 컴퓨터의 대화는 올린 줄에 있는 맡은 피드백과 지금 PR로 잇는다', async () => {
    const id = chats.handOff(KEY).id
    await idle(id)
    const file = JSON.stringify(JSON.parse((await chats.sharedFiles())[id]!))
    chats.remove(id)
    fs.rmSync(path.join(tmp, 'chats', 'deleted-chats.txt')) // 여기서 지운 것이 아니라 다른 컴퓨터에만 있는 대화로
    // 이름이 같은 옛 컴퓨터의 대화도 같다 (명세 186 PR 2)
    for (const machine of ['other-mac', machineName()]) {
      const share = path.join(tmp, `share-${machine}`), at = path.join(share, SHARE_ROOT, machine)
      fs.mkdirSync(at, { recursive: true })
      fs.writeFileSync(path.join(at, `${id}.json`), file)
      chats.shareDir = share
      expect(chats.linksOf({ key: KEY }).links.map((l) => [l.chat, l.role])).toEqual([[id, 'owner']])
      // 대화의 PR은 백업에 올린 앞줄에서도 찾는다
      fs.writeFileSync(path.join(at, `${id}.older.jsonl`), `${JSON.stringify({ n: 0, it: { kind: 'text', at: '2026-12-01T00:00:00.000Z', text: '앞부분의 #12' } })}\n`)
      expect((await chats.prSource(id)).texts[0]).toBe('앞부분의 #12')
    }
  })

  it('화면은 key와 chat 가운데 하나로 묻는다', async () => {
    const app = await buildApp({ roots: [], configDir: path.join(tmp, 'config'), feedbackDir: path.join(tmp, 'feedback') } as never)
    const ask = async (q: string) => { const r = await app.inject({ url: `/api/feedback/links?${q}` }); return [r.statusCode, r.json().links] }
    expect(await ask(new URLSearchParams({ key: KEY }).toString())).toEqual([200, []])
    expect((await ask(''))[0]).toBe(400)
    expect((await ask('key=a&chat=b'))[0]).toBe(400)
    await app.close()
  })
})

// 명세 155 PR 2: 만든 대화는 PR이 앱에 들어오고, 만듦으로 이어진 피드백을 모두 승인한 뒤에 보관한다
describe('연결로 보관하기', () => {
  const FIX = path.resolve(import.meta.dirname, '../../../fixtures/sandbox-feedback')
  const ONE = '2026-10-04 13:05 노트 화면 › 본문', TWO = '2026-10-04 10:15 사이드바 › 목차'
  const MIN = 60_000
  let tmp: string, fb: string, chats: CentralChats, clock: number, landed: boolean, merges: number
  let settings: typeof DEFAULT_AGENT_SETTINGS
  const runner: AgentRunner = async function* (): AsyncIterable<RunEvent> { yield { type: 'result', ok: true } as RunEvent }
  beforeEach(() => {
    clock = Date.now(); vi.spyOn(Date, 'now').mockImplementation(() => clock)
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-fbclose-')); fb = path.join(tmp, 'feedback')
    fs.cpSync(FIX, fb, { recursive: true })
    landed = false; merges = 0
    settings = { ...DEFAULT_AGENT_SETTINGS, feedback: 'manual', merge: 'never' }
    chats = new CentralChats({
      dir: path.join(tmp, 'chats'), runner, limit: 3, project: () => ({ repo: tmp, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {},
      app: { ...sampleAppWork(path.join(tmp, 'wt')), async prMerged() { return landed ? { sha: 'abc1234def' } : undefined }, async merge() { merges++; return { number: 234, sha: 'abc1234def' } } } as never,
      feedback: { dir: fb }, settings: () => settings, inApp: async () => true, prInApp: async (n) => n === 1704, prOnMain: async () => true, prOnGithub: async () => 'none',
    })
  })
  afterEach(() => { chats.stopAll(); vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true }) })
  const idle = (id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  const minutes = async (n: number) => { for (let i = 0; i < n; i++) { clock += MIN; await chats.tickFeedback() } }
  const maker = async () => {
    const id = chats.create({ rid: '_app', text: '기록 파일을 한 번만 읽게' }).id
    await idle(id)
    await chats.appSubmit(id, { title: '캐시', body: '' })
    return id
  }
  /** 피드백을 맡아 maker의 PR로 반영했다고 적은 대화 (처리 기록에 바로 적는다: 두 PR 확인은 다른 시험이 본다) */
  const handled = async (key: string, pr: number) => {
    const id = chats.handOff(key).id
    await idle(id)
    await chats.feedbackAnswer(id, { state: '반영', note: '수정 완료 (#1704)', pr: 1704 })
    const file = path.join(fb, 'status.yaml')
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('#1704', `#${pr}`))
    return id
  }
  const approve = (key: string) => { clock += 2 * MIN; setFeedbackReview(fb, key, '승인', undefined, new Date(clock)) }

  it('만든 피드백이 모두 승인되기 전에는 보관하지 않고, 승인되면 보관한다 (C5)', async () => {
    const id = await maker(), pr = chats.get(id).pr!.number
    await handled(ONE, pr); await handled(TWO, pr)
    expect(chats.linksOf({ chat: id }).links.map((l) => l.role)).toEqual(['maker', 'maker'])
    landed = true
    await minutes(12)
    expect(chats.get(id)).toMatchObject({ shipped: true })
    expect(chats.get(id).archived).toBeFalsy()
    approve(ONE)
    await minutes(2)
    expect(chats.get(id).archived).toBeFalsy()
    approve(TWO)
    await minutes(2)
    expect(chats.get(id).archived).toBe(true)
    expect(merges).toBe(0)
  })

  it('PR이 앱에 들어왔는지 묻는 사이에 승인이 풀렸으면 보관하지 않는다 (C5)', async () => {
    const id = await maker()
    await handled(ONE, chats.get(id).pr!.number)
    approve(ONE)
    landed = true
    ;(chats as unknown as { deps: { inApp: () => Promise<boolean> } }).deps.inApp = async () => { setFeedbackReview(fb, ONE, null); return true }
    await minutes(12)
    expect(chats.get(id)).toMatchObject({ shipped: true })
    expect(chats.get(id).archived).toBeFalsy()
  })

  it('피드백과 이어지지 않은 대화는 PR이 앱에 들어오면 전처럼 보관한다 (C6)', async () => {
    const id = await maker()
    await minutes(12)
    expect(chats.get(id).archived).toBeFalsy()
    landed = true
    await minutes(12)
    expect(chats.get(id).archived).toBe(true)
  })

  it('맡은 대화의 보관은 전과 같다: 합치기 설정이 「승인 뒤」면 제 PR이 앱에 들어온 것으로 보관한다 (C6)', async () => {
    const id = chats.handOff(ONE).id
    await idle(id)
    await chats.appSubmit(id, { title: '카드', body: '' })
    settings = { ...settings, merge: 'approved' }
    landed = true
    await minutes(12)
    expect(chats.get(id).archived).toBe(true)
  })

  it('기다리던 PR이 합쳐진 뒤 맡은 대화가 아직 처리를 적지 않았으면 만든 대화를 보관하지 않는다 (C5)', async () => {
    const id = await maker(), number = chats.get(id).pr!.number
    Object.assign(chats, { waitPrs: { async read() { return { number, title: 'x', url: 'https://example.org', state: landed ? 'merged' : 'open', ci: 'passed', head: 'a' } }, async risky() { return false } } })
    const owner = chats.handOff(ONE).id
    await idle(owner)
    await chats.feedbackAnswer(owner, { state: '확인 필요', note: `확인 필요\n#${number}가 합쳐진 뒤에 만든다.`, waits_pr: number })
    landed = true
    await minutes(12)
    expect(chats.get(id)).toMatchObject({ shipped: true })
    expect(chats.get(id).archived).toBeFalsy()
  })

  it('다른 피드백을 맡아 승인받았어도, 작업 목록으로 받아 만든 피드백이 승인 전이면 보관하지 않는다 (C5)', async () => {
    const owner = chats.handOff(ONE).id, id = chats.handOff(TWO).id
    await idle(owner); await idle(id)
    await chats.appSubmit(id, { title: '목차', body: '' })
    const stored = (chats as unknown as { chats: Map<string, { work?: unknown }> }).chats.get(owner)!
    stored.work = handed(ONE, id)
    await chats.feedbackAnswer(id, { state: '반영', note: `수정 완료 (#${chats.get(id).pr!.number})` })
    approve(TWO)
    landed = true
    await minutes(12)
    expect(chats.get(id)).toMatchObject({ shipped: true })
    expect(chats.get(id).archived).toBeFalsy()
    approve(ONE)
    await minutes(2)
    expect(chats.get(id).archived).toBe(true)
  })

  it('만든 피드백이 승인 전이어도 7일 손대지 않으면 보관한다 (C5)', async () => {
    const id = await maker()
    await handled(ONE, chats.get(id).pr!.number)
    landed = true
    await minutes(12)
    expect(chats.get(id).archived).toBeFalsy()
    clock += 8 * 24 * 60 * MIN
    await chats.tidy(clock)
    expect(chats.get(id).archived).toBe(true)
  })
})

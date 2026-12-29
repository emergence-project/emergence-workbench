// 처리 기록의 결과 PR (12/27 피드백 「처리 기록」): 어느 PR이 그 피드백을 고쳤는지 짐작하지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import type { AgentRunner, RunEvent } from './agentChats.js'
import { FeedbackChats } from './agentFeedbackTick.js'
import { sampleAppWork } from './appWorktree.js'
import { setFeedbackReview } from './feedback.js'
import { currentPr, keepPr, resultNumber } from './feedbackResultPr.js'

const pr = (number: number) => ({ number, url: `https://example.com/pull/${number}` })
const NEW = '2026-10-04 13:05 노트 화면 › 본문'

describe('결과 PR 고르기 (resultNumber)', () => {
  const both = { pr: pr(20), lastMerged: { pr: pr(10), sha: 'aaa' } }
  const wrote = (commit: string) => ({ state: '반영' as const, commit })

  it('PR이 하나뿐이면 번호가 없어도 그것이다. 없으면 적지 않는다', () => {
    expect(resultNumber({ pr: pr(20) }, undefined, '수정 완료')).toBe(20)
    expect(resultNumber({ pr: pr(20) }, wrote('#20'), '수정 완료')).toBe(20)
    expect(resultNumber({ lastMerged: { pr: pr(10), sha: 'aaa' } }, undefined, '수정 완료')).toBe(10)
    expect(resultNumber({ pr: pr(20) }, undefined, '수정 완료 (#999)')).toBe(20)
    expect(resultNumber({}, wrote('#10'), '수정 완료')).toBeUndefined()
    // 제 PR이 없어도 적혀 있던 번호를 다시 밝히면 잇는다. 괄호 안에 다른 번호가 있으면 아니다 (12/29)
    expect(resultNumber({}, wrote('#10'), '수정 완료 (#10)')).toBe(10)
    expect(resultNumber({}, wrote('#10'), '#10에 이어 수정 완료 (#20)')).toBeUndefined()
  })

  it('둘 이상이면 첫 줄이 밝힌 번호를 쓴다: 「(#20)」 · 「#20」', () => {
    for (const status of [undefined, wrote('#10'), wrote('#20')]) {
      for (const n of [10, 20]) {
        expect(resultNumber(both, status, `수정 완료 (#${n})\n고쳤다.`)).toBe(n)
        expect(resultNumber(both, status, `수정 완료 #${n}`)).toBe(n)
      }
      expect(resultNumber(both, status, '#10에 이어 수정 완료 (#20)')).toBe(20)
    }
  })

  it('둘 이상인데 밝히지 않았으면 짐작하지 않고, 고를 번호를 알려 거절한다', () => {
    for (const note of ['수정 완료', '수정 완료\n(#20)에서 고쳤다.', '수정 완료 (#999)', '수정 완료 #200', '#10과 #20 수정 완료']) {
      for (const status of [undefined, wrote('#10')]) expect(() => resultNumber(both, status, note)).toThrow(/#\d+ · #\d+/)
    }
    // 「확인 필요」 판에는 번호가 없어 앞 판을 본다
    expect(() => resultNumber(both, { state: '확인 필요', revised: [{ at: '2026-12-26T10:00', commit: '#10' }] }, '수정 완료')).toThrow(/#10 · #20/)
  })

  it('둘 이상이면 마지막에 적힌 번호가 지금 PR이어도 묻는다', () => {
    expect(() => resultNumber(both, wrote('#20'), '수정 완료')).toThrow(/\(#10 · #20\)/)
  })

  it('PR이 하나여도 적혀 있던 번호가 다르면 묻고, 둘 다 알린다', () => {
    expect(() => resultNumber({ pr: pr(20) }, wrote('#10'), '수정 완료')).toThrow(/\(#10 · #20\)/)
    expect(resultNumber({ pr: pr(20) }, wrote('#10'), '수정 완료 (#10)')).toBe(10)
  })

  it('물러난 PR을 차례로 모두 기억한다. 합침을 아직 알아채지 못했어도 남기고, 같은 PR이면 남기지 않는다', () => {
    const c: Parameters<typeof keepPr>[0] = { pr: pr(1), merged: 'a' }
    keepPr(c, 1)
    expect(c.lastMerged).toBeUndefined()
    keepPr(c, 2); c.pr = pr(2); delete c.merged
    keepPr(c, 3); c.pr = pr(3)
    expect(c).toEqual({ pr: pr(3), lastMerged: { pr: pr(2), sha: '' }, olderMerged: [{ pr: pr(1), sha: 'a' }] })
    expect(currentPr(c)).toEqual({ number: 3 })
    // 거절 글은 받아 줄 번호를 모두 알린다: 가장 앞 PR이 적혀 있어도 가운데 것을 빠뜨리지 않는다
    for (const status of [undefined, wrote('#1'), wrote('#3')]) expect(() => resultNumber(c, status, '수정 완료')).toThrow(/\(#1 · #2 · #3\)/)
    for (const n of [1, 2, 3]) expect(resultNumber(c, undefined, `수정 완료 (#${n})`)).toBe(n)
  })
})

describe('피드백 대화가 PR을 둘 이상 연 뒤의 처리 기록', () => {
  let tmp: string, fb: string, chats: FeedbackChats, next = 10
  const merged: number[] = [], asked: string[] = []
  const runner: AgentRunner = async function* (): AsyncIterable<RunEvent> { yield { type: 'result', ok: true } as RunEvent }
  const yaml = (file: string) => (YAML.parse(fs.readFileSync(path.join(fb, file), 'utf8')) as Record<string, Record<string, unknown>>)[NEW]
  const status = () => yaml('status.yaml')!
  const idle = (id: string) => vi.waitFor(() => expect(chats.get(id).state).not.toBe('running'))
  const approve = () => setFeedbackReview(fb, NEW, '승인', undefined, new Date(Date.now() + 120_000))

  beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-fbpr-'))
    fb = path.join(tmp, 'feedback')
    fs.cpSync(path.resolve(import.meta.dirname, '../../../fixtures/sandbox-feedback'), fb, { recursive: true })
    const base = sampleAppWork(path.join(tmp, 'wt'))
    chats = new FeedbackChats({
      dir: path.join(tmp, 'chats'), runner, limit: 1,
      project: () => ({ repo: tmp, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {},
      app: {
        ...base,
        async submit(...a) { return { ...(await base.submit(...a)), ...pr(next) } },
        async merge() { merged.push(next); return { number: next, sha: 'bbb' } },
        async shot() { return Buffer.from('png') },
      },
      feedback: { dir: fb }, settings: () => ({ ...DEFAULT_AGENT_SETTINGS, feedback: 'manual', merge: 'approved' }),
      prInApp: async (n) => n === 10,
      inApp: async (sha) => { asked.push(sha); return sha === 'bbb' },
    })
  })
  afterAll(() => { chats.stopAll(); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('상관없는 PR은 결과를 바꾸지 않고, 번호를 밝힌 PR만 결과가 되어 그 승인으로 합쳐진다', async () => {
    const id = chats.handOff(NEW).id
    await idle(id)
    await chats.appSubmit(id, { title: '고침', body: '' })
    const stored = (chats as unknown as { chats: Map<string, { merged?: string }> }).chats.get(id)!
    stored.merged = 'aaa'
    const done = [{ text: '보인다.', pr: true }]
    const say = (note: string) => chats.feedbackAnswer(id, { state: '반영', note, done_when: done })
    // PR이 하나뿐이면 전과 같이 번호가 없어도 된다
    await say('수정 완료')
    expect(status().commit).toBe('#10')

    // 상관없는 둘째 PR (아직 합치지 않음)
    next = 20
    await chats.appSubmit(id, { title: '다른 일', body: '' })
    expect(chats.get(id)).toMatchObject({ pr: { number: 20 } })

    // 번호 없는 「수정 완료」는 처리도, 함께 온 판정도, 그림도 적지 않는다
    const before = [status(), yaml('reviews.yaml'), fs.readdirSync(path.join(fb, 'pictures'))]
    await expect(say('수정 완료')).rejects.toThrow(/#10 · #20/)
    await expect(chats.feedbackAnswer(id, { verdict: '반려', verdictNote: '다시', state: '반영', note: '수정 완료', after: 'sidebar' })).rejects.toThrow(/#10 · #20/)
    expect([status(), yaml('reviews.yaml'), fs.readdirSync(path.join(fb, 'pictures'))]).toEqual(before)
    await say('수정 완료 (#10)')
    expect(status().commit).toBe('#10')

    // 수정 완료가 아닌 답은 번호를 묻지 않고, 적힌 번호를 지킨다: 앞서 합친 PR의 ✓(번호로 확인, feedbackFixedBy.ts)와 고친 뒤 그림
    await chats.feedbackAnswer(id, { done_when: [{ ...done[0]!, app: true }] })
    await chats.feedbackAnswer(id, { done_when: done, after: 'sidebar' })
    expect(status().commit).toBe('#10')
    // 이 항목에는 남길 때 그림이 없다: 후 한 장만 붙는다 (12/28 피드백). 전에는 저장만 하고 붙이지 않았다
    const shots = status().pictures as string[]
    expect(shots).toEqual([expect.stringMatching(/^pictures\/.*-sidebar-after\.png$/)])
    expect(fs.readFileSync(path.join(fb, shots[0]!), 'utf8')).toBe('png')

    // 「승인한 뒤」 합치기: #10의 승인은 상관없는 #20의 승인이 아니다. 합치지 않고 한 번 알린다
    approve()
    await chats.tickFeedback()
    expect(merged).toEqual([])
    expect(chats.get(id).items.at(-1)).toMatchObject({ kind: 'text', text: expect.stringMatching(/#10.*#20/) })

    // 「확인 필요」를 거쳐 와도 묻는다
    setFeedbackReview(fb, NEW, '진행', undefined)
    chats.handOff(NEW)
    await idle(id)
    await chats.feedbackAnswer(id, { state: '확인 필요', note: '확인 필요', ask: '더 할까요?' })
    await expect(say('수정 완료')).rejects.toThrow(/#10 · #20/)

    // #20으로 정말 다시 고쳤다: 번호를 밝히면 결과가 바뀌고, 그 승인으로 #20이 합쳐진다
    await say('수정 완료 #20')
    expect(status().commit).toBe('#20')
    await chats.tickFeedback()
    expect(merged).toEqual([])
    approve()
    await chats.tickFeedback()
    expect(merged).toEqual([20])
    expect(chats.get(id)).toMatchObject({ merged: 'bbb' })

    // 합쳐진 뒤에도 번호 없는 답은 묻고, ✓는 적힌 #20의 것이다 (#10으로 되돌아가지 않는다)
    await expect(say('수정 완료')).rejects.toThrow(/#10 · #20/)
    expect(status().commit).toBe('#20')
    asked.length = 0
    await chats.feedbackAnswer(id, { done_when: [{ ...done[0]!, app: true }] })
    expect(asked).toEqual(['bbb'])
  })
})

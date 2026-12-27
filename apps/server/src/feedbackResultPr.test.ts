// 처리 기록의 결과 PR (12/27 피드백 「처리 기록」): 피드백과 상관없는 PR을 뒤에 열어도 그 피드백을 고친 PR을 지킨다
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
import { keepMerged, ownPrs, resultPr } from './feedbackResultPr.js'

const pr = (number: number) => ({ number, url: `https://example.com/pull/${number}` })
const NEW = '2026-10-04 13:05 노트 화면 › 본문'

describe('결과 PR 고르기 (resultPr)', () => {
  const both = { pr: pr(20), lastMerged: { pr: pr(10), sha: 'aaa' } }

  it('첫 줄이 밝힌 이 대화의 PR이 가장 앞선다', () => {
    expect(resultPr(both, { state: '반영', commit: '#10' }, '수정 완료 (#20)\n다시 고쳤다.')).toEqual({ number: 20 })
    expect(resultPr(both, undefined, '수정 완료 (#10)')).toEqual({ number: 10, merged: 'aaa' })
  })

  it('밝히지 않으면 이미 적힌, 이 대화가 합친 PR을 지킨다. 앞 판에 적힌 것도 본다', () => {
    expect(resultPr(both, { state: '반영', commit: '#10' }, '수정 완료')).toEqual({ number: 10, merged: 'aaa' })
    expect(resultPr(both, { state: '확인 필요', revised: [{ at: '2026-12-26T10:00', commit: '#10' }] }, '수정 완료')).toEqual({ number: 10, merged: 'aaa' })
  })

  it('가장 최근에 적힌 번호를 따른다: 다시 고친 PR이 아직 열려 있어도, 앞 판의 옛 PR로 되돌아가지 않는다 (12/27 독립 검토)', () => {
    const moved = { state: '반영' as const, commit: '#20', revised: [{ at: '2026-12-26T10:00', commit: '#10' }] }
    const asked = { state: '확인 필요' as const, revised: [{ at: '2026-12-26T10:00', commit: '#10' }, { at: '2026-12-26T11:00', commit: '#20' }] }
    for (const status of [moved, asked]) {
      expect(resultPr(both, status, '수정 완료')).toEqual({ number: 20 })
      expect(resultPr(both, status)).toEqual({ number: 20 })
      expect(resultPr({ ...both, merged: 'bbb' }, status, '수정 완료')).toEqual({ number: 20, merged: 'bbb' })
      // 합쳐진 뒤 상관없는 셋째 PR을 열어도 #20
      expect(resultPr({ pr: pr(30), lastMerged: { pr: pr(20), sha: 'bbb' }, olderMerged: [{ pr: pr(10), sha: 'aaa' }] }, status, '수정 완료')).toEqual({ number: 20, merged: 'bbb' })
      // #20을 합치지 않고 닫아 새로 연 PR이 이어받았다: 옛 #10이 아니라 지금 PR
      expect(resultPr({ ...both, pr: pr(30) }, status, '수정 완료')).toEqual({ number: 30 })
    }
  })

  it('둘째 줄의 번호나 이 대화와 상관없는 번호는 결과로 읽지 않는다', () => {
    expect(resultPr(both, { state: '반영', commit: '#10' }, '수정 완료\n(#20)과 따로다.')).toMatchObject({ number: 10 })
    expect(resultPr(both, undefined, '수정 완료 (#999)')).toEqual({ number: 20 })
  })

  it('앞 PR의 기억이 없는 옛 대화도, 이미 적힌 번호를 첫 줄이 밝히면 그대로 둔다', () => {
    expect(resultPr({ pr: pr(20) }, { state: '반영', commit: '#10' }, '수정 완료 (#10)')).toEqual({ number: 10 })
  })

  it('적힌 것이 없으면 지금 PR, 없으면 마지막에 합친 PR', () => {
    expect(resultPr(both)).toEqual({ number: 20 })
    expect(resultPr({ lastMerged: { pr: pr(10), sha: '' } })).toEqual({ number: 10, merged: 'merged' })
    expect(resultPr({})).toBeUndefined()
  })

  it('합친 PR을 차례로 모두 기억하고, 합치지 않았거나 같은 PR이면 남기지 않는다', () => {
    const c: Parameters<typeof keepMerged>[0] = { pr: pr(1), merged: 'a' }
    keepMerged(c, 1)
    expect(c.lastMerged).toBeUndefined()
    keepMerged(c, 2); c.pr = pr(2); delete c.merged
    keepMerged(c, 3)
    expect(ownPrs(c)).toEqual([{ number: 2 }, { number: 1, merged: 'a' }])
    c.merged = 'b'
    keepMerged(c, 3); c.pr = pr(3); delete c.merged
    expect(ownPrs(c)).toEqual([{ number: 3 }, { number: 2, merged: 'b' }, { number: 1, merged: 'a' }])
  })
})

describe('피드백 대화가 상관없는 둘째 PR을 연 뒤의 처리 기록', () => {
  let tmp: string, fb: string, chats: FeedbackChats, next = 10
  const merged: string[] = [], asked: string[] = []
  const runner: AgentRunner = async function* (): AsyncIterable<RunEvent> { yield { type: 'result', ok: true } as RunEvent }
  const status = () => (YAML.parse(fs.readFileSync(path.join(fb, 'status.yaml'), 'utf8')) as Record<string, Record<string, unknown>>)[NEW]!
  const idle = (id: string) => vi.waitFor(() => expect(chats.get(id).state).not.toBe('running'))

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
        async merge(_dir, branch) { merged.push(branch); return { number: next, sha: 'bbb' } },
      },
      feedback: { dir: fb }, settings: () => ({ ...DEFAULT_AGENT_SETTINGS, feedback: 'manual', merge: 'approved' }),
      prInApp: async (n) => n === 10,
      inApp: async (sha) => { asked.push(sha); return true },
    })
  })
  afterAll(() => { chats.stopAll(); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('PR 번호는 피드백을 고친 PR을 지키고, 첫 줄이 새 PR을 밝히면 그것으로 바뀐다', async () => {
    const id = chats.handOff(NEW).id
    await idle(id)
    await chats.appSubmit(id, { title: '고침', body: '' })
    const stored = (chats as unknown as { chats: Map<string, { merged?: string }> }).chats.get(id)!
    stored.merged = 'aaa'
    const done = [{ text: '보인다.', pr: true }]
    await chats.feedbackAnswer(id, { state: '반영', note: '수정 완료 (#10)', done_when: done })
    expect(status().commit).toBe('#10')

    // 상관없는 둘째 PR (아직 합치지 않음)
    next = 20
    await chats.appSubmit(id, { title: '다른 일', body: '' })
    expect(chats.get(id)).toMatchObject({ pr: { number: 20 } })

    // 「확인 필요」를 거쳐 다시 와도 번호를 지킨다
    setFeedbackReview(fb, NEW, '진행', undefined)
    chats.handOff(NEW)
    await idle(id)
    await chats.feedbackAnswer(id, { state: '확인 필요', note: '확인 필요', ask: '더 할까요?' })
    expect(status().commit).toBeUndefined()
    await chats.feedbackAnswer(id, { state: '반영', note: '수정 완료', done_when: done })
    expect(status().commit).toBe('#10')

    // 앞서 합친 PR에 ✓를 단다: 지금 PR이 아니므로 번호로 확인한다 (feedbackFixedBy.ts)
    await chats.feedbackAnswer(id, { done_when: [{ ...done[0]!, app: true }] })
    expect(status().done_when).toEqual([{ ...done[0]!, app: expect.any(String) }])

    // 「승인한 뒤」 합치기: 지킨 번호(#10)의 승인은 상관없는 #20의 승인이 아니다. 합치지 않고 한 번 알린다
    setFeedbackReview(fb, NEW, '승인', undefined, new Date(Date.now() + 120_000))
    await chats.tickFeedback()
    expect(merged).toEqual([])
    expect(chats.get(id).items.at(-1)).toMatchObject({ kind: 'text', text: expect.stringMatching(/#10.*#20/) })

    // 정말 새 PR로 다시 고쳤으면 첫 줄이 밝힌다
    await chats.feedbackAnswer(id, { state: '반영', note: '수정 완료 (#20)', done_when: done })
    expect(status().commit).toBe('#20')

    // 그 뒤 번호 없는 답이 이어져도 #20이다: 명세만 보내기, 「수정 완료」 (#20이 열려 있을 때와 합쳐진 뒤)
    await chats.feedbackAnswer(id, { done_when: [...done, { text: '다시 고쳤다.', pr: true }] })
    expect(status().commit).toBe('#20')
    await chats.feedbackAnswer(id, { state: '반영', note: '수정 완료', done_when: done })
    expect(status().commit).toBe('#20')
    stored.merged = 'bbb'
    await chats.feedbackAnswer(id, { state: '반영', note: '수정 완료', done_when: done })
    expect(status().commit).toBe('#20')
    // ✓도 #20의 합친 커밋으로 확인한다
    await chats.feedbackAnswer(id, { done_when: [{ ...done[0]!, app: true }] })
    expect(asked).toEqual(['bbb'])
    // 다시 상관없는 PR을 열어도 #20을 지킨다
    next = 30
    await chats.appSubmit(id, { title: '또 다른 일', body: '' })
    await chats.feedbackAnswer(id, { state: '반영', note: '수정 완료', done_when: done })
    expect(status().commit).toBe('#20')
  })
})

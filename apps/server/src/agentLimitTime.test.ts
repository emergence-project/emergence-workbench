// 한도 오류가 풀리는 때 읽기 (명세 137 C1 · C2)
import { describe, expect, it } from 'vitest'
import { resetTime, waitsForReset } from './agentLimitTime.js'

const at = (s: string) => Date.parse(s)
const iso = (error: string, now: string) => { const r = resetTime(error, at(now)); return r === undefined ? undefined : new Date(r).toISOString() }

describe('한도가 풀리는 때', () => {
  it('실제 기록의 5시간 한도 글을 그 시간대로 읽는다', () => {
    expect(iso("You've hit your 5-hour limit · resets 1:20pm (Asia/Seoul)", '2026-12-23T03:00:00Z')).toBe('2026-12-23T04:20:00.000Z')
    expect(iso("You've hit your 5-hour limit · resets 1am (Asia/Seoul)", '2026-12-23T14:00:00Z')).toBe('2026-12-23T16:00:00.000Z')
  })
  it('방금 지난 시각은 내일이 아니다', () => {
    expect(iso("You've hit your 5-hour limit · resets 1:20pm (Asia/Seoul)", '2026-12-23T04:20:10Z')).toBe('2026-12-23T04:20:00.000Z')
  })
  it('날짜 · 해 넘김 · 서머타임 · 남은 시간도 읽는다', () => {
    expect(iso("You've hit your weekly limit · resets Dec 29, 3pm (Asia/Seoul)", '2026-12-25T00:00:00Z')).toBe('2026-12-29T06:00:00.000Z')
    expect(iso("You've hit your weekly limit · resets Jan 2 at 9am (Asia/Seoul)", '2026-12-30T00:00:00Z')).toBe('2027-01-02T00:00:00.000Z')
    expect(iso("You've hit your weekly limit · resets Mar 14 at 9am (America/New_York)", '2027-03-10T00:00:00Z')).toBe('2027-03-14T13:00:00.000Z')
    expect(iso('You have reached your usage limit. Try again in 3 hours 20 minutes.', '2026-12-25T00:00:00Z')).toBe('2026-12-25T03:20:00.000Z')
  })
  // 공개 소스의 모양: openai/codex codex-rs/protocol/src/error.rs (이 컴퓨터의 시간대로 적는다)
  it('Codex의 한도 글은 크레딧을 사라는 말이 있어도 기다리면 풀리는 한도다', () => {
    const now = new Date(2026, 11, 25, 1, 0).toISOString(), local = (...x: [number, number, number, number, number]) => new Date(...x).toISOString()
    const pro = (when: string) => `You've hit your usage limit. Visit https://chatgpt.com/codex/settings/usage to purchase more credits or try again ${when}.`
    expect(iso(pro('at 3:05 AM'), now)).toBe(local(2026, 11, 25, 3, 5))
    expect(iso(pro('at Dec 29th, 2026 3:05 PM'), now)).toBe(local(2026, 11, 29, 15, 5))
    expect(iso(pro('at Jan 2nd, 2027 12:35 AM'), now)).toBe(local(2027, 0, 2, 0, 35))
    expect(iso(pro('later'), now)).toBeUndefined()
    for (const e of [pro('at 3:05 AM'), pro('later'), "You've hit your usage limit. Upgrade your plan or add credits to continue, or try again after Aug 27, 00:08."]) expect(waitsForReset(e), e).toBe(true)
    for (const e of ["You've hit your usage limit. Your workspace is out of credits.", "You've hit your credit limit. Purchase more credits.", "You've hit your monthly spend limit. Purchase more credits or try again later."]) expect(waitsForReset(e), e).toBe(false)
  })
  it('읽지 못하면 없음이다 (모르는 시간대도)', () => {
    expect(iso('usage limit reached', '2026-12-25T00:00:00Z')).toBeUndefined()
    expect(iso("You've hit your 5-hour limit · resets 1:20pm (Mars/Base)", '2026-12-25T00:00:00Z')).toBeUndefined()
  })
  it('요일 이름이나 tomorrow가 있으면 시각만 보고 오늘로 읽지 않는다', () => {
    for (const when of ['Mon 9am (Asia/Seoul)', 'Thursday at 3:05 PM', 'tomorrow at 9am (Asia/Seoul)', '9am tomorrow']) expect(iso(`You've hit your weekly limit · resets ${when}`, '2026-12-25T00:00:00Z'), when).toBeUndefined()
    expect(iso("You've hit your weekly limit · resets Dec 29, 3pm (Asia/Seoul)", '2026-12-25T00:00:00Z')).toBe('2026-12-29T06:00:00.000Z')
  })
  it('돈의 한도는 기다려서 풀리는 한도가 아니다', () => {
    expect(waitsForReset("You've hit your 5-hour limit · resets 1:20pm (Asia/Seoul)")).toBe(true)
    expect(waitsForReset("You've hit your usage limit. Try again at 3:05 PM.")).toBe(true)
    for (const e of ["You've hit your monthly spend limit · resets Jan 1", "You've hit your team's shared budget limit", 'You have reached your specified API usage limits', 'Your credit balance is too low to access the Anthropic API', 'The model is overloaded']) expect(waitsForReset(e), e).toBe(false)
  })
})

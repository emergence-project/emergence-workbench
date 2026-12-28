import { describe, expect, it } from 'vitest'
import { convertedText } from './record-task.js'
import { endedUnanswered, hasNewAnswer,isDoneRecord, isTalkKind, isUserTurnRecord, lastAnsweringAgent, memoWaits } from './record-turn.js'

const said = (by: string, body = '글') => ({ by, at: '2026-10-14 10:40', body })

describe('기록의 차례 규칙 (화면과 서버가 함께 쓴다)', () => {
  it('질문 · 지시만 에이전트가 움직인다', () => {
    expect(['질문', '지시', '메모', '할 일', '하이라이트', '코멘트'].filter(isTalkKind)).toEqual(['질문', '지시'])
  })

  it('에이전트가 물은 것은 대기일 때만 사용자 차례', () => {
    expect(isUserTurnRecord({ kind: '질문', by: 'claude', state: '대기', answers: [] })).toBe(true)
    expect(isUserTurnRecord({ kind: '지시', by: 'codex', state: '대기', answers: [] })).toBe(true)
    expect(isUserTurnRecord({ kind: '질문', by: 'claude', state: '답함', answers: [said('사용자')] })).toBe(false)
    expect(isUserTurnRecord({ kind: '질문', by: 'claude', state: '끝냄', answers: [] })).toBe(false)
  })

  it('내가 쓴 것은 마지막 글이 에이전트의 답일 때 사용자 차례. 앱의 안내 줄은 건너뛴다', () => {
    expect(isUserTurnRecord({ kind: '질문', state: '대기', answers: [] })).toBe(false)
    expect(isUserTurnRecord({ kind: '질문', state: '답함', answers: [said('claude')] })).toBe(true)
    expect(isUserTurnRecord({ kind: '질문', state: '답함', answers: [said('claude'), said('앱')] })).toBe(true)
    expect(isUserTurnRecord({ kind: '지시', state: '대기', answers: [said('claude'), said('사용자')] })).toBe(false)
    expect(isUserTurnRecord({ kind: '질문', state: '끝냄', answers: [said('claude')] })).toBe(false)
    expect(lastAnsweringAgent({ answers: [said('codex'), said('앱')] })).toBe('codex')
    expect(lastAnsweringAgent({ answers: [said('codex'), said('사용자')] })).toBeUndefined()
    expect(lastAnsweringAgent({ answers: [] })).toBeUndefined()
  })

  it('질문 · 지시가 아닌 기록은 답이 달려도 사용자 차례가 아니다. 새 답 표시는 종류를 가리지 않는다', () => {
    expect(isUserTurnRecord({ kind: '메모', state: null, answers: [said('claude')] })).toBe(false)
    expect(hasNewAnswer({ state: null, answers: [said('claude')] })).toBe(true)
    // 에이전트가 물은 질문은 상단줄의 차례 점이 맡는다 (점 둘을 두지 않는다)
    expect(hasNewAnswer({ by: 'claude', state: '대기', answers: [said('사용자'), said('claude')] })).toBe(false)
    expect(isUserTurnRecord({ kind: '메모', by: 'claude', state: null, answers: [] })).toBe(false)
  })

  it('에이전트가 남긴 메모는 내가 단 글에 답이 왔을 때만 사용자 차례 (12/28)', () => {
    const memo = (...answers: ReturnType<typeof said>[]) => ({ kind: '메모' as const, by: 'claude', state: null, answers })
    expect(isUserTurnRecord(memo(said('사용자')))).toBe(false)
    expect(memoWaits(memo(said('사용자')))).toBe(true)
    expect(isUserTurnRecord(memo(said('사용자'), said('claude')))).toBe(true)
    expect(memoWaits(memo(said('사용자'), said('claude')))).toBe(false)
    expect(isUserTurnRecord({ ...memo(said('사용자'), said('claude')), state: '끝냄' })).toBe(false)
    // 내 메모와, 내가 말한 적 없는 메모는 아니다
    expect(memoWaits({ kind: '메모', state: null, answers: [said('사용자')] })).toBe(false)
    expect(isUserTurnRecord(memo(said('codex')))).toBe(false)
  })

  it('에이전트의 메모에 물은 것이 답 없이 끝나면 사용자 차례이고, 이어 적으면 다시 기다린다 (12/28)', () => {
    const memo = (...answers: ReturnType<typeof said>[]) => ({ kind: '메모' as const, by: 'claude', state: null, answers })
    const ended = memo(said('사용자'), said('앱', '그 대화가 멈췄습니다'))
    expect(endedUnanswered(ended)).toBe(true)
    expect(isUserTurnRecord(ended)).toBe(true)
    expect(isUserTurnRecord({ ...ended, state: '끝냄' })).toBe(false)
    expect(isUserTurnRecord(memo(...ended.answers, said('사용자')))).toBe(false)
    // 답이 온 뒤의 앱 줄, 작업으로 전환한 줄은 아니다
    expect(endedUnanswered(memo(said('사용자'), said('claude'), said('앱')))).toBe(false)
    expect(endedUnanswered(memo(said('사용자'), said('앱', convertedText('t-1'))))).toBe(false)
  })

  it('작업으로 전환한 것이 마지막 글이면 그 앞의 답은 세지 않고, 그 뒤로 에이전트가 이어 쓰면 다시 센다', () => {
    const converted = [said('claude'), said('앱', convertedText('t-1'))]
    expect(hasNewAnswer({ state: '답함', answers: converted })).toBe(false)
    expect(isUserTurnRecord({ kind: '지시', state: '답함', answers: converted })).toBe(false)
    expect(isUserTurnRecord({ kind: '지시', state: '답함', answers: [...converted, said('claude')] })).toBe(true)
  })

  it('완료: 끝냄, 그리고 에이전트가 물은 것에 내가 답한 것', () => {
    expect(isDoneRecord({ kind: '메모', state: '끝냄', answers: [] })).toBe(true)
    expect(isDoneRecord({ kind: '질문', by: 'claude', state: '답함', answers: [said('사용자')] })).toBe(true)
    expect(isDoneRecord({ kind: '질문', by: 'claude', state: '대기', answers: [] })).toBe(false)
    expect(isDoneRecord({ kind: '질문', state: '답함', answers: [said('claude')] })).toBe(false)
    expect(isDoneRecord({ kind: '할 일', by: 'claude', state: '답함', answers: [] })).toBe(false)
  })

  it('에이전트가 물은 것에 내가 답했는데 그 대화가 답 없이 끝나면, 완료가 아니라 사용자 차례다 (12/28)', () => {
    for (const kind of ['질문', '지시'] as const) {
      const ended = { kind, by: 'claude', state: '답함' as const, answers: [said('사용자'), said('앱', '그 대화가 멈췄습니다')] }
      expect([isUserTurnRecord(ended), isDoneRecord(ended)]).toEqual([true, false])
      // 사용자가 닫거나, 이어 적어 다시 보내면 사용자 차례에서 빠진다
      expect([isUserTurnRecord({ ...ended, state: '끝냄' }), isDoneRecord({ ...ended, state: '끝냄' })]).toEqual([false, true])
      const again = { ...ended, answers: [...ended.answers, said('사용자')] }
      expect([isUserTurnRecord(again), isDoneRecord(again)]).toEqual([false, true])
      // 작업으로 전환한 줄은 답 없이 끝난 것이 아니다
      const converted = { ...ended, answers: [said('사용자'), said('앱', convertedText('t-1'))] }
      expect([isUserTurnRecord(converted), isDoneRecord(converted)]).toEqual([false, true])
    }
  })
})

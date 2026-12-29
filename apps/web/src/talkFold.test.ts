import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { chatFold, isMergeNotice } from './talkFold'

describe('chatFold (자동 처리를 켠 항목의 맡은 대화, 12/25)', () => {
  const me = { kind: 'one', item: { kind: 'user' } }, answer = { kind: 'answer' }, proc = { kind: 'proc' }, edit = { kind: 'one', item: { kind: 'edit' } }
  const auto = { kind: 'one', item: { kind: 'user', auto: true } }, error = { kind: 'one', item: { kind: 'error' } }
  const say = (text: string) => ({ kind: 'one', item: { kind: 'text', text } }), merged = say('Merged PR #9. The app picks up the new version and restarts when idle.')
  it('지시 · 답만 글로 세어 마지막 두 글부터 보인다', () => {
    // 지시 · 과정 · 고친 파일 · 답 · 지시 · 과정 · 고친 파일 · 답: 마지막 지시(4)부터
    expect(chatFold([me, proc, edit, answer, me, proc, edit, answer])).toEqual({ shown: [4, 5, 6, 7], older: 2 })
    expect(chatFold([me, proc, answer, me, proc])).toEqual({ shown: [2, 3, 4], older: 1 })
  })
  it('내 마지막 말과 그 뒤의 답은 둘을 넘어도 보인다. 앱이 넣은 지시는 내 말이 아니다 (12/26)', () => {
    expect(chatFold([me, answer, me, answer, auto, answer, auto, answer])).toEqual({ shown: [2, 3, 4, 5, 6, 7], older: 2 })
  })
  it('도는 차례의 짧은 글은 가장 최근 하나만 보이고 내 마지막 말을 밀어내지 않는다 (12/26)', () => {
    // 답 · 내 말 · 과정 · 글 · 과정 · 글 · 과정 · 글 · 과정
    expect(chatFold([me, answer, me, proc, say('ㄱ'), proc, say('ㄴ'), proc, say('ㄷ'), proc])).toEqual({ shown: [2, 8, 9], older: 4 })
    // 짧은 글이 하나면 사이의 과정 줄을 접지 않는다
    expect(chatFold([me, proc, say('ㄱ'), proc])).toEqual({ shown: [0, 1, 2, 3], older: 0 })
    // 그 사이의 답과 오류는 보인다
    expect(chatFold([me, answer, auto, say('ㄱ'), error, proc, say('ㄴ')])).toEqual({ shown: [0, 1, 2, 4, 6], older: 1 })
  })
  it('내 말이 없으면 짧은 글은 최근 하나만 세어 마지막 두 글을 보인다', () => {
    expect(chatFold([answer, answer, say('ㄱ'), say('ㄴ')])).toEqual({ shown: [1, 3], older: 2 })
  })
  it('PR을 합쳤다는 앱 알림은 글로 세지 않는다 (12/26)', () => {
    // 지시 · 답 · 알림 · 질문: 알림이 아니라 답(1)부터
    expect(chatFold([me, answer, merged, me])).toEqual({ shown: [1, 2, 3], older: 1 })
    expect(chatFold([me, answer, merged])).toEqual({ shown: [0, 1, 2], older: 0 })
    // 에이전트가 합침을 말한 글은 센다
    expect(chatFold([me, answer, say('PR을 합쳤습니다(#9). 남은 일은 없습니다.'), me])).toEqual({ shown: [2, 3], older: 2 })
  })
  it('서버가 쓰는 합침 알림을 모두 알아본다', () => {
    const notices = ['agentFeedbackTick.ts', 'agentCentralReview.ts'].map((f) => {
      const src = fs.readFileSync(new URL(`../../server/src/${f}`, import.meta.url), 'utf8')
      return [...src.matchAll(/`((?:PR을 합쳤습니다\(#|Merged PR #)\$\{m\.number\}[^`]*)`/g)].map((m) => m[1]!.replace('${m.number}', '12'))
    })
    expect(notices.map((n) => n.length)).toEqual([2, 4])
    expect(notices.flat().filter((n) => !isMergeNotice(n))).toEqual([])
  })
  it('글이 둘 이하면 접지 않는다', () => {
    expect(chatFold([proc, me, proc, edit, answer])).toEqual({ shown: [0, 1, 2, 3, 4], older: 0 })
    expect(chatFold([])).toEqual({ shown: [], older: 0 })
  })
})

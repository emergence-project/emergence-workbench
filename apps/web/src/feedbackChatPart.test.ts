import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { ChatItem } from './api/agentChats'
import { feedbackChatPart, sinceReport } from './feedbackChatPart'

const A = '2026-10-04 10:15 사이드바 › 목차'
const B = '2026-10-04 10:20 상단바 › 검색'
const C = '2026-10-04 10:30 노트 › 표'

const user = (text: string) => ({ kind: 'user', text }) as ChatItem
const text = (t: string) => ({ kind: 'text', text: t }) as ChatItem
const step = (tool: string, summary: string) => ({ kind: 'step', tool, summary }) as ChatItem
const answer = (key: string) => step('feedback_answer', `${key} · 반영`)

describe('feedbackChatPart', () => {
  it('drops the hand-off prompt and keeps everything when not a bundle', () => {
    const items = [user('맡김 안내'), text('보겠습니다'), step('Read', 'a.ts')]
    expect(feedbackChatPart(items, A)).toEqual({ items: items.slice(1), whole: true })
  })

  it('splits a bundle at feedback_answer records', () => {
    const items = [user('맡김'), text('A 고침'), step('Edit', 'x'), answer(A), text('B 고침'), answer(B), text('C 보는 중')]
    const bundle = [A, B, C]
    expect(feedbackChatPart(items, A, bundle).items.map((i) => (i.kind === 'text' ? i.text : i.kind))).toEqual(['A 고침', 'step', 'step'])
    expect(feedbackChatPart(items, B, bundle).items.map((i) => (i.kind === 'text' ? i.text : i.kind))).toEqual(['B 고침', 'step'])
    // 아직 기록 전인 C는 끝의 임자 없는 마디를 갖는다
    expect(feedbackChatPart(items, C, bundle).items.map((i) => (i.kind === 'text' ? i.text : i.kind))).toEqual(['C 보는 중'])
  })

  it('consecutive records share the chunk', () => {
    const items = [user('맡김'), text('둘 다 고침'), answer(A), answer(B), text('끝')]
    expect(feedbackChatPart(items, A, [A, B]).items).toEqual(items.slice(1, 4))
    expect(feedbackChatPart(items, B, [A, B]).items).toEqual(items.slice(1, 4))
  })

  it('an answered item keeps an ownerless chunk only when it mentions the key', () => {
    const items = [user('맡김'), text('A 고침'), answer(A), text(`${A} 다시 확인`), text('마무리')]
    expect(feedbackChatPart(items, A, [A, B]).items.map((i) => (i.kind === 'text' ? i.text : i.kind))).toEqual(['A 고침', 'step', `${A} 다시 확인`, '마무리'])
  })

  it('shows the whole chat when no record carries a key (older chats)', () => {
    const items = [user('맡김'), text('고침'), step('feedback_answer', '반영')]
    expect(feedbackChatPart(items, A, [A, B])).toEqual({ items: items.slice(1), whole: true })
  })

  it('leaves out the prompts the app sends again, but keeps what the user typed', () => {
    const items = [user('맡김'), text('고침'), user(`새 글이 왔습니다.\n\n- key: ${A}\n- 차례인 이유: 진행`), text('이어서'), user('어떤 상황인데?')]
    expect(feedbackChatPart(items, A).items).toEqual([items[1], items[3], items[4]])
  })

  // 지시문을 가르는 꼴이 서버가 쓰는 글과 맞는지: 서버 파일의 첫 문장 · 빈 줄 · key 줄
  it('matches how the server writes the prompt', () => {
    const src = fs.readFileSync(new URL('../../server/src/agentPrompts.ts', import.meta.url), 'utf8')
    expect(src.match(/^\s*(return \[)?t\('[^'\n]*피드백 처리 규칙대로[^\n]*\),( '', \.\.\.feedbackLines|\n\s*'',\n\s*`- key: )/gm)).toHaveLength(2)
  })
})

describe('sinceReport', () => {
  const at = (it: ChatItem, t: string) => ({ ...it, at: t }) as ChatItem

  it('is quiet when the last turn wrote the report', () => {
    expect(sinceReport([user('맡김'), answer(A), text('맺음말')], A)).toBeUndefined()
    expect(sinceReport([user('맡김'), text('보는 중')], A)).toBeUndefined()
  })

  it('gives the last agent text once the user said more after the report', () => {
    const items = [user('맡김'), answer(A), text('맺음말'), user('어떤 상황인데?')]
    expect(sinceReport(items, A)).toBeUndefined()
    const last = at(text('거의 다 만들었습니다'), '2026-12-23T01:48:00Z')
    expect(sinceReport([...items, last], A)).toEqual({ at: '2026-12-23T01:48:00Z', text: '거의 다 만들었습니다' })
    expect(sinceReport([...items, last, answer(A), text('끝')], A)).toBeUndefined()
  })

  // 앱이 이어 맡기며 보낸 지시문은 사용자의 말이 아니다: 그 뒤의 에이전트 글만으로는 줄이 서지 않는다
  it('does not count the prompt the app sends again as the user speaking', () => {
    const again = user(`이 대화가 맡은 피드백 항목에 새 글이 왔습니다. 피드백 처리 규칙대로 이어서 처리해 주세요.\n\n- key: ${A}\n- 차례인 이유: 진행`)
    const items = [user('맡김'), answer(A), text('맺음말'), again, at(text('이어서 보는 중입니다'), '2026-12-23T02:00:00Z')]
    expect(sinceReport(items, A)).toBeUndefined()
    // 사용자가 그 뒤에 직접 말하면 다시 선다
    const last = at(text('고치는 중입니다'), '2026-12-23T02:05:00Z')
    expect(sinceReport([...items, user('언제 끝나?'), last], A)).toEqual({ at: '2026-12-23T02:05:00Z', text: '고치는 중입니다' })
  })

  // 앱이 보내는 알림(CI 실패 · main과 부딪힘)의 글은 서버 파일에서 읽는다: 서버가 글을 바꾸거나 알림을 더하면 여기서 걸린다
  it('does not count the resume line and the report nudge the app sends as the user speaking', () => {
    const later = { ...text('이어서 고치는 중입니다'), at: '2026-12-23T02:00:00Z' } as ChatItem
    for (const flag of [{ resumed: true }, { nudge: true }]) {
      const sent = { ...user('앱이 다시 켜졌습니다. 멈춘 데서 이어서 해 주세요.'), ...flag } as ChatItem
      expect(sinceReport([user('맡김'), answer(A), text('맺음말'), sent, later], A)).toBeUndefined()
    }
  })

  it('does not count the notices the app sends (CI failed, conflict) as the user speaking', () => {
    const src = ['agentFeedbackTick', 'prClashChats'].map((f) => fs.readFileSync(new URL(`../../server/src/${f}.ts`, import.meta.url), 'utf8')).join('\n')
    const sends = src.split('\n').filter((l) => l.includes('this.send('))
    const notices = sends.flatMap((l) => {
      const m = /text: t\((['`])((?:\\.|(?!\1).)*)\1(?:\.trim\(\))?, (['`])((?:\\.|(?!\3).)*)\3/.exec(l)
      return m ? [m[2]!, m[4]!] : []
    }).map((s) => s.replace('${c.ciRetries}', '1').replace("${ck.log ?? ''}", 'log').replaceAll('${pr}', '7').replaceAll('${nums}', '#9').replaceAll('\\`', '`'))
    // 알림 다섯(한국어 · 영어)과 이어 맡기는 지시문 하나: 보내는 곳이 늘면 그 글도 사용자의 말에서 빼야 한다
    expect(notices).toHaveLength(10)
    expect(sends.filter((l) => !l.includes('text: t(')).map((l) => /text: (\w+)\(/.exec(l)?.[1])).toEqual(['feedbackAgainPrompt'])
    for (const notice of notices) {
      expect(sinceReport([user('맡김'), answer(A), text('맺음말'), user(notice), at(text('고치는 중입니다'), '2026-12-23T02:00:00Z')], A), notice).toBeUndefined()
    }
    // 「합치기 요청」가 보내는 글 (명세 145, feedbackWaits.ts mergeAskText)
    const prepare = fs.readFileSync(new URL('../../server/src/feedbackWaits.ts', import.meta.url), 'utf8').split('\n').map((l) => /^ {2}`((?:다른 피드백이 PR|Another feedback item).*)`[,)]/.exec(l)?.[1]).filter((s) => s !== undefined)
    expect(prepare).toHaveLength(2)
    for (const s of prepare) {
      const sent = s.replaceAll('${number}', '234').replaceAll('\\n', '\n')
      expect(sinceReport([user('맡김'), answer(A), text('맺음말'), user(sent), at(text('준비하는 중입니다'), '2026-12-23T02:00:00Z')], A), sent).toBeUndefined()
    }
  })
})

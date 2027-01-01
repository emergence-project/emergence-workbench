import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { FeedbackItem } from './api'
import { ApproveButton, JudgeButton, waitingText } from './FeedbackAnswer'

const item = (status: object): FeedbackItem =>
  ({ key: 'k', date: '2026-12-23', time: '10:00', target: '피드백', n: 1, text: '', kind: '수정', status: { state: '반영', note: '', ...status } }) as unknown as FeedbackItem

const met = { text: '목록이 보인다', pr: true }
const left = { text: '폰에서도 보인다' }

// 「승인」을 그리는 곳은 여기 하나다: 지금 처리 카드 · 크게 보기 창의 입력란(inline) · 폰이 함께 쓴다
describe('ApproveButton', () => {
  it('shows on a result whose done-when conditions all passed', () => {
    expect(renderToStaticMarkup(<ApproveButton e={item({ done_when: [met] })} />)).toContain('data-ui="처리 승인"')
    expect(renderToStaticMarkup(<ApproveButton e={item({ done_when: [met] })} inline />)).toContain('data-ui="처리 승인"')
    expect(renderToStaticMarkup(<ApproveButton e={item({})} inline />)).toContain('data-ui="처리 승인"')
  })

  // 일부 반영의 승인은 서버가 거절한다(feedbackVerdict.ts): 누르면 오류만 뜨는 버튼을 어느 자리에도 두지 않는다
  it('is not drawn anywhere for a partly done result', () => {
    const e = item({ done_when: [met, left] })
    expect(renderToStaticMarkup(<ApproveButton e={e} />)).toBe('')
    expect(renderToStaticMarkup(<ApproveButton e={e} inline />)).toBe('')
    expect(renderToStaticMarkup(<ApproveButton e={e} onOpinion={() => undefined} />)).toBe('')
  })
})

// 자동 처리를 꺼 두고 맡기지 않았으면 기다려도 답이 오지 않는다 (12/28)
it('waitingText says who has to act before an answer comes', () => {
  expect(waitingText(true, true)).toContain('맡기면 답합니다')
  expect(waitingText(false, true)).toContain('차례가 끝나면')
  expect(waitingText(false, false)).toContain('관리자가 읽으면')
})

// 일부 반영에서 통과한 것만 승인 (12/26 사용자 결정): 두 버튼이 무엇에 하는지 수로 말한다
describe('JudgeButton on a partly done result', () => {
  const draw = (e: FeedbackItem) => renderToStaticMarkup(<JudgeButton e={e} verdict="진행" />)
  it('offers to approve what passed and to go ahead with what is left', () => {
    const html = draw(item({ done_when: [met, left] }))
    expect(html).toContain('통과한 1개 승인')
    expect(html).toContain('남은 1개 진행')
  })
  it('has nothing to approve before any condition passes or once they are approved', () => {
    expect(draw(item({ done_when: [left] }))).not.toContain('통과한 조건 승인')
    const after = { ...item({ done_when: [met, left] }), review: { verdict: '승인', at: '2026-12-23T11:00', approved: [met.text] } } as FeedbackItem
    expect(draw(after)).not.toContain('통과한 조건 승인')
    expect(draw(after)).toContain('남은 1개 진행')
  })
  // 맡은 대화가 일하는 중 (12/26 피드백 21:49): 일을 시키는 버튼만 막는다
  it('holds only the go-ahead while the conversation works', () => {
    const buttons = (html: string) => Object.fromEntries([...html.matchAll(/<button[^>]*data-ui="([^"]+)"[^>]*>/g)].map(([tag, ui]) => [ui, tag.includes(' disabled=""')]))
    expect(buttons(renderToStaticMarkup(<JudgeButton e={item({ done_when: [met, left] })} verdict="진행" hold="일하는 중" />))).toEqual({ '통과한 조건 승인': false, '이대로 진행': true })
    expect(buttons(renderToStaticMarkup(<JudgeButton e={item({ done_when: [met] })} verdict="승인" hold="일하는 중" />))).toEqual({ '처리 승인': false })
  })
  // 「내가 확인」 조건만 남음 (12/28): 닫을 수 있고, 고침이 앱에 없으면 통과한 것부터 승인해 합치게 할 수 있다
  it('closes when only my own checks are left, and offers the passed ones first while the fix is not in the app', () => {
    const e = (inApp: boolean) => ({ ...item({ done_when: [met, { text: '맥 앱 창에서도 같다', user: true }] }), inApp }) as FeedbackItem
    const html = (x: FeedbackItem) => renderToStaticMarkup(<JudgeButton e={x} verdict="승인" />)
    expect(html(e(true))).toContain('확인 · 닫기')
    expect(html(e(true))).not.toContain('통과한 조건 승인')
    expect(html(e(false))).toContain('통과한 1개 승인')
    expect(renderToStaticMarkup(<ApproveButton e={e(false)} />)).toContain('통과한 1개 승인')
  })
  // 크게 본 시안 (1/2): 진행에 적힐 시안 이름이 버튼에 보인다. 닫는 버튼에는 이름을 적지 않는다
  it('names the mockup it goes ahead with', () => {
    const html = (verdict: '진행' | '승인', status: object) => renderToStaticMarkup(<JudgeButton e={item(status)} verdict={verdict} mockup="card-b" />)
    expect(html('진행', { state: '확인 필요' }).replace(/<[^>]+>/g, '')).toBe('card-b로 진행')
    expect(html('승인', { done_when: [met] })).not.toContain('card-b')
  })
  it('leaves an ordinary go-ahead alone', () => {
    expect(draw(item({ state: '확인 필요' }))).toContain('이대로 진행')
  })
})

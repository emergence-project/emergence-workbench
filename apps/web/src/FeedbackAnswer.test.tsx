import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { FeedbackItem } from './api'
import { ApproveButton } from './FeedbackAnswer'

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

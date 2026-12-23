// 「이 대화」 기본정보의 CI 줄 (12/23 피드백): 도는 중 · 통과 · 실패
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ChatCi } from './AgentChatCi'

const text = (html: string) => html.replace(/<[^>]+>/g, '')

describe('CI 줄', () => {
  it('도는 중이면 걸린 시간을, 통과면 이름만 보인다', () => {
    const since = new Date(Date.now() - 4 * 60_000).toISOString()
    expect(text(renderToStaticMarkup(<ChatCi checks={{ state: 'pending', since }} />))).toBe('CI도는 중 · 4분')
    expect(text(renderToStaticMarkup(<ChatCi checks={{ state: 'pending' }} />))).toBe('CI도는 중')
    expect(text(renderToStaticMarkup(<ChatCi checks={{ state: 'passed', since }} />))).toBe('CI통과')
  })
  it('실패면 떨어진 검사를 셋까지 보이고, 주소가 있으면 GitHub 기록으로 잇는다', () => {
    const failed = [{ name: 'test', link: 'https://example.test/run/1' }, { name: 'b' }, { name: 'c' }, { name: 'd' }]
    const html = renderToStaticMarkup(<ChatCi checks={{ state: 'failed', failed }} />)
    expect(text(html)).toBe('CI실패 · test · b · c · 외 1개')
    expect(html).toContain('href="https://example.test/run/1"')
    expect(html.match(/<a /g)).toHaveLength(1)
  })
})

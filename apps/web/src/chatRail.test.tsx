// 대화를 연 에이전트 화면의 오른쪽 레일 (12/27): 정보만 구분선 위에, 대화 화면에만 있는 단추는 아래에
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { ChatRailButtons, type ChatRailItem } from './chatRail'

const item = (key: string, more: Partial<ChatRailItem> = {}): ChatRailItem => ({ key, ui: `${key} 버튼`, icon: null, tip: `${key} 설명`, label: key, on: false, onClick: () => {}, ...more })

it('구분선 위에 정보, 아래에 나머지를 두고 켜진 칸과 흐린 칸을 알린다', () => {
  const html = renderToStaticMarkup(<ChatRailButtons above={[item('info')]} below={[item('work', { on: true }), item('changes', { disabled: true }), item('terminal')]} />)
  const [above = '', below = ''] = html.split('<span class="rail-hr"></span>')
  const modes = (h: string) => [...h.matchAll(/data-mode="([^"]+)"/g)].map((m) => m[1])
  expect(modes(above)).toEqual(['info'])
  expect(modes(below)).toEqual(['work', 'changes', 'terminal'])
  expect(html.match(/aria-pressed="true"/g)).toHaveLength(1)
  expect(below).toMatch(/data-mode="work"[^>]*aria-pressed="true"/)
  expect(below).toMatch(/data-mode="changes"[^>]*disabled/)
})

// 대화의 도구 (2027-01-01 사용자 승인 시안 tools-top). 눌러 옮겨 가고 적던 글이 남는 것은 브라우저 검사(scripts/shots/chat-rail.mjs의 chat-tools)가 본다
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { ToolsButton, ToolsGrid, type ToolItem } from './ChatTools'

const items: ToolItem[] = [{ key: 'info', icon: null, label: '이 대화' }, { key: 'records', icon: null, label: '기록', count: 2, countLabel: '내 차례 2' }, { key: 'terminal', icon: null, label: '터미널', count: 0 }]

it('도구는 준 칸만 이름과 함께 그 차례로 보이고, 지금 칸이 켜진다', () => {
  const html = renderToStaticMarkup(<ToolsGrid items={items} now="records" onPick={() => {}} />)
  expect([...html.matchAll(/data-mode="([^"]+)"/g)].map((m) => m[1])).toEqual(['info', 'records', 'terminal'])
  expect(html).toMatch(/data-mode="records"[^>]*aria-pressed="true"/)
  expect(html.match(/rail-count/g)).toHaveLength(1)
  expect(html).toContain('aria-label="내 차례 2">2<')
})
it('내 차례 수는 단추 밖 옆에 있고, 없으면 없다', () => {
  expect(renderToStaticMarkup(<ToolsButton on={false} turns={3} onClick={() => {}} />)).toMatch(/<\/button><span class="rail-count"[^>]*>3</)
  expect(renderToStaticMarkup(<ToolsButton on turns={0} onClick={() => {}} />)).not.toContain('rail-count')
})

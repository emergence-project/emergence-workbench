// 오른쪽 레일의 단추 (12/27 시안 right-rail-v3): 구분선 위는 늘 있는 단추, 아래는 연 것에 따라 달라지는 단추, 확장은 그 아래 한 묶음
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { RailButtons, type RailItem } from './railButtons'

const item = (key: string, more: Partial<RailItem> = {}): RailItem => ({ key, icon: null, tip: `${key} 설명`, label: key, on: false, onClick: () => {}, ...more })
const html = (p: Parameters<typeof RailButtons>[0]) => renderToStaticMarkup(<RailButtons {...p} />)
const modes = (h: string) => [...h.matchAll(/data-mode="([^"]+)"/g)].map((m) => m[1])
const common = [item('agent'), item('info')]

it('구분선 위에 에이전트와 정보, 아래에 그 화면의 단추, 그 아래에 확장', () => {
  const parts = html({ common, own: [item('records', { count: 2, countLabel: '내 차례 2' }), item('review', { on: true })], exts: [item('ext:verification')] }).split(/<span class="rail-hr"[^>]*><\/span>/)
  expect(parts.map(modes)).toEqual([['agent', 'info'], ['records', 'review'], ['ext:verification']])
  expect(parts[1]).toMatch(/data-mode="review"[^>]*aria-pressed="true"/)
  expect(parts[1]).toContain('aria-label="내 차례 2">2<')
})
it('아래에 둘 단추가 없으면 구분선도 없다', () => {
  expect(html({ common })).not.toContain('rail-hr')
})

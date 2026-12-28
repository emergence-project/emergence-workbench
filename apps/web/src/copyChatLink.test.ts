import { expect, it } from 'vitest'
import { chatLinkParts } from './copyChatLink'

// 실제로 복사해 붙이는 차례는 브라우저 검사가 본다: scripts/shots/chat-links.mjs
const BASE = 'http://127.0.0.1:5174/#/home'

it('copies the address as text and the title as the link name', () => {
  expect(chatLinkParts({ id: '2026-12-28-0a1b2c3d', title: '메뉴 "잘림" & 수정' }, BASE)).toEqual({
    plain: 'http://127.0.0.1:5174/#/agent/2026-12-28-0a1b2c3d',
    html: '<a href="http://127.0.0.1:5174/#/agent/2026-12-28-0a1b2c3d">메뉴 &quot;잘림&quot; &amp; 수정</a>',
  })
})

it('drops marks that would break the link, and names an empty title by its id', () => {
  expect(chatLinkParts({ id: 'a1', title: '인용 [1]과 $x$ <b>' }, BASE).html).toContain('>인용 1 과 x b</a>')
  expect(chatLinkParts({ id: 'a1', title: '[]' }, BASE).html).toContain('>a1</a>')
})

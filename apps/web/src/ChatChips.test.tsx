import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AttachTile, ImageCard } from './ChatChips'
import type { ImageIn } from './api'

const im: ImageIn = { type: 'image/png', data: 'AAAA' }

describe('입력란의 첨부 타일 (12/25 시안 attach A)', () => {
  it('글 첨부: 종류 기호 · 종류 이름, 그 아래 이름, × 는 그림 카드와 같은 단추', () => {
    const html = renderToStaticMarkup(<AttachTile kind="terminal" label="$ pnpm test" title="$ pnpm test\nok" open={false} onOpen={() => {}} onRemove={() => {}} />)
    expect(html).toContain('data-ui="첨부 칩"')
    expect(html).toContain('ac-tile-ico')
    expect(html).toMatch(/ac-tile-kind">터미널</)
    expect(html).toMatch(/ac-tile-name">\$ pnpm test</)
    expect(html).toContain('ac-thumb-x')
    expect(html).toContain('aria-expanded="false"')
  })
  it('딸린 그림이 있으면 종류 기호 자리에 작은 그림', () => {
    const html = renderToStaticMarkup(<AttachTile kind="element" label="입력란" title="입력란" im={im} open onOpen={() => {}} onRemove={() => {}} />)
    expect(html).toContain('ac-tile-pic')
    expect(html).not.toContain('ac-tile-ico')
    expect(html).toContain('ac-tile on')
  })
  it('고른 글에 적은 말이 있으면 고른 글 아래에 함께 보인다 (12/26)', () => {
    const html = renderToStaticMarkup(<AttachTile kind="selection" label="고른 문장" title="고른 문장" note="왜 그럴까?" open={false} onOpen={() => {}} onRemove={() => {}} />)
    expect(html).toContain('ac-tile has-note')
    expect(html).toMatch(/ac-tile-name">고른 문장<\/span><span class="ac-tile-note">왜 그럴까\?</)
  })
  it('글 타일과 그림 카드는 같은 첨부 칩 이름이고 같은 × 단추를 쓴다', () => {
    const tile = renderToStaticMarkup(<AttachTile kind="note" label="노트" title="a.md" open={false} onOpen={() => {}} onRemove={() => {}} />)
    const card = renderToStaticMarkup(<ImageCard im={{ ...im, name: '그림' }} open={false} onOpen={() => {}} onRemove={() => {}} />)
    for (const h of [tile, card]) { expect(h).toContain('data-ui="첨부 칩"'); expect(h).toContain('class="ac-thumb-x"') }
  })
})

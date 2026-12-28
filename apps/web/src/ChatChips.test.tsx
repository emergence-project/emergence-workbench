import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AttachTile, ChipPeek, ImageCard, imageSrc, peekPlace, withNote } from './ChatChips'
import type { Attach, ImageIn } from './api'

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
    const card = renderToStaticMarkup(<ImageCard src={imageSrc(im)} name="그림" open={false} onOpen={() => {}} onRemove={() => {}} />)
    for (const h of [tile, card]) { expect(h).toContain('data-ui="첨부 칩"'); expect(h).toContain('class="ac-thumb-x"') }
    expect(card).not.toContain('ac-thumb-n')
  })
  it('그림에서 영역을 골라 모은 댓글은 그 영역의 그림과 번호로 보인다 (12/28)', () => {
    const html = renderToStaticMarkup(<ImageCard src="data:x" name="a ①" n="①" open={false} onOpen={() => {}} onRemove={() => {}} />)
    expect(html).toMatch(/ac-thumb-n"[^>]*>①</)
    expect(html).toContain('<img src="data:x"')
  })
})

describe('펼친 첨부 칩 (12/28)', () => {
  const quote: Attach = { kind: 'selection', ref: 'a.md:3', label: '고른 문장', text: '고른 문장' }
  const no = () => {}
  const peek = (a: Attach, onNote?: (v: string) => void, pic?: ImageIn & { name: string }) => renderToStaticMarkup(<ChipPeek a={a} im={pic} onNote={onNote} onDone={no} onDropImage={no} onRemove={no} />)
  it('고른 글에 적은 말은 입력칸이고, 말 없이 붙인 것에도 입력칸이 있다', () => {
    expect(peek({ ...quote, note: '왜 그럴까?' }, no)).toMatch(/<textarea[^>]*>왜 그럴까\?<\/textarea>/)
    expect(peek(quote, no)).toMatch(/<textarea[^>]*><\/textarea>/)
    expect(peek({ kind: 'note', ref: 'a.md', label: '노트' })).not.toContain('<textarea')
  })
  it('첨부 제거는 칩과 같은 × 단추 하나이고, 그림 제거는 글 단추로 남는다', () => {
    const html = peek({ kind: 'element', ref: 'x', label: '입력란', text: '입력란' }, undefined, { ...im, name: '그림' })
    expect(html).toMatch(/class="ac-thumb-x tip-end"[^>]*aria-label="첨부 제거"/)
    expect(html).not.toContain('>첨부 제거<')
    expect(html).toContain('>그림 제거<')
  })
  it('입력란 위가 좁고 아래가 넓으면 아래로 열고, 남은 자리 안에 든다 (12/28 새 대화)', () => {
    expect(peekPlace(74, 650, 958)).toEqual({ down: true, maxHeight: 479 })
    expect(peekPlace(74, 300, 958)).toEqual({ down: true, maxHeight: 284 })
    // 대화 아래에 붙은 입력란은 위로. 위가 좁아도 아래가 더 좁으면 그대로 위로
    expect(peekPlace(700, 30, 958)).toEqual({ down: false, maxHeight: 479 })
    expect(peekPlace(200, 30, 958)).toEqual({ down: false, maxHeight: 184 })
  })
  it('말을 고치거나 더하고, 모두 지우면 고른 글만 남는다', () => {
    expect(withNote({ ...quote, note: '앞' }, '뒤')).toEqual({ ...quote, note: '뒤' })
    expect(withNote(quote, '더한 말')).toEqual({ ...quote, note: '더한 말' })
    expect(withNote({ ...quote, note: '앞' }, ' ')).toEqual(quote)
  })
})

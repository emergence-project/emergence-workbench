import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LinkChip } from './LinkChip'
import { PickChip } from './PickChip'

const html = renderToStaticMarkup
const noop = () => {}

describe('칩 규칙의 부품 (12/27)', () => {
  it('링크 칩의 색은 갈 곳의 종류, 파일은 종류 기호의 흰 칩', () => {
    expect(html(<LinkChip kind="concept" onClick={noop}>노트</LinkChip>)).toMatch(/^<button type="button" class="doc-chip link-chip lc-research">/)
    expect(html(<LinkChip kind="task" onClick={noop}>지시</LinkChip>)).toContain('lc-work')
    expect(html(<LinkChip path="src/lattice.jl" onClick={noop}>lattice.jl</LinkChip>)).toMatch(/lc-file fk-code/)
  })
  it('누를 수 없으면 버튼이 아니고, 없는 글은 missing', () => {
    expect(html(<LinkChip kind="concept" missing>노트</LinkChip>)).toMatch(/^<span class="doc-chip link-chip lc-research missing">/)
  })
  it('빼기 ×는 칩 밖의 버튼이다 (버튼 안에 버튼을 두지 않는다)', () => {
    const h = html(<LinkChip path="a.pdf" onClick={noop} onRemove={noop} removeName="a.pdf">a.pdf</LinkChip>)
    expect(h).toMatch(/<\/span><\/button><button type="button" class="ac-chip-x"/)
    expect(h).toMatch(/aria-label="[^"]*a\.pdf[^"]*"/)
  })
  it('고르기 알약은 on을 줄 때만 켜짐을 읽어 준다', () => {
    expect(html(<PickChip on>할 일로</PickChip>)).toMatch(/aria-pressed="true" class="pop-chip pick on"/)
    expect(html(<PickChip on={false}>할 일로</PickChip>)).toMatch(/aria-pressed="false" class="pop-chip pick"/)
    expect(html(<PickChip>＋ 노트</PickChip>)).not.toContain('aria-pressed')
  })
})

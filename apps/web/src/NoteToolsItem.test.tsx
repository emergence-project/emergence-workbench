// 권한 메뉴의 「노트 쓰기 허용」 (명세 112)
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { NoteToolsItem } from './NoteToolsItem'

const html = (on: boolean, readOnly = false) => renderToStaticMarkup(<NoteToolsItem on={on} readOnly={readOnly} onChange={() => undefined} />)

describe('노트 쓰기 허용', () => {
  it('켬 · 끔을 화면 읽기 프로그램에도 알린다', () => {
    expect(html(true)).toMatch(/role="menuitemcheckbox" aria-checked="true"/)
    expect(html(false)).toMatch(/role="menuitemcheckbox" aria-checked="false"/)
  })
  it('읽기 전용이면 누를 수 없고 까닭을 보인다', () => {
    expect(html(true, true)).toContain('disabled')
    expect(html(true, true)).toContain('읽기 전용에서는')
    expect(html(true)).not.toContain('disabled')
  })
})

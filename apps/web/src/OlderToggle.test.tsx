import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PastHead } from './OlderToggle'

const show = (trimmed: number | undefined, older: number | undefined, open = false) => renderToStaticMarkup(<PastHead chat={{ trimmed, older }} open={open} onToggle={() => undefined} />)

describe('긴 대화의 맨 위 (12/26: 잘린 앞줄을 저장하고 펼쳐 본다)', () => {
  it('잘린 줄이 없으면 아무것도 없다', () => expect(show(undefined, undefined)).toBe(''))
  it('저장한 앞줄은 「이전 n개」로 편다', () => {
    expect(show(5, 5)).toContain('이전 5개')
    expect(show(5, 5)).toContain('aria-expanded="false"')
    expect(show(5, 5, true)).toContain('이전 5개 접기')
    expect(show(5, 5, true)).not.toContain('볼 수 없습니다')
  })
  it('저장하기 전에 지운 줄은 수만 알리고, 저장한 줄도 있으면 편 뒤에 알린다', () => {
    expect(show(40, undefined)).toContain('앞 줄 40개는')
    expect(show(40, undefined)).not.toContain('이전 주고받음')
    expect(show(45, 5)).not.toContain('볼 수 없습니다')
    expect(show(45, 5, true)).toContain('앞 줄 40개는')
  })
})

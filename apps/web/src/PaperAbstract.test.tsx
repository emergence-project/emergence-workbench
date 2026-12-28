import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PaperRow } from './api'
import { loadAbstract, WAIT, watchAbstract } from './abstractPeek'
import { fetchAndRead, PaperAbstract, PaperNoPdf, readAct } from './PaperAbstract'

const row = (x: Partial<PaperRow>): PaperRow => ({ key: 'k', subjects: [], subjectsHash: 'h', type: 'article', kind: 'paper', title: '예제', authors: [], projects: [], autoProjects: [], pdf: { where: 'none' }, comments: 0, waiting: 0, answered: 0, added: 0, ...x })
const draw = (p: PaperRow, opened = false) => renderToStaticMarkup(<PaperAbstract paper={p} opened={opened} onSaved={() => undefined} onFetched={() => undefined} />)

describe('초록 받기 (명세 153)', () => {
  it('arXiv에 초록이 없으면 DOI로 한 번 더 받고, 한 번 받은 것은 다시 묻지 않는다', async () => {
    const peek = vi.fn(async (id: string) => (id.startsWith('10.') ? { abstract: '둘째 길의 초록' } : {}))
    const p = { eprint: '0000.00001', doi: '10.0000/a' }
    expect(await loadAbstract(p, peek)).toBe('둘째 길의 초록')
    expect(await loadAbstract(p, peek)).toBe('둘째 길의 초록')
    expect(peek.mock.calls.map((c) => c[0])).toEqual(['0000.00001', '10.0000/a'])
  })
  it('받지 못하면 빈 글이고, 인터넷이 끊겼던 것은 다시 고르면 다시 받는다', async () => {
    const p = { eprint: '0000.00002' }
    expect(await loadAbstract(p, async () => { throw new Error('x') })).toBe('')
    expect(await loadAbstract(p, async () => ({ offline: true }))).toBe('')
    expect(await loadAbstract(p, async () => ({ abstract: '이제 받음' }))).toBe('이제 받음')
  })
  describe('빨리 바꿔 고르기', () => {
    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers() })
    it('0.5초 전에 떠난 논문은 묻지 않고, 받는 동안 떠난 논문의 초록은 알리지 않는다', async () => {
      const seen: string[] = []
      let answer = (_: { abstract: string }) => {}
      const peek = vi.fn(() => new Promise<{ abstract: string }>((r) => { answer = r }))
      watchAbstract({ eprint: '0000.00003' }, (x) => seen.push(x), peek)()
      await vi.advanceTimersByTimeAsync(WAIT * 2)
      expect(peek).not.toHaveBeenCalled()
      const leave = watchAbstract({ eprint: '0000.00004' }, (x) => seen.push(x), peek)
      await vi.advanceTimersByTimeAsync(WAIT)
      expect(peek).toHaveBeenCalledTimes(1)
      leave(); answer({ abstract: '늦은 초록' })
      await vi.advanceTimersByTimeAsync(1)
      expect(seen).toEqual([])
    })
  })
})

describe('본문 버튼 (명세 153)', () => {
  it('PDF가 있으면 「본문 보기」, arXiv 번호만 있으면 「받아서 보기」, 둘 다 없으면 아무것도 없다', () => {
    expect(draw(row({ pdf: { where: 'local' } }))).toContain('>본문 보기</button>')
    expect(draw(row({ pdf: { where: 'cloud' } }))).toContain('>본문 보기</button>')
    expect(draw(row({ eprint: '0000.00005' }))).toContain('>받아서 보기</button>')
    expect(readAct(row({}))).toBeNull()
    expect(draw(row({ doi: '10.0000/b' }))).toBe('')
  })
  it('받은 초록은 버튼 위에 나오고, 이미 연 논문에는 초록만 나온다', async () => {
    const p = row({ eprint: '0000.00006' })
    await loadAbstract(p, async () => ({ abstract: '읽을 초록' }))
    const html = draw(p)
    expect(html.indexOf('읽을 초록')).toBeGreaterThan(-1)
    expect(html.indexOf('읽을 초록')).toBeLessThan(html.indexOf('받아서 보기'))
    expect(draw(p, true)).toContain('읽을 초록')
    expect(draw(p, true)).not.toContain('본문 보기')
  })
  it('연 논문에 PDF가 없으면 PDF 자리에 「받아서 보기」, arXiv 번호가 없으면 PDF를 넣는 길 (12/28)', () => {
    const empty = (p: PaperRow) => renderToStaticMarkup(<PaperNoPdf paper={p} onSaved={() => undefined} onFetched={() => undefined} />)
    expect(empty(row({ eprint: '0000.00008' }))).toContain('>받아서 보기</button>')
    const none = empty(row({}))
    expect(none).not.toContain('<button')
    expect(none).toContain('arXiv 찾기')
    expect(none).toContain('<code>k.pdf</code>')
    expect(empty(row({ kind: 'book' }))).not.toContain('arXiv 찾기')
  })

  const run = async (add: () => Promise<{ pdf?: string; pdfError?: string }>, here = true) => {
    const log: string[] = []
    await fetchAndRead(row({ eprint: '0000.00007' }), { add, here: () => here, open: (k) => log.push(`open ${k}`), onSaved: (m) => log.push(m), onFetched: () => log.push('fetched') })
    return log
  }
  it('PDF를 받으면 바로 연다. 그동안 다른 논문을 골랐으면 받았다고만 알린다', async () => {
    expect(await run(async () => ({ pdf: '/x.pdf' }))).toEqual(['fetched', 'open k'])
    expect(await run(async () => ({ pdf: '/x.pdf' }), false)).toEqual(['fetched', 'PDF를 받았습니다 — 예제'])
  })
  it('받지 못하면 열지 않고 까닭을 알린다', async () => {
    expect(await run(async () => ({ pdfError: '404' }))).toEqual(['PDF를 받지 못했습니다 — 404'])
    expect(await run(async () => { throw new Error('끊김') })).toEqual(['PDF를 받지 못했습니다 — 끊김'])
    expect(await run(async () => ({}))).toEqual(['먼저 설정 › 논문 PDF 폴더를 정해 주세요'])
  })
})

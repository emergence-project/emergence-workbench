// 형식이 달라도 같은 일을 하게 하는 부탁 (명세 169)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { OutputRow } from './api'
import { remakeText, texText, useSlideExports } from './outputHand'
import { OutputSheet } from './OutputTab'
import type { MoreItem } from './parts/MoreMenu'

const row = (x: Partial<OutputRow>): OutputRow => ({
  id: 'd', folder: 'workbench/outputs/d/', name: '발표.html', kind: 'mockup', group: 'file', ext: 'html', state: 'checked', stored: 'checked', size: 10, total: 10, outsideGit: false,
  versions: [{ n: 1, at: '2026-12-29T10:00', by: 'c1', size: 10, kept: true }, { n: 2, at: '2026-12-29T11:00', by: 'me', size: 10, kept: true }], uses: [], created: '2026-12-29T10:00', updated: '2026-12-29T11:00', preview: 'html', hash: 'h', ...x,
})
const html = (node: React.ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>)
const sheet = (x: Partial<OutputRow>) => html(<OutputSheet rid="p" o={row(x)} focused />)

describe('막대의 「수정」', () => {
  it('슬라이드와 beamer에는 있고, 댓글이 기본인 시안과 보고서에는 없다', () => {
    expect(sheet({ page: 'slides' })).toContain('data-ui="작업물 편집"')
    expect(sheet({ page: 'mockup' })).not.toContain('data-ui="작업물 편집"')
    expect(sheet({ beamer: true, ext: 'tex', name: 'a.tex', preview: 'text' }).match(/data-ui="작업물 편집"/g)).toHaveLength(1)
    expect(sheet({ kind: 'report', name: '결과.html' })).not.toContain('data-ui="작업물 편집"')
  })
})

describe('부탁하는 글', () => {
  it('파일의 자리와 원래 파일을 두라는 말이 있다', () => {
    const s = remakeText(row({ beamer: true }))
    for (const x of ['class="slide"', '발표 수정용.html', 'workbench/outputs/d/발표.html', '원래 파일은 두고']) expect(s).toContain(x)
  })
  it('tex로 내보내기는 지금 판의 번호를 적고, 앞 판을 보고 있으면 그 판이다', () => {
    expect(texText(row({ slides: true }), 2)).toMatch(/판 2에서 tex.*발표\.tex.*원본 HTML은 고치지 마/)
  })
  it('내보내기는 HTML 슬라이드에만 있다', () => {
    const items = (x: Partial<OutputRow>) => {
      let got: MoreItem[] = []
      const Probe = () => { got = useSlideExports('p', row(x), undefined, 's', async () => true); return null }
      html(<Probe />)
      return got.map((i) => i.ui)
    }
    expect(items({ slides: true })).toEqual(['PDF로 내보내기', 'tex로 내보내기'])
    expect(items({ page: 'slides' })).toHaveLength(2)
    expect(items({ page: 'mockup' })).toEqual([])
  })
})

// 노트 PDF 한 번에 묻기 (12/14 시안 3): 12/14 확인에서 오류마다 하나씩 10번 눌렀다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TexStatus } from './api'
import { qk } from './queries'
import { TexMissingAsk, templateUse, wholeUseOf } from './texStatus'

const status = (over: Partial<TexStatus> = {}): TexStatus => ({ found: true, dist: 'tinytex', year: 2025, root: '/tex', install: 'app', uses: [], packages: [], job: null, ...over })
const NOTE_PKGS = ['caption', 'enumitem', 'fancyhdr', 'kotex-utf', 'lastpage', 'microtype', 'multirow', 'titlesec', 'titling', 'upquote', 'xurl']
const noteUse: TexStatus['uses'][number] = { key: 'note', label: '노트 PDF', files: NOTE_PKGS.map((p) => `${p}.sty`), programs: ['latexmk', 'xelatex'], missing: NOTE_PKGS.map((p) => `${p}.sty`), packages: NOTE_PKGS }
const renderUse = (message: string, s: TexStatus, use?: string) => {
  const client = new QueryClient()
  client.setQueryData(qk.tex, s)
  return renderToStaticMarkup(<QueryClientProvider client={client}><TexMissingAsk message={message} use={use} onRetry={() => {}} /></QueryClientProvider>)
}

describe('노트 PDF의 빠진 패키지를 한 번에 묻기 (12/14 시안 3)', () => {
  it('첫 누락 오류가 노트 PDF 쓰는 곳의 누락이면, 그 쓰는 곳의 빠진 패키지를 모두 묻는다 (9개까지 이름, 나머지는 「외 N개」)', () => {
    const html = renderUse("! LaTeX Error: File `multirow.sty' not found.", status({ uses: [noteUse] }), 'note')
    expect(html).toContain('data-ui-item="use:note"')
    expect(html).toContain('노트 PDF에 필요한 패키지 11개가 없습니다')
    expect(html).toContain('모두 설치하고 다시 컴파일')
    expect(html.match(/<code>/g)).toHaveLength(9)
    expect(html).toContain('외 2개')
  })

  it('원고가 직접 부른 패키지(쓰는 곳의 누락에 없음)나 쓰는 곳을 주지 않은 자리는 지금처럼 하나씩 묻는다', () => {
    const direct = renderUse("! LaTeX Error: File `physics.sty' not found.", status({ uses: [noteUse] }), 'note')
    expect(direct).toContain('data-ui-item="files"')
    expect(direct).toContain('physics 패키지를 설치하고 다시 컴파일할까요?')
    expect(direct).not.toContain('모두 설치')
    expect(renderUse("! LaTeX Error: File `multirow.sty' not found.", status({ uses: [noteUse] }))).toContain('data-ui-item="files"')
  })

  it('원고 화면은 컴파일한 서식의 빠진 패키지를 묻는다 (노트 PDF 것이 아니라)', () => {
    const prb = { ...noteUse, key: 'template:prb', label: 'PRB', missing: ['soul.sty', 'multirow.sty'], packages: ['soul', 'multirow'] }
    const html = renderUse("! LaTeX Error: File `multirow.sty' not found.", status({ uses: [noteUse, prb] }), templateUse({ template: 'prb' }))
    expect(html).toContain('PRB에 필요한 패키지 2개가 없습니다')
    expect(templateUse({})).toBeUndefined()
    expect(templateUse(null)).toBeUndefined()
  })

  it('한 번에 물을 쓰는 곳: 오류 파일이 그 누락에 들고 빠진 패키지가 있을 때만', () => {
    const s = status({ uses: [noteUse, { ...noteUse, key: 'template:prb', missing: [], packages: [] }] })
    expect(wholeUseOf(s, 'note', ['multirow.sty'])?.key).toBe('note')
    expect(wholeUseOf(s, 'note', ['physics.sty'])).toBeNull()
    expect(wholeUseOf(s, 'template:prb', ['multirow.sty'])).toBeNull()
    expect(wholeUseOf(s, undefined, ['multirow.sty'])).toBeNull()
    expect(wholeUseOf(undefined, 'note', ['multirow.sty'])).toBeNull()
  })
})

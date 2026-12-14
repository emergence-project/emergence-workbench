import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TexStatus } from './api'
import { qk } from './queries'
import { jobOfPlace, missingTexFiles, TexMissingAsk, wholeUseOf } from './texStatus'

const status = (over: Partial<TexStatus> = {}): TexStatus => ({ found: true, dist: 'tinytex', year: 2025, root: '/tex', install: 'app', uses: [], packages: [], job: null, ...over })
const done: NonNullable<TexStatus['job']> = { target: 'files', state: 'done', stage: 'check', done: 1, total: 1, packages: ['physics'], log: [], message: '1개를 설치했습니다', startedAt: '2026-12-12T00:00:00Z', endedAt: '2026-12-12T00:00:05Z' }

const render = (message: string, s: TexStatus, retry = true) => {
  const client = new QueryClient()
  client.setQueryData(qk.tex, s)
  return renderToStaticMarkup(<QueryClientProvider client={client}><TexMissingAsk message={message} onRetry={retry ? () => {} : undefined} /></QueryClientProvider>)
}

describe('컴파일 오류 줄의 TeX 묻기 (명세 84)', () => {
  it('오류 글에서 없다는 .sty · .cls 파일만 겹침 없이 고른다', () => {
    expect(missingTexFiles("! LaTeX Error: File `siunitx.sty' not found.\n! LaTeX Error: File `revtex4-2.cls' not found.\n! LaTeX Error: File `siunitx.sty' not found.")).toEqual(['siunitx.sty', 'revtex4-2.cls'])
    expect(missingTexFiles('! Undefined control sequence.')).toEqual([])
  })

  it('앱이 설치할 수 있으면 「설치하고 다시 컴파일」을 묻는다. 이 자리에서 시작하지 않은 지난 설치 결과는 보이지 않는다', () => {
    const html = render("! LaTeX Error: File `mhchem.sty' not found.", status({ job: done }))
    expect(html).toContain('data-ui="TeX 설치 묻기"')
    expect(html).toContain('설치하고 다시 컴파일')
    expect(html).not.toContain('1개를 설치했습니다')
  })

  it('관리자 권한 TeX면 설치 단추 대신 명령을 보이고, 누락이 없으면 아무것도 그리지 않는다', () => {
    const admin = render("! LaTeX Error: File `physics.sty' not found.", status({ dist: 'mactex', install: 'admin' }))
    expect(admin).not.toContain('설치하고 다시 컴파일')
    expect(admin).toContain('sudo tlmgr install physics')
    expect(render('! Undefined control sequence.', status())).toBe('')
  })

  it('묻는 자리는 도는 일이나 이 자리에서 시작한 일만 보인다. 서버에 남은 지난 일은 같은 자리여도 보이지 않는다', () => {
    const running = { ...done, state: 'running' as const, endedAt: null, message: null }
    expect(jobOfPlace(done, 'files', null)).toBeNull()
    expect(jobOfPlace(done, 'files', '2026-12-12T09:00:00Z')).toBeNull()
    expect(jobOfPlace(done, 'files', done.startedAt)).toBe(done)
    expect(jobOfPlace(running, 'files', null)).toBe(running)
    expect(jobOfPlace(running, 'use:note', null)).toBeNull()
    expect(jobOfPlace(null, 'files', null)).toBeNull()
  })
})

// 노트 PDF 한 번에 묻기 (12/14 시안 3): 12/14 확인에서 오류마다 하나씩 10번 눌렀다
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

  it('한 번에 물을 쓰는 곳: 오류 파일이 그 누락에 들고 빠진 패키지가 있을 때만', () => {
    const s = status({ uses: [noteUse, { ...noteUse, key: 'template:prb', missing: [], packages: [] }] })
    expect(wholeUseOf(s, 'note', ['multirow.sty'])?.key).toBe('note')
    expect(wholeUseOf(s, 'note', ['physics.sty'])).toBeNull()
    expect(wholeUseOf(s, 'template:prb', ['multirow.sty'])).toBeNull()
    expect(wholeUseOf(s, undefined, ['multirow.sty'])).toBeNull()
    expect(wholeUseOf(undefined, 'note', ['multirow.sty'])).toBeNull()
  })
})

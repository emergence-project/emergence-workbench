import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TexStatus } from './api'
import { qk } from './queries'
import { jobOfPlace, missingTexFiles, TexAsk, TexMissingAsk } from './texStatus'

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

const tikzUse = (packages: string[]): TexStatus['uses'][number] => ({ key: 'tikz', label: 'tikz 미리 보기', files: ['standalone.cls', 'tikz.sty'], programs: ['latex', 'dvisvgm'], missing: packages.map((p) => (p === 'standalone' ? 'standalone.cls' : p)), packages })
const renderAsk = (s: TexStatus) => {
  const client = new QueryClient()
  client.setQueryData(qk.tex, s)
  return renderToStaticMarkup(<QueryClientProvider client={client}><TexAsk use="tikz" later onDone={() => {}} /></QueryClientProvider>)
}

describe('그림 화면의 tikz 묻는 줄 (12/14 시안)', () => {
  it('tikz 미리 보기에 빠진 것(프로그램 dvisvgm 포함)을 쓰는 곳 목록에서 읽어 「설치」 · 「나중에」로 묻는다', () => {
    const html = renderAsk(status({ uses: [tikzUse(['dvisvgm', 'standalone'])] }))
    expect(html).toContain('data-ui-item="tikz"')
    expect(html).toContain('<code>dvisvgm</code>')
    expect(html).toContain('<code>standalone</code>')
    expect(html).toContain('>설치<')
    expect(html).toContain('나중에')
  })

  it('빠진 것이 없으면 그리지 않고, TeX가 없으면 tikz 그림을 그릴 수 없다며 설정의 설치로 보낸다', () => {
    expect(renderAsk(status({ uses: [tikzUse([])] }))).toBe('')
    const none = renderAsk(status({ found: false, dist: null, year: null, root: null, install: 'tinytex', uses: [tikzUse(['standalone'])] }))
    expect(none).toContain('TeX가 없어 tikz 그림을 그릴 수 없습니다')
    expect(none).toContain('TinyTeX 설치')
    expect(none).not.toContain('>설치<')
  })
})

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { RepoFile } from './api'
import { qk } from './queries'
import { CodeText, RepoPathContext } from './repoPaths'

const RID = 'r'
/** Only `scripts/run.py` is in the repository. A lookup under any other key (the path with its line number still on) finds nothing */
function render(text: string) {
  const client = new QueryClient()
  const file: RepoFile = { status: 'here', kind: 'text', path: 'scripts/run.py', asked: 'scripts/run.py' }
  client.setQueryData(qk.repoFile(RID, 'scripts/run.py', false), file)
  return renderToStaticMarkup(<QueryClientProvider client={client}><RepoPathContext.Provider value={{ rid: RID }}><CodeText text={text} /></RepoPathContext.Provider></QueryClientProvider>)
}

describe('프로젝트 대화 · 기록의 코드 글씨 경로', () => {
  it('줄 번호가 붙은 경로도 파일 칩이 되고, 칩에 줄 번호가 남는다', () => {
    for (const line of [':40', ':40-52', ':40:7']) {
      const html = render(`scripts/run.py${line}`)
      expect(html, line).toContain('<button')
      expect(html, line).toContain(`run.py${line}</button>`)
      expect(html, line).toContain(`title="scripts/run.py${line} · `)
    }
  })
  it('줄 번호 없는 경로는 전과 같다', () => {
    const html = render('scripts/run.py')
    expect(html).toContain('run.py</button>')
    expect(html).toContain('title="scripts/run.py · ')
  })
  it('저장소에서 찾지 못한 경로와 경로가 아닌 글은 적힌 그대로 코드 글씨다', () => {
    expect(render('scripts/none.py:3')).toBe('<code class="memo-code">scripts/none.py:3</code>')
    expect(render('12:30')).toBe('<code class="memo-code">12:30</code>')
  })
})

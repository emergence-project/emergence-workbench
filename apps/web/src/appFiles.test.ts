import { describe, expect, it } from 'vitest'
import { appFilePath, appFilesRid, isAppFiles, splitAppPaths } from './appFiles'

const paths = (s: string) => splitAppPaths(s).flatMap((p) => (p.path ? [p.path] : []))

describe('앱 고치기 대화의 파일 경로', () => {
  it('줄 번호와 앞의 ./는 떼고, 절대 경로도 받는다', () => {
    expect(appFilePath('apps/web/src/a.tsx')).toBe('apps/web/src/a.tsx')
    expect(appFilePath('./docs/a.md:12')).toBe('docs/a.md')
    expect(appFilePath('docs/a.md:12-30')).toBe('docs/a.md')
    expect(appFilePath('/work/app/docs/a.md')).toBe('/work/app/docs/a.md')
  })
  it('경로가 아닌 것과 시안은 아니다', () => {
    for (const s of ['a.md', 'pnpm test', 'apps/web/src', 'https://example.com/a.html', 'mockups/a.png', '/work/x/mockups/a.html', '//a/b.md']) expect(appFilePath(s), s).toBeNull()
  })
  it('감싸지 않은 글에서 경로만 떼고, 붙은 조사와 문장 부호는 글로 남긴다', () => {
    expect(splitAppPaths('docs/a.md의 설명과 (apps/web/src/b.tsx:12)를 봐.')).toEqual([
      { text: 'docs/a.md', path: 'docs/a.md' }, { text: '의 설명과 (' }, { text: 'apps/web/src/b.tsx:12', path: 'apps/web/src/b.tsx' }, { text: ')를 봐.' },
    ])
    expect(paths('/work/app/docs/a.md, scripts/b.mjs.')).toEqual(['/work/app/docs/a.md', 'scripts/b.mjs'])
    // file:line:col from tsc or eslint output is one piece up to the column (the same pattern as splitLine)
    expect(splitAppPaths('apps/web/src/a.ts:12:5 - error')).toEqual([{ text: 'apps/web/src/a.ts:12:5', path: 'apps/web/src/a.ts' }, { text: ' - error' }])
    expect(splitAppPaths('apps/web/src/a.ts:12-20, docs/a.md')).toEqual([{ text: 'apps/web/src/a.ts:12-20', path: 'apps/web/src/a.ts' }, { text: ', ' }, { text: 'docs/a.md', path: 'docs/a.md' }])
    // 작업 폴더의 절대 경로: 폴더 이름(대화 id)이 있어도, 점으로 시작하는 폴더가 있어도 한 경로다
    expect(paths('/home/u/.config/agent-worktrees/2026-01-01-1a2b3c4d/docs/a.md 봐 줘')).toEqual(['/home/u/.config/agent-worktrees/2026-01-01-1a2b3c4d/docs/a.md'])
  })
  it('날짜 · 분수 · 집 폴더 · 글로 된 빗금은 경로가 아니다', () => {
    expect(paths('12/23 · 1/2.5 · 그리고/또는 · ~/notes/a.md · and/or')).toEqual([])
  })
  it('다른 앱을 고치는 대화는 작업 폴더에서만 찾는다', () => {
    expect(appFilesRid({ id: '2026-01-01-ab' })).toBe('_app:2026-01-01-ab')
    expect(appFilesRid({ id: '2026-01-01-ab', app: 'other' })).toBe('_app:2026-01-01-ab:own')
    expect(isAppFiles('my-project')).toBe(false)
  })
})

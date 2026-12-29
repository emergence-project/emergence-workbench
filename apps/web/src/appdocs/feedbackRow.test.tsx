// 앱 문서 왼쪽 목록의 「피드백」 줄 (명세 142 C8 ~ C11)
import { readFileSync } from 'node:fs'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppDocs } from '../api'
import { FeedbackRailCount, FeedbackTurnCount } from '../FeedbackPage'
import { qk } from '../queries'
import { parseRoute } from '../router'
import { DocsRailCount } from './DocsRail'
import { DocsSide } from './DocsSide'
import { CALM } from './sample.fixture'

// 화면의 작은 저장소들은 서버에서 그릴 값이 없다: 시험에서는 지금 값을 그대로 읽는다
vi.mock('react', async (load) => ({ ...await load<typeof import('react')>(), useSyncExternalStore: (_: unknown, now: () => unknown) => now() }))

const docs = (admin: boolean): AppDocs => ({ source: 'main', admin, commit: 'c', fetchedAt: '2026-12-24T00:00:00Z', locks: [], prs: { at: null, error: null }, drafts: [], todo: { mine: [{ id: '할 일', title: '할 일' }], asks: [] }, ...CALM, docs: [] })
const entry = (key: string, status: unknown) => ({ key, at: key.slice(0, 16), kind: '수정', target: '(부위 없음)', text: '글', status, review: null })
const ASK = { state: '확인 필요', ask: '어느 쪽으로 할까요?', note: '확인 필요', handled_at: '2026-10-05T10:00' }

let client: QueryClient
beforeEach(() => {
  client = new QueryClient()
  client.setQueryData(qk.aboutChecks, { enabled: true, exists: true, sections: {} })
  client.setQueryData(qk.appDocs, docs(true))
})
const draw = (node: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
const names = (html: string) => [...html.matchAll(/<button class="nav(?: on)?"[^>]* title="([^"]*)"/g)].map((m) => m[1])
const numberIn = (html: string) => />(\d+)<\/span>/.exec(html)?.[1]

describe('앱 문서 왼쪽 목록의 「피드백」 줄 (명세 142)', () => {
  it('문서 홈 바로 아래에 있고, 피드백 화면에서는 그 줄 하나만 켜진다', () => {
    expect(names(draw(<DocsSide route={{ page: 'docs' }} />)).slice(0, 3)).toEqual(['문서 홈', '피드백', '개발 현황'])
    const on = draw(<DocsSide route={{ page: 'feedback', key: '2026-10-04 09:30 홈' }} />)
    expect(on.match(/aria-current="page"/g)).toHaveLength(1)
    expect(on).toMatch(/aria-current="page" data-ui="앱 문서 피드백"/)
    expect(draw(<DocsSide route={{ page: 'docs' }} />)).not.toMatch(/aria-current="page" data-ui="앱 문서 피드백"/)
  })
  it('관리자 앱이 아니어도 있다', () => {
    client.setQueryData(qk.appDocs, docs(false))
    expect(names(draw(<DocsSide route={{ page: 'docs' }} />))).toEqual(['피드백', '에이전트 지침', '앱 소개'])
  })
  it('라이브러리의 운영 문서는 에이전트 지침의 하위 줄이고, 연 문서 하나만 켜진다. 관리자 앱이 아니어도 같다 (12/28)', () => {
    client.setQueryData(qk.libraryDocs, { docs: [{ file: 'README.md', fixed: true }, { file: 'INTERFACES.md', title: '약속', fixed: true }], others: [] })
    const lines = (html: string) => [...html.matchAll(/data-ui="앱 문서 라이브러리 줄" data-ui-item="([^"]*)"/g)].map((m) => m[1])
    for (const admin of [true, false]) {
      client.setQueryData(qk.appDocs, docs(admin))
      // 하위 줄은 그 탭을 열었을 때만 있다
      expect(lines(draw(<DocsSide route={{ page: 'about' }} />))).toEqual([])
      expect(lines(draw(<DocsSide route={parseRoute('#/docs/guides')} />))).toEqual(['README.md', 'INTERFACES.md'])
      for (const [hash, file] of [['#/docs/library/INTERFACES.md', 'INTERFACES.md'], ['#/docs/library', 'README.md']] as const) {
        const on = draw(<DocsSide route={parseRoute(hash)} />)
        expect(lines(on)).toEqual(['README.md', 'INTERFACES.md'])
        expect(on.match(/aria-current="page"/g)).toHaveLength(1)
        expect(on).toContain(`aria-current="page" data-ui="앱 문서 라이브러리 줄" data-ui-item="${file}"`)
      }
    }
  })
  it('수는 레일의 피드백 수와 같고, 레일 「앱 문서」의 수에는 더하지 않는다', () => {
    const before = numberIn(draw(<DocsRailCount />))
    client.setQueryData(qk.feedbackAll, { entries: [entry('2026-10-04 09:30 가', ASK), entry('2026-10-04 09:31 나', ASK)] })
    expect(numberIn(draw(<FeedbackTurnCount />))).toBe('2')
    expect(numberIn(draw(<FeedbackRailCount />))).toBe('2')
    expect(draw(<DocsSide route={{ page: 'docs' }} feedbackCount={<FeedbackTurnCount />} />)).toContain('결정 2 · 확인 0')
    expect(numberIn(draw(<DocsRailCount />))).toBe(before)
    expect(before).toBe('1')
  })
  it('피드백 화면에 왼쪽 목록이 있고, 켜지는 레일 단추는 「피드백」이며, 항목의 옛 주소가 그대로 열린다', () => {
    // globalPages는 지식 지도의 WebGL까지 불러 여기서 돌리지 못한다: 항목의 글을 읽는다
    const source = readFileSync(new URL('../globalPages.tsx', import.meta.url), 'utf8')
    const page = source.slice(source.indexOf("{ page: 'feedback'"), source.indexOf("{ page: 'review'"))
    expect(page).toContain('side: (p) => docsSide(p.route)')
    expect(page).toContain("rail: 'bottom'")
    expect(page).not.toContain('under:')
    const key = '2026-10-04 09:30 홈 › 할 일'
    expect(parseRoute(`#/feedback/${encodeURIComponent(key)}`)).toMatchObject({ page: 'feedback', key })
  })
})

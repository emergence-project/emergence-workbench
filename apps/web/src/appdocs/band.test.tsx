// 글 머리줄 아래의 상태 띠와 승인 단추의 툴팁 (12/25 사용자 결정: 안 B)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { readSpecDoc } from '@rw/core'
import type { AppDocs } from '../api'
import { ABOUT_INDEX } from '../about/pages'
import { StatusBand } from './docParts'
import { docsModel } from './model'
import { CALM, COMPARED, okOn, OWN, PLAIN } from './sample.fixture'
import { ApproveButton } from './write'

const S = (n: number) => `.agents/specs/${n}-x.md`
const CONDS = '- [x] C1. 하나 (시험)\n  - 근거: #8\n  - 확인: 2026-12-21 · 맞음\n- C2. 둘 (사용자 확인)'
const spec = (n: number, o: { status?: string; ok?: boolean; prs?: string }) =>
  `---\narea: [가]\n${o.status ? `status: ${o.status}\n` : ''}---\n# ${n} 명세 ${n}\n\n${OWN}**목표.** 가.\n\n**완료 조건.**\n${CONDS}\n\n${o.prs ?? ''}**승인.** ${o.ok ? '2026-12-20 사용자: 「승인」' : '승인 전.'}\n${COMPARED}`
const TEXTS: Record<string, string> = {
  [S(1)]: spec(1, { status: '승인 기다림' }),
  [S(2)]: spec(2, { ok: true, prs: '**PR.**\n- PR 1. 하나\n- PR 2. 둘\n- PR 3. 셋\n- PR 4. 넷\n\n' }),
  'docs/plain.md': '# 그냥 글\n\n본문.\n',
}
const read = (p: string) => (p.startsWith('.agents/specs/') ? readSpecDoc(TEXTS[p]!, { file: p, comparedText: TEXTS[p]!, pressed: okOn(TEXTS[p]!, p) }) : null)
const list: AppDocs = {
  source: 'main', admin: true, commit: 'c', fetchedAt: '2026-12-24T00:00:00Z', locks: [], prs: { at: null, error: null }, drafts: [], ...CALM,
  docs: Object.keys(TEXTS).map((p) => ({ path: p, title: { ko: p }, summary: null, updated: '2026-12-20', locked: false, spec: read(p), ...PLAIN })),
  todo: { mine: [], asks: [] },
}
const model = docsModel({ list, index: ABOUT_INDEX, about: [], lang: 'ko' })
const draw = (node: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>)

describe('상태 띠', () => {
  it('명세는 띠 하나에 상태와 완료 조건 n/m만 보인다', () => {
    const html = draw(<StatusBand row={model.row(S(1))} />)
    expect(html).toContain('data-ui="상태 띠"')
    expect(html).toContain('class="banner ad-band"')
    expect(html).toContain('승인 기다림')
    expect(html).toContain('완료 조건 1/2')
    expect(html).not.toContain('닫기')
  })
  it('PR 조각의 진행 수(진행 n/m)는 띠에 두지 않는다', () => {
    const html = draw(<StatusBand row={model.row(S(2))} />)
    expect(html).toContain('완료 조건 1/2')
    expect(html).not.toMatch(/진행 \d+\/\d+/)
  })
  it('상태가 없는 글에는 띠가 없다', () => {
    expect(draw(<StatusBand row={model.row('docs/plain.md')} />)).toBe('')
    expect(draw(<StatusBand row={undefined} />)).toBe('')
  })
})

describe('승인 단추', () => {
  it('명세의 단추는 「진행 승인」이고, 만든 뒤에 누를 것은 툴팁이 알린다', () => {
    const html = draw(<ApproveButton path={S(1)} from={undefined} hash="h" text="" onCompare={() => undefined} />)
    expect(html).toContain('data-ui="승인"')
    expect(html).toContain('data-tip="이대로 만들어도 됨. 만든 뒤에는 「확인할 것」에서 「확인함」을 누릅니다"')
    expect(html).toContain('>진행 승인</button>')
  })
  it('목표의 단추는 「승인」 그대로다', () => {
    const html = draw(<ApproveButton path=".agents/goals/2026-12-24-vision.md" from={undefined} hash="h" text="" onCompare={() => undefined} />)
    expect(html).toContain('data-tip="승인 = 이대로 만들어도 됨"')
    expect(html).toContain('>승인</button>')
  })
})

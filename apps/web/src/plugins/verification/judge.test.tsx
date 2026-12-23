// 세부정보에서 판정하기와 노트의 블록 띠에 보이는 상태 (명세 123, C4). 누르는 차례는 화면에서 본다
import type { Claim, TaskMarks, TaskV2 } from '@rw/core/contract/tasks'
import type { BlockState } from '@rw/core/plugins/verification'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Task, TaskScan } from '../../api'
import type { VerificationBlock } from '../../api/verification'
import { qk } from '../../queries'
import { BlockMark } from './BlockMark'
import { ClaimResult } from './BlockPane'

const block = (state: BlockState, x: Partial<VerificationBlock> = {}): VerificationBlock => ({ doc: 'a.md', note: 'A', n: 0, kind: 'lemma', title: 'L', label: 'a1b2c', tags: [], refs: [], body: 'x', line: 1, state, uses: 0, at: 0, ...x })
const wrap = (node: ReactNode, fill: (q: QueryClient) => void) => {
  const q = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  fill(q)
  return renderToStaticMarkup(<QueryClientProvider client={q}>{node}</QueryClientProvider>)
}
const claim: Claim = { id: 'C-01', statement: 'Five colors suffice', block: 'a1b2c', evidence: [{ kind: 'reason', note: 'section 3' }], history: [] }
const result = ({ format2 = true, closed, given }: { format2?: boolean; closed?: TaskV2['closed']; given?: boolean } = {}) => {
  const v2: TaskV2 = { planBy: 'user', claims: [given ? { ...claim, statement: 'If $\\chi(G) \\le k$, stop', evidence: [] } : claim], status: { top: 'judge', mine: true, reasons: [], cautions: [] }, reportHash: 'a.b', sections: { plan: '', summary: '', process: '', issues: '', opinion: '' }, ...(closed && { closed }) }
  const task: Task = { id: 't', file: 'workbench/tasks/t.md', title: 'T', format: 2, hash: 'h', agent: 'claude-code', created: '2026-12-19', state: 'result', references: [], outputs: [], next: [], body: '', task: '', asks: [], issues: [], check: {}, answers: [], judged: [], mtime: 0, v2 }
  const scan: TaskScan = { tasks: [task], diagnostics: [], rules: '', format2 }
  const marks: TaskMarks = { hash: 'h', status: v2.status, claims: [{ id: 'C-01', seen: 'seen', items: [], drift: [] }], delivery: 'none' }
  return wrap(<ClaimResult rid="r" claim={{ task: 't', id: 'C-01' }} />, (q) => {
    q.setQueryData(qk.tasks('r'), scan)
    q.setQueryData(qk.taskMarks('r', 't', 'h'), marks)
    q.setQueryData(qk.taskRuns('r', 't'), { runs: [], duplicates: [], skipped: 0 })
  })
}

describe('세부정보의 판정', () => {
  it('작업 문서와 같은 주장 카드로 승인하고 의견을 보낸다', () => {
    const h = result()
    expect(h).toContain('data-ui="주장 승인"')
    expect(h).toContain('data-ui="주장 의견"')
    expect(h).toContain('Five colors suffice')
  })
  it('막 맡긴 주장은 첫 보고 대기이고, 문장의 수식을 그린다', () => {
    const h = result({ given: true })
    expect(h).toContain('첫 보고 대기')
    expect(h).not.toContain('판정 대기')
    expect(h).toContain('class="katex"')
    expect(h).not.toContain('$\\chi')
  })
  it('닫은 작업과 형식 2를 켜지 않은 저장소에서는 읽기만 한다', () => {
    expect(result({ closed: { kind: 'done', at: '2026-12-20 10:00' } })).not.toContain('data-ui="주장 승인"')
    expect(result({ format2: false })).not.toContain('data-ui="주장 승인"')
  })
})

describe('블록 띠의 상태', () => {
  const mark = (b: VerificationBlock, at: { label: string } | { ref: string }, doc = 'a.md') => wrap(<BlockMark rid="r" doc={doc} at={at} />, (q) => q.setQueryData(qk.verification('r'), { blocks: [b], tagNames: {} }))
  it('이름표로 찾은 블록의 상태를 보인다', () => expect(mark(block('judge'), { label: 'a1b2c' })).toContain('판정 대기'))
  it('끼워 넣은 블록은 원래 블록의 상태를 보인다', () => expect(mark(block('approved'), { ref: 'A#^a1b2c' }, 'b.md')).toContain('승인'))
  it('검증 전과 없는 블록에는 아무것도 두지 않는다', () => {
    expect(mark(block('none'), { label: 'a1b2c' })).toBe('')
    expect(mark(block('judge'), { label: 'zzzzz' })).toBe('')
  })
})

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Task } from './api/tasks'
import { v2Task } from './taskListFixture'
import { proposalDraft, TaskCard } from './WorkTasks'

const task = (id: string): Task => ({
  id, file: `workbench/tasks/${id}.md`, title: id, agent: 'claude-code', created: '2026-10-15 09:45', state: 'result', task: '일', resultAt: '2026-10-20 23:20',
  references: [], asks: [], issues: [], next: [], outputs: [], check: {}, answers: [], judged: [], body: '', hash: 'h', mtime: 0,
})

// 기록 화면(LogPage)처럼 펼친 카드 id를 바깥에서 들고 카드마다 넘긴다 (#213 뒤 키가 어긋나 카드가 펼쳐지지 않았다)
const render = (open: string | null) => renderToStaticMarkup(<>
  {[task('a'), task('b')].map((x) => <TaskCard key={x.id} rid="r" task={x} open={open === x.id} onToggle={() => undefined} onSaved={() => undefined} reload={() => undefined} onEditProposal={() => undefined} />)}
</>)

describe('기록 화면의 판단 카드', () => {
  it('누른 카드 하나만 펼친다', () => {
    const html = render('b')
    expect(html.match(/aria-expanded="true"/g)).toHaveLength(1)
    expect(html).toMatch(/data-ui-item="b"[^>]*>.*aria-expanded="true"/)
  })

  it('접힌 카드는 여섯 영역: 제목 · 기다림 · 가운데 · 주제 · 할 일 (시안 judge-list-triage)', () => {
    const html = render(null)
    for (const c of ['tk-title', 'tk-wait', 'tk-mid', 'tk-topic', 'tk-act res']) expect(html).toContain(`class="${c}"`)
    expect(html).not.toContain('tk-q')
  })

  it('형식 2 작업은 펼치지 않는다: 옛 칸과 옛 판단 단추 없이 줄만 있고, 줄은 작업 문서로 가는 단추다 (2027-01-02)', () => {
    const sections = { plan: '', summary: '열두 개까지 모두 칠했다.', process: '', issues: '', opinion: '' }
    const base = v2Task('n', { top: 'judge', reasons: [{ kind: 'judge', count: 1, claims: ['C-01'] }] }, 0, { state: 'result' })
    const html = renderToStaticMarkup(<TaskCard rid="r" task={{ ...base, v2: { ...base.v2!, sections } }} open onToggle={() => undefined} onSaved={() => undefined} reload={() => undefined} onEditProposal={() => undefined} />)
    expect(html).toContain('열두 개까지 모두 칠했다.')
    for (const gone of ['tk-open', 'aria-expanded', 'data-ui="승인"', 'data-ui="보고서 열기"', '결론 없음', '아직 없음']) expect(html, gone).not.toContain(gone)
  })

  it('펼친 것이 없으면 카드는 모두 접는다', () => {
    expect(render(null)).not.toContain('aria-expanded="true"')
  })
})

describe('고쳐서 승인 창의 처음 값 (12/26: 폰과 맥이 같은 창)', () => {
  const ask = (endCondition: string[]) => proposalDraft({ ...task('a'), proposal: { endCondition } as Task['proposal'] }).endCondition
  it('제안한 완료 조건이 하나면 그대로, 여럿이면 번호를 붙여 한 줄씩', () => {
    expect(ask(['표를 채운다'])).toBe('표를 채운다')
    expect(ask(['표를 채운다', '식을 맞춘다'])).toBe('1) 표를 채운다\n2) 식을 맞춘다')
  })
})

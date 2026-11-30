import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { t } from './i18n'
import { RecordBoard, INSTRUCTION_KIND, useBoardState } from './RecordBoard'
import { SIDE_KINDS } from './recordsPanelHelpers'
import { TaskDiagnostics } from './WorkTasks'
import type { TaskDiagnostic } from './api'

const diagnostics: TaskDiagnostic[] = [{ file: 'workbench/tasks/2026-10-07-result.md', code: 'schema', line: 4, message: 'state: results — 상태 이름을 고치세요.' }]
const empty = t('아직 기록이 없습니다.', 'No records yet.')

// 기록 화면(LogPage)처럼 맡긴 일 · 기록이 하나도 없는 목록의 맨 위에 띠를 둔다
function Board() {
  const state = useBoardState(() => ({ kinds: [...SIDE_KINDS, INSTRUCTION_KIND], place: null }))
  return <RecordBoard rid="sample" state={state} files={[]} allKinds={[...SIDE_KINDS, INSTRUCTION_KIND]} showSource wide places onOpen={() => undefined} listUi="작업 기록 목록"
    extra={{ count: 0, turns: [], confirm: null, rest: [], done: [] }} ready emptyText={empty} head={<TaskDiagnostics diagnostics={diagnostics} />} />
}

describe('작업 파일 오류 띠', () => {
  it('오류 파일 · 줄 · 이유를 보인다', () => {
    const html = renderToStaticMarkup(<TaskDiagnostics diagnostics={diagnostics} />)
    expect(html).toContain('작업 파일 오류 1')
    expect(html).toContain('workbench/tasks/2026-10-07-result.md:4')
    expect(html).toContain('state: results')
  })
  it('오류가 없으면 아무것도 그리지 않는다', () => {
    expect(renderToStaticMarkup(<TaskDiagnostics diagnostics={[]} />)).toBe('')
  })
  it('맡긴 일도 기록도 없어도 띠가 목록 맨 위에 보여 빈 목록으로만 보이지 않는다', () => {
    const html = renderToStaticMarkup(<Board />)
    expect(html).toContain('작업 파일 오류 1')
    expect(html.indexOf('작업 파일 오류 1')).toBeLessThan(html.indexOf(empty))
    expect(html).not.toContain(t('맡긴 일이 없습니다', 'No delegated work'))
  })
})

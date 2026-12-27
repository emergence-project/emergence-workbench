import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LogLine, stepsSummary, type Step } from './WorkLog'

const line = (s: Partial<Step>) => renderToStaticMarkup(<LogLine e={{ n: 1, at: '2026-12-25T00:00:00Z', kind: 'steps', items: [{ kind: 'step', at: '2026-12-25T00:00:00Z', tool: 'Bash', summary: 'ls', ...s }] }} open onToggle={() => undefined} />)

describe('격리 안에서 묻지 않고 돈 명령의 줄 (명세 134)', () => {
  it('기록이 있을 때만 결과를 펼치는 단추를 두고, 펼치기 전에는 글을 그리지 않는다', () => {
    expect(line({})).not.toContain('명령 기록 펼치기')
    expect(line({ output: '끝의 글' })).toMatch(/명령 기록 펼치기.*aria-expanded="false".*결과/)
    expect(line({ output: '끝의 글', failed: true })).toContain('실패')
    expect(line({ output: '끝의 글' })).not.toContain('끝의 글')
  })
})

describe('도구 이름 (12/27 시안 A)', () => {
  it('하는 일의 이름을 보이고 코드 이름은 툴팁에 둔다. 이름이 없는 도구는 코드 이름을 고정폭으로', () => {
    expect(line({ tool: 'note_read' })).toContain('<span class="ac-tool" title="note_read">노트 읽기</span>')
    expect(line({ tool: 'mcp__workbench__note_read' })).toContain('title="note_read">노트 읽기<')
    expect(line({ tool: 'constructor' })).toContain('<span class="ac-tool mono" title="constructor">constructor</span>')
  })
  it('이름이 read_로 시작하지 않는 읽기 도구도 읽기로 센다', () => {
    const at = '2026-12-25T00:00:00Z'
    expect(stepsSummary(['chat_read', 'github_read', 'repo_status', 'Read', 'note_edit'].map((tool) => ({ kind: 'step', at, tool, summary: '' })))).toBe('읽기 4번 · 도구 1번')
  })
})

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LogLine, type Step } from './WorkLog'

const line = (s: Partial<Step>) => renderToStaticMarkup(<LogLine e={{ n: 1, at: '2026-12-25T00:00:00Z', kind: 'steps', items: [{ kind: 'step', at: '2026-12-25T00:00:00Z', tool: 'Bash', summary: 'ls', ...s }] }} open onToggle={() => undefined} />)

describe('격리 안에서 묻지 않고 돈 명령의 줄 (명세 134)', () => {
  it('기록이 있을 때만 결과를 펼치는 단추를 두고, 펼치기 전에는 글을 그리지 않는다', () => {
    expect(line({})).not.toContain('명령 기록 펼치기')
    expect(line({ output: '끝의 글' })).toMatch(/명령 기록 펼치기.*aria-expanded="false".*결과/)
    expect(line({ output: '끝의 글', failed: true })).toContain('실패')
    expect(line({ output: '끝의 글' })).not.toContain('끝의 글')
  })
})

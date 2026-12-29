import { describe, expect, it } from 'vitest'
import { isGuideRoute } from './GuideFile'
import { isOperatingDoc, lastEdit } from './operatingDocs'

const now = new Date('2026-12-29T15:00:00')
const row = (days: number, agent: boolean, uncommitted = false) => {
  const at = new Date(now.getTime() - days * 86_400_000).toISOString()
  return { last: { commit: { at, authors: [{ name: agent ? 'Claude' : 'user', agent }] }, uncommitted }, mtime: now.toISOString() }
}

describe('규칙과 운영 (명세 158)', () => {
  it('줄에 마지막으로 고친 이와 날을 보인다. 커밋하지 않은 고침은 내 것이다', () => {
    expect(lastEdit(row(0, true), now)).toBe('에이전트 · 오늘')
    expect(lastEdit(row(1, false), now)).toBe('나 · 어제')
    expect(lastEdit(row(7, true), now)).toBe('에이전트 · 12/22')
    expect(lastEdit(row(7, true, true), now)).toBe('나 · 오늘')
  })
  it('맨 위와 한 겹 폴더의 글만 운영 문서와 규칙으로 연다', () => {
    const file = (path: string) => ({ page: 'file' as const, rid: 'p', path })
    expect(['workbench/operations/a.md', 'workbench/operations/방향/a.md', 'workbench/operations/x/y/a.md', 'workbench/rules/a.md'].map(isOperatingDoc)).toEqual([true, true, false, false])
    expect(['AGENTS.md', 'workbench/rules/a.md', 'workbench/rules/표기/a.md', 'workbench/rules/x/y/a.md'].map((p) => isGuideRoute(file(p)))).toEqual([true, true, true, false])
  })
})

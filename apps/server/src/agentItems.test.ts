// 명령으로 고친 파일 찾기 (12/26 피드백): 고치기 도구로 고친 파일을 「명령으로 고침」으로 다시 적지 않는다
import { describe, expect, it } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { changedAfterRewind, commandEdits, noteConcept } from './agentItems.js'
import type { AppWork, FileDiff } from './appWorktree.js'

const at = '2026-12-26T02:00:00Z'
const edit = (file: string): ChatItem => ({ kind: 'edit', at, file, parts: [], added: 1, removed: 0 })
const diff = (file: string, added = 1): FileDiff => ({ file, added, removed: 0, patch: '@@ -0,0 +1 @@\n+a' })
const work = (read: () => Promise<FileDiff[]>) => ({ diff: read }) as unknown as AppWork
const byCommand = (items: ChatItem[]) => items.flatMap((x) => (x.kind === 'edit' && x.via === 'command' ? [x.file] : []))

describe('commandEdits', () => {
  it('차례가 끊겼다 이어져 메모리의 목록이 비어도, 이번 차례에 도구로 고친 파일은 다시 적지 않는다', async () => {
    const c = { items: [{ kind: 'user', at, text: '고쳐 줘' } as ChatItem, edit('a.ts'), { kind: 'error', at, text: '앱이 다시 켜짐' } as ChatItem, edit('b.ts')], changed: ['a.ts', 'b.ts'] }
    await commandEdits(c, work(async () => [diff('a.ts'), diff('b.ts'), diff('gen.json')]), '/w', new Set(['b.ts']))
    expect(byCommand(c.items)).toEqual(['gen.json'])
  })
  it('지난 차례에 도구로 고친 파일을 이번 차례에 명령으로 더 고치면 적는다', async () => {
    const c = { items: [edit('a.ts'), { kind: 'result', at, ok: true } as ChatItem], changed: ['a.ts'], diffSeen: { 'a.ts': '1/0' } }
    await commandEdits(c, work(async () => [diff('a.ts', 3)]), '/w', new Set())
    expect(c.items.at(-1)).toMatchObject({ file: 'a.ts', added: 2, via: 'command' })
  })
})

// 12/28: 개념노트의 「관련 대화」는 대화의 고친 파일에서 찾는데, note_edit만 적고 concept_edit는 적지 않았다
describe('noteConcept', () => {
  const run = (rid: string, tool: string, input: Record<string, unknown>) => { const c = { rid, changed: ['a.md'] }; noteConcept(c, tool, input); noteConcept(c, tool, input); return c.changed }
  it('고친 개념노트를 한 번만 적는다: 지식의 대화는 파일만, 다른 대화는 앞에 라이브러리를', () => {
    expect(run('_library', 'mcp__workbench__concept_edit', { id: 'planar-graph' })).toEqual(['a.md', 'concepts/planar-graph.md'])
    expect(run('_central', 'mcp__workbench__concept_edit', { id: 'math/planar' })).toEqual(['a.md', '_library:concepts/math/planar.md'])
  })
  it('읽기와 노트 고치기는 적지 않는다', () => {
    expect(run('_library', 'mcp__workbench__concept_read', { id: 'x' })).toEqual(['a.md'])
    expect(run('p', 'mcp__workbench__note_edit', { file: 'b.md' })).toEqual(['a.md'])
  })
  it('대화를 되돌려도 고친 줄이 없는 개념노트는 남는다', () => {
    expect(changedAfterRewind({ rid: '_library', items: [edit('a.ts')], changed: ['a.ts', 'gone.ts', 'concepts/x.md'] })).toEqual(['a.ts', 'concepts/x.md'])
  })
})

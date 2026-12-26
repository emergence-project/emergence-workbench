// 명령으로 고친 파일 찾기 (12/26 피드백): 고치기 도구로 고친 파일을 「명령으로 고침」으로 다시 적지 않는다
import { describe, expect, it } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { commandEdits } from './agentItems.js'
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

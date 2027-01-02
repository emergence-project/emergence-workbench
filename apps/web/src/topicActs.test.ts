// 주제를 고친 뒤 목록을 다시 받기 전에 또 고칠 수 있게, 저장한 답의 해시를 받아 둔 목록에 넣는다
import { QueryClient } from '@tanstack/react-query'
import type { TopicsOverview } from '@rw/core/contract/notes'
import { describe, expect, it } from 'vitest'
import { qk } from './queries'
import { keepTopicsHash } from './topicActs'

const stats = { notes: 2, byStatus: { 'in-progress': 1, blocked: 0, stopped: 0, solved: 1 }, kinds: [] }
const base = { parts: [], done: false, star: false }
const before: TopicsOverview = { topics: [{ id: 'a', title: '옛 이름', description: '지울 설명', ...base, ...stats, updated: 5 }, { id: 'b', title: '다른 주제', ...base, ...stats }], loose: stats, hash: 'old' }
const read = (c: QueryClient) => c.getQueryData<TopicsOverview>(qk.topicsOverview('r'))

describe('keepTopicsHash', () => {
  it('새 해시와 고친 주제를 넣고, 노트 수와 다른 주제는 그대로 둔다. 답에서 빠진 칸(지운 설명)은 남기지 않는다', () => {
    const c = new QueryClient()
    c.setQueryData(qk.topicsOverview('r'), before)
    keepTopicsHash(c, 'r', { hash: 'new', topic: { id: 'a', title: '새 이름', ...base, star: true } })
    expect(read(c)).toEqual({ ...before, hash: 'new', topics: [{ id: 'a', title: '새 이름', ...base, star: true, ...stats, updated: 5 }, before.topics[1]] })
  })
  it('지우기의 답(해시만)은 해시만 바꾸고, 받아 둔 목록이 없으면 만들지 않는다', () => {
    const c = new QueryClient()
    keepTopicsHash(c, 'r', { hash: 'new' })
    expect(read(c)).toBeUndefined()
    c.setQueryData(qk.topicsOverview('r'), before)
    keepTopicsHash(c, 'r', { hash: 'new' })
    expect(read(c)).toEqual({ ...before, hash: 'new' })
  })
})

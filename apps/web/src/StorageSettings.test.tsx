// 설정 › 저장 공간 (12/26, 시안 storage-groups): 전체 크기 · 세 묶음 · 세는 동안
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { StorageRow } from '@rw/core/contract/storage'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { qk } from './queries'
import { StorageSettings } from './StorageSettings'

const MB = 1024 * 1024
const row = (kind: StorageRow['kind'], group: StorageRow['group'], mb: number | null): StorageRow => ({ kind, group, counted: mb !== null, files: mb ? 1200 : 0, bytes: (mb ?? 0) * MB })
const text = (rows: StorageRow[]) => {
  const client = new QueryClient(); client.setQueryData(qk.storage, { rows })
  return renderToStaticMarkup(<QueryClientProvider client={client}><StorageSettings /></QueryClientProvider>).replace(/<[^>]*>/g, '')
}

describe('저장 공간 화면', () => {
  it('전체 크기는 모든 묶음의 합이고, 크기가 무엇인지 밝힌다', () => {
    const s = text([row('agent-packages', 'cache', 100), row('chat-worktrees', 'kept', 50), row('accounts', 'account', 7), row('note-trash', 'kept', 0)])
    expect(s).toContain('157.0 MB'); expect(s).toContain('크기는 파일 크기의 합입니다'); expect(s).toContain('파일 1,200개 · 100.0 MB')
    expect(s).toContain('로그인 정보가 있어 지우지 않는 것 7.0 MB'); expect(s).not.toContain('노트 휴지통'); expect(s).not.toContain('세는 중')
  })
  it('세는 동안 센 묶음의 크기와 지금까지의 합을 보이고, 세는 줄을 위에 둔다', () => {
    const s = text([row('open-chats', 'kept', 30), row('chat-worktrees', 'kept', null), row('figure-cache', 'cache', 2)])
    expect(s).toContain('지금까지 32.0 MB'); expect(s).toContain('다시 만들지 못하는 것 세는 중…'); expect(s).toContain('앱이 다시 만들 수 있는 것 2.0 MB')
    expect(s.indexOf('앱 고치기 대화의 작업 폴더')).toBeLessThan(s.indexOf('보관하지 않은 대화'))
  })
  it('계정 폴더가 없으면 그 묶음을 보이지 않는다', () => {
    expect(text([row('accounts', 'account', 0)])).not.toContain('로그인 정보')
  })
})

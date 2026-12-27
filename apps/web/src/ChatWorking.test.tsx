import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Chat, ChatItem } from './api'
import { ChatWorking, quietName, tookName, workingNow } from './ChatWorking'

const at = '2026-12-26T00:00:00Z'
const step = (tool: string, summary: string, done?: boolean): ChatItem => ({ kind: 'step', at, tool, summary, ...(done !== undefined && { done }) })

describe('「작업 중」 줄', () => {
  it('도는 도구와 하는 일을 보인다', () => {
    expect(workingNow({ items: [step('Bash', 'pnpm test', false)] })).toBe('명령 · pnpm test')
    expect(workingNow({ items: [step('Read', 'note.md')] })).toBe('파일 읽기 · note.md')
    expect(workingNow({ items: [step('repos_status', '', false)] })).toBe('저장소 상태 보기')
    expect(workingNow({ items: [step('mcp__openpaper__get_jsx', '', false)] })).toBe('mcp__openpaper__get_jsx')
    expect(workingNow({ items: [step('Task', '옛 기록 찾기', false)] })).toBe('하위 에이전트 · 옛 기록 찾기')
  })
  it('함께 부른 도구 가운데 아직 도는 것을 보인다', () => {
    expect(workingNow({ items: [step('Bash', 'a', false), step('Read', 'b', true)] })).toBe('명령 · a')
  })
  it('할 일 줄과 기다리는 지시는 건너뛴다', () => {
    expect(workingNow({ items: [step('Bash', 'a', false), { kind: 'user', at, text: '다음 일', queued: true }] })).toBe('명령 · a')
  })
  it('도구가 모두 끝났거나 글 뒤면 생각하는 중, 글이 오면 답 쓰는 중', () => {
    expect(workingNow({ items: [step('Bash', 'a', true)] })).toBe('생각하는 중')
    expect(workingNow({ items: [step('Bash', 'a', false), { kind: 'text', at, text: '글' }] })).toBe('생각하는 중')
    expect(workingNow({ items: [step('Bash', 'a', false)], draft: '쓰는 글' })).toBe('답 쓰는 중')
    expect(workingNow({ items: [], draft: '쓰는 글', compacting: true })).toBe('앞 내용을 압축하는 중')
  })
  it('걸린 시간', () => {
    expect(tookName(38_900)).toBe('38초')
    expect(tookName(84_000)).toBe('1분 24초')
    expect(tookName(3_723_000)).toBe('1시간 2분')
    expect(tookName(-500)).toBe('0초')
  })
  it('1분 넘게 바뀐 것이 없을 때만 마지막 변화를 붙인다', () => {
    expect(quietName(0, 59_000)).toBeUndefined()
    expect(quietName(0, 185_000)).toBe('마지막 변화 3분 전')
    expect(quietName(NaN, 185_000)).toBeUndefined()
  })
  it('줄에 하는 일 · 마지막 변화 · 걸린 시간이 함께 보인다', () => {
    const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
    const html = renderToStaticMarkup(<ChatWorking chat={{ items: [step('Bash', 'pnpm test', false)], since: ago(264_500), updated: ago(185_000) } as unknown as Chat} />)
    expect(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).toBe('작업 중 명령 · pnpm test 마지막 변화 3분 전 4분 24초')
  })
})

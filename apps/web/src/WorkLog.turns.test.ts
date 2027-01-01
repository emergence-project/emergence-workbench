import { describe, expect, it } from 'vitest'
import type { ChatItem } from './api'
import { chatFold } from './talkFold'
import { blockKeys, chatLog } from './WorkLog'

it('줄의 이름은 앞줄이 잘려도 그대로이고, 같은 시각의 줄도 겹치지 않는다 (12/28, 보던 줄 지키기)', () => {
  const at = (n: number) => `2026-12-28T02:00:0${n}Z`
  const items: ChatItem[] = [
    { kind: 'user', at: at(0), text: '말' }, { kind: 'step', at: at(1), tool: 'Bash', summary: 'b' }, { kind: 'text', at: at(2), text: '답' }, { kind: 'result', at: at(3), ok: true },
    { kind: 'user', at: at(4), text: '말' }, { kind: 'step', at: at(5), tool: 'Bash', summary: 'b' }, { kind: 'text', at: at(6), text: '글' }, { kind: 'text', at: at(6), text: '글' },
  ]
  const keys = (list: ChatItem[]) => { const { blocks, log } = chatLog(list); return blockKeys(blocks, log) }
  const all = keys(items)
  expect(new Set(all).size).toBe(all.length)
  expect(keys(items.slice(4))).toEqual(all.slice(-4))
})

describe('답 없이 끊긴 차례 (12/27 피드백)', () => {
  const at = '2026-12-27T02:00:00Z'
  const user = (more: { mid?: boolean; queued?: boolean; point?: string } = {}): ChatItem => ({ kind: 'user', at, text: '말', ...more })
  const edit = (file: string): ChatItem => ({ kind: 'edit', at, file, parts: [], added: 1, removed: 0 })
  const step: ChatItem = { kind: 'step', at, tool: 'Bash', summary: 'b' }
  const text: ChatItem = { kind: 'text', at, text: '답' }
  const result: ChatItem = { kind: 'result', at, ok: true }
  const stopped: ChatItem = { kind: 'error', at, text: '멈춤' }
  const names = (items: ChatItem[], live = false, fold = true) => chatLog(items, fold, live).blocks.map((b) => (b.kind === 'one' ? b.item.kind
    : b.kind === 'proc' ? 'proc' : `${b.kind}:${(b.edits ?? []).map((e) => e.file).join(',')}`))

  it('고친 파일을 다음 차례의 답이 아니라 끊긴 차례에 모은다', () => {
    expect(names([user(), edit('a.ts'), stopped, user(), text, result])).toEqual(['user', 'stopped:a.ts', 'user', 'answer:'])
    expect(names([user(), edit('a.ts'), stopped, user(), edit('b.ts'), text, result])).toEqual(['user', 'stopped:a.ts', 'user', 'answer:b.ts'])
  })
  it('끊기기 전 과정과 안내(끊긴 명령까지)를 하나로 묶고, 접을 때 글로 센다', () => {
    const cut: ChatItem = { kind: 'interrupted', at, tool: 'Bash', command: 'ls' }
    const { blocks } = chatLog([user(), step, edit('a.ts'), step, cut, stopped], true, false)
    expect(blocks).toMatchObject([{ kind: 'one' }, { kind: 'stopped', notices: [cut, stopped], proc: { from: 1, to: 1 }, edits: [{ file: 'a.ts' }] }])
    expect(chatFold(blocks)).toEqual({ shown: [0, 1], older: 0 })
  })
  it('안내 없이 끊겨도 다음 말이 차례를 연 말(point)이면 나눈다', () => {
    expect(names([user(), edit('a.ts'), user({ point: 'p' }), text, result])).toEqual(['user', 'edits:a.ts', 'user', 'answer:'])
  })
  it('도는 차례는 줄 그대로 두고, 앞의 끊긴 차례만 묶는다', () => {
    expect(names([user(), edit('a.ts'), stopped, user(), edit('b.ts')], true)).toEqual(['user', 'stopped:a.ts', 'user', 'edit'])
    expect(names([user(), edit('a.ts'), stopped], true)).toEqual(['user', 'edit', 'error'])
  })
  it('도는 차례에 끼운 말(mid) · 줄 선 말 · 줄 섰다 읽힌 말은 차례를 나누지 않는다', () => {
    for (const more of [{ mid: true }, { queued: true }, {}]) {
      expect(names([user(), edit('a.ts'), user(more), edit('b.ts'), text, result]).at(-1)).toBe('answer:a.ts,b.ts')
    }
  })
  it('끝난 차례 뒤의 오류 줄은 그대로 두고, 연구 대화는 안내를 묶지 않고 고친 노트만 모은다', () => {
    expect(names([user(), text, result, stopped, user(), text, result])).toEqual(['user', 'answer:', 'error', 'user', 'answer:'])
    const { blocks } = chatLog([user(), step, edit('a.md'), stopped], false, false)
    expect(blocks.map((b) => (b.kind === 'one' ? b.item.kind : b.kind))).toEqual(['user', 'proc', 'error', 'edits'])
    expect(blocks[3]).toEqual({ kind: 'edits', notes: [{ kind: 'note', file: 'a.md' }] })
  })
})

describe('끝난 차례에 고친 노트 (12/28 피드백)', () => {
  const at = '2026-12-28T02:00:00Z'
  const user: ChatItem = { kind: 'user', at, text: '써 줘' }
  const text: ChatItem = { kind: 'text', at, text: '썼습니다' }
  const result: ChatItem = { kind: 'result', at, ok: true }
  const edit = (file: string, more: { small?: true; via?: 'command' } = {}): ChatItem => ({ kind: 'edit', at, file, parts: [], added: 1, removed: 0, ...more })
  const step = (tool: string, summary: string, call?: string): ChatItem => ({ kind: 'step', at, tool, summary, ...(call && { call }) })
  const notes = (items: ChatItem[]) => chatLog(items).blocks.flatMap((b) => (b.kind === 'answer' ? [b.notes] : []))

  it('연구노트와 개념노트를 하나씩, 차례마다 그 답에 모은다', () => {
    const items = [user, step('mcp__workbench__concept_edit', 'planar-graph'), step('mcp__workbench__note_edit', 'n/a/note.md'), edit('n/a/note.md'), edit('n/a/note.md'), step('mcp__workbench__concept_edit', 'planar-graph'), text, result, user, text, result]
    expect(notes(items)).toEqual([[{ kind: 'concept', id: 'planar-graph' }, { kind: 'note', file: 'n/a/note.md' }], undefined])
    expect(chatLog(items).blocks.some((b) => b.kind === 'one' && b.item.kind === 'edit')).toBe(false)
  })
  it('다른 프로젝트의 노트는 도구 줄에서 프로젝트를 찾고, 전의 도구 이름도 센다', () => {
    expect(notes([user, step('note_edit', 'other · n/b/note.md'), edit('n/b/note.md'), step('edit_concept', 'tree'), text, result]))
      .toEqual([[{ kind: 'note', file: 'n/b/note.md', rid: 'other' }, { kind: 'concept', id: 'tree' }]])
  })
  it('막힌 고침은 세지 않고, 작은 실수와 명령으로 고친 파일은 줄 그대로 둔다', () => {
    const blocked: ChatItem = { kind: 'blocked', at, tool: 'concept_edit', reason: '막힘', call: 'c1' } as ChatItem
    expect(notes([user, step('mcp__workbench__concept_edit', 'tree', 'c1'), blocked, text, result])).toEqual([undefined])
    const { blocks } = chatLog([user, edit('a.md', { small: true }), edit('b.py', { via: 'command' }), text, result])
    expect(blocks.filter((b) => b.kind === 'one' && b.item.kind === 'edit')).toHaveLength(2)
  })
  it('도는 차례의 고침은 줄 그대로', () => {
    expect(chatLog([user, edit('a.md')]).blocks.map((b) => (b.kind === 'one' ? b.item.kind : b.kind))).toEqual(['user', 'edit'])
  })
})

describe('부품으로 조립한 카드의 자리 (명세 176)', () => {
  const at = '2026-12-29T10:00:00Z'
  const card = (id: string): ChatItem => ({ kind: 'screen', at, id, rid: 'r', title: id, pages: [{ text: '글' }] })
  const user: ChatItem = { kind: 'user', at, text: '설명해 줘', point: 'p' }, step: ChatItem = { kind: 'step', at, tool: 'mcp__rw__screen_show', summary: '' }
  const said: ChatItem = { kind: 'text', at, text: '세 단계입니다' }, end: ChatItem = { kind: 'result', at, ok: true }
  const kinds = (items: ChatItem[], live = false) => chatLog(items, false, live).blocks.map((b) => (b.kind === 'one' ? b.item.kind : b.kind === 'answer' ? `answer:${(b.screens ?? []).map((s) => s.id).join(',')}` : b.kind))
  it('끝난 차례에서는 답 말풍선 안에, 도는 차례와 답 없는 차례에서는 제자리에 둔다', () => {
    expect(kinds([user, step, card('a'), step, card('b'), said, end])).toEqual(['user', 'proc', 'proc', 'answer:a,b'])
    expect(kinds([user, step, card('a'), said, card('b'), end])).toEqual(['user', 'proc', 'answer:a,b'])
    expect(kinds([user, step, card('a')], true)).toEqual(['user', 'proc', 'screen'])
    expect(kinds([user, step, card('a'), end, user, said, end])).toEqual(['user', 'proc', 'screen', 'result', 'user', 'answer:'])
  })
  describe('답하지 않은 문제가 나온 차례부터의 생각은 답한 뒤에 보인다', () => {
    const think = (when = at): ChatItem => ({ kind: 'think', at: when, text: '정답은 2번' })
    const quiz = (mine?: string): ChatItem => ({ kind: 'screen', at, id: 'q', rid: 'r', title: 'q', pages: [{ quiz: { q: '왜?', choices: ['가', '나'], answer: '2', ...(mine && { mine }) }, from: ['a.md'] }] })
    const held = (items: ChatItem[]) => chatLog(items).log.flatMap((e) => (e.kind === 'think' ? [!!e.held] : []))
    it('답하지 않고 힌트를 물은 다음 차례의 생각도 감추고, 답하면 모두 보인다', () => {
      const talk = (mine?: string) => [user, think(), said, end, user, think(), step, quiz(mine), think(), said, end, user, think(), said, end]
      expect(held(talk())).toEqual([false, true, true, true])
      expect(held(talk('1'))).toEqual([false, false, false, false])
    })
    it('답한 문제 뒤에 답하지 않은 문제가 있으면 뒤의 문제가 나온 차례부터 감춘다', () => {
      expect(held([user, think(), quiz('1'), said, end, user, think(), quiz(), said, end, user, think()])).toEqual([false, true, true])
    })
    it('줄 섰다 읽힌 말이 차례 가운데 있어도 그 앞의 생각까지 감춘다', () => {
      expect(held([user, think(), { kind: 'user', at, text: '짧게' }, step, quiz(), said, end])).toEqual([true])
    })
    it('긴 대화에서 카드만 뒤로 밀려 남아도 그 차례의 생각을 감춘다', () => {
      const late = '2026-12-29T11:00:00Z', lateEnd: ChatItem = { kind: 'result', at: late, ok: true }
      expect(held([user, think(), said, end, user, think(), said, lateEnd, user, think(late), said, lateEnd, quiz(), user, think(late)])).toEqual([false, true, true, true])
    })
  })
})

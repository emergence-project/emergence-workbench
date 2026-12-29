// note_move의 허락 판정 (12/28): 떠나는 곳과 옮길 곳을 모두 본다
import type { ChatScope } from '@rw/core/contract/agentChats'
import { describe, expect, it } from 'vitest'
import { judge, type PolicyCtx, type Verdict } from './agentPolicy.js'
import { criticalOf } from './agentKid.js'

const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: 'proj', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'project' }, repo: '/r/proj', readable: [], claimedBy: () => undefined, ...o })
const file = 'workbench/topics/gauge/fix/note.md'
const move = (o: Partial<PolicyCtx>, input: Record<string, unknown> = {}): Verdict => judge(ctx(o), 'mcp__workbench__note_move', { project: 'proj', file, to_group: null, ...input })
const also: ChatScope = { kind: 'project', also: ['two'] }, all: ChatScope = { kind: 'all' }

describe('note_move의 허락 판정', () => {
  it('제 프로젝트 안과 함께 고른 프로젝트로는 묻지 않고 옮기고, 옮기는 노트를 잡는다', () => {
    expect(move({})).toEqual({ kind: 'allow', claim: file })
    expect(move({}, { to_project: 'proj', to_group: 't' }).kind).toBe('allow')
    expect(move({ mode: 'auto' }).kind).toBe('allow')
    expect(move({ scope: also }, { to_project: 'two' }).kind).toBe('allow')
    expect(move({ scope: also }, { project: 'two', to_project: 'proj' })).toEqual({ kind: 'allow', claim: `two:${file}` })
  })

  it('읽기 전용 · 계획 승인 전 · 앱 고치기 대화는 옮기지 못한다', () => {
    for (const o of [{ write: 'read' }, { write: 'read', scope: all }, { mode: 'plan' }, { scope: { kind: 'app' } }] satisfies Partial<PolicyCtx>[]) expect(move(o).kind, JSON.stringify(o)).toBe('deny')
    expect(move({ mode: 'plan', planOk: true }).kind).toBe('allow')
  })

  it('떠나는 곳이나 옮길 곳이 이 대화가 고치는 곳이 아니면 막는다', () => {
    const cases: [Partial<PolicyCtx>, Record<string, unknown>][] = [
      [{}, { to_project: 'other' }], [{}, { project: 'other' }], [{}, { project: 'other', to_project: 'proj' }],
      [{ scope: also }, { to_project: 'other' }], [{ scope: also }, { project: 'other', to_project: 'two' }],
      // 지식 라이브러리는 개념노트 고치기와 같이 라이브러리의 대화만
      [{}, { to_project: '_library' }], [{ scope: also }, { to_project: '_library' }], [{}, { project: '_library', file: 'concepts/x', to_project: 'proj' }],
      [{ rid: '_library' }, { project: '_library', file: 'concepts/x', to_project: 'proj' }], [{ rid: '_library' }, { project: 'proj', to_project: '_library' }],
      [{}, { project: '' }], [{}, { project: undefined }],
    ]
    for (const [o, input] of cases) {
      const v = move(o, input)
      expect(v.kind, JSON.stringify([o, input])).toBe('deny')
      expect(v.kind === 'deny' && v.message).toContain('central_help')
    }
    expect(move({ rid: '_library' }, { project: '_library', file: 'concepts/x', to_group: 'graph' }).kind).toBe('allow')
    expect(move({ rid: '_library', scope: also }, { project: '_library', file: 'concepts/x', to_project: 'two' }).kind).toBe('allow')
  })

  it('전체 범위의 옛 대화는 다른 곳이면 한 번씩 묻고, 그 카드는 중앙이 대신 답하지 않는다', () => {
    const v = move({ scope: all }, { to_project: '_library' })
    expect(v).toMatchObject({ kind: 'ask', once: true })
    expect(move({ scope: all }).kind).toBe('allow')
    const asks = move({ mode: 'ask' })
    expect(asks).toMatchObject({ once: true })
    for (const x of [v, asks]) {
      if (x.kind !== 'ask') throw new Error(`묻지 않음: ${x.kind}`)
      expect(criticalOf({ kind: 'ask', at: '', id: 'k', tool: 'note_move', summary: x.summary, does: x.does }, { rid: 'proj' })?.key).toBe('notes')
    }
  })

  it('주제 · 노트 범위의 대화는 옮긴 뒤의 자리도 그 범위 안이어야 한다', () => {
    const kinds = (scope: ChatScope, o: Partial<PolicyCtx> = {}) => ['gauge', 'other', 'gauge2', 'gauge/../other', null, undefined, ''].map((to_group) => move({ scope, ...o }, { to_group }).kind)
    const own = ['allow', 'deny', 'deny', 'deny', 'deny', 'deny', 'deny']
    expect(kinds({ kind: 'topic', target: 'gauge' })).toEqual(own)
    expect(kinds({ kind: 'note', target: file })).toEqual(own)
    expect(kinds({ kind: 'topic', target: 'gauge' }, { mode: 'ask' })).toEqual(['ask', ...own.slice(1)])
    // 제 프로젝트를 적어 불러도 같다. 프로젝트 전체 범위의 대화는 카드 없이 옮긴다
    expect(move({ scope: { kind: 'topic', target: 'gauge' } }, { to_project: 'proj', to_group: 'other' }).kind).toBe('deny')
    for (const scope of [{ kind: 'project' }, also, all] satisfies ChatScope[]) expect(move({ scope }, { to_group: 'other' }).kind).toBe('allow')
  })

  it('주제 · 노트 범위의 대화는 그 안의 노트만, 다른 대화가 고치는 중인 노트는 옮기지 않는다', () => {
    const topic: ChatScope = { kind: 'topic', target: 'gauge' }
    expect(move({ scope: topic }, { to_group: 'gauge' }).kind).toBe('allow')
    expect(move({ scope: topic }, { file: 'workbench/notes/x/note.md' }).kind).toBe('deny')
    expect(move({ scope: topic }, { to_project: 'two' }).kind).toBe('deny')
    const taken = move({ claimedBy: (f, r) => (f === file && r === undefined ? '다른 일' : undefined) })
    expect(taken.kind === 'deny' && taken.reason).toContain('다른 일')
    expect(move({ scope: also, claimedBy: (f, r) => (f === file && r === 'two' ? '다른 일' : undefined) }, { project: 'two', to_project: 'proj' }).kind).toBe('deny')
  })
})

describe('note_rename의 허락 판정', () => {
  const rename = (o: Partial<PolicyCtx>, input: Record<string, unknown> = {}): Verdict => judge(ctx(o), 'mcp__workbench__note_rename', { project: 'proj', file, title: '새 제목', ...input })
  const topic: ChatScope = { kind: 'topic', target: 'gauge' }

  it('이 대화가 고치는 노트는 묻지 않고 바꾸고 잡는다. 주제로 좁힌 대화도 제 노트는 바꾼다', () => {
    expect(rename({})).toEqual({ kind: 'allow', claim: file })
    expect(rename({ scope: topic })).toEqual({ kind: 'allow', claim: file })
    expect(rename({ scope: { kind: 'note', target: file } }).kind).toBe('allow')
    expect(rename({ scope: also }, { project: 'two' })).toEqual({ kind: 'allow', claim: `two:${file}` })
    // 옮길 곳을 적어 보내도 보지 않는다
    expect(rename({ scope: topic }, { to_project: 'other', to_group: 'other' }).kind).toBe('allow')
  })

  it('읽기 전용 · 계획 승인 전 · 앱 고치기 대화 · 범위 밖 · 다른 프로젝트 · 라이브러리 · 다른 대화가 잡은 노트는 막는다', () => {
    const cases: [Partial<PolicyCtx>, Record<string, unknown>?][] = [
      [{ write: 'read' }], [{ mode: 'plan' }], [{ scope: { kind: 'app' } }], [{ scope: topic }, { file: 'workbench/notes/x/note.md' }],
      [{}, { project: 'other' }], [{ scope: also }, { project: 'other' }], [{}, { project: '_library', file: 'concepts/x' }], [{}, { project: undefined }], [{ claimedBy: () => '다른 일' }],
    ]
    for (const [o, input] of cases) expect(rename(o, input).kind, JSON.stringify([o, input])).toBe('deny')
  })

  it('묻는 카드는 새 제목을 보이고, 중앙이 대신 답하지 않는다', () => {
    for (const v of [rename({ mode: 'ask' }), rename({ scope: all }, { project: 'other' })]) {
      if (v.kind !== 'ask') throw new Error(`묻지 않음: ${v.kind}`)
      expect(v).toMatchObject({ once: true })
      expect(v.summary).toContain('노트 제목 바꾸기')
      expect(v.summary).toContain('「새 제목」')
      expect(criticalOf({ kind: 'ask', at: '', id: 'k', tool: 'note_rename', summary: v.summary, does: v.does }, { rid: 'proj' })?.key).toBe('notes')
    }
  })
})

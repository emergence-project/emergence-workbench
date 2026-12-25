// 작업물에 하는 일 (12/23 검토 outputs-4 · outputs-5 · outputs-7): 여럿 처리는 하나가 거절돼도 끝까지 하고 한 번만 알린다.
// 삭제 확인 창과 선택 줄은 막는 까닭(근거 · 작업)을 가려 적는다. 정보 칸의 빈 안내는 폰에 없는 길을 알리지 않는다
import { describe, expect, it, vi } from 'vitest'
import type { OutputRow } from './api'
import { batchFailText, infoHint, lockText, notDeletedText, outputBatches, pickedLockNote } from './outputActions'

const row = (id: string, uses: OutputRow['uses'] = [], state: OutputRow['state'] = 'waiting'): OutputRow => ({
  id, folder: `workbench/outputs/${id}/`, name: `${id}.md`, kind: 'report', group: 'file', ext: 'md', state, stored: state === 'used' ? 'checked' : state,
  size: 1, total: 1, outsideGit: false, versions: [{ n: 1, by: 'c1', at: '2026-12-23T10:00', size: 1, kept: true }], uses,
  created: '2026-12-23T10:00', updated: '2026-12-23T10:00', preview: 'text', hash: `h-${id}`,
})
const byTask = (task: 'open' | 'done' | 'closed'): OutputRow['uses'] => [{ kind: 'task', label: '작업 「세기」', ref: 't1', task }]
const byNote: OutputRow['uses'] = [{ kind: 'note', label: '노트 「근거」', ref: 'workbench/notes/n/note.md' }]

/** 둘째 것만 서버가 거절하는 api */
function fakes(reject = 'b') {
  const patch = vi.fn(async (id: string, _hash: string, p: { state?: OutputRow['stored'] }) => {
    if (id === reject) throw new Error('진행 중인 작업이 가리키는 작업물은 보관하지 않습니다')
    return { output: { ...row(id), state: p.state!, stored: p.state! } }
  })
  const remove = vi.fn(async (id: string) => {
    if (id === reject) throw new Error('작업이 가리키는 작업물은 삭제하지 않습니다')
    return { ok: true as const }
  })
  const say = vi.fn(), reload = vi.fn(async () => undefined)
  return { patch, remove, say, reload, batches: outputBatches({ patch, remove } as never, say, reload) }
}
const three = [row('a'), row('b'), row('c')]

describe('여럿에 하는 일: 하나가 거절돼도 끝까지 한다', () => {
  it('상태 바꾸기: 셋 가운데 둘째가 거절되면 첫째 · 셋째는 바꾸고, 알림은 한 번, 실패한 것을 돌려준다', async () => {
    const f = fakes()
    const r = await f.batches.setState(three, 'archived')
    expect(f.patch.mock.calls.map((c) => c[0])).toEqual(['a', 'b', 'c'])
    expect(r.done.map((o) => o.id)).toEqual(['a', 'c'])
    expect(r.failed.map((x) => x.o.id)).toEqual(['b'])
    expect(f.say).toHaveBeenCalledTimes(1)
    expect(f.say.mock.calls[0]).toEqual(['작업물 2개를 바꾸고 1개는 바꾸지 못했습니다: 진행 중인 작업이 가리키는 작업물은 보관하지 않습니다', undefined, { error: true }])
    expect(f.reload).toHaveBeenCalledTimes(1)
  })

  it('삭제: 둘째가 거절돼도 셋째를 지우고, 지운 수와 남은 수를 한 번에 알린다', async () => {
    const f = fakes()
    const r = await f.batches.remove(three)
    expect(f.remove.mock.calls.map((c) => c[0])).toEqual(['a', 'b', 'c'])
    expect(r.done.map((o) => o.id)).toEqual(['a', 'c'])
    expect(r.failed.map((x) => x.o.id)).toEqual(['b'])
    expect(f.say).toHaveBeenCalledTimes(1)
    expect(f.say.mock.calls[0]![0]).toBe('작업물 2개를 삭제하고 1개는 삭제하지 못했습니다: 작업이 가리키는 작업물은 삭제하지 않습니다')
    expect(f.say.mock.calls[0]![2]).toEqual({ error: true })
  })

  it('모두 확인함: 거절된 것이 있어도 알림은 하나이고, 되돌리기는 바꾼 것만 되돌린다', async () => {
    const f = fakes()
    const r = await f.batches.checkAll([...three, row('d', [], 'checked')])
    expect(f.patch.mock.calls.map((c) => c[0])).toEqual(['a', 'b', 'c'])
    expect(r.failed.map((x) => x.o.id)).toEqual(['b'])
    expect(f.say).toHaveBeenCalledTimes(1)
    const [text, undo, opts] = f.say.mock.calls[0]!
    expect(text).toContain('작업물 2개를 바꾸고 1개는 바꾸지 못했습니다')
    expect(opts).toEqual({ error: true })
    f.patch.mockClear()
    undo.run()
    await vi.waitFor(() => expect(f.patch.mock.calls.map((c) => [c[0], c[2]])).toEqual([['a', { state: 'waiting' }], ['c', { state: 'waiting' }]]))
  })

  it('모두 되면 지금까지의 알림 그대로, 하나만 했다가 거절되면 그 까닭만', async () => {
    const ok = fakes('none')
    await ok.batches.setState(three, 'checked')
    expect(ok.say).not.toHaveBeenCalled()
    await ok.batches.remove(three)
    expect(ok.say.mock.calls).toEqual([['작업물 3개를 삭제했습니다']])
    const one = fakes()
    await one.batches.setState([row('b')], 'archived')
    expect(one.say.mock.calls[0]![0]).toBe('진행 중인 작업이 가리키는 작업물은 보관하지 않습니다')
    expect(batchFailText({ done: [], failed: [{ o: row('b'), message: 'x' }] }, 'delete')).toBe('x')
  })
})

describe('삭제 확인 창: 삭제하지 않는 것의 까닭', () => {
  it('끝난 작업이 가리키는 것은 작업 까닭의 글을, 노트 근거는 근거 까닭의 글을 보인다', () => {
    const s = notDeletedText([row('free'), row('done-task', byTask('done')), row('noted', byNote, 'used')])
    expect(s).toBe(`「noted.md」: ${lockText('used', 'delete')}. 「done-task.md」: ${lockText('task', 'delete')}.`)
    // 작업 때문에 막힌 것에 「근거」라고 적지 않는다
    expect(notDeletedText([row('free'), row('done-task', byTask('done'))])).toBe('「done-task.md」: 버리거나 멈춰 닫은 작업만 가리킬 때 삭제할 수 있습니다.')
  })

  it('모두 지울 수 있으면 적을 것이 없다', () => {
    expect(notDeletedText([row('free'), row('dropped', byTask('closed'))])).toBe('')
  })
})

describe('여럿 선택 줄의 잠금 알림', () => {
  it('끝난 작업이 가리키는 것은 삭제하지 않는 수에 든다 (보관은 된다)', () => {
    expect(pickedLockNote([row('a', byTask('done')), row('b', byTask('done')), row('c')])).toBe('작업이 가리키는 2개는 삭제하지 않습니다')
  })
  it('보관과 삭제가 막힌 수가 다르면 따로 적고, 같으면 한 번에 적는다', () => {
    expect(pickedLockNote([row('a', byTask('done')), row('b', byNote, 'used'), row('c', byTask('open'))])).toBe('근거나 작업이 쓰는 것 가운데 2개는 보관하지 않고 3개는 삭제하지 않습니다')
    expect(pickedLockNote([row('b', byNote, 'used'), row('c', byTask('open')), row('d')])).toBe('근거나 진행 중인 작업이 쓰는 2개는 보관 · 삭제하지 않습니다')
  })
  it('막힌 것이 없으면 알리지 않는다', () => {
    expect(pickedLockNote([row('a'), row('b', byTask('closed'))])).toBeNull()
  })
})

describe('정보 칸의 빈 안내', () => {
  it('폰에서는 ⋯의 「정보 보기」를 말하지 않는다: 폰은 카드를 누르면 정보가 열린다', () => {
    expect(infoHint(true)).toBe('카드를 누르면 판과 사용처가 여기 보입니다.')
    expect(infoHint(true)).not.toContain('정보 보기')
    expect(infoHint(false)).toContain('「정보 보기」')
  })
})

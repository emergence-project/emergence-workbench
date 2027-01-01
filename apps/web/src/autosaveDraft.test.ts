import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConflictError } from './api/http'
import * as autosave from './autosave'

/** localStorage 흉내. room을 0으로 두면 자리가 없는 브라우저 */
function storage() {
  const map = new Map<string, string>()
  return {
    map, room: Infinity,
    get length() { return map.size },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem(k: string, v: string) { if (v.length > this.room) throw new Error('QuotaExceededError'); map.set(k, v) },
    removeItem: (k: string) => { map.delete(k) },
  }
}
function server(initial = 'a') {
  const file = { text: initial, hash: 'h0', n: 0 }
  const write = vi.fn(async (text: string, hash: string) => {
    if (hash !== file.hash) throw new ConflictError(file.hash)
    file.text = text
    file.hash = `h${++file.n}`
    return file.hash
  })
  return { file, write, outsideEdit(text: string) { file.text = text; file.hash = `x${++file.n}` } }
}
let disk: ReturnType<typeof storage>
/** 창 닫기 알림은 한 번만 걸리므로 시험이 모두 같은 창을 쓴다 */
const page = new EventTarget()
let drafts: typeof import('./autosaveDraft')
beforeEach(async () => {
  vi.useFakeTimers()
  disk = storage()
  vi.stubGlobal('localStorage', disk)
  vi.stubGlobal('window', page)
  drafts = await import('./autosaveDraft')
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const DOC = 'r1/notes/a.md'
/** 편집기 하나를 연다 */
function open(s: ReturnType<typeof server>, doc = DOC) {
  const lost: string[] = []
  const a = new autosave.Autosaver({ write: s.write, draft: new drafts.DraftSlot(doc), onLeftUnsaved: () => lost.push('left') })
  a.load(s.file.text, s.file.hash)
  a.attach()
  return { a, lost }
}
const settle = () => vi.advanceTimersByTimeAsync(3000)

describe('편집기가 내려갈 때 저장하지 못한 글', () => {
  it('저장에 실패한 채 떠나면 한 번 더 저장한다', async () => {
    const s = server()
    const { a } = open(s)
    s.write.mockRejectedValueOnce(new Error('offline'))
    a.edit('draft')
    await a.flush()
    expect(a.state).toBe('error')
    a.dispose()
    await settle()
    expect(s.file.text).toBe('draft')
    expect(drafts.findDraft(DOC)).toBeUndefined()
  })

  it('떠난 뒤 저장도 실패하면 초안을 남기고 알리며, 다시 열어 되살리면 저장된다', async () => {
    const s = server()
    const { a, lost } = open(s)
    s.write.mockRejectedValue(new Error('offline'))
    a.edit('draft')
    a.dispose()
    await settle()
    expect(lost).toEqual(['left'])
    expect(autosave.anyPending()).toBe(false)
    const again = open(s).a
    const d = drafts.findDraft(DOC)
    expect(d).toMatchObject({ text: 'draft', hash: 'h0' })
    s.write.mockReset().mockImplementation(async (text) => { s.file.text = text; return 'h9' })
    again.restore(d!)
    await settle()
    expect(s.file.text).toBe('draft')
    expect(disk.map.size).toBe(0)
    again.dispose()
  })

  it('충돌한 채 떠나도 초안이 남고, 되살려도 바깥에서 바뀐 글을 덮어쓰지 않는다', async () => {
    const s = server()
    const { a } = open(s)
    a.edit('draft')
    s.outsideEdit('outside')
    await a.flush()
    expect(a.state).toBe('conflict')
    a.edit('draft 2') // 충돌 뒤에 더 적은 글까지
    a.dispose()
    await settle()
    const again = open(s).a
    again.restore(drafts.findDraft(DOC)!)
    expect(again.text).toBe('draft 2')
    expect(again.state).toBe('conflict')
    await settle()
    expect(s.file.text).toBe('outside')
    again.dispose()
    expect(drafts.findDraft(DOC)?.text).toBe('draft 2') // 다시 떠나도 남는다
  })

  it('초안은 고치기 시작할 때의 글도 지녀, 되살린 뒤 파일이 바뀌었어도 병합할 수 있다', async () => {
    const s = server()
    const { a } = open(s)
    a.edit('draft')
    s.outsideEdit('outside')
    await a.flush()
    expect(a.base).toBe('a')
    a.dispose()
    await settle()
    s.outsideEdit('outside 2')
    const again = open(s).a
    again.restore(drafts.findDraft(DOC)!)
    expect([again.base, again.text, again.state]).toEqual(['a', 'draft', 'conflict'])
    await again.writeMerged('merged', s.file.hash)
    expect([s.file.text, again.text, again.base, again.state]).toEqual(['merged', 'merged', 'merged', 'saved'])
    expect(drafts.findDraft(DOC)).toBeUndefined()
  })

  it('처음 글까지 적을 자리가 없으면 내 글만 남기고, 그 초안은 처음 글을 모른다', () => {
    const slot = new drafts.DraftSlot(DOC)
    disk.room = 120
    slot.put('mine', 'h0', 'b'.repeat(200))
    slot.release()
    const left = drafts.findDraft(DOC)!
    expect(left.text).toBe('mine')
    expect(left.base).toBeUndefined()
    expect(drafts.draftsInMemory()).toBe(false)
  })

  it('저장 중에 더 적고 떠나면 마지막 글까지 저장한다', async () => {
    const s = server()
    const { a } = open(s)
    a.edit('one')
    void a.flush()
    a.edit('two')
    a.dispose()
    await settle()
    expect(s.file.text).toBe('two')
    expect(disk.map.size).toBe(0)
  })

  it('파일을 다시 읽어 버리거나 저장하면 초안도 지운다', async () => {
    const s = server()
    const { a } = open(s)
    a.edit('draft'); s.outsideEdit('outside')
    await a.flush()
    expect(disk.map.size).toBe(1)
    a.load(s.file.text, s.file.hash)
    expect(disk.map.size).toBe(0)
    a.edit('ok')
    await a.flush()
    expect(disk.map.size).toBe(0)
    a.dispose()
  })
})

describe('초안을 두는 곳', () => {
  it('열려 있는 편집기의 글은 되살릴 초안으로 보이지 않고, 다른 편집기의 저장이 남의 초안을 지우지 않는다', async () => {
    const s = server()
    const one = open(s).a
    one.edit('one'); one.conflict()
    expect(disk.map.size).toBe(1)
    expect(drafts.findDraft(DOC)).toBeUndefined()
    const two = open(s).a
    two.edit('two')
    await two.flush()
    expect(s.file.text).toBe('two')
    one.dispose()
    expect(drafts.findDraft(DOC)?.text).toBe('one')
    two.dispose()
  })

  it('다른 문서의 초안은 보이지 않는다', () => {
    const a = open(server(), 'r1/notes/a.md#x').a
    a.edit('draft'); a.conflict(); a.dispose()
    expect(drafts.findDraft(DOC)).toBeUndefined()
    expect(drafts.findDraft('r1/notes/a.md#x')?.text).toBe('draft')
  })

  it('창을 닫을 때 아직 저장하지 않은 글을 남긴다', () => {
    const { a } = open(server())
    a.edit('draft')
    expect(disk.map.size).toBe(0)
    page.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    expect(disk.map.size).toBe(1)
    a.stop(); a.dispose()
    expect(disk.map.size).toBe(0)
  })

  it('브라우저에 자리가 없으면 메모리에 쥐고, 창을 닫기 전에 묻는다', () => {
    disk.room = 0
    const { a } = open(server())
    a.edit('draft'); a.conflict(); a.dispose()
    expect(disk.map.size).toBe(0)
    const d = drafts.findDraft(DOC)
    expect(d?.text).toBe('draft')
    expect(autosave.anyPending()).toBe(true)
    drafts.dropDraft(d!.id)
    expect(autosave.anyPending()).toBe(false)
  })

  it('읽을 수 없는 값은 건너뛴다', () => {
    disk.map.set(`rw-draft-${DOC}#bad`, '{')
    disk.map.set(`rw-draft-${DOC}#bad2`, '{"text":1}')
    expect(drafts.findDraft(DOC)).toBeUndefined()
  })
})

describe('파일을 다시 읽는 사이', () => {
  /** 답을 붙잡아 두는 읽기 */
  function slowRead(s: ReturnType<typeof server>) {
    const waits: (() => void)[] = []
    const read = vi.fn(() => { const d = { content: s.file.text, hash: s.file.hash }; return new Promise<typeof d>((r) => waits.push(() => r(d))) })
    return { read, answer: () => waits.shift()?.() }
  }

  it('적은 글을 덮지 않고 저장을 멈춘다', async () => {
    const s = server()
    const { a } = open(s)
    s.outsideEdit('outside')
    const { read, answer } = slowRead(s)
    const apply = vi.fn()
    const done = autosave.reread(a, read, apply)
    a.edit('typed')
    answer(); await done
    expect(apply).not.toHaveBeenCalled()
    expect(a.text).toBe('typed')
    expect(a.state).toBe('conflict')
    a.stop(); a.dispose()
  })

  it('그사이 저장했으면 앞서 읽은 옛 글을 쓰지 않는다', async () => {
    const s = server()
    const { a } = open(s)
    const { read, answer } = slowRead(s)
    const apply = vi.fn()
    const done = autosave.reread(a, read, apply)
    a.edit('mine')
    await a.flush()
    answer(); await vi.advanceTimersByTimeAsync(0)
    answer(); await done
    expect(read).toHaveBeenCalledTimes(2)
    expect(apply).not.toHaveBeenCalled()
    expect(a.text).toBe('mine')
    expect(a.state).toBe('saved')
    a.dispose()
  })

  it('고치지 않았으면 새 글을 쓴다', async () => {
    const s = server()
    const { a } = open(s)
    s.outsideEdit('outside')
    const apply = vi.fn()
    await autosave.reread(a, async () => ({ content: s.file.text, hash: s.file.hash }), apply)
    expect(apply).toHaveBeenCalledWith({ content: 'outside', hash: s.file.hash })
    a.dispose()
  })

  it('버리고 다시 읽기: 누를 때의 글은 버리되 그 뒤에 적은 글은 버리지 않는다', async () => {
    const s = server()
    const { a } = open(s)
    a.edit('drop me')
    const first = slowRead(s), apply = vi.fn()
    let done = autosave.reread(a, first.read, apply, { discard: true })
    await settle() // 읽는 동안 버릴 글을 저절로 저장하지 않는다
    expect(s.write).not.toHaveBeenCalled()
    first.answer(); await done
    expect(apply).toHaveBeenCalledTimes(1)

    s.outsideEdit('outside')
    a.conflict()
    const second = slowRead(s)
    done = autosave.reread(a, second.read, apply, { discard: true })
    a.edit('after the click')
    second.answer(); await done
    expect(apply).toHaveBeenCalledTimes(1)
    expect(a.text).toBe('after the click')
    expect(a.state).toBe('conflict')
    a.stop(); a.dispose()
  })

  it('내려간 편집기에는 쓰지 않는다', async () => {
    const s = server()
    const { a } = open(s)
    s.outsideEdit('outside')
    const { read, answer } = slowRead(s), apply = vi.fn()
    const done = autosave.reread(a, read, apply)
    a.dispose()
    answer(); await done
    expect(apply).not.toHaveBeenCalled()
  })
})

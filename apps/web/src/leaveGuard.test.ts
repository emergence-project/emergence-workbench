import { afterEach, describe, expect, it, vi } from 'vitest'
import { Autosaver } from './autosave'
import { DraftSlot } from './autosaveDraft'

const askConfirm = vi.hoisted(() => vi.fn<(o: { title: string; hint?: string }) => Promise<boolean>>())
vi.mock('./askText', () => ({ askConfirm }))
const { keepsEditors, mayLeave } = await import('./leaveGuard')

let open: Autosaver[] = []
function editor(write: (text: string, hash: string) => Promise<string>) {
  const a = new Autosaver({ write, draft: new DraftSlot('r1/a.md') })
  a.load('a', 'h0'); a.attach()
  open.push(a)
  return a
}
afterEach(() => { for (const a of open) { a.stop(); a.dispose() } open = []; askConfirm.mockReset() })

describe('저장하지 못한 글이 있을 때 화면을 떠나기', () => {
  it('편집기가 그대로 있는 이동은 막지 않는다', () => {
    expect(keepsEditors({ page: 'part', rid: 'r', file: 'a' }, { page: 'notes', rid: 'r' })).toBe(true)
    expect(keepsEditors({ page: 'library', topic: 'a' }, { page: 'library', topic: 'a', section: 's' })).toBe(true)
    expect(keepsEditors({ page: 'part', rid: 'r', file: 'a' }, { page: 'part', rid: 'r2', file: 'a' })).toBe(false)
    expect(keepsEditors({ page: 'part', rid: 'r', file: 'a' }, { page: 'home' })).toBe(false)
    expect(keepsEditors({ page: 'library', topic: 'a' }, { page: 'library', topic: 'b' })).toBe(false)
  })

  it('다시 저장해 보고 되면 묻지 않는다', async () => {
    const write = vi.fn(async () => 'h1').mockRejectedValueOnce(new Error('offline'))
    const a = editor(write)
    a.edit('b'); await a.flush()
    expect(a.state).toBe('error')
    expect(await mayLeave()).toBe(true)
    expect(a.state).toBe('saved')
    expect(askConfirm).not.toHaveBeenCalled()
  })

  it('그래도 실패하거나 충돌이면 묻고, 고른 대로 한다', async () => {
    const write = vi.fn(async (): Promise<string> => { throw new Error('offline') })
    const a = editor(write)
    a.edit('b'); await a.flush()
    askConfirm.mockResolvedValueOnce(false)
    expect(await mayLeave()).toBe(false)
    expect(write).toHaveBeenCalledTimes(2)
    a.conflict()
    askConfirm.mockResolvedValueOnce(true)
    expect(await mayLeave()).toBe(true)
    expect(write).toHaveBeenCalledTimes(2) // 충돌한 글은 다시 쓰지 않는다
    // 이 시험에는 localStorage가 없다: 초안을 적지 못했으니 복사하라고 알린다
    expect(askConfirm.mock.lastCall?.[0].hint).toContain('복사')
  })
})

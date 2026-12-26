import { afterEach, describe, expect, it, vi } from 'vitest'
import { agentChatsApi } from './api'
import { fileAttaches, fileKind, IMAGE_MAX, splitFiles, uploadFiles } from './chatFiles'

const MB = 1024 * 1024
const file = (name: string, type = '', size = 3) => {
  const f = new File(['abc'], name, { type })
  Object.defineProperty(f, 'size', { value: size })
  return f
}
afterEach(() => vi.restoreAllMocks())

describe('files on the agent input', () => {
  it('splits a mixed pick into image cards and file tiles', () => {
    const png = file('a.png', 'image/png'), pdf = file('b.pdf', 'application/pdf'), huge = file('c.png', 'image/png', IMAGE_MAX + 1)
    expect(splitFiles([png, pdf, huge])).toEqual({ pictures: [png], others: [pdf, huge] })
  })

  it('names the kind and size on the tile', async () => {
    expect(fileKind({ name: 'paper.pdf', size: 2.4 * MB })).toMatch(/^PDF · 2\.4 ?MB$/)
    expect(fileKind({ name: 'Makefile', size: 10 })).toMatch(/^(파일|File) · /)
    const { add, fail } = await fileAttaches([file('paper.pdf', 'application/pdf')], 0)
    expect(add).toMatchObject([{ kind: 'upload', label: 'paper.pdf' }])
    expect(fail).toBeUndefined()
  })

  it('keeps out files over 50 MB, empty files and the 11th file, and says why', async () => {
    const big = await fileAttaches([file('big.zip', '', 50 * MB + 1), file('ok.csv')], 0)
    expect(big.add.map((a) => a.label)).toEqual(['ok.csv'])
    expect(big.fail).toMatch(/big\.zip.*50 ?MB/)
    const empty = await fileAttaches([file('none.txt', '', 0)], 0)
    expect([empty.add.length, empty.fail]).toEqual([0, expect.stringContaining('none.txt')])
    const many = await fileAttaches([file('10.csv'), file('11.csv')], 9)
    expect(many.add.map((a) => a.label)).toEqual(['10.csv'])
    expect(many.fail).toMatch(/10/)
  })

  it('uploads only when sending, and puts the server ref in', async () => {
    const up = vi.spyOn(agentChatsApi, 'upload').mockResolvedValue({ ref: 'upload:0123456789abcdef/a.csv', name: 'a.csv', bytes: 3 })
    const { add } = await fileAttaches([file('a.csv')], 0)
    expect(up).not.toHaveBeenCalled()
    const note = { kind: 'note', ref: 'notes/a.md', label: 'a' } as const
    expect((await uploadFiles([note, ...add], { chat: 'c1' })).map((a) => a.ref)).toEqual(['notes/a.md', 'upload:0123456789abcdef/a.csv'])
    expect(up).toHaveBeenCalledExactlyOnceWith(expect.any(File), { chat: 'c1' })
  })
})

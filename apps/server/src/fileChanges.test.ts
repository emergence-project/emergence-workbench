// 되돌리기 표의 한도 (12/28): 최근 100번, 모두 합쳐 300MB까지. 넘으면 오래된 것부터 버리고 마지막 것은 늘 남긴다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { beforeEach, expect, it, vi } from 'vitest'

type Mod = typeof import('./fileChanges.js')
let m: Mod
beforeEach(async () => { vi.resetModules(); m = await import('./fileChanges.js') })

const MB = 1024 * 1024
// 같은 버퍼를 나눠 써서 메모리를 쓰지 않는다: 크기는 길이로만 센다
const big = Buffer.alloc(120 * MB), huge = Buffer.alloc(301 * MB)
const keep = (after: Buffer, file = '/none/a.md') => m.keepUndo({ changes: [{ file, before: null, after }], folders: [], main: file, back: { rid: 'p', doc: 'a' }, names: new Map() })

it('100번까지 남기고, 넘으면 가장 오래된 것부터 버린다', () => {
  const tokens = Array.from({ length: 102 }, () => keep(Buffer.from('x')))
  expect(tokens.map((x) => m.canUndo(x))).toEqual([false, false, ...Array.from({ length: 100 }, () => true)])
  expect(() => m.undoChanges(tokens[0]!)).toThrow(/되돌릴 기록이 없습니다/)
})

it('모두 합쳐 300MB를 넘으면 오래된 것부터 버리고, 하나가 넘어도 마지막 것은 남긴다', () => {
  const [a, b, c] = [keep(big), keep(big), keep(big)]
  expect([a, b, c].map((x) => m.canUndo(x!))).toEqual([false, true, true])
  const last = keep(huge)
  expect([b, c, last].map((x) => m.canUndo(x!))).toEqual([false, false, true])
})

it('되돌리면 파일이 돌아오고, 그 표는 없어진다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-undo-')), file = path.join(dir, 'a.md')
  try {
    fs.writeFileSync(file, 'new')
    const token = keep(Buffer.from('new'), file)
    expect(m.undoChanges(token)).toEqual({ back: { rid: 'p', doc: 'a' }, skipped: [] })
    expect(fs.existsSync(file)).toBe(false)
    expect(m.canUndo(token)).toBe(false)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

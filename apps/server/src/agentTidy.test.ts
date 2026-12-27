import { describe, expect, it } from 'vitest'
import { due, TIDY_DAYS } from './agentTidy.js'

const old = new Date(Date.now() - (TIDY_DAYS + 1) * 86_400_000).toISOString()
const chat = (text: string) => ({ id: 'c', rid: 'p', state: 'idle', updated: old, items: [
  { kind: 'user' as const, at: old, text: '고쳐 줘' },
  { kind: 'text' as const, at: old, text },
] })

describe('저절로 보관 (11/24)', () => {
  it('끝난 대화는 7일 뒤 보관한다', () => expect(due(chat('PR을 합쳤습니다.'))).toBe(true))
  it('에이전트가 묻고 끝낸 대화는 답할 때까지 둔다', () => expect(due(chat('A와 B 중 어느 것으로 할까요?'))).toBe(false))
  it('글은 물음이 아니어도 답을 기다린다고 적은 대화는 두고, 사용자가 답한 뒤에는 보관한다 (12/27)', () => {
    const c = chat('시안 둘을 올렸습니다.')
    const told = { ...c, work: { asks: old } }
    expect(due(c)).toBe(true)
    expect(due(told)).toBe(false)
    const later = new Date(Date.parse(old) + 60_000).toISOString()
    const answered = { ...told, updated: later, items: [...c.items, { kind: 'user' as const, at: later, text: '첫째로 해 줘' }, { kind: 'text' as const, at: later, text: '고쳤습니다.' }] }
    expect(due(answered)).toBe(true)
  })
})

describe('압축한 원문이 깨졌을 때 (안정성 검토 #3)', () => {
  it('빈 대화로 열되, 깨진 압축 파일은 사본으로 남긴다', async () => {
    const fs = await import('node:fs')
    const os = await import('node:os')
    const path = await import('node:path')
    const { pack, packFile, unpack } = await import('./agentTidy.js')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-tidy-'))
    try {
      const c = chat('끝')
      expect(pack(dir, c)).toBe(true)
      expect(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([])
      fs.writeFileSync(packFile(dir, c.id), 'not gzip')
      unpack(dir, c)
      expect(c.items).toEqual([])
      const kept = fs.readdirSync(dir).filter((f) => f.includes('.corrupt-'))
      expect(kept).toHaveLength(1)
      expect(fs.readFileSync(path.join(dir, kept[0]!), 'utf8')).toBe('not gzip')
      // 옮겨 두었으니 다시 열어도 사본이 늘지 않는다
      const again = Object.assign(chat('끝'), { packed: 1 }); unpack(dir, again)
      expect(fs.readdirSync(dir).filter((f) => f.includes('.corrupt-'))).toHaveLength(1)
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })
})

// 작업물 탭의 저장 (명세 122): 새 판 하나, 그 사이 새 판이면 덮지 않음, 노트에 넣는 글
import { describe, expect, it } from 'vitest'
import { ConflictError } from './api/http'
import { saveEdit } from './outputEdit'
import { appendToNote, noteBeside, openNote, outputInNote, placeInsert } from './noteInsert'

type Api = Parameters<typeof saveEdit>[0]
/** 서버 흉내: 글과 hash를 갖고, hash가 다르면 409 */
function server(text: string) {
  const s = { text, hash: 'h1', n: 1, puts: [] as string[] }
  const row = () => ({ id: 'o', hash: s.hash, versions: Array.from({ length: s.n }, (_, i) => ({ n: i + 1 })) })
  const api = {
    list: async () => ({ outputs: [row()] }),
    text: async () => s.text,
    editText: async (_: string, hash: string, next: string) => {
      if (hash !== s.hash) throw new ConflictError(s.hash)
      s.puts.push(next); s.text = next; s.n++; s.hash = `h${s.n}`
      return { output: row() }
    },
  }
  return { s, api: api as unknown as Api }
}

describe('작업물 저장', () => {
  it('한 번에 새 판 하나가 되고, 이어서 저장할 hash를 받는다', async () => {
    const { s, api } = server('a')
    expect(await saveEdit(api, 'o', { text: 'a', hash: 'h1' }, 'b')).toEqual({ base: { text: 'b', hash: 'h2' }, n: 2 })
    expect(s.puts).toEqual(['b'])
  })
  it('그 사이 글이 바뀌었으면 덮지 않는다', async () => {
    const { s, api } = server('에이전트의 글')
    s.hash = 'h9'
    expect(await saveEdit(api, 'o', { text: 'a', hash: 'h1' }, 'b')).toBeNull()
    expect(s.text).toBe('에이전트의 글')
    expect(s.puts).toEqual([])
  })
  it('상태만 바뀌었으면(확인함 · 보관) 저장한다', async () => {
    const { s, api } = server('a')
    s.hash = 'h9'
    expect((await saveEdit(api, 'o', { text: 'a', hash: 'h1' }, 'b'))?.base.text).toBe('b')
    expect(s.puts).toEqual(['b'])
  })
})

describe('노트에 넣기', () => {
  const o = (name: string) => ({ name, ext: name.split('.').pop()!, folder: 'workbench/outputs/2026-12-22-plot/' })
  it('그림은 노트가 그리는 그림 문단, 나머지는 칩이 되는 링크. 빈칸 · 괄호가 든 이름은 <…>로 감싼다', () => {
    expect(outputInNote('workbench/notes/a/note.md', o('plot.svg'))).toEqual({ text: '![plot](../../outputs/2026-12-22-plot/plot.svg)', block: true })
    expect(outputInNote('workbench/notes/a/note.md', o('감쇠 진폭 (2).png')).text).toBe('![감쇠 진폭 (2)](<../../outputs/2026-12-22-plot/감쇠 진폭 (2).png>)')
    expect(outputInNote('workbench/calc/a/note.md', o('값.csv'))).toEqual({ text: '[값.csv](../../outputs/2026-12-22-plot/값.csv)', block: false })
  })
  it('커서 자리: 링크는 그 자리, 그림은 그 줄 뒤에 빈 줄을 두고', () => {
    const put = (doc: string, pos: number, block: boolean) => { const { at, insert } = placeInsert(doc, pos, { text: 'X', block }); return doc.slice(0, at) + insert + doc.slice(at) }
    expect(put('가나', 1, false)).toBe('가X나')
    expect(put('가나\n다', 1, true)).toBe('가나\n\nX\n\n다')
    expect(put('가나\n\n다', 1, true)).toBe('가나\n\nX\n\n다')
    expect(put('', 0, true)).toBe('X\n')
    expect(put('가\n\n', 3, true)).toBe('가\n\nX\n')
  })
  it('고른 노트에는 끝에. 줄바꿈 글자는 그 노트의 것', () => {
    expect(appendToNote('가\n', { text: 'X', block: true })).toBe('가\n\nX\n')
    expect(appendToNote('가\r\n\r\n', { text: 'X', block: false })).toBe('가\r\n\r\nX\r\n')
  })
  it('보이는 노트 편집기만 고르고, 여럿이면 마지막에 쓴 것', () => {
    const n = (file: string, seen: boolean) => ({ rid: 'p', file, visible: () => seen, insert: () => undefined })
    const a = openNote(n('a', true)), b = openNote(n('b', false))
    expect(noteBeside('p')?.file).toBe('a')
    expect(noteBeside('p', 'b')?.file).toBe('b')
    const c = openNote(n('c', true))
    a.use()
    expect(noteBeside('p')?.file).toBe('a')
    for (const x of [a, b, c]) x.close()
    expect(noteBeside('p')).toBeUndefined()
  })
})

// 글의 자리에 적은 의견 (명세 177 PR 3). 문단 아래의 자리와 보내는 요청은 브라우저 시험 scripts/shots/ask-board.mjs doc-says · doc-says-approve가 본다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, it, vi } from 'vitest'
import { closeSay, docSays, dropSays, saysText, startSay, written, writeSay } from './says'
import { ItemSays, SayPath } from './SayParts'

vi.mock('react', async (load) => ({ ...await load<typeof import('react')>(), useSyncExternalStore: (_: unknown, now: () => unknown) => now() }))
const P = '.agents/specs/1-x.md', kept = new Map<string, string>()
beforeEach(() => {
  kept.clear(); closeSay()
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), key: (i: number) => [...kept.keys()][i] ?? null, get length() { return kept.size } })
})
const add = (words: string, at: Parameters<typeof startSay>[1]) => { startSay(P, at); const id = docSays(P).at(-1)!.id; writeSay(P, id, words); return id }

it('적은 의견은 글마다 이 브라우저에 남고, 적지 않은 입력란은 다음 것을 열 때 없어진다', () => {
  add('줄여 주세요', { part: '3 변경', quote: '한 줄', block: '한 줄로 쓴다.', nth: 0 })
  startSay(P, { part: '', quote: '' })
  expect(docSays(P)).toHaveLength(2)
  const id = add('왜인가요?', { part: '', quote: '' })
  expect(docSays(P).map((x) => x.words)).toEqual(['줄여 주세요', '왜인가요?'])
  expect(docSays('.agents/specs/2-y.md')).toEqual([])
  dropSays(P, docSays(P).filter((x) => x.id !== id).map((x) => x.id)); dropSays(P, [id])
  expect(kept.size, '다 지우면 자리도 남기지 않는다').toBe(0)
})
it('한 번에 보내는 말에는 의견마다 자리와 그 자리의 글이 있다. 빈 의견은 보내지 않는다', () => {
  add('줄여 주세요', { part: '3 변경', quote: '한 줄' }); add('왜인가요?', { part: '', quote: '' }); startSay(P, { part: '5 위험', quote: '' })
  const [one] = written([{ path: P, says: docSays(P) }])
  expect(one!.says).toHaveLength(2)
  expect(saysText(one!.says)).toContain('1. 3 변경 · 「한 줄」\n줄여 주세요\n\n2. 글 전체\n왜인가요?')
  expect(saysText(one!.says)).not.toContain('5 위험')
})
it('물음에 적은 의견은 그 물음에만 보인다', () => {
  add('xlsx도 되나요?', { item: 'Q1', part: '정할 것', quote: '어떤 파일?' }); closeSay()
  const show = (item: string) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><SayPath.Provider value={P}><ItemSays item={item} /></SayPath.Provider></QueryClientProvider>)
  expect(show('Q1')).toContain('xlsx도 되나요?'); expect(show('Q1')).toContain('보내기 전'); expect(show('Q2')).toBe('')
})

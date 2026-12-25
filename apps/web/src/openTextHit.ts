import { LIBRARY_RID } from '@rw/core'
import type { TextHit } from './api'
import { msKey, setSession } from './blockSession'
import { go } from './router'

/**
 * 찾은 본문 줄을 연다 (명세 87 PR 3): 노트는 그 파일을 열고 그 줄로 간다(LaTeX 편집기는 그 줄, Markdown 읽기 화면은 찾는 말을 잠깐 칠한다).
 * 일지는 그날의 일지 파일을 연다 (일지 화면은 없다, 명세 108)
 */
export function openTextHit(hit: TextHit, word: string) {
  if (hit.kind === 'log') { go({ page: 'file', rid: hit.rid, path: hit.file }); return }
  setSession(msKey(hit.rid, hit.key), { reveal: { file: hit.file, line: hit.line, word, nonce: Date.now() } })
  go({ page: 'part', rid: hit.rid, file: hit.file })
}

/** 찾은 줄에서 칠할 말: 적은 말이 그 줄에 그대로 있으면 그 말, 아니면 그 줄에 있는 첫 낱말 */
export function hitWord(query: string, line: string): string {
  const term = query.trim(), low = line.toLowerCase(), words = term.split(/\s+/)
  return low.includes(term.toLowerCase()) ? term : words.find((w) => low.includes(w.toLowerCase())) ?? words[0]!
}

/** 노트의 이름이 찾는 말에 맞는지 (아니면 본문에서 맞은 것이다): 모든 낱말이 id · 제목 · 다른 이름에 있다 */
export function namedBy(note: { id: string; title: string; aliases: string[] }, query: string): boolean {
  const names = [note.id, note.title, ...note.aliases].join(' ').toLowerCase()
  return query.trim().toLowerCase().split(/\s+/).every((w) => names.includes(w))
}

/** 결과 줄에 보일 본문 글: 줄 앞의 Markdown 표시(-, #, 1., [!definition])를 뺀다 */
export const hitText = (line: string): string => line.replace(/^\s*(?:[#>*+-]+\s+|\d+\.\s+|\[![^\]]+\][+-]?\s+)+/, '')

/** 본문에서 찾은 개념노트를 그 줄에서 연다 (line은 머리말을 뺀 본문의 줄) */
export function openConceptHit(id: string, hit: { line: number; text: string }, query: string) {
  setSession(msKey(LIBRARY_RID, id), { reveal: { file: id, line: hit.line, word: hitWord(query, hit.text), nonce: Date.now() } })
  go({ page: 'library', topic: id })
}

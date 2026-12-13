import type { TextHit } from './api'
import { setSession } from './blockSession'
import { msKey } from './Manuscript'
import { go } from './router'

/**
 * 찾은 본문 줄을 연다 (명세 87 PR 3): 노트는 그 파일을 열고 그 줄로 간다(LaTeX 편집기는 그 줄, Markdown 읽기 화면은 찾는 말을 잠깐 칠한다).
 * 일지는 일지 화면을 연다
 */
export function openTextHit(hit: TextHit, word: string) {
  if (hit.kind === 'log') { go({ page: 'log', rid: hit.rid }); return }
  setSession(msKey(hit.rid, hit.key), { reveal: { file: hit.file, line: hit.line, word, nonce: Date.now() } })
  go({ page: 'part', rid: hit.rid, file: hit.file })
}

import type { MenuPick } from './parts/CaretMenu'
import { looksLikeRepoPath } from './repoPaths'

/** 링크 주소에 쓸 수 없는 글자(빈칸 · 괄호)만 바꾼 저장소 경로. 되돌리기는 repoPaths.tsx의 linkedPath */
const linkPath = (path: string): string => path.replace(/%/g, '%25').replace(/\s/g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29')

/** 글에 넣을 노트 · 파일 링크: [이름](저장소 경로). 이름 속 대괄호는 링크를 끊으므로 소괄호로 바꾼다 */
export const noteLink = (name: string, path: string): string =>
  `[${name.replace(/\s+/g, ' ').replace(/\[/g, '(').replace(/\]/g, ')').trim()}](${linkPath(path)})`

/**
 * 설명 칸의 @ 메뉴에 보일 것: 노트(이름 · 경로)와, 두 글자부터 저장소 파일. 노트의 파일은 노트로만 보인다.
 * 링크로 열 수 없는 경로(저장소 맨 위 파일처럼 폴더가 없는 것)는 뺀다
 */
export function noteLinkPicks(query: string, notes: readonly { title: string; file: string }[], files: readonly { path: string }[], insert: (link: string) => void, names: { note: string; file: string }): MenuPick[] {
  const q = query.toLowerCase()
  const has = (s: string) => s.toLowerCase().includes(q)
  const linkable = (path: string) => looksLikeRepoPath(linkPath(path))
  const isNote = new Set(notes.map((n) => n.file))
  return [
    ...notes.filter((n) => linkable(n.file) && (has(n.title) || has(n.file)))
      .map((n) => ({ key: `n:${n.file}`, label: n.title, meta: names.note, run: () => insert(noteLink(n.title, n.file)) })),
    ...(q.length < 2 ? [] : files.filter((f) => !isNote.has(f.path) && linkable(f.path) && has(f.path))
      .map((f) => ({ key: `f:${f.path}`, label: f.path, meta: names.file, run: () => insert(noteLink(f.path.split('/').pop() ?? f.path, f.path)) }))),
  ].slice(0, 8)
}

// 노트 본문에 `…`로 적은 저장소 파일 경로와 커밋 번호를 링크로 (12/16 17:45 피드백, 12/23 시안 note-links-8).
// 저장소에 있는 것만 링크가 되고, 없으면 코드 글씨 그대로다. 읽기 화면에서만 바뀌고 노트 파일의 글은 그대로다
import { useMemo } from 'react'
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { api, type RepoFile } from './api'
import { fileChipClass, fileLabel, fileMarkHtml, splitLine } from './fileIcons'
import { t } from './i18n'
import { Icon } from './icons'
import { svgHtml } from './linkMark'
import { qk } from './queries'
import { looksLikeRepoPath, movedNote } from './repoPaths'

/** 한 노트에서 찾아볼 경로 · 커밋의 수 (넘는 것은 코드 글씨로 남는다) */
const MAX = 60
const SHA = /^[0-9a-f]{7,40}$/
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const pathIn = (code: string) => splitLine(code).path.replace(/^\.\//, '')

/** 코드 글씨 하나가 통째로 경로나 커밋 번호인 것. 코드 블록과 명령 속의 것은 아니다 */
export function noteRefCandidates(text: string): { paths: string[]; shas: string[] } {
  const paths = new Set<string>(), shas = new Set<string>()
  for (const m of text.replace(/```[\s\S]*?```/g, '').matchAll(/(?<!`)`([^`\n]+)`(?!`)/g)) {
    const code = m[1]!.trim(), path = pathIn(code)
    if (SHA.test(code)) shas.add(code)
    else if (looksLikeRepoPath(path) && !path.startsWith('../')) paths.add(path)
  }
  return { paths: [...paths].slice(0, MAX), shas: [...shas].slice(0, MAX) }
}

export interface NoteRefs { files: ReadonlyMap<string, RepoFile>; commits: { web: string | null; shas: readonly string[] } }

/** 코드 글씨를 링크의 HTML로. 저장소에 없으면 undefined (글 그대로 둔다) */
export function noteRefHtml(code: string, { files, commits }: NoteRefs): string | undefined {
  if (commits.web && commits.shas.includes(code))
    return `<a class="a ext-link" href="${esc(`${commits.web}/commit/${code}`)}" target="_blank" rel="noreferrer noopener" title="${esc(t(`커밋 ${code} · GitHub에서 엽니다`, `Commit ${code} · opens on GitHub`))}">${code}<span class="ico ext-mark" aria-hidden="true">${svgHtml(Icon.external)}</span></a>`
  const path = pathIn(code), f = files.get(path)
  if (!f || f.status === 'missing') return undefined
  const tip = f.status === 'moved' ? t(`옮긴 파일 · 지금 자리 ${f.path}`, `Moved · now at ${f.path}`)
    : f.status === 'deleted' ? t('지운 파일 · 삭제 전 판을 엽니다', 'Deleted file · opens the last version') : t('작업 화면 탭으로 엽니다', 'Opens in a workspace tab')
  const note = movedNote(f)
  return `<span class="ob-file memo-path ${fileChipClass(path)}" role="link" tabindex="0" data-path="${esc(f.asked)}" data-source="${esc(code)}" title="${esc(`${path} · ${tip}`)}">${fileMarkHtml(path)}${esc(fileLabel(path, [...files.keys()]) + splitLine(code).line)}</span>${note ? `<span class="memo-path-note">${esc(note)}</span>` : ''}`
}

/** 누른 곳(또는 Enter를 누른 곳)의 파일 칩이 가리키는 경로. 칩이 아니면 null */
export function filePressed(e: { target: EventTarget | null; key?: string }): string | null {
  if (e.key !== undefined && e.key !== 'Enter') return null
  return e.target instanceof Element ? e.target.closest('.ob-file')?.getAttribute('data-path') ?? null : null
}

/** 다 찾은 뒤 한 번에: 하나 찾을 때마다 본문을 다시 그리지 않게 */
const settled = (rs: UseQueryResult<RepoFile>[]) => (rs.some((r) => r.isLoading) ? [] : rs.flatMap((r) => (r.data ? [r.data] : [])))

/** 본문 그리기에 줄 code (RenderOptions.code). text가 빈 글이면(고치는 중) 아무것도 찾지 않는다 */
export function useNoteRefs(rid: string, text: string): (code: string) => string | undefined {
  const { paths, shas } = useMemo(() => noteRefCandidates(text), [text])
  const files = useQueries({
    queries: paths.map((p) => ({ queryKey: qk.repoFile(rid, p, false), queryFn: () => api.research(rid).repoFile(p), staleTime: 30_000, retry: false })),
    combine: settled,
  })
  const commits = useQuery({ queryKey: qk.repoCommits(rid, shas.join(',')), queryFn: () => api.research(rid).repoCommits(shas), enabled: shas.length > 0, staleTime: 5 * 60_000, retry: false }).data
  return useMemo(() => {
    const refs: NoteRefs = { files: new Map(files.map((f) => [f.asked, f])), commits: commits ?? { web: null, shas: [] } }
    return (code) => noteRefHtml(code, refs)
  }, [files, commits])
}

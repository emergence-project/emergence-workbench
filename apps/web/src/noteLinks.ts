// 노트 본문의 [이름](상대 경로) 링크 (12/28 피드백 02:22): 노트의 폴더에서 푼 경로를 그 노트 · 작업 · 파일의 앱 주소로 바꾼다.
// 그대로 두면 브라우저가 앱 주소 밑의 없는 쪽을 연다. 노트 파일의 글은 그대로다
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { sameNoteFile } from '@rw/core'
import { notesApi } from './api'
import type { RenderOptions } from './ObsidianMarkdown'
import { qk } from './queries'
import { repoPathFrom } from './repoPaths'
import { href, type Route } from './router'

const TASK = /^workbench\/tasks\/([^/]+)\.md$/

/**
 * file 노트에 적힌 링크(to)가 가리키는 화면. 웹 · 메일 주소와 이 쪽 안의 #은 undefined (적힌 그대로 둔다), 저장소 밖이거나 풀 수 없는 경로는 null (열지 않는다).
 * notes = 이 프로젝트의 노트 파일들. 주제 폴더를 옮긴 노트도 찾는다
 */
export function noteLinkRoute(rid: string, file: string, to: string, notes: readonly string[]): Route | null | undefined {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(to)) return undefined
  const path = repoPathFrom(file, to)
  if (!path) return null
  const task = TASK.exec(path)?.[1]
  if (task) return { page: 'task', rid, task }
  const note = notes.includes(path) ? path : notes.find((n) => sameNoteFile(n, path))
  return note ? { page: 'part', rid, file: note } : { page: 'file', rid, path }
}

/** 라이브러리 블록의 doc은 파일 경로가 아니라 개념노트의 이름이다 */
const isFile = (doc: string | undefined): doc is string => !!doc?.includes('/')

/** 노트 본문을 그릴 때 줄 href (RenderOptions.href). file이 저장소의 노트 파일이 아니면 링크를 바꾸지 않는다 */
export function useNoteLinks(rid: string, file: string | undefined): RenderOptions['href'] {
  const rows = useQuery({ queryKey: qk.notes(rid), queryFn: () => notesApi(rid).list(), enabled: isFile(file) }).data
  return useMemo(() => {
    if (!isFile(file)) return undefined
    const notes = rows?.map((n) => n.file) ?? []
    return (to, doc = file) => {
      const route = isFile(doc) ? noteLinkRoute(rid, doc, to, notes) : undefined
      return route && href(route)
    }
  }, [rid, file, rows])
}

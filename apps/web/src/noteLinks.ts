// 노트 본문의 [이름](상대 경로) 링크 (12/28 피드백 02:22): 노트의 폴더에서 푼 경로를 그 노트 · 작업 · 파일의 앱 주소로 바꾼다.
// 그대로 두면 브라우저가 앱 주소 밑의 없는 쪽을 연다. 노트 파일의 글은 그대로다
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { appLinkTarget, looksLikeRepoPath, pathLinkTarget, type NoteLinkTarget } from '@rw/core'
import { notesApi } from './api'
import type { RenderOptions } from './ObsidianMarkdown'
import { qk } from './queries'
import { href, type Route } from './router'

/**
 * file 노트에 적힌 링크(to)가 가리키는 화면. 웹 · 메일 주소와 #은 undefined (적힌 그대로 둔다), 저장소 밖이거나 풀 수 없는 경로는 null (열지 않는다).
 * 경로를 푸는 규칙은 서버의 링크 목록과 같은 core note-links.ts
 */
export function noteLinkRoute(rid: string, file: string, to: string, notes: readonly string[]): Route | null | undefined {
  const at = pathLinkTarget(rid, file, to, notes)
  return at && routeOfTarget(at)
}

const routeOfTarget = (at: NoteLinkTarget): Route => at.kind === 'note' ? { page: 'part', rid: at.rid, file: at.file }
  : at.kind === 'task' ? { page: 'task', rid: at.rid, task: at.task }
    : at.kind === 'concept' ? { page: 'library', topic: at.id } : { page: 'file', rid: at.rid, path: at.path }

/**
 * 작업 글(file = 작업 파일)에 적힌 링크(to)가 가리키는 것. 작업 파일의 자리에서 먼저 풀고, 거기에 노트 · 작업이 없으면 저장소 맨 위에서 푼다:
 * 에이전트의 보고는 `../notes/…`처럼 작업 파일에서 센 경로를, 입력란의 @는 맨 위에서 센 경로를 적는다.
 * 작업 문서의 「링크」 칸(TaskLinks.tsx taskRefs)과 글 속 링크를 누를 때(taskLinkRoute)가 이 하나를 쓴다
 */
export function taskLinkTarget(rid: string, file: string, to: string, notes: readonly string[]): NoteLinkTarget | null | undefined {
  const at = appLinkTarget(to) ?? pathLinkTarget(rid, file, to, notes)
  return at?.kind === 'file' ? pathLinkTarget(rid, '', to, notes) ?? at : at
}

/**
 * 작업 글의 링크(href)를 누르면 갈 화면: 노트면 노트 화면, 작업이면 작업 문서, 그 밖의 파일이면 파일 탭.
 * 웹 주소와 #으로 시작하는 주소(앱 주소 · 이 쪽 안의 절)는 undefined라 브라우저에 맡긴다.
 * 노트도 작업도 아닌 것은 저장소의 경로로 보일 때만 파일 탭으로 열고, 저장소 밖을 가리키면 파일 탭이 까닭을 말한다
 */
export function taskLinkRoute(rid: string, file: string, href: string, notes: readonly string[]): Route | undefined {
  if (href.startsWith('#')) return undefined
  const at = taskLinkTarget(rid, file, href, notes)
  if (at === undefined) return undefined
  if (at && at.kind !== 'file') return routeOfTarget(at)
  let to = href
  try { to = decodeURI(to) } catch { /* 풀 수 없는 주소는 적힌 그대로 본다 */ }
  if (!looksLikeRepoPath(to)) return undefined
  return at ? routeOfTarget(at) : { page: 'file', rid, path: to.replace(/^\.\//, '') }
}

/** 이 프로젝트의 노트 파일들 (노트 목록과 같은 요청). 아직 받지 못했으면 빈 목록 */
export function useNoteFiles(rid: string): readonly string[] {
  const rows = useQuery({ queryKey: qk.notes(rid), queryFn: () => notesApi(rid).list() }).data
  return useMemo(() => rows?.map((n) => n.file) ?? [], [rows])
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

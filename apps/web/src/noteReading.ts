// 노트의 글을 읽는 화면이 함께 쓰는 것: 그릴 때의 값과 링크 따라가기 (노트 본문 MarkdownNote.tsx, 작업 문서, 기계 검증 칸)
import { useEffect, useMemo, useState } from 'react'
import { conceptsApi, type BibEntry, type ResearchApi } from './api'
import { loadCitedBib } from './citedBib'
import { CITE_EVENT, citeKeys } from './citeKeys'
import { useConceptRender } from './conceptRender'
import { sectionOf } from './conceptSection'
import { taskLinkRoute } from './noteLinks'
import { openCite } from './noteScreen'
import type { RenderOptions } from './ObsidianMarkdown'
import { go } from './router'

/** 기호 모음(공유 기호 파일) + 이 노트에서 처음 나온 순서의 인용 번호 + bib의 제목 (프로젝트 bib, 없으면 공유 라이브러리) */
export function useNoteRender(text: string, rapi: ResearchApi, rid?: string): RenderOptions {
  const base = useConceptRender(rid)
  const [bib, setBib] = useState<BibEntry[] | null>(null)
  const keys = useMemo(() => citeKeys(text), [text])
  const keyList = keys.join(',')
  useEffect(() => { void loadCitedBib(rapi, keyList ? keyList.split(',') : []).then(setBib) }, [rapi, keyList])
  return useMemo(() => {
    const byKey = new Map((bib ?? []).map((e) => [e.key, e]))
    return {
      ...base,
      // 예전 LaTeX 노트에서 옮긴 명령 가운데 KaTeX에 없는 것 (파일은 그대로 두고 그릴 때만)
      macros: { '\\Tilde': '\\tilde', ...base.macros },
      cite: (k: string) => { const i = keys.indexOf(k); return i >= 0 ? String(i + 1) : '?' },
      citeTitle: (k: string) => { const e = byKey.get(k); return e ? [e.author?.split(/\s+and\s+/)[0], e.year, e.title].filter(Boolean).join(' · ') : k },
    }
  }, [base, keys, bib])
}

/**
 * 작업 문서의 [이름](경로.md): 노트면 노트 화면, 작업이면 작업 문서, 그 밖의 파일이면 파일 탭으로 연다. 그대로 두면 브라우저가 앱 주소 밑의 없는 쪽을 연다.
 * file = 이 작업의 파일, notes = 이 프로젝트의 노트 파일들. 경로는 「링크」 칸과 같이 푼다 (noteLinks.ts taskLinkRoute).
 * 노트 본문에는 쓰지 않는다: 노트의 경로는 그 노트의 폴더에서만 센다 (noteLinks.ts)
 */
export function followPath(rid: string, file: string, notes: readonly string[], e: React.MouseEvent): boolean {
  const route = taskLinkRoute(rid, file, (e.target instanceof Element ? e.target.closest('a[href]')?.getAttribute('href') : null) ?? '', notes)
  if (!route) return false
  e.preventDefault()
  go(route)
  return true
}

/** [[링크]]를 누르면 그 개념노트를 이 프로젝트 작업 화면에서 연다 */
export function followLink(rid: string, e: React.MouseEvent): void {
  const link = (e.target as HTMLElement).closest('.ob-link')?.getAttribute('title')
  const target = link?.replace(/#.*$/, '').split('/').pop()
  const cite = (e.target as HTMLElement).closest('.ob-cite')
  if (cite) {
    e.preventDefault()
    // [1]을 누르면 그 논문을 고른다: 본문 아래 붙박이 「인용한 논문」 칸이 있으면 거기서(10/7 19:42), 없으면 정보 칸의 「인용한 논문」 보기에서 (명세 70 정보 패널)
    const key = cite.getAttribute('data-keys')?.split(' ')[0]
    const box = (e.currentTarget as HTMLElement).querySelector('.cited')
    if (key && box) box.dispatchEvent(new CustomEvent(CITE_EVENT, { detail: key }))
    else if (key) openCite(key)
    return
  }
  if (!target) return
  // 없는 이름이면 그 이름으로 개념노트 탭을 연다: 탭이 「아직 없는 노트」 화면을 보인다 (11/30 결정 2 B)
  // [[노트#절]]은 그 절로 (명세 58)
  void conceptsApi.resolve(target).then((r) => { const section = r ? sectionOf(link) : undefined; go({ page: 'concept', rid, id: r?.id ?? target, ...(section && { section }) }) }).catch(() => {})
}

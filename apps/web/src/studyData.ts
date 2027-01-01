import { useEffect, useState } from 'react'
import { useQuery, type QueryClient } from '@tanstack/react-query'
import type { StudyKeep, StudyTalk, StudyTalkBody, StudyTalks } from '@rw/core/contract/studyCard'
import { studyApi, type StudyBookRow } from './api'
import { openRight } from './noteScreen'
import { phoneNow } from './phoneLayout'
import { qk } from './queries'
import { go, type Route } from './router'

const STUDY_CHANGED = 'rw-study-changed'
/** 공부 주제의 파일이 바뀌었다: 이 화면이 고쳤거나, 에이전트 · 다른 창이 고쳐 서버가 알렸거나 (App.tsx) */
export const studyChanged = () => window.dispatchEvent(new Event(STUDY_CHANGED))
export function useStudyChanged(f: () => void) {
  useEffect(() => { window.addEventListener(STUDY_CHANGED, f); return () => window.removeEventListener(STUDY_CHANGED, f) }, [f])
}

/** 왼쪽 목록 · 첫 화면 · 주제 목록이 함께 쓰는 주제들 */
export function useStudyBooks(): { books: StudyBookRow[] | null; enabled: boolean } {
  const [state, setState] = useState<{ books: StudyBookRow[] | null; enabled: boolean }>({ books: null, enabled: true })
  useEffect(() => {
    let live = true
    const load = () => studyApi.list().then((r) => { if (live) setState(r) }).catch(() => { if (live) setState({ books: [], enabled: false }) })
    void load()
    window.addEventListener(STUDY_CHANGED, load)
    return () => { live = false; window.removeEventListener(STUDY_CHANGED, load) }
  }, [])
  return state
}

/** 에이전트와 정하거나 조율하는 중인 것들. 대화가 바뀔 때마다 다시 받는다 (queries.ts). null = 아직 모른다 */
export const useStudyTalks = (): StudyTalk[] | null => useQuery({ queryKey: qk.studyTalks, queryFn: () => studyApi.talks() }).data?.talks ?? null
/** 사용자가 읽고 지식에 넣을지 정할 노트들 (명세 175 PR 4). on = 공부 화면일 때만 받는다 */
export const useStudyKeeps = (on = true): StudyKeep[] => useQuery({ queryKey: qk.studyTalks, queryFn: () => studyApi.talks(), enabled: on }).data?.keeps ?? []
/** 그 안이 보이는 화면: 새 주제면 초안, 있는 주제면 목차 조율 */
export const talkRoute = (x: { chat: string; book?: string }): Route => x.book ? { page: 'study', book: x.book, view: 'outline' } : { page: 'study', draft: x.chat }
/** 에이전트와 정하기 · 조율하기를 시작하고 (이미 하던 것이 있으면 이어서) 그 화면과 대화를 함께 연다 */
export async function startTalk(client: QueryClient, body: StudyTalkBody): Promise<void> {
  const talk = await studyApi.talk(body)
  client.setQueryData<StudyTalks>(qk.studyTalks, (old) => ({ ...old, talks: [talk, ...(old?.talks ?? []).filter((x) => x.chat !== talk.chat)] }))
  go(talkRoute(talk))
  if (!phoneNow()) openRight('agent')
}

/** 대화의 카드에서 문제를 풀러 갈 때 그 대화 (명세 181 PR 4): 문제 화면이 가져가 옆에 연다 */
let brought: { book: string; set: string; chat: string } | null = null
export function openSolve(book: string, set: string, chat: string): void {
  brought = { book, set, chat }
  go({ page: 'study', book, view: 'solve', set })
}
export function takeBrought(book: string, set: string): string | null {
  const b = brought
  brought = null
  return b?.book === book && b.set === set ? b.chat : null
}

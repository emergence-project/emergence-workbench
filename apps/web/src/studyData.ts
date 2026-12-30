import { useEffect, useState } from 'react'
import { studyApi, type StudyBookRow } from './api'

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

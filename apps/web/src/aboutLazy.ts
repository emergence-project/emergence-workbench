import { useEffect, useState } from 'react'
import { onUnknownName } from './uiNames'

/**
 * 소개 글을 앱 문서 밖에서 쓰는 곳(전체 검색 · 업데이트 이력 · 위치 표시 · 영어 부위 이름)이 그 글을 받는 길.
 * 소개와 규칙의 글은 약 2.5MB라 첫 묶음에 넣지 않는다. 첫 화면이 부르는 파일은 aboutContent · aboutSearch · about/md · about/pages를
 * 바로 import하지 않고 여기로 받는다 (aboutLazy.test.ts가 지킨다). 목차만 쓰면 about/aboutIndex.
 */
const load = () => Promise.all([import('./aboutContent'), import('./aboutSearch')]).then(([content, search]) => ({ ...content, ...search }))
export type AboutText = Awaited<ReturnType<typeof load>>

let loaded: AboutText | undefined
let loading: Promise<AboutText> | undefined
/** 받지 못했으면 다음에 부를 때 다시 받는다 */
export const loadAbout = (): Promise<AboutText> => (loading ??= load().then((m) => (loaded = m), (e: unknown) => { loading = undefined; throw e }))

/** on일 때 소개 글을 받는다. 받기 전에는 text가 없고, 받지 못하면 failed */
export function useAbout(on = true): { text?: AboutText; failed: boolean } {
  const [state, setState] = useState<{ text?: AboutText; failed: boolean }>({ text: loaded, failed: false })
  useEffect(() => {
    if (!on || state.text) return
    let alive = true
    loadAbout().then((text) => { if (alive) setState({ text, failed: false }) }, () => { if (alive) setState({ failed: true }) })
    return () => { alive = false }
  }, [on, state.text])
  return state
}

/** 영어 화면: 표에 없는 부위 이름(소개의 쪽 · 절 제목)이 보이면 소개 글을 받아 영어 제목으로 다시 그린다. App이 한 번 쓴다 */
export function useAboutNames(): void {
  const [, redraw] = useState(0)
  useEffect(() => onUnknownName(() => { loadAbout().then(() => redraw((n) => n + 1), () => undefined) }), [])
}

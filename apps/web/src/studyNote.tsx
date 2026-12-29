import { useEffect, useState } from 'react'
import type { StudyBook, StudyKind } from './api/study'
import { studyApi } from './api/study'
import { t } from './i18n'
import { Icon } from './icons'
import { href, type Route } from './router'

/**
 * 공부 노트 (명세 175): 공부하며 다듬는 개념노트. 개념노트와 같은 화면으로 공부 안에서 열고,
 * 「옮기기…」로 분류를 고르면 확인한 개념노트가 된다. 여기에는 공부 노트의 자리(주소)와 그 이름만 둔다.
 */
/** 공부 파일이나 공부 노트의 자리가 바뀌었다: 책 목록과 장 화면이 다시 읽는다 */
export const STUDY_CHANGED = 'rw-study-changed'
export const STUDY_NOTE = () => t('공부 노트', 'Study note')
export const unit = (k: StudyKind) => (k === '강의' ? '회' : '장')

/** 공부의 자리 이름: 「Graph Theory 3회」. no = 0이면 어느 장에도 적히지 않았다 */
export const studyPlaceName = (at: { title: string; kind: StudyKind; no: number }) => (at.no ? t(`${at.title} ${at.no}${unit(at.kind)}`, `${at.title}, ${at.kind === '강의' ? 'session' : 'chapter'} ${at.no}`) : at.title)
const placeOf = (b: StudyBook, id: string) => ({ title: b.title, kind: b.kind, no: b.chapters.findIndex((c) => c.concepts.some((x) => x.id === id)) + 1 })

/** 개념노트의 주소: 다듬는 공부가 있으면 그 공부 안, 없으면 지식 */
export const noteRoute = (id: string, study: string | undefined, section?: string): Route =>
  (study ? { page: 'study', book: study, note: id, ...(section && { section }) } : { page: 'library', topic: id, ...(section && { section }) })

/** 연 주소가 노트의 자리와 다르면 제자리로 바꾼다: 옮긴 뒤의 옛 주소와 지식의 주소로 연 공부 노트. 뒤로 가기에 남지 않게 갈아 끼운다 */
export function useStudyAddress(id: string, at: string | undefined, study: string | undefined, on: boolean): void {
  useEffect(() => { if (on && at !== study) location.replace(href(noteRoute(id, study))) }, [id, at, study, on])
}

/** 머리줄에서 확인 표시의 자리: 「공부 노트 · 공부 이름 몇 장」 */
export function StudyNoteMark({ id, study }: { id: string; study: string }) {
  const [place, setPlace] = useState('')
  useEffect(() => {
    let live = true
    studyApi.get(study).then((b) => { if (live) setPlace(studyPlaceName(placeOf(b, id))) }, () => { if (live) setPlace('') })
    return () => { live = false }
  }, [id, study])
  const text = [STUDY_NOTE(), place].filter(Boolean).join(' · ')
  return <span className="cn-confirm" data-ui="공부 노트 표시" title={t(`${text}. 지식에는 나오지 않습니다. ⋯ 「옮기기…」로 분류를 고르면 확인한 개념노트가 됩니다`, `${text}. It does not show in Knowledge. Pick a subject with ⋯ "Move…" to make it a reviewed concept note`)}>
    <i className="mark-ico" aria-hidden>{Icon.pencil}</i><span className="cn-confirm-text">{text}</span></span>
}
